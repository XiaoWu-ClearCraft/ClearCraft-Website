import { Button, Card, Input, Label, TextField, toast } from '@heroui/react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faGift } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import { redeemGiftCode } from '../lib/api'
import { getToken } from '../lib/auth'
import PageHeader from './PageHeader'

interface Result {
  ok: boolean
  message: string
  commands?: string[]
}

export default function GiftCodeView() {
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<Result | null>(null)

  const submit = async () => {
    const trimmed = code.trim()
    const token = getToken()
    if (!trimmed) {
      toast.danger('请输入有效的兑换码')
      return
    }
    if (!token) {
      toast.danger('请先登录后再兑换礼包')
      return
    }

    setLoading(true)
    setResult(null)
    try {
      const data = await redeemGiftCode(token, trimmed)
      if (data.status === 'success' && data.data) {
        let message = `恭喜您成功领取${data.data.name}，获得了金钱${data.data.money}￥`
        if (data.data.commands && data.data.commands.length > 0) {
          message += '以及更多'
        }
        toast.success(message)
        setResult({ ok: true, message, commands: data.data.commands })
      } else {
        toast.danger(data.message || '兑换失败，请重试')
        setResult({ ok: false, message: data.message || '兑换失败，请重试' })
      }
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : '网络错误，请稍后再试')
      setResult({ ok: false, message: e instanceof Error ? e.message : '网络错误，请稍后再试' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="礼包码" />
      <Card className="max-w-lg">
      <Card.Header>
        <span className="flex items-center gap-2 text-base font-semibold">
          <FontAwesomeIcon icon={faGift} className="text-accent" />
          礼包码兑换
        </span>
      </Card.Header>
      <Card.Content className="gap-4">
        <TextField>
          <Label>礼包兑换码</Label>
          <Input
            placeholder="例如：WELCOME2024"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            disabled={loading}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submit()
            }}
          />
        </TextField>
        <Button variant="primary" isDisabled={loading} onPress={() => void submit()}>
          {loading ? '兑换中...' : '兑换'}
        </Button>

        {result?.ok && result.commands && result.commands.length > 0 && (
          <Card>
            <Card.Header>
              <span className="text-sm font-semibold">礼包内容详情</span>
            </Card.Header>
            <Card.Content>
              <ul className="list-inside list-disc text-sm">
                {result.commands.map((cmd) => (
                  <li key={cmd}>{cmd}</li>
                ))}
              </ul>
            </Card.Content>
          </Card>
        )}
      </Card.Content>
      </Card>
    </div>
  )
}
