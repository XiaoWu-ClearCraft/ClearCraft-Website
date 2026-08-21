import type {
  ApiResponse,
  ClientUserInfo,
  GiftRedeemResult,
  LoginSuccess,
  McStatusResponse,
  Player,
  TextContentResponse,
  UserInfo,
} from './types'
import { clearSession } from './auth'

export const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api'

/** 认证失败（HTTP 401）专属错误，调用方可据此跳转登录 */
export class AuthError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AuthError'
  }
}

/** 401 统一处理：清除会话并跳转登录页，随后抛出 AuthError */
export function handleAuthError(message: string): never {
  clearSession()
  if (!window.location.hash.startsWith('#/login')) {
    window.location.hash = '#/login'
  }
  throw new AuthError(message)
}

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { message?: string } | null
    if (data?.message) return data.message
  } catch {
    /* ignore */
  }
  return fallback
}

export function avatarUrl(username: string, size: number): string {
  return `${API_BASE}/avatar/${encodeURIComponent(username)}?size=${size}`
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init)
  if (response.status === 401) {
    const msg = await parseErrorMessage(response, '登录已失效，请重新登录')
    return handleAuthError(msg)
  }
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, `请求失败: HTTP ${response.status}`))
  }
  return (await response.json()) as T
}

export async function loginPassword(username: string, password: string): Promise<ApiResponse<LoginSuccess>> {
  const formData = new FormData()
  formData.append('username', username)
  formData.append('password', password)
  return request('/auth/login', { method: 'POST', body: formData })
}

export async function loginWithAuthToken(userInfo: ClientUserInfo): Promise<ApiResponse<LoginSuccess>> {
  const params = new URLSearchParams()
  params.append('logintype', userInfo.loginType === '微软账户' ? 'Microsoft' : userInfo.loginType)
  params.append('username', userInfo.username)
  params.append('name', userInfo.username)
  params.append('uuid', userInfo.uuid)
  params.append('authtoken', userInfo.AuthToken)
  return request('/auth/login', { method: 'POST', body: params })
}

export async function validateToken(token: string): Promise<ApiResponse> {
  return request('/auth/token/validate', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  })
}

export async function refreshToken(token: string): Promise<ApiResponse<LoginSuccess>> {
  return request('/auth/token/refresh', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  })
}

export async function getUserInfo(token: string): Promise<ApiResponse<UserInfo>> {
  return request('/user/info', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  })
}

export async function refreshClientId(token: string): Promise<ApiResponse<{ client_id: string }>> {
  return request('/user/refresh-client', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
}

export async function getPlayers(
  token: string,
  params: { page?: number; per_page?: number; sort?: string; dir?: string; q?: string } = {},
): Promise<ApiResponse<{ players: Player[]; total: number; page: number; per_page: number; total_pages: number }>> {
  const qs = new URLSearchParams()
  if (params.page) qs.set('page', String(params.page))
  if (params.per_page) qs.set('per_page', String(params.per_page))
  if (params.sort) qs.set('sort', params.sort)
  if (params.dir) qs.set('dir', params.dir)
  if (params.q) qs.set('q', params.q)
  const query = qs.toString() ? `?${qs.toString()}` : ''
  return request(`/players/list${query}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  })
}

export async function redeemGiftCode(token: string, code: string): Promise<ApiResponse<GiftRedeemResult>> {
  return request('/giftcode/redeem', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Bearer ${token}`,
    },
    body: `code=${encodeURIComponent(code)}`,
  })
}

export async function getBulletin(): Promise<TextContentResponse> {
  return request('/text/bulletin')
}

export async function getUpdateLog(): Promise<TextContentResponse> {
  return request('/text/update-log')
}

export async function getServerStatus(): Promise<McStatusResponse> {
  const response = await fetch('https://api.mcstatus.io/v2/status/java/mc.clearcraft.cn')
  if (!response.ok) {
    throw new Error(`获取服务器状态失败: HTTP ${response.status}`)
  }
  return (await response.json()) as McStatusResponse
}

/* ---------------- 通知 ---------------- */

export interface NotificationItem {
  id: number
  target_username: string
  sender: string | null
  type: string
  title: string
  content: string | null
  is_read: number
  created_at: string
}

export interface AdminUser {
  id: number
  username: string
  nickname: string | null
  uuid: string
  email: string | null
  permission: number
  client_id: string
  register_at: string
}

export interface PluginInfo {
  dir: string
  name: string
  version: string
  main: string
  enabled: boolean
}

export interface Appeal {
  id: number
  ban_id: string
  reason: string
  username: string
  appeal_time: string
  attachments: { name: string; path: string; size: number }[]
  status: string
  decided_by: string | null
  decision_reason: string | null
  decided_at: string | null
}

async function adminRequest<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      Authorization: `Bearer ${token}`,
    },
  })
  if (response.status === 401) {
    const data = (await response.json().catch(() => ({}))) as ApiResponse
    return handleAuthError(data.message || '登录已失效，请重新登录')
  }
  const data = (await response.json().catch(() => ({}))) as ApiResponse & T
  if (!response.ok) {
    throw new Error(data.message || `请求失败: HTTP ${response.status}`)
  }
  return data
}

export function getNotifications(token: string): Promise<ApiResponse<{ notifications: NotificationItem[]; unread: number }>> {
  return adminRequest('/notification/list', token)
}

export function markNotificationsRead(token: string, ids: number[]): Promise<ApiResponse> {
  return adminRequest('/notification/read', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids }),
  })
}

export function deleteNotifications(token: string, ids: number[]): Promise<ApiResponse> {
  return adminRequest('/notification/delete', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids }),
  })
}

export function sendNotification(token: string, target: string, title: string, content: string): Promise<ApiResponse> {
  return adminRequest('/notification/send', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target, title, content }),
  })
}

export function adminListUsers(token: string): Promise<ApiResponse<{ users: AdminUser[] }>> {
  return adminRequest('/admin/user/list', token)
}

export function adminAddUser(
  token: string,
  body: { username: string; password: string; email?: string; nickname?: string },
): Promise<ApiResponse> {
  return adminRequest('/admin/user/add', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function adminDeleteUser(token: string, username: string): Promise<ApiResponse> {
  return adminRequest('/admin/user/delete', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username }),
  })
}

export function adminUpdateUser(
  token: string,
  body: { username: string; email?: string; password?: string; refresh_client_id?: boolean },
): Promise<ApiResponse> {
  return adminRequest('/admin/user/update', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function adminListPlugins(token: string): Promise<ApiResponse<{ plugins: PluginInfo[] }>> {
  return adminRequest('/admin/plugin/list', token)
}

export interface PluginConfigField {
  label: string
  type: string
  description?: string
  default?: unknown
  options?: Record<string, string>
  fields?: Record<string, PluginConfigField>
  presets?: { label: string; content: string }[]
  showWhen?: { field: string; value: string }
}

export interface HomeConfig {
  title: string
  subtitle: string
  intro_mode: 'section' | 'text'
  intro_cards: { title: string; content_html: string }[]
  intro_text_html: string
  buttons: { text: string; url: string; style: string; new_tab: boolean }[]
  sections: { title: string; id: string; nav: boolean; mode: string; content_html: string }[]
  header_links: { label: string; url: string }[]
}

export function fetchHomeConfig(): Promise<{ status: string; data: HomeConfig }> {
  return fetch(`${API_BASE}/home/config`).then((r) => r.json() as Promise<{ status: string; data: HomeConfig }>)
}

export function adminListPluginConfig(token: string): Promise<ApiResponse<{ plugins: { name: string; dir: string; configurable: boolean; storage: string | null }[] }>> {
  return adminRequest('/admin/plugin/config', token)
}

export function adminGetPluginConfig(
  token: string,
  plugin: string,
): Promise<ApiResponse<{ name: string; schema: Record<string, PluginConfigField>; values: Record<string, unknown> }>> {
  return adminRequest(`/admin/plugin/config?plugin=${encodeURIComponent(plugin)}`, token)
}

export function adminSavePluginConfig(
  token: string,
  plugin: string,
  values: Record<string, unknown>,
): Promise<ApiResponse> {
  return adminRequest('/admin/plugin/config/save', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plugin, values }),
  })
}

export function adminGetPluginConfigRaw(token: string, plugin: string): Promise<ApiResponse<{ content: string }>> {
  return adminRequest(`/admin/plugin/config/raw?plugin=${encodeURIComponent(plugin)}`, token)
}

export function adminSavePluginConfigRaw(token: string, plugin: string, content: string, check = false): Promise<ApiResponse> {
  return adminRequest('/admin/plugin/config/raw/save', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plugin, content, check }),
  })
}

export interface FileEntry {
  name: string
  is_dir: boolean
  size: number | null
  mtime: number
}

export function adminFilesList(token: string, root: string, path: string): Promise<ApiResponse<{ entries: FileEntry[]; path: string }>> {
  return adminRequest('/admin/files/list', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ root, path }),
  })
}

export function adminFileAction(token: string, body: Record<string, unknown>): Promise<ApiResponse> {
  return adminRequest('/admin/files/action', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function adminFileRead(
  token: string,
  root: string,
  path: string,
): Promise<ApiResponse<{ content: string; encoding?: 'text' | 'image' | 'base64'; mime?: string }>> {
  return adminRequest('/admin/files/action', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ root, action: 'read', target: path }),
  })
}

export function adminFileWrite(token: string, root: string, path: string, content: string): Promise<ApiResponse> {
  return adminRequest('/admin/files/action', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ root, action: 'write', target: path, content }),
  })
}

export function adminFileUpload(token: string, root: string, path: string, file: File): Promise<ApiResponse> {
  const fd = new FormData()
  fd.append('root', root)
  fd.append('path', path)
  fd.append('action', 'upload')
  fd.append('file', file)
  return adminRequest('/admin/files/action', token, { method: 'POST', body: fd })
}

export function adminGetResourcePermission(token: string, path: string): Promise<ApiResponse<{ path: string; permission: number; usernames: string }>> {
  return adminRequest('/admin/resource/permission', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path }),
  })
}

export function adminSaveResourcePermission(token: string, path: string, permission: number, usernames: string): Promise<ApiResponse> {
  return adminRequest('/admin/resource/permission/save', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, permission, usernames }),
  })
}

export function adminSetPluginEnabled(token: string, plugin: string, enabled: boolean): Promise<ApiResponse> {
  return adminRequest('/admin/plugin/set-enabled', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plugin, enabled }),
  })
}

export function adminUninstallPlugin(token: string, plugin: string): Promise<ApiResponse> {
  return adminRequest('/admin/plugin/uninstall', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plugin }),
  })
}

export async function adminInstallPluginUrl(token: string, url: string): Promise<ApiResponse> {
  const fd = new FormData()
  fd.append('url', url)
  return adminRequest('/admin/plugin/install', token, { method: 'POST', body: fd })
}

export async function adminInstallPluginFile(token: string, file: File): Promise<ApiResponse> {
  const fd = new FormData()
  fd.append('file', file)
  return adminRequest('/admin/plugin/install', token, { method: 'POST', body: fd })
}

export function adminListAppeals(token: string): Promise<ApiResponse<{ appeals: Appeal[] }>> {
  return adminRequest('/appeal/list', token)
}

export function adminDecideAppeal(
  token: string,
  appealId: number,
  action: 'approve' | 'reject',
  reason: string,
): Promise<ApiResponse> {
  return adminRequest('/appeal/decide', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ appeal_id: appealId, action, reason }),
  })
}

/* ---------------- OAuth2 ---------------- */

export interface OAuthClient {
  id: string
  secret: string
  name: string
  redirect_uri: string
  scopes: string[]
  is_confidential: number
  created_at: string
  created_by: string | null
}

export interface OAuthAuthorizeInfo {
  client: { id: string; name: string }
  scopes: string[]
  redirect_uri: string
  state: string | null
}

export function oauthAuthorizeInfo(params: URLSearchParams): Promise<ApiResponse<OAuthAuthorizeInfo>> {
  return fetch(`${API_BASE}/oauth/authorize?${params.toString()}`).then((r) => r.json() as Promise<ApiResponse<OAuthAuthorizeInfo>>)
}

export async function oauthAuthorizeApprove(token: string, params: URLSearchParams): Promise<ApiResponse<{ redirect_uri: string }>> {
  const res = await fetch(`${API_BASE}/oauth/authorize`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  })
  return res.json() as Promise<ApiResponse<{ redirect_uri: string }>>
}

export async function oauthAuthorizeDeny(token: string, params: URLSearchParams): Promise<ApiResponse<{ redirect_uri: string }>> {
  const res = await fetch(`${API_BASE}/oauth/authorize/deny`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  })
  return res.json() as Promise<ApiResponse<{ redirect_uri: string }>>
}

export function oauthListClients(token: string): Promise<ApiResponse<{ clients: OAuthClient[] }>> {
  return adminRequest('/oauth/clients', token)
}

export function oauthAddClient(
  token: string,
  body: { name: string; redirect_uri: string; scopes?: string[] },
): Promise<ApiResponse<{ client_id: string; client_secret: string }>> {
  return adminRequest('/oauth/clients', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function oauthDeleteClient(token: string, id: string): Promise<ApiResponse> {
  return adminRequest('/oauth/clients', token, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }),
  })
}
