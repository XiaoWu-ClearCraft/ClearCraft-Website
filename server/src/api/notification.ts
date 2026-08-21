import type { FastifyRequest, FastifyReply } from 'fastify'
import { getWebSitePool, getWebSitePrefix, hasPool } from '../db.js'
import { authenticate, requirePermission } from '../auth.js'
import { jsonBody, respond } from '../http.js'
import { publish, publishAll } from '../hub.js'
import { dateStr, timeStr, nowStr } from '../time.js'

async function ensureTable(): Promise<void> {
  const p = getWebSitePrefix()
  await getWebSitePool().query(`CREATE TABLE IF NOT EXISTS \`${p}notifications\` (
    \`id\` INT(11) NOT NULL AUTO_INCREMENT,
    \`target_username\` VARCHAR(64) NOT NULL,
    \`sender\` VARCHAR(64) NULL,
    \`type\` VARCHAR(32) NOT NULL DEFAULT 'system',
    \`title\` VARCHAR(255) NOT NULL,
    \`content\` TEXT NULL,
    \`is_read\` TINYINT(1) NOT NULL DEFAULT 0,
    \`created_at\` DATETIME NOT NULL,
    PRIMARY KEY (\`id\`),
    KEY \`idx_target\` (\`target_username\`),
    KEY \`idx_read\` (\`is_read\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)
  await getWebSitePool().query(`CREATE TABLE IF NOT EXISTS \`${p}notification_deletes\` (
    \`notification_id\` INT(11) NOT NULL,
    \`username\` VARCHAR(64) NOT NULL,
    \`deleted_at\` DATETIME NULL,
    PRIMARY KEY (\`notification_id\`, \`username\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)
}

export class NotificationAPI {
  static async send(sender: string, target: string, type: string, title: string, content: string): Promise<boolean> {
    if (!hasPool('WebSite')) return false
    try {
      await ensureTable()
    } catch {
      return false
    }
    const p = getWebSitePrefix()
    await getWebSitePool().execute(
      `INSERT INTO \`${p}notifications\` (target_username, sender, type, title, content, created_at) VALUES (?,?,?,?,?,NOW())`,
      [target, sender, type, title, content],
    )
    // 实时推送：定向用户或广播（发给 all）
    if (target === 'all') publishAll({ type: 'notification:new' })
    else publish(target, { type: 'notification:new' })
    return true
  }

  static applyVars(
    text: string,
    username: string,
    displayName: string,
    uuid: string,
    createdAt: string,
    sender: string | null,
  ): string {
    let date = ''
    let time = ''
    const ts = new Date(createdAt).getTime()
    if (!Number.isNaN(ts)) {
      date = dateStr(new Date(ts))
      time = timeStr(new Date(ts))
    }
    return text
      .replaceAll('${NAME}', displayName)
      .replaceAll('${USERNAME}', username)
      .replaceAll('${UUID}', uuid)
      .replaceAll('${DATE}', date)
      .replaceAll('${TIME}', time)
      .replaceAll('${SENDER}', sender ?? '系统')
  }
}

/* ================= GET /notification/list ================= */
export async function listNotifications(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const auth = await authenticate(request)
  if (!auth) return
  await ensureTable().catch(() => undefined)
  const p = getWebSitePrefix()
  const u = auth.username

  let displayName = u
  let userUuid = ''
  const [userRows] = await getWebSitePool().execute(
    `SELECT nickname, uuid FROM \`${p}users\` WHERE username = ? LIMIT 1`,
    [u],
  )
  const userRow = (userRows as Array<{ nickname: string | null; uuid: string }>)[0]
  if (userRow) {
    displayName = userRow.nickname || u
    userUuid = userRow.uuid
  }

  const [rows] = await getWebSitePool().execute(
    `SELECT n.* FROM \`${p}notifications\` n
     LEFT JOIN \`${p}notification_deletes\` d ON d.notification_id = n.id AND d.username = ?
     WHERE (n.target_username = ? OR n.target_username = 'all')
       AND d.notification_id IS NULL
     ORDER BY n.id DESC LIMIT 200`,
    [u, u],
  )
  const notifications = (rows as Array<{
    id: number
    title: string
    content: string | null
    is_read: number
    created_at: string
    sender: string | null
  }>).map((r) => ({
    ...r,
    title: NotificationAPI.applyVars(r.title, u, displayName, userUuid, r.created_at, r.sender),
    content: NotificationAPI.applyVars(r.content ?? '', u, displayName, userUuid, r.created_at, r.sender),
  }))
  const unread = notifications.filter((r) => !r.is_read).length

  reply.status(200)
  reply.send({ status: 'success', data: { notifications, unread } })
}

/* ================= POST /notification/read ================= */
export async function readNotifications(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const auth = await authenticate(request)
  if (!auth) return
  await ensureTable().catch(() => undefined)
  const inData = jsonBody(request)
  const ids = Array.isArray(inData.ids) ? inData.ids.map((v) => Number(v)).filter((v) => Number.isFinite(v)) : []
  const p = getWebSitePrefix()
  const u = auth.username
  if (ids.length > 0) {
    const placeholders = ids.map(() => '?').join(',')
    await getWebSitePool().execute(
      `UPDATE \`${p}notifications\` SET is_read = 1 WHERE id IN (${placeholders}) AND (target_username = ? OR target_username = 'all')`,
      [...ids, u],
    )
  }
  // 实时推送最新未读数，红点即时消失
  publish(u, { type: 'unread', unread: await countUnread(u) })
  reply.status(200)
  reply.send({ status: 'success' })
}

/** 统计某用户当前未读数（含全部定向 + all 广播，排除个人删除） */
export async function countUnread(username: string): Promise<number> {
  const p = getWebSitePrefix()
  const [rows] = await getWebSitePool().execute(
    `SELECT COUNT(*) AS c FROM \`${p}notifications\` n
     LEFT JOIN \`${p}notification_deletes\` d ON d.notification_id = n.id AND d.username = ?
     WHERE (n.target_username = ? OR n.target_username = 'all')
       AND d.notification_id IS NULL
       AND n.is_read = 0`,
    [username, username],
  )
  return Number((rows as Array<{ c: number | string }>)[0].c)
}

/* ================= POST /notification/delete ================= */
export async function deleteNotifications(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const auth = await authenticate(request)
  if (!auth) return
  await ensureTable().catch(() => undefined)
  const inData = jsonBody(request)
  const ids = Array.isArray(inData.ids) ? inData.ids.map((v) => Number(v)).filter((v) => Number.isFinite(v)) : []
  const p = getWebSitePrefix()
  const u = auth.username
  if (ids.length > 0) {
    const now = nowStr()
    for (const id of ids) {
      const [rows] = await getWebSitePool().execute(
        `SELECT 1 FROM \`${p}notifications\` WHERE id = ? AND (target_username = ? OR target_username = 'all') LIMIT 1`,
        [id, u],
      )
      if ((rows as unknown[]).length === 0) continue
      await getWebSitePool().execute(
        `INSERT INTO \`${p}notification_deletes\` (notification_id, username, deleted_at) VALUES (?,?,?)
         ON DUPLICATE KEY UPDATE deleted_at = VALUES(deleted_at)`,
        [id, u, now],
      )
    }
  }
  // 实时推送最新未读数
  publish(u, { type: 'unread', unread: await countUnread(u) })
  reply.status(200)
  reply.send({ status: 'success' })
}

/* ================= POST /notification/send ================= */
export async function sendNotification(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const auth = await requirePermission(request, 2)
  if (!auth) return
  const inData = jsonBody(request)
  const target = String(inData.target ?? '').trim()
  const title = String(inData.title ?? '').trim()
  const content = String(inData.content ?? '').trim()

  if (target === '' || title === '') {
    respond(reply, 400, '目标与标题不能为空')
    return
  }
  if (target !== 'all') {
    const p = getWebSitePrefix()
    const [rows] = await getWebSitePool().execute(`SELECT 1 FROM \`${p}users\` WHERE username = ? LIMIT 1`, [target])
    if ((rows as unknown[]).length === 0) {
      respond(reply, 400, '用户不存在')
      return
    }
  }
  if (await NotificationAPI.send(auth.username, target, 'admin', title, content)) {
    reply.status(200)
    reply.send({ status: 'success', message: '通知已发送' })
  } else {
    respond(reply, 500, '发送失败')
  }
}
