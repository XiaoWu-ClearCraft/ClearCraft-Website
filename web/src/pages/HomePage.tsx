import { Card, CardContent, CardHeader, Link, Toast } from '@heroui/react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faBook, faComments, faCube, faPalette } from '@fortawesome/free-solid-svg-icons'
import { useEffect, useState, type ComponentType } from 'react'
import ThemeSwitcher from '../components/ThemeSwitcher'
import { useTheme } from '../lib/theme'
import { fetchHomeConfig, type HomeConfig } from '../lib/api'
import { usePluginUi } from '../hooks/usePluginUi'
import { pluginComponents, type PluginInjection } from '../plugins/registry'

const BTN_STYLES: Record<string, string> = {
  primary: 'inline-flex items-center justify-center rounded-full bg-accent px-8 py-3 text-base font-semibold text-accent-foreground transition hover:opacity-90',
  outline: 'inline-flex items-center justify-center rounded-full border border-[var(--border)] px-8 py-3 text-base font-medium transition hover:bg-[var(--surface-secondary)]',
  ghost: 'inline-flex items-center justify-center rounded-full px-8 py-3 text-base font-medium transition hover:bg-[var(--surface-secondary)]',
  danger: 'inline-flex items-center justify-center rounded-full bg-red-500 px-8 py-3 text-base font-semibold text-white transition hover:opacity-90',
}

function scrollTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
}

function InjectionList({ items }: { items: PluginInjection[] }) {
  return (
    <>
      {items.map((item, index) => {
        const Component = pluginComponents[item.component] as ComponentType<Record<string, unknown>> | undefined
        if (!Component) return null
        return <Component key={`${item.component}-${index}`} {...(item.props ?? {})} />
      })}
    </>
  )
}

const FALLBACK: HomeConfig = {
  title: '欢迎来到 ClearCraft!',
  subtitle: '清晰世界 - 插件生存服务器',
  intro_mode: 'section',
  intro_cards: [],
  intro_text_html: '',
  buttons: [],
  sections: [],
  header_links: [],
}

export default function HomePage() {
  const { theme, setTheme } = useTheme()
  const [config, setConfig] = useState<HomeConfig>(FALLBACK)
  const injections = usePluginUi()

  useEffect(() => {
    let alive = true
    fetchHomeConfig()
      .then((d) => {
        if (alive && d.status === 'success' && d.data) setConfig(d.data)
      })
      .catch(() => {/* 使用默认值 */})
    return () => {
      alive = false
    }
  }, [])

  const chatItems = (injections ?? []).filter((i) => i.slot === 'home-ai-chat')
  const donorItems = (injections ?? []).filter((i) => i.slot === 'home-donors')
  const hasChat = chatItems.length > 0
  const hasDonors = donorItems.length > 0
  const sections = config.sections ?? []
  const headerLinks = config.header_links ?? []
  const sectionId = (s: { id: string }, i: number) => s.id || `section-${i}`

  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)]">
      <Toast.Provider placement="bottom end" />
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--background)]/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <div className="flex items-center gap-2">
            <FontAwesomeIcon icon={faCube} className="text-accent" />
            <span className="text-lg font-bold">ClearCraft</span>
          </div>
          <nav className="ml-4 hidden gap-2 md:flex">
            <button
              onClick={() => scrollTo('intro')}
              className="rounded-lg px-3 py-1.5 text-sm text-neutral-700 transition-colors hover:bg-[var(--surface-secondary)] dark:text-neutral-300"
            >
              简介
            </button>
            {sections.map((s, i) =>
              s.nav ? (
                <button
                  key={i}
                  onClick={() => scrollTo(sectionId(s, i))}
                  className="rounded-lg px-3 py-1.5 text-sm text-neutral-700 transition-colors hover:bg-[var(--surface-secondary)] dark:text-neutral-300"
                >
                  {s.title}
                </button>
              ) : null,
            )}
            {hasChat && (
              <button
                onClick={() => scrollTo('chat')}
                className="rounded-lg px-3 py-1.5 text-sm text-neutral-700 transition-colors hover:bg-[var(--surface-secondary)] dark:text-neutral-300"
              >
                AI向导
              </button>
            )}
            {hasDonors && (
              <button
                onClick={() => scrollTo('donors')}
                className="rounded-lg px-3 py-1.5 text-sm text-neutral-700 transition-colors hover:bg-[var(--surface-secondary)] dark:text-neutral-300"
              >
                支持我们
              </button>
            )}
            {headerLinks.map((l, i) => (
              <Link
                key={i}
                href={l.url || '#'}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg px-3 py-1.5 text-sm text-neutral-700 hover:bg-[var(--surface-secondary)] dark:text-neutral-300"
              >
                {l.label}
                <Link.Icon className="ms-1 size-3.5" />
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <a
              href="https://dashboard.clearcraft.cn"
              className="inline-flex items-center justify-center rounded-full border border-[var(--border)] px-4 py-1.5 text-sm font-medium transition hover:bg-[var(--surface-secondary)]"
            >
              控制台
            </a>
            <ThemeSwitcher theme={theme} setTheme={setTheme} />
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="bg-gradient-to-b from-accent/10 to-transparent py-20 text-center">
          <h1 className="text-4xl font-extrabold sm:text-5xl">{config.title}</h1>
          <p className="mt-3 text-lg text-neutral-500 dark:text-neutral-400">{config.subtitle}</p>
          {(config.buttons ?? []).length > 0 && (
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {(config.buttons ?? []).map((b, i) =>
                b.url.startsWith('#') ? (
                  <button
                    key={i}
                    onClick={() => scrollTo(b.url.slice(1))}
                    className={BTN_STYLES[b.style] ?? BTN_STYLES.primary}
                  >
                    {b.text}
                  </button>
                ) : (
                  <a
                    key={i}
                    href={b.url || '#'}
                    target={b.new_tab ? '_blank' : undefined}
                    rel={b.new_tab ? 'noreferrer' : undefined}
                    className={BTN_STYLES[b.style] ?? BTN_STYLES.primary}
                  >
                    {b.text}
                  </a>
                ),
              )}
            </div>
          )}
        </section>

        <section id="intro" className="mx-auto max-w-6xl px-4 py-10">
          <h2 className="mb-6 text-center text-2xl font-bold">简介</h2>
          {config.intro_mode === 'text' ? (
            <div
              className="mx-auto max-w-3xl rounded-xl border border-[var(--border)] p-6 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
              dangerouslySetInnerHTML={{ __html: config.intro_text_html }}
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {(config.intro_cards ?? []).map((f, i) => (
                <Card key={i}>
                  <CardHeader>
                    <span className="text-base font-semibold">{f.title}</span>
                  </CardHeader>
                  <CardContent>
                    <div
                      className="text-sm text-neutral-600 dark:text-neutral-400"
                      dangerouslySetInnerHTML={{ __html: f.content_html }}
                    />
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </section>

        {sections.map((s, i) => (
          <section key={i} id={sectionId(s, i)} className="mx-auto max-w-6xl px-4 py-10">
            {s.title && <h2 className="mb-6 text-center text-2xl font-bold">{s.title}</h2>}
            <div
              className="mx-auto max-w-6xl text-center text-sm leading-relaxed text-neutral-700 dark:text-neutral-300"
              dangerouslySetInnerHTML={{ __html: s.content_html }}
            />
          </section>
        ))}

        {hasChat && (
          <section id="chat" className="mx-auto max-w-3xl px-4 py-10">
            {/* AI 聊天组件由 DeepSeek 插件通过 UiCollector 注入（含标题） */}
            <InjectionList items={chatItems} />
          </section>
        )}

        {hasDonors && (
          <section id="donors" className="mx-auto max-w-6xl px-4 py-10">
            {/* 赞助者列表由 afdian 插件通过 UiCollector 注入（含标题） */}
            <InjectionList items={donorItems} />
          </section>
        )}
      </main>

      <footer className="border-t border-neutral-200 py-6 dark:border-neutral-800">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-4 text-center text-sm text-neutral-500">
          <p>©ClearCraft 2024~2025 保留所有权利</p>
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-1">
            <a href="https://beian.miit.gov.cn/#/Integrated/index" target="_blank" rel="noreferrer">赣ICP备2024033310号-1</a>
            <a href="https://docs.mc.clearcraft.cn" target="_blank" rel="noreferrer"><FontAwesomeIcon icon={faBook} /> 文档站</a>
            <a href="https://skins.clearcraft.cn" target="_blank" rel="noreferrer"><FontAwesomeIcon icon={faPalette} /> 皮肤站</a>
            <a href="https://bbs.clearcraft.cn" target="_blank" rel="noreferrer"><FontAwesomeIcon icon={faComments} /> 论坛</a>
            <span>合作链接 <a href="https://mc.ineko.cc" target="_blank" rel="noreferrer">RainCraft</a> · <a href="https://www.jushaokeji.top" target="_blank" rel="noreferrer">豹豹服务器</a></span>
          </div>
        </div>
      </footer>
    </div>
  )
}
