import { useEffect, useState } from 'react'
import { API_BASE } from '../lib/api'
import { pluginComponents, type PluginInjection, type PluginUiResponse } from '../plugins/registry'

interface PluginInjectorProps {
  slot: string
}

export default function PluginInjector({ slot }: PluginInjectorProps) {
  const [items, setItems] = useState<PluginInjection[] | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch(`${API_BASE}/plugin-ui`)
      .then((r) => (r.ok ? (r.json() as Promise<PluginUiResponse>) : null))
      .then((data) => {
        if (cancelled) return
        const injections = data?.data?.injections ?? []
        setItems(injections.filter((i) => i.slot === slot))
      })
      .catch(() => {
        if (!cancelled) setItems([])
      })
    return () => {
      cancelled = true
    }
  }, [slot])

  if (items === null) return null

  return (
    <>
      {items.map((item, index) => {
        const Component = pluginComponents[item.component]
        if (!Component) return null
        return <Component key={`${item.component}-${index}`} {...(item.props ?? {})} />
      })}
    </>
  )
}
