/**
 * 本地时间工具（与 PHP date('Y-m-d H:i:s') 一致，依赖进程 TZ，默认 Asia/Shanghai）。
 * 注意：不要用 toISOString()——它是 UTC，和 JS 解析 'YYYY-MM-DD HH:MM:SS' 时按本地时区解释不一致。
 */
const p2 = (n: number): string => String(n).padStart(2, '0')

/** 本地时间字符串 YYYY-MM-DD HH:MM:SS */
export function nowStr(d: Date = new Date()): string {
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`
}

/** 本地日期字符串 YYYY-MM-DD */
export function dateStr(d: Date = new Date()): string {
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
}

/** 本地时间 HH:MM:SS */
export function timeStr(d: Date = new Date()): string {
  return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`
}

/** 当前时间减去 min 分钟的本地字符串 */
export function minutesAgo(min: number, d: Date = new Date()): string {
  return nowStr(new Date(d.getTime() - min * 60000))
}

/** 当前时间加上 min 分钟的本地字符串 */
export function plusMinutes(min: number, d: Date = new Date()): string {
  return nowStr(new Date(d.getTime() + min * 60000))
}

/** 当前时间加上 h 小时的本地字符串 */
export function plusHours(h: number, d: Date = new Date()): string {
  return plusMinutes(h * 60, d)
}

/** 毫秒时间戳 → 本地字符串 YYYY-MM-DD HH:MM:SS（0/falsy 返回空串） */
export function msToStr(ms: number): string {
  if (!ms) return ''
  return nowStr(new Date(ms))
}
