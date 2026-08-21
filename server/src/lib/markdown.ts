import { marked } from 'marked'

/**
 * Markdown 渲染（对应 Parsedown::text）
 * 保留内联 HTML（Tailwind class 等）、支持表格/代码块等 GFM。
 */
export function markdownToHtml(text: string): string {
  if (text === '') return ''
  return marked.parse(text, { async: false }) as string
}
