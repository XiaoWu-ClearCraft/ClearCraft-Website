import { useRef } from 'react'

export type CodeLanguage = 'yaml' | 'json' | 'markdown' | 'text'

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function highlightYaml(src: string): string {
  let html = escapeHtml(src)
  html = html.replace(/^(\s*)(#.*)$/gm, '$1<span class="text-neutral-400">$2</span>')
  html = html.replace(/^(\s*)(-?\s*)?([A-Za-z_][\w.\-]*?)(\s*:)/gm, '$1$2<span class="text-sky-600">$3</span>$4')
  html = html.replace(/(:\s*)("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g, '$1<span class="text-green-600">$2</span>')
  html = html.replace(/(:\s*)(true|false|null|~)(\s*$)/gim, '$1<span class="text-purple-600">$2</span>$3')
  html = html.replace(/(:\s*)(-?\d[\d._]*)(\s*$)/g, '$1<span class="text-orange-500">$2</span>$3')
  html = html.replace(/(:\s*)([^#\n<]+)$/gm, '$1<span class="text-neutral-600">$2</span>')
  return html
}

function highlightJson(src: string): string {
  return escapeHtml(src)
    .replace(/(&quot;)((?:\\.|[^&])*?)(&quot;)(\s*:)/g, '<span class="text-sky-600">$1$2$3</span>$4')
    .replace(/(:\s*)(&quot;(?:\\.|[^&])*?&quot;)/g, ':$1<span class="text-green-600">$2</span>')
    .replace(/(:\s*)(-?\d[\d.eE+-]*)/g, ':$1<span class="text-orange-500">$2</span>')
    .replace(/(:\s*)(true|false|null)/g, ':$1<span class="text-purple-600">$2</span>')
}

function highlightMarkdown(src: string): string {
  return escapeHtml(src)
    .replace(/^(#{1,6})(\s*)([^\n]+)$/gm, '<span class="text-sky-600 font-bold">$1$2$3</span>')
    .replace(/\*\*([^*]+)\*\*/g, '<span class="font-bold">$1</span>')
    .replace(/`([^`]+)`/g, '<span class="rounded bg-[var(--surface-secondary)] px-1">$1</span>')
}

function highlightText(src: string): string {
  return escapeHtml(src)
}

function highlight(src: string, lang: CodeLanguage): string {
  if (lang === 'yaml') return highlightYaml(src)
  if (lang === 'json') return highlightJson(src)
  if (lang === 'markdown') return highlightMarkdown(src)
  return highlightText(src)
}

export function languageFromFile(name: string): CodeLanguage {
  const ext = name.toLowerCase().split('.').pop() ?? ''
  if (ext === 'yml' || ext === 'yaml') return 'yaml'
  if (ext === 'json') return 'json'
  if (ext === 'md' || ext === 'markdown') return 'markdown'
  return 'text'
}

export default function CodeEditor({
  value,
  onChange,
  language,
  onSave,
}: {
  value: string
  onChange: (v: string) => void
  language: CodeLanguage
  onSave?: () => void
}) {
  const preRef = useRef<HTMLPreElement>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const gutterRef = useRef<HTMLDivElement>(null)
  const lines = value.split('\n')

  const sync = () => {
    if (taRef.current) {
      const st = taRef.current.scrollTop
      if (preRef.current) {
        preRef.current.scrollTop = st
        preRef.current.scrollLeft = taRef.current.scrollLeft
      }
      if (gutterRef.current) {
        gutterRef.current.style.transform = `translateY(-${st}px)`
      }
    }
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.ctrlKey && (e.key === 's' || e.key === 'S')) {
      e.preventDefault()
      onSave?.()
    }
  }

  return (
    <div className="relative overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex h-80">
        <div className="overflow-hidden border-r border-[var(--border)]">
          <div ref={gutterRef} className="select-none bg-[var(--surface-secondary)] px-2 py-2 text-right font-mono text-xs leading-5 text-neutral-400">
            {lines.map((_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
        </div>
        <div className="relative min-w-0 flex-1">
          <pre
            ref={preRef}
            aria-hidden
            className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre px-3 py-2 font-mono text-xs leading-5"
            dangerouslySetInnerHTML={{ __html: highlight(value, language) }}
          />
          <textarea
            ref={taRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onScroll={sync}
            onKeyDown={onKeyDown}
            spellCheck={false}
            aria-label="代码编辑器"
            className="relative h-80 w-full resize-none whitespace-pre bg-transparent px-3 py-2 font-mono text-xs leading-5 text-transparent caret-[var(--foreground)] outline-none"
          />
        </div>
      </div>
    </div>
  )
}
