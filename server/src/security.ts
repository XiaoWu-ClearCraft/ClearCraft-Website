import crypto from 'node:crypto'
import argon2 from 'argon2'

/** Argon2id 密码哈希（与 PHP password_hash(PASSWORD_ARGON2ID) 互认，哈希自描述参数） */
export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id })
}

/** 校验密码（可验证 PHP 生成的 Argon2id 哈希） */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password)
  } catch {
    return false
  }
}

/** 生成随机 Token（64 位十六进制 = 256-bit 熵），对应 PHP bin2hex(random_bytes(32)) */
export function generateToken(): string {
  return crypto.randomBytes(32).toString('hex')
}

/** Token 存库前哈希（SHA-256） */
export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex')
}

/** 生成 UUID v4 字符串 */
export function uuidV4(): string {
  return crypto.randomUUID()
}

/** 随机十六进制字节串（对应 bin2hex(random_bytes(n))） */
export function randomHex(bytes: number): string {
  return crypto.randomBytes(bytes).toString('hex')
}

/** 校验 Origin/Referer 是否本站来源（对应 Security::checkOrigin） */
export function checkOrigin(allowedOrigins: string[], origin?: string, referer?: string): void {
  const candidates = [origin ?? '', referer ?? ''].filter((c) => c !== '')
  if (candidates.length === 0) {
    throw new Error('Missing Origin')
  }
  for (const candidate of candidates) {
    let host: string | null = null
    try {
      host = new URL(candidate).hostname
    } catch {
      continue
    }
    if (!host) continue
    for (const allowed of allowedOrigins) {
      let allowedHost: string | null = null
      try {
        allowedHost = new URL(allowed).hostname
      } catch {
        continue
      }
      if (allowedHost && (host === allowedHost || host.endsWith('.' + allowedHost))) {
        return
      }
    }
  }
  throw new Error('Origin not allowed')
}

/** 常量时间比较 */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}
