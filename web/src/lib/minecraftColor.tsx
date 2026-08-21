import { type CSSProperties, type ReactNode } from 'react'

const COLOR_CODES: Record<string, string> = {
  '0': '#000000',
  '1': '#0000AA',
  '2': '#00AA00',
  '3': '#00AAAA',
  '4': '#AA0000',
  '5': '#AA00AA',
  '6': '#FFAA00',
  '7': '#AAAAAA',
  '8': '#555555',
  '9': '#5555FF',
  a: '#55FF55',
  b: '#55FFFF',
  c: '#FF5555',
  d: '#FF55FF',
  e: '#FFFF55',
  f: '#FFFFFF',
}

const FORMAT_CODES: Record<string, CSSProperties> = {
  l: { fontWeight: 700 },
  o: { fontStyle: 'italic' },
  n: { textDecoration: 'underline' },
  m: { textDecoration: 'line-through' },
  k: { opacity: 0.4 },
}

export function stripMcCodes(text: string): string {
  return text.replace(/[§&][0-9a-fk-or]/gi, '')
}

export function parseMcText(text: string): ReactNode[] {
  const tokens: ReactNode[] = []
  const regex = /[§&][0-9a-fk-or]/gi
  let lastIndex = 0
  let color: string | null = null
  let formats: CSSProperties = {}
  let key = 0

  const pushText = (str: string) => {
    if (!str) return
    tokens.push(
      <span key={key++} style={{ color: color ?? undefined, ...formats }}>
        {str}
      </span>,
    )
  }

  let m: RegExpExecArray | null
  while ((m = regex.exec(text)) !== null) {
    pushText(text.slice(lastIndex, m.index))
    const code = m[0][1].toLowerCase()
    if (code === 'r') {
      color = null
      formats = {}
    } else if (FORMAT_CODES[code]) {
      formats = { ...formats, ...FORMAT_CODES[code] }
    } else if (COLOR_CODES[code]) {
      color = COLOR_CODES[code]
      formats = {}
    }
    lastIndex = regex.lastIndex
  }
  pushText(text.slice(lastIndex))

  if (tokens.length === 0) {
    return [text]
  }
  return tokens
}

export function McText({ text, className }: { text: string; className?: string }) {
  return <span className={className}>{parseMcText(text)}</span>
}

export function TitleTag({ title }: { title: { contents?: string[]; prefix?: string | null; suffix?: string | null; bracketLeft?: string | null; bracketRight?: string | null } | null }) {
  if (!title) return null
  const content = (title.contents ?? []).join(' ')
  const prefixed = `${title.prefix ?? ''}${content}${title.suffix ?? ''}`
  return (
    <span className="inline-flex items-center gap-0.5 font-medium">
      {title.bracketLeft && <span className="text-neutral-500">{title.bracketLeft}</span>}
      <McText text={prefixed} />
      {title.bracketRight && <span className="text-neutral-500">{title.bracketRight}</span>}
    </span>
  )
}
