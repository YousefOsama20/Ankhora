import { setPersonalKey } from './router'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import {
  Compass,
  Footprints,
  Globe2,
  ScanLine,
  Sparkles,
  Star,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react'
import {
  active,
  api,
  Context,
  current,
  mapUrl,
  meta,
  useApp,
  type Modal,
  type Page,
  type Translate,
} from './shared'
import type { State, Topic } from './models'
import { Discover } from './Discover'
import { Auth, Details, Plan, ProfileForm } from './Forms'
import { Quest, Scan } from './Quest'
import { Journey } from './Journey'
import { Guide } from './Guide'
import './style.css'

function Brand() {
  return (
    <span className="brand" dir="ltr">
      <svg viewBox="0 0 62 46" aria-hidden="true">
        <circle cx="40" cy="8" r="4.4" fill="currentColor" />
        <g stroke="currentColor" strokeWidth="2" strokeLinejoin="round" fill="none">
          <path d="M2 39 26 3 49 39H2ZM14 39 29 17 44 39M26 3 29 17M34 16 38 11 60 39H49M7 32H19" />
          <path d="M22 39 32 24 38 39M43 19 55 39" />
        </g>
      </svg>
      <span>
        Ankh<em>ora</em>
      </span>
    </span>
  )
}
function Header() {
  const { s, lang, t, page, go, open, ask, busy, update } = useApp()
  const entries: [Page, string, LucideIcon][] = [
    ['discover', t('Discover', 'استكشف'), Compass],
    ['quest', t('My quests', 'مغامراتي'), Footprints],
    ['scan', t('Scan', 'مسح'), ScanLine],
    ['guide', t('AI guide', 'المرشد الذكي'), Sparkles],
  ]
  const selected = page === 'catalog' ? 'discover' : page === 'journey' ? 'quest' : page
  return (
    <header>
      <div className="shell bar">
        <button aria-label="Ankhora" className="home" onClick={() => go('discover')}>
          <Brand />
        </button>
        <nav>
          {entries.map(([p, label, Icon]) => (
            <button
              key={p}
              className={selected === p ? 'selected' : ''}
              aria-current={selected === p ? 'page' : undefined}
              onClick={() => (p === 'guide' ? ask() : p === 'quest' ? go('journey') : go(p))}
            >
              <Icon />
              {label}
            </button>
          ))}
        </nav>
        <div className="tools">
          <button
            className="language"
            disabled={busy}
            aria-label={t('Switch to Arabic', 'تغيير إلى الإنجليزية')}
            title={t('العربية', 'English')}
            onClick={() => update('profile', { ...s.profile, language: lang === 'ar' ? 'en' : 'ar' })}
          >
            <Globe2 />
            {lang === 'en' ? 'EN' : 'عربي'}
          </button>
          <i />
          <button title={t('My journey', 'رحلتي')} className="points" onClick={() => go('journey')}>
            <Star fill="currentColor" />
            <b dir="ltr">{s.xp} XP</b>
          </button>
          <button
            className="avatar"
            aria-label={t('Profile', 'الملف الشخصي')}
            onClick={() => open('profile')}
          >
            {s.guest ? <UserRound /> : s.profile.name[0].toUpperCase()}
          </button>
        </div>
      </div>
    </header>
  )
}
function readPage(): Page {
  const id = location.hash.slice(1) as Page
  return ['quest', 'catalog', 'guide', 'journey', 'scan'].includes(id) ? id : 'discover'
}
function cached(key: string) {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(data) ? (data.filter((v) => typeof v === 'string' && v in meta) as Topic[]) : []
  } catch {
    return []
  }
}
function Main({ initial }: { initial: State }) {
  const [s, assign] = useState(initial)
  const [page, setPage] = useState<Page>(readPage)
  const [modal, open] = useState<Modal>(null)
  const [notice, write] = useState(''),
    timer = useRef(0)
  const [busy, lock] = useState(false),
    [focus, setFocus] = useState<string | undefined>()
  const key = 'gem.saved.' + (s.email || 'guest')
  const [saved, save] = useState<Topic[]>(() => cached(key))
  const lang = s.profile.language
  const t: Translate = (en, ar) => (lang === 'ar' ? ar : en)
  useEffect(() => {
    save(cached(key))
    setFocus(undefined)
  }, [key])
  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  }, [lang])
  useEffect(() => {
    const changed = () => {
      open(null)
      setPage(readPage())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', changed)
    return () => window.removeEventListener('hashchange', changed)
  }, [])
  function go(p: Page) {
    open(null)
    setPage(p)
    window.scrollTo(0, 0)
    if (location.hash !== '#' + p) location.hash = p
  }
  function toast(msg: string) {
    clearTimeout(timer.current)
    write(msg)
    timer.current = window.setTimeout(() => write(''), 4300)
  }
  async function update(path: string, body: unknown = {}) {
    if (busy) return
    lock(true)
    try {
      const state = await api<State>(path, body)
      if (path === 'register') {
        try {
          localStorage.setItem('gem.saved.' + state.email, JSON.stringify(saved))
        } catch {}
      }
      if (['login', 'logout', 'register'].includes(path)) {
        try {
          setPersonalKey('')
          localStorage.removeItem('gem.saved.guest')
        } catch {}
      }
      if (state.profile.age === "child") setPersonalKey("")
      assign(state)
      return state
    } catch (error) {
      toast((error as Error).message)
    } finally {
      lock(false)
    }
  }
  function bookmark(topic: Topic) {
    const found = saved.includes(topic),
      list = found ? saved.filter((v) => v !== topic) : [...saved, topic]
    save(list)
    try {
      localStorage.setItem(key, JSON.stringify(list))
    } catch {}
    toast(
      found
        ? t('Removed from saved quests', 'تمت الإزالة من المحفوظات')
        : t('Quest saved on this device', 'تم الحفظ على هذا الجهاز'),
    )
  }
  const ask = (id?: string) => {
    setFocus(id)
    go('guide')
  }
  const ex = (id: string) => s.exhibits.find((e) => e.id === id)!
  const ctx = { s, t, lang, go, page, open, ask, update, busy, assign, toast, bookmark, saved, ex }
  const target = focus || current(active(s))?.exhibitId
  return (
    <Context.Provider value={ctx}>
      <Header />
      <main className="shell">
        {(page === 'discover' || page === 'catalog') && <Discover key={page} />}
        {page === 'journey' && <Journey />}
        {page === 'scan' && <Scan />}
        {page === 'quest' && (s.quest ? <Quest /> : <Journey />)}
        <div hidden={page !== 'guide'}>
          <Guide key={key + '-' + lang + '-' + target} focus={focus} />
        </div>
      </main>
      <footer className="shell">
        <span>
          {t(
            'Grand Egyptian Museum · Independent visitor demo',
            'المتحف المصري الكبير · تجربة مستقلة للزوار',
          )}
        </span>
        <div className="line">
          <a href={mapUrl} target="_blank" rel="noreferrer">
            {t('Museum map', 'خريطة المتحف')}
          </a>
          <i />
          <a href={'./markers.html?lang=' + lang} target="_blank" rel="noreferrer">
            {t('Demo markers', 'رموز التجربة')}
          </a>
          <i />
          <a href="./markers.pdf" target="_blank" rel="noreferrer">
            {t('Print PDF', 'طباعة PDF')}
          </a>
        </div>
      </footer>
      {modal === 'profile' ? (
        <ProfileForm />
      ) : modal === 'login' || modal === 'register' ? (
        <Auth register={modal === 'register'} />
      ) : modal && 'plan' in modal ? (
        <Plan {...modal} />
      ) : modal && 'item' in modal ? (
        <Details item={modal.item} />
      ) : null}
      {notice &&
        createPortal(
          <button role="alert" onClick={() => write('')} className="toast">
            {notice}
            <X />
          </button>,
          (modal && document.querySelector('dialog')) || document.body,
        )}
    </Context.Provider>
  )
}

function App() {
  const [s, set] = useState<State | null>(null),
    [error, fail] = useState(false)
  useEffect(() => {
    api<State>('session')
      .then(set)
      .catch(() => fail(true))
  }, [])
  if (!s)
    return (
      <div className="boot">
        <Brand />
        {error ? (
          <>
            <p>Couldn’t reach the museum server.</p>
            <button className="btn primary" onClick={() => location.reload()}>
              Retry
            </button>
          </>
        ) : (
          <span className="loading" />
        )}
      </div>
    )
  return <Main initial={s} />
}
createRoot(document.getElementById('root')!).render(<App />)
