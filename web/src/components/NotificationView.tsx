import { Alert, Button, Card, Checkbox, CloseButton, Spinner, Table } from '@heroui/react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faCheckDouble, faTrash } from '@fortawesome/free-solid-svg-icons'
import { useEffect, useState } from 'react'
import { deleteNotifications, getNotifications, markNotificationsRead, type NotificationItem } from '../lib/api'
import { getToken } from '../lib/auth'
import Markdown from './Markdown'
import PageHeader from './PageHeader'

function formatTime(ts: string): string {
  try {
    return new Date(ts.replace(' ', 'T')).toLocaleString('zh-CN')
  } catch {
    return ts
  }
}

function Badge({ unread }: { unread: boolean }) {
  return unread ? (
    <span className="inline-flex items-center rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-950 dark:text-red-400">
      未读
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700 dark:bg-green-950 dark:text-green-400">
      已读
    </span>
  )
}

function summary(content: string | null): string {
  const text = (content ?? '').replace(/[#*`_>\[\]()!-]/g, '').replace(/\s+/g, ' ').trim()
  return text.length > 30 ? text.slice(0, 30) + '…' : text || '（无内容）'
}

export default function NotificationView() {
  const [items, setItems] = useState<NotificationItem[] | null>(null)
  const [unread, setUnread] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<NotificationItem | null>(null)
  const [selected, setSelected] = useState<Set<number>>(new Set())

  const load = () => {
    const token = getToken()
    if (!token) return
    getNotifications(token)
      .then((data) => {
        if (data.status === 'success' && data.data) {
          setItems(data.data.notifications)
          setUnread(data.data.unread)
          setSelected(new Set())
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : '加载失败'))
  }

  useEffect(load, [])

  const markRead = async (id: number) => {
    const token = getToken()
    if (!token) return
    try {
      await markNotificationsRead(token, [id])
      if (open?.id === id) setOpen((o) => (o ? { ...o, is_read: 1 } : o))
      load()
    } catch {
      /* ignore */
    }
  }

  const markAllRead = async () => {
    const token = getToken()
    if (!token || !items) return
    const ids = items.filter((i) => !i.is_read).map((i) => i.id)
    if (ids.length === 0) return
    try {
      await markNotificationsRead(token, ids)
      load()
    } catch {
      /* ignore */
    }
  }

  const remove = async (id: number) => {
    const token = getToken()
    if (!token) return
    try {
      await deleteNotifications(token, [id])
      if (open?.id === id) setOpen(null)
      load()
    } catch {
      /* ignore */
    }
  }

  const toggleSelect = (id: number) => {
    setSelected((prev) => {
      const n = new Set(prev)
      if (n.has(id)) {
        n.delete(id)
      } else {
        n.add(id)
      }
      return n
    })
  }

  const toggleSelectAll = () => {
    if (!items) return
    setSelected((prev) => (prev.size === items.length ? new Set() : new Set(items.map((i) => i.id))))
  }

  const batchMarkRead = async () => {
    const token = getToken()
    if (!token || selected.size === 0) return
    try {
      await markNotificationsRead(token, [...selected])
      load()
    } catch {
      /* ignore */
    }
  }

  const batchDelete = async () => {
    if (selected.size === 0) return
    if (!window.confirm(`确认删除选中的 ${selected.size} 条通知？此操作不可恢复。`)) return
    const token = getToken()
    if (!token) return
    try {
      await deleteNotifications(token, [...selected])
      load()
    } catch {
      /* ignore */
    }
  }

  if (error) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="通知" />
        <Alert status="danger"><Alert.Title>{error}</Alert.Title></Alert>
      </div>
    )
  }

  if (items === null) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="通知" />
        <div className="flex items-center justify-center gap-2 py-16">
          <Spinner size="sm" />
          <span className="text-sm text-neutral-500">正在加载通知...</span>
        </div>
      </div>
    )
  }

  return (
    <div className="flex w-full flex-col gap-4">
      <div className="flex items-center justify-between">
        <PageHeader title="通知" />
        {unread > 0 && (
          <Button size="sm" variant="outline" onPress={() => void markAllRead()}>
            <FontAwesomeIcon icon={faCheckDouble} className="mr-1" />
            全部已读
          </Button>
        )}
      </div>

      {selected.size > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-accent/10 px-3 py-2">
          <span className="text-sm">已选 {selected.size} 条</span>
          <div className="flex gap-2">
            <Button size="sm" variant="primary" onPress={() => void batchMarkRead()}>批量标为已读</Button>
            <Button size="sm" variant="danger" onPress={() => void batchDelete()}>批量删除</Button>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <p className="py-16 text-center text-neutral-500">暂无通知</p>
      ) : (
        <Card className="w-full">
          <Card.Content className="w-full overflow-auto p-0">
            <Table className="w-full min-w-[760px]">
              <Table.Content aria-label="通知列表">
                <Table.Header>
                  <Table.Column id="sel">
                    <Checkbox
                      slot="selection"
                      isSelected={items.length > 0 && selected.size === items.length}
                      isIndeterminate={selected.size > 0 && selected.size !== items.length}
                      onChange={toggleSelectAll}
                      aria-label="全选"
                    />
                  </Table.Column>
                  <Table.Column id="title" isRowHeader>标题</Table.Column>
                  <Table.Column id="sender">发件人</Table.Column>
                  <Table.Column id="time">时间</Table.Column>
                  <Table.Column id="summary">内容</Table.Column>
                  <Table.Column id="read">状态</Table.Column>
                  <Table.Column id="actions">操作</Table.Column>
                </Table.Header>
                <Table.Body>
                  {items.map((n) => (
                    <Table.Row key={n.id}>
                      <Table.Cell>
                        <Checkbox
                          slot="selection"
                          isSelected={selected.has(n.id)}
                          onChange={() => toggleSelect(n.id)}
                          aria-label={`选择 ${n.title}`}
                        />
                      </Table.Cell>
                      <Table.Cell>
                        <button type="button" onClick={() => setOpen(n)} className="font-semibold hover:text-accent">
                          {n.title}
                        </button>
                      </Table.Cell>
                      <Table.Cell>{n.sender || '系统'}</Table.Cell>
                      <Table.Cell className="whitespace-nowrap text-xs text-neutral-500">{formatTime(n.created_at)}</Table.Cell>
                      <Table.Cell className="max-w-[200px] truncate text-sm text-neutral-600 dark:text-neutral-400">
                        {summary(n.content)}
                      </Table.Cell>
                      <Table.Cell>
                        <Badge unread={!n.is_read} />
                      </Table.Cell>
                      <Table.Cell>
                        <div className="flex flex-wrap gap-1">
                          {!n.is_read && (
                            <Button size="sm" variant="outline" onPress={() => void markRead(n.id)}>标为已读</Button>
                          )}
                          <Button size="sm" variant="danger" onPress={() => void remove(n.id)}>
                            <FontAwesomeIcon icon={faTrash} />
                          </Button>
                        </div>
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Content>
            </Table>
          </Card.Content>
        </Card>
      )}

      {open && (
        <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setOpen(null)}>
          <Card className="modal-open relative w-full max-w-2xl" onClick={(e) => e.stopPropagation()}>
            <CloseButton
              onPress={() => setOpen(null)}
              className="absolute right-3 top-3 z-10"
            />
            <Card.Header className="pr-10">
              <div className="min-w-0">
                <div className="font-semibold">{open.title}</div>
                <div className="text-xs text-neutral-500">
                  {open.sender || '系统'} · {formatTime(open.created_at)}
                </div>
              </div>
            </Card.Header>
            <Card.Content className="gap-3">
              <div className="max-h-[50vh] overflow-y-auto">
                <Markdown content={open.content ?? ''} />
              </div>
              <div className="flex justify-end gap-2">
                {!open.is_read && (
                  <Button size="sm" variant="outline" onPress={() => void markRead(open.id)}>标为已读</Button>
                )}
                <Button size="sm" variant="outline" onPress={() => setOpen(null)}>关闭</Button>
              </div>
            </Card.Content>
          </Card>
        </div>
      )}
    </div>
  )
}
