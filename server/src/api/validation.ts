import type { FastifyRequest, FastifyReply } from 'fastify'
import { readFields } from '../http.js'

/* ================= POST auth/validate ================= */
export async function validateLogin(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (request.method !== 'POST') {
    reply.status(405)
    reply.send({ success: false, message: '仅支持POST请求' })
    return
  }
  try {
    const body = await readFields(request)
    const logintype = body.logintype as string | undefined
    const uuid = body.uuid as string | undefined
    const name = body.name as string | undefined
    const authtoken = body.authtoken as string | undefined

    if (!logintype || !authtoken) throw new Error('缺少必需参数: logintype或authtoken')

    if (logintype === 'Microsoft') {
      if (!uuid || !name) throw new Error('Microsoft登录需要提供UUID和Name')
      const res = await fetch('https://api.minecraftservices.com/minecraft/profile', {
        headers: { Authorization: `Bearer ${authtoken}` },
        signal: AbortSignal.timeout(10000),
      })
      if (res.status !== 200) throw new Error('Microsoft验证失败，HTTP代码: ' + res.status)
      const apiData = (await res.json()) as { id?: string; name?: string }
      if (!apiData.id || !apiData.name) throw new Error('无效的API响应')
      const apiUuid = apiData.id.replace(/-/g, '')
      const inputUuid = (uuid ?? '').replace(/-/g, '')
      if (apiUuid.toLowerCase() !== inputUuid.toLowerCase() || apiData.name !== name) {
        throw new Error('身份信息不匹配')
      }
      reply.status(200)
      reply.send({
        success: true,
        message: 'Microsoft验证成功',
        verified_uuid: apiUuid,
        verified_name: apiData.name,
      })
    } else if (logintype === 'ClearCraft' || logintype === 'RainCraft') {
      const endpoint =
        logintype === 'ClearCraft'
          ? 'https://skins.clearcraft.cn/api/yggdrasil/authserver/validate'
          : 'https://skin.ineko.cc/api/yggdrasil/authserver/validate'
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'CCraft-Validation/1.0' },
        body: JSON.stringify({ accessToken: authtoken }),
        signal: AbortSignal.timeout(10000),
      })
      if (res.status === 204) {
        reply.status(200)
        reply.send({ success: true, message: `${logintype}验证成功` })
      } else {
        throw new Error(`${logintype}验证失败，HTTP代码: ${res.status}`)
      }
    } else {
      throw new Error('不支持的登录类型: ' + logintype)
    }
  } catch (e) {
    reply.status(400)
    reply.send({ success: false, message: (e as Error).message })
  }
}
