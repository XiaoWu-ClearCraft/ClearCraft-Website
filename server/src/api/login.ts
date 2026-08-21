import type { FastifyRequest, FastifyReply } from 'fastify'
import { getConfig } from '../config.js'
import { getWebSitePool, getWebSitePrefix, getClearCraftSQLPool, getClearCraftSQLPrefix, hasPool } from '../db.js'
import { rateLimiter } from '../ratelimit.js'
import { checkOrigin, hashPassword, verifyPassword, randomHex } from '../security.js'
import { issueToken } from '../auth.js'
import { readFields, requestIp } from '../http.js'
import { nowStr } from '../time.js'

export async function handleLogin(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (request.method !== 'POST') {
    sendError(reply, 'The currently invoked method is not supported')
    return
  }
  const ip = requestIp(request)
  try {
    checkOrigin(getConfig().CORSAllowedOrigins, request.headers.origin, request.headers.referer)
  } catch (e) {
    sendError(reply, (e as Error).message)
    return
  }

  const body = await readFields(request)
  const username = (body.username ?? body.name) as string | undefined

  try {
    await rateLimiter.checkLoginRateLimit(username, ip)
    await rateLimiter.checkApiRateLimit(ip)
  } catch (e) {
    sendError(reply, (e as Error).message)
    return
  }

  if (body.logintype) {
    await handleThirdPartyLogin(reply, body, ip)
  } else {
    await handleTraditionalLogin(reply, body, ip)
  }
}

/* ---------------- 第三方登录 ---------------- */
async function handleThirdPartyLogin(
  reply: FastifyReply,
  body: Record<string, unknown>,
  ip: string,
): Promise<void> {
  const logintype = body.logintype as string | undefined
  const username = (body.username ?? body.name) as string | undefined
  const authtoken = body.authtoken as string | undefined

  if (!logintype || !authtoken) {
    await rateLimiter.recordLoginAttempt(username, ip, false)
    sendError(reply, 'Missing required parameters: logintype or authtoken')
    return
  }

  try {
    if (logintype === 'Microsoft') {
      const uuid = body.uuid as string | undefined
      const name = body.name as string | undefined
      if (!uuid || !name) {
        throw new Error('Microsoft login requires UUID and Name')
      }
      const res = await fetch('https://api.minecraftservices.com/minecraft/profile', {
        headers: { Authorization: `Bearer ${authtoken}` },
        signal: AbortSignal.timeout(10000),
      })
      if (res.status !== 200) throw new Error(`Microsoft verification failed. HTTP code: ${res.status}`)
      const data = (await res.json()) as { id?: string; name?: string }
      if (!data.id || !data.name) throw new Error('Invalid API response')
      const apiUuid = data.id.replace(/-/g, '')
      const inputUuid = (uuid ?? '').replace(/-/g, '')
      if (apiUuid.toLowerCase() !== inputUuid.toLowerCase() || data.name !== name) {
        throw new Error('Identity information mismatch')
      }
      await processSuccessfulLogin(reply, username!, apiUuid, ip)
    } else if (logintype === 'ClearCraft' || logintype === 'RainCraft') {
      const endpoint =
        logintype === 'ClearCraft'
          ? 'https://skins.clearcraft.cn/api/yggdrasil/authserver/validate'
          : 'https://skin.ineko.cc/api/yggdrasil/authserver/validate'
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessToken: authtoken }),
        signal: AbortSignal.timeout(10000),
      })
      if (res.status !== 204) throw new Error(`${logintype} verification failed. HTTP code: ${res.status}`)
      await processSuccessfulLogin(reply, username!, null, ip)
    } else {
      throw new Error(`Unsupported login type: ${logintype}`)
    }
  } catch (e) {
    await rateLimiter.recordLoginAttempt(username, ip, false)
    sendError(reply, (e as Error).message)
  }
}

/* ---------------- 传统登录 ---------------- */
async function handleTraditionalLogin(
  reply: FastifyReply,
  body: Record<string, unknown>,
  ip: string,
): Promise<void> {
  const usernameOrEmail = (body.username as string | undefined) ?? ''
  const password = (body.password as string | undefined) ?? ''

  if (!usernameOrEmail || !password) {
    await rateLimiter.recordLoginAttempt(usernameOrEmail, ip, false)
    sendError(reply, 'Missing required data')
    return
  }

  try {
    const user = await findUserByUsernameOrEmail(usernameOrEmail)
    if (user) {
      const ok = await verifyPassword(password, user.password)
      if (ok) {
        if (!(await checkClearCraftUserExists(user.username, user.uuid))) {
          await deleteUserAndDenyLogin(reply, user.username, 'User does not exist in ClearCraft system')
          return
        }
        await rateLimiter.recordLoginAttempt(user.username, ip, true)
        await updateUserAndGenerateToken(reply, user, ip)
      } else {
        await handleClearCraftPasswordVerification(reply, user, usernameOrEmail, password, ip)
      }
    } else {
      await handleClearCraftUserMigration(reply, usernameOrEmail, password, ip)
    }
  } catch (e) {
    await rateLimiter.recordLoginAttempt(usernameOrEmail, ip, false)
    sendError(reply, (e as Error).message)
  }
}

async function checkClearCraftUserExists(username: string, uuid?: string): Promise<boolean> {
  if (!hasPool('ClearCraft_SQL')) throw new Error('ClearCraft database connection not available')
  const pool = getClearCraftSQLPool()
  const table = getClearCraftSQLPrefix() + 'players'
  const [rows1] = await pool.execute(`SELECT 1 FROM \`${table}\` WHERE player_name = ? LIMIT 1`, [username])
  if ((rows1 as unknown[]).length > 0) return true
  if (uuid) {
    const [rows2] = await pool.execute(`SELECT 1 FROM \`${table}\` WHERE uuid = ? LIMIT 1`, [uuid])
    if ((rows2 as unknown[]).length > 0) return true
  }
  return false
}

async function deleteUserAndDenyLogin(reply: FastifyReply, username: string, message: string): Promise<void> {
  const p = getWebSitePrefix()
  await getWebSitePool().execute(`DELETE FROM \`${p}users\` WHERE username = ?`, [username])
  await getWebSitePool().execute(`DELETE FROM \`${p}token\` WHERE username = ?`, [username])
  sendError(reply, message)
}

async function findUserByUsernameOrEmail(
  u: string,
): Promise<{ username: string; password: string; uuid: string } | null> {
  const p = getWebSitePrefix()
  const [rows] = await getWebSitePool().execute(
    `SELECT * FROM \`${p}users\` WHERE username = ? OR email = ? LIMIT 1`,
    [u, u],
  )
  return (rows as Array<{ username: string; password: string; uuid: string }>)[0] ?? null
}

async function findUserByUsername(u: string): Promise<{ username: string; password: string; uuid: string } | null> {
  const p = getWebSitePrefix()
  const [rows] = await getWebSitePool().execute(`SELECT * FROM \`${p}users\` WHERE username = ? LIMIT 1`, [u])
  return (rows as Array<{ username: string; password: string; uuid: string }>)[0] ?? null
}

async function findClearCraftUser(u: string): Promise<{ player_name: string; password: string; uuid?: string } | null> {
  if (!hasPool('ClearCraft_SQL')) return null
  const table = getClearCraftSQLPrefix() + 'players'
  const [rows] = await getClearCraftSQLPool().execute(`SELECT * FROM \`${table}\` WHERE player_name = ? LIMIT 1`, [u])
  return (rows as Array<{ player_name: string; password: string; uuid?: string }>)[0] ?? null
}

async function handleClearCraftPasswordVerification(
  reply: FastifyReply,
  user: { username: string; password: string; uuid: string },
  usernameOrEmail: string,
  password: string,
  ip: string,
): Promise<void> {
  const ccUser = await findClearCraftUser(usernameOrEmail)
  if (ccUser && ccUser.password === password) {
    if (!(await checkClearCraftUserExists(ccUser.player_name, ccUser.uuid))) {
      await deleteUserAndDenyLogin(reply, user.username, 'User does not exist in ClearCraft system')
      return
    }
    const hashed = await hashPassword(password)
    await updateUserPassword(user.username, hashed)
    await updateUserAndGenerateToken(reply, user, ip)
  } else {
    sendError(reply, 'Password error')
  }
}

async function handleClearCraftUserMigration(
  reply: FastifyReply,
  usernameOrEmail: string,
  password: string,
  ip: string,
): Promise<void> {
  const ccUser = await findClearCraftUser(usernameOrEmail)
  if (!ccUser) {
    sendError(reply, 'User not found')
    return
  }
  if (ccUser.password !== password) {
    sendError(reply, 'Password error')
    return
  }
  if (!(await checkClearCraftUserExists(ccUser.player_name, ccUser.uuid))) {
    sendError(reply, 'User does not exist in ClearCraft system')
    return
  }
  await migrateUserFromClearCraft(ccUser, ip)
  const { token, expiration_time } = await issueToken(ccUser.player_name, ccUser.uuid ?? null)
  sendSuccess(reply, token, expiration_time)
}

async function processSuccessfulLogin(
  reply: FastifyReply,
  username: string,
  uuid: string | null,
  ip: string,
): Promise<void> {
  let user = await findUserByUsername(username)
  if (!user) {
    const ccUser = await findClearCraftUser(username)
    if (!ccUser) {
      sendError(reply, 'User does not exist in our system')
      return
    }
    if (!(await checkClearCraftUserExists(ccUser.player_name, ccUser.uuid))) {
      sendError(reply, 'User does not exist in ClearCraft system')
      return
    }
    await migrateUserFromClearCraft(ccUser, ip)
    user = { username: ccUser.player_name, password: '', uuid: ccUser.uuid ?? '' }
  } else {
    if (!(await checkClearCraftUserExists(user.username, user.uuid))) {
      await deleteUserAndDenyLogin(reply, user.username, 'User does not exist in ClearCraft system')
      return
    }
  }

  await updateUserLastSignIn(user.username, ip)
  const { token, expiration_time } = await issueToken(user.username, user.uuid ?? uuid)
  await rateLimiter.recordLoginAttempt(user.username, ip, true)
  sendSuccess(reply, token, expiration_time)
}

async function migrateUserFromClearCraft(
  ccUser: { player_name: string; password: string; uuid?: string },
  ip: string,
): Promise<void> {
  const p = getWebSitePrefix()
  const clientId = randomHex(16)
  const now = nowStr()
  const hashed = await hashPassword(randomHex(16))
  await getWebSitePool().execute(
    `INSERT INTO \`${p}users\` (username, password, uuid, ip, last_sign_at, register_at, client_id) VALUES (?,?,?,?,?,?,?)`,
    [ccUser.player_name, hashed, ccUser.uuid ?? '', ip, now, now, clientId],
  )
}

async function updateUserPassword(username: string, hashedPassword: string): Promise<void> {
  const p = getWebSitePrefix()
  await getWebSitePool().execute(`UPDATE \`${p}users\` SET password = ? WHERE username = ?`, [
    hashedPassword,
    username,
  ])
}

async function updateUserLastSignIn(username: string, ip: string): Promise<void> {
  const p = getWebSitePrefix()
  const now = nowStr()
  await getWebSitePool().execute(`UPDATE \`${p}users\` SET ip = ?, last_sign_at = ? WHERE username = ?`, [
    ip,
    now,
    username,
  ])
}

async function updateUserAndGenerateToken(
  reply: FastifyReply,
  user: { username: string; uuid: string },
  ip: string,
): Promise<void> {
  await updateUserLastSignIn(user.username, ip)
  const { token, expiration_time } = await issueToken(user.username, user.uuid)
  sendSuccess(reply, token, expiration_time)
}

function sendSuccess(reply: FastifyReply, token: string, expiration_time: string): void {
  reply.status(200)
  reply.send({ status: 'success', message: 'Login successful', token, expiration_time })
}

function sendError(reply: FastifyReply, message: string): void {
  // 与 PHP 一致：登录错误不设置 HTTP 状态码（保持 200）
  reply.status(200)
  reply.send({ status: 'error', message })
}
