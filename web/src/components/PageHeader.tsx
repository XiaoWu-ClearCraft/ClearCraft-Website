import { Button } from '@heroui/react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faCircleLeft, faCircleRight } from '@fortawesome/free-regular-svg-icons'
import { faBars } from '@fortawesome/free-solid-svg-icons'
import { useLayout } from '../lib/layout'
import { useIsDesktop } from '../hooks/useMediaQuery'

export default function PageHeader({ title }: { title: string }) {
  const layout = useLayout()
  const isDesktop = useIsDesktop()

  const toggleButton = layout ? (
    <Button
      isIconOnly
      aria-label={isDesktop ? '切换侧栏' : '打开侧栏'}
      onPress={() => (isDesktop ? layout.toggleCollapse() : layout.openMobile())}
      className="rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]"
    >
      <FontAwesomeIcon icon={isDesktop ? (layout.collapsed ? faCircleRight : faCircleLeft) : faBars} />
    </Button>
  ) : null

  return (
    <div className="flex items-center gap-3">
      {toggleButton}
      <h2 className="text-2xl font-bold">{title}</h2>
    </div>
  )
}
