import { Card, Chip, Separator } from '@heroui/react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faPalette, faUser } from '@fortawesome/free-solid-svg-icons'
import type { UserInfo } from '../lib/types'
import { avatarUrl } from '../lib/api'
import SkinViewer3D from './SkinViewer3D'

interface UserProfileViewProps {
  user: UserInfo
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <span className="text-neutral-500">{label}</span>
      <span className="truncate">{value}</span>
    </div>
  )
}

function StatCard({ value, label }: { value: string; label: string }) {
  return (
    <Card>
      <Card.Content className="items-center gap-1 py-3">
        <div className="text-lg font-bold">{value}</div>
        <div className="text-xs text-neutral-500">{label}</div>
      </Card.Content>
    </Card>
  )
}

export default function UserProfileView({ user }: UserProfileViewProps) {
  const lastLogin = user.LastLoginTime
    ? new Date(user.LastLoginTime).toLocaleString('zh-CN')
    : '从未登录'

  const permission =
    user.permission === -1
      ? { label: '封禁用户', color: 'danger' as const }
      : user.permission === 2
        ? { label: '超级管理员', color: 'accent' as const }
        : user.permission === 1
          ? { label: '管理员', color: 'success' as const }
          : { label: '用户', color: 'default' as const }

  return (
    <div className="grid h-full flex-1 gap-4 lg:grid-cols-2">
      <Card className="flex h-full flex-col">
        <Card.Header>
          <span className="flex items-center gap-2 text-base font-semibold">
            <FontAwesomeIcon icon={faUser} className="text-accent" />
            用户信息
          </span>
        </Card.Header>
        <Card.Content className="gap-4">
          <div className="flex items-center gap-4">
            <img
              src={avatarUrl(user.username, 160)}
              alt={user.username}
              className="h-20 w-20 rounded-[5px]"
              referrerPolicy="no-referrer"
            />
            <div>
              <div className="text-lg font-bold">{user.nickname || user.username}</div>
              <Chip size="sm" color={permission.color} variant="soft">
                {permission.label}
              </Chip>
            </div>
          </div>

          <Separator />

          <div className="grid grid-cols-3 gap-3">
            <StatCard value={String(user.Balance ?? 0)} label="余额" />
            <StatCard value={user.TotalPlayTime ?? '0'} label="游玩时长" />
            <StatCard value={lastLogin} label="最近登录" />
          </div>

          <Separator />

          <div>
            <Row label="用户名" value={user.username} />
            <Row label="UUID" value={user.player_uuid} />
            <Row label="昵称" value={user.nickname || '未设置'} />
            <Row label="客户端 ID" value={user.client_id || '未设置'} />
          </div>
        </Card.Content>
      </Card>

      <Card className="flex h-full flex-col">
        <Card.Header>
          <span className="flex items-center gap-2 text-base font-semibold">
            <FontAwesomeIcon icon={faPalette} className="text-accent" />
            皮肤
          </span>
        </Card.Header>
        <Card.Content className="flex flex-1 flex-col gap-4">
          {user.skin_url ? (
            <SkinViewer3D skinUrl={user.skin_url} />
          ) : (
            <div className="flex h-full flex-1 items-center justify-center rounded-lg bg-[var(--surface-secondary)]">
              <span className="text-sm text-neutral-500">暂无皮肤</span>
            </div>
          )}
        </Card.Content>
      </Card>
    </div>
  )
}
