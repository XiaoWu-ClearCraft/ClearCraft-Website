import net from 'node:net'

const SERVERDATA_AUTH = 3
const SERVERDATA_AUTH_RESPONSE = 2
const SERVERDATA_EXECCOMMAND = 2
const SERVERDATA_RESPONSE_VALUE = 0

/** Source RCON 客户端（对应 thedudeguy/rcon） */
export class Rcon {
  private host: string
  private port: number
  private password: string
  private timeout: number
  private socket: net.Socket | null = null
  private buffer = Buffer.alloc(0)

  constructor(host: string, port: number, password: string, timeout = 3) {
    this.host = host
    this.port = port
    this.password = password
    this.timeout = timeout
  }

  private async send(type: number, id: number, payload: string): Promise<void> {
    const socket = this.socket
    if (!socket) throw new Error('Not connected')
    const body = Buffer.alloc(4 + 4 + Buffer.byteLength(payload) + 2)
    body.writeInt32LE(id, 0)
    body.writeInt32LE(type, 4)
    body.write(payload, 8, 'utf8')
    const length = body.length
    const header = Buffer.alloc(4)
    header.writeInt32LE(length, 0)
    socket.write(Buffer.concat([header, body]))
  }

  private async readPacket(): Promise<{ id: number; type: number; payload: string } | null> {
    const socket = this.socket
    if (!socket) return null
    while (this.buffer.length < 4) {
      await this.waitData()
    }
    const length = this.buffer.readInt32LE(0)
    if (length < 0 || length > 65535) throw new Error('Invalid packet length')
    while (this.buffer.length < 4 + length) {
      await this.waitData()
    }
    const body = this.buffer.subarray(4, 4 + length)
    this.buffer = this.buffer.subarray(4 + length)
    const id = body.readInt32LE(0)
    const type = body.readInt32LE(4)
    // payload 以 \0 结尾（双 \0 结尾的包）
    let payload = body.subarray(8).toString('utf8')
    payload = payload.replace(/\0+$/, '')
    return { id, type, payload }
  }

  private waitData(): Promise<void> {
    return new Promise((resolve, reject) => {
      const socket = this.socket
      if (!socket) {
        reject(new Error('Not connected'))
        return
      }
      const onData = () => {
        cleanup()
        resolve()
      }
      const onEnd = () => {
        cleanup()
        reject(new Error('Connection closed'))
      }
      const onError = (e: Error) => {
        cleanup()
        reject(e)
      }
      const cleanup = () => {
        socket.off('data', onData)
        socket.off('end', onEnd)
        socket.off('error', onError)
      }
      socket.once('data', onData)
      socket.once('end', onEnd)
      socket.once('error', onError)
    })
  }

  connect(): Promise<boolean> {
    return new Promise((resolve) => {
      const socket = net.createConnection({ host: this.host, port: this.port }, () => {
        this.socket = socket
        void this.doAuth().then((ok) => resolve(ok)).catch(() => resolve(false))
      })
      socket.on('data', (d) => {
        this.buffer = Buffer.concat([this.buffer, d])
      })
      socket.on('error', () => {
        this.socket = null
        resolve(false)
      })
      socket.setTimeout(this.timeout * 1000)
      socket.on('timeout', () => {
        socket.destroy()
        this.socket = null
        resolve(false)
      })
    })
  }

  private async doAuth(): Promise<boolean> {
    await this.send(SERVERDATA_AUTH, 1, this.password)
    const deadline = Date.now() + this.timeout * 1000
    let gotResponse = false
    let gotValue = false
    while (Date.now() < deadline) {
      const pkt = await this.readPacket().catch(() => null)
      if (!pkt) break
      if (pkt.type === SERVERDATA_AUTH_RESPONSE) {
        gotResponse = true
        if (pkt.id === -1) return false
      }
      if (pkt.type === SERVERDATA_RESPONSE_VALUE) {
        gotValue = true
      }
      if (gotResponse) {
        // 认证成功后需要吃掉后续的空包
        if (gotValue && pkt.payload === '') return true
      }
    }
    return gotResponse
  }

  async sendCommand(command: string): Promise<string> {
    if (!this.socket) throw new Error('Not connected')
    await this.send(SERVERDATA_EXECCOMMAND, 2, command)
    const deadline = Date.now() + this.timeout * 1000
    let result = ''
    let gotEmpty = false
    while (Date.now() < deadline) {
      const pkt = await this.readPacket().catch(() => null)
      if (!pkt) break
      if (pkt.id === 2 && pkt.type === SERVERDATA_RESPONSE_VALUE) {
        if (pkt.payload === '') {
          if (gotEmpty) break
          gotEmpty = true
          continue
        }
        result += pkt.payload
      }
      if (pkt.type === SERVERDATA_AUTH_RESPONSE) {
        continue
      }
    }
    return result
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.destroy()
      this.socket = null
    }
  }
}
