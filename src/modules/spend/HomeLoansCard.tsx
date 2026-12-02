import { Link } from 'react-router-dom'
import { Card, CardHeader } from '../../components/ui/Card'
import { TextLink } from '../../components/ui/TextLink'
import { DEBT_CATEGORIES, getLiabilityDueStatus } from '../../lib/calc'
import { thb } from '../../lib/format'
import { useData } from '../../store/DataContext'
import { DebtCategoryIcon } from './DebtCategoryIcon'
import { loanProgress, loansOverview } from './loans'
import { shortStatus } from './loanStatus'
import { spendLoansItem } from './nav'

/** How many loans Home lists; the rest are on Loans & installments */
const TOP = 3

/** What needs paying first: overdue, then due today, then due soon, then the rest by balance */
const URGENCY: Record<string, number> = { overdue: 0, due_today: 1, due_soon: 2 }

/** What is still owed and each loan's progress; nothing shows until a loan is added. */
export function HomeLoansCard() {
  const { data } = useData()
  const { active, owed, perMonth, monthsLeft } = loansOverview(data.liabilities ?? [])
  if (active.length === 0) return null
  const cards = data.spendCards ?? []
  const urgency = (l: (typeof active)[number]) => URGENCY[getLiabilityDueStatus(l).status] ?? 3
  const shown = [...active].sort((a, b) => urgency(a) - urgency(b) || b.balance - a.balance).slice(0, TOP)

  return (
    <Card>
      <CardHeader
        title="Loans & installments"
        description={
          <span className="tnum">
            {thb(owed)} owed{perMonth > 0 && ` · ${thb(perMonth)}/mo`}
            {monthsLeft > 0 && ` · installments done in ${monthsLeft} ${monthsLeft === 1 ? 'month' : 'months'}`}
          </span>
        }
        action={<TextLink to={spendLoansItem.to}>{active.length > TOP ? `All ${active.length} →` : 'See all →'}</TextLink>}
      />
      <ul className="mt-3 divide-y divide-line">
        {shown.map((l) => {
          const status = shortStatus(l, cards.find((c) => c.id === l.payFromId)?.name)
          const progress = loanProgress(l)
          const steps = l.isInstallment && l.totalInstallments ? `${l.paidInstallments ?? 0}/${l.totalInstallments}` : null
          const cat = DEBT_CATEGORIES[l.category]
          return (
            <li key={l.id}>
              <Link
                to={spendLoansItem.to}
                className="flex items-center gap-3 rounded-xl py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${cat?.bgClass ?? 'bg-surface-muted'} ${cat?.textClass ?? 'text-ink-muted'}`}>
                  <DebtCategoryIcon category={l.category} className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-ink">{l.name}</span>
                    <span className="shrink-0 text-sm font-bold text-ink tnum">{thb(l.balance)}</span>
                  </span>
                  <span className={`mt-0.5 block truncate text-xs ${status.tone}`}>{status.text}</span>
                  {(steps || progress > 0) && (
                    <span className="mt-1.5 flex items-center gap-2">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-muted">
                        <span className="block h-full rounded-full bg-brand" style={{ width: `${progress * 100}%` }} />
                      </span>
                      {steps && <span className="shrink-0 text-2xs font-semibold text-ink-muted tnum">{steps}</span>}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
