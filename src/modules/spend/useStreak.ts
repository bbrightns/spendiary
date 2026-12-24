import { useMemo } from 'react'
import { localDateStr } from '../../lib/format'
import { bestStreak, currentStreak, loggedDays, type StickerId } from './streak'
import { useSpend } from './useSpend'

/** The logging streak from the saved data: which days are logged, today's streak, the best one and the stickers earned. */
export function useStreak() {
  const { transactions, settings, updateSettings } = useSpend()
  const today = localDateStr()
  const logged = useMemo(() => loggedDays(transactions, settings.noSpendDays), [transactions, settings.noSpendDays])
  const streak = useMemo(() => currentStreak(logged, today), [logged, today])
  const best = useMemo(() => bestStreak(logged, today), [logged, today])
  const earned = (settings.streakStickers ?? {}) as Partial<Record<StickerId, string>>
  return { today, logged, streak, best, earned, settings, updateSettings }
}
