import type { FastifyRequest, FastifyReply } from 'fastify'
import fs from 'node:fs'
import path from 'node:path'
import { getConfig, getStorageDir } from '../config.js'
import { getHyperZoneLoginPool, getHyperZoneLoginPrefix } from '../db.js'

const DEFAULT_AVATAR = '8667ba71b85a4004af54457a9734eed7'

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

async function findLoginEntry(username: string): Promise<{ entry_id: string; entry_uuid: string } | null> {
  const conn = getHyperZoneLoginPool()!
  const prefix = getHyperZoneLoginPrefix()
  for (const table of await getEntryTables()) {
    const entryId = table.slice(prefix.length + 'entry_'.length)
    const [rows] = await conn.execute(
      `SELECT BIN_TO_UUID(uuid) AS entry_uuid FROM \`${table}\` WHERE name = ? LIMIT 1`,
      [username],
    )
    const row = (rows as Array<{ entry_uuid: string }>)[0]
    if (row) return { entry_id: entryId, entry_uuid: row.entry_uuid }
  }
  return null
}

function generateAvatarUrl(type: string, entryUuid: string, username: string, size: number): string {
  if (type === 'official') {
    return entryUuid ? `https://minotar.net/helm/${entryUuid}/${size}` : ''
  }
  if (type === 'floodgate' || type === 'offline') {
    return `https://minotar.net/helm/${DEFAULT_AVATAR}/${size}`
  }
  return `${type}avatar/player/${username}?size=${size}`
}

function cacheFilename(username: string, size: number): string {
  const safe = username.replace(/[^a-zA-Z0-9_\u4e00-\u9fa5]/g, '_')
  return `${safe}_s${size}.png`
}

function resourceUrl(filename: string, scheme: string, host: string): string {
  const res = getConfig().WebSite.resource ?? {}
  if (res.enable !== false && res.type === 'host' && res.host) {
    return `https://${res.host}/avatar/${filename}`
  }
  const suffix = res.suffix ?? 'res'
  return `${scheme}://${host}/${suffix}/avatar/${filename}`
}

/* ================= GET /avatar/:username ================= */
export async function handleAvatar(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const cfg = getConfig()
  if (!cfg.Game.Database.HyperZoneLogin?.enable) {
    reply.status(200)
    reply.send({ status: 'error', message: 'HyperZoneLogin feature is not enabled' })
    return
  }

  const params = request.params as { username?: string }
  const username = params.username
  if (!username) {
    reply.status(200)
    reply.send({ status: 'error', message: 'Username is missing' })
    return
  }
  const qs = request.query as Record<string, string>
  const size = parseInt(qs.size ?? '64', 10) || 64

  const conn = getHyperZoneLoginPool()
  if (!conn) {
    reply.status(200)
    reply.send({ status: 'error', message: 'HyperZoneLogin database connection failed' })
    return
  }
  const entry = await findLoginEntry(username)
  if (!entry) {
    reply.status(200)
    reply.send({ status: 'error', message: 'Username does not exist' })
    return
  }
  const serviceConfig = cfg.Game.Database.HyperZoneLogin.Data?.[entry.entry_id] ?? null
  if (!serviceConfig) {
    reply.status(200)
    reply.send({ status: 'error', message: 'Service configuration not found' })
    return
  }

  const avatarUrl = generateAvatarUrl(serviceConfig, entry.entry_uuid, username, size)
  if (!avatarUrl) {
    reply.status(200)
    reply.send({ status: 'error', message: 'Failed to generate avatar URL' })
    return
  }

  const filename = cacheFilename(username, size)
  const cacheDir = path.join(getStorageDir(), 'resource', 'avatar')
  const cacheFile = path.join(cacheDir, filename)

  const ttlDays = cfg.WebSite.resource?.cache_ttl_days ?? 15
  const maxAge = Math.max(1, ttlDays) * 86400
  const scheme = request.protocol === 'https' || request.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'
  const host = request.headers.host ?? ''

  const redirect = () => {
    reply.status(302)
    reply.header('Location', resourceUrl(filename, scheme, host))
    reply.send()
  }

  // 已缓存且在有效期内
  if (fs.existsSync(cacheFile) && Date.now() - fs.statSync(cacheFile).mtimeMs < maxAge * 1000) {
    redirect()
    return
  }

  // 获取图片
  let imageData: Buffer | null = null
  try {
    const res = await fetch(avatarUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CCraftAvatarAPI/1.0)' },
      signal: AbortSignal.timeout(10000),
    })
    if (res.ok) imageData = Buffer.from(await res.arrayBuffer())
  } catch {
    imageData = null
  }

  if (imageData === null && fs.existsSync(cacheFile)) {
    redirect()
    return
  }
  if (imageData === null) {
    try {
      const res = await fetch(`https://minotar.net/helm/${DEFAULT_AVATAR}/64`, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CCraftAvatarAPI/1.0)' },
        signal: AbortSignal.timeout(10000),
      })
      if (res.ok) imageData = Buffer.from(await res.arrayBuffer())
    } catch {
      imageData = null
    }
  }
  if (imageData === null) {
    reply.status(200)
    reply.send({ status: 'error', message: 'Failed to retrieve avatar image' })
    return
  }

  fs.mkdirSync(cacheDir, { recursive: true })
  fs.writeFileSync(cacheFile, imageData)
  redirect()
}
