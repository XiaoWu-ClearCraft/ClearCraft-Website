import { useEffect, useState } from 'react'
import { API_BASE } from '../lib/api'
import type { PluginInjection } from '../plugins/registry'

export function usePluginUi(): PluginInjection[] | null {
  const [injections, setInjections] = useState<PluginInjection[] | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch(`${API_BASE}/plugin-ui`)
      .then((r) => (r.ok ? (r.json() as Promise<{ data?: { injections?: PluginInjection[] } }>) : null))
      .then((data) => {
        if (!cancelled) setInjections(data?.data?.injections ?? [])
      })
      .catch(() => {
        if (!cancelled) setInjections([])
      })
    return () => {
      cancelled = true
    }
  }, [])

  return injections
}
