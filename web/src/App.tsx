import { HashRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { useEffect } from 'react'
import DashboardPage from './pages/DashboardPage'
import LoginPage from './pages/LoginPage'
import HomePage from './pages/HomePage'
import LiteBansPage from './pages/LiteBansPage'
import HomeView from './components/HomeView'
import ServerStatusView from './components/ServerStatusView'
import GiftCodeView from './components/GiftCodeView'
import NotificationView from './components/NotificationView'
import AppealListView from './components/AppealListView'
import { PluginsTab, SendNotificationTab, UsersTab } from './components/AdminConfigView'
import PluginSettingsTab from './components/PluginSettingsTab'
import ResourceManager from './components/ResourceManager'
import OAuthClientTab from './components/OAuthClientTab'
import OAuthAuthorizePage from './pages/OAuthAuthorizePage'
import { useUser } from './hooks/useUser'

type View = 'home' | 'litebans' | 'dashboard' | 'oauth'

const TITLES: Record<View, string> = {
  home: 'ClearCraft - 插件生存服务器',
  litebans: 'ClearCraft 违规记录',
  dashboard: 'ClearCraft 控制台',
  oauth: 'ClearCraft 授权',
}

function getView(): View {
  const view = new URLSearchParams(window.location.search).get('view')
  if (view === 'home' || view === 'litebans' || view === 'oauth') return view
  const host = window.location.hostname
  // OAuth 前端 path 模式：www.clearcraft.cn/auth/oauth
  if (window.location.pathname.startsWith('/auth/oauth')) return 'oauth'
  if (host === 'www.clearcraft.cn' || host === 'clearcraft.cn') return 'home'
  if (host === 'ban.clearcraft.cn') return 'litebans'
  if (host === 'oauth.clearcraft.cn') return 'oauth'
  return 'dashboard'
}

function ProtectedAppeals() {
  const user = useUser()
  if (!user) return <Navigate to="/login" replace />
  if (user.permission < 1) return <Navigate to="/" replace />
  return <AppealListView />
}

function ProtectedAdmin() {
  const user = useUser()
  if (!user) return <Navigate to="/login" replace />
  if (user.permission < 2) return <Navigate to="/" replace />
  return <Outlet />
}

function ProtectedNotifications() {
  const user = useUser()
  if (!user) return <Navigate to="/login" replace />
  if (user.permission < 0) return <Navigate to="/" replace />
  return <NotificationView />
}

function ProtectedOAuthApps() {
  const user = useUser()
  if (!user) return <Navigate to="/login" replace />
  if (user.permission < 0) return <Navigate to="/" replace />
  return <OAuthClientTab />
}

export default function App() {
  const view = getView()

  useEffect(() => {
    document.title = TITLES[view]
  }, [view])

  if (view === 'home') {
    return (
      <HashRouter>
        <HomePage />
      </HashRouter>
    )
  }

  if (view === 'litebans') {
    return (
      <HashRouter>
        <LiteBansPage />
      </HashRouter>
    )
  }

  if (view === 'oauth') {
    return (
      <HashRouter>
        <Routes>
          <Route path="/" element={<OAuthAuthorizePage />} />
        </Routes>
      </HashRouter>
    )
  }

  return (
    <HashRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<DashboardPage />}>
          <Route index element={<HomeView />} />
          <Route path="server" element={<ServerStatusView />} />
          <Route path="giftcode" element={<GiftCodeView />} />
          <Route path="notifications" element={<ProtectedNotifications />} />
          <Route path="oauth-apps" element={<ProtectedOAuthApps />} />
          <Route path="appeals" element={<ProtectedAppeals />} />
          <Route path="admin" element={<ProtectedAdmin />}>
            <Route index element={<Navigate to="plugins" replace />} />
            <Route path="plugins" element={<PluginsTab />} />
            <Route path="plugin-settings" element={<PluginSettingsTab />} />
            <Route path="resource" element={<ResourceManager />} />
            <Route path="users" element={<UsersTab />} />
            <Route path="notify" element={<SendNotificationTab />} />
            <Route path="oauth" element={<OAuthClientTab />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  )
}
