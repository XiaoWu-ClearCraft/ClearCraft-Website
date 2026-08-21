import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'
import type { Config } from './types.js'

const REQUIRED_VERSION = '1.1.0'

// 状态挂 globalThis：避免 tsx/Node 原生 TS 双 loader 造成的多实例
const g = globalThis as unknown as { __ccRootDir?: string; __ccConfig?: Config | null }

export function initConfig(root: string): Config {
  g.__ccRootDir = root
  g.__ccConfig = loadConfigFile()
  if (g.__ccConfig.ConfigVersion !== REQUIRED_VERSION) {
    throw new Error('The configuration file version is incorrect')
  }
  return g.__ccConfig
}

function loadConfigFile(): Config {
  const file = path.join(g.__ccRootDir!, 'config.yml')
  const raw = fs.readFileSync(file, 'utf8')
  const parsed = yaml.load(raw) as Config
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('配置文件解析失败')
  }
  return parsed
}

export function getConfig(): Config {
  if (!g.__ccConfig) throw new Error('Config not initialized')
  return g.__ccConfig
}

/** 点路径写入 config 并回写 YAML 文件（对应 PHP ConfigLoader::setConfigValue） */
export function setConfigValue(key: string, value: unknown): boolean {
  const file = path.join(g.__ccRootDir!, 'config.yml')
  if (!fs.existsSync(file)) throw new Error('Configuration file not found: ' + file)

  const current = loadConfigFile()
  const keys = key.split('.')
  let node: Record<string, unknown> = current
  for (let i = 0; i < keys.length; i++) {
    const part = keys[i]
    if (i === keys.length - 1) {
      node[part] = value
    } else {
      if (!node[part] || typeof node[part] !== 'object') {
        ;(node as Record<string, unknown>)[part] = {}
      }
      node = node[part] as Record<string, unknown>
    }
  }

  const dump = yaml.dump(current, { indent: 4, lineWidth: -1, noRefs: true })
  fs.writeFileSync(file, dump, 'utf8')
  g.__ccConfig = current
  return true
}

export function getRootDir(): string {
  if (!g.__ccRootDir) throw new Error('Config not initialized')
  return g.__ccRootDir
}

export function getStorageDir(): string {
  return path.join(getRootDir(), 'storage')
}

export function getPluginsDir(): string {
  return path.join(getRootDir(), 'plugins')
}

export function getLogDir(): string {
  return path.join(getRootDir(), 'logs')
}
