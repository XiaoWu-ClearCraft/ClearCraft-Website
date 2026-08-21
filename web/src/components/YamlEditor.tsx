import { Button, toast } from '@heroui/react'
import { adminSavePluginConfigRaw } from '../lib/api'
import { getToken } from '../lib/auth'
import CodeEditor from './CodeEditor'

export default function YamlEditor({
  plugin,
  value,
  onChange,
  onSaved,
}: {
  plugin: string
  value: string
  onChange: (v: string) => void
  onSaved?: () => void
}) {
  const token = getToken()

  const check = async () => {
    if (!token) return
    try {
      const d = await adminSavePluginConfigRaw(token, plugin, value, true)
      toast.success(d.message || 'YAML 格式正确')
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : 'YAML 格式错误')
    }
  }

  const save = async () => {
    if (!token) return
    try {
      const d = await adminSavePluginConfigRaw(token, plugin, value)
      toast.success(d.message || '配置已保存')
      onSaved?.()
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : '保存失败')
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <CodeEditor value={value} onChange={onChange} language="yaml" />
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onPress={() => void check()}>
          检查 YAML
        </Button>
        <Button size="sm" variant="primary" onPress={() => void save()}>
          保存配置
        </Button>
      </div>
    </div>
  )
}
