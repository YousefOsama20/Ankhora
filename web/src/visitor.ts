import content from '../../server/content.json'
import sheets from '../../server/marker_sheets.json'
import library from '../../server/guide_topics.json'
import { themes, labels, badges } from './visitorData.json'
import { meta, missionCount, current } from './shared'
import { choosePassage } from './router'
import type { State, Quest, Profile, Topic, Level, Source, GuideReply, Exhibit } from './models'

const storageName = 'ankhora.visitor.v1'
const exhibits = content.map(({ challenges, ...item }, i) => ({ ...item, marker: i + 1 })) as Exhibit[]
const byId = new Map(content.map((e) => [e.id, e]))
type Progress = Omit<State, 'exhibits' | 'markerSheets' | 'dailyId' | 'dailyDone'> & {
  day: string
  won: string[]
  perfect: number
  difficulty: Level
  pausedDifficulty?: Level
}
type RequestData = {
  topic: Topic
  minutes: number
  difficulty: Level
  sheet?: number
  route?: string[]
  daily?: boolean
  missionId: string
  option: number
  code: string | null
  question: string
  exhibitId?: string
  history: { role: string; content: string }[]
}
function fresh(): Progress {
  return {
    guest: true,
    email: null,
    profile: {
      name: 'Explorer',
      age: 'adult',
      language: navigator.language.startsWith('ar') ? 'ar' : 'en',
      difficulty: 'medium',
      interests: ['pharaohs'],
      minutes: 45,
    },
    quest: null,
    suspended: null,
    history: [],
    xp: 0,
    level: 1,
    levelStart: 0,
    nextLevel: 100,
    visited: [],
    badges: structuredClone(badges),
    stats: { correct: 0, incorrect: 0 },
    recommended: 'pharaohs',
    day: '',
    won: [],
    perfect: 0,
    difficulty: 'medium',
  }
}
let memory = fresh()
function load(): Progress {
  try {
    const raw = localStorage.getItem(storageName)
    if (raw) return JSON.parse(raw)
  } catch {}
  return structuredClone(memory)
}
function cairoDay() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo' }).format(new Date())
}
function state(p: Progress): State {
  const day = cairoDay()
  const ordinal = Math.floor(Date.parse(day) / 86400000) + 719163
  return {
    ...p,
    exhibits,
    markerSheets: sheets as State['markerSheets'],
    dailyId:
      p.quest?.daily && !p.quest.completedAt
        ? p.quest.missions[0].exhibitId
        : content[ordinal % content.length].id,
    dailyDone: p.day === day,
  }
}
function route(p: Progress, d: RequestData, alternate = false) {
  const theme = themes[d.topic]
  const score = (e: Exhibit) => {
    const i = theme.indexOf(e.id)
    const interests = e.topics.filter((t) => t !== d.topic && p.profile.interests.includes(t)).length
    return (
      (i === 0 ? 100 : 0) +
      (i < 0 ? 0 : 13 - 3 * i) +
      (e.topics.includes(d.topic) ? 3 : 0) +
      5 * interests +
      (p.profile.age === 'child' && e.symbol ? 3 : 0) -
      (p.won.includes(e.id) ? 6 : 0)
    )
  }
  const best = [...exhibits].sort((a, b) => score(b) - score(a))
  const count = missionCount(d.minutes)
  const selected = best.slice(0, count)
  if (alternate) selected[count - 1] = best[count]
  return exhibits.filter((e) => selected.includes(e)).map((e) => e.id)
}
function start(p: Progress, d: RequestData) {
  const sheet = d.sheet ? sheets[d.sheet - 1] : null
  const topic = (sheet?.topic || d.topic) as Topic
  const daily = !!d.daily
  const ids = sheet?.ids ?? (daily ? [state(p).dailyId] : (d.route ?? route(p, d)))
  if (daily) {
    if (state(p).dailyDone) throw Error('Daily challenge already completed.')
    if (p.quest && !p.quest.completedAt) {
      if (p.quest.daily) return
      p.suspended = p.quest
      p.pausedDifficulty = p.difficulty
    }
  } else {
    p.suspended = null
    if (!sheet) Object.assign(p.profile, { minutes: d.minutes, difficulty: d.difficulty })
  }
  p.difficulty = d.difficulty
  p.quest = {
    id: crypto.randomUUID(),
    topic,
    daily,
    sheet: d.sheet ?? null,
    minutes: d.minutes,
    xp: 0,
    completedAt: null,
    title: sheet?.title ?? (daily ? { en: 'Daily discovery', ar: 'اكتشاف اليوم' } : meta[topic].title),
    missions: ids.map((exhibitId, i) => ({
      id: crypto.randomUUID(),
      exhibitId,
      status: i === 0 ? 'ready' : 'locked',
      challenge: null,
      attempts: 0,
      xp: 30 + (i === ids.length - 1 ? (daily ? 25 : 20) : 0),
      checkIn: null,
    })),
  }
}
function reward(p: Progress, q: Quest) {
  const wins = new Set(p.won)
  const earned: Record<string, boolean> = {
    explorer: !!p.history.length,
    pharaoh: wins.has('mask') && wins.has('throne'),
    glyph: wins.has('ankh') && wins.has('scarab'),
    scholar: p.perfect >= 3,
    archaeologist: sheets[0].ids.every((k) => wins.has(k)),
    collector: wins.size === content.length,
    daily: q.daily && !!q.completedAt,
  }
  for (const badge of p.badges)
    if (!badge.earnedAt && earned[badge.id]) badge.earnedAt = new Date().toISOString()
  p.levelStart = Math.floor(p.xp / 100) * 100
  p.nextLevel = p.levelStart + 100
  p.level = p.nextLevel / 100
  p.recommended =
    (Object.keys(themes) as Topic[]).find((k) => !p.history.some((h) => h.topic === k)) ??
    p.profile.interests[0] ??
    'pharaohs'
}
function play(p: Progress, path: string, d: RequestData) {
  const q = p.quest,
    m = current(q)
  if (!q || !m || m.id !== d.missionId) throw Error('Refresh to see your current mission.')
  const item = byId.get(m.exhibitId)!
  const previous = q.missions.filter((a) => a.status === 'done')
  const last = previous.at(-1)
  const target = p.profile.age === 'child' || (last && last.attempts > 1) ? 'easy' : p.difficulty
  const pool = item.challenges.filter((c) => c.level === target)
  const question = pool[p.won.filter((id) => id === item.id).length % pool.length]
  if (path === 'check-in' && m.status === 'ready') {
    if (d.code !== null && d.code !== 'GEMQUEST:1:' + item.id) throw Error('Different marker')
    m.checkIn = d.code ? 'scan' : 'manual'
    m.status = 'opened'
    m.challenge = {
      type: question.type,
      level: target,
      options: question.options,
      question: question.question,
      hint: null,
    }
    if (!p.visited.includes(item.id)) p.visited.push(item.id)
    return
  }
  if (!m.challenge || m.status !== 'opened') throw Error('Open this exhibit first.')
  const actual = item.challenges.find((c) => c.question.en === m.challenge?.question.en)!
  if (path === 'hint') {
    m.challenge.hint = actual.hint
    return
  }
  if (path !== 'answer' || !actual.options[d.option]) throw Error('Choose an answer.')
  m.attempts++
  if (d.option !== actual.correct) {
    if (m.attempts === 1) m.xp -= 5
    p.stats.incorrect++
    return { correct: false, xp: 0, explanation: null }
  }
  m.status = 'done'
  m.challenge = null
  p.won.push(item.id)
  if (m.attempts === 1) p.perfect++
  p.stats.correct++
  q.xp += m.xp
  p.xp += m.xp
  const next = q.missions[previous.length + 1]
  if (next) next.status = 'ready'
  else {
    q.completedAt = new Date().toISOString()
    if (q.daily) p.day = cairoDay()
    p.history.unshift(q)
  }
  reward(p, q)
  return { correct: true, xp: m.xp, explanation: actual.explanation }
}
function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}
function lookup(text: string) {
  const q = ' ' + normalize(text) + ' '
  let hit = '',
    size = 0
  function match(id: string, names: string[]) {
    for (const name of names) {
      const term = normalize(name)
      if (term.length > size && q.includes(' ' + term + ' ')) {
        size = term.length
        hit = id
      }
    }
  }
  for (const [id, t] of Object.entries(library.topics)) match('ref:' + id, t.aliases)
  for (const item of exhibits)
    match(item.id, [
      item.name.en,
      item.name.ar,
      ...(labels[item.id as keyof typeof labels] || '').split('|'),
    ])
  return hit
}
async function guide(p: Progress, d: RequestData): Promise<GuideReply> {
  const lang = p.profile.language,
    ar = lang === 'ar'
  const previous = d.history
    .filter((h) => h.role === 'user')
    .map((h) => lookup(h.content))
    .filter(Boolean)
    .at(-1)
  const query = normalize(d.question)
  let id = lookup(d.question)
  if (query.includes('هيروغليف')) id = 'ref:writing'
  if (/العنخ|عنخ$/.test(query) && !query.includes('توت')) id = 'ankh'
  if (/his tomb|مقبرته/.test(query) && previous === 'ref:tut') id = 'ref:tomb'
  if (!id && /here|look for|هنا|this object|where|اين|more|المزيد/.test(query))
    id = d.exhibitId || previous || ''
  const item = byId.get(id)
  const ref = id.startsWith('ref:') ? library.topics[id.slice(4) as keyof typeof library.topics] : null
  let passages: string[] = [],
    sources: Source[] = []
  if (item) {
    passages = [item.story[lang], item.detail[lang]]
    if (p.profile.age === 'child') passages = [item.kids[lang]]
    if (/where|اين/.test(query)) passages = [item.directions[lang]]
    sources = item.sources
  } else if (ref) {
    passages = ref[lang]
    sources = [library.sources[ref.source as keyof typeof library.sources]]
  }
  const suggestions = ar
    ? ['من هو توت عنخ آمون؟', 'ما هو العنخ؟', 'كيف تعمل الهيروغليفية؟']
    : ['Who was Tutankhamun?', 'What is an ankh?', 'How do hieroglyphs work?']
  if (id === 'ref:tut') suggestions[0] = ar ? 'من اكتشف مقبرته؟' : 'Who found his tomb?'
  const choice =
    p.profile.age === 'child' || p.profile.difficulty === 'easy'
      ? null
      : await choosePassage(d.question, passages)
  const text =
    passages[choice ?? 0] ??
    (ar ? 'جرّب اسم قطعة أو أحد الأسئلة المقترحة.' : 'Try an exhibit name or a suggested question.')
  return {
    text,
    suggestions,
    sources,
    exhibitId: item?.id ?? null,
    mode: choice === null ? 'local' : 'llm',
  }
}
export async function visitorRequest(path: string, data: unknown) {
  const d = data as RequestData,
    p = load()
  if (path === 'session') return state(p)
  if (path === 'guide') return guide(p, d)
  if (path === 'ai-plan') {
    const choices = [route(p, d), route(p, d, true)]
    const choice =
      p.profile.age === 'child'
        ? null
        : await choosePassage(
            'Select a route for ' + d.topic + ' in ' + d.minutes + ' minutes.',
            choices.map((ids) => ids.map((id) => byId.get(id)!.name.en).join(', ')),
          )
    const name = byId.get(themes[d.topic][0])!.name
    return {
      route: choices[choice ?? 0],
      mode: choice === null ? 'local' : 'llm',
      reason: {
        en: 'Explore ' + name.en + ' and related objects within your time budget.',
        ar: 'استكشف ' + name.ar + ' وقطعًا مرتبطة بها في الوقت المتاح لك.',
      },
    }
  }
  let result
  if (path === 'profile') p.profile = data as Profile
  else if (path === 'quests') start(p, d)
  else if (path === 'resume' && p.suspended) {
    p.quest = p.suspended
    p.suspended = null
    p.difficulty = p.pausedDifficulty ?? p.profile.difficulty
  } else result = play(p, path, d)
  memory = structuredClone(p)
  try {
    localStorage.setItem(storageName, JSON.stringify(p))
  } catch {}
  return result ? { state: state(p), result } : state(p)
}
