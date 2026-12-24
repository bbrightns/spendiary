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

export type StickerId = 'd3' | 'd5' | 'd10' | 'd15' | 'd20' | 'd30' | 'd60'

export interface Milestone {
  id: StickerId
  /** Days in a row it takes */
  days: number
  /** Sticker name */
  name: string
  /** How the streak length reads, e.g. "1 month" */
  label: string
  tone: Tone
}

export const MILESTONES: Milestone[] = [
  { id: 'd3', days: 3, name: 'Little sprout', label: '3 days', tone: 'lime' },
  { id: 'd5', days: 5, name: 'Shooting star', label: '5 days', tone: 'amber' },
  { id: 'd10', days: 10, name: 'Warm flame', label: '10 days', tone: 'orange' },
  { id: 'd15', days: 15, name: 'Sweetheart', label: '15 days', tone: 'pink' },
  { id: 'd20', days: 20, name: 'Lift-off', label: '20 days', tone: 'sky' },
  { id: 'd30', days: 30, name: 'Monthly crown', label: '1 month', tone: 'violet' },
  { id: 'd60', days: 60, name: 'Two-month gem', label: '2 months', tone: 'teal' },
]

/** Keep this many no-spend marks, newest first; far more than the longest milestone needs */
const NO_SPEND_KEEP = 400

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
  const run = runEndingOn(logged, date)
  return MILESTONES.find((m) => m.days === run)
}

/** Milestones the streak has reached that aren't in the sticker book yet, smallest first */
export function newStickers(streak: number, earned: Partial<Record<StickerId, string>> = {}): Milestone[] {
  return MILESTONES.filter((m) => streak >= m.days && !earned[m.id])
}

/** The next milestone to aim for, if any is left above the streak */
export function nextMilestone(streak: number): Milestone | undefined {
  return MILESTONES.find((m) => m.days > streak)
}

/** Mark or unmark a no-spend day, keeping the list sorted newest first and bounded */
export function toggleNoSpend(list: string[] = [], date: string): string[] {
  const next = list.includes(date) ? list.filter((d) => d !== date) : [...list, date]
  return next.sort((a, b) => b.localeCompare(a)).slice(0, NO_SPEND_KEEP)
}
