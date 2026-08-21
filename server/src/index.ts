import Fastify, { type FastifyRequest, type FastifyReply } from 'fastify'
import cors from '@fastify/cors'
import formBody from '@fastify/formbody'
import multipart from '@fastify/multipart'
import { WebSocketServer, WebSocket, type RawData } from 'ws'
import path from 'node:path'
import type { IncomingMessage } from 'node:http'

// 统一时区：PHP 版全程使用本地时间（date('Y-m-d H:i:s')），这里显式固定为 Asia/Shanghai，
// 避免 toISOString()（UTC）与 JS 按本地时区解析 DB 字符串产生 8 小时偏差。
process.env.TZ = process.env.TZ || 'Asia/Shanghai'

import { initConfig, getConfig, getRootDir } from './config.js'
import { initLogger, logger } from './logger.js'
import { initDatabases, closeDatabases } from './db.js'
import { loadAllPlugins, unloadAllPlugins } from './plugin/manager.js'
import { registerApiRoutes } from './api/routes.js'
import { handleFront } from './router.js'
import { HttpError } from './http.js'
import { cleanupExpiredTokens } from './api/token.js'
import { validateRawToken } from './auth.js'
import { subscribe } from './hub.js'

const ROOT = path.resolve(import.meta.dirname, '..', '..')

async function main(): Promise<void> {
  initConfig(ROOT)
  initLogger()
  logger.info('===== ClearCraft Node 后端启动 =====')

  const cfg = getConfig()

  // 初始化数据库（失败不阻塞启动，各接口自行处理不可用）
  await initDatabases().catch((e) => logger.error('数据库初始化失败(已忽略): ' + (e as Error).message))

  // 加载插件（插件在 onLoad 里注册 API/页面/UI 路由）
  await loadAllPlugins().catch((e) => logger.error('插件加载失败(已忽略): ' + (e as Error).message))

  const app = Fastify({
    logger: false,
    bodyLimit: 25 * 1024 * 1024,
    trustProxy: true,
  })

  /* ---------- 插件 ---------- */
  app.register(cors, {
    origin: (origin, cb) => {
      const allowed = cfg.CORSAllowedOrigins ?? []
      if (!origin || allowed.includes(origin)) cb(null, true)
      else cb(null, false)
    },
    credentials: true,
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })

  app.register(formBody, { bodyLimit: 25 * 1024 * 1024 })

  app.register(multipart, {
    limits: { fileSize: 25 * 1024 * 1024, files: 10 },
    throwFileSizeLimit: false,
  })

  /* ---------- API 前缀路由（/api/*）：仅 suffix 或未配置 host 模式时启用。
     host 模式下前缀失效，API 只能经 api 子域（根路径）访问 ---------- */
  if (cfg.WebSite.Api?.type !== 'host') {
    app.register(
      async (inst) => {
        registerApiRoutes(inst)
      },
      { prefix: '/api' },
    )
  }

  /* ---------- API host/suffix 模式：根路径同样挂 API 路由，但仅 api host / api suffix 命中 ---------- */
  const isApiRequest = (request: { hostname: string; url: string }): boolean => {
    const apiSec = cfg.WebSite.Api ?? {}
    const host = request.hostname
    const pathname = request.url.split('?')[0] ?? ''
    if (apiSec.type === 'host' && apiSec.host === host) return true
    if (apiSec.type === 'suffix' && apiSec.suffix) {
      const prefix = `/${String(apiSec.suffix).replace(/^\/+|\/+$/g, '')}`
      if (pathname === prefix || pathname.startsWith(prefix + '/')) return true
    }
    return false
  }
  app.register(
    async (inst) => {
      // 非 api host / 非 api suffix 的请求命中根级 API 路由（如资源站的 /avatar/*）：
      // 交给前端路由（handleFront）处理，而不是直接 404
      inst.addHook('onRequest', async (request, reply) => {
        if (!isApiRequest(request)) {
          await handleFront(request, reply)
          return
        }
      })
      registerApiRoutes(inst, { includeRootInfo: false })
    },
    { prefix: '/' },
  )

  /* ---------- 前端 SPA 静态资源（web/dist，base=/dashboard-assets/） ---------- */
  const spaDir = path.join(ROOT, 'web', 'dist')
  app.get('/dashboard-assets/*', async (request, reply) => {
    const urlPath = (request.url.split('?')[0] ?? '').replace(/^\/dashboard-assets/, '')
    const target = path.normalize(path.join(spaDir, urlPath))
    if (!target.startsWith(spaDir)) {
      reply.status(404)
      reply.send('Not Found')
      return
    }
    const fsMod = await import('node:fs')
    if (fsMod.existsSync(target) && fsMod.statSync(target).isFile()) {
      const mime: Record<string, string> = {
        '.js': 'application/javascript',
        '.css': 'text/css',
        '.svg': 'image/svg+xml',
        '.png': 'image/png',
        '.map': 'application/json',
        '.woff2': 'font/woff2',
        '.ico': 'image/x-icon',
      }
      const ext = path.extname(target).toLowerCase()
      reply.type(mime[ext] ?? 'application/octet-stream')
      reply.header('Cache-Control', 'public, max-age=31536000, immutable')
      reply.send(fsMod.readFileSync(target))
    } else {
      reply.status(404)
      reply.send('Not Found')
    }
  })

  /* ---------- WebSocket：/ws 通用回显 + /ws/notifications 通知实时推送 ---------- */
  const wss = new WebSocketServer({ noServer: true })
  app.server.on('upgrade', (request, socket, head) => {
    let url: URL
    try {
      url = new URL(request.url ?? '/', 'http://localhost')
    } catch {
      socket.destroy()
      return
    }
    if (url.pathname === '/ws' || url.pathname === '/ws/notifications') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, url)
      })
    } else {
      socket.destroy()
    }
  })
  wss.on('connection', (ws: WebSocket, request: IncomingMessage, url: URL) => {
    if (url.pathname === '/ws/notifications') {
      handleNotificationStream(ws)
      return
    }
    logger.info('WebSocket 客户端接入')
    ws.send('connected')
    ws.on('message', (data) => {
      try {
        ws.send(data.toString())
      } catch {
        /* ignore */
      }
    })
    ws.on('close', () => logger.info('WebSocket 客户端断开'))
  })

  /** 通知推送流：客户端先发 {type:'auth', token}，认证后订阅该用户频道 */
  function handleNotificationStream(ws: WebSocket): void {
    let authed = false
    let unsub: (() => void) | null = null
    const authTimeout = setTimeout(() => {
      if (!authed) ws.close()
    }, 10000)

    ws.on('message', async (data: RawData) => {
      if (authed) return
      let msg: { type?: string; token?: string }
      try {
        msg = JSON.parse(String(data))
      } catch {
        return
      }
      if (msg?.type !== 'auth' || typeof msg.token !== 'string') {
        ws.send(JSON.stringify({ type: 'error', message: '请先发送 auth 消息' }))
        ws.close()
        return
      }
      const user = await validateRawToken(msg.token)
      if (!user) {
        ws.send(JSON.stringify({ type: 'error', message: '未授权' }))
        ws.close()
        return
      }
      authed = true
      clearTimeout(authTimeout)
      unsub = subscribe(user.username, ws)
      ws.send(JSON.stringify({ type: 'ready', username: user.username }))
    })

    const cleanup = () => {
      clearTimeout(authTimeout)
      if (unsub) unsub()
    }
    ws.on('close', cleanup)
    ws.on('error', cleanup)
  }

  /* ---------- 兜底：前端路由（setNotFoundHandler 不声明通配路由，避免与 CORS 预检冲突） ---------- */
  app.setNotFoundHandler(async (request, reply) => {
    if (request.url.startsWith('/api')) {
      reply.status(404)
      reply.type('application/json')
      reply.send({ status: 'error', message: 'API endpoint not found' })
      return
    }
    // API host/suffix 根路径 → API 根信息
    const pathname = request.url.split('?')[0] ?? ''
    if (pathname === '/' && isApiRequest(request)) {
      reply.type('application/json')
      reply.send({
        ServerName: cfg.WebSite.Name,
        Version: '2.0.0_Node',
        Msg: 'Welcome to use the ClearCraft-based Player Station API',
      })
      return
    }
    try {
      await handleFront(request, reply)
    } catch (e) {
      logger.error(`FrontRouter error: ${(e as Error).message}`)
      reply.status(500)
      reply.type('text/plain')
      reply.send('Internal Server Error')
    }
  })

  /* ---------- 统一错误处理 ---------- */
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) {
      reply.status(error.status)
      reply.type('application/json')
      reply.send({ status: 'error', message: error.message })
      return
    }
    const err = error as Error
    const isApi = request.url.startsWith('/api')
    if (isApi) {
      reply.status(500)
      reply.type('application/json')
      reply.send({ status: 'error', message: 'Internal server error: ' + err.message })
    } else {
      reply.status(500)
      reply.type('text/plain')
      reply.send('很抱歉此站点出现问题，请携带此页面截图寻找管理员解决问题\n' + err.message)
    }
    logger.error(`[${request.method}] ${request.url} → ${err.stack ?? err.message}`)
  })

  /* ---------- 启动 ---------- */
  const port = Number(process.env.PORT ?? 3000)
  const host = process.env.HOST ?? '0.0.0.0'
  await app.listen({ port, host })
  logger.info(`服务器已启动: http://${host}:${port}`)

  // 周期性清理
  setInterval(async () => {
    try {
      await cleanupExpiredTokens()
    } catch {
      /* ignore */
    }
  }, 30 * 60 * 1000)

  /* ---------- 优雅关闭 ---------- */
  const shutdown = async () => {
    logger.info('正在关闭服务...')
    await unloadAllPlugins()
    await closeDatabases()
    await app.close()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error('启动失败:', e)
  process.exit(1)
})
