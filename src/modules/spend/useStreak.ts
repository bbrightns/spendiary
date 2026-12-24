import { useMemo } from 'react'
import { localDateStr } from '../../lib/format'
import { bestStreak, currentStreak, loggedDays, noSpendOnlyDays, type StickerId } from './streak'
import { useSpend } from './useSpend'

/** The logging streak from the saved data: which days are logged (and which only as no-spend days), today's streak, the best one and the stickers earned. */
export function useStreak() {
  const { transactions, settings, updateSettings } = useSpend()
  const today = localDateStr()
  const logged = useMemo(() => loggedDays(transactions, settings.noSpendDays), [transactions, settings.noSpendDays])
  const noSpend = useMemo(() => noSpendOnlyDays(transactions, settings.noSpendDays), [transactions, settings.noSpendDays])
  const streak = useMemo(() => currentStreak(logged, today), [logged, today])
  const best = useMemo(() => bestStreak(logged, today), [logged, today])
  const earned = (settings.streakStickers ?? {}) as Partial<Record<StickerId, string>>
  return { today, logged, noSpend, streak, best, earned, settings, updateSettings }
}
