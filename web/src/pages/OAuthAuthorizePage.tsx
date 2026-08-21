import { Alert, Button, Card, Chip, Input, Label, Spinner, TextField, Toast, toast } from '@heroui/react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faCube } from '@fortawesome/free-solid-svg-icons'
import { useEffect, useState } from 'react'
import { oauthAuthorizeApprove, oauthAuthorizeDeny, oauthAuthorizeInfo, loginPassword, type OAuthAuthorizeInfo } from '../lib/api'
import { getToken, setSession } from '../lib/auth'

function buildParams(): URLSearchParams {
  return new URLSearchParams(window.location.search)
}

export default function OAuthAuthorizePage() {
  const [info, setInfo] = useState<OAuthAuthorizeInfo | null>(null)
  const [token, setToken] = useState<string | null>(() => getToken())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const [loginUsername, setLoginUsername] = useState('')
  const [loginPass, setLoginPass] = useState('')
  const [loginLoading, setLoginLoading] = useState(false)

  useEffect(() => {
    const params = buildParams()
    oauthAuthorizeInfo(params)
      .then((d) => {
        if (d.status === 'success' && d.data) setInfo(d.data)
        else setError(d.message || '授权请求无效')
      })
      .catch(() => setError('无法获取授权信息'))
  }, [])

  const doLogin = async () => {
    if (!loginUsername || !loginPass) {
      toast.danger('请输入用户名和密码')
      return
    }
    setLoginLoading(true)
    try {
      const d = await loginPassword(loginUsername, loginPass)
      if (d.status === 'success' && d.token) {
        setSession(d.token, d.expiration_time ?? '')
        setToken(d.token)
        setLoginUsername('')
        setLoginPass('')
        toast.success('登录成功')
      } else {
        toast.danger(d.message || '登录失败')
      }
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : '登录出错')
    } finally {
      setLoginLoading(false)
    }
  }

  const decide = async (approve: boolean) => {
    if (!token) return
    setBusy(true)
    setError(null)
    const params = buildParams()
    try {
      const d = approve ? await oauthAuthorizeApprove(token, params) : await oauthAuthorizeDeny(token, params)
      if (d.status === 'success' && d.data?.redirect_uri) {
        window.location.href = d.data.redirect_uri
      } else {
        setError(d.message || '操作失败')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--background)] p-6">
      <Toast.Provider placement="bottom end" />
      <Card className="w-full max-w-md">
        <Card.Content className="gap-4 p-8">
          <div className="text-center">
            <FontAwesomeIcon icon={faCube} className="text-3xl text-accent" />
            <h1 className="mt-2 text-xl font-bold">ClearCraft 授权</h1>
          </div>

          {!token ? (
            <>
              <p className="text-center text-sm text-neutral-500">授权前需要先登录 ClearCraft 账号</p>
              <TextField>
                <Label>用户名或邮箱</Label>
                <Input value={loginUsername} onChange={(e) => setLoginUsername(e.target.value)} disabled={loginLoading} />
              </TextField>
              <TextField>
                <Label>密码</Label>
                <Input
                  type="password"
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
            </>
          ) : info ? (
            <>
              <Alert status="accent">
                <Alert.Title>「{info.client.name}」请求访问你的账号</Alert.Title>
                <Alert.Description>该应用将获得以下权限：</Alert.Description>
              </Alert>
              <div className="flex flex-wrap gap-2">
                {info.scopes.map((s) => (
                  <Chip key={s} variant="soft" color="accent">{s}</Chip>
                ))}
              </div>
              {error && <Alert status="danger"><Alert.Title>{error}</Alert.Title></Alert>}
              <div className="flex gap-2">
                <Button variant="primary" className="flex-1" isDisabled={busy} onPress={() => void decide(true)}>
                  同意授权
                </Button>
                <Button variant="outline" className="flex-1" isDisabled={busy} onPress={() => void decide(false)}>
                  拒绝
                </Button>
              </div>
            </>
          ) : error ? (
            <Alert status="danger"><Alert.Title>{error}</Alert.Title></Alert>
          ) : (
            <div className="flex justify-center py-8">
              <Spinner size="sm" />
            </div>
          )}
        </Card.Content>
      </Card>
    </div>
  )
}
