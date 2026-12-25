import { Button } from '../../components/ui/Button'
import { useToast } from '../../store/ToastContext'
import { shiftDate } from './logic'
import { openQuickAdd } from './sheetEvents'
import { PiggyStamp } from './StreakArt'
import { addNoSpend, addSkipped } from './streak'
import { useStreak } from './useStreak'

/** Date chips shown before "+N more" */
const CHIP_LIMIT = 10

const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const short = (s: string) => parse(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

/**
 * Home's catch-up question for empty days left behind a logged day. People who log every spend often
 * forget to stamp the days they spent nothing, so instead of breaking the streak the app asks when they
 * come back: one tap marks them all as no-spend days, a date opens Quick add on that day for a forgotten
 * entry, and "Start over" accepts the break. Until then the streak shows as paused, not 0.
 */
export function StreakCatchUp() {
  const { today, pending, paused, settings, updateSettings } = useStreak()
  const { showToast } = useToast()
  if (pending.length === 0) return null

  const one = pending.length === 1
  const yesterday = one && pending[0] === shiftDate(today, -1)
  const title = one ? `Did you spend nothing ${yesterday ? 'yesterday' : `on ${short(pending[0])}`}?` : `Did you spend nothing on these ${pending.length} days?`

  const markAll = () => {
    const before = settings.noSpendDays
    updateSettings({ noSpendDays: addNoSpend(before, pending) })
    showToast(one ? 'Stamped as a no-spend day' : `${pending.length} days stamped as no-spend days`, 'success', {
      label: 'Undo',
      onClick: () => updateSettings({ noSpendDays: before }),
    })
  }
  const startOver = () => {
    const before = settings.streakSkippedDays
    updateSettings({ streakSkippedDays: addSkipped(before, pending, today) })
    showToast('Fresh start. Your stickers stay in the book.', 'info', {
      label: 'Undo',
      onClick: () => updateSettings({ streakSkippedDays: before }),
    })
  }

  return (
    <div className="-mx-1 mb-4 rounded-2xl border border-line bg-surface-muted/60 px-3 py-3" role="group" aria-label="Missed days">
      <div className="flex items-start gap-2.5">
        <PiggyStamp className="mt-0.5 h-6 w-6 shrink-0 text-piggy" />
        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-extrabold text-ink">{title}</p>
          <p className="mt-0.5 text-xs text-ink-muted">
            {`Your ${paused}-day streak is paused, not lost. `}
            {one ? 'Forgot to log something? Tap the day.' : 'Forgot to log something? Tap that day, then stamp the rest.'}
          </p>
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {pending.slice(-CHIP_LIMIT).map((d) => (
          <Button
            key={d}
            size="sm"
            variant="secondary"
            className="tnum"
            onClick={() => openQuickAdd({ date: d, hint: `Logging ${short(d)}` })}
            aria-label={`Log what you spent on ${parse(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`}
          >
            {short(d)}
          </Button>
        ))}
        {pending.length > CHIP_LIMIT && <span className="self-center px-1 text-xs text-ink-muted tnum">+{pending.length - CHIP_LIMIT} earlier</span>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={markAll}>
          {one ? 'Spent nothing' : 'Spent nothing on all'}
        </Button>
        <Button size="sm" variant="ghost" onClick={startOver}>
          Start over
        </Button>
      </div>
    </div>
  )
}

