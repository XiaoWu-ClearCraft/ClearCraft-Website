import { Button, Card, Chip, Input, ListBox, Select, Separator, Spinner, Table, TableSortableColumnHeader } from '@heroui/react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import {
  faCalendar,
  faCalendarDays,
  faCheckCircle,
  faClock,
  faCopy,
  faMoneyBill1,
} from '@fortawesome/free-regular-svg-icons'
import { faBullhorn, faRotate } from '@fortawesome/free-solid-svg-icons'
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import type { SortDescriptor } from 'react-aria-components'
import { useEffect, useState } from 'react'
import { avatarUrl, getBulletin, getPlayers, refreshClientId } from '../lib/api'
import { getToken } from '../lib/auth'
import { useUser } from '../hooks/useUser'
import type { Player } from '../lib/types'
import SkinViewer3D, { type Animation } from './SkinViewer3D'
import { TitleTag } from '../lib/minecraftColor'
import PageHeader from './PageHeader'
import Markdown from './Markdown'

function greeting(username: string, joinDays: number | null): string {
  const h = new Date().getHours()
  const part = h >= 5 && h < 12 ? '早上好' : h >= 12 && h < 18 ? '下午好' : '晚上好'
  const days = joinDays ?? 0
  const milestone = days > 0 && (days % 365 === 0 || days === 30 || days === 100)
  if (milestone) return `你好，${username}，今天是你加入 ClearCraft 的第 ${days} 天`
  return `${part}，${username}`
}

function formatDuration(seconds: number): string {
  if (seconds >= 86400) return `${Math.floor(seconds / 86400)} 天 ${Math.floor((seconds % 86400) / 3600)} 小时`
  if (seconds >= 3600) return `${Math.floor(seconds / 3600)} 小时 ${Math.floor((seconds % 3600) / 60)} 分`
  return `${Math.max(1, Math.round(seconds / 60))} 分钟`
}

const PER_PAGE_OPTIONS = [10, 50, 100]

function StatCard({ icon, label, value }: { icon: IconDefinition; label: string; value: string }) {
  return (
    <Card>
      <Card.Content className="gap-1 py-4">
        <div className="flex items-center gap-2 text-xs text-neutral-500">
          <FontAwesomeIcon icon={icon} className="text-accent" />
          {label}
        </div>
        <div className="text-xl font-bold">{value}</div>
      </Card.Content>
    </Card>
  )
}

function InfoRow({
  label,
  value,
  copied,
  onCopy,
  onRefresh,
}: {
  label: string
  value: string
  copied?: boolean
  onCopy?: () => void
  onRefresh?: () => void
}) {
  return (
    <div className="group flex items-center gap-2 py-1.5 text-sm">
      <span className="shrink-0 text-neutral-500">{label}</span>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
        <div className="min-w-0 flex-1" />
        {copied ? (
          <FontAwesomeIcon icon={faCheckCircle} className="h-3.5 w-3.5 shrink-0 text-green-500" />
        ) : (
          <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
            {onCopy && (
              <button
                type="button"
                onClick={onCopy}
                aria-label={`复制${label}`}
                className="rounded p-1 text-neutral-500 transition-colors hover:bg-[var(--surface-secondary)] hover:text-[var(--foreground)]"
              >
                <FontAwesomeIcon icon={faCopy} className="h-3.5 w-3.5" />
              </button>
            )}
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                aria-label={`刷新${label}`}
                className="rounded p-1 text-neutral-500 transition-colors hover:bg-[var(--surface-secondary)] hover:text-[var(--foreground)]"
              >
                <FontAwesomeIcon icon={faRotate} className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
        <span className="min-w-0 truncate text-right">{value}</span>
      </div>
    </div>
  )
}

export default function HomeView() {
  const user = useUser()
  const [data, setData] = useState<{ players: Player[]; total: number; total_pages: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [sort, setSort] = useState<SortDescriptor | null>(null)
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(10)
  const [query, setQuery] = useState('')
  const [bulletin, setBulletin] = useState<string | null>(null)
  const [animation, setAnimation] = useState<Animation>('walk')
  const [clientId, setClientId] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const handleSort = (d: SortDescriptor) => {
    // 三态（不依赖 react-aria 计算的方向）：新列=正序，同列正序→倒序，同列倒序→取消排序（默认）
    const col = String(d.column)
    if (!sort || String(sort.column) !== col) {
      setSort({ column: d.column, direction: 'ascending' })
    } else if (sort.direction === 'ascending') {
      setSort({ column: d.column, direction: 'descending' })
    } else {
      setSort(null)
    }
    setPage(1)
  }

  const copyText = (key: string, text: string) => {
    navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setCopiedKey(key)
        window.setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 1500)
      })
      .catch(() => {})
  }

  const refreshClient = async () => {
    const token = getToken()
    if (!token || refreshing) return
    setRefreshing(true)
    try {
      const d = await refreshClientId(token)
      if (d.status === 'success' && d.data) setClientId(d.data.client_id)
    } catch {
      /* 忽略刷新失败 */
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    getBulletin()
      .then((b) => {
        if (cancelled) return
        setBulletin(b.value?.raw ?? b.value?.HTML ?? '暂无内容')
      })
      .catch(() => {
        if (!cancelled) setBulletin(null)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const token = getToken()
    if (!token) return
    setLoading(true)
    setError(null)
    const params: { page: number; per_page: number; sort?: string; dir?: string; q?: string } = {
      page,
      per_page: perPage,
      q: query || undefined,
    }
    if (sort) {
      params.sort = String(sort.column)
      params.dir = sort.direction
    }
    getPlayers(token, params)
      .then((d) => {
        if (d.status === 'success' && d.data) setData(d.data)
        else setError(d.message ?? '加载失败')
      })
      .catch((e) => setError(e instanceof Error ? e.message : '加载失败'))
      .finally(() => setLoading(false))
  }, [page, perPage, sort, query])

  if (!user) {
    return (
      <div className="flex items-center justify-center gap-2 py-16">
        <Spinner size="sm" />
        <span className="text-sm text-neutral-500">加载中...</span>
      </div>
    )
  }

  const lastLogin = user.LastLoginTime ? user.LastLoginTime.slice(0, 16) : '未知'

  const permissionLabel =
    user.permission === -1
      ? { text: '封禁用户', color: 'danger' as const }
      : user.permission === 2
        ? { text: '超级管理员', color: 'accent' as const }
        : user.permission === 1
          ? { text: '管理员', color: 'success' as const }
          : { text: '用户', color: 'default' as const }

  const sortHeader = (id: string, label: string, isRow = false) => (
    <Table.Column id={id} isRowHeader={isRow} allowsSorting>
      {(col) => <TableSortableColumnHeader sortDirection={col.sortDirection}>{label}</TableSortableColumnHeader>}
    </Table.Column>
  )

  const totalPages = data?.total_pages ?? 1

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={greeting(user.username, user.join_days)} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={faMoneyBill1} label="余额" value={String(user.Balance ?? 0)} />
        <StatCard icon={faClock} label="总在线时长" value={user.TotalPlayTime ?? '0'} />
        <StatCard icon={faCalendarDays} label="入服天数" value={user.join_days != null ? `${user.join_days} 天` : '-'} />
        <StatCard icon={faCalendar} label="最后在线" value={lastLogin} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,300px)_minmax(0,1fr)]">
        <Card>
          <Card.Header>
            <span className="flex items-center gap-2 text-base font-semibold">
              <FontAwesomeIcon icon={faMoneyBill1} className="text-accent" />
              我的角色
            </span>
          </Card.Header>
          <Card.Content className="gap-4">
            <div className="flex flex-col items-center gap-2 text-center">
              <img
                src={avatarUrl(user.username, 128)}
                alt={user.username}
                className="h-20 w-20 rounded-[5px]"
                referrerPolicy="no-referrer"
              />
              <div className="text-lg font-bold">{user.nickname || user.username}</div>
              <TitleTag title={user.title} />
              <Chip size="sm" color={permissionLabel.color} variant="soft">
                {permissionLabel.text}
              </Chip>
            </div>

            <Separator />

            {[
              { key: 'username', label: '用户名', value: user.username },
              { key: 'uuid', label: 'UUID', value: user.player_uuid },
              { key: 'nickname', label: '昵称', value: user.nickname || '未设置' },
              { key: 'register', label: '注册时间', value: user.register_at ? user.register_at.slice(0, 10) : '-' },
              { key: 'client', label: '客户端 ID', value: clientId ?? user.client_id ?? '未设置' },
            ].map((r) => (
              <InfoRow
                key={r.key}
                label={r.label}
                value={r.value}
                copied={copiedKey === r.key}
                onCopy={
                  r.key === 'uuid' || r.key === 'client'
                    ? () => copyText(r.key, r.value)
                    : undefined
                }
                onRefresh={r.key === 'client' ? () => void refreshClient() : undefined}
              />
            ))}
          </Card.Content>
        </Card>

        <Card>
          <Card.Header>
            <div className="flex w-full items-center justify-between">
              <span className="text-base font-semibold">皮肤模型</span>
              <div className="flex items-center gap-2">
                <span className="text-sm text-neutral-500">动画</span>
                <Select
                  value={animation}
                  onChange={(v) => setAnimation(v as Animation)}
                  className="w-24"
                  aria-label="模型动画"
                >
                  <Select.Trigger>
                    <Select.Value />
                    <Select.Indicator />
                  </Select.Trigger>
                  <Select.Popover>
                    <ListBox>
                      <ListBox.Item id="walk" textValue="走">
                        走
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                      <ListBox.Item id="run" textValue="跑">
                        跑
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                      <ListBox.Item id="none" textValue="无动画">
                        无动画
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                    </ListBox>
                  </Select.Popover>
                </Select>
              </div>
            </div>
          </Card.Header>
          <Card.Content className="flex min-h-72 flex-1 flex-col">
            {user.skin_url ? (
              <SkinViewer3D skinUrl={user.skin_url} animation={animation} />
            ) : (
              <div className="flex flex-1 items-center justify-center rounded-lg bg-[var(--surface-secondary)]">
                <span className="text-sm text-neutral-500">暂无皮肤</span>
              </div>
            )}
          </Card.Content>
        </Card>

        <Card className="min-h-72">
          <Card.Header>
            <span className="flex items-center gap-2 text-base font-semibold">
              <FontAwesomeIcon icon={faBullhorn} className="text-accent" />
              服务器公告
            </span>
          </Card.Header>
          <Card.Content className="max-h-96 min-h-0 flex-1 overflow-auto">
            {bulletin === null ? (
              <div className="flex items-center justify-center gap-2 py-10">
                <Spinner size="sm" />
                <span className="text-sm text-neutral-500">加载中...</span>
              </div>
            ) : (
              <Markdown content={bulletin} />
            )}
          </Card.Content>
        </Card>
      </div>

      <Card>
        <Card.Header>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-base font-semibold">所有玩家</span>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                placeholder="搜索玩家..."
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setPage(1)
                }}
                className="w-48"
                aria-label="搜索玩家"
              />
              <div className="flex items-center gap-2">
                <span className="text-sm text-neutral-500">每页</span>
                <Select
                  value={perPage}
                  onChange={(v) => {
                    setPerPage(Number(v))
                    setPage(1)
                  }}
                  className="w-24"
                  aria-label="每页条数"
                >
                  <Select.Trigger>
                    <Select.Value />
                    <Select.Indicator />
                  </Select.Trigger>
                  <Select.Popover>
                    <ListBox>
                      {PER_PAGE_OPTIONS.map((n) => (
                        <ListBox.Item key={n} id={n} textValue={`${n} / 页`}>
                          {n} / 页
                          <ListBox.ItemIndicator />
                        </ListBox.Item>
                      ))}
                    </ListBox>
                  </Select.Popover>
                </Select>
              </div>
            </div>
          </div>
        </Card.Header>
        <Card.Content className="w-full overflow-auto p-0">
          {error ? (
            <p className="py-8 text-center text-sm text-danger">{error}</p>
          ) : loading && !data ? (
            <div className="flex items-center justify-center gap-2 py-10">
              <Spinner size="sm" />
              <span className="text-sm text-neutral-500">加载中...</span>
            </div>
          ) : (
            <Table className="min-w-[640px]">
              <Table.Content sortDescriptor={sort ?? undefined} onSortChange={handleSort}>
                <Table.Header>
                  {sortHeader('username', '玩家', true)}
                  {sortHeader('balance', '经济')}
                  {sortHeader('playtime', '总在线时长')}
                  {sortHeader('lastlogin', '上次在线')}
                </Table.Header>
                <Table.Body>
                  {(data?.players ?? []).map((p) => (
                    <Table.Row key={p.username}>
                      <Table.Cell>
                        <div className="flex items-center gap-2">
                          <img
                            src={avatarUrl(p.username, 32)}
                            alt={p.username}
                            className="h-7 w-7 rounded-[5px]"
                            referrerPolicy="no-referrer"
                          />
                          <span>{p.nickname || p.username}</span>
                        </div>
                      </Table.Cell>
                      <Table.Cell>{p.Balance}</Table.Cell>
                      <Table.Cell>{formatDuration(p.TotalPlayTime)}</Table.Cell>
                      <Table.Cell className="whitespace-nowrap text-sm">{p.LastLoginTime ?? '-'}</Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Content>
            </Table>
          )}
        </Card.Content>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-4 py-3">
          <span className="text-sm text-neutral-500">
            共 {data?.total ?? 0} 名玩家 · 第 {page} / {totalPages} 页
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" isDisabled={page <= 1} onPress={() => setPage((p) => Math.max(1, p - 1))}>
              上一页
            </Button>
            <Button
              size="sm"
              variant="outline"
              isDisabled={page >= totalPages}
              onPress={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              下一页
            </Button>
          </div>
        </div>
      </Card>
    </div>
  )
}
