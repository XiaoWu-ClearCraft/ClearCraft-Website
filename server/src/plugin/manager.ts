import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import yaml from 'js-yaml'
import { getPluginsDir } from '../config.js'
import { logger } from '../logger.js'
import { setCollectSource } from './collectors.js'
import type { Configurable, PluginLifecycle, PluginManifest, PluginMeta } from './types.js'

const EVENT_COLLECT_ROUTES = 'plugin.collect.routes'
const EVENT_LOADED = 'plugin.loaded'
const EVENT_ENABLED = 'plugin.enabled'
const EVENT_DISABLED = 'plugin.disabled'

const plugins = new Map<string, PluginMeta>()
const listeners = new Map<string, Array<(event: { type: string; data: Record<string, unknown> }) => void>>()

function topoSort(meta: Map<string, { deps: Record<string, string> }>): string[] {
  const graph = new Map<string, Record<string, string>>()
  const degree = new Map<string, number>()
  for (const [name, m] of meta) {
    graph.set(name, m.deps)
    degree.set(name, 0)
  }
  for (const [from, deps] of graph) {
    for (const to of Object.keys(deps)) {
      if (!graph.has(to)) throw new Error(`插件 ${from} 依赖的 ${to} 未安装`)
      degree.set(from, (degree.get(from) ?? 0) + 1)
    }
  }
  const queue: string[] = []
  for (const [n, d] of degree) if (d === 0) queue.push(n)
  const sorted: string[] = []
  while (queue.length) {
    const now = queue.shift()!
    sorted.push(now)
    for (const [n, deps] of graph) {
      if (deps[now] !== undefined) {
        degree.set(n, (degree.get(n) ?? 1) - 1)
        if (degree.get(n) === 0) queue.push(n)
      }
    }
  }
  if (sorted.length !== meta.size) throw new Error('插件存在循环依赖')
  return sorted
}

function fallbackToYaml(real: PluginLifecycle, manifest: PluginManifest): PluginLifecycle {
  const hasIdentity =
    typeof real.getName === 'function' && typeof real.getVersion === 'function' && typeof real.getDependencies === 'function'
  const allNull = hasIdentity && real.getName() === null && real.getVersion() === null && real.getDependencies() === null
  if (hasIdentity && !allNull) return real
  return {
    getName: () => manifest.name ?? 'unnamed',
    getVersion: () => manifest.version ?? '0.0.0',
    getDependencies: () => manifest.dependencies ?? {},
    onLoad: () => real.onLoad(),
    onEnable: () => real.onEnable(),
    onDisable: () => real.onDisable(),
  }
}

/** 按约定解析插件入口文件（优先级 main.ts > src/index.ts > main.js） */
function resolveEntry(dir: string, manifest: PluginManifest): string | null {
  const candidates = [
    'main.ts',
    'src/index.ts',
    'main.js',
    'index.ts',
    'src/main.ts',
  ]
  for (const c of candidates) {
    const full = path.join(dir, c)
    if (fs.existsSync(full)) return full
  }
  // 兜底：插件 yml 里的 main 字段（PHP 类名），尝试找同名 .ts/.js
  if (manifest.main) {
    const base = manifest.main.replace(/\\/g, '/').split('/').pop()
    for (const c of [`${base}.ts`, `${base}.js`, `src/${base}.ts`, `src/${base}.js`]) {
      const full = path.join(dir, c)
      if (fs.existsSync(full)) return full
    }
  }
  return null
}

export async function loadAllPlugins(): Promise<void> {
  const root = getPluginsDir()
  if (!fs.existsSync(root)) return

  const pending = new Map<string, { deps: Record<string, string>; manifest: PluginManifest; dir: string }>()
  const dirs = fs.readdirSync(root, { withFileTypes: true })
  for (const d of dirs) {
    if (!d.isDirectory()) continue
    const full = path.join(root, d.name)
    if (fs.existsSync(path.join(full, '.disabled'))) continue
    const manifestFile = path.join(full, 'plugin.yml')
    if (!fs.existsSync(manifestFile)) continue
    let manifest: PluginManifest = {}
    try {
      manifest = (yaml.load(fs.readFileSync(manifestFile, 'utf8')) as PluginManifest) ?? {}
    } catch (e) {
      logger.error(`插件 ${d.name} plugin.yml 解析失败: ${(e as Error).message}`)
      continue
    }
    const name = manifest.name ?? d.name
    pending.set(name, { deps: manifest.dependencies ?? {}, manifest, dir: full })
  }

  const order = topoSort(pending)

  for (const name of order) {
    const { manifest, dir } = pending.get(name)!
    const entry = resolveEntry(dir, manifest)
    if (!entry) {
      throw new Error(`插件 ${name} 缺少入口文件（main.ts / src/index.ts）`)
    }
    const mod = (await import(pathToFileURL(entry).href)) as {
      default?: unknown
    }
    const real = mod.default as PluginLifecycle
    if (!real || typeof real.onLoad !== 'function') {
      throw new Error(`插件 ${name} 入口未默认导出插件实例`)
    }
    const inst = fallbackToYaml(real, manifest)
    plugins.set(name, { name, path: dir, manifest, instance: inst, realInstance: real, enabled: true })
    setCollectSource(path.basename(dir))
    try {
      await inst.onLoad()
    } finally {
      setCollectSource(null)
    }
    dispatch(EVENT_LOADED, { plugin: name })
    logger.info(`插件 ${inst.getName()} v${inst.getVersion()} 已加载`)
  }

  dispatch(EVENT_COLLECT_ROUTES)

  for (const name of order) {
    const meta = plugins.get(name)!
    await meta.instance.onEnable()
    dispatch(EVENT_ENABLED, { plugin: name })
  }
}

export function getPlugin(name: string): PluginLifecycle | null {
  return plugins.get(name)?.instance ?? null
}

export function getPluginReal(name: string): unknown {
  return plugins.get(name)?.realInstance ?? null
}

export function getPluginPath(name: string): string | null {
  return plugins.get(name)?.path ?? null
}

export function allPlugins(): Array<{ name: string; dir: string; configurable: boolean; storage: string | null }> {
  const list: Array<{ name: string; dir: string; configurable: boolean; storage: string | null }> = []
  for (const meta of plugins.values()) {
    const real = (meta.realInstance ?? meta.instance) as { getStorageDir?: () => string | null; getConfigSchema?: () => unknown }
    const configurable = typeof real.getConfigSchema === 'function'
    const storage = configurable && typeof real.getStorageDir === 'function' ? real.getStorageDir() : null
    list.push({ name: meta.name, dir: path.basename(meta.path), configurable, storage })
  }
  return list
}

export function on(event: string, cb: (event: { type: string; data: Record<string, unknown> }) => void): void {
  const arr = listeners.get(event) ?? []
  arr.push(cb)
  listeners.set(event, arr)
}

export function dispatch(event: string, data: Record<string, unknown> = {}): void {
  for (const cb of listeners.get(event) ?? []) cb({ type: event, data })
}

export function isConfigurable(real: unknown): real is Configurable {
  return !!real && typeof (real as Configurable).getConfigSchema === 'function'
}

export async function unloadAllPlugins(): Promise<void> {
  for (const meta of plugins.values()) {
    try {
      await meta.instance.onDisable()
    } catch {
      /* ignore */
    }
  }
  plugins.clear()
  listeners.clear()
}
