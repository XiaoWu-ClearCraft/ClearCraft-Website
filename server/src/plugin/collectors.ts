import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'
import { getConfig, getPluginsDir } from '../config.js'
import { getWebSitePool, getWebSitePrefix, hasPool } from '../db.js'
import type { Config } from '../types.js'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type mysql from 'mysql2/promise'

export type ApiHandler = (request: FastifyRequest, reply: FastifyReply) => void | Promise<void>
export type PageHandler = (
  request: FastifyRequest,
  reply: FastifyReply,
  matchedPath: string,
  subPath: string,
) => void | Promise<void>

// 状态挂在 globalThis 上：tsx/Node 原生 TS 双 loader 可能产生重复模块实例，
// 但插件与核心进程通过 globalThis 共享同一份注册表。
const g = globalThis as unknown as {
  __ccApiRoutes?: Map<string, ApiHandler>
  __ccPageRoutes?: Array<{ path: string; handler: PageHandler; host: string | null }>
  __ccUiInjections?: Array<{ slot: string; component: string; props: Record<string, unknown>; source?: string | null }>
  __ccCollectSource?: string | null
}

export const apiRoutes: Map<string, ApiHandler> = (g.__ccApiRoutes ??= new Map())
export const pageRoutes: Array<{ path: string; handler: PageHandler; host: string | null }> = (g.__ccPageRoutes ??= [])
export const uiInjections: Array<{ slot: string; component: string; props: Record<string, unknown>; source?: string | null }> =
  (g.__ccUiInjections ??= [])

/** 插件加载时由 PluginManager 设置当前来源（插件目录名），用于 UI 注入打标记。挂 globalThis 避免多实例。 */
export function setCollectSource(source: string | null): void {
  g.__ccCollectSource = source
}

/** 插件添加 UI 注入（自动附带来源标记，便于运行时按插件启停过滤） */
export function addUiInjection(injection: { slot: string; component: string; props: Record<string, unknown> }): void {
  uiInjections.push({ ...injection, source: g.__ccCollectSource ?? null })
}

/** 插件可调用的公共服务（对应 BaseServiceTrait） */
export abstract class BaseService {
  pluginDir: string
  private _config?: Record<string, unknown>

  constructor(pluginDir: string) {
    this.pluginDir = pluginDir
  }

  protected pluginConfig(): Record<string, unknown> {
    if (this._config) return this._config
    const file = path.join(this.pluginDir, 'config.yml')
    this._config = fs.existsSync(file) ? ((yaml.load(fs.readFileSync(file, 'utf8')) as Record<string, unknown>) ?? {}) : {}
    return this._config
  }

  protected systemConfig(): Config {
    return getConfig()
  }

  protected dbConn(): mysql.Pool | null {
    return hasPool('WebSite') ? getWebSitePool() : null
  }

  protected dbPrefix(): string {
    return hasPool('WebSite') ? getWebSitePrefix() : ''
  }

  protected jsonOut(reply: FastifyReply, code: number, data: Record<string, unknown>): void {
    reply.status(code)
    reply.send(data)
  }

  protected async curlGet(url: string): Promise<Record<string, unknown>> {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10000) })
      const json = (await res.json()) as Record<string, unknown>
      return json
    } catch (e) {
      return { ec: 500, em: 'CURL error: ' + (e as Error).message }
    }
  }

  protected async curlPost(
    url: string,
    payload: string,
    headers: Record<string, string> = {},
  ): Promise<Record<string, unknown>> {
    try {
      const res = await fetch(url, {
        method: 'POST',
        body: payload,
        headers: { 'Content-Type': 'application/json', ...headers },
        signal: AbortSignal.timeout(10000),
      })
      const text = await res.text()
      const decoded = (() => {
        try {
          return JSON.parse(text) as Record<string, unknown>
        } catch {
          return null
        }
      })()
      return decoded ?? { ec: res.status, em: text.slice(0, 200) }
    } catch (e) {
      return { ec: 500, em: 'CURL error: ' + (e as Error).message }
    }
  }
}
