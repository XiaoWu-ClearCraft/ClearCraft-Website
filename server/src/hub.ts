import { WebSocket } from 'ws'

/**
 * 轻量实时推送中枢：按用户名订阅 WebSocket，通知等事件发生时定向推送。
 * 客户端拿到事件后再拉取最新数据，避免轮询。
 */
const channels = new Map<string, Set<WebSocket>>()

function send(ws: WebSocket, payload: unknown): void {
  if (ws.readyState !== WebSocket.OPEN) return
  try {
    ws.send(JSON.stringify(payload))
  } catch {
    /* ignore */
  }
}

/** 订阅用户频道，返回退订函数 */
export function subscribe(user: string, ws: WebSocket): () => void {
  let set = channels.get(user)
  if (!set) {
    set = new Set()
    channels.set(user, set)
  }
  set.add(ws)
  return () => unsubscribe(user, ws)
}

export function unsubscribe(user: string, ws: WebSocket): void {
  const set = channels.get(user)
  if (!set) return
  set.delete(ws)
  if (set.size === 0) channels.delete(user)
}

/** 定向推送给某个用户的所有连接 */
export function publish(user: string, payload: unknown): void {
  const set = channels.get(user)
  if (!set) return
  for (const ws of set) send(ws, payload)
}

/** 广播给所有已订阅连接（如发给 all 的通知） */
export function publishAll(payload: unknown): void {
  for (const set of channels.values()) {
    for (const ws of set) send(ws, payload)
  }
}
