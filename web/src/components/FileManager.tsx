import { Button, Card, Input, ListBox, Select, Spinner, toast } from '@heroui/react'
import { useEffect, useRef, useState } from 'react'
import {
  adminFileAction,
  adminFileRead,
  adminFileWrite,
  adminFilesList,
  adminFileUpload,
  adminGetResourcePermission,
  adminSaveResourcePermission,
  type FileEntry,
} from '../lib/api'
import { getToken } from '../lib/auth'
import CodeEditor, { languageFromFile } from './CodeEditor'

interface ClipboardItem {
  root: string
  path: string
}

interface Clipboard {
  items: ClipboardItem[]
  cut: boolean
}

interface EditState {
  path: string
  content: string
  encoding?: 'text' | 'image' | 'base64'
  mime?: string
  loading: boolean
  error?: string
}

function formatSize(n: number | null): string {
  if (n == null) return ''
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
  if (n >= 1024) return `${Math.round(n / 1024)} KB`
  return `${n} B`
}

export default function FileManager({ root }: { root: string }) {
  const token = getToken()
  const [path, setPath] = useState('')
  const [entries, setEntries] = useState<FileEntry[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [clipboard, setClipboard] = useState<Clipboard | null>(null)
  const [newName, setNewName] = useState('')
  const [creating, setCreating] = useState<'dir' | 'file' | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameVal, setRenameVal] = useState('')
  const [permTarget, setPermTarget] = useState<{ path: string; permission: number; usernames: string } | null>(null)
  const [editing, setEditing] = useState<EditState | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const fileRef = useRef<HTMLInputElement>(null)

  const load = () => {
    if (!token) return
    setLoading(true)
    adminFilesList(token, root, path)
      .then((d) => {
        if (d.status === 'success' && d.data) setEntries(d.data.entries)
        else toast.danger(d.message ?? '加载失败')
      })
      .catch((e) => toast.danger(e instanceof Error ? e.message : '加载失败'))
      .finally(() => setLoading(false))
  }

  useEffect(load, [root, path, token])

  useEffect(() => {
    setSelected([])
  }, [root, path])

  const runAction = async (body: Record<string, unknown>): Promise<boolean> => {
    if (!token) return false
    try {
      const d = await adminFileAction(token, { root, ...body })
      if (d.status !== 'success') {
        toast.danger(d.message || '操作失败')
        return false
      }
      return true
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : '操作失败')
      return false
    }
  }

  const act = async (body: Record<string, unknown>) => {
    if (await runAction(body)) load()
  }

  const paste = async () => {
    if (!clipboard) return
    let ok = true
    for (const item of clipboard.items) {
      ok = (await runAction({ path, action: 'paste', sourceRoot: item.root, sourcePath: item.path, cut: clipboard.cut })) && ok
    }
    if (ok) {
      toast.success(clipboard.cut ? '剪切粘贴完成' : '复制粘贴完成')
      setClipboard(null)
    }
    load()
  }

  const join = (p: string, name: string) => (p ? `${p}/${name}` : name)
  const target = (name: string) => join(path, name)

  const create = () => {
    if (!newName.trim()) return
    void act({ path, action: creating === 'dir' ? 'create_dir' : 'create_file', name: newName.trim() })
    setNewName('')
    setCreating(null)
  }

  const upload = () => {
    fileRef.current?.click()
  }

  const onFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f || !token) return
    try {
      const d = await adminFileUpload(token, root, path, f)
      if (d.status !== 'success') toast.danger(d.message || '上传失败')
      else {
        toast.success(`已上传 ${f.name}`)
        load()
      }
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : '上传失败')
    }
    if (fileRef.current) fileRef.current.value = ''
  }

  const confirmRename = () => {
    if (renaming && renameVal.trim()) {
      void act({ path, action: 'rename', target: target(renaming), new_name: renameVal.trim() })
      setRenaming(null)
      setRenameVal('')
    }
  }

  const openPerm = async (name: string) => {
    if (!token) return
    const p = target(name)
    try {
      const d = await adminGetResourcePermission(token, p)
      setPermTarget({ path: p, permission: d.status === 'success' && d.data ? d.data.permission : 0, usernames: d.status === 'success' && d.data ? d.data.usernames : '' })
    } catch (e) {
      setPermTarget({ path: p, permission: 0, usernames: '' })
    }
  }

  const savePerm = async () => {
    if (!token || !permTarget) return
    try {
      const d = await adminSaveResourcePermission(token, permTarget.path, permTarget.permission, permTarget.usernames)
      if (d.status !== 'success') toast.danger(d.message || '保存失败')
      else toast.success('权限已保存')
      setPermTarget(null)
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : '保存失败')
    }
  }

  const openEdit = async (name: string) => {
    if (!token) return
    const p = target(name)
    setEditing({ path: p, content: '', loading: true })
    try {
      const d = await adminFileRead(token, root, p)
      if (d.status === 'success' && d.data) {
        setEditing({ path: p, content: d.data.content, encoding: d.data.encoding, mime: d.data.mime, loading: false })
      } else {
        setEditing({ path: p, content: '', loading: false, error: d.message || '读取失败' })
        toast.danger(d.message || '读取失败')
      }
    } catch (e) {
      setEditing({ path: p, content: '', loading: false, error: e instanceof Error ? e.message : '读取失败' })
      toast.danger(e instanceof Error ? e.message : '读取失败')
    }
  }

  const downloadFile = async (name: string) => {
    if (!token) return
    try {
      const d = await adminFileRead(token, root, target(name))
      if (d.status !== 'success' || !d.data) {
        toast.danger(d.message || '下载失败')
        return
      }
      let blob: Blob
      if (d.data.encoding === 'text') {
        blob = new Blob([d.data.content], { type: 'text/plain' })
      } else {
        const bin = atob(d.data.content)
        const arr = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i)
        blob = new Blob([arr], d.data.encoding === 'image' && d.data.mime ? { type: d.data.mime } : undefined)
      }
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : '下载失败')
    }
  }

  const toggleSelect = (name: string, on: boolean) => {
    setSelected((s) => (on ? (s.includes(name) ? s : [...s, name]) : s.filter((n) => n !== name)))
  }

  const batchDelete = async () => {
    const names = selected
    setSelected([])
    let ok = true
    for (const n of names) {
      ok = (await runAction({ path, action: 'delete', target: target(n) })) && ok
    }
    if (ok) toast.success(`已删除 ${names.length} 项`)
    load()
  }

  const batchClipboard = (cut: boolean) => {
    if (selected.length === 0) return
    setClipboard({ items: selected.map((n) => ({ root, path: target(n) })), cut })
    setSelected([])
  }

  const saveEdit = async () => {
    if (!token || !editing) return
    try {
      const d = await adminFileWrite(token, root, editing.path, editing.content)
      if (d.status !== 'success') toast.danger(d.message || '保存失败')
      else {
        toast.success('文件已保存')
        setEditing(null)
        load()
      }
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : '保存失败')
    }
  }

  const crumbs = path.split('/').filter(Boolean)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" isDisabled={!path} onPress={() => setPath(crumbs.slice(0, -1).join('/'))}>
          上一级
        </Button>
        <span className="text-sm text-neutral-500">
          / {crumbs.map((c, i) => (
            <button key={i} type="button" className="hover:text-accent" onClick={() => setPath(crumbs.slice(0, i + 1).join('/'))}>
              {c}
            </button>
          )).reduce<React.ReactNode[]>((acc, el, i) => (i === 0 ? [el] : [...acc, <span key={`s${i}`}> / </span>, el]), [])}
        </span>
        {clipboard && (
          <Button size="sm" variant="primary" onPress={() => void paste()}>
            粘贴{clipboard.cut ? '(剪切)' : '(复制)'} ({clipboard.items.length})
          </Button>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          {clipboard && (
            <Button size="sm" variant="outline" onPress={() => setClipboard(null)}>清除剪贴板</Button>
          )}
          <input ref={fileRef} type="file" className="hidden" onChange={(e) => void onFileChange(e)} />
          <Button size="sm" variant="outline" onPress={upload}>上传文件</Button>
          <Button size="sm" variant="outline" onPress={() => { setCreating('file'); setNewName('') }}>新建文件</Button>
          <Button size="sm" variant="outline" onPress={() => { setCreating('dir'); setNewName('') }}>新建文件夹</Button>
        </div>
      </div>

      {creating && (
        <div className="flex items-center gap-2">
          <Input placeholder={creating === 'dir' ? '文件夹名称' : '文件名'} value={newName} onChange={(e) => setNewName(e.target.value)} className="w-56" />
          <Button size="sm" variant="primary" onPress={create}>创建</Button>
          <Button size="sm" variant="outline" onPress={() => setCreating(null)}>取消</Button>
        </div>
      )}

      {selected.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-sm">
          <span className="text-neutral-500">已选 {selected.length} 项</span>
          <Button size="sm" variant="outline" onPress={() => batchClipboard(false)}>批量复制</Button>
          <Button size="sm" variant="outline" onPress={() => batchClipboard(true)}>批量剪切</Button>
          <Button size="sm" variant="danger" onPress={() => { if (window.confirm(`确认删除选中的 ${selected.length} 项？`)) void batchDelete() }}>批量删除</Button>
          <div className="ml-auto">
            <Button size="sm" variant="outline" onPress={() => setSelected([])}>取消选择</Button>
          </div>
        </div>
      )}

      <Card>
        <Card.Content className="p-0">
          {loading && entries === null ? (
            <div className="flex items-center justify-center gap-2 py-8">
              <Spinner size="sm" />
              <span className="text-sm text-neutral-500">加载中...</span>
            </div>
          ) : entries && entries.length === 0 ? (
            <p className="py-8 text-center text-sm text-neutral-500">空目录</p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {entries?.map((e) => (
                <div key={e.name} className="flex items-center gap-3 px-4 py-2 text-sm">
                  {renaming === e.name ? (
                    <>
                      <Input value={renameVal} onChange={(x) => setRenameVal(x.target.value)} className="w-56" />
                      <Button size="sm" variant="primary" onPress={confirmRename}>确定</Button>
                      <Button size="sm" variant="outline" onPress={() => setRenaming(null)}>取消</Button>
                    </>
                  ) : (
                    <>
                      <input
                        type="checkbox"
                        checked={selected.includes(e.name)}
                        onChange={(ev) => toggleSelect(e.name, ev.target.checked)}
                        className="accent-[var(--accent)]"
                        aria-label={`选择 ${e.name}`}
                      />
                      <span className={e.is_dir ? 'text-accent' : 'text-neutral-600 dark:text-neutral-400'}>{e.is_dir ? '📁' : '📄'}</span>
                      <button
                        type="button"
                        className={e.is_dir ? 'font-medium hover:text-accent' : 'truncate hover:text-accent'}
                        onClick={() => (e.is_dir ? setPath(join(path, e.name)) : void openEdit(e.name))}
                      >
                        {e.name}
                      </button>
                      <span className="ml-auto text-xs text-neutral-400">{e.is_dir ? '文件夹' : formatSize(e.size)}</span>
                      <div className="flex gap-1">
                        {!e.is_dir && (
                          <>
                            <Button size="sm" variant="outline" onPress={() => void openEdit(e.name)}>编辑</Button>
                            <Button size="sm" variant="outline" onPress={() => void downloadFile(e.name)}>下载</Button>
                          </>
                        )}
                        {root === 'resource' && (
                          <Button size="sm" variant="outline" onPress={() => void openPerm(e.name)}>权限</Button>
                        )}
                        <Button size="sm" variant="outline" onPress={() => { setClipboard({ items: [{ root, path: target(e.name) }], cut: false }) }}>复制</Button>
                        <Button size="sm" variant="outline" onPress={() => { setClipboard({ items: [{ root, path: target(e.name) }], cut: true }) }}>剪切</Button>
                        <Button size="sm" variant="outline" onPress={() => { setRenaming(e.name); setRenameVal(e.name) }}>重命名</Button>
                        <Button size="sm" variant="danger" onPress={() => { if (window.confirm(`确认删除 ${e.name}？`)) void act({ path, action: 'delete', target: target(e.name) }) }}>删除</Button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card.Content>
      </Card>

      {editing && (
        <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="modal-open relative w-full max-w-3xl border border-[var(--border)]">
            <Card.Content className="gap-3">
              <div className="flex items-center justify-between">
                <span className="break-all text-sm font-medium">/{editing.path}</span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onPress={() => setEditing(null)}>取消</Button>
                  {!editing.loading && !editing.error && editing.encoding === 'text' && (
                    <Button size="sm" variant="primary" onPress={() => void saveEdit()}>保存</Button>
                  )}
                </div>
              </div>
              {editing.loading ? (
                <div className="flex items-center justify-center gap-2 py-10">
                  <Spinner size="sm" />
                  <span className="text-sm text-neutral-500">读取文件中...</span>
                </div>
              ) : editing.error ? (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-danger">
                  {editing.error}
                </div>
              ) : editing.encoding === 'image' ? (
                <div className="flex max-h-[70vh] items-center justify-center overflow-auto">
                  <img src={`data:${editing.mime};base64,${editing.content}`} alt={editing.path} className="max-h-full max-w-full object-contain" />
                </div>
              ) : editing.encoding === 'base64' ? (
                <p className="py-10 text-center text-sm text-neutral-500">二进制文件，无法在编辑器中预览，请在列表中点击「下载」</p>
              ) : (
                <CodeEditor
                  value={editing.content}
                  onChange={(c) => setEditing({ ...editing, content: c })}
                  language={languageFromFile(editing.path.split('/').pop() ?? '')}
                  onSave={() => void saveEdit()}
                />
              )}
              {!editing.loading && !editing.error && editing.encoding === 'text' && (
                <p className="text-xs text-neutral-500">Ctrl+S 保存 · Ctrl+Z 撤销</p>
              )}
            </Card.Content>
          </Card>
        </div>
      )}

      {permTarget && (
        <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setPermTarget(null)}>
          <Card className="modal-open relative w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <Card.Content className="gap-3">
              <div className="font-semibold">设置访问权限</div>
              <div className="break-all text-xs text-neutral-500">路径：/{permTarget.path}</div>
              <div className="flex flex-col gap-1">
                <span className="text-sm text-neutral-500">访问级别</span>
                <Select
                  value={String(permTarget.permission)}
                  onChange={(k) => setPermTarget({ ...permTarget, permission: Number(k) })}
                  aria-label="访问级别"
                >
                  <Select.Trigger>
                    <Select.Value />
                    <Select.Indicator />
                  </Select.Trigger>
                  <Select.Popover>
                    <ListBox>
                      <ListBox.Item id="0" textValue="公开（所有人可访问）">公开（所有人可访问）<ListBox.ItemIndicator /></ListBox.Item>
                      <ListBox.Item id="1" textValue="需登录">需登录<ListBox.ItemIndicator /></ListBox.Item>
                      <ListBox.Item id="2" textValue="仅管理员">仅管理员<ListBox.ItemIndicator /></ListBox.Item>
                      <ListBox.Item id="3" textValue="仅超级管理员">仅超级管理员<ListBox.ItemIndicator /></ListBox.Item>
                    </ListBox>
                  </Select.Popover>
                </Select>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-sm text-neutral-500">额外允许的用户（逗号分隔，可留空）</span>
                <Input value={permTarget.usernames} onChange={(e) => setPermTarget({ ...permTarget, usernames: e.target.value })} placeholder="user1,user2" />
              </div>
              <p className="text-xs text-neutral-500">文件夹权限将自动同步到子文件</p>
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="outline" onPress={() => setPermTarget(null)}>取消</Button>
                <Button size="sm" variant="primary" onPress={() => void savePerm()}>保存</Button>
              </div>
            </Card.Content>
          </Card>
        </div>
      )}
    </div>
  )
}
