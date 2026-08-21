import type { FastifyRequest, FastifyReply } from 'fastify'
import { getWebSitePool, getWebSitePrefix, hasPool } from '../db.js'
import { authenticate, requirePermission } from '../auth.js'
import { randomHex, uuidV4 } from '../security.js'
import { jsonBody, readFields, respond } from '../http.js'
import { nowStr, plusHours } from '../time.js'

const AVAILABLE_SCOPES = ['basic', 'profile', 'email']



async function ensureTables(): Promise<void> {
  const p = getWebSitePrefix()
  await getWebSitePool().query(`CREATE TABLE IF NOT EXISTS \`${p}oauth_clients\` (
    \`id\` VARCHAR(64) NOT NULL PRIMARY KEY,
    \`secret\` VARCHAR(255) NOT NULL,
    \`name\` VARCHAR(255) NOT NULL,
    \`redirect_uri\` TEXT NOT NULL,
    \`scopes\` VARCHAR(500) NULL,
    \`is_confidential\` TINYINT(1) NOT NULL DEFAULT 1,
    \`created_at\` DATETIME NOT NULL,
    \`created_by\` VARCHAR(64) NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)
  await getWebSitePool().query(`CREATE TABLE IF NOT EXISTS \`${p}oauth_access_tokens\` (
    \`id\` VARCHAR(255) NOT NULL PRIMARY KEY,
    \`user_id\` VARCHAR(64) NOT NULL,
    \`client_id\` VARCHAR(64) NOT NULL,
    \`scopes\` TEXT NULL,
    \`revoked\` TINYINT(1) NOT NULL DEFAULT 0,
    \`expires_at\` DATETIME NOT NULL,
    \`created_at\` DATETIME NOT NULL,
    \`updated_at\` DATETIME NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)
  await getWebSitePool().query(`CREATE TABLE IF NOT EXISTS \`${p}oauth_auth_codes\` (
    \`id\` VARCHAR(255) NOT NULL PRIMARY KEY,
    \`user_id\` VARCHAR(64) NOT NULL,
    \`client_id\` VARCHAR(64) NOT NULL,
    \`scopes\` TEXT NULL,
    \`revoked\` TINYINT(1) NOT NULL DEFAULT 0,
    \`expires_at\` DATETIME NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)
  await getWebSitePool().query(`CREATE TABLE IF NOT EXISTS \`${p}oauth_refresh_tokens\` (
    \`id\` VARCHAR(255) NOT NULL PRIMARY KEY,
    \`access_token_id\` VARCHAR(255) NOT NULL,
    \`revoked\` TINYINT(1) NOT NULL DEFAULT 0,
    \`expires_at\` DATETIME NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)
}

async function findClient(id: string): Promise<Record<string, unknown> | null> {
  const p = getWebSitePrefix()
  const [rows] = await getWebSitePool().execute(
    `SELECT * FROM \`${p}oauth_clients\` WHERE id = ? LIMIT 1`,
    [id],
  )
  return (rows as Array<Record<string, unknown>>)[0] ?? null
}

function validateRedirect(client: Record<string, unknown>, redirectUri: string | undefined): boolean {
  return !!redirectUri && redirectUri === client.redirect_uri
}

function parseScopes(raw: string | undefined, fallback: string[]): string[] {
  if (!raw || raw.trim() === '') return fallback
  return raw.split(/[\s,]+/).filter((s) => AVAILABLE_SCOPES.includes(s))
}

function authHeader(request: FastifyRequest): { user?: string; pass?: string } | null {
  const h = request.headers.authorization
  if (!h) return null
  const m = /^Basic\s+(.+)$/i.exec(h)
  if (!m) return null
  const decoded = Buffer.from(m[1], 'base64').toString('utf8')
  const idx = decoded.indexOf(':')
  if (idx < 0) return { user: decoded, pass: '' }
  return { user: decoded.slice(0, idx), pass: decoded.slice(idx + 1) }
}

/* ================= GET /oauth/authorize（信息展示） ================= */
export async function authorizeInfo(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ensureTables().catch(() => undefined)
  const qs = request.query as Record<string, string>
  const clientId = qs.client_id
  const redirectUri = qs.redirect_uri
  const client = clientId ? await findClient(clientId) : null
  if (!client || !validateRedirect(client, redirectUri)) {
    reply.status(200)
    reply.send({ status: 'error', message: 'Invalid client or redirect_uri' })
    return
  }
  const storedScopes = String(client.scopes ?? 'basic')
  const scopes = parseScopes(storedScopes, ['basic'])
  reply.status(200)
  reply.send({
    status: 'success',
    data: {
      client: { id: client.id, name: client.name },
      scopes,
      redirect_uri: redirectUri,
      state: qs.state ?? null,
    },
  })
}

/* ================= POST /oauth/authorize（同意授权） ================= */
export async function authorizeApprove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const auth = await authenticate(request)
  if (!auth) return
  await ensureTables().catch(() => undefined)
  const body = await readFields(request)
  const qs = request.query as Record<string, string>
  const merged: Record<string, string> = { ...qs }
  for (const [k, v] of Object.entries(body)) merged[k] = String(v)

  const clientId = merged.client_id
  const redirectUri = merged.redirect_uri
  const client = clientId ? await findClient(clientId) : null
  if (!client || !validateRedirect(client, redirectUri)) {
    reply.status(200)
    reply.send({ status: 'error', message: 'Invalid client or redirect_uri' })
    return
  }

  const code = randomHex(32)
  const scopes = parseScopes(merged.scope, parseScopes(String(client.scopes ?? ''), ['basic']))
  const p = getWebSitePrefix()
  await getWebSitePool().execute(
    `INSERT INTO \`${p}oauth_auth_codes\` (id, user_id, client_id, scopes, revoked, expires_at) VALUES (?,?,?,?,0,?)`,
    [code, auth.username, clientId, JSON.stringify(scopes), plusHours(10 / 60)],
  )

  const sep = redirectUri!.includes('?') ? '&' : '?'
  const stateParam = merged.state ? `&state=${encodeURIComponent(merged.state)}` : ''
  const location = `${redirectUri}${sep}code=${encodeURIComponent(code)}${stateParam}`
  reply.status(200)
  reply.send({ status: 'success', data: { redirect_uri: location } })
}

/* ================= POST /oauth/authorize/deny（拒绝授权） ================= */
export async function authorizeDeny(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await authenticate(request)
  const body = await readFields(request)
  const qs = request.query as Record<string, string>
  const merged: Record<string, string> = { ...qs }
  for (const [k, v] of Object.entries(body)) merged[k] = String(v)
  const redirectUri = merged.redirect_uri
  if (redirectUri) {
    const sep = redirectUri.includes('?') ? '&' : '?'
    const stateParam = merged.state ? `&state=${encodeURIComponent(merged.state)}` : ''
    const location = `${redirectUri}${sep}error=access_denied${stateParam}`
    reply.status(200)
    reply.send({ status: 'success', data: { redirect_uri: location } })
  } else {
    reply.status(200)
    reply.send({ status: 'success', data: { redirect_uri: redirectUri ?? '' } })
  }
}

/* ================= POST /oauth/token ================= */
export async function token(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ensureTables().catch(() => undefined)
  const body = await readFields(request)
  const grantType = String(body.grant_type ?? '')
  const auth = authHeader(request)

  try {
    if (grantType === 'authorization_code') {
      const code = String(body.code ?? '')
      const clientId = String(body.client_id ?? '')
      const clientSecret = auth?.pass ?? String(body.client_secret ?? '')
      const client = clientId ? await findClient(clientId) : null
      if (!client) throw oauthError('invalid_client', 'Client authentication failed', 401)
      if (client.is_confidential && (auth?.user !== clientId || clientSecret !== client.secret)) {
        throw oauthError('invalid_client', 'Client authentication failed', 401)
      }

      const p = getWebSitePrefix()
      const [rows] = await getWebSitePool().execute(
        `SELECT * FROM \`${p}oauth_auth_codes\` WHERE id = ? LIMIT 1`,
        [code],
      )
      const authCode = (rows as Array<{ user_id: string; client_id: string; revoked: number; expires_at: string; scopes: string | null }>)[0]
      if (!authCode || authCode.revoked) throw oauthError('invalid_grant', 'The authorization code is invalid', 400)
      if (authCode.client_id !== clientId) throw oauthError('invalid_grant', 'The authorization code is invalid', 400)
      if (new Date(authCode.expires_at).getTime() < Date.now()) {
        throw oauthError('invalid_grant', 'The authorization code has expired', 400)
      }
      await getWebSitePool().execute(`UPDATE \`${p}oauth_auth_codes\` SET revoked = 1 WHERE id = ?`, [code])

      const scopes = JSON.parse(authCode.scopes ?? '[]') as string[]
      return await issueTokens(reply, authCode.user_id, clientId, scopes)
    } else if (grantType === 'refresh_token') {
      const refreshToken = String(body.refresh_token ?? '')
      const clientId = String(body.client_id ?? '')
      const clientSecret = auth?.pass ?? String(body.client_secret ?? '')
      const client = clientId ? await findClient(clientId) : null
      if (!client) throw oauthError('invalid_client', 'Client authentication failed', 401)
      if (client.is_confidential && (auth?.user !== clientId || clientSecret !== client.secret)) {
        throw oauthError('invalid_client', 'Client authentication failed', 401)
      }

      const p = getWebSitePrefix()
      const [rows] = await getWebSitePool().execute(
        `SELECT r.id, r.revoked, r.expires_at, r.access_token_id, a.user_id, a.client_id, a.scopes
         FROM \`${p}oauth_refresh_tokens\` r
         LEFT JOIN \`${p}oauth_access_tokens\` a ON a.id = r.access_token_id
         WHERE r.id = ? LIMIT 1`,
        [refreshToken],
      )
      const rt = (rows as Array<{
        revoked: number
        expires_at: string
        user_id: string | null
        client_id: string | null
        scopes: string | null
      }>)[0]
      if (!rt || rt.revoked || !rt.user_id) throw oauthError('invalid_grant', 'The refresh token is invalid', 400)
      if (rt.client_id !== clientId) throw oauthError('invalid_grant', 'The refresh token is invalid', 400)
      if (new Date(rt.expires_at).getTime() < Date.now()) {
        throw oauthError('invalid_grant', 'The refresh token has expired', 400)
      }
      await getWebSitePool().execute(`UPDATE \`${p}oauth_refresh_tokens\` SET revoked = 1 WHERE id = ?`, [refreshToken])
      const scopes = JSON.parse(rt.scopes ?? '[]') as string[]
      return await issueTokens(reply, rt.user_id, clientId, scopes)
    }
    throw oauthError('unsupported_grant_type', 'The authorization grant type is not supported', 400)
  } catch (e) {
    const err = e as { error?: string; error_description?: string; status?: number; message?: string }
    reply.status(err.status ?? 400)
    reply.send({
      error: err.error ?? 'invalid_request',
      error_description: err.error_description ?? err.message ?? 'Bad Request',
    })
  }
}

async function issueTokens(
  reply: FastifyReply,
  userId: string,
  clientId: string,
  scopes: string[],
): Promise<void> {
  const p = getWebSitePrefix()
  const accessToken = randomHex(32)
  const refreshToken = randomHex(32)
  const now = nowStr()
  const accessExp = plusHours(1)
  const refreshExp = plusHours(24 * 30)

  await getWebSitePool().execute(
    `INSERT INTO \`${p}oauth_access_tokens\` (id, user_id, client_id, scopes, revoked, expires_at, created_at, updated_at) VALUES (?,?,?,?,0,?,?,?)`,
    [accessToken, userId, clientId, JSON.stringify(scopes), accessExp, now, now],
  )
  await getWebSitePool().execute(
    `INSERT INTO \`${p}oauth_refresh_tokens\` (id, access_token_id, revoked, expires_at) VALUES (?,?,0,?)`,
    [refreshToken, accessToken, refreshExp],
  )

  reply.status(200)
  reply.send({
    token_type: 'Bearer',
    expires_in: 3600,
    access_token: accessToken,
    refresh_token: refreshToken,
    scope: scopes.join(' '),
  })
}

function oauthError(error: string, description: string, status: number): Error {
  return Object.assign(new Error(description), { error, error_description: description, status })
}

/* ================= 客户端管理 ================= */

export async function listClients(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const auth = await requirePermission(request, 0)
  if (!auth) return
  await ensureTables().catch(() => undefined)
  const p = getWebSitePrefix()
  let rows: Array<Record<string, unknown>>
  if (auth.permission < 2) {
    const [r] = await getWebSitePool().execute(
      `SELECT id, secret, name, redirect_uri, scopes, is_confidential, created_at, created_by FROM \`${p}oauth_clients\` WHERE created_by = ? ORDER BY created_at DESC, id`,
      [auth.username],
    )
    rows = r as Array<Record<string, unknown>>
  } else {
    const [r] = await getWebSitePool().query(
      `SELECT id, secret, name, redirect_uri, scopes, is_confidential, created_at, created_by FROM \`${p}oauth_clients\` ORDER BY created_at DESC, id`,
    )
    rows = r as Array<Record<string, unknown>>
  }
  const clients = rows.map((c) => ({
    ...c,
    scopes: c.scopes ? String(c.scopes).split(',').filter(Boolean) : [],
    is_confidential: !!c.is_confidential,
    created_by: c.created_by ?? null,
  }))
  reply.status(200)
  reply.send({ status: 'success', data: { clients } })
}

export async function addClient(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const auth = await requirePermission(request, 0)
  if (!auth) return
  const inData = jsonBody(request)
  const name = String(inData.name ?? '').trim()
  const redirectUri = String(inData.redirect_uri ?? '').trim()
  const scopes = Array.isArray(inData.scopes)
    ? inData.scopes.map((s) => String(s).trim()).join(',')
    : 'basic'

  if (name === '' || redirectUri === '') {
    reply.status(400)
    reply.send({ status: 'error', message: '客户端名称与回调地址不能为空' })
    return
  }
  try {
    new URL(redirectUri)
  } catch {
    reply.status(400)
    reply.send({ status: 'error', message: '回调地址无效' })
    return
  }

  await ensureTables().catch(() => undefined)
  const p = getWebSitePrefix()
  let id = ''
  do {
    id = 'cc_' + uuidV4()
    const [rows] = await getWebSitePool().execute(`SELECT 1 FROM \`${p}oauth_clients\` WHERE id = ? LIMIT 1`, [id])
    if ((rows as unknown[]).length === 0) break
  } while (true)

  const secret = randomHex(24)
  const now = nowStr()
  await getWebSitePool().execute(
    `INSERT INTO \`${p}oauth_clients\` (id, secret, name, redirect_uri, scopes, is_confidential, created_at, created_by) VALUES (?,?,?,?,?,1,?,?)`,
    [id, secret, name, redirectUri, scopes, now, auth.username],
  )
  reply.status(200)
  reply.send({ status: 'success', message: '客户端已创建', data: { client_id: id, client_secret: secret } })
}

export async function deleteClient(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const auth = await requirePermission(request, 0)
  if (!auth) return
  const inData = jsonBody(request)
  const id = String(inData.id ?? '').trim()
  if (id === '') {
    reply.status(400)
    reply.send({ status: 'error', message: 'client_id 不能为空' })
    return
  }
  const p = getWebSitePrefix()
  let res: { affectedRows: number }
  if (auth.permission < 2) {
    const [r] = await getWebSitePool().execute(
      `DELETE FROM \`${p}oauth_clients\` WHERE id = ? AND created_by = ?`,
      [id, auth.username],
    )
    res = r as { affectedRows: number }
  } else {
    const [r] = await getWebSitePool().execute(`DELETE FROM \`${p}oauth_clients\` WHERE id = ?`, [id])
    res = r as { affectedRows: number }
  }
  if (res.affectedRows === 0) {
    reply.status(403)
    reply.send({ status: 'error', message: '客户端不存在或无权删除' })
    return
  }
  reply.status(200)
  reply.send({ status: 'success', message: '客户端已删除' })
}

export async function oauthHealth(_request: FastifyRequest): Promise<boolean> {
  return hasPool('WebSite')
}
