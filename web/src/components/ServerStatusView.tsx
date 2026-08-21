import { Button, Card, Chip, Spinner } from '@heroui/react'
import { useEffect, useState } from 'react'
import { avatarUrl, getServerStatus } from '../lib/api'
import type { McStatusResponse } from '../lib/types'
import PageHeader from './PageHeader'

export default function ServerStatusView() {
  const [status, setStatus] = useState<McStatusResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = () => {
    setLoading(true)
    setError(null)
    getServerStatus()
      .then(setStatus)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  if (loading) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="服务器状态" />
        <Card>
          <Card.Content className="flex items-center justify-center py-12">
            <div className="flex items-center gap-2">
              <Spinner size="sm" />
              <span className="text-sm text-neutral-500">正在获取服务器状态...</span>
            </div>
          </Card.Content>
        </Card>
      </div>
    )
  }

  if (error || !status) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="服务器状态" />
        <Card>
          <Card.Content className="flex flex-col items-center gap-3 py-12">
            <Chip color="danger" variant="soft">
              {error ?? '无法获取服务器状态'}
            </Chip>
            <Button variant="outline" size="sm" onPress={load}>
              重试
            </Button>
          </Card.Content>
        </Card>
      </div>
    )
  }

  const online = status.online
  const players = status.players ?? { online: 0, max: 0, list: [] }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="服务器状态" />
      <Card className="h-full">
        <Card.Header className="flex items-center gap-2">
        {online ? (
          <Chip color="success" size="sm">
            在线
          </Chip>
        ) : (
          <Chip color="danger" size="sm">
            离线
          </Chip>
        )}
        <span className="text-base font-semibold">服务器状态 · mc.clearcraft.cn</span>
      </Card.Header>
      <Card.Content className="gap-4">
        {online && (
          <div className="flex items-center gap-3">
            {status.icon && <img src={status.icon} alt="服务器图标" className="h-16 w-16 rounded-lg" />}
            <div>
              <div className="text-lg font-bold">{status.host}</div>
              <div className="text-sm text-neutral-500">版本：{status.version?.name_clean ?? '未知'}</div>
            </div>
          </div>
        )}

        <div className="text-sm">
          <strong>玩家数量：</strong>
          {players.online}/{players.max}
        </div>

        {players.list && players.list.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {players.list.map((player) => (
              <div
                key={player.uuid ?? player.name_clean ?? player.name}
                className="flex items-center gap-1 rounded-full bg-[var(--surface-secondary)] px-2 py-1 text-sm"
              >
                <img
                  src={player.name_clean ? avatarUrl(player.name_clean, 40) : undefined}
                  alt={player.name_clean ?? player.name}
                  className="h-5 w-5 rounded-[5px]"
                  referrerPolicy="no-referrer"
                />
                <span dangerouslySetInnerHTML={{ __html: player.name_html ?? player.name }} />
              </div>
            ))}
          </div>
        )}

        {online && status.motd?.html && (
          <div>
            <div className="mb-1 text-sm font-semibold">MOTD</div>
            <div
              className="whitespace-pre-wrap rounded-lg bg-[var(--surface-secondary)] p-3 font-mono text-sm"
              dangerouslySetInnerHTML={{ __html: status.motd.html }}
            />
          </div>
        )}

        <div className="flex justify-end">
          <Button variant="outline" size="sm" onPress={load}>
            刷新
          </Button>
        </div>
      </Card.Content>
      </Card>
    </div>
  )
}
