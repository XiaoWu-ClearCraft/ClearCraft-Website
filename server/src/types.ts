export interface RconConfig {
  Host: string
  Port: number
  Password: string
  TimeOut: number
}

export interface MySqlConfig {
  Host: string
  Port: number
  User: string
  Password: string
  Name: string
  Prefix?: string
}

export interface DbEntryConfig {
  Type: 'MySQL' | 'Ibid'
  Prefix: string
  MySQL?: MySqlConfig
  enable?: boolean
  Data?: Record<string, string>
}

export interface SiteSectionConfig {
  enable?: boolean
  type: 'host' | 'suffix'
  host?: string
  suffix?: string
  Name?: string
  icon?: string
  cache_ttl_days?: number
}

export interface Config {
  ConfigVersion: string
  debug: boolean
  Game: {
    Server: { Ip: string; Intercept: boolean }
    Database: {
      ClearCraft_SQL: DbEntryConfig
      CMI: DbEntryConfig
      LiteBans: DbEntryConfig
      HyperZoneLogin: DbEntryConfig
      SimpleTitle?: DbEntryConfig
    }
    Commands: { Mode: string; RCON: RconConfig }
  }
  WebSite: {
    Name: string
    Icon: string
    Database: { Type: string; Prefix: string; MySQL: MySqlConfig }
    LiteBans: SiteSectionConfig
    Api: SiteSectionConfig
    dashboard: SiteSectionConfig
    resource: SiteSectionConfig
  }
  Email: {
    AdminEmail: string
    SMTP: {
      Host: string
      SMTPAuth: boolean
      Username: string
      Password: string
      SMTPSecure: string
      Port: number
      CharSet: string
      From?: { Address: string; Name: string }
    }
    MaxAttempts: number
  }
  CORSAllowedOrigins: string[]
  experiment?: Record<string, unknown>
  [key: string]: unknown
}
