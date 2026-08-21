import { Alert, Button, Card, Chip, Input, Spinner, toast } from '@heroui/react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faPaperclip } from '@fortawesome/free-solid-svg-icons'
import { useEffect, useState } from 'react'
import { adminDecideAppeal, adminListAppeals, type Appeal } from '../lib/api'
import { getToken } from '../lib/auth'
import PageHeader from './PageHeader'

function statusChip(status: string) {
  switch (status) {
    case 'pending':
      return <Chip size="sm" color="warning" variant="soft">待处理</Chip>
    case 'approved':
      return <Chip size="sm" color="success" variant="soft">已同意</Chip>
    case 'rejected':
      return <Chip size="sm" color="danger" variant="soft">已拒绝</Chip>
    default:
      return <Chip size="sm" variant="soft">{status}</Chip>
  }
}

function AppealCard({ appeal, onDecide }: { appeal: Appeal; onDecide: (id: number, action: 'approve' | 'reject', reason: string) => Promise<string | null> }) {
  const [reason, setReason] = useState('')
  const [showReason, setShowReason] = useState<'' | 'approve' | 'reject'>('')
  const [busy, setBusy] = useState(false)

  const decide = async (action: 'approve' | 'reject') => {
    setBusy(true)
    const msg = await onDecide(appeal.id, action, reason)
    setBusy(false)
    if (msg) {
      toast.danger(msg)
    } else {
      setShowReason('')
      setReason('')
      toast.success(action === 'approve' ? '已同意申诉' : '已拒绝申诉')
    }
  }

  const RESOURCE_BASE = 'https://resource.clearcraft.cn/'

  return (
    <Card>
      <Card.Content className="gap-2">
        <div className="flex items-center justify-between">
          <div>
            <span className="font-semibold">#{appeal.id}</span>
            <span className="ml-2 text-sm text-neutral-500">封禁ID {appeal.ban_id}</span>
          </div>
          {statusChip(appeal.status)}
        </div>
        <div className="text-sm text-neutral-500">
          用户 {appeal.username} · {appeal.appeal_time}
        </div>
        <div className="whitespace-pre-wrap rounded-lg bg-[var(--surface-secondary)] p-3 text-sm">
          {appeal.reason}
        </div>

        {appeal.attachments && appeal.attachments.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {appeal.attachments.map((a, i) => (
              <a
                key={i}
                href={`${RESOURCE_BASE}${a.path}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-secondary)] px-3 py-1 text-xs hover:bg-[var(--surface-tertiary)]"
              >
                <FontAwesomeIcon icon={faPaperclip} />
                {a.name}
              </a>
            ))}
          </div>
        )}

        {appeal.status !== 'pending' && (
          <div className="text-sm text-neutral-600 dark:text-neutral-400">
            <div>处理人：{appeal.decided_by} · {appeal.decided_at}</div>
            {appeal.decision_reason && <div>理由：{appeal.decision_reason}</div>}
          </div>
        )}

        {appeal.status === 'pending' && (
          <div className="flex flex-col gap-2">
                {showReason && (
                  <>
                    <Input
                      placeholder="请输入处理理由（必填）"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      disabled={busy}
                    />
                  </>
                )}
            <div className="flex gap-2">
              {!showReason ? (
                <>
                  <Button size="sm" variant="primary" onPress={() => setShowReason('approve')}>
                    同意
                  </Button>
                  <Button size="sm" variant="danger" onPress={() => setShowReason('reject')}>
                    拒绝
                  </Button>
                </>
              ) : (
                <>
                  <Button size="sm" variant="primary" isDisabled={busy || !reason.trim()} onPress={() => void decide('approve')}>
                    确认{showReason === 'approve' ? '同意' : '拒绝'}
                  </Button>
                  <Button size="sm" variant="outline" isDisabled={busy} onPress={() => { setShowReason(''); setReason('') }}>
                    取消
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </Card.Content>
    </Card>
  )
}

export default function AppealListView() {
  const [appeals, setAppeals] = useState<Appeal[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = () => {
    const token = getToken()
    if (!token) return
    adminListAppeals(token)
      .then((data) => {
        if (data.status === 'success' && data.data) setAppeals(data.data.appeals)
      })
      .catch((e) => setError(e instanceof Error ? e.message : '加载失败'))
  }

  useEffect(load, [])

  const onDecide = async (id: number, action: 'approve' | 'reject', reason: string): Promise<string | null> => {
    const token = getToken()
    if (!token) return '请先登录'
    if (!reason.trim()) return '请提供处理理由'
    try {
      const data = await adminDecideAppeal(token, id, action, reason)
      if (data.status === 'success') {
        load()
        return null
      }
      return data.message || '操作失败'
    } catch (e) {
      return e instanceof Error ? e.message : '操作失败'
    }
  }

  if (error) {
    return <Alert status="danger"><Alert.Title>{error}</Alert.Title></Alert>
  }

  if (appeals === null) {
    return (
      <div className="flex items-center justify-center gap-2 py-16">
        <Spinner size="sm" />
        <span className="text-sm text-neutral-500">正在加载申诉列表...</span>
      </div>
    )
  }

  return (
    <div className="flex w-full flex-col gap-4">
      <PageHeader title="申诉列表" />
      {appeals.length === 0 ? (
        <p className="py-16 text-center text-neutral-500">暂无申诉</p>
      ) : (
        appeals.map((a) => <AppealCard key={a.id} appeal={a} onDecide={onDecide} />)
      )}
    </div>
  )
}
