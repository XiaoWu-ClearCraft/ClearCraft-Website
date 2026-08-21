import type { FastifyRequest, FastifyReply } from 'fastify'
import fs from 'node:fs'
import path from 'node:path'
import nodemailer from 'nodemailer'
import { getConfig, getStorageDir } from '../config.js'
import { getWebSitePool, getWebSitePrefix, getLiteBansPool, getLiteBansPrefix, hasPool } from '../db.js'
import { authenticate, extractBearer } from '../auth.js'
import { hashToken, randomHex } from '../security.js'
import { requirePermission } from '../auth.js'
import { NotificationAPI } from './notification.js'
import { jsonBody, respond } from '../http.js'
import { nowStr } from '../time.js'

const ALLOWED_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf',
}

async function ensureAppealTable(): Promise<void> {
  const p = getWebSitePrefix()
  await getWebSitePool().query(`CREATE TABLE IF NOT EXISTS \`${p}appeals\` (
    \`id\` INT(11) NOT NULL AUTO_INCREMENT,
    \`ban_id\` VARCHAR(64) NOT NULL,
    \`reason\` TEXT NOT NULL,
    \`username\` VARCHAR(64) NOT NULL,
    \`appeal_time\` DATETIME NOT NULL,
    \`attachments\` TEXT NULL,
    \`status\` VARCHAR(20) NOT NULL DEFAULT 'pending',
    \`decided_by\` VARCHAR(64) NULL,
    \`decision_reason\` TEXT NULL,
    \`decided_at\` DATETIME NULL,
    PRIMARY KEY (\`id\`),
    UNIQUE KEY \`uniq_ban_id\` (\`ban_id\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)
}

/* ================= POST /appeal ================= */
export async function submitAppeal(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  reply.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  reply.header('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (request.method !== 'POST') {
    reply.status(405)
    reply.send({ success: false, message: 'Method Not Allowed' })
    return
  }

  // 1. 登录校验
  const username = await validateLoginToken(request, reply)
  if (username === null) return

  // 2. 解析 multipart（字段 + 附件）
  let banId = ''
  let reason = ''
  const attachments: Array<{ name: string; path: string; size: number }> = []
  const parts = request.parts()
  for await (const part of parts) {
    if (part.type === 'file') {
      if (part.fieldname !== 'attachments') continue
      const ext = ALLOWED_TYPES[part.mimetype ?? '']
      if (!ext) continue
      const data = await part.toBuffer()
      if (data.length > 5 * 1024 * 1024) continue
      const safeName = String(part.filename ?? 'file').replace(/[^a-zA-Z0-9._-]/g, '_')
      const d = new Date()
      const pad = (n: number) => String(n).padStart(2, '0')
      const filename = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}_${randomHex(4)}_${safeName}`
      const dir = path.join(getStorageDir(), 'resource', 'appeals')
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, filename), data)
      attachments.push({ name: safeName, path: 'appeals/' + filename, size: data.length })
    } else {
      if (part.fieldname === 'ban_id') banId = String(part.value ?? '')
      if (part.fieldname === 'reason') reason = String(part.value ?? '')
    }
  }

  banId = String(banId).replace(/[^a-zA-Z0-9-_]/g, '')
  reason = String(reason).replace(/<[^>]*>/g, '').slice(0, 1000)
  if (!banId || !reason) {
    reply.status(400)
    reply.send({ success: false, message: '封禁ID和申诉理由不能为空' })
    return
  }

  try {
    await ensureAppealTable()
  } catch {
    respond(reply, 500, '数据库不可用')
    return
  }

  // 3. 封禁 ID 有效性
  if (!(await isValidBan(banId))) {
    reply.status(400)
    reply.send({ success: false, message: '该封禁ID无效或已失效' })
    return
  }

  // 4. 唯一性
  if (await isDuplicateSubmission(banId)) {
    reply.status(429)
    reply.send({ success: false, message: '该封禁ID已提交过申诉，每个封禁仅可申诉一次' })
    return
  }

  // 5. 写库
  const appealId = await saveAppeal(banId, reason, username, attachments)
  if (appealId === null) {
    reply.status(500)
    reply.send({ success: false, message: '申诉记录写入失败' })
    return
  }

  // 6. 邮件通知
  try {
    const submitTime = nowStr()
    await sendAppealEmail(banId, reason, username, appealId, attachments, submitTime)
    reply.status(200)
    reply.send({ success: true, message: '申诉提交成功' })
  } catch (e) {
    reply.status(500)
    reply.send({ success: false, message: (e as Error).message })
  }
}

async function validateLoginToken(request: FastifyRequest, reply: FastifyReply): Promise<string | null> {
  const token = extractBearer(request)
  if (!token) {
    respond(reply, 401, '请先登录后再提交申诉')
    return null
  }
  if (!hasPool('WebSite')) {
    respond(reply, 500, '数据库不可用')
    return null
  }
  const p = getWebSitePrefix()
  const tokenHash = hashToken(token)
  const [rows] = await getWebSitePool().execute(
    `SELECT username, expiration_time FROM \`${p}token\` WHERE token = ? LIMIT 1`,
    [tokenHash],
  )
  const row = (rows as Array<{ username: string; expiration_time: string }>)[0]
  if (!row) {
    respond(reply, 401, '登录已失效，请重新登录')
    return null
  }
  if (new Date(row.expiration_time).getTime() < Date.now()) {
    respond(reply, 401, '登录已过期，请重新登录')
    return null
  }
  return row.username
}

async function isValidBan(banId: string): Promise<boolean> {
  if (!hasPool('LiteBans')) return false
  const p = getLiteBansPrefix()
  const [rows] = await getLiteBansPool()!.execute(
    `SELECT id, until, removed_by_name FROM \`${p}bans\` WHERE id = ? LIMIT 1`,
    [banId],
  )
  const row = (rows as Array<{ until: number; removed_by_name: string | null }>)[0]
  if (!row) return false
  if (row.removed_by_name) return false
  const until = Number(row.until ?? 0)
  if (until > 0 && until < Date.now()) return false
  return true
}

async function isDuplicateSubmission(banId: string): Promise<boolean> {
  const p = getWebSitePrefix()
  const [rows] = await getWebSitePool().execute(`SELECT 1 FROM \`${p}appeals\` WHERE ban_id = ? LIMIT 1`, [banId])
  return (rows as unknown[]).length > 0
}

async function saveAppeal(
  banId: string,
  reason: string,
  username: string,
  attachments: Array<{ name: string; path: string; size: number }>,
): Promise<number | null> {
  const p = getWebSitePrefix()
  const attJson = JSON.stringify(attachments)
  const [res] = await getWebSitePool().execute(
    `INSERT INTO \`${p}appeals\` (ban_id, reason, username, appeal_time, attachments) VALUES (?,?,?,NOW(),?)`,
    [banId, reason, username, attJson],
  )
  const insertId = (res as { insertId: number }).insertId
  return insertId ?? null
}

async function sendAppealEmail(
  banId: string,
  reason: string,
  username: string,
  appealId: number,
  attachments: Array<{ name: string; path: string; size: number }>,
  submitTime: string,
): Promise<void> {
  const emailCfg = getConfig().Email ?? {}
  const smtp = emailCfg.SMTP ?? {}
  const transporter = nodemailer.createTransport({
    host: smtp.Host ?? 'smtp.exmail.qq.com',
    port: smtp.Port ?? 465,
    secure: (smtp.SMTPSecure ?? 'ssl') === 'ssl',
    auth: {
      user: smtp.Username ?? '',
      pass: smtp.Password ?? '',
    },
  })

  let attList = ''
  const base = 'https://resource.clearcraft.cn/'
  for (const a of attachments) {
    attList += `<li>📄 <a href="${base}${a.path}" target="_blank">${a.name}</a>（${(a.size / 1024).toFixed(1)}KB）</li>`
  }
  if (!attList) attList = '<li>无附件</li>'

  const body = `<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8"><title>新申诉通知</title></head>
<body>
<div class="container" style="max-width:800px;margin:20px auto;padding:30px;background:#f8f9fa;">
<div class="header" style="border-bottom:2px solid #2c3e50;padding-bottom:15px;margin-bottom:25px;">
<h1>📬 新的封禁申诉</h1></div>
<div class="info-card" style="background:white;padding:20px;border-radius:8px;box-shadow:0 2px 4px rgba(0,0,0,0.05);margin-bottom:25px;">
<h2 style="margin-top:0;">基本信息</h2>
<div><span class="label" style="color:#6c757d;min-width:120px;display:inline-block;">🔖 申诉ID：</span>${appealId}</div>
<div><span class="label" style="color:#6c757d;min-width:120px;display:inline-block;">🔖 封禁ID：</span>${banId}</div>
<div><span class="label" style="color:#6c757d;min-width:120px;display:inline-block;">👤 申诉用户：</span>${username}</div>
<div><span class="label" style="color:#6c757d;min-width:120px;display:inline-block;">🕒 申诉时间：</span>${submitTime}</div>
</div>
<div class="info-card" style="background:white;padding:20px;border-radius:8px;box-shadow:0 2px 4px rgba(0,0,0,0.05);margin-bottom:25px;">
<h3>📝 申诉理由</h3>
<div style="white-space:pre-wrap;background:#fff9e6;padding:15px;border-radius:4px;margin-top:10px;">${reason}</div>
</div>
<div class="attachments"><h3>📎 附件清单（共 ${attachments.length} 个）</h3>
<ul style="list-style:none;padding-left:0;">${attList}</ul></div>
<div class="footer" style="margin-top:30px;padding-top:15px;border-top:1px solid #ddd;color:#6c757d;font-size:0.9em;">
<p>此邮件由系统自动发送，请勿直接回复</p><p>⏰ 处理时效：请在24小时内处理此申诉</p>
</div></div></div>
</body></html>`

  await transporter.sendMail({
    from: `"${smtp.From?.Name ?? '申诉系统'}" <${smtp.From?.Address ?? smtp.Username ?? ''}>`,
    to: emailCfg.AdminEmail ?? '',
    subject: `📧 新申诉提交 - 封禁ID: ${banId}`,
    html: body,
    text: `新申诉提交\n申诉ID：${appealId}\n封禁ID：${banId}\n申诉用户：${username}\n时间：${submitTime}\n理由：${reason}\n附件：${attList}`,
  })
}

/* ================= GET /appeal/list ================= */
export async function listAppeals(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const auth = await requirePermission(request, 1)
  if (!auth) return
  await ensureAppealTable().catch(() => undefined)
  const p = getWebSitePrefix()
  const [rows] = await getWebSitePool().query(
    `SELECT * FROM \`${p}appeals\` ORDER BY FIELD(status, 'pending', 'approved', 'rejected'), id DESC LIMIT 300`,
  )
  const appeals = (rows as Array<Record<string, unknown>>).map((a) => {
    let att: unknown[] = []
    try {
      att = JSON.parse(String(a.attachments ?? '[]'))
    } catch {
      att = []
    }
    return { ...a, attachments: att }
  })
  reply.status(200)
  reply.send({ status: 'success', data: { appeals } })
}

/* ================= POST /appeal/decide ================= */
export async function decideAppeal(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const auth = await requirePermission(request, 1)
  if (!auth) return
  const inData = jsonBody(request)
  const appealId = Number(inData.appeal_id ?? 0)
  const action = String(inData.action ?? '')
  const reason = String(inData.reason ?? '').trim()

  if (!appealId || !['approve', 'reject'].includes(action)) {
    respond(reply, 400, '参数错误')
    return
  }
  if (reason === '') {
    respond(reply, 400, '请提供处理理由')
    return
  }

  await ensureAppealTable().catch(() => undefined)
  const p = getWebSitePrefix()
  const [rows] = await getWebSitePool().execute(`SELECT * FROM \`${p}appeals\` WHERE id = ? LIMIT 1`, [appealId])
  const appeal = (rows as Array<{ username: string; status: string; ban_id: string }>)[0]
  if (!appeal) {
    respond(reply, 400, '申诉不存在')
    return
  }
  if (appeal.status !== 'pending') {
    respond(reply, 400, '该申诉已处理')
    return
  }

  const status = action === 'approve' ? 'approved' : 'rejected'
  const label = action === 'approve' ? '同意' : '拒绝'
  await getWebSitePool().execute(
    `UPDATE \`${p}appeals\` SET status = ?, decided_by = ?, decision_reason = ?, decided_at = NOW() WHERE id = ?`,
    [status, auth.username, reason, appealId],
  )
  await NotificationAPI.send(
    auth.username,
    appeal.username,
    action === 'approve' ? 'appeal_approved' : 'appeal_rejected',
    `申诉处理结果：已${label}`,
    `您对封禁ID ${appeal.ban_id} 的申诉已被${label}。理由：${reason}`,
  )
  reply.status(200)
  reply.send({ status: 'success', message: `申诉已${label}` })
}
