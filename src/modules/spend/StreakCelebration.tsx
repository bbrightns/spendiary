import { useEffect, useRef, useState } from 'react'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { ConfettiBurst } from '../../components/ui/ConfettiBurst'
import { CheckIcon } from '../../components/icons'
import { STORAGE_KEYS } from '../../lib/storageKeys'
import { useToast } from '../../store/ToastContext'
import { shiftDate } from './logic'
import { DayStamp, FlameBuddy, Sticker } from './StreakArt'
import { StickerBook } from './StickerBook'
import { newStickers, nextMilestone, type Milestone } from './streak'
import { useStreak } from './useStreak'

interface Shown {
  length: number
  /** The count rolls up from the day before */
  rollFrom: number
  stickers: Milestone[]
}

const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** The day the popup last showed on this device, so a second entry (or deleting and re-adding) doesn't repeat it */
function lastShown(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEYS.streakShownOn)
  } catch {
    return null
  }
}

function markShown(day: string) {
  try {
    localStorage.setItem(STORAGE_KEYS.streakShownOn, day)
  } catch {
    // Private mode: the popup may show again, which is harmless
  }
}

/**
 * Watches the logging streak app-wide. The first entry of the day pops a celebration (a bobbing flame,
 * the count rolling up, the week's stamps), and a milestone adds its sticker to the book with confetti.
 */
export function StreakCelebration() {
  const { today, logged, streak, best, earned, updateSettings } = useStreak()
  const { toasts, result, dismissToast } = useToast()
  const [shown, setShown] = useState<Shown | null>(null)
  const [count, setCount] = useState(0)
  const [bookOpen, setBookOpen] = useState(false)
  const [confetti, setConfetti] = useState(false)
  // Today's state when last seen: null until the first render, so data already logged on open doesn't celebrate
  const wasToday = useRef<boolean | null>(null)

  useEffect(() => {
    const before = wasToday.current
    wasToday.current = streak.today
    const fresh = newStickers(streak.length, earned)
    if (fresh.length) {
      updateSettings({ streakStickers: { ...earned, ...Object.fromEntries(fresh.map((m) => [m.id, today])) } })
    }
    const firstToday = before === false && streak.today && lastShown() !== today
    if (!firstToday && fresh.length === 0) {
      // Undone while the popup was waiting its turn: nothing left to celebrate
      setShown((s) => (s && streak.length < s.length ? null : s))
      return
    }
    const rollFrom = firstToday ? streak.length - 1 : streak.length
    setShown({ length: streak.length, rollFrom, stickers: fresh })
    setCount(rollFrom)
    setConfetti(fresh.length > 0)
    // Only a change in the streak itself should pop it; `earned` updates as a result
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streak.length, streak.today, today])

  // Wait for a payment's result popup, or a toast with Undo on it, so neither gets covered
  const open = !!shown && !result && !toasts.some((t) => t.action)

  useEffect(() => {
    if (open && streak.today) markShown(today)
  }, [open, streak.today, today])

  // The popup says it better than a plain "saved" toast, which would sit on top of the week's stamps
  useEffect(() => {
    if (open) toasts.forEach((t) => dismissToast(t.id))
  }, [open, toasts, dismissToast])

  // Roll the count up once the popup has risen
  useEffect(() => {
    if (!open || !shown || shown.rollFrom === shown.length) return
    const t = window.setTimeout(() => setCount(shown.length), 550)
    return () => window.clearTimeout(t)
  }, [open, shown])

  const close = () => setShown(null)
  const week = Array.from({ length: 7 }, (_, i) => shiftDate(today, i - 6))
  const next = shown ? nextMilestone(shown.length) : undefined
  const sticker = shown?.stickers[shown.stickers.length - 1]

  const message = !shown
    ? ''
    : sticker
      ? shown.stickers.length > 1
        ? `${shown.stickers.length} new stickers for your book!`
        : `You earned the ${sticker.name} sticker!`
      : shown.length === 1
        ? 'A new streak begins! Log again tomorrow to keep the little flame going.'
        : next
          ? `${next.days - shown.length} more ${next.days - shown.length === 1 ? 'day' : 'days'} to the ${next.name} sticker.`
          : 'Every sticker collected. Keep it glowing.'

  return (
    <>
      <Modal
        open={open}
        onClose={close}
        title={shown ? `${shown.length}-day streak` : 'Streak'}
        titleHidden
        size="sm"
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => { close(); setBookOpen(true) }}>
              Stickers
            </Button>
            <Button data-modal-submit className="flex-[2]" onClick={close}>
              Continue
            </Button>
          </div>
        }
      >
        {shown && (
          <div className="flex flex-col items-center pt-6 text-center">
            <div className="relative">
              <div className="animate-pop">
                <FlameBuddy className="h-32 w-28 animate-flame-bob" />
              </div>
              {sticker && (
                <div className="absolute -right-10 -top-1 animate-stamp" style={{ animationDelay: '700ms' }}>
                  <Sticker milestone={sticker} size="md" />
                </div>
              )}
            </div>

            <p className="mt-2 h-16 overflow-hidden font-display text-6xl font-extrabold leading-none tracking-tight text-flame-ink tnum" aria-live="polite">
              <span key={count} className="inline-block animate-count-up">
                {count}
              </span>
            </p>
            <p className="font-display text-xl font-extrabold text-flame-ink">day streak</p>

            <ol className="mt-5 grid w-full grid-cols-7 gap-1" aria-label="The last 7 days">
              {week.map((d, i) => {
                const on = logged.has(d)
                const isToday = d === today
                return (
                  <li key={d} className="flex flex-col items-center gap-1.5">
                    <span className={`text-2xs font-semibold ${isToday ? 'text-flame-ink' : 'text-ink-muted'}`}>
                      {parse(d).toLocaleDateString('en-GB', { weekday: 'short' }).slice(0, 2)}
                    </span>
                    <span className={`grid h-9 w-9 place-items-center rounded-full ${on ? 'bg-flame-soft' : 'border-2 border-line'}`}>
                      {on && (
                        <span
                          className={`relative grid place-items-center ${isToday ? 'animate-stamp' : ''}`}
                          style={isToday ? { animationDelay: '450ms' } : { animationDelay: `${i * 40}ms` }}
                        >
                          <DayStamp className="h-6 w-6 text-flame" />
                          <CheckIcon className="absolute top-2 h-3 w-3 text-white" strokeWidth={3.4} />
                        </span>
                      )}
                    </span>
                  </li>
                )
              })}
            </ol>

            <p className="mt-5 max-w-[18rem] text-sm text-ink-soft">{message}</p>
            {best > shown.length && <p className="mt-1 text-xs text-ink-muted tnum">Best so far: {best} days</p>}
          </div>
        )}
      </Modal>
      {confetti && open && <ConfettiBurst onDone={() => setConfetti(false)} />}
      <StickerBook open={bookOpen} onClose={() => setBookOpen(false)} streak={streak.length} best={best} today={streak.today} earned={earned} />
    </>
  )
}
