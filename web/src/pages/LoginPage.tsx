import { Button, Card, Input, Label, Separator, TextField, Toast, toast } from '@heroui/react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faCube } from '@fortawesome/free-solid-svg-icons'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { avatarUrl, loginPassword, loginWithAuthToken } from '../lib/api'
import { getToken, setSession } from '../lib/auth'
import type { ClientUserInfo } from '../lib/types'
import PasswordInput from '../components/PasswordInput'
import ThemeSwitcher from '../components/ThemeSwitcher'
import { useTheme } from '../lib/theme'

const CLIENT_PORTS = Array.from({ length: 201 }, (_, i) => i + 1000)

async function detectClient(): Promise<number | null> {
  try {
    const results = await Promise.all(
      CLIENT_PORTS.map(async (port) => {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 400)
        try {
          const res = await fetch(`http://localhost:${port}/status`, { signal: controller.signal })
          if (res.ok) {
            const data = await res.json()
            return data?.status === 'running' ? port : null
          }
        } catch {
          /* ignore */
        } finally {
          clearTimeout(timer)
        }
        return null
      }),
    )
    return results.find((port): port is number => port !== null) ?? null
  } catch {
    return null
  }
}

async function fetchClientUserInfo(port: number): Promise<ClientUserInfo | null> {
  try {
    const res = await fetch(`http://localhost:${port}/user/info`, { signal: AbortSignal.timeout(500) })
    if (!res.ok) return null
    const data = await res.json()
    return data?.userinfo ?? null
  } catch {
    return null
  }
}

export default function LoginPage() {
  const navigate = useNavigate()
  const { theme, setTheme } = useTheme()

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  const [clientPort, setClientPort] = useState<number | null>(null)
  const [clientUser, setClientUser] = useState<ClientUserInfo | null>(null)
  const [clientLoading, setClientLoading] = useState(false)

  useEffect(() => {
    if (getToken()) {
      navigate('/', { replace: true })
    }
  }, [navigate])

  useEffect(() => {
    let cancelled = false
    detectClient().then(async (port) => {
      if (cancelled) return
      if (!port) return
      const info = await fetchClientUserInfo(port)
      if (cancelled) return
      setClientPort(port)
      setClientUser(info)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const performPasswordLogin = async () => {
    if (!username || !password) {
      toast.danger('用户名和密码不能为空')
      return
    }
    setLoading(true)
    try {
      const data = await loginPassword(username, password)
      if (data.status === 'success' && data.token && data.expiration_time) {
        setSession(data.token, data.expiration_time)
        toast.success('登录成功')
        navigate('/', { replace: true })
      } else {
        toast.danger(data.message || '登录失败')
      }
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : '登录出错')
    } finally {
      setLoading(false)
    }
  }

  const performQuickLogin = useCallback(async () => {
    if (!clientPort) return
    setLoading(true)
    try {
      const res = await fetch(`http://localhost:${clientPort}/user/login`, {
        signal: AbortSignal.timeout(60000),
      })
      const data = await res.json()
      if (data?.status === 'succeed' && data.userinfo) {
        const result = await loginWithAuthToken(data.userinfo)
        if (result.status === 'success' && result.token && result.expiration_time) {
          setSession(result.token, result.expiration_time)
          toast.success('登录成功')
          navigate('/', { replace: true })
        } else {
          toast.danger(result.message || '服务器登录失败')
        }
      } else if (data?.status === 'denied') {
        toast.danger('登录请求被拒绝')
      } else if (data?.status === 'timeout') {
        toast.danger('登录请求超时')
      } else {
        toast.danger(data?.message || '客户端登录失败')
      }
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : '客户端登录出错')
    } finally {
      setLoading(false)
    }
  }, [clientPort, navigate])

  const switchToQuick = async () => {
    setClientLoading(true)
    try {
      const port = await detectClient()
      if (!port) {
        toast.warning('未检测到运行中的客户端，请从官网下载 CCL 启动器')
        return
      }
      const info = await fetchClientUserInfo(port)
      setClientPort(port)
      setClientUser(info)
    } finally {
      setClientLoading(false)
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-[var(--background)] p-6">
      <Toast.Provider placement="bottom end" />
      <div className="absolute right-4 top-4">
        <ThemeSwitcher theme={theme} setTheme={setTheme} />
      </div>

      <Card className="w-full max-w-md">
        <Card.Content className="gap-4 p-8">
          <div className="text-center">
            <FontAwesomeIcon icon={faCube} className="text-4xl text-accent" />
            <h1 className="mt-2 text-2xl font-bold">欢迎回来</h1>
            <p className="text-sm text-neutral-500">登录以进入 ClearCraft 控制台</p>
          </div>

          <TextField>
            <Label>用户名或邮箱</Label>
            <Input
              placeholder="输入用户名或邮箱"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={loading}
            />
          </TextField>
          <TextField>
            <Label>密码</Label>
            <PasswordInput
              placeholder="输入密码"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={loading}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void performPasswordLogin()
              }}
            />
          </TextField>
          <Button variant="primary" size="lg" isDisabled={loading} onPress={() => void performPasswordLogin()} className="w-full">
            {loading ? '登录中...' : '登录'}
          </Button>

          <div className="flex items-center gap-3">
            <Separator className="flex-1" />
            <span className="text-sm text-neutral-500">或</span>
            <Separator className="flex-1" />
          </div>

          {clientUser ? (
            <Card className="bg-[var(--surface-secondary)]">
              <Card.Content className="gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src={avatarUrl(clientUser.username, 100)}
                    alt="Avatar"
                    className="h-12 w-12 rounded-[5px] border border-neutral-300"
                  />
                  <div className="flex-1">
                    <div className="font-semibold">{clientUser.username}</div>
                    <div className="text-xs text-neutral-500">快速登录</div>
                  </div>
                  <Button variant="primary" isDisabled={loading} onPress={() => void performQuickLogin()}>
                    {loading ? '授权中...' : '授权登录'}
                  </Button>
                </div>
                <p className="text-xs text-neutral-500">登录需要您的客户端在运行并同意登录请求</p>
              </Card.Content>
            </Card>
          ) : (
            <Button variant="outline" isDisabled={clientLoading} onPress={() => void switchToQuick()} className="w-full">
              {clientLoading ? '检测中...' : '使用客户端快速登录'}
            </Button>
          )}
        </Card.Content>
      </Card>
    </div>
  )
}
