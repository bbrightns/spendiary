import { useMemo } from 'react'
import { Card, CardHeader } from '../../components/ui/Card'
import { TextLink } from '../../components/ui/TextLink'
import { useLook } from '../../hooks/useLook'
import { localDateStr, thb } from '../../lib/format'
import { getCategory } from './categories'
import { InsightLines } from './InsightLines'
import { analysisInsights, inPeriod, periodFor, shiftDate, shiftPeriod, spendOf, totalsFor } from './logic'
import { TONES } from './tones'
import { useSpend } from './useSpend'

/** How many categories Home lists; the rest are on Analysis */
const TOP = 3

const daysBetween = (a: string, b: string) => {
  const t = (s: string) => {
    const [y, m, d] = s.split('-').map(Number)
    return new Date(y, m - 1, d).getTime()
  }
  return Math.round((t(b) - t(a)) / 86_400_000)
}

/** A short read of this month: the findings Analysis leads with, and where the money went. */
export function HomeAnalysisCard() {
  const { transactions, settings } = useSpend()
  const mochi = useLook().look === 'mochi'
  const today = localDateStr()
  const period = useMemo(() => periodFor(today, settings.cycle), [today, settings.cycle])
  const inRange = useMemo(() => transactions.filter((t) => inPeriod(period, t.date)), [transactions, period])
  const totals = useMemo(() => totalsFor(inRange), [inRange])

  const insights = useMemo(() => {
    // The previous month up to the same day, so the comparison is like for like (as on Analysis)
    const elapsed = daysBetween(period.start, today)
    const prev = shiftPeriod(period, -1, settings.cycle)
    const prevUpTo = { start: prev.start, end: shiftDate(prev.start, Math.min(elapsed, daysBetween(prev.start, prev.end))) }
    return analysisInsights({
      inRange,
      prevSoFar: transactions.filter((t) => inPeriod(prevUpTo, t.date)),
      elapsedDays: elapsed + 1,
      totalDays: daysBetween(period.start, period.end) + 1,
      current: true,
      budget: settings.monthlyBudget,
    })
  }, [inRange, transactions, period, today, settings.cycle, settings.monthlyBudget])

  const spent = inRange.reduce((s, t) => s + spendOf(t), 0)
  const top = totals.byCategory.slice(0, TOP)

  return (
    <Card>
      <CardHeader
        title="Analysis"
        description={spent > 0 ? `${thb(Math.max(0, spent))} spent this month` : 'This month'}
        action={<TextLink to="/spend/analysis">See all →</TextLink>}
      />
      {top.length === 0 ? (
        <p className="mt-3 text-sm text-ink-muted">No spending this month yet. Once you log some, this shows where it goes.</p>
      ) : (
        <>
          {insights.length > 0 && (
            // Mochi: the findings sit in a soft pink bubble, like a note from a friend
            <div className={mochi ? 'mt-3 rounded-2xl bg-brand-soft px-3.5 py-2.5 text-sm text-ink-soft' : 'mt-3 text-sm text-ink-muted'}>
              <InsightLines insights={insights} rangeName="month" current />
            </div>
          )}
          {mochi ? (
            // Mochi: the top categories as a row of sticker tiles
            <ul className="mt-4 grid grid-cols-3 gap-2.5">
              {top.map(({ categoryId, amount }) => {
                const cat = getCategory(categoryId)
                const Icon = cat?.icon
                const share = totals.expense > 0 ? (amount / totals.expense) * 100 : 0
                return (
                  <li key={categoryId} className="flex min-w-0 flex-col items-center gap-1.5 rounded-2xl border border-line px-2 py-3 text-center">
                    <span className={`cat-sticker grid h-11 w-11 place-items-center rounded-2xl ${TONES[cat?.tone ?? 'slate'].chip}`}>
                      {Icon && <Icon className="h-5 w-5" />}
                    </span>
                    <span className="w-full truncate text-xs font-bold text-ink">{cat?.label ?? 'Other'}</span>
                    <span className="text-xs font-semibold leading-tight text-ink-soft tnum">
                      {thb(amount)}
                      <span className="block text-ink-muted">{Math.round(share)}%</span>
                    </span>
                  </li>
                )
              })}
            </ul>
          ) : (
          <ul className="mt-4 space-y-3">
            {top.map(({ categoryId, amount }) => {
              const cat = getCategory(categoryId)
              const tone = TONES[cat?.tone ?? 'slate']
              const Icon = cat?.icon
              const share = totals.expense > 0 ? (amount / totals.expense) * 100 : 0
              return (
                <li key={categoryId}>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2 font-semibold text-ink">
                      {Icon && (
                        <span className={`cat-sticker grid h-7 w-7 shrink-0 place-items-center rounded-lg ${tone.chip}`}>
                          <Icon className="h-4 w-4" />
                        </span>
                      )}
                      <span className="truncate">{cat?.label ?? 'Other'}</span>
                    </span>
                    <span className="shrink-0 tnum font-bold text-ink">
                      {thb(amount)}
                      <span className="ml-1 text-xs font-semibold text-ink-muted">{Math.round(share)}%</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                    <div className={`progress-candy h-full rounded-full ${tone.bar}`} style={{ width: `${share}%` }} />
                  </div>
                </li>
              )
            })}
          </ul>
          )}
        </>
      )}
    </Card>
  )
}
