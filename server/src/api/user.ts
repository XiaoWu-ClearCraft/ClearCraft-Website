import type { FastifyRequest, FastifyReply } from 'fastify'
import { getConfig } from '../config.js'
import {
  getWebSitePool,
  getWebSitePrefix,
  getCMIPool,
  getCMIPrefix,
  getClearCraftSQLPool,
  getClearCraftSQLPrefix,
  getHyperZoneLoginPool,
  getHyperZoneLoginPrefix,
  getSimpleTitlePool,
  hasPool,
} from '../db.js'
import { validateTokenRow } from '../auth.js'
import { randomHex } from '../security.js'
import { nowStr } from '../time.js'

function fmt(ts: number): string {
  return nowStr(new Date(ts * 1000))
}

async function getEntryTables(): Promise<string[]> {
  const conn = getHyperZoneLoginPool()!
  const prefix = getHyperZoneLoginPrefix()
  const [rows] = await conn.query(`SHOW TABLES LIKE '${prefix}entry_%'`)
  const tables: string[] = []
  for (const r of rows as Array<Record<string, unknown>>) {
    const v = Object.values(r)[0]
    if (v) tables.push(String(v))
  }
  return tables
}

async function findLoginEntry(
  username: string,
): Promise<{ entry_id: string; profile_id?: string; entry_uuid?: string } | null> {
  const conn = getHyperZoneLoginPool()!
  const prefix = getHyperZoneLoginPrefix()
  for (const table of await getEntryTables()) {
    const entryId = table.slice(prefix.length + 'entry_'.length)
    const [rows] = await conn.execute(
      `SELECT BIN_TO_UUID(pid) AS profile_id, BIN_TO_UUID(uuid) AS entry_uuid FROM \`${table}\` WHERE name = ? LIMIT 1`,
      [username],
    )
    const row = (rows as Array<{ profile_id?: string | null; entry_uuid?: string | null }>)[0]
    if (row) {
      return { entry_id: entryId, profile_id: row.profile_id ?? undefined, entry_uuid: row.entry_uuid ?? undefined }
    }
  }
  return null
}

async function getSkinFromCache(profileId?: string): Promise<string | null> {
  if (!profileId) return null
  const conn = getHyperZoneLoginPool()!
  const prefix = getHyperZoneLoginPrefix()
  const [rows] = await conn.execute(
    `SELECT c.skin_url, c.texture_value
     FROM \`${prefix}skin_profile\` sp
     JOIN \`${prefix}skin_cache\` c ON c.id = sp.skin_id
     WHERE sp.profile_id = UUID_TO_BIN(?) LIMIT 1`,
    [profileId],
  )
  const skin = (rows as Array<{ skin_url?: string | null; texture_value?: string | null }>)[0]
  if (!skin) return null
  if (skin.skin_url) return skin.skin_url
  if (skin.texture_value) {
    try {
      const texture = JSON.parse(Buffer.from(skin.texture_value, 'base64').toString('utf8')) as {
        textures?: { SKIN?: { url?: string } }
      }
      return texture.textures?.SKIN?.url ?? null
    } catch {
      return null
    }
  }
  return null
}

async function getYggdrasilSkinUrl(serviceConfig: string, username: string): Promise<string | null> {
  try {
    const url1 = `${serviceConfig}api/yggdrasil/api/profiles/minecraft`
    const res1 = await fetch(url1, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: `[\n"${username}"\n]`,
      signal: AbortSignal.timeout(10000),
    })
    const result = (await res1.json()) as Array<{ id?: string }>
    if (!result?.[0]?.id) return null
    const url2 = `${serviceConfig}api/yggdrasil/sessionserver/session/minecraft/profile/${result[0].id}`
    const res2 = await fetch(url2, { signal: AbortSignal.timeout(10000) })
    if (!res2.ok) return null
    const data = (await res2.json()) as { properties?: Array<{ value?: string }> }
    if (!data.properties?.[0]?.value) return null
    const decoded = JSON.parse(Buffer.from(data.properties[0].value, 'base64').toString('utf8')) as {
      textures?: { SKIN?: { url?: string } }
    }
    return decoded.textures?.SKIN?.url ?? null
  } catch {
    return null
  }
}

const DEFAULT_SKIN = 'https://crafatar.com/skins/ec67c921-7f72-471b-a7a5-ebad4ceb3808'

async function getUserSkinUrl(playerUuid: string, username: string): Promise<string | null> {
  if (hasPool('ClearCraft_SQL')) {
    const table = getClearCraftSQLPrefix() + 'players'
    const [rows] = await getClearCraftSQLPool().execute(
      `SELECT skin_url FROM \`${table}\` WHERE uuid = ? LIMIT 1`,
      [playerUuid],
    )
    const row = (rows as Array<{ skin_url?: string | null }>)[0]
    if (row?.skin_url) return row.skin_url.replace(/\\/g, '')
  }

  if (!getConfig().Game.Database.HyperZoneLogin?.enable) return null

  const conn = getHyperZoneLoginPool()
  if (!conn) return null
  const entry = await findLoginEntry(username)
  if (!entry) return null
  const skinUrl = await getSkinFromCache(entry.profile_id)
  if (skinUrl) return skinUrl

  const serviceConfig = getConfig().Game.Database.HyperZoneLogin.Data?.[entry.entry_id] ?? null
  if (!serviceConfig) return null
  if (serviceConfig === 'official') return `https://crafatar.com/skins/${playerUuid}`
  if (serviceConfig === 'floodgate') return DEFAULT_SKIN
  if (serviceConfig === 'offline') return null
  return getYggdrasilSkinUrl(serviceConfig, username)
}

async function getPlayerTitle(playerUuid: string): Promise<Record<string, unknown> | null> {
  const conn = getSimpleTitlePool()
  if (!conn) return null
  const [rows] = await conn.execute(
    'SELECT `title_data` FROM `simpletitle`.`player_titles` WHERE `player_uuid` = ? AND `on_use` = 1 LIMIT 1',
    [playerUuid],
  )
  const row = (rows as Array<{ title_data?: string | null }>)[0]
  if (!row?.title_data) return null
  try {
    const data = JSON.parse(row.title_data) as Record<string, unknown>
    return {
      displayName: data.displayName ?? null,
      contents: data.contents ?? [],
      prefix: data.prefix ?? null,
      suffix: data.suffix ?? null,
      bracketLeft: data.bracketLeft ?? null,
      bracketRight: data.bracketRight ?? null,
    }
  } catch {
    return null
  }
}

function calcJoinDays(registerAt: string | null | undefined): number | null {
  if (!registerAt) return null
  const ts = new Date(registerAt).getTime()
  if (!ts || ts <= 0) return null
  return Math.max(0, Math.floor((Date.now() - ts) / 86400000))
}

function formatTotalPlayTime(totalSeconds: number): string {
  const days = Math.floor(totalSeconds / 86400)
  const remainder = totalSeconds % 86400
  const hours = Math.floor(remainder / 3600)
  const minutes = Math.floor((remainder % 3600) / 60)
  const seconds = remainder % 60
  const p = (n: number) => String(n).padStart(2, '0')
  return `${days} ${p(hours)}:${p(minutes)}:${p(seconds)}`
}

/* ================= GET /user/info ================= */
export async function getUserInfo(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (request.method !== 'GET') {
    reply.status(200)
    reply.send({ status: 'error', message: '仅支持GET请求' })
    return
  }
  const tokenData = await validateTokenRow(request, { warnGrace: true })
  if (!tokenData) return

  const username = tokenData.username
  const p = getWebSitePrefix()
  const [userRows] = await getWebSitePool().execute(
    `SELECT permission, client_id, register_at FROM \`${p}users\` WHERE username = ? LIMIT 1`,
    [username],
  )
  const userInfo = (userRows as Array<{ permission: number; client_id: string; register_at: string | null }>)[0]
  if (!userInfo) {
    reply.status(200)
    reply.send({ status: 'error', message: '用户不存在' })
    return
  }

  const cmiTable = getCMIPrefix() + 'users'
  const [cmiRows] = await getCMIPool().execute(
    `SELECT player_uuid, username, nickname, Balance, LastLoginTime, LastLogoffTime, TotalPlayTime FROM \`${cmiTable}\` WHERE username = ? LIMIT 1`,
    [username],
  )
  const cmi = (cmiRows as Array<{
    player_uuid: string
    username: string
    nickname: string | null
    Balance: number | null
    LastLoginTime: number | null
    LastLogoffTime: number | null
    TotalPlayTime: number | null
  }>)[0]
  if (!cmi) {
    reply.status(200)
    reply.send({ status: 'error', message: '用户数据不存在' })
    return
  }

  let skinUrl = await getUserSkinUrl(cmi.player_uuid, username)
  if (skinUrl === null) skinUrl = DEFAULT_SKIN
  const title = await getPlayerTitle(cmi.player_uuid)
  const joinDays = calcJoinDays(userInfo.register_at)

  const lastLogin = cmi.LastLoginTime ? fmt(Math.floor(cmi.LastLoginTime / 1000)) : null
  const lastLogoff = cmi.LastLogoffTime ? fmt(Math.floor(cmi.LastLogoffTime / 1000)) : null
  const totalPlaySeconds = Math.floor((cmi.TotalPlayTime ?? 0) / 1000)

  reply.status(200)
  reply.send({
    status: 'success',
    message: '用户数据查询成功',
    data: {
      player_uuid: cmi.player_uuid,
      username: cmi.username,
      nickname: cmi.nickname,
      permission: userInfo.permission,
      Balance: cmi.Balance,
      LastLoginTime: lastLogin,
      LastLogoffTime: lastLogoff,
      TotalPlayTime: formatTotalPlayTime(totalPlaySeconds),
      skin_url: skinUrl,
      client_id: userInfo.client_id,
      register_at: userInfo.register_at ?? null,
      join_days: joinDays,
      title,
    },
  })
}

/* ================= POST /user/refresh-client ================= */
export async function refreshClient(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (request.method !== 'POST') {
    reply.status(200)
    reply.send({ status: 'error', message: '仅支持POST请求' })
    return
  }
  const tokenData = await validateTokenRow(request)
  if (!tokenData) return
  const p = getWebSitePrefix()
  const newClientId = randomHex(16)
  await getWebSitePool().execute(`UPDATE \`${p}users\` SET client_id = ? WHERE username = ?`, [
    newClientId,
    tokenData.username,
  ])
  reply.status(200)
  reply.send({ status: 'success', message: '用户数据查询成功', data: { client_id: newClientId } })
}

/* ================= GET /players/list ================= */
export async function getPlayers(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (request.method !== 'GET') {
    reply.status(200)
    reply.send({ status: 'error', message: '仅支持GET请求' })
    return
  }
  const tokenData = await validateTokenRow(request)
  if (!tokenData) return

  const qs = request.query as Record<string, string>
  const page = Math.max(1, parseInt(qs.page ?? '1', 10) || 1)
  const perPageRaw = parseInt(qs.per_page ?? '50', 10)
  const perPage = [10, 50, 100].includes(perPageRaw) ? perPageRaw : 50

  const sortColumns: Record<string, string> = {
    username: 'username',
    balance: 'Balance',
    playtime: 'TotalPlayTime',
    lastlogin: 'LastLoginTime',
  }
  const orderCol = sortColumns[qs.sort ?? ''] ?? 'TotalPlayTime'
  const dirParam = (qs.dir ?? 'desc').toLowerCase()
  const direction = dirParam === 'asc' || dirParam === 'ascending' ? 'ASC' : 'DESC'

  const q = String(qs.q ?? '').trim()
  let where = '`username` IS NOT NULL'
  const params: Array<string | number | null> = []
  if (q !== '') {
    where += ' AND (`username` LIKE ? OR `nickname` LIKE ?)'
    params.push(`%${q}%`, `%${q}%`)
  }

  const cmiTable = getCMIPrefix() + 'users'
  const countSql = `SELECT COUNT(*) AS c FROM \`${cmiTable}\` WHERE ${where}`
  // 用 query()（客户端转义）而非 execute()：避免空参数数组触发
  // "Incorrect arguments to mysqld_stmt_execute"（mysql2 服务端预编译已知问题）
  const [countRows] =
    params.length > 0 ? await getCMIPool().query(countSql, params) : await getCMIPool().query(countSql)
  const total = Number((countRows as Array<{ c: number | string }>)[0].c)
  const totalPages = Math.max(1, Math.ceil(total / perPage))
  const offset = (page - 1) * perPage

  const listSql = `SELECT username, nickname, Balance, TotalPlayTime, LastLoginTime FROM \`${cmiTable}\`
     WHERE ${where} ORDER BY \`${orderCol}\` ${direction} LIMIT ? OFFSET ?`
  const [rows] = await getCMIPool().query(listSql, [...params, perPage, offset])

  const players = (rows as Array<{
    username: string
    nickname: string | null
    Balance: number | null
    TotalPlayTime: number | null
    LastLoginTime: number | null
  }>).map((r) => ({
    username: r.username,
    nickname: r.nickname,
    Balance: Number(r.Balance ?? 0),
    TotalPlayTime: Math.floor(Number(r.TotalPlayTime ?? 0) / 1000),
    LastLoginTime: r.LastLoginTime ? fmt(Math.floor(Number(r.LastLoginTime) / 1000)) : null,
  }))

  reply.status(200)
  reply.send({
    status: 'success',
    message: '用户数据查询成功',
    data: { players, total, page, per_page: perPage, total_pages: totalPages },
  })
}
