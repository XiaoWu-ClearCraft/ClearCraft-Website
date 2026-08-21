import { getWebSitePool, getWebSitePrefix, hasPool } from './db.js'
import { logger } from './logger.js'
import { nowStr, minutesAgo, plusMinutes } from './time.js'

function sanitize(identifier: unknown): string {
  if (identifier === null || identifier === undefined) return 'unknown'
  let s = String(identifier)
  if (s === '') return 'unknown'
  if (s.length > 255) s = s.slice(0, 255)
  return s
}

const LIMITS = {
  login: { max_attempts: 5, window_minutes: 15, lock_minutes: 5 },
  api_global: { max_requests: 30, window_minutes: 1 },
  api_per_ip: { max_requests: 50, window_minutes: 1 },
}

class RateLimiter {
  private _tableName: string | null = null

  private tableName(): string {
    if (!this._tableName) {
      this._tableName = getWebSitePrefix() + 'rate_limits'
    }
    return this._tableName
  }

  private available(): boolean {
    return hasPool('WebSite')
  }

  private async createTable(): Promise<void> {
    await getWebSitePool().query(
      `CREATE TABLE IF NOT EXISTS \`${this.tableName()}\` (
        \`id\` INT(11) NOT NULL AUTO_INCREMENT,
        \`identifier\` VARCHAR(255) NOT NULL,
        \`type\` VARCHAR(50) NOT NULL,
        \`attempts\` INT(11) NOT NULL DEFAULT 0,
        \`first_attempt\` DATETIME NOT NULL,
        \`last_attempt\` DATETIME NOT NULL,
        \`locked_until\` DATETIME DEFAULT NULL,
        \`window_start\` DATETIME NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`unique_identifier_type\` (\`identifier\`, \`type\`),
        KEY \`idx_locked_until\` (\`locked_until\`),
        KEY \`idx_window_start\` (\`window_start\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    )
  }

  private async isLocked(identifier: string, type: string): Promise<boolean> {
    const [rows] = await getWebSitePool().execute(
      `SELECT locked_until FROM \`${this.tableName()}\` WHERE identifier = ? AND type = ? AND locked_until > NOW()`,
      [identifier, type],
    )
    return (rows as unknown[]).length > 0
  }

  private async lockUser(identifier: string, lockMinutes: number): Promise<void> {
    const lockedUntil = plusMinutes(lockMinutes)
    await getWebSitePool().execute(
      `INSERT INTO \`${this.tableName()}\` (identifier, type, attempts, first_attempt, last_attempt, window_start, locked_until)
       VALUES (?, 'login_attempt', 0, NOW(), NOW(), NOW(), ?)
       ON DUPLICATE KEY UPDATE locked_until = VALUES(locked_until), last_attempt = VALUES(last_attempt)`,
      [identifier, lockedUntil],
    )
  }

  private async getAttempts(identifier: string, type: string, windowMinutes: number): Promise<number> {
    const windowStart = minutesAgo(windowMinutes)
    const [rows] = await getWebSitePool().execute(
      `SELECT attempts FROM \`${this.tableName()}\` WHERE identifier = ? AND type = ? AND window_start >= ?`,
      [identifier, type, windowStart],
    )
    const row = (rows as Array<{ attempts: number }>)[0]
    return row ? Number(row.attempts) : 0
  }

  private async incrementAttempt(identifier: string, type: string): Promise<void> {
    let windowMinutes = 1
    if (type === 'login_attempt') windowMinutes = LIMITS.login.window_minutes
    else if (type === 'api_global') windowMinutes = LIMITS.api_global.window_minutes
    else if (type === 'api_ip') windowMinutes = LIMITS.api_per_ip.window_minutes
    const windowStart = minutesAgo(windowMinutes)
    const cur = nowStr()

    await getWebSitePool().execute(
      `INSERT INTO \`${this.tableName()}\` (identifier, type, attempts, first_attempt, last_attempt, window_start)
       VALUES (?, ?, 1, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         attempts = IF(window_start >= ?, attempts + 1, 1),
         last_attempt = ?,
         first_attempt = IF(window_start >= ?, first_attempt, ?),
         window_start = IF(window_start >= ?, window_start, ?)`,
      [identifier, type, cur, cur, cur, windowStart, cur, windowStart, cur, windowStart, cur],
    )
  }

  private async clearAttempts(identifier: string, type: string): Promise<void> {
    await getWebSitePool().execute(
      `DELETE FROM \`${this.tableName()}\` WHERE identifier = ? AND type = ?`,
      [identifier, type],
    )
  }

  async checkLoginRateLimit(username: unknown, ipAddress: unknown): Promise<void> {
    if (!this.available()) return
    try {
      await this.createTable()
    } catch (e) {
      logger.error(`创建速率限制表失败(已忽略): ${(e as Error).message}`)
    }
    const user = sanitize(username)
    const ip = sanitize(ipAddress)
    if (await this.isLocked(user, 'login_attempt')) throw new Error('该账户已被锁定，请5分钟后再试')
    if (await this.isLocked(ip, 'login_attempt')) throw new Error('您的IP已被锁定，请5分钟后再试')

    const userAttempts = await this.getAttempts(user, 'login_attempt', LIMITS.login.window_minutes)
    if (userAttempts >= LIMITS.login.max_attempts) {
      await this.lockUser(user, LIMITS.login.lock_minutes)
      throw new Error('登录尝试次数过多，账户已被锁定5分钟')
    }
    const ipAttempts = await this.getAttempts(ip, 'login_attempt', LIMITS.login.window_minutes)
    if (ipAttempts >= LIMITS.login.max_attempts) {
      await this.lockUser(ip, LIMITS.login.lock_minutes)
      throw new Error('登录尝试次数过多，IP已被锁定5分钟')
    }
  }

  async recordLoginAttempt(username: unknown, ipAddress: unknown, success: boolean): Promise<void> {
    if (!this.available()) return
    const user = sanitize(username)
    const ip = sanitize(ipAddress)
    try {
      if (success) {
        await this.clearAttempts(user, 'login_attempt')
        await this.clearAttempts(ip, 'login_attempt')
      } else {
        await this.incrementAttempt(user, 'login_attempt')
        await this.incrementAttempt(ip, 'login_attempt')
      }
    } catch (e) {
      logger.error(`登录限流记录失败: ${(e as Error).message}`)
    }
  }

  async checkApiRateLimit(ipAddress: unknown): Promise<void> {
    if (!this.available()) return
    const ip = sanitize(ipAddress)
    const globalReqs = await this.getAttempts('global', 'api_global', LIMITS.api_global.window_minutes)
    if (globalReqs >= LIMITS.api_global.max_requests) throw new Error('API请求过于频繁，请稍后再试')
    const ipReqs = await this.getAttempts(ip, 'api_ip', LIMITS.api_per_ip.window_minutes)
    if (ipReqs >= LIMITS.api_per_ip.max_requests) throw new Error('您的IP请求过于频繁，请稍后再试')
    await this.incrementAttempt('global', 'api_global')
    await this.incrementAttempt(ip, 'api_ip')
  }

  async cleanupExpiredRecords(): Promise<void> {
    if (!this.available()) return
    const cutoff = minutesAgo(24 * 60)
    try {
      await getWebSitePool().execute(
        `DELETE FROM \`${this.tableName()}\` WHERE window_start < ? AND locked_until IS NULL`,
        [cutoff],
      )
      await getWebSitePool().query(
        `UPDATE \`${this.tableName()}\` SET locked_until = NULL WHERE locked_until < NOW()`,
      )
    } catch (e) {
      logger.error(`限流记录清理失败: ${(e as Error).message}`)
    }
  }
}

export function getClientIP(req: {
  headers: Record<string, string | string[] | undefined>
  socket?: { remoteAddress?: string }
  ip?: string
}): string {
  const hdr = (name: string) => {
    const v = req.headers[name]
    return Array.isArray(v) ? v[0] : v
  }
  let ip = hdr('x-real-ip') ?? hdr('x-forwarded-for')?.split(',')[0] ?? req.ip ?? req.socket?.remoteAddress ?? 'unknown'
  ip = String(ip).trim()
  return ip === '' ? 'unknown' : ip
}

export const rateLimiter = new RateLimiter()
