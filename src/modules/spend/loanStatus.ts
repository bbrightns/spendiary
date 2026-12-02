import { getLiabilityDueStatus } from '../../lib/calc'
import type { Liability } from '../../lib/types'
import { isLoanDone } from './loans'

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`

const dayMonth = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/** Short status for a row: the Invest side's labels are written for a wide table. */
export function shortStatus(l: Liability, cardName?: string): { text: string; tone: string } {
  if (isLoanDone(l)) return { text: 'Paid off', tone: 'text-gain-ink' }
  // Billed by the card on its statement day, paid with the card bill
  if (l.nextStatement) {
    // Its card was deleted: nothing bills it until the card is back or another way to pay is picked
    if (!cardName) return { text: 'Card removed · open to pick how to pay', tone: 'text-warn-ink' }
    return { text: `On ${cardName} · next ${dayMonth(l.nextStatement)}`, tone: 'text-ink-muted' }
  }
  const s = getLiabilityDueStatus(l)
  const day = l.dueDay ? ordinal(l.dueDay) : ''
  switch (s.status) {
    case 'paid':
      return { text: 'Paid this month', tone: 'text-gain-ink' }
    case 'overdue':
      return { text: `Overdue · due ${day}`, tone: 'text-loss-ink' }
    case 'due_today':
      return { text: 'Due today', tone: 'text-warn-ink' }
    case 'due_soon':
      return { text: `Due in ${s.daysLeft} ${s.daysLeft === 1 ? 'day' : 'days'}`, tone: 'text-warn-ink' }
    default:
      return { text: day ? `Due ${day}` : 'No due day', tone: 'text-ink-muted' }
  }
}
