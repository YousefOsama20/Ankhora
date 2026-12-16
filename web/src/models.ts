export type Lang = 'en' | 'ar'
export type L = Record<Lang, string>
export type Topic = 'pharaohs' | 'mythology' | 'symbols' | 'archaeology' | 'life'
export type Level = 'easy' | 'medium' | 'hard'
export type Source = { title: string; url: string }
export type Profile = {
  name: string
  age: 'child' | 'teen' | 'adult'
  language: Lang
  difficulty: Level
  interests: Topic[]
  minutes: number
} // min 15 max 120 multiples of 15
export type Exhibit = {
  id: string
  marker: number
  topics: Topic[]
  name: L
  period: L
  location: L
  directions: L
  story: L
  detail: L
  kids: L
  clue: L
  symbol: string | null
  sources: Source[]
}
export type Question = { type: string; level: Level; question: L; options: L[]; hint: L | null } // hint null until requested
export type Mission = {
  id: string
  exhibitId: string
  status: 'locked' | 'ready' | 'opened' | 'done'
  challenge: Question | null
  attempts: number
  xp: number
  checkIn: 'scan' | 'manual' | null
} // challenge when opened, xp possible until done then actual
export type Quest = {
  id: string
  sheet: number | null
  title: L
  minutes: number
  topic: Topic
  missions: Mission[]
  xp: number
  completedAt: string | null
  daily: boolean
} // xp earned so far
export type Result = { correct: boolean; explanation: L | null; xp: number } // incorrect may retry. correct includes explanation & xp (including bonuses)
export type State = {
  suspended: Quest | null
  guest: boolean
  email: string | null
  profile: Profile
  exhibits: Exhibit[]
  markerSheets: { title: L; topic: Topic; ids: string[] }[]
  quest: Quest | null // most recent even if complete
  history: Quest[] // completed
  xp: number
  level: number
  levelStart: number
  nextLevel: number
  visited: string[] // exhibit ids
  badges: Array<{ id: string; name: L; description: L; earnedAt: string | null }> // all badges
  stats: { correct: number; incorrect: number }
  recommended: Topic
  dailyId: string
  dailyDone: boolean // dailyId exhibit id, daily one mission special quest
}
export type PlanPreview = { route: string[]; reason: L; mode: 'local' | 'llm' }
export type GuideReply = {
  text: string
  sources: Source[]
  exhibitId: string | null
  mode: 'local' | 'llm'
  suggestions: string[]
}
