import { useEffect, useRef, useState } from 'react'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { ConfettiBurst } from '../../components/ui/ConfettiBurst'
import { CheckIcon } from '../../components/icons'
import { useToast } from '../../store/ToastContext'
import { shiftDate } from './logic'
import { FlameBuddy } from './FlameBuddy'
import { DayStamp, PiggyStamp, Sticker } from './StreakArt'
import { StickerBook } from './StickerBook'
import { flameTier, newStickers, nextMilestone, type FlameTier, type Milestone } from './streak'
import { useStreak } from './useStreak'

interface Shown {
  length: number
  /** The count rolls up from the day before */
  rollFrom: number
  stickers: Milestone[]
  /** The flame's new colour, when one of these stickers brought it */
  newTier?: FlameTier
}

const NEW_COLOUR: Record<FlameTier, string> = {
  orange: '',
  gold: 'Your flame turned gold.',
  magenta: 'Your flame turned magenta.',
  blue: 'Your flame turned blue.',
  rainbow: 'Your flame turned rainbow.',
}

const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/**
 * Watches the logging streak app-wide. Only a day that earns a sticker pops a celebration (a bobbing
 * flame, the count rolling up, the week's stamps, the new sticker and confetti); an ordinary day's
 * stamp shows quietly on the Home date strip, so the popup stays a treat. Stickers for streaks from
 * before (new ones added to the ladder, or an old run joined up) go into the book dated, without a popup.
 */
export function StreakCelebration() {
  const { today, logged, noSpend, streak, best, history, tier, earned, updateSettings } = useStreak()
  const { toasts, result, dismissToast } = useToast()
  const [shown, setShown] = useState<Shown | null>(null)
  const [count, setCount] = useState(0)
  const [bookOpen, setBookOpen] = useState(false)
  const [confetti, setConfetti] = useState(false)
  // Today's state when last seen: null until the first render, so the count only rolls up for an entry made just now
  const seen = useRef<{ today: boolean; length: number } | null>(null)

  useEffect(() => {
    const before = seen.current
    seen.current = streak
    const missing = newStickers(best, earned)
    if (missing.length > 0) {
      updateSettings({ streakStickers: { ...earned, ...Object.fromEntries(missing.map((m) => [m.id, history[m.id] ?? today])) } })
    }
    // Worth a popup only when this streak just earned it: today, or by an answer that joined the days up
    const grew = !!before && streak.length > before.length
    const fresh = missing.filter((m) => m.days <= streak.length && (grew || history[m.id] === today))
    if (fresh.length === 0) {
      // Undone while the popup was waiting its turn: nothing left to celebrate
      setShown((s) => (s && streak.length < s.length ? null : s))
      return
    }
    // Logged just now: roll the count up from yesterday's
    const rollFrom = before?.today === false && streak.today ? streak.length - 1 : streak.length
    const last = fresh[fresh.length - 1].days
    const newTier = flameTier(last) !== flameTier(fresh[0].days - 1) ? flameTier(last) : undefined
    setShown({ length: streak.length, rollFrom, stickers: fresh, newTier })
    setCount(rollFrom)
    setConfetti(true)
    // Only a change in the streak itself should pop it; `earned` and `history` move with it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streak.length, streak.today, best, today])

  // Wait for a payment's result popup, or a toast with Undo on it, so neither gets covered
  const open = !!shown && !result && !toasts.some((t) => t.action)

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
    : `${shown.stickers.length > 1 ? `${shown.stickers.length} new stickers for your book!` : `You earned the ${sticker?.name} sticker!`}${shown.newTier ? ` ${NEW_COLOUR[shown.newTier]}` : ''}${next ? ` Next up: ${next.name} at ${next.days} days.` : ''}`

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
          <div data-flame={tier} className="flex flex-col items-center pt-6 text-center">
            <div className="relative">
              <div className="animate-pop">
                <FlameBuddy tier={tier} mood="excited" tappable className="h-32 w-28" />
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
                const piggy = noSpend.has(d)
                const isToday = d === today
                return (
                  <li key={d} className="flex flex-col items-center gap-1.5">
                    <span className={`text-2xs font-semibold ${isToday ? 'text-flame-ink' : 'text-ink-muted'}`}>
                      {parse(d).toLocaleDateString('en-GB', { weekday: 'short' }).slice(0, 2)}
                    </span>
                    <span className={`grid h-9 w-9 place-items-center rounded-full ${on ? (piggy ? 'bg-piggy-soft' : 'bg-flame-soft') : 'border-2 border-line'}`}>
                      {on && (
                        <span
                          className={`relative grid place-items-center ${isToday ? 'animate-stamp' : ''}`}
                          style={isToday ? { animationDelay: '450ms' } : { animationDelay: `${i * 40}ms` }}
                        >
                          {piggy ? (
                            <PiggyStamp className="h-6 w-6 text-piggy" />
                          ) : (
                            <>
                              <DayStamp className="h-6 w-6 text-flame" />
                              <CheckIcon className="absolute top-2 h-3 w-3 text-white" strokeWidth={3.4} />
                            </>
                          )}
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
      <StickerBook open={bookOpen} onClose={() => setBookOpen(false)} />
    </>
  )
}
