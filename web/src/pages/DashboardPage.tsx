import { Button, Spinner, Toast } from '@heroui/react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faBell } from '@fortawesome/free-regular-svg-icons'
import { useEffect, useState } from 'react'
import { Navigate, Outlet, useNavigate } from 'react-router-dom'
import Sidebar from '../components/Sidebar'
import ThemeSwitcher from '../components/ThemeSwitcher'
import { UserProvider } from '../hooks/useUser'
import { useUnreadNotifications } from '../hooks/useUnreadNotifications'
import { LayoutContext, type LayoutActions } from '../lib/layout'
import { getUserInfo, AuthError } from '../lib/api'
import { clearSession, getToken } from '../lib/auth'
import { useTheme } from '../lib/theme'
import type { UserInfo } from '../lib/types'

export default function DashboardPage() {
  const navigate = useNavigate()
  const { theme, setTheme } = useTheme()
  const [user, setUser] = useState<UserInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const unreadCount = useUnreadNotifications()
  const token = getToken()

  const layoutActions: LayoutActions = {
    collapsed: sidebarCollapsed,
    toggleCollapse: () => setSidebarCollapsed((v) => !v),
    openMobile: () => setMobileOpen(true),
  }

  useEffect(() => {
    if (!token) {
      navigate('/login', { replace: true })
      return
    }
    let cancelled = false
    getUserInfo(token)
      .then((data) => {
        if (cancelled) return
        if (data.status === 'success' && data.data) {
          setUser(data.data)
        } else {
          // 共享 cookie 可能已被另一个子域登录更新为新 token：直接重载以采用新 token，避免误清会话
          const current = getToken()
          if (current && current !== token) {
            window.location.reload()
            return
          }
          clearSession()
          if (!cancelled) navigate('/login', { replace: true })
        }
      })
      .catch((e) => {
        // 认证失败：清除会话并跳转登录，避免卡在加载态
        if (e instanceof AuthError) {
          clearSession()
          if (!cancelled) navigate('/login', { replace: true })
          return
        }
        /* 网络错误时保留页面，后续请求再处理 */
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token, navigate])

  if (!token) {
    return <Navigate to="/login" replace />
  }

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-2">
        <Spinner size="sm" />
        <span className="text-sm text-neutral-500">正在加载用户信息...</span>
      </div>
    )
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-[var(--background)]">
      <Toast.Provider placement="bottom end" />
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <Sidebar
        user={user}
        theme={theme}
        setTheme={setTheme}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onLogout={() => setUser(null)}
      />

      <main className="relative flex flex-1 flex-col overflow-hidden">
        <div className="absolute right-4 top-4 z-20 flex items-center gap-2">
          <div className="relative">
            <Button
              isIconOnly
              aria-label="通知"
              onPress={() => navigate('/notifications')}
              className="rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]"
            >
              <FontAwesomeIcon icon={faBell} />
            </Button>
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </div>
          <ThemeSwitcher theme={theme} setTheme={setTheme} />
        </div>

        <div className="flex flex-1 flex-col overflow-y-auto p-4 sm:p-6">
          <LayoutContext.Provider value={layoutActions}>
            <UserProvider user={user}>
              <div className="flex flex-1 flex-col gap-4">
                <Outlet />
              </div>
            </UserProvider>
          </LayoutContext.Provider>
        </div>
      </main>
    </div>
  )
}
