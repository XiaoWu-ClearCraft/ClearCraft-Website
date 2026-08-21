import crypto from 'node:crypto'
import type { FastifyRequest, FastifyReply } from 'fastify'
import { getWebSitePool, getWebSitePrefix, hasPool } from '../db.js'
import { hashToken } from '../security.js'
import { extractBearer } from '../auth.js'
import { nowStr, plusHours } from '../time.js'

/* ================= POST auth/token/refresh ================= */
export async function refreshToken(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (request.method !== 'POST') {
    reply.status(405)
    reply.send({ status: 'error', message: '仅支持POST请求' })
    return
  }
  try {
    const token = extractBearer(request)
    if (!token) throw new Error('Token缺失')

    if (!hasPool('WebSite')) throw new Error('数据库连接失败')
    const p = getWebSitePrefix()
    const tokenHash = hashToken(token)
    const [rows] = await getWebSitePool().execute(`SELECT * FROM \`${p}token\` WHERE token = ?`, [tokenHash])
    const tokenData = (rows as Array<{ username: string; uuid: string; expiration_time: string }>)[0]
    if (!tokenData) throw new Error('Token无效或不存在')

    const now = Date.now()
    const exp = new Date(tokenData.expiration_time).getTime()
    const validStart = exp - 7200 * 1000
    const validEnd = exp + 7200 * 1000
    if (now < validStart || now > validEnd) throw new Error('Token已过期或不在允许的刷新时间内')

    // 事务：刷新 token + 更新 last_sign_at
    const conn = await getWebSitePool().getConnection()
    try {
      await conn.beginTransaction()
      const newRawToken = crypto.randomBytes(32).toString('hex')
      const newToken = hashToken(newRawToken)
      const newExp = plusHours(2)
      const [upd] = await conn.execute(`UPDATE \`${p}token\` SET token = ?, expiration_time = ? WHERE username = ?`, [
        newToken,
        newExp,
        tokenData.username,
      ])
      if ((upd as { affectedRows: number }).affectedRows === 0) throw new Error('Token更新失败')
      await conn.execute(`UPDATE \`${p}users\` SET last_sign_at = ? WHERE username = ?`, [nowStr(), tokenData.username])
      await conn.commit()
      reply.status(200)
      reply.send({
        status: 'success',
        message: 'Token刷新成功',
        token: newRawToken,
        expiration_time: newExp,
        username: tokenData.username,
      })
    } catch (e) {
      await conn.rollback()
      throw e
    } finally {
      conn.release()
    }
  } catch (e) {
    reply.status(400)
    reply.send({ status: 'error', message: (e as Error).message })
  }
}

/* ================= GET auth/token/validate ================= */
export async function validateToken(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (request.method !== 'GET') {
    reply.status(405)
    reply.send({ status: 'error', message: 'Only GET requests are supported' })
    return
  }
  try {
    const token = extractBearer(request)
    if (!token) throw new Error('Token is missing')
    if (!hasPool('WebSite')) throw new Error('数据库连接失败')
    const p = getWebSitePrefix()
    const tokenHash = hashToken(token)
    const [rows] = await getWebSitePool().execute(`SELECT * FROM \`${p}token\` WHERE token = ?`, [tokenHash])
    const tokenData = (rows as Array<{ username: string; uuid: string | null; expiration_time: string }>)[0]
    if (!tokenData) throw new Error('Token does not exist')

    const now = Date.now()
    const exp = new Date(tokenData.expiration_time).getTime()
    if (now > exp) {
      if (now > exp + 7200 * 1000) throw new Error('Token has expired and is no longer valid')
      throw new Error('Token has expired but is still within the grace period')
    }
    reply.status(200)
    reply.send({
      status: 'success',
      message: 'Token is valid',
      data: { username: tokenData.username, uuid: tokenData.uuid ?? null, expiration_time: tokenData.expiration_time },
    })
  } catch (e) {
    reply.status(400)
    reply.send({ status: 'error', message: (e as Error).message })
  }
}

/** 清理过期超过 4 小时的 Token */
export async function cleanupExpiredTokens(): Promise<number> {
  if (!hasPool('WebSite')) return 0
  const p = getWebSitePrefix()
  const cutoff = nowStr(new Date(Date.now() - 4 * 3600 * 1000))
  const [res] = await getWebSitePool().execute(`DELETE FROM \`${p}token\` WHERE expiration_time < ?`, [cutoff])
  return (res as { affectedRows: number }).affectedRows
}
