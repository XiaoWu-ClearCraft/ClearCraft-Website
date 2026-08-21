import { Button, Chip } from '@heroui/react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import {
  faCircleLeft,
  faCircleXmark,
  faComments,
  faCreditCard,
  faFile,
  faFileLines,
  faFolder,
  faGem,
  faHardDrive,
  faHouse,
  faIdCard,
  faImages,
  faPaperPlane,
  faRectangleList,
  faUser,
} from '@fortawesome/free-regular-svg-icons'
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { NavLink, useNavigate } from 'react-router-dom'
import { useRef, useState } from 'react'
import type { UserInfo } from '../lib/types'
import { avatarUrl } from '../lib/api'
import { clearSession } from '../lib/auth'
import ThemeSwitcher from './ThemeSwitcher'
import type { Theme } from '../lib/theme'
import { useIsDesktop } from '../hooks/useMediaQuery'

interface SidebarProps {
  user: UserInfo | null
  theme: Theme
  setTheme: (t: Theme) => void
  collapsed: boolean
  mobileOpen: boolean
  onCloseMobile: () => void
  onLogout: () => void
}

const BASE_NAV_ITEMS: { to: string; label: string; icon: IconDefinition }[] = [
  { to: '/', label: '首页', icon: faHouse },
  { to: '/server', label: '服务器状态', icon: faHardDrive },
  { to: '/giftcode', label: '礼包码', icon: faCreditCard },
]

const ADMIN_NAV_ITEMS: { to: string; label: string; icon: IconDefinition }[] = [
  { to: '/admin/plugins', label: '插件管理', icon: faFolder },
  { to: '/admin/plugin-settings', label: '插件设置', icon: faRectangleList },
  { to: '/admin/users', label: '用户管理', icon: faUser },
  { to: '/admin/notify', label: '发送通知', icon: faPaperPlane },
  { to: '/admin/resource', label: '资源文件', icon: faImages },
  { to: '/admin/oauth', label: 'OAuth 应用', icon: faIdCard },
]

const EXTERNAL_LINKS: { href: string; label: string; icon: IconDefinition }[] = [
  { href: 'https://docs.mc.clearcraft.cn', label: '文档', icon: faFile },
  { href: 'https://bbs.clearcraft.cn', label: '论坛', icon: faComments },
  { href: 'https://skins.clearcraft.cn', label: '皮肤站', icon: faImages },
]

export default function Sidebar({
  user,
  theme,
  setTheme,
  collapsed,
  mobileOpen,
  onCloseMobile,
  onLogout,
}: SidebarProps) {
  const navigate = useNavigate()
  const isDesktop = useIsDesktop()
  const [view, setView] = useState<'main' | 'admin'>('main')
  const [adminReturnTo, setAdminReturnTo] = useState('/')
  const [adminMounted, setAdminMounted] = useState(false)
  const [adminVisible, setAdminVisible] = useState(false)
  const adminTimer = useRef<number | null>(null)

  // 管理员配置时强制展开侧栏
  const rail = isDesktop && collapsed && view === 'main'

  const handleLogout = () => {
    onLogout()
    clearSession()
    navigate('/login')
  }

  const handleEnterAdmin = () => {
    const cur = window.location.hash.slice(1) || '/'
    setAdminReturnTo(cur)
    if (adminTimer.current) clearTimeout(adminTimer.current)
    setAdminMounted(true)
    setAdminVisible(false)
    setView('admin')
    navigate('/admin')
    // 先以 translate-x-full 挂载，下一帧再切换到位，从而播放滑入动画
    requestAnimationFrame(() => requestAnimationFrame(() => setAdminVisible(true)))
  }

  const handleExitAdmin = () => {
    setAdminVisible(false)
    if (adminTimer.current) clearTimeout(adminTimer.current)
    adminTimer.current = window.setTimeout(() => {
      setAdminMounted(false)
      setView('main')
      navigate(adminReturnTo)
    }, 300)
  }

  const permissionText =
    user?.permission === -1
      ? { label: '封禁用户', color: 'danger' as const }
      : user?.permission === 2
        ? { label: '超级管理员', color: 'accent' as const }
        : user?.permission === 1
          ? { label: '管理员', color: 'success' as const }
          : { label: '用户', color: 'default' as const }

  const perm = user?.permission ?? -1

  const navItemClass = (isActive: boolean) =>
    `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
      rail ? 'justify-center px-2' : ''
    } ${
      isActive
        ? 'bg-accent text-accent-foreground'
        : 'text-neutral-700 hover:bg-[var(--surface-secondary)] dark:text-neutral-300'
    }`

  const asideClass = `flex h-full flex-col overflow-hidden bg-[var(--surface)] transition-all duration-300 ease-in-out ${
    isDesktop
      ? `relative shrink-0 border-r border-[var(--border)] ${rail ? 'w-16' : 'w-64'}`
      : `fixed inset-y-0 left-0 z-40 w-64 border-r border-[var(--border)] shadow-lg ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`
  }`

  const panelBase = 'absolute inset-0 flex h-full flex-col p-4 transition-transform duration-300 ease-in-out'

  return (
    <aside className={asideClass}>
      <div className="relative h-full w-full overflow-hidden">
        {/* 主面板 */}
        <div className={`${panelBase} bg-[var(--surface)] ${view === 'main' ? 'translate-x-0' : '-translate-x-full'}`}>
          <div className={`relative flex items-center py-2 ${rail ? 'justify-center' : 'justify-center'}`}>
            <FontAwesomeIcon icon={faGem} className="shrink-0 text-accent" />
            {!rail && <span className="ml-2 text-lg font-bold">ClearCraft</span>}
            {!isDesktop && (
              <Button
                isIconOnly
                size="sm"
                aria-label="关闭侧栏"
                onPress={onCloseMobile}
                className="absolute right-2 top-1/2 -translate-y-1/2"
              >
                <FontAwesomeIcon icon={faCircleXmark} />
              </Button>
            )}
          </div>

          <hr className="my-3 border-[var(--border)]" />

          <div className={`flex items-center gap-3 ${rail ? 'justify-center' : ''}`}>
            <img
              src={user ? avatarUrl(user.username, rail ? 48 : 96) : undefined}
              alt={user?.username ?? 'avatar'}
              className={`shrink-0 rounded-[5px] ${rail ? 'h-6 w-6' : 'h-12 w-12'}`}
              referrerPolicy="no-referrer"
            />
            {!rail && (
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{user?.nickname || user?.username || '未登录'}</div>
                <Chip size="sm" color={permissionText.color} variant="soft">
                  {permissionText.label}
                </Chip>
              </div>
            )}
          </div>

          <hr className="my-3 border-[var(--border)]" />

          <nav className="flex flex-1 flex-col gap-1">
            {BASE_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                title={rail ? item.label : undefined}
                onClick={() => {
                  if (!isDesktop) onCloseMobile()
                }}
                className={({ isActive }) => navItemClass(isActive)}
              >
                <FontAwesomeIcon icon={item.icon} className="w-4 shrink-0" />
                {!rail && <span>{item.label}</span>}
              </NavLink>
            ))}

            {perm >= 0 && (
              <NavLink
                to="/oauth-apps"
                title={rail ? 'OAuth 应用' : undefined}
                onClick={() => {
                  if (!isDesktop) onCloseMobile()
                }}
                className={({ isActive }) => navItemClass(isActive)}
              >
                <FontAwesomeIcon icon={faIdCard} className="w-4 shrink-0" />
                {!rail && <span>OAuth 应用</span>}
              </NavLink>
            )}

            {perm >= 1 && (
              <NavLink
                to="/appeals"
                title={rail ? '申诉列表' : undefined}
                onClick={() => {
                  if (!isDesktop) onCloseMobile()
                }}
                className={({ isActive }) => navItemClass(isActive)}
              >
                <FontAwesomeIcon icon={faFileLines} className="w-4 shrink-0" />
                {!rail && <span>申诉列表</span>}
              </NavLink>
            )}

            {perm >= 2 && (
              <button
                type="button"
                onClick={handleEnterAdmin}
                title={rail ? '管理员配置' : undefined}
                className={`${navItemClass(false)} w-full text-left`}
              >
                <FontAwesomeIcon icon={faRectangleList} className="w-4 shrink-0" />
                {!rail && <span>管理员配置</span>}
              </button>
            )}

            <hr className="my-3 border-[var(--border)]" />

            {EXTERNAL_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                target="_blank"
                rel="noreferrer"
                title={rail ? link.label : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-neutral-700 transition-colors hover:bg-[var(--surface-secondary)] dark:text-neutral-300 ${
                  rail ? 'justify-center px-2' : ''
                }`}
              >
                <FontAwesomeIcon icon={link.icon} className="w-4 shrink-0" />
                {!rail && <span>{link.label}</span>}
              </a>
            ))}
          </nav>

          <hr className="my-3 border-[var(--border)]" />

          <div className={`flex items-center ${rail ? 'flex-col gap-2' : 'justify-between'}`}>
            <ThemeSwitcher theme={theme} setTheme={setTheme} />
            <Button variant="danger-soft" size="sm" onPress={handleLogout} isIconOnly={rail}>
              <FontAwesomeIcon icon={faCircleXmark} />
              {!rail && '退出登录'}
            </Button>
          </div>
        </div>

        {/* 管理员配置面板：从右侧滑入（仅进入时挂载，退出动画结束后卸载） */}
        {perm >= 2 && adminMounted && (
          <div className={`${panelBase} bg-[var(--surface)] ${adminVisible ? 'translate-x-0' : 'translate-x-full'}`}>
            <div className="flex items-center gap-2 px-2 py-2">
              <Button isIconOnly size="sm" aria-label="返回" onPress={handleExitAdmin}>
                <FontAwesomeIcon icon={faCircleLeft} />
              </Button>
              <span className="text-lg font-bold">管理员配置</span>
            </div>

            <hr className="my-3 border-[var(--border)]" />

            <nav className="flex flex-1 flex-col gap-1">
              {ADMIN_NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => {
                    if (!isDesktop) onCloseMobile()
                  }}
                  className={({ isActive }) => navItemClass(isActive)}
                >
                  <FontAwesomeIcon icon={item.icon} className="w-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </nav>
          </div>
        )}
      </div>
    </aside>
  )
}
