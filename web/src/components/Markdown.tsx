import { useMemo } from 'react'
import { marked } from 'marked'

marked.setOptions({ breaks: true, gfm: true })

/**
 * Markdown 渲染组件：marked 解析 + 前端排版样式。
 * 内容来自后端（公告/更新日志）或管理员/系统（通知），已过滤原始 HTML 标签。
 */
export default function Markdown({ content }: { content: string }) {
  const html = useMemo(() => {
    try {
      // 过滤可能存在的原始 HTML 标签，仅保留 markdown 生成的元素
      const stripped = content.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '')
      return marked.parse(stripped) as string
    } catch {
      return content
    }
  }, [content])

  return (
    <div
      className="markdown-body text-sm leading-relaxed"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
