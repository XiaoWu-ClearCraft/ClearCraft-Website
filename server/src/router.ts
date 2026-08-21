import type { FastifyRequest, FastifyReply } from 'fastify'
import fs from 'node:fs'
import path from 'node:path'
import { getConfig, getRootDir, getStorageDir } from './config.js'
import { getWebSitePool, getWebSitePrefix, hasPool } from './db.js'
import { hashToken } from './security.js'
import { pageRoutes } from './plugin/collectors.js'
import { logger } from './logger.js'
import { getCookie } from './http.js'

const SPA_DIR_FN = () => path.join(getRootDir(), 'web', 'dist')

/** 资源权限校验（对应 FrontRouter::enforceResourcePermission） */
async function enforceResourcePermission(request: FastifyRequest, rpath: string): Promise<number | null> {
  if (!hasPool('WebSite')) return null
  const p = getWebSitePrefix()
  const segments = rpath.split('/').filter(Boolean)
  let found: { permission: number; usernames: string | null } | null = null
  for (let i = 0; i <= segments.length; i++) {
    const test = segments.slice(0, i).join('/')
    const [rows] = await getWebSitePool().execute(
      `SELECT permission, usernames FROM \`${p}resource_permissions\` WHERE path = ? LIMIT 1`,
      [test],
    )
    const row = (rows as Array<{ permission: number; usernames: string | null }>)[0]
    if (row) found = row
  }
  if (!found || Number(found.permission) <= 0) return null

  const level = Number(found.permission)
  const users = (found.usernames ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const user = await resolveResourceUser(request)

  if (level >= 1 && !user) return 401
  if (user && users.includes(user.username)) return null
  if (level === 1) return null
  if (level === 2 && user && user.permission >= 1) return null
  if (level === 3 && user && user.permission >= 2) return null
  return 403
}

async function resolveResourceUser(request: FastifyRequest): Promise<{ username: string; permission: number } | null> {
  if (!hasPool('WebSite')) return null
  const auth = request.headers.authorization
  let token = ''
  const m = /Bearer\s+(\S+)/.exec(auth ?? '')
  if (m) token = m[1]
  else token = getCookie(request, 'cc_token') ?? ''
  if (!token) return null
  const p = getWebSitePrefix()
  const hash = hashToken(token)
  const [rows] = await getWebSitePool().execute(
    `SELECT t.username, t.expiration_time, IFNULL(u.permission, 0) AS permission
     FROM \`${p}token\` t LEFT JOIN \`${p}users\` u ON u.username = t.username
     WHERE t.token = ? LIMIT 1`,
    [hash],
  )
  const row = (rows as Array<{ username: string | null; permission: number; expiration_time: string }>)[0]
  if (!row?.username || new Date(row.expiration_time).getTime() < Date.now()) return null
  return { username: row.username, permission: Number(row.permission) }
}

function sendNotFound(reply: FastifyReply): void {
  reply.status(404)
  const custom = path.join(getRootDir(), 'storage', 'UI', 'page', '404.html')
  if (fs.existsSync(custom)) {
    reply.type('text/html; charset=utf-8')
    reply.send(fs.readFileSync(custom))
  } else {
    reply.type('text/plain')
    reply.send('404 Not Found')
  }
}

const INLINE_EXTS = new Set([
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico',
  'pdf', 'txt', 'csv', 'md', 'mp4', 'webm', 'ogg', 'mp3', 'wav',
  'css', 'js', 'woff', 'woff2', 'ttf', 'eot',
])

const MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
  webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', css: 'text/css',
  js: 'application/javascript', mjs: 'application/javascript', html: 'text/html',
  json: 'application/json', txt: 'text/plain', md: 'text/markdown', pdf: 'application/pdf',
  mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', eot: 'application/vnd.ms-fontobject',
}

async function serveResource(request: FastifyRequest, reply: FastifyReply, rpath: string): Promise<void> {
  const deny = await enforceResourcePermission(request, rpath)
  if (deny) {
    reply.status(deny)
    reply.header('Content-Type', 'application/json')
    reply.send({ status: 'error', message: deny === 401 ? '请先登录' : '无权访问该资源' })
    return
  }

  let file = path.join(getStorageDir(), 'resource', rpath.replace(/^\/+/, ''))
  let real = ''
  try {
    real = fs.realpathSync(file)
  } catch {
    real = ''
  }
  const base = fs.realpathSync(path.join(getStorageDir(), 'resource')) ?? ''
  if (!real || !base || !real.startsWith(base) || !fs.statSync(real).isFile()) {
    sendNotFound(reply)
    return
  }

  const stat = fs.statSync(real)
  const ext = path.extname(real).slice(1).toLowerCase()
  const name = path.basename(real)
  // ETag 加入 mtime：避免此前 0 字节空响应（旧 ETag）被浏览器命中 304 继续使用
  const etag = '"' + Buffer.from(real + stat.size + ':' + stat.mtimeMs).toString('base64') + '"'
  if (request.headers['if-none-match'] === etag) {
    reply.status(304)
    reply.send()
    return
  }
  reply.header('Content-Type', MIME[ext] ?? 'application/octet-stream')
  reply.header('Content-Length', stat.size)
  reply.header(
    'Content-Disposition',
    `${INLINE_EXTS.has(ext) ? 'inline' : 'attachment'}; filename="${name}"`,
  )
  reply.header('Accept-Ranges', 'bytes')
  reply.header('Cache-Control', 'public, max-age=86400')
  reply.header('ETag', etag)
  // 用 readFileSync 缓冲发送：createReadStream 在此环境对大文件会返回空响应（0 字节）
  reply.send(fs.readFileSync(real))
}

/** 服务 React SPA（同一构建按 hostname 分流 home/litebans/dashboard/oauth） */
function serveSpa(reply: FastifyReply): void {
  const index = path.join(SPA_DIR_FN(), 'index.html')
  if (!fs.existsSync(index)) {
    sendNotFound(reply)
    return
  }
  reply.type('text/html; charset=utf-8')
  reply.send(fs.readFileSync(index))
}

/** 前端总路由（对应 FrontRouter::dispatch），由 catch-all 调用 */
export async function handleFront(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const cfg = getConfig()
  const site = cfg.WebSite ?? {}
  const host = request.hostname
  const fullPath = request.url.split('?')[0] ?? ''
  const p = fullPath === '/' ? '' : fullPath.replace(/^\/+/, '').replace(/\/+$/, '')

  // 0. OAuth 前端 path 模式
  if (fullPath.startsWith('/auth/oauth')) {
    serveSpa(reply)
    return
  }

  // 1. host 模式精确匹配
  for (const key of ['LiteBans', 'Api', 'dashboard', 'resource'] as const) {
    const sec = site[key] ?? {}
    if (sec.enable === false) continue
    if (sec.type === 'host' && sec.host === host) {
      if (key === 'resource') {
        await serveResource(request, reply, p === '' ? 'index' : p)
        return
      }
      if (key === 'Api') {
        sendNotFound(reply)
        return
      }
      serveSpa(reply)
      return
    }
  }

  // 2. 插件页面路由
  for (const entry of pageRoutes) {
    const route = entry.path
    const routeHost = entry.host
    if (routeHost !== null && routeHost !== host) continue
    if (p === route) {
      await entry.handler(request, reply, route, '')
      return
    }
    if (route === '*') {
      await entry.handler(request, reply, p, p)
      return
    }
    if (route.endsWith('/*')) {
      const prefix = route.slice(0, -1)
      const base = route.slice(0, -2)
      if (p === base) {
        await entry.handler(request, reply, route, '')
        return
      }
      if (p.startsWith(prefix)) {
        await entry.handler(request, reply, route, p.slice(prefix.length))
        return
      }
    }
  }

  // 3. suffix 模式
  for (const key of ['LiteBans', 'Api', 'dashboard', 'resource'] as const) {
    const sec = site[key] ?? {}
    if (sec.enable === false || sec.type !== 'suffix') continue
    const prefix = String(sec.suffix ?? '').replace(/^\/+|\/+$/g, '') + '/'
    if (p.startsWith(prefix)) {
      const sub = p.slice(prefix.length)
      if (key === 'resource') {
        await serveResource(request, reply, sub === '' ? 'index' : sub)
        return
      }
      if (key === 'Api') {
        sendNotFound(reply)
        return
      }
      serveSpa(reply)
      return
    }
  }

  // 3.5 静态资源（public/，供 SPA favicon 等）
  const publicFile = path.join(getRootDir(), 'public', p)
  if (fs.existsSync(publicFile) && fs.statSync(publicFile).isFile()) {
    const ext = path.extname(publicFile).slice(1).toLowerCase()
    reply.header('Content-Type', MIME[ext] ?? 'application/octet-stream')
    reply.send(fs.readFileSync(publicFile))
    return
  }

  // 4. 主站默认：React SPA（www/未知域名根路径及任意未匹配路径均落 SPA）
  serveSpa(reply)
}

export function logFrontError(e: unknown): void {
  logger.error(`FrontRouter error: ${(e as Error).message}`)
}
