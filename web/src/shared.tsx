import { personalKey } from './router'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  ArrowLeft,
  Clock3,
  Route,
  Star,
  X,
  Volume2,
  Square,
  ExternalLink,
  TriangleAlert,
} from 'lucide-react'
import type { Exhibit, L, Lang, Level, Quest, Source, State, Topic } from './models'

export const topics: Topic[] = ['pharaohs', 'mythology', 'symbols', 'archaeology', 'life']
export const levels: Level[] = ['easy', 'medium', 'hard']
export const ages = ['child', 'teen', 'adult'] as const
export const meta: Record<
  Topic,
  { image: string; title: L; tag: L; blurb: L; time: number; level: Level }
> = {
  pharaohs: {
    image: 'mask',
    title: { en: 'Treasures of Tutankhamun', ar: 'كنوز توت عنخ آمون' },
    tag: { en: 'Pharaohs', ar: 'الفراعنة' },
    blurb: {
      en: 'Follow the boy king’s treasures from the royal court to the afterlife.',
      ar: 'تتبّع كنوز الملك الصغير من البلاط الملكي إلى العالم الآخر.',
    },
    time: 45,
    level: 'medium',
  },
  mythology: {
    image: 'anubis',
    title: { en: 'Gods of the Afterlife', ar: 'آلهة العالم الآخر' },
    tag: { en: 'Mythology', ar: 'الأساطير' },
    blurb: {
      en: 'Meet the guardians who watched over the dead and follow the signs of rebirth.',
      ar: 'تعرّف على حراس الموتى وتتبّع رموز البعث.',
    },
    time: 30,
    level: 'medium',
  },
  symbols: {
    image: 'scarab',
    title: { en: 'Sacred Symbols', ar: 'الرموز المقدسة' },
    tag: { en: 'Hieroglyphs', ar: 'الهيروغليفية' },
    blurb: {
      en: 'Read the shapes of ancient signs and discover what they meant to the people who wore them.',
      ar: 'اقرأ أشكال الرموز القديمة واكتشف معانيها لمن ارتدوها.',
    },
    time: 30,
    level: 'easy',
  },
  archaeology: {
    image: 'boat',
    title: { en: 'Voyage of Khufu', ar: 'رحلة خوفو' },
    tag: { en: 'Archaeology', ar: 'الآثار' },
    blurb: {
      en: 'Trace the work of ancient builders, from towering stone monuments to a king’s wooden boat.',
      ar: 'تتبّع أعمال البنّائين القدماء من الصروح الحجرية إلى مركب الملك الخشبي.',
    },
    time: 45,
    level: 'hard',
  },
  life: {
    image: 'life',
    title: { en: 'Life Along the Nile', ar: 'الحياة على ضفاف النيل' },
    tag: { en: 'Daily life', ar: 'الحياة اليومية' },
    blurb: {
      en: 'Look for signs of daily life in the craft, transport and furniture of ancient Egypt.',
      ar: 'اكتشف تفاصيل الحياة اليومية في الحرف ووسائل النقل والأثاث في مصر القديمة.',
    },
    time: 15,
    level: 'easy',
  },
}
export const photos = (id: string) => './images/' + id + '.webp'
export const cardNumber = (number: number) => String(number).padStart(2, '0')
export const viewer = (lang: Lang, key?: string) => './markers.html?lang=' + lang + (key ? '#' + key : '')
export const mapUrl = 'https://www.gem-pulse.com/gemdc/GEM_Visitor_Guide_English.pdf#page=10'
export const missionCount = (minutes: number) => Math.min(8, 1 + minutes / 15)
export const active = (s: State) => (s.quest?.completedAt ? null : s.quest)
export const current = (q: Quest | null) =>
  q?.missions.find((m) => ['ready', 'opened'].includes(m.status))
export type Page = 'discover' | 'journey' | 'catalog' | 'guide' | 'scan' | 'quest'
export type Modal =
  'profile' | 'register' | 'login' | { plan: Topic; personal?: boolean } | { item: Exhibit } | null
export type Translate = (en: string, ar: string) => string
export type Controls = {
  s: State
  lang: Lang
  t: Translate
  page: Page
  go: (page: Page) => void
  open: (m: Modal) => void
  ask: (exhibitId?: string) => void
  ex: (id: string) => Exhibit
  busy: boolean
  update: (path: string, data?: unknown) => Promise<State | undefined>
  assign: (s: State) => void
  toast: (text: string) => void
  saved: Topic[]
  bookmark: (key: Topic) => void
}
export const Context = createContext<Controls>(null!)
export const useApp = () => useContext(Context)
export async function api<T>(path: string, data: unknown = {}): Promise<T> {
  if (import.meta.env.MODE === 'pages') {
    const { visitorRequest } = await import('./visitor')
    return visitorRequest(path, data) as T
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ['guide', 'ai-plan'].includes(path) ? 45000 : 15000)
  try {
    const res = await fetch('/api/' + path, {
      method: 'POST',
      headers: {
        ...(window.isSecureContext && personalKey() && ['guide', 'ai-plan'].includes(path)
          ? { 'X-OpenRouter-Key': personalKey() } : {}),
        'Content-Type': 'application/json',
        'Accept-Language': document.documentElement.lang || 'en',
      },
      body: JSON.stringify(data),
      signal: controller.signal,
    })
    const value = await res.json().catch(() => null)
    if (!res.ok || !value)
      throw new Error(
        typeof value?.detail === 'string'
          ? value.detail
          : 'The server did not respond. Please try again.',
      )
    return value
  } finally {
    clearTimeout(timer)
  }
}
export function levelLabel(level: Level, t: Translate) {
  return { easy: t('Easy', 'سهل'), medium: t('Medium', 'متوسط'), hard: t('Hard', 'صعب') }[level]
}
export function MissionMeta({
  minutes,
  count = missionCount(minutes),
  xp = count * 30 + 20,
}: {
  minutes: number
  count?: number
  xp?: number
}) {
  const { t } = useApp()
  return (
    <div className="meta">
      <span>
        <Clock3 />
        {minutes} {t('min', 'د')}
      </span>
      <i />
      <span>
        <Route />
        {count} {t(count === 1 ? 'mission' : 'missions', count === 1 ? 'مهمة' : 'مهام')}
      </span>
      <i />
      <span>
        <Star />
        {xp} XP
      </span>
    </div>
  )
}
export function Back({ to = 'discover', children }: { to?: Page; children?: ReactNode }) {
  const { go, t } = useApp()
  return (
    <button className="back" onClick={() => go(to)}>
      <ArrowLeft />
      {children || t('Discover', 'استكشف')}
    </button>
  )
}
export function Dialog({
  children,
  title,
  close,
}: {
  children: ReactNode
  title: string
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const { t } = useApp()
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    document.body.classList.add('frozen')
    return () => {
      document.body.classList.remove('frozen')
      d.close()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-in">
        <button aria-label={t('Close', 'إغلاق')} className="round close" onClick={close}>
          <X />
        </button>
        {children}
      </div>
    </dialog>
  )
}
export function Listen({ text }: { text: string }) {
  const { lang, t } = useApp(),
    [speaking, set] = useState(false)
  useEffect(
    () => () => {
      window.speechSynthesis?.cancel()
    },
    [text],
  )
  if (!window.speechSynthesis) return null
  function speak() {
    window.speechSynthesis.cancel()
    if (speaking) {
      set(false)
      return
    }
    const u = new SpeechSynthesisUtterance(text)
    u.lang = lang === 'ar' ? 'ar-EG' : 'en-US'
    u.onend = u.onerror = () => set(false)
    set(true)
    window.speechSynthesis.speak(u)
  }
  return (
    <button className="link" onClick={speak}>
      {speaking ? <Square /> : <Volume2 />}
      {speaking ? t('Stop', 'إيقاف') : t('Listen', 'استمع')}
    </button>
  )
}
export function Sources({ items }: { items: Source[] }) {
  const { t } = useApp()
  return items.length ? (
    <details className="sources">
      <summary>
        {t('Sources', 'المصادر')} ({items.length})
      </summary>
      {items.map((item) => (
        <a key={item.url} dir="auto" target="_blank" rel="noopener noreferrer" href={item.url}>
          {item.title} <ExternalLink size={13} />
        </a>
      ))}
    </details>
  ) : null
}
export function Warning({ text }: { text: string }) {
  return (
    <div role="alert" className="warning">
      <TriangleAlert />
      {text}
    </div>
  )
}
export function Resume() {
  const { s, go, update, t, lang, busy } = useApp()
  return s.suspended ? (
    <button
      disabled={busy}
      className="btn subtle"
      onClick={async () => {
        if (await update('resume')) go('quest')
      }}
    >
      {t('Resume', 'استكمل')} · {s.suspended.title[lang]} <ArrowRight />
    </button>
  ) : null
}
