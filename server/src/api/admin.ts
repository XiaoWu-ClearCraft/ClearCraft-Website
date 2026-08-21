import type { FastifyRequest, FastifyReply } from 'fastify'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import yaml from 'js-yaml'
import AdmZip from 'adm-zip'
import { getStorageDir, getPluginsDir } from '../config.js'
import { getWebSitePool, getWebSitePrefix } from '../db.js'
import { requirePermission } from '../auth.js'
import { hashPassword, randomHex, uuidV4 } from '../security.js'
import { isConfigurable, getPluginReal, getPluginPath, allPlugins } from '../plugin/manager.js'
import type { PluginConfigField } from '../plugin/types.js'
import { jsonBody, requestIp, respond } from '../http.js'
import { nowStr } from '../time.js'


function parseYaml(text: string): Record<string, unknown> {
  try {
    const v = yaml.load(text)
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/* ================= 用户管理 ================= */

export async function listUsers(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requirePermission(request, 1)
  const p = getWebSitePrefix()
  const [rows] = await getWebSitePool().query(
    `SELECT id, username, nickname, uuid, email, permission, client_id, register_at FROM \`${p}users\` ORDER BY id DESC`,
  )
  reply.status(200)
  reply.send({ status: 'success', data: { users: rows } })
}

export async function addUser(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requirePermission(request, 2)
  const inData = jsonBody(request)
  const username = String(inData.username ?? '').trim()
  const password = String(inData.password ?? '')
  const email = String(inData.email ?? '').trim() || null
  const nickname = String(inData.nickname ?? '').trim() || null

  if (username === '' || password === '') {
    respond(reply, 400, '用户名与密码不能为空')
    return
  }
  if (password.length < 6) {
    respond(reply, 400, '密码长度至少6位')
    return
  }
  if (!/^[a-zA-Z0-9_]+$/.test(username)) {
    respond(reply, 400, '用户名只能包含字母、数字和下划线')
    return
  }
  const p = getWebSitePrefix()
  const [rows] = await getWebSitePool().execute(
    `SELECT 1 FROM \`${p}users\` WHERE username = ? OR (email IS NOT NULL AND email = ?) LIMIT 1`,
    [username, email],
  )
  if ((rows as unknown[]).length > 0) {
    respond(reply, 400, '用户名或邮箱已存在')
    return
  }
  const hashed = await hashPassword(password)
  const uuid = uuidV4()
  const clientId = randomHex(16)
  const now = nowStr()
  const ip = requestIp(request)
  const nickVal = nickname || username
  await getWebSitePool().execute(
    `INSERT INTO \`${p}users\` (username, nickname, uuid, password, ip, email, last_sign_at, register_at, permission, client_id) VALUES (?,?,?,?,?,?,?,?,0,?)`,
    [username, nickVal, uuid, hashed, ip, email, now, now, clientId],
  )
  reply.status(200)
  reply.send({ status: 'success', message: '用户已创建' })
}

export async function deleteUser(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const auth = await requirePermission(request, 2)
  const inData = jsonBody(request)
  const username = String(inData.username ?? '').trim()
  if (username === '') {
    respond(reply, 400, '用户名不能为空')
    return
  }
  if (username === auth.username) {
    respond(reply, 400, '不能删除自己')
    return
  }
  const p = getWebSitePrefix()
  await getWebSitePool().execute(`DELETE FROM \`${p}users\` WHERE username = ?`, [username])
  await getWebSitePool().execute(`DELETE FROM \`${p}token\` WHERE username = ?`, [username])
  reply.status(200)
  reply.send({ status: 'success', message: '用户已删除' })
}

export async function updateUser(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requirePermission(request, 2)
  const inData = jsonBody(request)
  const username = String(inData.username ?? '').trim()
  if (username === '') {
    respond(reply, 400, '用户名不能为空')
    return
  }
  const p = getWebSitePrefix()
  const sets: string[] = []
  const vals: Array<string | number | null> = []

  if (Object.prototype.hasOwnProperty.call(inData, 'email')) {
    const email = String(inData.email ?? '').trim()
    sets.push('`email` = ?')
    vals.push(email !== '' ? email : null)
  }
  if (Object.prototype.hasOwnProperty.call(inData, 'password') && String(inData.password ?? '').trim() !== '') {
    const pw = String(inData.password)
    if (pw.length < 6) {
      respond(reply, 400, '密码长度至少6位')
      return
    }
    sets.push('`password` = ?')
    vals.push(await hashPassword(pw))
    await getWebSitePool().execute(`DELETE FROM \`${p}token\` WHERE username = ?`, [username])
  }
  if (inData.refresh_client_id) {
    sets.push('`client_id` = ?')
    vals.push(randomHex(16))
  }
  if (sets.length === 0) {
    respond(reply, 400, '没有需要更新的字段')
    return
  }
  vals.push(username)
  await getWebSitePool().execute(`UPDATE \`${p}users\` SET ${sets.join(', ')} WHERE username = ?`, vals)
  reply.status(200)
  reply.send({ status: 'success', message: '用户已更新' })
}

/* ================= 插件管理 ================= */

export async function listPlugins(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requirePermission(request, 2)
  const root = getPluginsDir()
  const plugins: Array<{ dir: string; name: string; version: string; main: string; enabled: boolean }> = []
  if (fs.existsSync(root)) {
    for (const dir of fs.readdirSync(root, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue
      const full = path.join(root, dir.name)
      const manifestFile = path.join(full, 'plugin.yml')
      if (!fs.existsSync(manifestFile)) continue
      const manifest = parseYaml(fs.readFileSync(manifestFile, 'utf8'))
      plugins.push({
        dir: dir.name,
        name: String(manifest.name ?? dir.name),
        version: String(manifest.version ?? '0.0.0'),
        main: String(manifest.main ?? ''),
        enabled: !fs.existsSync(path.join(full, '.disabled')),
      })
    }
  }
  reply.status(200)
  reply.send({ status: 'success', data: { plugins } })
}

export async function pluginConfig(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requirePermission(request, 2)
  const plugin = String((request.query as Record<string, string>).plugin ?? '').trim()
  if (plugin === '') {
    reply.status(200)
    reply.send({ status: 'success', data: { plugins: allPlugins() } })
    return
  }
  const inst = getPluginReal(plugin)
  if (!inst || !isConfigurable(inst)) {
    respond(reply, 404, '该插件不支持配置功能')
    return
  }
  const schema = inst.getConfigSchema()
  const dir = getPluginPath(plugin)
  if (!dir) {
    respond(reply, 404, '插件目录不存在')
    return
  }
  const file = path.join(dir, 'config.yml')
  const values: Record<string, unknown> = {}
  if (fs.existsSync(file)) {
    const parsed = parseYaml(fs.readFileSync(file, 'utf8'))
    for (const key of Object.keys(schema)) {
      values[key] = parsed[key] ?? schema[key].default ?? null
    }
  }
  reply.status(200)
  reply.send({ status: 'success', data: { name: plugin, schema, values } })
}

function coerceConfigValue(val: unknown, field: PluginConfigField, existing: unknown): unknown {
  const type = field.type ?? 'text'
  switch (type) {
    case 'number': {
      if (typeof val !== 'number' && typeof val !== 'string') return val
      const n = Number(val)
      if (Number.isNaN(n)) return val
      return String(val).includes('.') ? n : Math.trunc(n)
    }
    case 'boolean':
      return val === true || val === 'true' || val === 1 || val === '1'
    case 'list': {
      if (field.fields && Object.keys(field.fields).length) {
        if (!Array.isArray(val)) return []
        const existingArr = Array.isArray(existing) ? existing : []
        return val
          .map((item, i) => {
            if (!item || typeof item !== 'object') return null
            const e = (existingArr[i] && typeof existingArr[i] === 'object' ? existingArr[i] : {}) as Record<string, unknown>
            const out: Record<string, unknown> = {}
            for (const [fk, ff] of Object.entries(field.fields ?? {})) {
              if (Object.prototype.hasOwnProperty.call(item, fk)) {
                out[fk] = coerceConfigValue((item as Record<string, unknown>)[fk], ff, e[fk])
              }
            }
            return out
          })
          .filter((v) => v !== null)
      }
      if (typeof val === 'string') {
        return val.split('\n').map((s) => s.trim()).filter((s) => s !== '')
      }
      return Array.isArray(val) ? [...val] : []
    }
    case 'dict': {
      if (!val || typeof val !== 'object' || Array.isArray(val)) return {}
      const existingMap = existing && typeof existing === 'object' ? (existing as Record<string, unknown>) : {}
      const out: Record<string, unknown> = {}
      for (const [k, item] of Object.entries(val as Record<string, unknown>)) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          out[k] = String(item ?? '')
          continue
        }
        const e = (existingMap[k] && typeof existingMap[k] === 'object' ? existingMap[k] : {}) as Record<string, unknown>
        const sub: Record<string, unknown> = {}
        for (const [fk, ff] of Object.entries(field.fields ?? {})) {
          if (Object.prototype.hasOwnProperty.call(item, fk)) {
            sub[fk] = coerceConfigValue((item as Record<string, unknown>)[fk], ff, e[fk])
          }
        }
        out[k] = sub
      }
      return out
    }
    case 'struct': {
      if (!val || typeof val !== 'object' || Array.isArray(val)) return {}
      const existingStruct = existing && typeof existing === 'object' ? (existing as Record<string, unknown>) : {}
      const out: Record<string, unknown> = {}
      for (const [fk, ff] of Object.entries(field.fields ?? {})) {
        if (Object.prototype.hasOwnProperty.call(val, fk)) {
          out[fk] = coerceConfigValue((val as Record<string, unknown>)[fk], ff, existingStruct[fk])
        }
      }
      return out
    }
    default:
      return String(val ?? '')
  }
}

export async function pluginConfigSave(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requirePermission(request, 2)
  const inData = jsonBody(request)
  const plugin = String(inData.plugin ?? '').trim()
  const values = (inData.values as Record<string, unknown> | undefined) ?? {}
  const inst = getPluginReal(plugin)
  if (!inst || !isConfigurable(inst)) {
    respond(reply, 404, '该插件不支持配置功能')
    return
  }
  const schema = inst.getConfigSchema()
  const dir = getPluginPath(plugin)
  if (!dir) {
    respond(reply, 404, '插件目录不存在')
    return
  }
  const file = path.join(dir, 'config.yml')
  const current = fs.existsSync(file) ? parseYaml(fs.readFileSync(file, 'utf8')) : {}
  for (const key of Object.keys(schema)) {
    if (Object.prototype.hasOwnProperty.call(values, key)) {
      current[key] = coerceConfigValue(values[key], schema[key], current[key])
    }
  }
  try {
    fs.writeFileSync(file, yaml.dump(current, { indent: 4, lineWidth: -1, noRefs: true }), 'utf8')
  } catch {
    respond(reply, 500, '配置写入失败，请检查文件权限')
    return
  }
  reply.status(200)
  reply.send({ status: 'success', message: '配置已保存' })
}

export async function pluginConfigRaw(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requirePermission(request, 2)
  const plugin = String((request.query as Record<string, string>).plugin ?? '').trim()
  const dir = getPluginPath(plugin)
  if (!dir) {
    respond(reply, 404, '插件不存在')
    return
  }
  const file = path.join(dir, 'config.yml')
  if (!fs.existsSync(file)) {
    respond(reply, 404, '配置不存在')
    return
  }
  reply.status(200)
  reply.send({ status: 'success', data: { content: fs.readFileSync(file, 'utf8') } })
}

export async function pluginConfigRawSave(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requirePermission(request, 2)
  const inData = jsonBody(request)
  const plugin = String(inData.plugin ?? '').trim()
  const content = String(inData.content ?? '')
  const dir = getPluginPath(plugin)
  if (!dir) {
    respond(reply, 404, '插件不存在')
    return
  }
  try {
    yaml.load(content)
  } catch (e) {
    respond(reply, 400, 'YAML 格式错误：' + (e as Error).message)
    return
  }
  if (inData.check) {
    reply.status(200)
    reply.send({ status: 'success', message: 'YAML 格式正确' })
    return
  }
  try {
    fs.writeFileSync(path.join(dir, 'config.yml'), content, 'utf8')
  } catch {
    respond(reply, 500, '写入失败，请检查文件权限')
    return
  }
  reply.status(200)
  reply.send({ status: 'success', message: '配置已保存' })
}

/* ================= 文件管理 ================= */

function resolveFileRoot(root: string): string | null {
  if (root.startsWith('plugin:')) {
    const p = getPluginPath(root.slice(7))
    if (!p) return null
    return fs.realpathSync(p) || p
  }
  if (root === 'resource') {
    const dir = path.join(getStorageDir(), 'resource')
    fs.mkdirSync(dir, { recursive: true })
    return fs.realpathSync(dir) || dir
  }
  const name = path.basename(String(root).replace(/\\/g, '/'))
  if (name === '' || name === '.' || name === '..') return null
  const dir = path.join(getStorageDir(), name)
  fs.mkdirSync(dir, { recursive: true })
  return fs.realpathSync(dir) || dir
}

function resolvePath(root: string | null, p: string): string | null {
  if (!root) return null
  try {
    const full = fs.realpathSync(path.join(root, String(p).replace(/^\/+/, '')))
    if (!full || !full.startsWith(root)) return null
    return full
  } catch {
    return null
  }
}

function rmdirSync(dir: string): void {
  if (!fs.existsSync(dir)) return
  fs.rmSync(dir, { recursive: true, force: true })
}

function copyRecursive(src: string, dst: string): void {
  if (fs.statSync(src).isDirectory()) {
    fs.mkdirSync(dst, { recursive: true })
    for (const f of fs.readdirSync(src)) {
      copyRecursive(path.join(src, f), path.join(dst, f))
    }
  } else {
    fs.copyFileSync(src, dst)
  }
}

export async function filesList(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requirePermission(request, 2)
  const inData = jsonBody(request)
  const root = resolveFileRoot(String(inData.root ?? '').trim())
  const dir = resolvePath(root, String(inData.path ?? ''))
  if (!dir || !fs.statSync(dir).isDirectory()) {
    respond(reply, 404, '目录不存在')
    return
  }
  const entries: Array<{ name: string; is_dir: boolean; size: number | null; mtime: number }> = []
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name)
    const st = fs.statSync(full)
    entries.push({ name, is_dir: st.isDirectory(), size: st.isFile() ? st.size : null, mtime: st.mtimeMs })
  }
  entries.sort((a, b) => (a.is_dir !== b.is_dir ? (a.is_dir ? -1 : 1) : a.name.localeCompare(b.name)))
  reply.status(200)
  reply.send({ status: 'success', data: { entries, path: inData.path ?? '' } })
}

const IMAGE_MIMES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
}

function isValidUtf8(buf: Buffer): boolean {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buf)
    return true
  } catch {
    return false
  }
}

export async function fileAction(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requirePermission(request, 2)

  let inData: Record<string, unknown> = {}
  let fileBuffer: Buffer | null = null
  let fileName = ''

  if (request.isMultipart()) {
    const parts = request.parts()
    for await (const part of parts) {
      if (part.type === 'file') {
        fileBuffer = await part.toBuffer()
        fileName = String(part.filename ?? '')
      } else {
        inData[part.fieldname] = part.value
      }
    }
  } else {
    inData = jsonBody(request)
  }

  const root = resolveFileRoot(String(inData.root ?? '').trim())
  if (!root) {
    respond(reply, 404, '目录不存在')
    return
  }
  const action = String(inData.action ?? '')
  const name = path.basename(String(inData.name ?? ''))
  const dir = resolvePath(root, String(inData.path ?? ''))
  if (!dir || !fs.statSync(dir).isDirectory()) {
    respond(reply, 404, '目录不存在')
    return
  }

  switch (action) {
    case 'create_dir':
      if (name === '' || fs.existsSync(path.join(dir, name))) {
        respond(reply, 400, '目录已存在或名称无效')
        return
      }
      fs.mkdirSync(path.join(dir, name), { mode: 0o775 })
      break
    case 'create_file':
      if (name === '' || fs.existsSync(path.join(dir, name))) {
        respond(reply, 400, '文件已存在或名称无效')
        return
      }
      fs.writeFileSync(path.join(dir, name), '')
      break
    case 'upload':
      if (!fileBuffer) {
        respond(reply, 400, '未选择文件')
        return
      }
      const fname = path.basename(fileName)
      fs.writeFileSync(path.join(dir, fname), fileBuffer)
      break
    case 'delete': {
      const target = resolvePath(root, String(inData.target ?? ''))
      if (!target || !fs.existsSync(target)) {
        respond(reply, 404, '目标不存在')
        return
      }
      rmdirSync(target)
      break
    }
    case 'rename': {
      const target = resolvePath(root, String(inData.target ?? ''))
      const newName = path.basename(String(inData.new_name ?? ''))
      if (!target || !fs.existsSync(target) || newName === '') {
        respond(reply, 400, '参数无效')
        return
      }
      fs.renameSync(target, path.join(path.dirname(target), newName))
      break
    }
    case 'read': {
      const target = resolvePath(root, String(inData.target ?? ''))
      if (!target || !fs.statSync(target).isFile()) {
        respond(reply, 404, '文件不存在')
        return
      }
      const content = fs.readFileSync(target)
      const ext = path.extname(target).slice(1).toLowerCase()
      if (IMAGE_MIMES[ext]) {
        reply.status(200)
        reply.send({
          status: 'success',
          data: { content: content.toString('base64'), encoding: 'image', mime: IMAGE_MIMES[ext] },
        })
        return
      }
      if (isValidUtf8(content)) {
        reply.status(200)
        reply.send({ status: 'success', data: { content: content.toString('utf8'), encoding: 'text' } })
      } else {
        reply.status(200)
        reply.send({ status: 'success', data: { content: content.toString('base64'), encoding: 'base64' } })
      }
      return
    }
    case 'write': {
      const target = resolvePath(root, String(inData.target ?? ''))
      if (!target || !fs.statSync(target).isFile()) {
        respond(reply, 404, '文件不存在')
        return
      }
      fs.writeFileSync(target, String(inData.content ?? ''))
      break
    }
    case 'paste': {
      const srcRoot = resolveFileRoot(String(inData.sourceRoot ?? ''))
      const src = resolvePath(srcRoot, String(inData.sourcePath ?? ''))
      if (!src || !fs.existsSync(src)) {
        respond(reply, 404, '源不存在')
        return
      }
      const base = path.basename(src)
      let dest = path.join(dir, base)
      const ext = path.extname(base)
      if (fs.existsSync(dest)) {
        const stem = path.basename(base, ext)
        dest = path.join(dir, `${stem}_copy${ext}`)
      }
      if (inData.cut) {
        fs.renameSync(src, dest)
      } else {
        copyRecursive(src, dest)
      }
      break
    }
    default:
      respond(reply, 400, '未知操作')
      return
  }
  reply.status(200)
  reply.send({ status: 'success', message: '操作成功' })
}

/* ================= 资源权限 ================= */

async function ensureResourcePermissionTable(): Promise<void> {
  const p = getWebSitePrefix()
  await getWebSitePool().query(`CREATE TABLE IF NOT EXISTS \`${p}resource_permissions\` (
    \`path\` VARCHAR(500) NOT NULL,
    \`permission\` TINYINT NOT NULL DEFAULT 0,
    \`usernames\` TEXT NULL,
    PRIMARY KEY (\`path\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)
}

export async function resourcePermission(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requirePermission(request, 2)
  await ensureResourcePermissionTable().catch(() => undefined)
  const inData = jsonBody(request)
  const p = getWebSitePrefix()
  const rpath = String(inData.path ?? '').trim()
  const [rows] = await getWebSitePool().execute(`SELECT * FROM \`${p}resource_permissions\` WHERE path = ?`, [rpath])
  const row = (rows as Array<{ permission: number; usernames: string | null }>)[0]
  reply.status(200)
  reply.send({
    status: 'success',
    data: { path: rpath, permission: Number(row?.permission ?? 0), usernames: row?.usernames ?? '' },
  })
}

export async function resourcePermissionSave(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requirePermission(request, 2)
  await ensureResourcePermissionTable().catch(() => undefined)
  const inData = jsonBody(request)
  const rpath = String(inData.path ?? '').trim()
  const permission = Number(inData.permission ?? 0)
  const usernames = String(inData.usernames ?? '').trim()
  if (rpath === '') {
    respond(reply, 400, '路径无效')
    return
  }
  const p = getWebSitePrefix()
  if (permission <= 0 && usernames === '') {
    await getWebSitePool().execute(`DELETE FROM \`${p}resource_permissions\` WHERE path = ?`, [rpath])
  } else {
    await getWebSitePool().execute(
      `INSERT INTO \`${p}resource_permissions\` (path, permission, usernames) VALUES (?,?,?)
       ON DUPLICATE KEY UPDATE permission=VALUES(permission), usernames=VALUES(usernames)`,
      [rpath, permission, usernames],
    )
  }
  reply.status(200)
  reply.send({ status: 'success', message: '权限已保存' })
}

/* ================= 插件启停/安装 ================= */

export async function setPluginEnabled(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requirePermission(request, 2)
  const inData = jsonBody(request)
  const dir = path.basename(String(inData.plugin ?? ''))
  const enabled = !!inData.enabled
  const full = path.join(getPluginsDir(), dir)
  if (dir === '' || !fs.existsSync(full) || !fs.statSync(full).isDirectory()) {
    respond(reply, 400, '插件不存在')
    return
  }
  const marker = path.join(full, '.disabled')
  if (enabled) {
    if (fs.existsSync(marker)) fs.unlinkSync(marker)
  } else {
    if (!fs.existsSync(marker)) fs.writeFileSync(marker, `disabled by admin ${nowStr()}`)
  }
  reply.status(200)
  reply.send({ status: 'success', message: enabled ? '插件已启用' : '插件已禁用' })
}

export async function uninstallPlugin(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requirePermission(request, 2)
  const inData = jsonBody(request)
  const dir = path.basename(String(inData.plugin ?? ''))
  const full = path.join(getPluginsDir(), dir)
  if (dir === '' || !fs.existsSync(full) || !fs.statSync(full).isDirectory()) {
    respond(reply, 400, '插件不存在')
    return
  }
  rmdirSync(full)
  if (fs.existsSync(full)) {
    respond(reply, 500, '删除失败：目录权限不足，请检查插件目录属主')
    return
  }
  reply.status(200)
  reply.send({ status: 'success', message: `插件 ${dir} 已卸载` })
}

async function findPluginDir(tmpDir: string): Promise<string | null> {
  if (fs.existsSync(path.join(tmpDir, 'plugin.yml'))) return tmpDir
  for (const e of fs.readdirSync(tmpDir)) {
    const sub = path.join(tmpDir, e)
    if (!fs.statSync(sub).isDirectory()) continue
    if (fs.existsSync(path.join(sub, 'plugin.yml'))) return sub
    for (const e2 of fs.readdirSync(sub)) {
      const sub2 = path.join(sub, e2)
      if (fs.statSync(sub2).isDirectory() && fs.existsSync(path.join(sub2, 'plugin.yml'))) return sub2
    }
  }
  return null
}

function mainClassFileExists(pluginDir: string, main: string): boolean {
  const rel = main.replace(/\\/g, '/') + '.php'
  for (const sub of ['', '/src', '/classes']) {
    if (fs.existsSync(path.join(pluginDir + sub, rel))) return true
  }
  const base = main.replace(/\\/g, '/').split('/').pop()
  const stack = [pluginDir]
  while (stack.length) {
    const cur = stack.pop()!
    for (const f of fs.readdirSync(cur)) {
      const full = path.join(cur, f)
      if (fs.statSync(full).isDirectory()) {
        stack.push(full)
      } else if (f.endsWith('.php') && fs.readFileSync(full, 'utf8').includes(`class ${base}`)) {
        return true
      }
    }
  }
  return false
}

export async function installPlugin(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requirePermission(request, 2)
  const root = getPluginsDir()
  fs.mkdirSync(root, { recursive: true })

  let zipBuffer: Buffer | null = null
  if (request.isMultipart()) {
    const parts = request.parts()
    for await (const part of parts) {
      if (part.type === 'file') {
        zipBuffer = await part.toBuffer()
      }
    }
  } else {
    const inData = jsonBody(request)
    const url = String(inData.url ?? '').trim()
    if (url === '') {
      respond(reply, 400, '请提供 zip URL 或上传 zip 文件')
      return
    }
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      respond(reply, 400, 'URL 无效')
      return
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      respond(reply, 400, 'URL 无效')
      return
    }
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60000) })
      if (!res.ok) {
        respond(reply, 400, `下载失败（HTTP ${res.status}）`)
        return
      }
      zipBuffer = Buffer.from(await res.arrayBuffer())
    } catch {
      respond(reply, 400, '下载失败（HTTP 0）')
      return
    }
  }

  if (!zipBuffer) {
    respond(reply, 400, '请提供 zip URL 或上传 zip 文件')
    return
  }
  if (zipBuffer.length > 20 * 1024 * 1024) {
    respond(reply, 400, '文件过大（限制 20MB）')
    return
  }

  let zip: AdmZip
  try {
    zip = new AdmZip(zipBuffer)
  } catch {
    respond(reply, 400, '无法打开 zip 文件')
    return
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'plug_'))
  try {
    zip.extractAllTo(tmpDir, true)
  } catch {
    rmdirSync(tmpDir)
    respond(reply, 400, '无法解压 zip 文件')
    return
  }

  const pluginDir = await findPluginDir(tmpDir)
  if (!pluginDir) {
    rmdirSync(tmpDir)
    respond(reply, 400, '不是有效的插件包（缺少 plugin.yml）')
    return
  }
  const manifest = parseYaml(fs.readFileSync(path.join(pluginDir, 'plugin.yml'), 'utf8'))
  const main = String(manifest.main ?? '')
  if (main === '' || !mainClassFileExists(pluginDir, main)) {
    rmdirSync(tmpDir)
    respond(reply, 400, '插件缺少有效的 main 主类，无法安装')
    return
  }
  const name = String(manifest.name ?? '') || path.basename(pluginDir)
  if (!/^[a-zA-Z0-9_-]+$/.test(name)) {
    rmdirSync(tmpDir)
    respond(reply, 400, '插件名不合法')
    return
  }
  const dest = path.join(root, name)
  if (fs.existsSync(dest)) {
    rmdirSync(tmpDir)
    respond(reply, 400, `插件目录 ${name} 已存在`)
    return
  }
  fs.renameSync(pluginDir, dest)
  rmdirSync(tmpDir)
  reply.status(200)
  reply.send({ status: 'success', message: `插件 ${name} 安装成功` })
}
