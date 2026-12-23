import { useState } from 'react'
import {
  ArrowRight,
  Check,
  CircleUserRound,
  LogOut,
  MapPin,
  Sparkles,
  SlidersHorizontal,
} from 'lucide-react'
import {
  active,
  ages,
  api,
  cardNumber,
  Dialog,
  levels,
  levelLabel,
  Listen,
  meta,
  MissionMeta,
  photos,
  Sources,
  topics,
  viewer,
  useApp,
  Warning,
} from './shared'
import type { Exhibit, PlanPreview, Level, Profile, Topic } from './models'

function Choices({
  title,
  items,
  selected,
  onChoose,
  multi = false,
}: {
  title: string
  items: string[][]
  selected: string[]
  onChoose: (id: string) => void
  multi?: boolean
}) {
  return (
    <fieldset>
      <legend>{title}</legend>
      <div className={'options ' + (multi ? 'multi' : '')}>
        {items.map(([id, label]) => (
          <button
            type="button"
            className="chip"
            aria-pressed={selected.includes(id)}
            key={id}
            onClick={() => onChoose(id)}
          >
            {multi && selected.includes(id) && <Check />}
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
function Preferences({
  p,
  set,
  profile = false,
}: {
  p: Profile
  set: (p: Profile) => void
  profile?: boolean
}) {
  const { t, lang } = useApp()
  return (
    <>
      {profile && (
        <>
          <Choices
            title={t('Age group', 'الفئة العمرية')}
            items={ages.map((key, i) => [
              key,
              [t('Child', 'طفل'), t('Teen', 'يافع'), t('Adult', 'بالغ')][i],
            ])}
            selected={[p.age]}
            onChoose={(age) => set({ ...p, age: age as Profile['age'] })}
          />
          <Choices
            title={t('Interests', 'الاهتمامات')}
            multi
            items={topics.map((k) => [k, meta[k].tag[lang]])}
            selected={p.interests}
            onChoose={(id) => {
              const key = id as Topic
              set({
                ...p,
                interests: p.interests.includes(key)
                  ? p.interests.filter((k) => k !== key)
                  : [...p.interests, key],
              })
            }}
          />
        </>
      )}
      <Choices
        title={t('Starting difficulty', 'الصعوبة الأولية')}
        items={levels.map((k) => [k, levelLabel(k, t)])}
        selected={[p.difficulty]}
        onChoose={(v) => set({ ...p, difficulty: v as Level })}
      />
      <fieldset>
        <legend>{t('Visit duration', 'مدة الزيارة')}</legend>
        <div className="duration">
          {[15, 30, 45, 60, 75, 90, 105, 120].map((n) => (
            <button
              type="button"
              className="chip"
              key={n}
              aria-pressed={p.minutes === n}
              onClick={() => set({ ...p, minutes: n })}
            >
              {n} {t('min', 'د')}
            </button>
          ))}
        </div>
      </fieldset>
    </>
  )
}

export function Plan({ plan, personal }: { plan: Topic; personal?: boolean }) {
  const { s, lang, t, busy, update, go, open, ex, toast } = useApp()
  const [topic, choose] = useState(plan)
  const [p, set] = useState<Profile>(
    personal ? s.profile : { ...s.profile, minutes: meta[plan].time, difficulty: meta[plan].level },
  )
  const [planning, wait] = useState(false)
  const [preview, result] = useState<PlanPreview & { key: string }>()
  const request = { topic, minutes: p.minutes, difficulty: p.difficulty }
  const key = JSON.stringify(request)
  const ready = preview?.key === key ? preview : null
  const data = meta[topic]
  const previous = active(s) || s.suspended
  async function generate() {
    wait(true)
    try {
      const reply = await api<PlanPreview>('ai-plan', request)
      result({ ...reply, key })
    } catch (error) {
      toast((error as Error).message)
    } finally {
      wait(false)
    }
  }
  async function create() {
    if (await update('quests', { ...request, daily: false, route: ready?.route })) {
      open(null)
      go('quest')
    }
  }
  return (
    <Dialog title={data.title[lang]} close={() => open(null)}>
      <div className="dialog-art">
        <img src={photos(data.image)} className={data.image} alt="" />
      </div>
      <div className="dialog-body">
        <div className="eyebrow">
          <SlidersHorizontal />
          {t('Quest planner', 'تخطيط المغامرة')}
        </div>
        <h2>{data.title[lang]}</h2>
        <p>{data.blurb[lang]}</p>
        {!ready && (
          <fieldset disabled={planning}>
            <Choices
              title={t('Theme', 'الموضوع')}
              multi
              selected={[topic]}
              items={topics.map((k) => [k, meta[k].tag[lang]])}
              onChoose={(id) => choose(id as Topic)}
            />
            <Preferences p={p} set={set} />
          </fieldset>
        )}
        <div className="summary">
          <MissionMeta minutes={p.minutes} />
        </div>
        {ready ? (
          <section className="preview" aria-live="polite">
            <div className="eyebrow">
              <Sparkles />
              {ready.mode === 'llm' ? t('AI route', 'مسار ذكي') : t('Local route', 'مسار محلي')}
            </div>
            <p>{ready.reason[lang]}</p>
            <ol>
              {ready.route.map((id) => (
                <li key={id}>{ex(id).name[lang]}</li>
              ))}
            </ol>
          </section>
        ) : null}
        {previous && (
          <Warning
            text={t(
              'Starting a new quest replaces your unfinished route. You keep all earned XP and badges.',
              'ستحل المغامرة الجديدة محل المسار غير المكتمل. ستظل النقاط والشارات محفوظة.',
            )}
          />
        )}
        <div className="plan-actions">
          {ready && (
            <button className="btn ghost wide" onClick={() => result(undefined)} disabled={busy}>
              <SlidersHorizontal />
              {t('Edit plan', 'عدّل المسار')}
            </button>
          )}
          {!ready && (
            <button className="btn ghost wide" onClick={generate} disabled={planning || busy}>
              <Sparkles />
              {planning
                ? t('Planning…', 'جارٍ التخطيط…')
                : !personalKey() || s.profile.age === 'child'
                  ? t('Preview route', 'عرض المسار')
                  : t('Plan with AI', 'تخطيط ذكي')}
            </button>
          )}
          <button disabled={busy || planning} className="btn primary wide" onClick={create}>
            {previous ? t('Replace and start', 'استبدل وابدأ') : t('Start quest', 'ابدأ المغامرة')}{' '}
            <ArrowRight />
          </button>
        </div>
      </div>
    </Dialog>
  )
}

import { personalKey } from './router'
import { KeySetup } from './KeySetup'

export function ProfileForm() {
  const { s, lang, t, busy, update, open, toast, go } = useApp()
  const [p, set] = useState<Profile>(s.profile)
  return (
    <Dialog title={t('Profile', 'الملف الشخصي')} close={() => open(null)}>
      <form
        className="dialog-body"
        onSubmit={async (e) => {
          e.preventDefault()
          if (await update('profile', p)) {
            open(null)
            toast(t('Preferences saved', 'تم حفظ التفضيلات'))
          }
        }}
      >
        <div className="eyebrow">
          <CircleUserRound />
          {s.guest ? t('Guest explorer', 'زائر') : s.email}
        </div>
        <h2>{t('Your profile', 'ملفك الشخصي')}</h2>
        <KeySetup />
        {import.meta.env.MODE === 'pages' && <p>{t('Progress is saved in this browser on this device.', 'تقدمك محفوظ في المتصفح على هذا الجهاز.')}</p>}
        {import.meta.env.MODE !== 'pages' && s.guest && (
          <div className="account-callout">
            <p>
              {t(
                'Create an account to keep your guest progress and sign in on another device.',
                'أنشئ حسابًا للاحتفاظ بتقدمك وتسجيل الدخول من جهاز آخر.',
              )}
            </p>
            <div className="line">
              <button type="button" className="link" onClick={() => open('register')}>
                {t('Create account', 'إنشاء حساب')}
              </button>
              <i />
              <button type="button" className="link" onClick={() => open('login')}>
                {t('Sign in', 'تسجيل الدخول')}
              </button>
            </div>
          </div>
        )}
        <label>
          {t('Display name', 'الاسم الظاهر')}
          <input
            dir="auto"
            value={p.name}
            required
            maxLength={40}
            onChange={(e) => set({ ...p, name: e.target.value })}
          />
        </label>
        <Choices
          title={t('Language', 'اللغة')}
          items={[
            ['en', 'English'],
            ['ar', 'العربية'],
          ]}
          selected={[p.language]}
          onChoose={(v) => set({ ...p, language: v === 'ar' ? 'ar' : 'en' })}
        />
        <Preferences profile p={p} set={set} />
        <p>
          {t(
            'Your interests and past answers help shape new routes. Difficulty adapts as you play.',
            'تحدد اهتماماتك وإجاباتك السابقة مساراتك الجديدة. تتغيّر الصعوبة بناءً على أدائك.',
          )}
        </p>
        <button className="btn primary wide" disabled={busy || !p.name.trim()}>
          {t('Save preferences', 'حفظ التفضيلات')}
        </button>
        {!s.guest && (
          <button
            type="button"
            className="btn subtle wide"
            disabled={busy}
            onClick={async () => {
              if (await update('logout')) {
                open(null)
                go('discover')
              }
            }}
          >
            <LogOut />
            {lang === 'ar' ? 'تسجيل الخروج' : 'Sign out'}
          </button>
        )}
      </form>
    </Dialog>
  )
}
export function Auth({ register }: { register: boolean }) {
  const { s, t, open, update, busy, go } = useApp()
  const title = register ? t('Create account', 'إنشاء حساب') : t('Sign in', 'تسجيل الدخول')
  return (
    <Dialog title={title} close={() => open(null)}>
      <form
        className="dialog-body"
        onSubmit={async (e) => {
          e.preventDefault()
          const data = Object.fromEntries(new FormData(e.currentTarget))
          if (await update(register ? 'register' : 'login', data)) {
            open(null)
            go('journey')
          }
        }}
      >
        <div className="eyebrow">Ankhora</div>
        <h2>{title}</h2>
        <p>
          {register
            ? t(
                'Your guest achievements will move to this account.',
                'ستنتقل إنجازاتك إلى حسابك الجديد.',
              )
            : t(
                'Signing in replaces this guest session with your saved journey. Create an account instead to keep guest progress.',
                'سيحل حسابك محل جلسة الضيف. للاحتفاظ بتقدمك الحالي، أنشئ حسابًا جديدًا.',
              )}
        </p>
        {register && (
          <label>
            {t('Display name', 'الاسم الظاهر')}
            <input
              name="name"
              dir="auto"
              required
              maxLength={40}
              autoComplete="nickname"
              defaultValue={s.profile.name === 'Explorer' ? '' : s.profile.name}
            />
          </label>
        )}
        <label>
          {t('Email', 'البريد الإلكتروني')}
          <input type="email" name="email" dir="ltr" maxLength={254} required autoComplete="username" />
        </label>
        <label>
          {t('Password', 'كلمة المرور')}
          <input
            type="password"
            name="password"
            minLength={8}
            maxLength={128}
            required
            placeholder={t('At least 8 characters', '٨ أحرف على الأقل')}
            autoComplete={register ? 'new-password' : 'current-password'}
          />
        </label>
        <button className="btn primary wide" disabled={busy}>
          {title} <ArrowRight />
        </button>
        <button
          type="button"
          className="btn subtle wide"
          onClick={() => open(register ? 'login' : 'register')}
        >
          {register ? t('I already have an account', 'لديّ حساب') : t('Create account', 'إنشاء حساب')}
        </button>
      </form>
    </Dialog>
  )
}

export function Details({ item }: { item: Exhibit }) {
  const { s, t, lang, open, ask } = useApp()
  const story = (s.profile.age === 'child' ? item.kids : item.story)[lang]
  return (
    <Dialog title={item.name[lang]} close={() => open(null)}>
      <div className={item.marker > 8 ? 'dialog-art large object-art' : 'dialog-art large'}>
        <img src={photos(item.id)} className={item.id} alt="" />
        <small>{t('Illustration', 'رسم توضيحي')}</small>
      </div>
      <div className="dialog-body">
        <div className="eyebrow">{item.period[lang]}</div>
        <a className="link" href={viewer(lang, item.id)} target="_blank" rel="noreferrer">
          {t('Show QR card', 'عرض بطاقة المسح')} {cardNumber(item.marker)} ↗
        </a>
        <h2>
          {item.symbol && <span className="glyph">{item.symbol} </span>}
          {item.name[lang]}
        </h2>
        <p>{story}</p>
        <p>{item.detail[lang]}</p>
        <Listen text={story + ' ' + item.detail[lang]} />
        <div className="account-callout">
          <div className="line gold">
            <MapPin />
            {item.location[lang]}
          </div>
          <p>{item.directions[lang]}</p>
        </div>
        <Sources items={item.sources} />
        <button className="btn primary wide" onClick={() => ask(item.id)}>
          <Sparkles />
          {t('Ask the guide', 'اسأل المرشد')}
        </button>
      </div>
    </Dialog>
  )
}
