const TOKEN_KEY = 'token'
const EXPIRATION_KEY = 'expiration_time'
const COOKIE_NAME = 'cc_token'
const COOKIE_DOMAIN = '.clearcraft.cn'

function getCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'))
  return match ? decodeURIComponent(match[1]) : null
}

function canUseSharedCookie(): boolean {
  return window.location.hostname.endsWith('clearcraft.cn')
}

function setSharedCookie(token: string, maxAgeSeconds: number): void {
  document.cookie = `${COOKIE_NAME}=${encodeURIComponent(token)}; Domain=${COOKIE_DOMAIN}; Path=/; Max-Age=${maxAgeSeconds}; Secure; SameSite=Lax`
}

function clearSharedCookie(): void {
  document.cookie = `${COOKIE_NAME}=; Domain=${COOKIE_DOMAIN}; Path=/; Max-Age=0; Secure; SameSite=Lax`
  document.cookie = `${COOKIE_NAME}=; Path=/; Max-Age=0; Secure; SameSite=Lax`
}

/**
 * 获取登录 token：优先读取 .clearcraft.cn 域共享 cookie（ban/dashboard 共用一份登录状态），
 * 无 cookie 时回退到本地 localStorage（兼容旧会话）。
 */
export function getToken(): string | null {
  if (canUseSharedCookie()) {
    const cookie = getCookie(COOKIE_NAME)
    if (cookie) return cookie
  }
  return localStorage.getItem(TOKEN_KEY)
}

export function setSession(token: string, expirationTime: string): void {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(EXPIRATION_KEY, expirationTime)
  if (canUseSharedCookie()) {
    setSharedCookie(token, 30 * 86400)
  }
}

export function clearSession(): void {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(EXPIRATION_KEY)
  if (canUseSharedCookie()) {
    clearSharedCookie()
  }
}
