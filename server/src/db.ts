import mysql from 'mysql2/promise'
import { getConfig } from './config.js'
import { logger } from './logger.js'
import type { MySqlConfig } from './types.js'

interface DbHandle {
  pool: mysql.Pool
  config: MySqlConfig & { Prefix?: string }
}

// 状态挂 globalThis：插件与核心进程可能分别加载本模块实例，需共享连接池
const g = globalThis as unknown as { __ccPools?: Map<string, DbHandle> }
const pools: Map<string, DbHandle> = (g.__ccPools ??= new Map())
let initialized = false

function resolveMySql(entry: {
  Type: string
  Prefix: string
  MySQL?: MySqlConfig
}): MySqlConfig | null {
  if (entry.Type === 'MySQL' && entry.MySQL) return entry.MySQL
  if (entry.Type === 'Ibid') return getConfig().Game.Database.ClearCraft_SQL.MySQL ?? null
  return null
}

function createPool(key: string, cfg: MySqlConfig): mysql.Pool {
  return mysql.createPool({
    host: cfg.Host,
    port: cfg.Port,
    user: cfg.User,
    password: cfg.Password,
    database: cfg.Name,
    charset: 'utf8mb4',
    dateStrings: true,
    decimalNumbers: true,
    connectTimeout: 5000,
    connectionLimit: 20,
    idleTimeout: 300000,
    enableKeepAlive: true,
    waitForConnections: true,
    queueLimit: 0,
    namedPlaceholders: false,
  })
}

function get(key: string): DbHandle {
  const handle = pools.get(key)
  if (!handle) throw new Error(`数据库连接 [${key}] 未初始化`)
  return handle
}

/** 初始化全部数据库连接（对应 DatabaseConnector::DatabaseConnector） */
export async function initDatabases(): Promise<void> {
  const cfg = getConfig()
  const game = cfg.Game.Database

  const connect = async (key: string, entry: { Type: string; Prefix: string; MySQL?: MySqlConfig }, label: string) => {
    const my = resolveMySql(entry)
    if (!my) {
      logger.warning(`${label} 数据库配置错误`)
      return
    }
    try {
      const pool = createPool(key, my)
      await pool.query('SELECT 1')
      pools.set(key, { pool, config: { ...my, Prefix: entry.Prefix } })
    } catch (e) {
      logger.error(`${label}数据库连接失败(已忽略): ${(e as Error).message}`)
    }
  }

  await connect('ClearCraft_SQL', game.ClearCraft_SQL, 'ClearCraft_SQL')
  await connect('CMI', game.CMI, 'CMI')
  if (game.HyperZoneLogin?.enable) await connect('HyperZoneLogin', game.HyperZoneLogin, 'HyperZoneLogin')
  if (game.LiteBans?.enable) await connect('LiteBans', game.LiteBans, 'LiteBans')
  await connect('SimpleTitle', game.SimpleTitle ?? { Type: 'Ibid', Prefix: '' }, 'SimpleTitle')

  // WebSite 数据库
  const ws = cfg.WebSite.Database
  if (ws.Type === 'MySQL' && ws.MySQL) {
    try {
      const pool = createPool('WebSite', ws.MySQL)
      await pool.query('SELECT 1')
      pools.set('WebSite', { pool, config: { ...ws.MySQL, Prefix: ws.Prefix } })
    } catch (e) {
      logger.error(`网站数据库连接失败(已忽略): ${(e as Error).message}`)
    }
  } else if (ws.Type === 'Ibid') {
    const src = get('ClearCraft_SQL')
    pools.set('WebSite', { pool: src.pool, config: { ...src.config, Prefix: ws.Prefix } })
  } else {
    logger.warning('WebSite->Database->Type项配置错误')
  }

  if (hasPool('WebSite')) {
    try {
      await ensureTablesExist()
    } catch (e) {
      logger.error(`建表失败(已忽略): ${(e as Error).message}`)
    }
  }
  initialized = true
}

export function hasPool(key: string): boolean {
  return pools.has(key)
}

export function pool(key: string): mysql.Pool {
  return get(key).pool
}

export function dbConfig(key: string): MySqlConfig & { Prefix?: string } {
  return get(key).config
}

export function prefixOf(key: string): string {
  return get(key).config.Prefix ?? ''
}

/* ---------- 便捷连接 ---------- */
export function getWebSitePool(): mysql.Pool {
  return pool('WebSite')
}
export function getWebSitePrefix(): string {
  return prefixOf('WebSite')
}
export function getClearCraftSQLPool(): mysql.Pool {
  return pool('ClearCraft_SQL')
}
export function getClearCraftSQLPrefix(): string {
  return prefixOf('ClearCraft_SQL')
}
export function getCMIPool(): mysql.Pool {
  return pool('CMI')
}
export function getCMIPrefix(): string {
  return prefixOf('CMI')
}
export function getHyperZoneLoginPool(): mysql.Pool | null {
  return hasPool('HyperZoneLogin') ? pool('HyperZoneLogin') : null
}
export function getHyperZoneLoginPrefix(): string {
  return hasPool('HyperZoneLogin') ? prefixOf('HyperZoneLogin') : ''
}
export function getLiteBansPool(): mysql.Pool | null {
  return hasPool('LiteBans') ? pool('LiteBans') : null
}
export function getLiteBansPrefix(): string {
  return hasPool('LiteBans') ? prefixOf('LiteBans') : ''
}
export function getSimpleTitlePool(): mysql.Pool | null {
  return hasPool('SimpleTitle') ? pool('SimpleTitle') : null
}

/* ---------- 建表（对应 ensureTablesExist） ---------- */
async function ensureTablesExist(): Promise<void> {
  const p = getWebSitePrefix()
  const sqls = [
    `CREATE TABLE IF NOT EXISTS \`${p}users\` (
      \`id\` INT(11) NOT NULL AUTO_INCREMENT,
      \`username\` VARCHAR(50) NOT NULL,
      \`nickname\` VARCHAR(50) DEFAULT NULL,
      \`uuid\` VARCHAR(36) NOT NULL,
      \`password\` VARCHAR(255) NOT NULL,
      \`ip\` VARCHAR(45) NOT NULL,
      \`email\` VARCHAR(100) DEFAULT NULL,
      \`last_sign_at\` DATETIME NOT NULL,
      \`register_at\` DATETIME NOT NULL,
      \`permission\` TINYINT(1) NOT NULL DEFAULT 0,
      \`client_id\` VARCHAR(255) NOT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`unique_client_id\` (\`client_id\`),
      UNIQUE KEY \`unique_email\` (\`email\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS \`${p}token\` (
      \`id\` INT(11) NOT NULL AUTO_INCREMENT,
      \`username\` VARCHAR(50) NOT NULL,
      \`uuid\` VARCHAR(36) NOT NULL,
      \`expiration_time\` DATETIME NOT NULL,
      \`token\` VARCHAR(255) NOT NULL,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS \`${p}giftcode\` (
      \`id\` INT(11) NOT NULL AUTO_INCREMENT,
      \`name\` VARCHAR(50) NOT NULL,
      \`code\` VARCHAR(255) NOT NULL,
      \`effective_time\` DATETIME,
      \`expiration_time\` DATETIME,
      \`Frequency\` INT DEFAULT NULL,
      \`money\` DECIMAL(20,2),
      \`commands\` TEXT,
      \`record\` TEXT,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE IF NOT EXISTS \`${p}rate_limits\` (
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
  ]
  for (const sql of sqls) {
    await getWebSitePool().query(sql)
  }
}

/** 优雅关闭全部连接池 */
export async function closeDatabases(): Promise<void> {
  for (const [key, h] of pools) {
    try {
      await h.pool.end()
    } catch {
      /* ignore */
    }
  }
  pools.clear()
}

export { initialized as databasesInitialized }
