import {
  Button,
  Card,
  Disclosure,
  Input,
  Label,
  ListBox,
  Select,
  Spinner,
  Switch,
  Tabs,
  TextArea,
  TextField,
  toast,
} from '@heroui/react'
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import {
  adminGetPluginConfig,
  adminGetPluginConfigRaw,
  adminListPluginConfig,
  adminSavePluginConfig,
  type PluginConfigField,
} from '../lib/api'
import { getToken } from '../lib/auth'
import PageHeader from './PageHeader'
import YamlEditor from './YamlEditor'
import FileManager from './FileManager'

function stringifyForType(v: unknown): string {
  if (Array.isArray(v)) return ''
  if (v === null || v === undefined) return ''
  if (typeof v === 'object') return ''
  return String(v)
}

type FieldValue = string | boolean | number | Record<string, unknown> | unknown[]

function deepClone(v: unknown): unknown {
  return JSON.parse(JSON.stringify(v ?? null)) as unknown
}

function CommitInput({
  value,
  type,
  rows,
  onCommit,
  presets,
}: {
  value: unknown
  type?: string
  rows?: number
  onCommit: (v: string) => void
  presets?: { label: string; content: string }[]
}) {
  const [draft, setDraft] = useState(String(value ?? ''))
  const taRef = useRef<HTMLTextAreaElement | null>(null)
  useEffect(() => {
    setDraft(String(value ?? ''))
  }, [value])
  const commit = () => {
    if (draft !== String(value ?? '')) onCommit(draft)
  }
  if (type === 'textarea') {
    return (
      <div className="flex flex-col gap-2">
        {presets && presets.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {presets.map((p) => (
              <Button key={p.label} size="sm" variant="outline" onPress={() => insertPreset(taRef, setDraft, p.content)}>
                + {p.label}
              </Button>
            ))}
          </div>
        )}
        <TextArea ref={taRef} value={draft} rows={rows} onChange={(e) => setDraft(e.target.value)} onBlur={commit} />
      </div>
    )
  }
  return (
    <Input
      className="w-full"
      type={type}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
    />
  )
}

function insertPreset(
  taRef: React.MutableRefObject<HTMLTextAreaElement | null>,
  setDraft: (fn: (d: string) => string) => void,
  content: string,
) {
  const el = taRef.current
  setDraft((d) => {
    if (el) {
      const start = el.selectionStart ?? d.length
      const end = el.selectionEnd ?? d.length
      return d.slice(0, start) + content + d.slice(end)
    }
    return d + (d && !d.endsWith('\n') ? '\n' : '') + content
  })
  if (el) {
    el.focus()
    const pos = (el.selectionStart ?? 0) + content.length
    try {
      el.setSelectionRange(pos, pos)
    } catch {
      /* noop */
    }
  }
}

export default function PluginSettingsTab() {
  const token = getToken()
  const location = useLocation()
  const [plugins, setPlugins] = useState<{ name: string; dir: string; configurable: boolean; storage: string | null }[] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [tab, setTab] = useState<'form' | 'raw'>('form')
  const [schema, setSchema] = useState<Record<string, PluginConfigField> | null>(null)
  const [raw, setRaw] = useState('')
  const [form, setForm] = useState<Record<string, FieldValue>>({})
  const [loading, setLoading] = useState(false)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [editingKey, setEditingKey] = useState<{ dk: string; path: string[]; oldKey: string; name: string } | null>(null)
  const [addingKey, setAddingKey] = useState<{ dk: string; path: string[]; name: string } | null>(null)
  const dirtyRef = useRef(false)
  const saveTimerRef = useRef<number | null>(null)

  const toggleExpanded = (key: string, v: boolean) => setExpanded((e) => ({ ...e, [key]: v }))

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
    }
  }, [])

  const loadSchema = async (plugin: string) => {
    if (!token) return
    setLoading(true)
    try {
      const d = await adminGetPluginConfig(token, plugin)
      if (d.status === 'success' && d.data) {
        const s = d.data.schema
        const values = d.data.values ?? {}
        const init: Record<string, FieldValue> = {}
        for (const key of Object.keys(s)) {
          const t = s[key].type
          const v = values[key]
          const d = s[key].default
          if (t === 'dict' || t === 'struct') init[key] = v && typeof v === 'object' ? (deepClone(v) as Record<string, unknown>) : d && typeof d === 'object' ? (deepClone(d) as Record<string, unknown>) : {}
          else if (t === 'list') init[key] = Array.isArray(v) ? (deepClone(v) as unknown[]) : Array.isArray(d) ? (deepClone(d) as unknown[]) : []
          else if (t === 'boolean') init[key] = v === true || v === 1 || v === 'true' ? true : d === true
          else init[key] = stringifyForType(v !== undefined && v !== null && v !== '' ? v : d)
        }
        setSchema(s)
        setForm(init)
        dirtyRef.current = false
        setSaveState('idle')
      } else {
        setSchema(null)
        setForm({})
        dirtyRef.current = false
        setSaveState('idle')
      }
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : '加载配置失败')
    } finally {
      setLoading(false)
    }
  }

  const loadRaw = async (plugin: string) => {
    if (!token) return
    try {
      const d = await adminGetPluginConfigRaw(token, plugin)
      if (d.status === 'success' && d.data) setRaw(d.data.content)
      else setRaw('')
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : '加载原文失败')
      setRaw('')
    }
  }

  const selectPlugin = (name: string) => {
    setSelected(name)
    setTab('form')
    void loadSchema(name)
    void loadRaw(name)
  }

  useEffect(() => {
    if (!token) return
    adminListPluginConfig(token).then((d) => {
      if (d.status !== 'success' || !d.data) return
      setPlugins(d.data.plugins)
      const preset = (location.state as { plugin?: string } | null)?.plugin
      const target = preset && d.data.plugins.some((p) => p.name === preset) ? preset : (d.data.plugins[0]?.name ?? null)
      if (target) selectPlugin(target)
    })
  }, [token])

  const setAt = (path: string[], v: unknown) => {
    dirtyRef.current = true
    setForm((f) => {
      const clone = deepClone(f) as Record<string, unknown>
      let node = clone as Record<string, unknown>
      for (let i = 0; i < path.length - 1; i++) {
        if (node[path[i]] == null || typeof node[path[i]] !== 'object') node[path[i]] = {}
        node = node[path[i]] as Record<string, unknown>
      }
      node[path[path.length - 1]] = v
      return clone as Record<string, FieldValue>
    })
  }

  const getAt = (obj: unknown, path: string[]): unknown => {
    let node: unknown = obj
    for (const p of path) {
      if (node == null || typeof node !== 'object') return undefined
      node = (node as Record<string, unknown>)[p]
    }
    return node
  }

  const commitRename = () => {
    const e = editingKey
    setEditingKey(null)
    if (!e) return
    const name = e.name.trim()
    if (!name || name === e.oldKey) return
    const entries = (getAt(form, e.path) as Record<string, unknown>) ?? {}
    const n: Record<string, unknown> = { [name]: entries[e.oldKey] }
    for (const [k, v] of Object.entries(entries)) {
      if (k !== e.oldKey) n[k] = v
    }
    setAt(e.path, n)
    const oldDk = [...e.path, e.oldKey].join('.')
    const newDk = [...e.path, name].join('.')
    setExpanded((x) => {
      const nx = { ...x }
      if (oldDk in nx) {
        nx[newDk] = nx[oldDk]
        delete nx[oldDk]
      }
      return nx
    })
  }

  const commitAdd = () => {
    const a = addingKey
    setAddingKey(null)
    if (!a) return
    const name = a.name.trim()
    if (!name) return
    const entries = (getAt(form, a.path) as Record<string, unknown>) ?? {}
    setAt(a.path, { ...entries, [name]: {} })
  }

  const itemTitle = (item: unknown, idx: number): string => {
    if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>
      const t = rec['title'] ?? rec['text'] ?? rec['name'] ?? rec['site_name'] ?? rec['path']
      if (typeof t === 'string' && t) return t
    }
    return `项目 ${idx + 1}`
  }

  const fieldVisible = (field: PluginConfigField, parent: unknown): boolean => {
    const sw = field.showWhen
    if (!sw) return true
    const v = (parent as Record<string, unknown> | undefined)?.[sw.field]
    return String(v ?? '') === sw.value
  }

  const renderField = (path: string[], field: PluginConfigField, value: unknown) => {
    switch (field.type) {
      case 'password':
        return <CommitInput type="password" value={value} onCommit={(v) => setAt(path, v)} />
      case 'textarea':
        return <CommitInput type="textarea" rows={6} value={value} presets={field.presets} onCommit={(v) => setAt(path, v)} />
      case 'number':
        return <CommitInput type="number" value={value} onCommit={(v) => setAt(path, v)} />
      case 'boolean':
        return (
          <Switch isSelected={value === true} onChange={(v) => setAt(path, v)}>
            <Switch.Content>
              {field.label}
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
            </Switch.Content>
          </Switch>
        )
      case 'select':
        return (
          <Select value={value ? String(value) : null} onChange={(v) => setAt(path, v ? String(v) : '')}>
            <Select.Trigger>
              <Select.Value />
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
              <ListBox>
                {Object.entries(field.options ?? {}).map(([val, label]) => (
                  <ListBox.Item key={val} id={val} textValue={label}>
                    {label}
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                ))}
              </ListBox>
            </Select.Popover>
          </Select>
        )
      case 'list': {
        const items = Array.isArray(value) ? value : []
        if (!field.fields) {
          return (
            <div className="flex flex-col gap-2">
              {items.map((item, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <div className="flex-1">
                    <CommitInput value={item} onCommit={(v) => setAt([...path, String(idx)], v)} />
                  </div>
                  <Button size="sm" variant="danger" onPress={() => setAt(path, items.filter((_, i) => i !== idx))}>
                    移除
                  </Button>
                </div>
              ))}
              <Button size="sm" variant="outline" onPress={() => setAt(path, [...items, ''])}>
                添加
              </Button>
            </div>
          )
        }
        const baseKey = path.join('.')
        return (
          <div className="flex flex-col gap-2">
            {items.map((item, idx) => {
              const ek = `${baseKey}.${idx}`
              const title = itemTitle(item, idx)
              return (
                <Disclosure
                  key={idx}
                  isExpanded={expanded[ek] ?? false}
                  onExpandedChange={(v) => toggleExpanded(ek, v)}
                >
                  <Disclosure.Heading>
                    <div className="flex items-center gap-2">
                      <Button
                        slot="trigger"
                        variant="ghost"
                        className="w-full justify-between rounded-lg border border-[var(--border)] bg-[var(--surface-secondary)] px-3 py-2 text-foreground"
                      >
                        <span className="truncate text-sm font-medium">{title}</span>
                        <Disclosure.Indicator />
                      </Button>
                      <Button size="sm" variant="danger" onPress={() => setAt(path, items.filter((_, i) => i !== idx))}>
                        移除
                      </Button>
                    </div>
                  </Disclosure.Heading>
                  <Disclosure.Content>
                    <Disclosure.Body className="mt-1 flex flex-col gap-2 rounded-lg border border-[var(--border)] p-3">
                      {field.fields &&
                        Object.entries(field.fields)
                          .filter(([, ff]) => fieldVisible(ff, item))
                          .map(([fk, ff]) => (
                          <div key={fk} className="flex flex-col gap-1">
                            {ff.type !== 'boolean' && <Label>{ff.label}</Label>}
                            {renderField([...path, String(idx), fk], ff, (item as Record<string, unknown>)?.[fk])}
                            {ff.description && <span className="text-xs text-neutral-500">{ff.description}</span>}
                          </div>
                        ))}
                    </Disclosure.Body>
                  </Disclosure.Content>
                </Disclosure>
              )
            })}
            <Button size="sm" variant="outline" onPress={() => setAt(path, [...items, {}])}>
              添加
            </Button>
          </div>
        )
      }
      case 'dict': {
        const entries = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
        const baseKey = path.join('.')
        return (
          <div className="flex flex-col gap-2">
            {Object.entries(entries).map(([ek, ev]) => {
              const dk = `${baseKey}.${ek}`
              const t = itemTitle(ev, 0)
              const title = t === '项目 1' ? ek : t
              return (
                <Disclosure
                  key={ek}
                  isExpanded={expanded[dk] ?? false}
                  onExpandedChange={(v) => toggleExpanded(dk, v)}
                >
                  <Disclosure.Heading>
                    <div className="flex items-center gap-2">
                      {editingKey?.dk === dk ? (
                        <>
                          <input
                            autoFocus
                            className="w-full flex-1 rounded-lg border border-dashed border-[var(--border)] bg-transparent px-3 py-2 font-mono text-sm text-foreground outline-none"
                            value={editingKey.name}
                            onChange={(e) => setEditingKey({ ...editingKey, name: e.target.value })}
                            onBlur={commitRename}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') e.currentTarget.blur()
                            }}
                            aria-label="编辑条目名称"
                          />
                          <Button
                            size="sm"
                            variant="danger"
                            onPress={() => {
                              const n = { ...entries }
                              delete n[ek]
                              setAt(path, n)
                            }}
                          >
                            删除
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            slot="trigger"
                            variant="ghost"
                            className="w-full justify-between rounded-lg border border-[var(--border)] bg-[var(--surface-secondary)] px-3 py-2 text-foreground"
                          >
                            <span
                              className="truncate font-mono text-sm font-medium hover:underline"
                              onClick={(e) => {
                                e.stopPropagation()
                                setEditingKey({ dk, path, oldKey: ek, name: ek })
                              }}
                              onPointerDown={(e) => e.stopPropagation()}
                              title="点击编辑名称"
                            >
                              {title}
                            </span>
                            <Disclosure.Indicator />
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onPress={() => {
                              const n = { ...entries }
                              delete n[ek]
                              setAt(path, n)
                            }}
                          >
                            删除
                          </Button>
                        </>
                      )}
                    </div>
                  </Disclosure.Heading>
                  <Disclosure.Content>
                    <Disclosure.Body className="mt-1 flex flex-col gap-2 rounded-lg border border-[var(--border)] p-3">
                      {field.fields &&
                        Object.entries(field.fields)
                          .filter(([, ff]) => fieldVisible(ff, ev))
                          .map(([fk, ff]) => (
                          <div key={fk} className="flex flex-col gap-1">
                            {ff.type !== 'boolean' && <Label>{ff.label}</Label>}
                            {renderField([...path, ek, fk], ff, (ev as Record<string, unknown>)?.[fk])}
                            {ff.description && <span className="text-xs text-neutral-500">{ff.description}</span>}
                          </div>
                        ))}
                    </Disclosure.Body>
                  </Disclosure.Content>
                </Disclosure>
              )
            })}
            {addingKey?.dk === baseKey ? (
              <input
                autoFocus
                className="w-full rounded-lg border border-dashed border-[var(--border)] bg-transparent px-3 py-2 font-mono text-sm text-foreground outline-none"
                value={addingKey.name}
                onChange={(e) => setAddingKey({ ...addingKey, name: e.target.value })}
                onBlur={commitAdd}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
                placeholder="输入配置名称，失焦即添加"
                aria-label="新配置名称"
              />
            ) : (
              <Button size="sm" variant="outline" onPress={() => setAddingKey({ dk: baseKey, path, name: '' })}>
                添加
              </Button>
            )}
          </div>
        )
      }
      case 'struct':
        return (
          <div className="flex flex-col gap-2">
            {field.fields &&
              Object.entries(field.fields)
                .filter(([, ff]) => fieldVisible(ff, value))
                .map(([fk, ff]) => (
                  <div key={fk} className="flex flex-col gap-1">
                    {ff.type !== 'boolean' && <Label>{ff.label}</Label>}
                    {renderField([...path, fk], ff, (value as Record<string, unknown>)?.[fk])}
                    {ff.description && <span className="text-xs text-neutral-500">{ff.description}</span>}
                  </div>
                ))}
          </div>
        )
      default:
        return <CommitInput value={value} onCommit={(v) => setAt(path, v)} />
    }
  }

  const doSave = async () => {
    if (!token || !selected || !schema) return
    setSaveState('saving')
    try {
      const values: Record<string, unknown> = {}
      for (const [key, field] of Object.entries(schema)) {
        if (field.type === 'dict' || field.type === 'list' || field.type === 'struct') values[key] = form[key]
        else if (field.type === 'boolean') values[key] = form[key] === true
        else if (field.type === 'number') values[key] = form[key] === '' ? '' : Number(form[key])
        else values[key] = String(form[key] ?? '')
      }
      const d = await adminSavePluginConfig(token, selected, values)
      if (d.status === 'success') {
        dirtyRef.current = false
        setSaveState('saved')
      } else {
        setSaveState('idle')
        toast.danger(d.message || '保存失败')
      }
    } catch (e) {
      setSaveState('idle')
      toast.danger(e instanceof Error ? e.message : '保存失败')
    }
  }

  useEffect(() => {
    if (!token || !selected || !schema || !dirtyRef.current) return
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
    setSaveState('saving')
    saveTimerRef.current = window.setTimeout(() => {
      void doSave()
    }, 700)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, selected, schema])

  useEffect(() => {
    if (tab === 'raw' && selected) void loadRaw(selected)
  }, [tab, selected])

  useEffect(() => {
    if (tab === 'form' && selected) void loadSchema(selected)
  }, [tab, selected])

  const selectedPlugin = plugins?.find((p) => p.name === selected)

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="插件设置" />

      <Card className="max-w-3xl">
        <Card.Content className="gap-4">
          <TextField>
            <Label>选择插件</Label>
            <Select value={selected} onChange={(k) => selectPlugin(String(k))} aria-label="选择插件">
              <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover>
                <ListBox>
                  {plugins?.map((p) => (
                    <ListBox.Item key={p.name} id={p.name} textValue={p.dir}>
                      {p.dir}
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                  ))}
                </ListBox>
              </Select.Popover>
            </Select>
          </TextField>

          {selected && (
            <Tabs selectedKey={tab} onSelectionChange={(k) => setTab(String(k) as 'form' | 'raw')}>
              <Tabs.List aria-label="配置方式">
                <Tabs.Tab id="form">
                  表单
                  <Tabs.Indicator />
                </Tabs.Tab>
                <Tabs.Tab id="raw">
                  原文
                  <Tabs.Indicator />
                </Tabs.Tab>
              </Tabs.List>

              <Tabs.Panel className="pt-4" id="form">
                {loading ? (
                  <div className="flex items-center justify-center gap-2 py-10">
                    <Spinner size="sm" />
                    <span className="text-sm text-neutral-500">加载中...</span>
                  </div>
                ) : schema && Object.keys(schema).length > 0 ? (
                  <div className="flex flex-col gap-4">
                    {Object.entries(schema)
                      .filter(([, f]) => fieldVisible(f, form))
                      .map(([key, field]) => (
                      <div key={key} className="flex flex-col gap-1">
                        {field.type !== 'boolean' && <Label>{field.label}</Label>}
                        {renderField([key], field, form[key])}
                        {field.description && <span className="text-xs text-neutral-500">{field.description}</span>}
                      </div>
                    ))}
                    <div className="flex items-center justify-end gap-2 text-xs text-neutral-500">
                      {saveState === 'saving' && <span>自动保存中...</span>}
                      {saveState === 'saved' && <span>已自动保存</span>}
                    </div>
                  </div>
                ) : (
                  <p className="py-6 text-center text-sm text-neutral-500">该插件未提供表单配置，可在「原文」中编辑</p>
                )}
              </Tabs.Panel>

              <Tabs.Panel className="pt-4" id="raw">
                {selected && (
                  <YamlEditor
                    plugin={selected}
                    value={raw}
                    onChange={setRaw}
                    onSaved={() => {
                      if (selectedPlugin?.configurable) void loadSchema(selected)
                    }}
                  />
                )}
              </Tabs.Panel>
            </Tabs>
          )}
        </Card.Content>
      </Card>

      {selected && selectedPlugin?.storage && (
        <Card className="max-w-3xl">
          <Card.Header>
            <div className="flex w-full items-center justify-between">
              <span className="text-base font-semibold">文件管理</span>
              <span className="text-xs text-neutral-500">目录：storage/{selectedPlugin.storage}</span>
            </div>
          </Card.Header>
          <Card.Content className="gap-2">
            <FileManager root={selectedPlugin.storage} />
          </Card.Content>
        </Card>
      )}
    </div>
  )
}
