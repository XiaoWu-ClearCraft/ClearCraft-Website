import type { FastifyInstance } from 'fastify'
import { getConfig } from '../config.js'
import { handleLogin } from './login.js'
import { refreshToken, validateToken } from './token.js'
import { validateLogin } from './validation.js'
import { getUserInfo, getPlayers, refreshClient } from './user.js'
import { handleAvatar } from './avatar.js'
import { getBans, getKicks, getWarnings } from './litebans.js'
import { submitAppeal, listAppeals, decideAppeal } from './appeal.js'
import { redeemGiftCode, getGiftCodeList } from './giftcode.js'
import { serverStatus } from './server.js'
import {
  listNotifications,
  readNotifications,
  deleteNotifications,
  sendNotification,
} from './notification.js'
import {
  listUsers,
  addUser,
  deleteUser,
  updateUser,
  listPlugins,
  pluginConfig,
  pluginConfigSave,
  pluginConfigRaw,
  pluginConfigRawSave,
  filesList,
  fileAction,
  resourcePermission,
  resourcePermissionSave,
  setPluginEnabled,
  uninstallPlugin,
  installPlugin,
} from './admin.js'
import {
  authorizeInfo,
  authorizeApprove,
  authorizeDeny,
  token as oauthToken,
  listClients,
  addClient,
  deleteClient,
} from './oauth.js'
import { apiRoutes, uiInjections } from '../plugin/collectors.js'
import { getPluginsDir } from '../config.js'
import fs from 'node:fs'
import path from 'node:path'

export function registerApiRoutes(app: FastifyInstance, opts: { includeRootInfo?: boolean } = {}): void {
  const cfg = getConfig()
  const frame = { Version: '2.0.0', Type: 'Node' }

  if (opts.includeRootInfo !== false) {
    app.get('/', async (_req, reply) => {
      reply.type('application/json')
      reply.send({
        ServerName: cfg.WebSite.Name,
        Version: `${frame.Version}_${frame.Type}`,
        Msg: 'Welcome to use the ClearCraft-based Player Station API',
      })
    })
  }

  /* ---------- 认证 ---------- */
  app.post('/auth/login', handleLogin)
  app.post('/auth/login/', handleLogin)
  app.get('/auth/token/validate', validateToken)
  app.post('/auth/token/refresh', refreshToken)
  app.post('/auth/validate', validateLogin)

  /* ---------- 用户 ---------- */
  app.get('/user/info', getUserInfo)
  app.post('/user/refresh-client', refreshClient)
  app.get('/players/list', getPlayers)

  /* ---------- 头像 ---------- */
  app.get('/avatar/:username', handleAvatar)

  /* ---------- LiteBans ---------- */
  app.get('/litebans/bans', getBans)
  app.get('/litebans/kicks', getKicks)
  app.get('/litebans/warnings', getWarnings)

  /* ---------- 申诉 ---------- */
  app.post('/appeal', submitAppeal)
  app.get('/appeal/list', listAppeals)
  app.post('/appeal/decide', decideAppeal)

  /* ---------- 礼包码 ---------- */
  app.post('/giftcode/redeem', redeemGiftCode)
  app.get('/giftcode/list', getGiftCodeList)

  /* ---------- 通知 ---------- */
  app.get('/notification/list', listNotifications)
  app.post('/notification/read', readNotifications)
  app.post('/notification/delete', deleteNotifications)
  app.post('/notification/send', sendNotification)

  /* ---------- 服务器状态（原生 MCPing） ---------- */
  app.get('/server/status', serverStatus)

  /* ---------- 管理后台 ---------- */
  app.get('/admin/user/list', listUsers)
  app.post('/admin/user/add', addUser)
  app.post('/admin/user/delete', deleteUser)
  app.post('/admin/user/update', updateUser)
  app.get('/admin/plugin/list', listPlugins)
  app.post('/admin/plugin/set-enabled', setPluginEnabled)
  app.post('/admin/plugin/uninstall', uninstallPlugin)
  app.post('/admin/plugin/install', installPlugin)
  app.get('/admin/plugin/config', pluginConfig)
  app.post('/admin/plugin/config/save', pluginConfigSave)
  app.get('/admin/plugin/config/raw', pluginConfigRaw)
  app.post('/admin/plugin/config/raw/save', pluginConfigRawSave)
  app.post('/admin/files/list', filesList)
  app.post('/admin/files/action', fileAction)
  app.post('/admin/resource/permission', resourcePermission)
  app.post('/admin/resource/permission/save', resourcePermissionSave)

  /* ---------- OAuth2 ---------- */
  app.post('/oauth/token', oauthToken)
  app.get('/oauth/authorize', authorizeInfo)
  app.post('/oauth/authorize', authorizeApprove)
  app.post('/oauth/authorize/deny', authorizeDeny)
  app.get('/oauth/clients', listClients)
  app.post('/oauth/clients', addClient)
  app.delete('/oauth/clients', deleteClient)

  /* ---------- 插件 UI 注入清单（按插件启停实时过滤） ---------- */
  app.get('/plugin-ui', async (_req, reply) => {
    const injections = uiInjections
      .filter((inj) => {
        if (!inj.source) return true
        // 来源插件目录带 .disabled 标记时视为已禁用，不注入
        return !fs.existsSync(path.join(getPluginsDir(), inj.source, '.disabled'))
      })
      .map(({ source, ...rest }) => rest)
    reply.type('application/json')
    reply.send({ status: 'success', data: { injections } })
  })

  /* ---------- 插件注入的 API 路由 ---------- */
  for (const [path, handler] of apiRoutes) {
    app.route({ method: ['GET', 'POST', 'DELETE'], url: `/${path}`, handler })
  }
}
