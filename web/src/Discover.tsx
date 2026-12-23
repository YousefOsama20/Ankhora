import { useState } from 'react'
import {
  ArrowRight,
  Bookmark,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  MapPin,
  QrCode,
  Printer,
  Route,
  SlidersHorizontal,
  Star,
  Sun,
  Trophy,
} from 'lucide-react'
import {
  active,
  Back,
  cardNumber,
  current,
  Dialog,
  levelLabel,
  meta,
  missionCount,
  MissionMeta,
  photos,
  Resume,
  topics,
  useApp,
  viewer,
  Warning,
} from './shared'
import type { Topic } from './models'

function Wing() {
  return (
    <svg width="52" height="24" viewBox="0 0 62 24" fill="none" aria-hidden="true">
      <circle cx="31" cy="10.5" r="5" fill="currentColor" />
      <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <path d="M24 8Q10 7 2 2q4 8 21 9M10 10q3 3 13 4m-6 1 7 2m3-1-1 4m5-2v4m4-6 1 4M38 8q14-1 22-6-4 8-21 9m13-1q-3 3-13 4m6 1-7 2" />
      </g>
    </svg>
  )
}

function Hero() {
  const { s, t, lang, go, open, update, busy, ex } = useApp()
  const quest = active(s)
  const [pos, slide] = useState(0)
  const options = Array.from(
    new Set<Topic>([s.recommended, 'pharaohs', 'mythology', 'symbols', 'archaeology', 'life']),
  ).slice(0, 3)
  const topic = quest?.topic || options[pos],
    data = meta[topic]
  const img = quest?.daily || quest?.sheet ? quest.missions[0].exhibitId : data.image
  const title = quest?.title[lang] || data.title[lang]
  const minutes = s.profile.minutes
  const n = quest?.missions.filter((m) => m.status === 'done').length || 0
  async function begin() {
    if (quest) {
      go('quest')
      return
    }
    if (s.suspended) {
      open({ plan: topic, personal: true })
      return
    }
    if (await update('quests', { topic, minutes, difficulty: s.profile.difficulty, daily: false }))
      go('quest')
  }
  return (
    <section className={'hero ' + (img === 'mask' ? 'king' : 'scene')} aria-label={title}>
      <img className="hero-art" key={img} src={photos(img)} alt="" fetchPriority="high" />
      <div className="hero-copy" aria-live="polite">
        <div className="eyebrow">
          <Wing />
          {quest
            ? t('In progress', 'قيد التقدم')
            : s.history.length
              ? t('Recommended quest', 'مغامرة مقترحة')
              : t('Featured quest', 'مغامرة مختارة')}
          <b />
        </div>
        <h1>{title}</h1>
        {quest ? (
          <div className="hero-stat">
            <span>
              {n} / {quest.missions.length} {t('missions', 'مهام')}
            </span>
            <i /> <MapPin />
            {ex(current(quest)!.exhibitId).name[lang]}
          </div>
        ) : (
          <MissionMeta minutes={minutes} />
        )}
        <div className="actions">
          <button className="btn primary" onClick={begin} disabled={busy}>
            {quest ? t('Continue quest', 'تابع المغامرة') : t('Start quest', 'ابدأ المغامرة')}{' '}
            <ArrowRight />
          </button>
          {quest ? (
            <button className="btn ghost" onClick={() => go('journey')}>
              <Trophy />
              {t('My journey', 'رحلتي')}
            </button>
          ) : (
            <button className="btn ghost" onClick={() => open({ plan: topic, personal: true })}>
              <SlidersHorizontal />
              {t('Customize', 'تخصيص')}
            </button>
          )}
        </div>
      </div>
      {!quest && (
        <div className="pagination">
          <div className="dots">
            {options.map((o, i) => (
              <button
                key={o}
                onClick={() => slide(i)}
                aria-label={meta[o].title[lang]}
                aria-pressed={i === pos}
              />
            ))}
          </div>
          <button
            className="round"
            aria-label={t('Previous quest', 'المغامرة السابقة')}
            onClick={() => slide((pos + 2) % 3)}
          >
            <ChevronLeft />
          </button>
          <button
            className="round"
            aria-label={t('Next quest', 'المغامرة التالية')}
            onClick={() => slide((pos + 1) % 3)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </section>
  )
}

export function QuestCard({ topic }: { topic: Topic }) {
  const { s, t, lang, open, saved, bookmark, go } = useApp()
  const data = meta[topic],
    isSaved = saved.includes(topic),
    q = active(s)
  const inProgress = q && !q.daily && !q.sheet && q.topic === topic
  return (
    <article className="quest-card">
      <button className="card-front" onClick={() => (inProgress ? go('quest') : open({ plan: topic }))}>
        <img className={'card-art ' + data.image} src={photos(data.image)} alt="" />
        <span className={'pill ' + data.level}>
          <i />
          {inProgress ? t('Active', 'نشطة') : levelLabel(data.level, t)}
        </span>
        <span className="card-copy">
          <strong>{data.title[lang]}</strong>
          <span className="meta">
            <span>
              <Clock3 />
              {inProgress ? q.minutes : data.time} {t('min', 'د')}
            </span>
            <i />
            <span>
              <Route />
              {inProgress ? q.missions.length : missionCount(data.time)} {t('missions', 'مهام')}
            </span>
          </span>
        </span>
      </button>
      <button
        className="mark round"
        onClick={() => bookmark(topic)}
        aria-label={(isSaved ? t('Unsave', 'إزالة') : t('Save', 'حفظ')) + ' ' + data.title[lang]}
        aria-pressed={isSaved}
      >
        <Bookmark fill={isSaved ? 'currentColor' : 'none'} />
      </button>
    </article>
  )
}

function Daily() {
  const { s, lang, t, go, ex, busy, update } = useApp()
  const item = ex(s.dailyId)
  const started = active(s)?.daily
  async function begin() {
    if (
      started ||
      (await update('quests', {
        topic: item.topics[0],
        minutes: 15,
        difficulty: s.profile.difficulty,
        daily: true,
      }))
    )
      go('quest')
  }
  return (
    <section className="daily panel">
      <img src={photos(item.id)} alt="" className={item.id} />
      <div className="grow">
        <div className="eyebrow">
          <Sun />
          {t('Daily discovery', 'اكتشاف اليوم')}
        </div>
        <h3>{item.name[lang]}</h3>
        <div className="line muted">
          <CalendarDays />
          {t('One mission today', 'مهمة واحدة اليوم')}
          <i />
          <Star />
          55 XP
        </div>
      </div>
      <button className="btn ghost" onClick={begin} disabled={busy || s.dailyDone}>
        {s.dailyDone ? (
          <>
            <Check />
            {t('Completed', 'اكتملت')}
          </>
        ) : (
          <>
            {started ? t('Continue', 'تابع') : t('Play daily', 'ابدأ تحدّي اليوم')} <ArrowRight />
          </>
        )}
      </button>
    </section>
  )
}

export function Collection({ visitedOnly = false }: { visitedOnly?: boolean }) {
  const { s, lang, t, open, ex, go, update, busy } = useApp()
  const q = active(s)
  const [page, choose] = useState(q?.sheet || 1)
  const [confirm, show] = useState(false)
  const sheet = s.markerSheets[page - 1]
  const list = visitedOnly ? s.exhibits.filter((e) => s.visited.includes(e.id)) : sheet.ids.map(ex)
  async function startSheet() {
    if (
      await update('quests', {
        topic: sheet.topic,
        minutes: 105,
        difficulty: s.profile.difficulty,
        sheet: page,
      })
    ) {
      show(false)
      go('quest')
    }
  }
  return (
    <section>
      <div className="section-head">
        <h2>
          {visitedOnly
            ? t('Visited exhibits', 'المعروضات التي زرتها')
            : t('Demo markers', 'رموز التجربة')}
        </h2>
        <span className="muted">
          {s.visited.length} / {s.exhibits.length} {t('visited', 'زيارة')}
        </span>
      </div>
      {!visitedOnly && (
        <>
          <div className="sheet-tabs">
            {s.markerSheets.map((group, i) => (
              <button
                key={i}
                className="chip"
                aria-pressed={i + 1 === page}
                onClick={() => choose(i + 1)}
              >
                <b>{cardNumber(i + 1)}</b>
                {group.title[lang]}
              </button>
            ))}
          </div>
          <div className="sheet-tools">
            <a className="link" href={viewer(lang, sheet.ids[0])} target="_blank" rel="noreferrer">
              <QrCode />
              {t('Show codes', 'عرض الرموز')}
            </a>
            <a className="link" href={'./markers.pdf#page=' + page} target="_blank" rel="noreferrer">
              <Printer />
              {t('Print PDF', 'طباعة PDF')}
            </a>
            <button className="btn ghost" onClick={() => (q?.sheet === page ? go('quest') : show(true))}>
              {q?.sheet === page
                ? t('Resume sheet', 'استكمل الصفحة')
                : t('Play this sheet', 'العب هذه الصفحة')}{' '}
              <ArrowRight />
            </button>
          </div>
        </>
      )}
      <div className="collection">
        {list.map((e) => (
          <button key={e.id} onClick={() => open({ item: e })}>
            <img src={photos(e.id)} className={e.id} alt="" loading="lazy" />
            <span className="grow">
              <small className="gold" dir="ltr">
                #{cardNumber(e.marker)}
              </small>
              {e.name[lang]}
              <small>{e.location[lang]}</small>
            </span>
            {s.visited.includes(e.id) ? <Check className="gold" /> : <ChevronRight />}
          </button>
        ))}
      </div>
      {confirm && (
        <Dialog title={sheet.title[lang]} close={() => show(false)}>
          <div className="dialog-body">
            <div className="eyebrow">
              <QrCode />
              {t('Demo markers · Sheet', 'رموز التجربة · صفحة')} {page}
            </div>
            <h2>{sheet.title[lang]}</h2>
            <p>
              {t(
                'Follow the eight cards in print order. Scan each code or open the story without a camera.',
                'اتبع البطاقات الثماني بترتيب الطباعة. امسح كل رمز أو افتح القصة بدون كاميرا.',
              )}
            </p>
            <div className="line gold">
              <Route />
              {cardNumber(list[0].marker)} – {cardNumber(list[list.length - 1].marker)} · {list.length}{' '}
              {t('missions', 'مهام')}
            </div>
            {(q || s.suspended) && (
              <Warning
                text={t(
                  'Starting this sheet replaces your unfinished quest. Your earned XP and badges are kept.',
                  'بدء هذه الصفحة سيستبدل مغامرتك غير المكتملة. ستحتفظ بالنقاط والشارات.',
                )}
              />
            )}
            <button className="btn primary wide" disabled={busy} onClick={startSheet}>
              {t('Start sheet', 'ابدأ الصفحة')} <ArrowRight />
            </button>
          </div>
        </Dialog>
      )}
    </section>
  )
}

import { KeySetup } from './KeySetup'

export function Discover() {
  const { t, go, s, page, saved } = useApp()
  const [filter, set] = useState('all')
  const library = page === 'catalog'
  const show = library
    ? topics.filter(
        (topic) =>
          filter === 'all' ||
          (filter === 'saved' ? saved.includes(topic) : meta[topic].level === filter),
      )
    : topics.slice(1)
  return (
    <>
      {!library ? <Hero /> : <Back />}
      {!library && <KeySetup welcome />}
      {s.suspended && (
        <div className="space">
          <Resume />
        </div>
      )}
      <div className="section-head">
        <h2>{library ? t('All quests', 'كل المغامرات') : t('Explore quests', 'استكشف المغامرات')}</h2>
        {!library && (
          <button className="link" onClick={() => go('catalog')}>
            {t('View all', 'عرض الكل')} <ArrowRight />
          </button>
        )}
      </div>
      {library && (
        <div className="filters">
          {[
            ['all', t('All', 'الكل')],
            ['saved', t('Saved', 'المحفوظة')],
            ['easy', t('Easy', 'سهل')],
            ['medium', t('Medium', 'متوسط')],
            ['hard', t('Hard', 'صعب')],
          ].map(([key, title]) => (
            <button className="chip" key={key} aria-pressed={filter === key} onClick={() => set(key)}>
              {title}
            </button>
          ))}
        </div>
      )}
      <div className="cards">
        {show.map((topic) => (
          <QuestCard key={topic} topic={topic} />
        ))}
      </div>
      {!show.length && (
        <p className="muted">
          {t(
            'Tap the bookmark on a quest to save it on this device.',
            'اضغط على علامة الحفظ لحفظ مغامرة على هذا الجهاز.',
          )}
        </p>
      )}
      {!library && (
        <>
          <Daily />
          <Collection />
        </>
      )}
    </>
  )
}
