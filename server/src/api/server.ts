import type { FastifyRequest, FastifyReply } from 'fastify'
import { getConfig } from '../config.js'
import { pingMinecraft, type McPingResult } from '../lib/mcping.js'

const CACHE_TTL_MS = 15000
const cache = new Map<string, { ts: number; data: McPingResult }>()

/** GET /server/status：原生 MCPing 查询服务器状态（进程内 15s 缓存） */
export async function serverStatus(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const cfg = getConfig()
  const host = cfg.Game.Server.Ip || 'mc.clearcraft.cn'
  const port = 25565
  const key = `${host}:${port}`

  const cached = cache.get(key)
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    reply.send({ status: 'success', data: cached.data })
    return
  }

  const data = await pingMinecraft(host, port)
  cache.set(key, { ts: Date.now(), data })
  reply.send({ status: 'success', data })
}
