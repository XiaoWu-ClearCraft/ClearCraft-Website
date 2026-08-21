import type { FastifyReply, FastifyRequest } from 'fastify'
import type { FastifyInstance } from 'fastify'

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** 返回 PHP 风格的 {status, message} JSON */
export function jsonReply(reply: FastifyReply, status: number, data: Record<string, unknown>): void {
  reply.status(status)
  reply.send(data)
}

export function success(reply: FastifyReply, data: Record<string, unknown>): void {
  reply.status(200)
  reply.send({ status: 'success', ...data })
}

/**
 * 读取请求体字段（兼容 urlencoded / JSON / multipart 三种来源）。
 * multipart 场景下文件 part 会被读取并丢弃（登录等纯字段接口用）。
 */
export async function readFields(request: FastifyRequest): Promise<Record<string, unknown>> {
  if (request.isMultipart()) {
    const fields: Record<string, unknown> = {}
    const parts = request.parts()
    for await (const part of parts) {
      if (part.type === 'file') {
        try {
          await part.toBuffer()
        } catch {
          /* ignore */
        }
        continue
      }
      fields[part.fieldname] = part.value
    }
    return fields
  }
  const body = request.body as Record<string, unknown> | undefined
  return body ?? {}
}

/** 读取 JSON 请求体 */
export function jsonBody(request: FastifyRequest): Record<string, unknown> {
  return (request.body as Record<string, unknown>) ?? {}
}

/** 读取客户端 IP（X-Real-IP / X-Forwarded-For 优先） */
export function requestIp(request: FastifyRequest): string {
  const xReal = request.headers['x-real-ip']
  const xff = request.headers['x-forwarded-for']
  const real = Array.isArray(xReal) ? xReal[0] : xReal
  if (real) return String(real).trim()
  if (xff) {
    const first = String(xff).split(',')[0].trim()
    if (first) return first
  }
  return request.ip ?? 'unknown'
}

/** 读取 Cookie（无需引入 @fastify/cookie） */
export function getCookie(request: FastifyRequest, name: string): string | null {
  const raw = request.headers.cookie
  if (!raw) return null
  for (const part of String(raw).split(';')) {
    const idx = part.indexOf('=')
    if (idx < 0) continue
    const key = part.slice(0, idx).trim()
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim())
    }
  }
  return null
}

/** 统一的 401/403/400 等错误响应（PHP AdminAuth::respond 风格） */
export function respond(reply: FastifyReply, code: number, message: string): void {
  reply.status(code)
  reply.send({ status: 'error', message })
}

/** 注册一个既接受 GET 又接受 POST 的松散路由（PHP 是单入口按方法分支） */
export function registerLoose(
  app: FastifyInstance,
  path: string,
  handler: (request: FastifyRequest, reply: FastifyReply) => void | Promise<void>,
): void {
  app.route({
    method: ['GET', 'POST', 'DELETE', 'PUT'],
    url: path,
    handler,
  })
}
