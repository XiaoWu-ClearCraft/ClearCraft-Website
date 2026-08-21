import type { FastifyRequest, FastifyReply } from 'fastify'
import { getLiteBansPool, getLiteBansPrefix, hasPool } from '../db.js'
import { nowStr } from '../time.js'

type Processor = (row: Record<string, unknown>) => Record<string, unknown>

function normalizeServerName(serverOrigin: unknown): string {
  const server = String(serverOrigin ?? '') || 'unknown'
  const mappings: Record<string, string> = {
    shengcun: 'RainCraft',
    Raincraft: 'RainCraft',
    'raincraft-shengcun': 'RainCraft',
    生存: 'ClearCraft',
    小游戏: 'ClearCraft',
    创造: 'ClearCraft',
    'ClearCraft-生存服务器': 'ClearCraft',
    'ClearCraft-群组网络': 'ClearCraft',
  }
  return mappings[server] ?? server
}

function msDate(ms: unknown): string {
  const n = Number(ms)
  if (!n) return '未知时间'
  return nowStr(new Date(n / 1000))
}

async function getRecords(tableType: string, processor: Processor, additionalFields = ''): Promise<Record<string, unknown[]>> {
  const conn = getLiteBansPool()!
  const prefix = getLiteBansPrefix()
  const tableName = prefix + tableType
  const historyTable = prefix + 'history'

  const latestNameSubquery = `(SELECT h1.name FROM ${historyTable} h1 WHERE h1.uuid = b.uuid ORDER BY h1.date DESC LIMIT 1)`
  let baseFields = `b.id, b.uuid, ${latestNameSubquery} AS player_name, b.ip, b.reason, b.banned_by_name, b.server_origin, b.server_scope, b.silent, b.ipban`
  if (tableType === 'bans') {
    baseFields += `, b.time AS raw_ban_time, b.until AS raw_until_time, b.removed_by_name, b.removed_by_reason, b.removed_by_date`
  }
  let sql = `SELECT ${baseFields}`
  if (additionalFields) sql += `, ${additionalFields}`
  sql += ` FROM ${tableName} b`

  const [rows] = await conn.query(sql)
  const records: Record<string, unknown[]> = {}
  for (const row of rows as Array<Record<string, unknown>>) {
    const processed = processor(row)
    const server = String(processed['server'] ?? 'unknown')
    delete processed['server']
    if (!records[server]) records[server] = []
    records[server].push(processed)
  }
  if (Object.keys(records).length === 0) records['global'] = []
  return records
}

function bansProcessor(row: Record<string, unknown>): Record<string, unknown> {
  const currentTime = Date.now()
  const PERMANENT_BAN = 0
  const server = normalizeServerName(row['server_origin'])

  const banDate = msDate(row['raw_ban_time'])
  const rawUntil = Number(row['raw_until_time']) || 0
  const expireDate = rawUntil === PERMANENT_BAN || rawUntil <= 0 ? '永久' : msDate(rawUntil)

  let status = 'active'
  let removeReason: string | null = null
  let removedBy: string | null = null
  let removedDate: string | null = null

  if (row['removed_by_name']) {
    status = 'removed'
    if (row['removed_by_name'] === '#expired') {
      removeReason = '自然过期'
    } else {
      removeReason = String(row['removed_by_reason'] ?? '未提供原因')
      removedBy = String(row['removed_by_name'])
    }
    const rd = Number(row['removed_by_date']) || 0
    if (rd > 0) removedDate = msDate(rd)
  } else if (rawUntil > 0 && rawUntil < currentTime) {
    status = 'expired'
    removeReason = '自然过期'
  }

  return {
    id: row['id'],
    player_name: row['player_name'],
    player_uuid: row['uuid'],
    reason: row['reason'],
    staff: row['banned_by_name'],
    ban_date: banDate,
    expire_date: expireDate,
    status,
    remove_reason: removeReason,
    removed_by: removedBy,
    removed_date: removedDate,
    scope: row['server_scope'],
    silent: !!row['silent'],
    ip_ban: !!row['ipban'],
    server,
  }
}

function kicksProcessor(row: Record<string, unknown>): Record<string, unknown> {
  const server = normalizeServerName(row['server_origin'])
  return {
    id: row['id'],
    player_name: row['player_name'],
    player_uuid: row['uuid'],
    reason: row['reason'],
    staff: row['banned_by_name'],
    kick_date: row['kick_date'],
    scope: row['server_scope'],
    silent: !!row['silent'],
    ip_ban: !!row['ipban'],
    server,
  }
}

function warningsProcessor(row: Record<string, unknown>): Record<string, unknown> {
  const server = normalizeServerName(row['server_origin'])
  let status = 'active'
  const removeInfo: Record<string, unknown> = {}
  if (row['removed_by_name'] === '#expired') {
    status = 'expired'
    removeInfo['remove_reason'] = '自然过期'
    removeInfo['remove_date'] = row['removed_date']
  } else if (row['removed_by_name']) {
    status = 'removed'
    removeInfo['removed_by'] = row['removed_by_name']
    removeInfo['remove_reason'] = row['removed_by_reason']
    removeInfo['remove_date'] = row['removed_date']
  }
  return {
    id: row['id'],
    player_name: row['player_name'],
    player_uuid: row['uuid'],
    reason: row['reason'],
    staff: row['banned_by_name'],
    warn_date: row['warn_date'],
    status,
    scope: row['server_scope'],
    silent: !!row['silent'],
    ip_ban: !!row['ipban'],
    warned: !!row['warned'],
    server,
    ...removeInfo,
  }
}

function requireLiteBans(): void {
  if (!hasPool('LiteBans')) throw new Error('LiteBans数据库连接失败')
}

/* ================= GET /litebans/bans ================= */
export async function getBans(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
  try {
    requireLiteBans()
    const data = await getRecords('bans', bansProcessor)
    reply.status(200)
    reply.send({ status: 'success', data })
  } catch (e) {
    reply.status(500)
    reply.send({ status: 'error', message: (e as Error).message })
  }
}

/* ================= GET /litebans/kicks ================= */
export async function getKicks(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
  try {
    requireLiteBans()
    const data = await getRecords('kicks', kicksProcessor, 'FROM_UNIXTIME(b.time/1000) AS kick_date')
    reply.status(200)
    reply.send({ status: 'success', data })
  } catch (e) {
    reply.status(500)
    reply.send({ status: 'error', message: (e as Error).message })
  }
}

/* ================= GET /litebans/warnings ================= */
export async function getWarnings(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
  try {
    requireLiteBans()
    const data = await getRecords(
      'warnings',
      warningsProcessor,
      'FROM_UNIXTIME(b.time/1000) AS warn_date, FROM_UNIXTIME(b.removed_by_date/1000) AS removed_date, b.removed_by_name, b.removed_by_reason, b.warned',
    )
    reply.status(200)
    reply.send({ status: 'success', data })
  } catch (e) {
    reply.status(500)
    reply.send({ status: 'error', message: (e as Error).message })
  }
}
