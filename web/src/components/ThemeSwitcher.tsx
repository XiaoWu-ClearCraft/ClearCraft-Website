import { Button } from '@heroui/react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faCircleDot, faMoon, faSun } from '@fortawesome/free-regular-svg-icons'
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import type { Theme } from '../lib/theme'

interface ThemeSwitcherProps {
  theme: Theme
  setTheme: (t: Theme) => void
}

const ICONS: Record<Theme, { icon: IconDefinition; label: string }> = {
  light: { icon: faSun, label: '浅色' },
  dark: { icon: faMoon, label: '深色' },
  system: { icon: faCircleDot, label: '跟随系统' },
}

export default function ThemeSwitcher({ theme, setTheme }: ThemeSwitcherProps) {
  const order: Theme[] = ['light', 'dark', 'system']
  const next = order[(order.indexOf(theme) + 1) % order.length]

  return (
    <Button
      isIconOnly
      aria-label={`切换主题（当前：${ICONS[theme].label}）`}
      onPress={() => setTheme(next)}
      className="rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]"
    >
      <FontAwesomeIcon icon={ICONS[theme].icon} />
    </Button>
  )
}
