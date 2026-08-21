import { Button, Card, Input, Spinner, Table, toast } from '@heroui/react'
import { useEffect, useState } from 'react'
import { oauthAddClient, oauthDeleteClient, oauthListClients, type OAuthClient } from '../lib/api'
import { getToken } from '../lib/auth'
import { useUser } from '../hooks/useUser'
import PageHeader from './PageHeader'

export default function OAuthClientTab() {
  const token = getToken()
  const user = useUser()
  const isSuper = (user?.permission ?? -1) >= 2
  const [clients, setClients] = useState<OAuthClient[] | null>(null)
  const [adding, setAdding] = useState(false)
  const [addName, setAddName] = useState('')
  const [addRedirect, setAddRedirect] = useState('')
  const [addScopes, setAddScopes] = useState('basic')
  const [busy, setBusy] = useState(false)

  const load = () => {
    if (!token) return
    oauthListClients(token)
      .then((d) => d.status === 'success' && d.data && setClients(d.data.clients))
      .catch((e) => toast.danger(e.message))
  }

  useEffect(load, [token])

  const cancel = () => {
    setAdding(false)
    setAddName('')
    setAddRedirect('')
    setAddScopes('basic')
  }

  const confirmAdd = async () => {
    if (!token) return
    if (!addName.trim() || !addRedirect.trim()) {
      toast.danger('客户端名称与回调地址不能为空')
      return
    }
    setBusy(true)
    try {
      const d = await oauthAddClient(token, {
        name: addName.trim(),
        redirect_uri: addRedirect.trim(),
        scopes: addScopes.split(',').map((s) => s.trim()).filter(Boolean),
      })
      if (d.status === 'success') {
        toast.success(d.message || '客户端已创建')
        cancel()
        load()
      } else {
        toast.danger(d.message || '创建失败')
      }
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : '创建失败')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (id: string) => {
    if (!token) return
    if (!window.confirm(`确认删除客户端 ${id}？`)) return
    try {
      await oauthDeleteClient(token, id)
      toast.success('客户端已删除')
      load()
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : '删除失败')
    }
  }

  const cellInput = (
    value: string,
    set: (v: string) => void,
    placeholder: string,
  ) => (
    <Input
      value={value}
      onChange={(e) => set(e.target.value)}
      placeholder={placeholder}
      disabled={busy}
      aria-label={placeholder}
    />
  )

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="OAuth 应用" />

      <div className="flex items-center justify-between">
        <span className="text-sm text-neutral-500">
          {isSuper ? '管理所有用户的应用（含创建者与创建时间）' : '仅显示你自己创建的应用'}
        </span>
        {!adding && (
          <Button variant="primary" onPress={() => setAdding(true)}>
            添加应用
          </Button>
        )}
      </div>

      {clients === null ? (
        <div className="flex items-center justify-center gap-2 py-10">
          <Spinner size="sm" />
          <span className="text-sm text-neutral-500">加载中...</span>
        </div>
      ) : (
        <Card className="w-full">
          <Card.Content className="w-full overflow-auto p-0">
            <Table className="w-full min-w-[960px]">
              <Table.Content aria-label="OAuth 应用">
                <Table.Header>
                  <Table.Column id="id" isRowHeader>APP ID</Table.Column>
                  <Table.Column id="name">客户端名称</Table.Column>
                  <Table.Column id="redirect">回调地址</Table.Column>
                  <Table.Column id="scopes">权限范围</Table.Column>
                  <Table.Column id="secret">Client Secret</Table.Column>
                  {isSuper && <Table.Column id="creator">创建者</Table.Column>}
                  <Table.Column id="created">创建时间</Table.Column>
                  <Table.Column id="actions">操作</Table.Column>
                </Table.Header>
                <Table.Body>
                  {adding && (
                    <Table.Row>
                      <Table.Cell>
                        <span className="text-xs text-neutral-400">自动生成</span>
                      </Table.Cell>
                      <Table.Cell className="min-w-[140px]">
                        {cellInput(addName, setAddName, '服务器面板')}
                      </Table.Cell>
                      <Table.Cell className="min-w-[200px]">
                        {cellInput(addRedirect, setAddRedirect, 'https://your-app.com/callback')}
                      </Table.Cell>
                      <Table.Cell className="min-w-[140px]">
                        {cellInput(addScopes, setAddScopes, 'basic')}
                      </Table.Cell>
                      <Table.Cell>
                        <span className="text-xs text-neutral-400">自动生成</span>
                      </Table.Cell>
                      {isSuper && (
                        <Table.Cell>
                          <span className="text-xs text-neutral-400">当前用户</span>
                        </Table.Cell>
                      )}
                      <Table.Cell>
                        <span className="text-xs text-neutral-400">自动生成</span>
                      </Table.Cell>
                      <Table.Cell>
                        <div className="flex items-center gap-2">
                          <Button size="sm" variant="outline" isDisabled={busy} onPress={cancel}>取消</Button>
                          <Button size="sm" variant="primary" isDisabled={busy} onPress={() => void confirmAdd()}>确定</Button>
                        </div>
                      </Table.Cell>
                    </Table.Row>
                  )}
                  {clients.map((c) => (
                    <Table.Row key={c.id}>
                      <Table.Cell><code className="text-xs break-all">{c.id}</code></Table.Cell>
                      <Table.Cell>{c.name}</Table.Cell>
                      <Table.Cell className="max-w-[200px] truncate text-xs">{c.redirect_uri}</Table.Cell>
                      <Table.Cell>{c.scopes.join(', ') || '-'}</Table.Cell>
                      <Table.Cell><code className="break-all text-xs">{c.secret}</code></Table.Cell>
                      {isSuper && (
                        <Table.Cell className="text-xs">{c.created_by || '-'}</Table.Cell>
                      )}
                      <Table.Cell className="text-xs whitespace-nowrap">{c.created_at}</Table.Cell>
                      <Table.Cell>
                        <Button size="sm" variant="danger" onPress={() => void remove(c.id)}>删除</Button>
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Content>
            </Table>
          </Card.Content>
        </Card>
      )}
    </div>
  )
}
