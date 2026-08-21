export interface PluginConfigField {
  label: string
  type: 'text' | 'textarea' | 'number' | 'boolean' | 'select' | 'password' | 'list' | 'dict' | 'struct'
  description?: string
  default?: unknown
  options?: Record<string, string>
  fields?: Record<string, PluginConfigField>
  showWhen?: { field: string; value: string }
  presets?: { label: string; content: string }[]
}

export interface PluginManifest {
  name?: string
  version?: string
  main?: string
  description?: string
  author?: string
  dependencies?: Record<string, string>
}

export interface PluginLifecycle {
  getName(): string | null
  getVersion(): string | null
  getDependencies(): Record<string, string> | null
  onLoad(): void | Promise<void>
  onEnable(): void | Promise<void>
  onDisable(): void | Promise<void>
}

export interface Configurable {
  getConfigSchema(): Record<string, PluginConfigField>
  getStorageDir(): string | null
}

export interface PluginMeta {
  name: string
  path: string
  manifest: PluginManifest
  instance: PluginLifecycle
  realInstance: unknown
  enabled: boolean
}
