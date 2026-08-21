export interface ApiResponse<T = unknown> {
  status: string
  message?: string
  data?: T
  token?: string
  expiration_time?: string
}

export interface LoginSuccess {
  token: string
  expiration_time: string
}

export interface UserInfo {
  player_uuid: string
  username: string
  nickname: string | null
  permission: number
  Balance: number
  LastLoginTime: string
  LastLogoffTime: string
  TotalPlayTime: string
  skin_url: string
  client_id: string | null
  register_at: string | null
  join_days: number | null
  title: PlayerTitle | null
}

export interface PlayerTitle {
  displayName: string | null
  contents: string[]
  prefix: string | null
  suffix: string | null
  bracketLeft: string | null
  bracketRight: string | null
}

export interface Player {
  username: string
  nickname: string | null
  Balance: number
  TotalPlayTime: number
  LastLoginTime: string | null
}

export interface TextContentResponse {
  value: {
    HTML: string
    raw?: string
  }
}

export interface McStatusPlayer {
  name: string
  name_clean?: string
  name_html?: string
  uuid?: string
}

export interface McStatusResponse {
  online: boolean
  host?: string
  port?: number
  icon?: string
  motd?: {
    raw?: string
    clean?: string
    html?: string
  }
  players?: {
    online: number
    max: number
    list?: McStatusPlayer[]
  }
  version?: {
    name?: string
    name_raw?: string
    name_clean?: string
    name_html?: string
  }
}

export interface GiftRedeemResult {
  name: string
  money: number
  commands?: string[]
}

export interface ClientUserInfo {
  username: string
  uuid: string
  loginType: string
  AuthToken: string
}
