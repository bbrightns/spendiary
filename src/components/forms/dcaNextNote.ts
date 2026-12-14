import { isBuyDayToday, missedDailyBuys, nextBuyDate, shouldConfirmBuy } from '../../lib/calc'
import { localDateStr } from '../../lib/format'
import type { DcaPlan } from '../../lib/types'

const dayLabel = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/**
 * The line under a logged DCA buy: what of this plan is still to log once `loggedDate` is done
 * (missed days of the past 14 days, then today's buy), or else when the next buy is.
 */
export function dcaNextNote(plan: DcaPlan, loggedDate: string, now = new Date()): string {
  const today = localDateStr(now)
  const noun = plan.assetClass === 'cash' || plan.cashAccountId ? 'deposit' : 'buy'
  const left = [
    ...missedDailyBuys(plan, now),
    // Today's own buy, while it's still open (a monthly / weekly catch-up logs this period's buy)
    ...(loggedDate !== today && (plan.frequency ?? 'monthly') === 'daily' && shouldConfirmBuy(plan, now) && isBuyDayToday(plan, now) ? [today] : []),
  ].filter((d) => d !== loggedDate)

  if (left.length === 0) {
    const next = nextBuyDate(plan, now).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
    return `Next ${noun} ${next}`
  }
  if (left.length === 1) return left[0] === today ? `Today's ${noun} is still to log` : `The ${dayLabel(left[0])} ${noun} is still to log`
  return `${left.length} more ${noun}s to log, from ${dayLabel(left[0])}`
}
