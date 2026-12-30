/**
 * Daily logging stamps and streak stickers (Spend → Home date strip).
 *
 * A day is "logged" when it holds at least one entry you made yourself (any type, backdated or not,
 * a recurring bill you confirmed included), or you marked it as a no-spend day. Rows mirrored from the
 * Invest side (DCA, dividends, Buy more) and typed-in wallet balances don't count: you didn't log them.
 *
 * Stickers are earned when the streak reaches a milestone and are kept for good, even after the streak
 * breaks. Nothing here ever scolds a missed day.
 */
import type { SpendTransaction } from '../../lib/types'
import type { Tone } from '../../components/tones'
import { shiftDate } from './logic'

/** `d` + the days it takes, e.g. "d30". Saved in the data, so an id never changes meaning. */
export type StickerId = `d${number}`

/** What a sticker is made of: the further the streak, the more precious */
export type Material = 'enamel' | 'bronze' | 'silver' | 'gold' | 'crystal'

export interface Milestone {
  id: StickerId
  /** Days in a row it takes */
  days: number
  /** Sticker name */
  name: string
  tone: Tone
  material: Material
}

const step = (days: number, name: string, tone: Tone, material: Material): Milestone => ({ id: `d${days}`, days, name, tone, material })

/** The named steps: close together at first, then further and further apart */
const LADDER: Milestone[] = [
  step(2, 'First spark', 'amber', 'enamel'),
  step(3, 'Little sprout', 'lime', 'enamel'),
  step(5, 'Shooting star', 'yellow', 'enamel'),
  step(7, 'Full week', 'teal', 'enamel'),
  step(10, 'Warm flame', 'orange', 'enamel'),
  step(15, 'Sweetheart', 'pink', 'bronze'),
  step(20, 'Lift-off', 'sky', 'bronze'),
  step(30, 'Monthly crown', 'violet', 'bronze'),
  step(45, 'Steady anchor', 'teal', 'bronze'),
  step(60, 'Two-month gem', 'cyan', 'silver'),
  step(80, 'High peak', 'indigo', 'silver'),
  step(100, 'Triple digits', 'rose', 'silver'),
  step(150, 'Deep roots', 'emerald', 'gold'),
  step(200, 'True north', 'sky', 'gold'),
  step(250, 'In orbit', 'violet', 'gold'),
  step(300, 'New dawn', 'orange', 'gold'),
  step(365, 'Full circle', 'pink', 'gold'),
]

/** Past the named steps there's a crystal every 100 days, without end */
const CRYSTAL_FROM = 400
const CRYSTAL_EVERY = 100
const CRYSTAL_TONES: Tone[] = ['indigo', 'cyan', 'pink', 'sky']

/** The nth milestone, counting from 0. There is always a next one. */
export function milestoneAt(index: number): Milestone {
  if (index < LADDER.length) return LADDER[index]
  const n = index - LADDER.length
  const days = CRYSTAL_FROM + n * CRYSTAL_EVERY
  return step(days, `Crystal ${days}`, CRYSTAL_TONES[n % CRYSTAL_TONES.length], 'crystal')
}

/** Every milestone a streak of this length has reached, smallest first */
export function milestonesUpTo(days: number): Milestone[] {
  const out: Milestone[] = []
  for (let i = 0; milestoneAt(i).days <= days; i++) out.push(milestoneAt(i))
  return out
}

/** The milestone that takes exactly this many days, if there is one */
function milestoneFor(days: number): Milestone | undefined {
  const last = milestonesUpTo(days).pop()
  return last?.days === days ? last : undefined
}

/** The flame's colour. It follows the best streak, so it never drops back when a streak ends. */
export type FlameTier = 'orange' | 'gold' | 'magenta' | 'blue' | 'rainbow'

const FLAME_TIERS: { days: number; tier: FlameTier }[] = [
  { days: 365, tier: 'rainbow' },
  { days: 100, tier: 'blue' },
  { days: 60, tier: 'magenta' },
  { days: 30, tier: 'gold' },
]

export function flameTier(best: number): FlameTier {
  return FLAME_TIERS.find((t) => best >= t.days)?.tier ?? 'orange'
}

/** Asleep (and grey) until today is logged; excited when a goal is close */
export type FlameMood = 'asleep' | 'awake' | 'excited'

/** This many days or fewer to go gets the flame excited; the first few goals are always this close, so they don't count */
const CLOSE_DAYS = 3
const CLOSE_FROM_GOAL = 10

export function flameMood(streak: Streak, paused = 0): FlameMood {
  if (paused > 0 || !streak.today) return 'asleep'
  const goal = nextMilestone(streak.length)
  return goal.days >= CLOSE_FROM_GOAL && goal.days - streak.length <= CLOSE_DAYS ? 'excited' : 'awake'
}

/** Keep this many no-spend marks, newest first: about ten years, since dropping one would cut a long streak short */
const NO_SPEND_KEEP = 4000

/** Whether an entry counts as you logging that day */
export function countsAsLogged(t: Pick<SpendTransaction, 'source' | 'adjustment'>): boolean {
  return !t.source && !t.adjustment
}

/** Every logged day (YYYY-MM-DD) */
export function loggedDays(txns: Pick<SpendTransaction, 'date' | 'source' | 'adjustment'>[], noSpendDays: string[] = []): Set<string> {
  const days = new Set<string>(noSpendDays)
  for (const t of txns) if (countsAsLogged(t)) days.add(t.date)
  return days
}

/** Days stamped only as "No spending" (no entry of your own), which wear the piggy bank instead of the flame */
export function noSpendOnlyDays(txns: Pick<SpendTransaction, 'date' | 'source' | 'adjustment'>[], noSpendDays: string[] = []): Set<string> {
  const days = new Set(noSpendDays)
  for (const t of txns) if (countsAsLogged(t)) days.delete(t.date)
  return days
}

/** Logged days in a row ending on `date` (0 when `date` itself isn't logged) */
export function runEndingOn(logged: Set<string>, date: string): number {
  let n = 0
  let d = date
  while (logged.has(d)) {
    n++
    d = shiftDate(d, -1)
  }
  return n
}

export interface Streak {
  /** Days in a row, counting today if it's logged, else up to yesterday (today isn't over yet) */
  length: number
  /** Today is already logged */
  today: boolean
}

export function currentStreak(logged: Set<string>, today: string): Streak {
  if (logged.has(today)) return { length: runEndingOn(logged, today), today: true }
  return { length: runEndingOn(logged, shiftDate(today, -1)), today: false }
}

/** Longest run up to today; entries dated ahead haven't happened yet */
export function bestStreak(logged: Set<string>, today: string): number {
  let best = 0
  const past = new Set([...logged].filter((d) => d <= today))
  for (const d of past) {
    // Only count from the first day of each run
    if (past.has(shiftDate(d, -1))) continue
    best = Math.max(best, runStartingOn(past, d))
  }
  return best
}

function runStartingOn(logged: Set<string>, start: string): number {
  let n = 0
  let d = start
  while (logged.has(d)) {
    n++
    d = shiftDate(d, 1)
  }
  return n
}

/** The sticker a day earned: the milestone its run hit exactly on that day */
export function milestoneOn(logged: Set<string>, date: string): Milestone | undefined {
  return milestoneFor(runEndingOn(logged, date))
}

/** The day each sticker was first earned, worked out from every logged day up to today */
export function earnedDates(logged: Set<string>, today: string): Partial<Record<StickerId, string>> {
  const out: Partial<Record<StickerId, string>> = {}
  let run = 0
  let prev = ''
  let next = 0
  for (const d of [...logged].filter((x) => x <= today).sort()) {
    run = prev && shiftDate(prev, 1) === d ? run + 1 : 1
    prev = d
    // Only a run longer than every one before it can reach a new milestone
    if (run === milestoneAt(next).days) out[milestoneAt(next++).id] = d
  }
  return out
}

/** Milestones the best streak has reached that aren't in the sticker book yet, smallest first */
export function newStickers(best: number, earned: Partial<Record<StickerId, string>> = {}): Milestone[] {
  return milestonesUpTo(best).filter((m) => !earned[m.id])
}

/** Longest streak the saved stickers prove, for when the entries behind them are gone */
export function stickerRecord(earned: Partial<Record<StickerId, string>>): number {
  return Math.max(0, ...Object.keys(earned).map((id) => Number(id.slice(1)) || 0))
}

/** The next milestone to aim for */
export function nextMilestone(streak: number): Milestone {
  return milestoneAt(milestonesUpTo(streak).length)
}

/** Mark or unmark a no-spend day, keeping the list sorted newest first and bounded */
export function toggleNoSpend(list: string[] = [], date: string): string[] {
  const next = list.includes(date) ? list.filter((d) => d !== date) : [...list, date]
  return next.sort((a, b) => b.localeCompare(a)).slice(0, NO_SPEND_KEEP)
}

/** How far back the catch-up card asks about empty days */
export const CATCH_UP_DAYS = 60

/** A run needs this many logged days in a row before the gap after it is worth asking about */
const CATCH_UP_MIN_RUN = 3

/**
 * Empty days the app should ask about, oldest first. Walking back from yesterday, each empty stretch is
 * asked about when a real run (at least {@link CATCH_UP_MIN_RUN} logged days in a row) sits right before
 * it, so marking it would join a streak back up; the walk stops at the first stretch that doesn't qualify,
 * so someone who logs now and then isn't asked about every day off. Days you said "Start over" on end it
 * too, and only the last {@link CATCH_UP_DAYS} days are looked at. Today isn't asked (it isn't over).
 */
export function catchUpDays(logged: Set<string>, today: string, skipped: string[] = []): string[] {
  const skip = new Set(skipped)
  // Newest first: alternating stretches of empty days and logged runs, up to a skipped day or the window's edge
  const parts: { empty: boolean; days: string[] }[] = []
  for (let i = 1; i <= CATCH_UP_DAYS; i++) {
    const d = shiftDate(today, -i)
    if (skip.has(d)) break
    const empty = !logged.has(d)
    const last = parts[parts.length - 1]
    if (last && last.empty === empty) last.days.push(d)
    else parts.push({ empty, days: [d] })
  }
  const asked: string[] = []
  for (let j = 0; j < parts.length; j++) {
    if (!parts[j].empty) continue
    const before = parts[j + 1]
    if (!before || before.days.length < CATCH_UP_MIN_RUN) break
    asked.push(...parts[j].days)
  }
  return asked.sort()
}

/** Mark several days as no-spend at once (already marked ones stay), sorted newest first and bounded */
export function addNoSpend(list: string[] = [], dates: string[]): string[] {
  return [...new Set([...list, ...dates])].sort((a, b) => b.localeCompare(a)).slice(0, NO_SPEND_KEEP)
}

/** Remember the days you chose to start over on, so the card stops asking; only the catch-up window is kept */
export function addSkipped(list: string[] = [], dates: string[], today: string): string[] {
  const from = shiftDate(today, -CATCH_UP_DAYS)
  return [...new Set([...list, ...dates])].filter((d) => d >= from).sort((a, b) => b.localeCompare(a))
}
