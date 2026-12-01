import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '../../../components/layout/PageHeader'
import { Card } from '../../../components/ui/Card'
import { AddButton } from '../../../components/ui/AddButton'
import { EmptyState } from '../../../components/ui/EmptyState'
import { CheckIcon, ChevronDownIcon, DebtIcon } from '../../../components/icons'
import { Button } from '../../../components/ui/Button'
import { DEBT_CATEGORIES, getLiabilityDueStatus, isLiabilityActionableThisMonth } from '../../../lib/calc'
import { thb } from '../../../lib/format'
import type { Liability } from '../../../lib/types'
import { useData } from '../../../store/DataContext'
import { DebtCategoryIcon } from '../DebtCategoryIcon'
import { isLoanDone, loanProgress } from '../loans'
import { openPayLoan } from '../sheetEvents'
import { LoanSheet } from '../LoanSheet'

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`

const dayMonth = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/** Short status for a row: the Invest side's labels are written for a wide table. */
function shortStatus(l: Liability, cardName?: string): { text: string; tone: string } {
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

/** Loans and installments, with this month's payments one tap away. */
export function SpendLoansPage() {
  const { data } = useData()
  const [sheet, setSheet] = useState<{ open: boolean; id: string | null }>({ open: false, id: null })
  const [showDone, setShowDone] = useState(false)
  // ?action=new (search "Record debt", old Debts links) opens the add sheet straight away
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    if (params.get('action') !== 'new') return
    setSheet({ open: true, id: null })
    setParams({}, { replace: true })
  }, [params, setParams])

  const all = useMemo(() => data.liabilities ?? [], [data.liabilities])
  const cards = data.spendCards ?? []
  const active = all.filter((l) => !isLoanDone(l))
  const done = all.filter(isLoanDone)
  const owed = active.reduce((s, l) => s + (Number(l.balance) || 0), 0)
  const perMonth = active.reduce((s, l) => s + (Number(l.monthlyPayment) || 0), 0)
  // The last installment plan to finish sets the debt-free month
  const monthsLeft = Math.max(0, ...active.filter((l) => l.isInstallment && l.totalInstallments).map((l) => l.totalInstallments! - (l.paidInstallments ?? 0)))

  const row = (l: Liability) => {
    const status = shortStatus(l, cards.find((c) => c.id === l.payFromId)?.name)
    const progress = loanProgress(l)
    const canPay = isLiabilityActionableThisMonth(l)
    const steps = l.isInstallment && l.totalInstallments ? `${l.paidInstallments ?? 0}/${l.totalInstallments}` : null
    const cat = DEBT_CATEGORIES[l.category]
    return (
      <li key={l.id} className="flex items-center gap-3 py-3">
        <button
          type="button"
          onClick={() => setSheet({ open: true, id: l.id })}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${cat?.bgClass ?? 'bg-surface-muted'} ${cat?.textClass ?? 'text-ink-muted'}`}>
            <DebtCategoryIcon category={l.category} className="h-[18px] w-[18px]" />
          </span>
          <span className="min-w-0 flex-1">
            {/* Name gets the whole first line; amounts sit on the second so phones don't cut the name */}
            <span className="block truncate text-sm font-semibold text-ink">{l.name}</span>
            <span className="mt-0.5 flex items-baseline justify-between gap-2 text-xs">
              <span className="min-w-0 truncate">
                <span className={status.tone}>{status.text}</span>
                {(l.monthlyPayment ?? 0) > 0 && <span className="text-ink-muted tnum"> · {thb(l.monthlyPayment!)}/mo</span>}
              </span>
              <span className="shrink-0 font-bold text-ink tnum">{thb(l.balance)}</span>
            </span>
            {(steps || progress > 0) && (
              <span className="mt-1.5 flex items-center gap-2">
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-muted">
                  <span className="block h-full rounded-full bg-brand" style={{ width: `${progress * 100}%` }} />
                </span>
                {steps && <span className="shrink-0 text-2xs font-semibold text-ink-muted tnum">{steps}</span>}
              </span>
            )}
          </span>
        </button>
        {canPay && (
          <Button size="sm" onClick={() => openPayLoan(l.id)} aria-label={`Pay ${l.name}`} className="shrink-0 gap-1">
            <CheckIcon className="h-3.5 w-3.5" strokeWidth={2.6} />
            Pay
          </Button>
        )}
      </li>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Spend"
        title="Loans & installments"
        subtitle="What you owe and pay back each month. Installments on a card go on its bill by themselves; Pay takes the rest from a wallet."
        action={all.length > 0 ? <AddButton onClick={() => setSheet({ open: true, id: null })} label="Add" /> : undefined}
      />

      {all.length === 0 ? (
        <Card>
          <EmptyState
            icon={<DebtIcon className="h-7 w-7" />}
            title="No loans or installments"
            description="Add a 0% phone plan, car loan or mortgage to see what's left and get a one-tap Pay each month."
            action={<AddButton onClick={() => setSheet({ open: true, id: null })} label="Add loan" />}
          />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
            <Card compact>
              <p className="text-xs font-medium text-ink-muted">Still owed</p>
              <p className="mt-1 font-display text-lg sm:text-2xl font-extrabold tnum truncate text-ink">{thb(owed)}</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {active.length} {active.length === 1 ? 'loan' : 'loans'}
              </p>
            </Card>
            <Card compact>
              <p className="text-xs font-medium text-ink-muted">Each month</p>
              <p className="mt-1 font-display text-lg sm:text-2xl font-extrabold tnum truncate text-ink">{thb(perMonth)}</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {monthsLeft > 0 ? `Installments done in ${monthsLeft} ${monthsLeft === 1 ? 'month' : 'months'}` : 'in payments'}
              </p>
            </Card>
          </div>

          {active.length > 0 && (
            <Card list>
              <ul className="divide-y divide-line">{active.map(row)}</ul>
            </Card>
          )}

          {done.length > 0 && (
            <section className="space-y-2">
              <button
                type="button"
                onClick={() => setShowDone((v) => !v)}
                aria-expanded={showDone}
                className="flex items-center gap-1.5 px-1 text-sm font-semibold text-ink-muted hover:text-ink cursor-pointer"
              >
                Paid off ({done.length})
                <ChevronDownIcon className={`h-4 w-4 transition-transform ${showDone ? 'rotate-180' : ''}`} strokeWidth={2} />
              </button>
              {showDone && (
                <Card list className="opacity-80">
                  <ul className="divide-y divide-line">{done.map(row)}</ul>
                </Card>
              )}
            </section>
          )}
        </>
      )}

      <LoanSheet open={sheet.open} loanId={sheet.id} onClose={() => setSheet({ open: false, id: null })} />
    </div>
  )
}
