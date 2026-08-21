import { Button, Card, Checkbox, Input, Label, Spinner, Table, TextArea, TextField, toast } from '@heroui/react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faDownload, faUpload } from '@fortawesome/free-solid-svg-icons'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  adminAddUser,
  adminDeleteUser,
  adminInstallPluginFile,
  adminInstallPluginUrl,
  adminListPlugins,
  adminListUsers,
  adminSetPluginEnabled,
  adminUninstallPlugin,
  adminUpdateUser,
  sendNotification,
  type AdminUser,
  type PluginInfo,
} from '../lib/api'
import { getToken } from '../lib/auth'
import PageHeader from './PageHeader'

function useToken() {
  return getToken()
}

function Msg({ msg }: { msg: { ok: boolean; text: string } | null }) {
  useEffect(() => {
    if (!msg) return
    if (msg.ok) toast.success(msg.text)
    else toast.danger(msg.text)
  }, [msg])
  return null
}

/* 表格内徽章：使用纯 Tailwind 类，避免 HeroUI Chip(tailwind-variants) 与 Table 单元格复用时的类串行问题 */
function Badge({ text, tone }: { text: string; tone: 'success' | 'danger' | 'accent' | 'default' }) {
  const styles = {
    success: 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400',
    danger: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400',
    accent: 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300',
    default: 'bg-[var(--surface-secondary)] text-neutral-700 dark:bg-[var(--surface-secondary)] dark:text-neutral-300',
  }
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${styles[tone]}`}>
      {text}
    </span>
  )
}

/* ================= 插件管理 ================= */

export function PluginsTab() {
  const token = useToken()
  const navigate = useNavigate()
  const [plugins, setPlugins] = useState<PluginInfo[] | null>(null)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [uninstallTarget, setUninstallTarget] = useState<PluginInfo | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const load = () => {
    if (!token) return
    adminListPlugins(token)
      .then((d) => d.status === 'success' && d.data && setPlugins(d.data.plugins))
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }

  useEffect(load, [token])

  const toggle = async (p: PluginInfo) => {
    if (!token) return
    setBusy(true)
    try {
      const d = await adminSetPluginEnabled(token, p.dir, !p.enabled)
      setMsg({ ok: d.status === 'success', text: d.message || '操作完成' })
      load()
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : '操作失败' })
    } finally {
      setBusy(false)
    }
  }

  const uninstall = async () => {
    if (!token || !uninstallTarget) return
    setBusy(true)
    try {
      const d = await adminUninstallPlugin(token, uninstallTarget.dir)
      setMsg({ ok: d.status === 'success', text: d.message || '卸载完成' })
      setUninstallTarget(null)
      load()
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : '卸载失败' })
    } finally {
      setBusy(false)
    }
  }

  const installFromUrl = async () => {
    if (!token || !url.trim()) {
      setMsg({ ok: false, text: '请输入 zip 下载地址' })
      return
    }
    setBusy(true)
    try {
      const d = await adminInstallPluginUrl(token, url.trim())
      setMsg({ ok: d.status === 'success', text: d.message || '安装完成' })
      setUrl('')
      load()
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : '安装失败' })
    } finally {
      setBusy(false)
    }
  }

  const installFromFile = async () => {
    if (!token || !fileRef.current?.files?.length) {
      setMsg({ ok: false, text: '请选择 zip 文件' })
      return
    }
    setBusy(true)
    try {
      const d = await adminInstallPluginFile(token, fileRef.current.files[0])
      setMsg({ ok: d.status === 'success', text: d.message || '安装完成' })
      if (fileRef.current) fileRef.current.value = ''
      load()
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : '安装失败' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="插件管理" />
      <Msg msg={msg} />

      {uninstallTarget && (
        <Card className="border border-danger">
          <Card.Content className="gap-2">
            <div className="font-semibold text-danger">
              警告：即将卸载插件「{uninstallTarget.name}」（{uninstallTarget.dir}），将直接删除其全部文件，不可恢复！
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="danger" isDisabled={busy} onPress={() => void uninstall()}>
                确认卸载
              </Button>
              <Button size="sm" variant="outline" isDisabled={busy} onPress={() => setUninstallTarget(null)}>
                取消
              </Button>
            </div>
          </Card.Content>
        </Card>
      )}

      {plugins === null ? (
        <div className="flex items-center justify-center gap-2 py-10">
          <Spinner size="sm" />
          <span className="text-sm text-neutral-500">加载插件...</span>
        </div>
      ) : (
        <Card>
          <Card.Content className="overflow-auto p-0">
            <Table className="min-w-[720px]">
              <Table.Content aria-label="插件管理">
                <Table.Header>
                  <Table.Column id="name" isRowHeader>插件名</Table.Column>
                  <Table.Column id="version">版本</Table.Column>
                  <Table.Column id="dir">目录</Table.Column>
                  <Table.Column id="status">状态</Table.Column>
                  <Table.Column id="actions">操作</Table.Column>
                </Table.Header>
                <Table.Body>
                  {plugins.map((p) => (
                    <Table.Row key={p.dir}>
                      <Table.Cell>
                        <div className="font-semibold">{p.name}</div>
                        <div className="text-xs text-neutral-500">{p.main}</div>
                      </Table.Cell>
                      <Table.Cell>{p.version}</Table.Cell>
                      <Table.Cell><code className="text-xs">{p.dir}</code></Table.Cell>
                      <Table.Cell>
                        <Badge text={p.enabled ? '已启用' : '已禁用'} tone={p.enabled ? 'success' : 'danger'} />
                      </Table.Cell>
                      <Table.Cell>
                        <div className="flex flex-wrap gap-1">
                          <Button size="sm" variant={p.enabled ? 'outline' : 'primary'} isDisabled={busy} onPress={() => void toggle(p)}>
                            {p.enabled ? '禁用' : '启用'}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            isDisabled={busy}
                            onPress={() => navigate('/admin/plugin-settings', { state: { plugin: p.name } })}
                          >
                            配置
                          </Button>
                          <Button size="sm" variant="danger" isDisabled={busy} onPress={() => setUninstallTarget(p)}>
                            卸载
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

      <Card>
        <Card.Header>
          <span className="flex items-center gap-2 text-base font-semibold">
            <FontAwesomeIcon icon={faDownload} />
            安装插件
          </span>
        </Card.Header>
        <Card.Content className="gap-3">
          <TextField>
            <Label>远程 zip URL</Label>
            <Input
              placeholder="https://example.com/plugin.zip"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={busy}
            />
          </TextField>
          <Button variant="primary" isDisabled={busy} onPress={() => void installFromUrl()}>
            从 URL 下载安装
          </Button>

          <div>
            <Label className="mb-1 block">本地 zip 文件</Label>
            <input
              ref={fileRef}
              type="file"
              accept=".zip"
              className="block w-full rounded-lg border border-neutral-300 p-2 text-sm dark:border-neutral-700"
            />
          </div>
          <Button variant="primary" isDisabled={busy} onPress={() => void installFromFile()}>
            <FontAwesomeIcon icon={faUpload} className="mr-1" />
            上传并安装
          </Button>
        </Card.Content>
      </Card>
    </div>
  )
}

/* ================= 用户管理 ================= */

function permChip(permission: number) {
  if (permission === 2) return { label: '超级管理员', color: 'accent' as const }
  if (permission === 1) return { label: '管理员', color: 'success' as const }
  return { label: '用户', color: 'default' as const }
}

export function UsersTab() {
  const token = useToken()
  const [users, setUsers] = useState<AdminUser[] | null>(null)
  const [addUsername, setAddUsername] = useState('')
  const [addPassword, setAddPassword] = useState('')
  const [addEmail, setAddEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [action, setAction] = useState<{ user: AdminUser; type: 'email' | 'password' | 'client' | 'delete' } | null>(null)
  const [val, setVal] = useState('')

  const load = () => {
    if (!token) return
    adminListUsers(token)
      .then((d) => d.status === 'success' && d.data && setUsers(d.data.users))
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }

  useEffect(load, [token])

  const add = async () => {
    if (!token) return
    if (!addUsername.trim() || !addPassword) {
      setMsg({ ok: false, text: '用户名与密码不能为空' })
      return
    }
    setBusy(true)
    try {
      const d = await adminAddUser(token, { username: addUsername.trim(), password: addPassword, email: addEmail.trim() || undefined })
      setMsg({ ok: d.status === 'success', text: d.message || '创建完成' })
      if (d.status === 'success') {
        setAddUsername('')
        setAddPassword('')
        setAddEmail('')
        load()
      }
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : '创建失败' })
    } finally {
      setBusy(false)
    }
  }

  const run = async (body: { email?: string; password?: string; refresh_client_id?: boolean }) => {
    if (!token || !action) return
    setBusy(true)
    try {
      const d = await adminUpdateUser(token, { username: action.user.username, ...body })
      setMsg({ ok: d.status === 'success', text: d.message || '完成' })
      setAction(null)
      setVal('')
      load()
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : '操作失败' })
    } finally {
      setBusy(false)
    }
  }

  const doDelete = async () => {
    if (!token || !action) return
    setBusy(true)
    try {
      const d = await adminDeleteUser(token, action.user.username)
      setMsg({ ok: d.status === 'success', text: d.message || '完成' })
      setAction(null)
      load()
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : '操作失败' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="用户管理" />
      <Msg msg={msg} />

      <Card>
        <Card.Header>
          <span className="text-base font-semibold">添加用户</span>
        </Card.Header>
        <Card.Content className="gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField>
              <Label>用户名</Label>
              <Input value={addUsername} onChange={(e) => setAddUsername(e.target.value)} disabled={busy} />
            </TextField>
            <TextField>
              <Label>密码</Label>
              <Input type="password" value={addPassword} onChange={(e) => setAddPassword(e.target.value)} disabled={busy} />
            </TextField>
          </div>
          <TextField>
            <Label>邮箱（可选）</Label>
            <Input value={addEmail} onChange={(e) => setAddEmail(e.target.value)} disabled={busy} />
          </TextField>
          <Button variant="primary" isDisabled={busy} onPress={() => void add()}>
            添加用户
          </Button>
        </Card.Content>
      </Card>

      {action && (
        <Card className="border border-accent">
          <Card.Content className="gap-2">
            <div className="text-sm">
              操作用户：<span className="font-semibold">{action.user.username}</span>
            </div>
            {action.type === 'email' && (
              <div className="flex items-center gap-2">
                <Input placeholder="新邮箱" value={val} onChange={(e) => setVal(e.target.value)} />
                <Button size="sm" variant="primary" isDisabled={busy} onPress={() => void run({ email: val })}>保存</Button>
              </div>
            )}
            {action.type === 'password' && (
              <div className="flex items-center gap-2">
                <Input type="password" placeholder="新密码（至少6位）" value={val} onChange={(e) => setVal(e.target.value)} />
                <Button size="sm" variant="primary" isDisabled={busy || val.length < 6} onPress={() => void run({ password: val })}>重置</Button>
              </div>
            )}
            {action.type === 'client' && (
              <div className="flex items-center gap-2">
                <span className="text-sm text-danger">确认刷新该用户的 client_id？</span>
                <Button size="sm" variant="primary" isDisabled={busy} onPress={() => void run({ refresh_client_id: true })}>确认刷新</Button>
              </div>
            )}
            {action.type === 'delete' && (
              <div className="flex items-center gap-2">
                <span className="text-sm text-danger">确认删除用户 {action.user.username}？此操作不可恢复！</span>
                <Button size="sm" variant="danger" isDisabled={busy} onPress={() => void doDelete()}>确认删除</Button>
              </div>
            )}
            <Button size="sm" variant="outline" isDisabled={busy} onPress={() => { setAction(null); setVal('') }}>取消</Button>
          </Card.Content>
        </Card>
      )}

      {users === null ? (
        <div className="flex items-center justify-center gap-2 py-10">
          <Spinner size="sm" />
          <span className="text-sm text-neutral-500">加载用户...</span>
        </div>
      ) : (
        <Card>
          <Card.Content className="overflow-auto p-0">
            <Table className="min-w-[720px]">
              <Table.Content aria-label="用户管理">
                <Table.Header>
                  <Table.Column id="username" isRowHeader>用户名</Table.Column>
                  <Table.Column id="email">邮箱</Table.Column>
                  <Table.Column id="permission">权限</Table.Column>
                  <Table.Column id="client_id">client_id</Table.Column>
                  <Table.Column id="actions">操作</Table.Column>
                </Table.Header>
                <Table.Body>
                  {users.map((u) => {
                    const pc = permChip(u.permission)
                    return (
                      <Table.Row key={u.username}>
                        <Table.Cell>
                          <div className="font-semibold">{u.nickname || u.username}</div>
                          <div className="text-xs text-neutral-500">{u.username}</div>
                        </Table.Cell>
                        <Table.Cell>{u.email || '-'}</Table.Cell>
                        <Table.Cell>
                          <Badge
                            text={pc.label}
                            tone={pc.color === 'accent' ? 'accent' : pc.color === 'success' ? 'success' : 'default'}
                          />
                        </Table.Cell>
                        <Table.Cell>
                          <code className="text-xs">{u.client_id.slice(0, 12)}…</code>
                        </Table.Cell>
                        <Table.Cell>
                          <div className="flex flex-wrap gap-1">
                            <Button size="sm" variant="outline" onPress={() => { setVal(''); setAction({ user: u, type: 'email' }) }}>邮箱</Button>
                            <Button size="sm" variant="outline" onPress={() => { setVal(''); setAction({ user: u, type: 'password' }) }}>密码</Button>
                            <Button size="sm" variant="outline" onPress={() => { setVal(''); setAction({ user: u, type: 'client' }) }}>client</Button>
                            <Button size="sm" variant="danger" onPress={() => { setVal(''); setAction({ user: u, type: 'delete' }) }}>删除</Button>
                          </div>
                        </Table.Cell>
                      </Table.Row>
                    )
                  })}
                </Table.Body>
              </Table.Content>
            </Table>
          </Card.Content>
        </Card>
      )}
    </div>
  )
}

/* ================= 发送通知 ================= */

export function SendNotificationTab() {
  const token = useToken()
  const [target, setTarget] = useState('')
  const [toAll, setToAll] = useState(false)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const send = async () => {
    if (!token) return
    if ((!toAll && !target.trim()) || !title.trim()) {
      setMsg({ ok: false, text: '目标与标题不能为空' })
      return
    }
    setBusy(true)
    try {
      const d = await sendNotification(token, toAll ? 'all' : target.trim(), title.trim(), content.trim())
      setMsg({ ok: d.status === 'success', text: d.message || '发送成功' })
      if (d.status === 'success') {
        setTarget('')
        setTitle('')
        setContent('')
      }
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : '发送失败' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="发送通知" />
      <Card className="max-w-xl">
        <Card.Header>
          <span className="text-base font-semibold">发送通知</span>
        </Card.Header>
      <Card.Content className="gap-3">
        <Msg msg={msg} />

        <div className="flex items-center gap-3">
          <Checkbox isSelected={toAll} onChange={setToAll}>
            发送给所有用户
          </Checkbox>
        </div>
        {!toAll && (
          <TextField>
            <Label>目标用户</Label>
            <Input placeholder="用户名" value={target} onChange={(e) => setTarget(e.target.value)} disabled={busy} />
          </TextField>
        )}
        <TextField>
          <Label>标题</Label>
          <Input placeholder="通知标题" value={title} onChange={(e) => setTitle(e.target.value)} disabled={busy} />
        </TextField>
        <TextField>
          <Label>内容（支持多行与 Markdown）</Label>
          <TextArea
            placeholder="通知内容，支持 Markdown 与多行"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            disabled={busy}
            rows={6}
          />
        </TextField>
        <p className="text-xs text-neutral-500">
          可用变量：{"${NAME}"} 收件人名称 · {"${USERNAME}"} 用户名 · {"${UUID}"} UUID · {"${DATE}"} 日期 ·{" "}
          {"${TIME}"} 时间 · {"${SENDER}"} 发件人
        </p>
        <Button variant="primary" isDisabled={busy} onPress={() => void send()}>
          发送
        </Button>
      </Card.Content>
      </Card>
    </div>
  )
}
