import {
  ArrowRight,
  Crown,
  Footprints,
  Gem,
  Medal,
  ScanEye,
  Settings2,
  Sparkles,
  Star,
  Sun,
  Trophy,
  type LucideIcon,
} from 'lucide-react'
import { Collection } from './Discover'
import { active, meta, photos, Resume, useApp } from './shared'
import type { Quest } from './models'

const icons: Record<string, LucideIcon> = {
  explorer: Footprints,
  pharaoh: Crown,
  glyph: Gem,
  scholar: ScanEye,
  archaeologist: Trophy,
  daily: Sun,
}
function History({ q }: { q: Quest }) {
  const { lang, ex, t } = useApp()
  return (
    <details className="history">
      <summary>
        <span>
          {q.title[lang]}{' '}
          <small>{new Date(q.completedAt!).toLocaleDateString(lang, { dateStyle: 'medium' })}</small>
        </span>
        <b>{q.xp} XP</b>
      </summary>
      {q.missions.map((m) => (
        <div key={m.id} className="line spread">
          <span>
            {ex(m.exhibitId).name[lang]} ·{' '}
            {m.checkIn === 'scan' ? t('Scanned', 'ممسوح') : t('Manual', 'يدوي')}
          </span>
          <span>{m.xp} XP</span>
        </div>
      ))}
    </details>
  )
}

export function Journey() {
  const { s, lang, t, open, go } = useApp()
  const q = active(s),
    wins = s.stats.correct,
    tries = wins + s.stats.incorrect
  const topic = s.recommended,
    data = meta[topic],
    art = q?.daily || q?.sheet ? q.missions[0].exhibitId : meta[q?.topic || topic].image
  return (
    <>
      <div className="line spread">
        <h1 className="page-name">{t('My journey', 'رحلتي')}</h1>
        <button className="link" onClick={() => open('profile')}>
          <Settings2 />
          {t('Profile', 'الملف الشخصي')}
        </button>
      </div>
      <section className="dashboard">
        <div className="panel performance">
          <div className="line">
            <div className="medal">
              <Medal />
            </div>
            <div className="grow">
              <div className="eyebrow">
                {t('Level', 'المستوى')} {s.level}
              </div>
              <h2 dir="auto">
                {s.guest && s.profile.name === 'Explorer' ? t('Explorer', 'مستكشف') : s.profile.name}
              </h2>
            </div>
            <span className="line gold">
              <Star />
              {s.xp} XP
            </span>
          </div>
          <progress
            value={s.xp - s.levelStart}
            max={s.nextLevel - s.levelStart}
            aria-label={t('Level progress', 'تقدم المستوى')}
          />
          <small>
            {s.nextLevel - s.xp} XP {t('until the next level', 'للمستوى التالي')}
          </small>
          <div className="numbers">
            <div>
              <b>{s.history.length}</b>
              {t('Quests', 'مغامرات')}
            </div>
            <div>
              <b>{s.visited.length}</b>
              {t('Exhibits', 'معروضات')}
            </div>
            <div>
              <b>
                {wins}/{tries}
              </b>
              {t('Correct', 'صحيحة')}
            </div>
          </div>
          {import.meta.env.MODE !== 'pages' && s.guest && (
            <button className="link" onClick={() => open('register')}>
              {t('Save progress to an account', 'احفظ تقدّمك في حساب')} <ArrowRight />
            </button>
          )}
        </div>
        <div className="panel next">
          <img src={photos(art)} className={art} alt="" />
          <div>
            <div className="eyebrow">
              <Sparkles />
              {q ? t('In progress', 'قيد التقدم') : t('Recommended for you', 'مقترحة لك')}
            </div>
            <h2>{q ? q.title[lang] : data.title[lang]}</h2>
            <button
              className="btn primary"
              onClick={() => (q ? go('quest') : open({ plan: topic, personal: true }))}
            >
              {q ? t('Continue quest', 'تابع المغامرة') : t('Plan quest', 'خطّط للمغامرة')} <ArrowRight />
            </button>
          </div>
        </div>
      </section>
      {s.suspended && (
        <div className="space">
          <Resume />
        </div>
      )}
      <div className="section-head">
        <h2>{t('Achievements', 'الإنجازات')}</h2>
        <span className="muted">
          {s.badges.filter((b) => b.earnedAt).length} / {s.badges.length}
        </span>
      </div>
      <section className="badges">
        {s.badges.map((b) => {
          const Icon = icons[b.id] || Trophy
          return (
            <div key={b.id} className={'panel badge ' + (b.earnedAt ? 'unlocked' : '')}>
              <div className="medal">
                <Icon />
              </div>
              <div>
                <b>{b.name[lang]}</b>
                <small>
                  {b.earnedAt
                    ? new Date(b.earnedAt).toLocaleDateString(lang, { dateStyle: 'long' })
                    : b.description[lang]}
                </small>
              </div>
            </div>
          )
        })}
      </section>
      {!!s.visited.length && <Collection visitedOnly />}
      <div className="section-head">
        <h2>{t('Quest history', 'سجل المغامرات')}</h2>
      </div>
      {!s.history.length ? (
        <p>{t('Completed quests will appear here.', 'ستظهر هنا المغامرات المكتملة.')}</p>
      ) : (
        s.history.map((q) => <History q={q} key={q.id} />)
      )}
    </>
  )
}
