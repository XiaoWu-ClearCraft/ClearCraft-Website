import { Spinner, Switch } from '@heroui/react'
import { useEffect, useRef, useState } from 'react'
import { createSkinViewer, type SkinViewer } from '../skinviewer/skinviewer'

export type Animation = 'none' | 'walk' | 'run'

interface SkinViewer3DProps {
  skinUrl: string
  compact?: boolean
  animation?: Animation
}

export default function SkinViewer3D({ skinUrl, compact, animation: animationProp }: SkinViewer3DProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<SkinViewer | null>(null)
  const dragRef = useRef({ startX: 0, startY: 0, defX: 0, defY: 0, down: false })

  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [rotating, setRotating] = useState(false)
  const [skeleton, setSkeleton] = useState(true)

  const currentAnimation = animationProp ?? 'walk'

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let cancelled = false
    // 清掉上次可能残留的皮肤 DOM（StrictMode/HMR 场景下）    container.querySelectorAll('.d-skin-container').forEach((node) => node.remove())
    setLoading(true)
    setError(null)

    createSkinViewer(container, skinUrl)
      .then((viewer) => {
        if (cancelled) return
        viewerRef.current = viewer
        setLoading(false)
      })
      .catch((e) => {
        if (cancelled) return
        setError(e instanceof Error ? e.message : '皮肤加载失败')
        setLoading(false)
      })

    return () => {
      cancelled = true
      viewerRef.current = null
      container.innerHTML = ''
    }
  }, [skinUrl])

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const viewer = viewerRef.current
    if (!viewer) return
    const { clientX, clientY } = e
    dragRef.current.startX = clientX
    dragRef.current.startY = clientY
    const [a, b] = viewer.getMainRotate()
    dragRef.current.defX = a
    dragRef.current.defY = b
    dragRef.current.down = true
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const viewer = viewerRef.current
    if (!viewer || !dragRef.current.down) return
    const deltaX = e.clientX - dragRef.current.startX
    const deltaY = e.clientY - dragRef.current.startY
    viewer.setMainRotate(dragRef.current.defX - deltaY, dragRef.current.defY + deltaX, 0)
  }

  const handlePointerUp = () => {
    dragRef.current.down = false
  }

  const animationClasses = [
    rotating ? 'd-skin-aciton-rotate' : '',
    skeleton && currentAnimation !== 'none' ? (currentAnimation === 'walk' ? 'd-skin-aciton-walk' : 'd-skin-aciton-run') : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={`flex flex-col gap-3 ${compact ? '' : 'flex-1'}`}>
      <div
        className={`cc-skin-box relative overflow-hidden rounded-lg bg-[var(--surface-secondary)] ${
          compact ? 'mx-auto aspect-[2/3] h-52 w-40' : 'mx-auto aspect-[2/3] min-h-0 w-auto max-w-full flex-1'
        }`}
      >
        <div
          ref={containerRef}
          className={`absolute inset-0 cursor-grab touch-none active:cursor-grabbing ${animationClasses}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
        />
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="flex items-center gap-2">
              <Spinner size="sm" />
              <span className="text-sm text-neutral-500">正在加载皮肤...</span>
            </div>
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4">
            <span className="text-center text-sm text-danger">{error}</span>
            {skinUrl && (
              <img
                src={skinUrl}
                alt="皮肤"
                className="max-h-full max-w-full rounded-lg"
                style={{ imageRendering: 'pixelated' }}
              />
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Switch isSelected={rotating} onChange={(v) => setRotating(v)}>
          <Switch.Content>
            旋转
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
          </Switch.Content>
        </Switch>
        <Switch isSelected={skeleton} onChange={(v) => setSkeleton(v)}>
          <Switch.Content>
            骨骼动画
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
          </Switch.Content>
        </Switch>
      </div>
    </div>
  )
}
