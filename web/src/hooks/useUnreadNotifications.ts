import { useEffect, useState } from 'react'
import { getNotifications } from '../lib/api'
import { getToken } from '../lib/auth'

/**
 * 未读通知数：WebSocket 实时推送驱动（事件触发拉取，不再 30s 轮询）。
 * 断线后自动重连；WS 不可用时退化为一次性拉取。
 */
export function useUnreadNotifications() {
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    let cancelled = false
    let ws: WebSocket | null = null
    let retryTimer: number | undefined
    const token = getToken()
    if (!token) return

    const refresh = () => {
      getNotifications(token)
        .then((d) => {
          if (!cancelled && d.data) setUnread(d.data.unread)
        })
        .catch(() => {})
    }

    const connect = () => {
      if (cancelled) return
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      ws = new WebSocket(`${proto}//${window.location.host}/ws/notifications`)
      ws.onopen = () => {
        ws?.send(JSON.stringify({ type: 'auth', token }))
      }
      ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(String(e.data)) as { type?: string; unread?: number }
          if (msg.type === 'notification:new') {
            if (typeof msg.unread === 'number') setUnread(msg.unread)
            else refresh()
          } else if (msg.type === 'unread' && typeof msg.unread === 'number') {
            setUnread(msg.unread)
          }
        } catch {
          /* ignore */
        }
      }
      ws.onclose = () => {
        if (cancelled) return
        retryTimer = window.setTimeout(connect, 15000)
      }
      ws.onerror = () => {
        ws?.close()
      }
    }

    refresh()
    connect()

    return () => {
      cancelled = true
      if (retryTimer) clearTimeout(retryTimer)
      ws?.close()
    }
  }, [])

  return unread
}
