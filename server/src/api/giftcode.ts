import type { FastifyRequest, FastifyReply } from 'fastify'
import { getConfig } from '../config.js'
import { getWebSitePool, getWebSitePrefix, hasPool } from '../db.js'
import { validateTokenRow } from '../auth.js'
import { Rcon } from '../lib/rcon.js'
import { readFields } from '../http.js'

/* ================= POST /giftcode/redeem ================= */
export async function redeemGiftCode(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (request.method !== 'POST') {
    reply.status(405)
    reply.send({ status: 'error', message: '仅支持POST请求' })
    return
  }
  try {
    const tokenData = await validateTokenRow(request)
    if (!tokenData) return
    const body = await readFields(request)
    const code = String(body.code ?? '').trim()
    if (!code) throw new Error('礼包码缺失')
    if (!/^[a-zA-Z0-9_-]{4,20}$/.test(code)) throw new Error('礼包码格式无效')

    const p = getWebSitePrefix()
    const [rows] = await getWebSitePool().execute(
      `SELECT * FROM \`${p}giftcode\` WHERE code = ? LIMIT 1`,
      [code],
    )
    const gift = (rows as Array<{
      name: string
      code: string
      effective_time: string | null
      expiration_time: string | null
      Frequency: number | null
      money: number | string | null
      commands: string | null
      record: string | null
    }>)[0]
    if (!gift) throw new Error('无效的礼包码')

    const now = Date.now()
    if (gift.effective_time && new Date(gift.effective_time).getTime() > now) throw new Error('活动尚未开始')
    if (gift.expiration_time && new Date(gift.expiration_time).getTime() < now) throw new Error('礼包码已过期')

    const record = gift.record ?? ''
    const recordUsers = record.split(',').map((s) => s.trim()).filter(Boolean)
    if (recordUsers.includes(tokenData.username)) throw new Error('您已经领取过该礼包')
    if (gift.Frequency && gift.Frequency > 0) {
      if (recordUsers.length >= gift.Frequency) throw new Error('此礼包已达到最大可领取次数')
    }

    // 事务：更新记录 + RCON 发奖
    const conn = await getWebSitePool().getConnection()
    try {
      await conn.beginTransaction()
      const newRecord = recordUsers.length === 0 ? tokenData.username : record + ', ' + tokenData.username
      await conn.execute(`UPDATE \`${p}giftcode\` SET record = ? WHERE code = ?`, [newRecord, code])

      const rconCfg = getConfig().Game.Commands.RCON
      const rcon = new Rcon(rconCfg.Host, rconCfg.Port, rconCfg.Password, rconCfg.TimeOut ?? 3)
      const executed: string[] = []
      const details: Array<{ command: string; result: string }> = []
      if (!(await rcon.connect())) throw new Error('RCON连接失败')
      try {
        const money = Number(gift.money ?? 0)
        if (money > 0) {
          const cmd = `money give ${tokenData.username} ${money}`
          const result = await rcon.sendCommand(cmd)
          details.push({ command: cmd, result })
          executed.push(cmd)
        }
        const commands = (gift.commands ?? '').split(', ').filter((c) => c.trim() !== '')
        for (const command of commands) {
          const processed = command.replace('[player]', tokenData.username)
          const result = await rcon.sendCommand(processed)
          details.push({ command: processed, result })
          executed.push(processed)
        }
      } finally {
        rcon.disconnect()
      }

      await conn.commit()
      reply.status(200)
      reply.send({
        status: 'success',
        message: '礼包领取成功',
        data: {
          name: gift.name,
          money: Number(gift.money ?? 0),
          commands: executed,
          rcon_status: 'success',
        },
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

/* ================= GET /giftcode/list ================= */
export async function getGiftCodeList(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
  try {
    if (!hasPool('WebSite')) throw new Error('数据库连接失败')
    const p = getWebSitePrefix()
    const [rows] = await getWebSitePool().execute(
      `SELECT name, code, effective_time, expiration_time, Frequency
       FROM \`${p}giftcode\`
       WHERE (expiration_time IS NULL OR expiration_time > NOW())
         AND (effective_time IS NULL OR effective_time <= NOW())
       ORDER BY effective_time ASC`,
    )
    const giftcodes = (rows as Array<{
      name: string
      code: string
      effective_time: string | null
      expiration_time: string | null
      Frequency: number | null
    }>).map((r) => ({
      name: r.name,
      code: r.code,
      effective_time: r.effective_time,
      expiration_time: r.expiration_time,
      remaining_uses: !r.Frequency || r.Frequency <= 0 ? '无限制' : r.Frequency,
    }))
    reply.status(200)
    reply.send({ status: 'success', data: giftcodes })
  } catch (e) {
    reply.status(400)
    reply.send({ status: 'error', message: '获取礼包码列表失败: ' + (e as Error).message })
  }
}
