import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Camera as CameraIcon,
  Check,
  ChevronRight,
  CircleCheck,
  Gem,
  Lightbulb,
  LockKeyhole,
  Map as MapIcon,
  MapPin,
  QrCode,
  ScanLine,
  Sparkles,
  Star,
  Trophy,
} from 'lucide-react'
import type { Exhibit, Mission, Quest as QuestType, State, Result } from './models'
import {
  active,
  api,
  Back,
  cardNumber,
  current,
  levelLabel,
  Listen,
  mapUrl,
  photos,
  Resume,
  Sources,
  useApp,
  viewer,
} from './shared'
import { CardImage } from './CardImage'
import { Camera } from './Camera'
import { Collection } from './Discover'

function PrintLink({ item }: { item?: Exhibit }) {
  const { t, lang, s } = useApp()
  const sheet = item ? 1 + s.markerSheets.findIndex((group) => group.ids.includes(item.id)) : 1
  return (
    <div className="line wrap">
      <a className="link" href={viewer(lang, item?.id)} target="_blank" rel="noreferrer">
        <QrCode />
        {item
          ? t('Show card ', 'عرض بطاقة ') + cardNumber(item.marker)
          : t('Show demo markers', 'عرض رموز التجربة')}
      </a>
      <i />
      <a className="link" href={'./markers.pdf#page=' + sheet} target="_blank" rel="noreferrer">
        {item ? t('PDF · page ', 'PDF · صفحة ') + sheet : t('Print PDF', 'طباعة PDF')}
      </a>
    </div>
  )
}
function GuideNote() {
  const { t } = useApp()
  return (
    <p className="small muted">
      {t(
        'Use the included demo markers only where cameras are allowed. Frames stay on your device.',
        'استخدم رموز التجربة المرفقة حيث يُسمح بالتصوير فقط. تظل الصور على جهازك.',
      )}
    </p>
  )
}
function Annotation({ e, showClue = false }: { e: Exhibit; showClue?: boolean }) {
  const { t, lang, s, ask } = useApp()
  const [detail, select] = useState(0)
  return (
    <div className="annotation">
      <div className="line">
        <CircleCheck />
        {e.name[lang]} {e.symbol && <span className="glyph">{e.symbol}</span>}
      </div>
      <div className="line muted">{e.period[lang]}</div>
      <p>{[s.profile.age === 'child' ? e.kids : e.story, e.detail, e.clue][detail][lang]}</p>
      <div className="filters">
        {[t('Story', 'القصة'), t('Details', 'التفاصيل'), ...(showClue ? [t('Clue', 'دليل')] : [])].map(
          (x, i) => (
            <button className="chip" key={i} aria-pressed={detail === i} onClick={() => select(i)}>
              {x}
            </button>
          ),
        )}
        <button className="chip" onClick={() => ask(e.id)}>
          <Sparkles />
          {t('Ask', 'اسأل')}
        </button>
      </div>
    </div>
  )
}

export function Scan() {
  const { s, t, lang, open, go } = useApp()
  const [camera, start] = useState(false),
    [item, show] = useState<Exhibit | null>(null),
    [error, errorMsg] = useState('')
  // Keep the result screen mounted when the final answer completes the quest.
  const [scanningQuest, missionMode] = useState(() => !!active(s))
  if (scanningQuest && s.quest)
    return (
      <>
        <button className="link switch-scan" onClick={() => missionMode(false)}>
          <ScanLine />
          {t('Scan any marker', 'امسح أي رمز')}
        </button>
        <Quest scan />
      </>
    )
  function read(raw: string) {
    const item = s.exhibits.find((e) => raw === 'GEMQUEST:1:' + e.id)
    if (!item) {
      errorMsg(t('Use a code from the Ankhora marker sheet.', 'استخدم رمزًا من ورقة رموز المغامرة.'))
      return
    }
    errorMsg('')
    show(item)
  }
  return (
    <>
      <section className="scan-page panel">
        <div className="scan-copy">
          <div className="eyebrow">
            <ScanLine />
            {t('Exhibit scanner', 'ماسح المعروضات')}
          </div>
          <h1>{item ? item.name[lang] : t('Scan a marker', 'امسح الرمز')}</h1>
          <p>
            {t(
              'Point your camera at an Ankhora QR code to see its story. For a camera-free visit, select an exhibit below.',
              'وجّه الكاميرا إلى رمز المغامرة لقراءة قصته، أو اختر قطعة من الأسفل للاستكشاف بدون كاميرا.',
            )}
          </p>
          <PrintLink />
          <GuideNote />
          <div className="actions">
            {item ? (
              <>
                <button className="btn primary" onClick={() => open({ item })}>
                  {t('Read more', 'اقرأ المزيد')} <ChevronRight />
                </button>
                <button className="btn ghost" onClick={() => show(null)}>
                  {t('Scan another', 'امسح رمزًا آخر')}
                </button>
              </>
            ) : (
              !camera && (
                <button className="btn primary" onClick={() => start(true)}>
                  <CameraIcon />
                  {t('Open camera', 'فتح الكاميرا')}
                </button>
              )
            )}
          </div>
          {!item && !camera && <CardImage read={read} />}
          {error && <p role="alert">{error}</p>}
          <button className="link space" onClick={() => go(active(s) ? 'quest' : 'catalog')}>
            {active(s)
              ? t('Return to quest', 'العودة للمغامرة')
              : t('Choose a quest to earn XP', 'اختر مغامرة لكسب النقاط')}{' '}
            <ArrowRight />
          </button>
        </div>
        {camera ? (
          <Camera
            onRead={read}
            close={() => {
              start(false)
              show(null)
              errorMsg('')
            }}
            anchored={item ? 'GEMQUEST:1:' + item.id : null}
          >
            {item && <Annotation e={item} showClue />}
          </Camera>
        ) : (
          <div className="scan-art">
            <img src={photos('ankh')} alt="" />
            <ScanLine />
          </div>
        )}
      </section>
      <Collection />
    </>
  )
}

function Route({ q }: { q: QuestType }) {
  const { lang, t, ex, open } = useApp(),
    count = q.missions.filter((m) => m.status === 'done').length
  return (
    <aside className="panel itinerary">
      <div className="line">
        <strong>{t('Quest route', 'مسار المغامرة')}</strong>
        <small>
          {count} / {q.missions.length}
        </small>
      </div>
      <progress
        value={count}
        max={q.missions.length}
        aria-label={t('Quest progress', 'تقدم المغامرة')}
      />
      {q.missions.map((m, i) => {
        const e = ex(m.exhibitId)
        return (
          <button key={m.id} className={'route-row ' + m.status} onClick={() => open({ item: e })}>
            <span className="step">
              {m.status === 'done' ? <Check /> : m.status === 'locked' ? <LockKeyhole /> : i + 1}
            </span>
            <span>
              {e.name[lang]}
              <small>
                {m.status === 'done'
                  ? e.clue[lang]
                  : '#' + cardNumber(e.marker) + ' · ' + e.location[lang]}
              </small>
            </span>
          </button>
        )
      })}
      <a className="link" href={mapUrl} target="_blank" rel="noreferrer">
        <MapIcon />
        {t('Visitor map', 'خريطة المتحف')}
      </a>
    </aside>
  )
}
function Challenge({ mission, complete }: { mission: Mission; complete: (result: Result) => void }) {
  const { lang, t, toast, assign, busy, update } = useApp()
  const [checking, set] = useState(false),
    [incorrect, mark] = useState<number[]>([])
  const c = mission.challenge!
  const names: Record<string, string> = {
    choice: t('Multiple choice', 'اختيار من متعدد'),
    boolean: t('True or false', 'صح أم خطأ'),
    identify: t('Identification', 'تعرّف على القطعة'),
    puzzle: t('Puzzle', 'لغز'),
    symbol: t('Symbol', 'رمز'),
    observe: t('Observation', 'ملاحظة'),
    mystery: t('Mystery', 'سرّ'),
    match: t('Match', 'مطابقة'),
  }
  async function answer(option: number) {
    if (checking || busy) return
    set(true)
    try {
      const { state, result } = await api<{ state: State; result: Result }>('answer', {
        missionId: mission.id,
        option,
      })
      if (result.correct) complete(result)
      else mark([...incorrect, option])
      assign(state)
    } catch (err) {
      toast((err as Error).message)
    } finally {
      set(false)
    }
  }
  return (
    <div className="challenge">
      <div className="eyebrow">
        {names[c.type]} · {levelLabel(c.level, t)}
        <span className="xp">
          <Star /> {mission.xp} XP
        </span>
      </div>
      <h3>{c.question[lang]}</h3>
      <div className="answers">
        {c.options.map((o, i) => (
          <button
            key={i}
            className={'answer ' + (incorrect.includes(i) ? 'wrong' : '')}
            disabled={busy || checking || incorrect.includes(i)}
            onClick={() => answer(i)}
          >
            <b>{(lang === 'ar' ? 'أبجد' : 'ABCD')[i]}</b>
            {o[lang]}
          </button>
        ))}
      </div>
      {c.hint ? (
        <div role="status" className="hint">
          <Lightbulb />
          {mission.attempts > 0 && t('Try again. ', 'حاول مجددًا. ')}
          {c.hint[lang]}
        </div>
      ) : (
        <button
          disabled={busy || checking}
          className="link"
          onClick={() => update('hint', { missionId: mission.id })}
        >
          <Lightbulb />
          {t('Show hint', 'أظهر تلميحًا')}
        </button>
      )}
    </div>
  )
}

function MissionPanel({
  m,
  index,
  scan,
  complete,
}: {
  m: Mission
  index: number
  scan: boolean
  complete: (result: Result) => void
}) {
  const { s, ex, t, lang, update, busy, ask } = useApp()
  const [camera, start] = useState(scan && index >= 0),
    [error, message] = useState('')
  const [quiz, play] = useState(false)
  const e = ex(m.exhibitId),
    story = (s.profile.age === 'child' ? e.kids : e.story)[lang],
    checked = m.status === 'opened'
  const detail = useRef<HTMLDivElement>(null)
  const code = 'GEMQUEST:1:' + e.id
  async function check(value: string | null) {
    if (busy || checked) return
    if (value && value !== code) {
      message(t('Different marker. Look for ', 'رمز مختلف. ابحث عن ') + e.name[lang])
      return
    }
    message('')
    if (value === null) start(false)
    await update('check-in', { missionId: m.id, code: value })
  }
  return (
    <section className="panel stop">
      {camera ? (
        <Camera
          onRead={check}
          close={() => {
            start(false)
            message('')
          }}
          anchored={checked ? code : null}
        >
          {checked && <Annotation e={e} showClue />}
        </Camera>
      ) : (
        <div className={e.marker > 8 ? 'stop-image object-art' : 'stop-image'}>
          <img className={e.id} src={photos(e.id)} alt="" />
          <small>{t('Illustration', 'رسم توضيحي')}</small>
          <div>
            <div className="eyebrow">
              {t('Mission', 'مهمة')} {index + 1} · {e.period[lang]}
            </div>
            <h2>
              {e.symbol && <span className="glyph">{e.symbol} </span>}
              {e.name[lang]}
            </h2>
          </div>
        </div>
      )}
      <div ref={detail} className="stop-body">
        {camera && !checked && <h2>{e.name[lang]}</h2>}
        {error && (
          <p className="warning" role="alert">
            {error}
          </p>
        )}
        {!checked ? (
          <>
            <div className="line gold">
              <MapPin />
              {e.location[lang]}
            </div>
            <p>{e.directions[lang]}</p>
            <div className="actions">
              {!camera && (
                <button className="btn primary" onClick={() => start(true)}>
                  <ScanLine />
                  {t('Scan marker', 'امسح الرمز')}
                </button>
              )}
              <button
                className={'btn ' + (camera ? 'primary' : 'ghost')}
                onClick={() => check(null)}
                disabled={busy}
              >
                <BookOpen />
                {t('Explore without camera', 'استكشف بدون كاميرا')}
              </button>
            </div>
            <GuideNote />
            <PrintLink item={e} />
            {!camera && <CardImage read={check} />}
          </>
        ) : (
          <>
            <div className="line gold">
              <CircleCheck />
              {m.checkIn === 'scan'
                ? t('Marker verified', 'تم التحقق من الرمز')
                : t('Exhibit unlocked', 'تم فتح المعروضة')}
            </div>
            {!quiz ? (
              <>
                {!camera && <p>{story}</p>}
                {!camera && s.profile.age !== 'child' && <p>{e.detail[lang]}</p>}
                <div className="line spread">
                  <Listen text={story + (s.profile.age === 'child' ? '' : ' ' + e.detail[lang])} />
                  <button className="link" onClick={() => ask(e.id)}>
                    <Sparkles />
                    {t('Ask the guide', 'اسأل المرشد')}
                  </button>
                </div>
                <Sources items={e.sources} />
                <button
                  className="btn primary wide"
                  onClick={() => {
                    play(true)
                    requestAnimationFrame(() => detail.current?.scrollIntoView({ block: 'start' }))
                  }}
                >
                  {t('Take challenge', 'ابدأ التحدي')} <ArrowRight />
                </button>
              </>
            ) : (
              <>
                <Challenge mission={m} complete={complete} />
                <div className="line spread">
                  <button className="link" onClick={() => play(false)}>
                    <BookOpen />
                    {t('Review story', 'راجع القصة')}
                  </button>
                  <button className="link" onClick={() => ask(e.id)}>
                    <Sparkles />
                    {t('Ask the guide', 'اسأل المرشد')}
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </section>
  )
}
export function Quest({ scan = false }: { scan?: boolean }) {
  const { s, t, lang, ex, go } = useApp(),
    q = s.quest
  const [reward, set] = useState<{ result: Result; item: Exhibit } | null>(null)
  const m = current(q)
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [reward, m?.id])
  if (!q)
    return (
      <>
        <Back />
        <Collection />
      </>
    )
  return (
    <>
      <Back />
      <h1 className="page-name">{q.title[lang]}</h1>
      <div className="quest-layout">
        {!reward && m ? (
          <MissionPanel
            key={m.id}
            m={m}
            index={q.missions.indexOf(m)}
            scan={scan}
            complete={(result) => set({ result, item: ex(m.exhibitId) })}
          />
        ) : (
          <section className="panel win" role="status">
            <div className="medal">{q.completedAt ? <Trophy /> : <Check />}</div>
            <div className="eyebrow">
              {q.completedAt
                ? t('Quest complete', 'اكتملت المغامرة')
                : t('Mission complete', 'اكتملت المهمة')}
            </div>
            <h2>{reward ? '+' + reward.result.xp + ' XP' : q.xp + ' XP'}</h2>
            {reward && (
              <>
                <p>{reward.result.explanation?.[lang]}</p>
                <div className="clue">
                  <Gem />
                  {t('Clue collected', 'دليل جديد')} · {reward.item.clue[lang]}
                </div>
              </>
            )}
            {q.completedAt ? (
              <>
                <p>
                  {t('Quest total', 'مجموع المغامرة')} · {q.xp} XP
                </p>
                <button className="btn primary" onClick={() => go('journey')}>
                  {t('See my journey', 'اعرض رحلتي')} <ArrowRight />
                </button>
                <Resume />
              </>
            ) : (
              <button
                className="btn primary"
                onClick={() => {
                  set(null)
                  if (scan) go('quest')
                }}
              >
                {t('Next mission', 'المهمة التالية')} <ArrowRight />
              </button>
            )}
          </section>
        )}
        <Route q={q} />
      </div>
    </>
  )
}
