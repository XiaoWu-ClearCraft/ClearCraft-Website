import type { FastifyRequest } from 'fastify'
import crypto from 'node:crypto'
import { getWebSitePool, getWebSitePrefix, hasPool } from './db.js'
import { hashToken } from './security.js'
import { HttpError } from './http.js'
import { plusHours } from './time.js'

export interface AuthUser {
  username: string
  permission: number
}

export function extractBearer(request: FastifyRequest): string | null {
  const auth = request.headers.authorization ?? ''
  const m = /Bearer\s+(\S+)/.exec(auth)
  return m ? m[1] : null
}

/** 校验 token 并返回用户与权限（对应 AdminAuth::authenticate） */
export async function authenticate(request: FastifyRequest): Promise<AuthUser> {
  const token = extractBearer(request)
  if (!token) throw new HttpError(401, '请先登录')

  if (!hasPool('WebSite')) throw new HttpError(500, '数据库不可用')
  const p = getWebSitePrefix()
  const tokenHash = hashToken(token)
  const [rows] = await getWebSitePool().execute(
    `SELECT t.username, t.expiration_time, IFNULL(u.permission, 0) AS permission
     FROM \`${p}token\` t
     LEFT JOIN \`${p}users\` u ON u.username = t.username
     WHERE t.token = ? LIMIT 1`,
    [tokenHash],
  )
  const row = (rows as Array<{ username: string | null; expiration_time: string; permission: number }>)[0]
  if (!row || !row.username) throw new HttpError(401, '登录已失效，请重新登录')
  if (new Date(row.expiration_time).getTime() < Date.now()) {
    throw new HttpError(401, '登录已过期，请重新登录')
  }
  return { username: row.username, permission: Number(row.permission) }
}

/** 要求最低权限，权限不足抛 403 */
export async function requirePermission(request: FastifyRequest, min: number): Promise<AuthUser> {
  const auth = await authenticate(request)
  if (auth.permission < min) throw new HttpError(403, '权限不足')
  return auth
}

/** 校验 token 有效期，返回 token 行（对应各 API 内部 validateToken 逻辑，含 2 小时宽限期判断） */
export async function validateTokenRow(
  request: FastifyRequest,
  opts: { warnGrace?: boolean } = {},
): Promise<{ username: string; uuid?: string | null; expiration_time: string } | null> {
  const token = extractBearer(request)
  if (!token) throw new HttpError(400, 'Token缺失')
  if (!hasPool('WebSite')) throw new HttpError(500, '数据库不可用')
  const p = getWebSitePrefix()
  const tokenHash = hashToken(token)
  const [rows] = await getWebSitePool().execute(
    `SELECT * FROM \`${p}token\` WHERE token = ?`,
    [tokenHash],
  )
  const row = (rows as Array<{
    username: string
    uuid: string | null
    expiration_time: string
  }>)[0]
  if (!row) throw new HttpError(401, 'Token无效或不存在')

  const now = Date.now()
  const exp = new Date(row.expiration_time).getTime()
  if (now > exp) {
    if (now > exp + 7200 * 1000) {
      throw new HttpError(401, 'Token已过期，请重新登录')
    }
    if (opts.warnGrace) {
      throw new HttpError(401, 'Token已过期，请刷新Token')
    }
  }
  return row
}

/** 校验原始 token（WebSocket 等非 HTTP 场景），有效返回用户，否则 null */
export async function validateRawToken(token: string): Promise<{ username: string; permission: number } | null> {
  if (!hasPool('WebSite')) return null
  const p = getWebSitePrefix()
  const tokenHash = hashToken(token)
  const [rows] = await getWebSitePool().execute(
    `SELECT t.username, t.expiration_time, IFNULL(u.permission, 0) AS permission
     FROM \`${p}token\` t LEFT JOIN \`${p}users\` u ON u.username = t.username
     WHERE t.token = ? LIMIT 1`,
    [tokenHash],
  )
  const row = (rows as Array<{ username: string | null; expiration_time: string; permission: number }>)[0]
  if (!row?.username || new Date(row.expiration_time).getTime() < Date.now()) return null
  return { username: row.username, permission: Number(row.permission) }
}

/** 生成新 token 并入库（对应 LoginAPI::generateToken），返回原文与过期时间 */
export async function issueToken(username: string, uuid: string | null): Promise<{ token: string; expiration_time: string }> {
  const p = getWebSitePrefix()
  const newToken = crypto.randomBytes(32).toString('hex')
  const tokenHash = hashToken(newToken)
  const expiration = plusHours(2)

  const [res] = await getWebSitePool().execute(
    `UPDATE \`${p}token\` SET token = ?, expiration_time = ? WHERE username = ?`,
    [tokenHash, expiration, username],
  )
  if ((res as { affectedRows: number }).affectedRows === 0) {
    await getWebSitePool().execute(
      `INSERT INTO \`${p}token\` (username, uuid, expiration_time, token) VALUES (?,?,?,?)`,
      [username, uuid ?? '', expiration, tokenHash],
    )
  }
  return { token: newToken, expiration_time: expiration }
}
