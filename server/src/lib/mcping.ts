import net from 'node:net'
import dns from 'node:dns/promises'
import { Buffer } from 'node:buffer'

/**
 * Minecraft Server List Ping（Node 原生实现，参考 PHP MC-Server-Status-API）
 * - 优先解析 _minecraft._tcp.<host> 的 SRV 记录，命中则连 SRV target:port；无 SRV 才用 host:port
 * - 1.7+ 现代状态协议（TCP + VarInt 数据包），失败自动降级 legacy 0xFE（1.4~1.6）
 * - MOTD 传统 § 颜色码 / Chat Component 解析，输出 clean 纯文本与彩色 HTML
 */

export interface McPingPlayer {
  name: string
  name_clean?: string
  name_html?: string
  uuid?: string
}

export interface McPingResult {
  online: boolean
  host: string
  port: number
  latency_ms?: number | null
  icon?: string
  motd?: { raw?: string; clean?: string; html?: string }
  players?: { online: number; max: number; list?: McPingPlayer[] }
  version?: { name: string; name_clean?: string; protocol?: number }
  protocol_used?: 'modern' | 'legacy'
  srv_used?: boolean
  srv_record?: { target: string; port: number } | null
  error?: string
}

/** 解析 _minecraft._tcp.<host> SRV 记录，返回最优记录（priority 最小、同 priority 选 weight 最大） */
async function resolveSrv(host: string): Promise<{ target: string; port: number } | null> {
  try {
    const records = await dns.resolveSrv(`_minecraft._tcp.${host}`)
    if (!records.length) return null
    const best = records.sort((a, b) => a.priority - b.priority || b.weight - a.weight)[0]
    return { target: best.name, port: best.port }
  } catch {
    return null
  }
}

/* ---------- VarInt ---------- */
function writeVarInt(value: number): Buffer {
  const out: number[] = []
  let v = value >>> 0
  do {
    let b = v & 0x7f
    v >>>= 7
    if (v !== 0) b |= 0x80
    out.push(b)
  } while (v !== 0)
  return Buffer.from(out)
}

function readVarInt(buf: Buffer, offset: number): { value: number; bytes: number } {
  let value = 0
  let bytes = 0
  for (let i = 0; i < 5; i++) {
    if (offset + i >= buf.length) break
    const b = buf[offset + i]
    value |= (b & 0x7f) << (7 * i)
    bytes++
    if ((b & 0x80) === 0) break
  }
  return { value: value >>> 0, bytes }
}

/* ---------- MOTD ---------- */
const MC_COLORS: Record<string, string> = {
  '0': '#000000', '1': '#0000AA', '2': '#00AA00', '3': '#00AAAA',
  '4': '#AA0000', '5': '#AA00AA', '6': '#FFAA00', '7': '#AAAAAA',
  '8': '#555555', '9': '#5555FF', a: '#55FF55', b: '#55FFFF',
  c: '#FF5555', d: '#FF55FF', e: '#FFFF55', f: '#FFFFFF',
}
const MC_FORMAT: Record<string, string> = {
  l: 'bold', o: 'italic', n: 'underline', m: 'line-through', k: '', r: '',
}

function stripColorCodes(text: string): string {
  return text.replace(/\u00a7x[\u00a7A-Fa-f0-9]{6}/g, '').replace(/\u00a7[0-9A-Fa-fK-Ok-oRr]/g, '')
}

/** 传统 § 颜色码 → 彩色 HTML */
function legacyToHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  let html = ''
  let i = 0
  let openSpan = false
  const openTag = (style: string) => {
    if (openSpan) {
      html += '</span>'
    }
    html += `<span style="${style}">`
    openSpan = true
  }
  while (i < text.length) {
    const ch = text[i]
    if (ch === '\u00a7' && i + 1 < text.length) {
      const code = text[i + 1].toLowerCase()
      if (code === 'x' && i + 14 < text.length) {
        // §xR R G G B B 格式 (§x§r§r§g§g§b§b)
        const raw = text.slice(i + 2, i + 14).replace(/\u00a7/g, '')
        const hex = /^[0-9a-f]{6}$/i.test(raw) ? raw : ''
        openTag(`color:${hex ? '#' + hex : 'inherit'}`)
        i += 14
        continue
      }
      if (MC_COLORS[code]) {
        openTag(`color:${MC_COLORS[code]}`)
      } else if (MC_FORMAT[code] === 'bold') {
        openTag('font-weight:bold')
      } else if (MC_FORMAT[code] === 'italic') {
        openTag('font-style:italic')
      } else if (MC_FORMAT[code] === 'underline') {
        openTag('text-decoration:underline')
      } else if (MC_FORMAT[code] === 'line-through') {
        openTag('text-decoration:line-through')
      } else if (code === 'r') {
        if (openSpan) {
          html += '</span>'
          openSpan = false
        }
      }
      i += 2
      continue
    }
    html += esc(ch)
    i++
  }
  if (openSpan) html += '</span>'
  return html
}

/** 递归渲染 Chat Component 对象/数组 → 彩色 HTML */
function componentToHtml(node: unknown): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number' || typeof node === 'boolean') {
    return legacyToHtml(esc(String(node)))
  }
  if (Array.isArray(node)) return node.map(componentToHtml).join('')
  if (typeof node === 'object') {
    const o = node as Record<string, unknown>
    let styles: string[] = []
    const color = o.color
    if (typeof color === 'string') styles.push(`color:${color.startsWith('#') ? color : MC_COLORS[color] ?? color}`)
    if (o.bold) styles.push('font-weight:bold')
    if (o.italic) styles.push('font-style:italic')
    if (o.underlined) styles.push('text-decoration:underline')
    if (o.strikethrough) styles.push('text-decoration:line-through')
    let text = ''
    if (typeof o.text === 'string' || typeof o.text === 'number') text = legacyToHtml(esc(String(o.text)))
    if (Array.isArray(o.extra)) text += o.extra.map(componentToHtml).join('')
    if (styles.length) return `<span style="${styles.join(';')}">${text}</span>`
    return text
  }
  return ''
}

/** 统一 MOTD 解析：输入为字符串或 Chat Component，输出 raw/clean/html */
function parseMotd(desc: unknown): { raw: string; clean: string; html: string } {
  const raw = typeof desc === 'string' ? desc : JSON.stringify(desc ?? '')
  if (typeof desc === 'string') {
    return { raw, clean: stripColorCodes(desc), html: legacyToHtml(desc) }
  }
  return { raw, clean: stripColorCodes(componentToHtml(desc).replace(/<[^>]*>/g, '')), html: componentToHtml(desc) }
}

/* ---------- Socket 读取（带缓冲区，避免一次 data 事件消费整块导致后续读取丢失） ---------- */
class SocketReader {
  private socket: net.Socket
  private buffer = Buffer.alloc(0)
  private timeoutMs: number
  private waiters: Array<{
    length: number
    resolve: (b: Buffer) => void
    reject: (e: Error) => void
    timer: NodeJS.Timeout | null
  }> = []
  private onData: (chunk: Buffer) => void
  private onError: (e: Error) => void
  private onClose: () => void

  constructor(socket: net.Socket, timeoutMs: number) {
    this.socket = socket
    this.timeoutMs = timeoutMs
    this.onData = (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk])
      this.serve()
    }
    this.onError = (e) => this.fail(e)
    this.onClose = () => this.fail(new Error('连接已关闭'))
    socket.on('data', this.onData)
    socket.on('error', this.onError)
    socket.on('close', this.onClose)
  }

  private serve(): void {
    while (this.waiters.length) {
      const w = this.waiters[0]
      if (this.buffer.length < w.length) break
      if (w.timer) clearTimeout(w.timer)
      this.waiters.shift()
      const data = this.buffer.subarray(0, w.length)
      this.buffer = this.buffer.subarray(w.length)
      w.resolve(data)
    }
  }

  private fail(e: Error): void {
    while (this.waiters.length) {
      const w = this.waiters.shift()!
      if (w.timer) clearTimeout(w.timer)
      w.reject(e)
    }
  }

  readExact(n: number): Promise<Buffer> {
    if (this.buffer.length >= n) {
      const data = this.buffer.subarray(0, n)
      this.buffer = this.buffer.subarray(n)
      return Promise.resolve(data)
    }
    return new Promise((resolve, reject) => {
      const waiter = { length: n, resolve, reject, timer: null as NodeJS.Timeout | null }
      waiter.timer = setTimeout(() => {
        const i = this.waiters.indexOf(waiter)
        if (i >= 0) this.waiters.splice(i, 1)
        reject(new Error('读取超时'))
      }, this.timeoutMs)
      this.waiters.push(waiter)
    })
  }

  async readVarInt(): Promise<number> {
    let value = 0
    for (let i = 0; i < 5; i++) {
      const b = (await this.readExact(1))[0]
      value |= (b & 0x7f) << (7 * i)
      if ((b & 0x80) === 0) break
    }
    return value >>> 0
  }

  destroy(): void {
    this.socket.removeListener('data', this.onData)
    this.socket.removeListener('error', this.onError)
    this.socket.removeListener('close', this.onClose)
  }
}

function connect(host: string, port: number, timeoutMs: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host, port })
    socket.setTimeout(timeoutMs)
    socket.once('connect', () => {
      socket.setTimeout(0)
      resolve(socket)
    })
    socket.once('error', (e) => reject(e))
    socket.once('timeout', () => {
      socket.destroy()
      reject(new Error('连接超时'))
    })
  })
}

function writeAll(socket: net.Socket, data: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.write(data, (err) => (err ? reject(err) : resolve()))
  })
}

/* ---------- 现代协议 (1.7+) ---------- */
async function modernPing(host: string, port: number, timeoutMs: number): Promise<McPingResult> {
  const socket = await connect(host, port, timeoutMs)
  const reader = new SocketReader(socket, timeoutMs)
  try {
    // 握手包
    const address = Buffer.from(host, 'utf8')
    const handshake = Buffer.concat([
      Buffer.from([0x00]),
      writeVarInt(-1 >>> 0), // 协议版本 -1
      writeVarInt(address.length),
      address,
      Buffer.from([(port >> 8) & 0xff, port & 0xff]),
      writeVarInt(1), // nextState = status
    ])
    const handshakePacket = Buffer.concat([writeVarInt(handshake.length), handshake])
    await writeAll(socket, handshakePacket)

    // 状态请求
    const statusRequest = Buffer.from([0x01, 0x00])
    await writeAll(socket, statusRequest)

    // 读取响应：varint 包长度 + 包内容(包ID + varint字符串长度 + JSON)
    const packetLength = await reader.readVarInt()
    if (packetLength <= 0 || packetLength > 2 * 1024 * 1024) throw new Error('响应包长度异常')
    const packet = await reader.readExact(packetLength)
    const id = readVarInt(packet, 0)
    if (id.value !== 0) throw new Error('意外的数据包 ID')
    const strLen = readVarInt(packet, id.bytes)
    const json = packet
      .subarray(id.bytes + strLen.bytes, id.bytes + strLen.bytes + strLen.value)
      .toString('utf8')
    const data = JSON.parse(json) as {
      version?: { name?: string; protocol?: number }
      players?: { max?: number; online?: number; sample?: Array<{ name: string; id?: string }> }
      description?: unknown
      favicon?: string
      enforcesSecureChat?: boolean
    }
    const motd = parseMotd(data.description)
    return {
      online: true,
      host,
      port,
      version: {
        name: data.version?.name ?? '',
        name_clean: data.version?.name ? stripColorCodes(data.version.name) : '',
        protocol: data.version?.protocol,
      },
      players: {
        online: data.players?.online ?? 0,
        max: data.players?.max ?? 0,
        list: (data.players?.sample ?? []).map((p) => ({
          name: p.name,
          name_clean: stripColorCodes(p.name),
          name_html: legacyToHtml(p.name),
          uuid: p.id,
        })),
      },
      motd: {
        raw: motd.raw,
        clean: motd.clean,
        html: motd.html,
      },
      icon: data.favicon,
      protocol_used: 'modern',
    }
  } finally {
    reader.destroy()
    socket.destroy()
  }
}

/* ---------- Legacy 0xFE 协议 (1.4~1.6) ---------- */
async function legacyPing(host: string, port: number, timeoutMs: number): Promise<McPingResult> {
  const socket = await connect(host, port, timeoutMs)
  const reader = new SocketReader(socket, timeoutMs)
  try {
    await writeAll(socket, Buffer.from([0xfe, 0x01]))
    // 0xFF + ushort BE 长度 + UTF-16BE
    const head = await reader.readExact(3)
    if (head[0] !== 0xff) throw new Error('legacy 协议响应错误')
    const len = (head[1] << 8) | head[2]
    const data = await reader.readExact(len * 2)
    const text = data.toString('utf16le')
    const parts = text.replace(/^\u00a71\u0000/, '').split('\u0000')
    // [protocol, version, motd, online, max]
    const [, version, motd, online, max] = parts
    return {
      online: true,
      host,
      port,
      version: { name: version ?? '', name_clean: version ? stripColorCodes(version) : '' },
      players: { online: parseInt(online, 10) || 0, max: parseInt(max, 10) || 0 },
      motd: { raw: motd ?? '', clean: motd ? stripColorCodes(motd) : '', html: motd ? legacyToHtml(motd) : '' },
      protocol_used: 'legacy',
    }
  } finally {
    reader.destroy()
    socket.destroy()
  }
}

/** 入口：优先 SRV 解析，其次 host:port；协议上 modern → legacy 自动降级 */
export async function pingMinecraft(host: string, port = 25565, timeoutMs = 5000): Promise<McPingResult> {
  const srv = await resolveSrv(host)
  const target = srv?.target || host
  const targetPort = srv?.port || port
  const base: McPingResult = {
    online: false,
    host,
    port,
    latency_ms: null,
    srv_used: !!srv,
    srv_record: srv ?? null,
  }
  try {
    const r = await modernPing(target, targetPort, timeoutMs)
    return { ...r, host, port, srv_used: !!srv, srv_record: srv ?? null }
  } catch (e1) {
    try {
      const r = await legacyPing(target, targetPort, timeoutMs)
      return { ...r, host, port, srv_used: !!srv, srv_record: srv ?? null }
    } catch {
      return { ...base, error: (e1 as Error).message }
    }
  }
}
