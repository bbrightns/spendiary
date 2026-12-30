import { useMemo } from 'react'
import { localDateStr } from '../../lib/format'
import { bestStreak, catchUpDays, currentStreak, earnedDates, flameMood, flameTier, loggedDays, noSpendOnlyDays, stickerRecord, type StickerId } from './streak'
import { useSpend } from './useSpend'

/** The logging streak from the saved data: which days are logged (and which only as no-spend days), today's streak, the best one, the stickers earned (`earned` as saved, `history` dated from the entries), the flame's colour and mood, and the empty days still to answer. */
export function useStreak() {
  const { transactions, settings, updateSettings } = useSpend()
  const today = localDateStr()
  const logged = useMemo(() => loggedDays(transactions, settings.noSpendDays), [transactions, settings.noSpendDays])
  const noSpend = useMemo(() => noSpendOnlyDays(transactions, settings.noSpendDays), [transactions, settings.noSpendDays])
  const streak = useMemo(() => currentStreak(logged, today), [logged, today])
  const longest = useMemo(() => bestStreak(logged, today), [logged, today])
  const history = useMemo(() => earnedDates(logged, today), [logged, today])
  // Empty days waiting for an answer, and the streak they'd make if they were all no-spend days ("paused" until then)
  const pending = useMemo(() => catchUpDays(logged, today, settings.streakSkippedDays), [logged, today, settings.streakSkippedDays])
  const paused = useMemo(() => (pending.length > 0 ? currentStreak(new Set([...logged, ...pending]), today).length : 0), [logged, pending, today])
  const earned = (settings.streakStickers ?? {}) as Partial<Record<StickerId, string>>
  // Stickers are kept for good, so they still count when the entries behind them were deleted
  const best = Math.max(longest, stickerRecord(earned))
  const tier = flameTier(best)
  const mood = flameMood(streak, paused)
  return { today, logged, noSpend, streak, best, history, tier, mood, pending, paused, earned, transactions, settings, updateSettings }
}
