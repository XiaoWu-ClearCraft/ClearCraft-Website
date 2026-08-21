import fs from 'node:fs'
import path from 'node:path'
import { getConfig, getLogDir } from './config.js'
import { nowStr } from './time.js'

export const LEVEL_DEBUG = 0
export const LEVEL_INFO = 1
export const LEVEL_WARNING = 2
export const LEVEL_ERROR = 3

const LEVEL_NAMES = ['DEBUG', 'INFO', 'WARNING', 'ERROR'] as const

interface LogOptions {
  enabled: boolean
  level: number
  maxFiles: number
  file?: string
}

// 状态挂 globalThis：避免多模块实例各自写日志
const g = globalThis as unknown as {
  __ccLogOptions?: LogOptions
  __ccLogDir?: string
  __ccCurrentDate?: string
  __ccLogFile?: string
}

let options: LogOptions = g.__ccLogOptions ?? { enabled: true, level: LEVEL_INFO, maxFiles: 20 }
let logDir: string = g.__ccLogDir ?? ''
let currentDate: string = g.__ccCurrentDate ?? ''
let logFile: string = g.__ccLogFile ?? ''

function today(): string {
  const d = new Date()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

function ensureLogFile(): string {
  const date = today()
  if (date !== currentDate) {
    currentDate = date
    logFile = path.join(logDir, `application_${date}.log`)
    g.__ccCurrentDate = currentDate
    g.__ccLogFile = logFile
  }
  return logFile
}

export function initLogger(): void {
  const cfg = (getConfig().Logging as Record<string, unknown>) ?? {}
  options = {
    enabled: cfg.enabled !== false,
    level: (cfg.level as number) ?? LEVEL_INFO,
    maxFiles: (cfg.maxFiles as number) ?? 20,
    file: (cfg.file as string) ?? path.join(getLogDir(), 'application.log'),
  }
  logDir = path.dirname(options.file ?? path.join(getLogDir(), 'application.log'))
  fs.mkdirSync(logDir, { recursive: true })
  ensureLogFile()
  cleanupOldLogs()
  g.__ccLogOptions = options
  g.__ccLogDir = logDir
}

function cleanupOldLogs(): void {
  let files: string[]
  try {
    files = fs.readdirSync(logDir).filter((f) => f.startsWith('application_') && f.endsWith('.log'))
  } catch {
    return
  }
  files = files
    .map((f) => path.join(logDir, f))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
  for (const f of files.slice(options.maxFiles)) {
    try {
      fs.unlinkSync(f)
    } catch {
      /* ignore */
    }
  }
}

function caller(): string {
  const stack = new Error().stack?.split('\n').slice(3) ?? []
  for (const line of stack) {
    const m = line.trim().match(/at\s+(?:.*?\s\()?(.*?):(\d+):\d+\)?$/)
    if (m && !m[1].includes('logger')) {
      return `${path.basename(m[1])}:${m[2]}`
    }
  }
  return 'unknown'
}

function write(level: number, message: unknown): void {
  if (!options.enabled || level < options.level) return
  const ts = nowStr()
  const text = typeof message === 'string' ? message.trim() : JSON.stringify(message)
  const entry = `[${LEVEL_NAMES[level]}] {${ts}} [${caller()}] ${text}\n`
  try {
    fs.appendFileSync(ensureLogFile(), entry)
  } catch {
    /* ignore */
  }
}

export const logger = {
  debug: (m: unknown) => write(LEVEL_DEBUG, m),
  info: (m: unknown) => write(LEVEL_INFO, m),
  warning: (m: unknown) => write(LEVEL_WARNING, m),
  error: (m: unknown) => write(LEVEL_ERROR, m),
  setLevel: (l: number) => (options.level = l),
  getLogFile: () => logFile,
}
