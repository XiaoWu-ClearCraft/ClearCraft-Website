import { Alert, Button, Card, Chip, Input, Label, Spinner, Tabs, TextField, Toast, toast } from '@heroui/react'
import { useEffect, useRef, useState } from 'react'
import { API_BASE, avatarUrl, getUserInfo, loginPassword } from '../lib/api'
import { clearSession, getToken, setSession } from '../lib/auth'
import type { UserInfo } from '../lib/types'
import PasswordInput from '../components/PasswordInput'

type RecordMap = Record<string, Record<string, unknown>[]>

interface TabState {
  data: RecordMap | null
  error: string | null
  loading: boolean
}

const TABS = [
  { id: 'overview', label: '系统概览' },
  { id: 'bans', label: '封禁记录' },
  { id: 'kicks', label: '踢出记录' },
  { id: 'warnings', label: '警告记录' },
  { id: 'appeal', label: '申诉提交' },
]

const SORT_OPTIONS = [
  { value: 'date_desc', text: '最新在前' },
  { value: 'date_asc', text: '最旧在前' },
  { value: 'name_asc', text: '玩家名A-Z' },
  { value: 'name_desc', text: '玩家名Z-A' },
]

function statusInfo(status: string): { text: string; color: 'danger' | 'success' | 'default' } {
  switch (status) {
    case 'active':
      return { text: '生效中', color: 'danger' }
    case 'expired':
      return { text: '已过期', color: 'success' }
    case 'removed':
      return { text: '已解除', color: 'success' }
    default:
      return { text: status || '未知', color: 'default' }
  }
}

function dateFieldOf(type: string): string {
  return type === 'bans' ? 'ban_date' : type === 'kicks' ? 'kick_date' : 'warn_date'
}

function RecordCard({ type, rec }: { type: string; rec: Record<string, unknown> }) {
  const dateField = dateFieldOf(type)
  const borderClass =
    type === 'bans' ? 'border-l-red-500' : type === 'kicks' ? 'border-l-orange-400' : 'border-l-yellow-400'
  const st = statusInfo(String(rec.status ?? 'active'))
  const showStatus = type !== 'kicks'

  return (
    <Card className={`border-l-4 ${borderClass}`}>
      <Card.Content className="gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-base font-semibold">{String(rec.player_name ?? '匿名玩家')}</div>
            <div className="text-xs text-neutral-500">{String(rec.player_uuid ?? '')}</div>
          </div>
          {showStatus && (
            <Chip size="sm" color={st.color} variant="soft">{st.text}</Chip>
          )}
        </div>

        <div className="text-sm">{String(rec.reason ?? '未提供原因')}</div>

        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-500">
          <span>操作编号：{String(rec.id ?? '-')}</span>
          <span>操作时间：{String(rec[dateField] ?? '未知时间')}</span>
          {type === 'bans' && rec.expire_date ? (
            <span>
              {rec.status === 'active' ? '预计解封' : '解封'}时间：{String(rec.expire_date)}
            </span>
          ) : null}
          {rec.removed_by ? <span>解除操作者：{String(rec.removed_by)}</span> : null}
          {rec.staff ? <span>操作人员：{String(rec.staff)}</span> : null}
        </div>

        {rec.remove_reason ? (
          <div className="text-sm text-success">解除原因：{String(rec.remove_reason)}</div>
        ) : null}
      </Card.Content>
    </Card>
  )
}

function RecordsTab({ type, data }: { type: string; data: RecordMap | null }) {
  const [server, setServer] = useState('')
  const [sort, setSort] = useState('date_desc')
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const itemsPerPage = 10

  useEffect(() => {
    setServer('')
    setSort('date_desc')
    setPage(1)
    setSearch('')
  }, [type])

  const servers = data ? Object.keys(data) : []
  const activeServer = server || (servers.includes('ClearCraft') ? 'ClearCraft' : servers[0] || '')

  const all = data?.[activeServer] ?? []
  const filtered = search.trim()
    ? all.filter((item) =>
        Object.values(item).some((v) => String(v).toLowerCase().includes(search.trim().toLowerCase())),
      )
    : all

  const dateField = dateFieldOf(type)
  const sorted = [...filtered].sort((a, b) => {
    switch (sort) {
      case 'date_asc': {
        const da = new Date(String(a[dateField] ?? 0)).getTime()
        const db = new Date(String(b[dateField] ?? 0)).getTime()
        return da - db
      }
      case 'date_desc': {
        const da = new Date(String(a[dateField] ?? 0)).getTime()
        const db = new Date(String(b[dateField] ?? 0)).getTime()
        return db - da
      }
      case 'name_asc':
        return String(a.player_name ?? '').localeCompare(String(b.player_name ?? ''))
      case 'name_desc':
        return String(b.player_name ?? '').localeCompare(String(a.player_name ?? ''))
      default:
        return 0
    }
  })

  const totalPages = Math.max(1, Math.ceil(sorted.length / itemsPerPage))
  const cur = Math.min(page, totalPages)
  const pageItems = sorted.slice((cur - 1) * itemsPerPage, cur * itemsPerPage)

  return (
    <div className="flex flex-col gap-4">
      <TextField>
        <Label>搜索记录</Label>
        <Input
          placeholder="搜索玩家UUID、IP或原因..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setPage(1)
          }}
        />
      </TextField>

      {servers.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-neutral-500">服务器：</span>
          {servers.map((s) => (
            <Button
              key={s}
              size="sm"
              variant={s === activeServer ? 'primary' : 'outline'}
              onPress={() => {
                setServer(s)
                setPage(1)
              }}
            >
              {s}
            </Button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-neutral-500">排序：</span>
        {SORT_OPTIONS.map((o) => (
          <Button
            key={o.value}
            size="sm"
            variant={sort === o.value ? 'primary' : 'outline'}
            onPress={() => {
              setSort(o.value)
              setPage(1)
            }}
          >
            {o.text}
          </Button>
        ))}
      </div>

      {pageItems.length === 0 ? (
        <p className="py-8 text-center text-neutral-500">未找到匹配记录</p>
      ) : (
        <div className="flex flex-col gap-3">
          {pageItems.map((rec, i) => (
            <RecordCard key={i} type={type} rec={rec} />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex flex-wrap justify-center gap-1">
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
            <Button
              key={p}
              size="sm"
              variant={p === cur ? 'primary' : 'outline'}
              className="min-w-9"
              onPress={() => setPage(p)}
            >
              {p}
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}

function StatItem({ value, label }: { value: string; label: string }) {
  return (
    <Card>
      <Card.Content className="items-center gap-1 py-6">
        <div className="text-2xl font-bold">{value}</div>
        <div className="text-sm text-neutral-500">{label}</div>
      </Card.Content>
    </Card>
  )
}

function OverviewTab({ states }: { states: Record<string, TabState> }) {
  const sum = (s: TabState | undefined) => (s?.data ? Object.values(s.data).reduce((a, arr) => a + arr.length, 0) : 0)
  const servers = new Set<string>()
  ;['bans', 'kicks', 'warnings'].forEach((t) => {
    const d = states[t]?.data
    if (d) Object.keys(d).forEach((k) => servers.add(k))
  })

  const loading = ['bans', 'kicks', 'warnings'].some((t) => states[t]?.loading)

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16">
        <Spinner size="sm" />
        <span className="text-sm text-neutral-500">正在加载统计...</span>
      </div>
    )
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatItem value={String(sum(states.bans))} label="累计封禁" />
      <StatItem value={String(sum(states.kicks))} label="累计踢出" />
      <StatItem value={String(sum(states.warnings))} label="累计警告" />
      <StatItem value={String(servers.size)} label="接入服务器" />
    </div>
  )
}

function AppealTab({ bans }: { bans: RecordMap | null }) {
  const [token, setToken] = useState<string | null>(() => getToken())
  const [user, setUser] = useState<UserInfo | null>(null)
  const [loginUsername, setLoginUsername] = useState('')
  const [loginPass, setLoginPass] = useState('')
  const [loginLoading, setLoginLoading] = useState(false)
  const [banId, setBanId] = useState('')
  const [found, setFound] = useState<{ rec: Record<string, unknown>; server: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!token) {
      setUser(null)
      return
    }
    let cancelled = false
    getUserInfo(token)
      .then((data) => {
        if (!cancelled && data.status === 'success' && data.data) setUser(data.data)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [token])

  const doLogin = async () => {
    if (!loginUsername || !loginPass) {
      toast.danger('请输入用户名和密码')
      return
    }
    setLoginLoading(true)
    try {
      const data = await loginPassword(loginUsername, loginPass)
      if (data.status === 'success' && data.token) {
        setSession(data.token, data.expiration_time ?? '')
        setToken(data.token)
        setLoginUsername('')
        setLoginPass('')
        toast.success('登录成功')
      } else {
        toast.danger(data.message || '登录失败')
      }
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : '登录出错')
    } finally {
      setLoginLoading(false)
    }
  }

  const logout = () => {
    clearSession()
    setToken(null)
    setFound(null)
  }

  const search = () => {
    const id = banId.trim()
    setError(null)
    setFound(null)
    if (!id) {
      setError('请输入封禁ID')
      return
    }
    if (!bans) {
      setError('封禁数据未加载，请稍后再试')
      return
    }
    for (const [server, records] of Object.entries(bans)) {
      const match = records.find((r) => String(r.id) === id)
      if (match) {
        if (String(match.status) !== 'active') {
          setError('该封禁记录已失效')
          return
        }
        setFound({ rec: match, server })
        return
      }
    }
    setError('未找到该封禁记录')
  }

  const submit = async () => {
    if (!found || !token) return
    if (!reason.trim()) {
      toast.danger('请填写申诉理由')
      return
    }
    setSubmitting(true)
    const fd = new FormData()
    fd.append('ban_id', banId.trim())
    fd.append('reason', reason)
    if (fileRef.current?.files) {
      for (const f of fileRef.current.files) fd.append('attachments[]', f)
    }
    try {
      const res = await fetch(`${API_BASE}/appeal`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      })
      const data = await res.json().catch(() => ({}))
      if (res.status === 401) {
        clearSession()
        setToken(null)
        setFound(null)
        toast.danger('登录已失效，请重新登录')
        return
      }
      if (res.ok) {
        toast.success('提交成功！我们将在1-3个工作日内处理您的申诉')
        setReason('')
        if (fileRef.current) fileRef.current.value = ''
        setFound(null)
        setBanId('')
      } else if (res.status === 429) {
        toast.danger('该封禁ID今日已提交过申诉，请勿重复提交')
      } else {
        toast.danger(data.message || '提交失败')
      }
    } catch {
      toast.danger('提交失败，请稍后再试')
    } finally {
      setSubmitting(false)
    }
  }

  const f = found?.rec

  if (!token) {
    return (
      <Card className="mx-auto max-w-md">
        <Card.Header>
          <span className="text-base font-semibold">封禁申诉提交</span>
        </Card.Header>
        <Card.Content className="gap-4">
          <p className="text-sm text-neutral-500">提交申诉需要登录 ClearCraft 账号</p>
          <TextField>
            <Label>用户名或邮箱</Label>
            <Input
              value={loginUsername}
              onChange={(e) => setLoginUsername(e.target.value)}
              disabled={loginLoading}
            />
          </TextField>
          <TextField>
            <Label>密码</Label>
            <PasswordInput
              value={loginPass}
              onChange={(e) => setLoginPass(e.target.value)}
              disabled={loginLoading}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void doLogin()
              }}
            />
          </TextField>
          <Button variant="primary" isDisabled={loginLoading} onPress={() => void doLogin()}>
            {loginLoading ? '登录中...' : '登录'}
          </Button>
        </Card.Content>
      </Card>
    )
  }

  return (
    <Card className="mx-auto max-w-xl">
      <Card.Header className="flex items-center justify-between">
        <span className="text-base font-semibold">封禁申诉提交</span>
        <div className="flex items-center gap-2">
          {user && (
            <div className="flex items-center gap-2">
              <img
                src={avatarUrl(user.username, 64)}
                alt={user.username}
                className="h-7 w-7 rounded-[5px]"
                referrerPolicy="no-referrer"
              />
              <span className="text-sm font-medium">{user.nickname || user.username}</span>
            </div>
          )}
          <Button size="sm" variant="outline" onPress={logout}>
            退出登录
          </Button>
        </div>
      </Card.Header>
      <Card.Content className="gap-4">
        <div className="flex items-end gap-2">
          <TextField className="flex-1">
            <Label>封禁ID查询</Label>
            <Input
              placeholder="请输入您的封禁ID"
              value={banId}
              onChange={(e) => setBanId(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') search()
              }}
            />
          </TextField>
          <Button variant="primary" onPress={search}>查询</Button>
        </div>

        {error && (
          <Alert status="danger">
            <Alert.Title>{error}</Alert.Title>
          </Alert>
        )}

        {found && f && (
          <>
            <Card className="bg-[var(--surface-secondary)]">
              <Card.Content className="gap-2 text-sm">
                <div className="grid gap-1 sm:grid-cols-2">
                  <div><span className="text-neutral-500">玩家名称：</span>{String(f.player_name ?? '-')}</div>
                  <div><span className="text-neutral-500">封禁服务器：</span>{found.server}</div>
                  <div><span className="text-neutral-500">封禁时间：</span>{String(f.ban_date ?? '-')}</div>
                  <div><span className="text-neutral-500">操作人员：</span>{String(f.staff ?? '-')}</div>
                  <div><span className="text-neutral-500">预计解封：</span>{String(f.expire_date ?? '-')}</div>
                  <div><span className="text-neutral-500">封禁范围：</span>{String(f.scope ?? '-')}</div>
                </div>
                <div className="rounded-lg bg-red-50 p-3 text-red-700 dark:bg-red-950">
                  <strong>封禁原因：</strong>{String(f.reason ?? '-')}
                </div>
              </Card.Content>
            </Card>

            <TextField>
              <Label>申诉理由</Label>
              <Input
                placeholder="请详细说明您的申诉理由..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={submitting}
              />
            </TextField>

            <div>
              <Label className="mb-1 block">证明材料</Label>
              <input
                ref={fileRef}
                type="file"
                name="attachments[]"
                multiple
                accept=".pdf,.jpg,.png"
                className="block w-full rounded-lg border border-neutral-300 p-2 text-sm dark:border-neutral-700"
              />
              <p className="mt-1 text-xs text-neutral-500">支持 PDF/JPG/PNG，单个文件不超过 5MB</p>
            </div>

            <Button variant="primary" isDisabled={submitting} onPress={() => void submit()}>
              {submitting ? '提交中...' : '提交申诉'}
            </Button>
          </>
        )}

        <p className="text-center text-xs text-neutral-500">* 每个封禁ID至始至终只能申诉一次</p>
      </Card.Content>
    </Card>
  )
}

export default function LiteBansPage() {
  const [active, setActive] = useState<string>('overview')
  const [states, setStates] = useState<Record<string, TabState>>({})

  useEffect(() => {
    let cancelled = false
    const initial: Record<string, TabState> = {}
    ;['bans', 'kicks', 'warnings'].forEach((t) => {
      initial[t] = { data: null, error: null, loading: true }
    })
    setStates(initial)

    ;['bans', 'kicks', 'warnings'].forEach((t) => {
      fetch(`${API_BASE}/litebans/${t}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (cancelled) return
          const data = (json?.status === 'success' ? json.data : null) as RecordMap | null
          setStates((prev) => ({ ...prev, [t]: { data, error: data ? null : '加载失败', loading: false } }))
        })
        .catch(() => {
          if (!cancelled) setStates((prev) => ({ ...prev, [t]: { data: null, error: '网络错误', loading: false } }))
        })
    })

    return () => {
      cancelled = true
    }
  }, [])

  const renderTab = () => {
    if (active === 'overview') return <OverviewTab states={states} />
    if (active === 'appeal') return <AppealTab bans={states.bans?.data ?? null} />

    const state = states[active] ?? { data: null, error: null, loading: true }
    if (state.loading) {
      return (
        <div className="flex items-center justify-center gap-2 py-16">
          <Spinner size="sm" />
          <span className="text-sm text-neutral-500">正在加载...</span>
        </div>
      )
    }
    if (state.error) {
      return <p className="py-16 text-center text-danger">{state.error}</p>
    }
    return <RecordsTab type={active} data={state.data} />
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)]">
      <Toast.Provider placement="bottom end" />
      <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-bold">欢迎访问 ClearCraft 联合封禁查询平台</h1>
          <p className="mt-1 text-sm text-neutral-500">实时监控服务器封禁信息</p>
        </div>

        <Tabs selectedKey={active} onSelectionChange={(k) => setActive(String(k))}>
          <Tabs.List>
            {TABS.map((t) => (
              <Tabs.Tab key={t.id} id={t.id}>{t.label}</Tabs.Tab>
            ))}
          </Tabs.List>
          {TABS.map((t) => (
            <Tabs.Panel key={t.id} id={t.id}>
              {renderTab()}
            </Tabs.Panel>
          ))}
        </Tabs>
      </div>

      <footer className="border-t border-neutral-200 py-4 text-center text-xs text-neutral-500 dark:border-neutral-800">
        ClearCraft 服务器联合封禁查询平台 · © 2024-2025 ClearCraft. All rights reserved. ·{' '}
        <a
          href="https://beian.miit.gov.cn/#/Integrated/index"
          target="_blank"
          rel="noreferrer"
          className="hover:text-neutral-700 dark:hover:text-neutral-300"
        >
          赣ICP备2024033310号-1
        </a>
      </footer>
    </div>
  )
}
