import { SparkleIcon } from '../../components/icons'
import { thb } from '../../lib/format'
import { getCategory } from './categories'
import type { Insight } from './logic'
import { SPENT_TONE } from './tones'

/** The top findings in a sentence each, under the page title: what to notice before reading the cards. */
export function InsightLines({ insights, rangeName, current }: { insights: Insight[]; rangeName: string; current: boolean }) {
  const when = `${current ? 'this' : 'that'} ${rangeName}`
  const b = (s: string, tone = 'text-ink') => <b className={`font-semibold tnum ${tone}`}>{s}</b>
  return (
    <ul className="space-y-0.5">
      {insights.map((i) => (
        <li key={i.kind} className="flex items-start gap-1.5">
          <SparkleIcon className="mt-[3px] h-3.5 w-3.5 shrink-0 text-ink-faint" />
          <span>
            {i.kind === 'pace' ? (
              <>
                On pace for {b(thb(i.projected))} {when}
                {i.budget ? (
                  // The budget doesn't cover what was kept outside it
                  i.projected - (i.outside ?? 0) > i.budget ? (
                    <> · {b(`${thb(i.projected - (i.outside ?? 0) - i.budget)} over`, 'text-loss-ink')} your budget</>
                  ) : (
                    <> · within your {thb(i.budget)} budget</>
                  )
                ) : null}
                {i.outside && i.outside > 0 ? <> · includes {thb(i.outside)} kept outside the budget</> : null}
              </>
            ) : i.kind === 'mover' ? (
              <>
                {b(getCategory(i.categoryId)?.label ?? 'Other')} {b(`${thb(Math.abs(i.diff))} ${i.diff > 0 ? 'more' : 'less'}`, i.diff > 0 ? SPENT_TONE.text : 'text-gain-ink')} than last{' '}
                {rangeName} at this point
              </>
            ) : (
              <>
                {b(i.label)} {i.count}× {when} · {thb(i.amount)}
              </>
            )}
          </span>
        </li>
      ))}
    </ul>
  )
}
