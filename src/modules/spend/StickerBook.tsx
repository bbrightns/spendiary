import { useEffect, useRef, useState } from 'react'
import { Modal } from '../../components/ui/Modal'
import { shiftDate } from './logic'
import { FlameBuddy } from './FlameBuddy'
import { Sticker } from './StreakArt'
import { countsAsLogged, milestoneAt, milestonesUpTo, nextMilestone, type FlameMood, type FlameTier, type Milestone } from './streak'
import { useStreak } from './useStreak'

/** Goals shown past the last sticker you have */
const AHEAD = 3
/** The path's drawing: three stickers a row, turning back on itself (px; it's centred in the dialog) */
const PATH_WIDTH = 320
const COLUMNS = [66, 160, 254]
const ROW = 126
const TOP = 50
/** How far a turn's curve is pulled out, and how far out its middle ends up (3/4 of that) */
const TURN = 72
const TURN_MID = TURN * 0.75

const spot = (i: number) => {
  const row = Math.floor(i / 3)
  const col = i % 3
  return { x: COLUMNS[row % 2 ? 2 - col : col], y: TOP + row * ROW }
}

/** The stretch of path from sticker i to the next one */
const stretch = (i: number) => {
  const a = spot(i)
  const b = spot(i + 1)
  if (a.y === b.y) return `M${a.x} ${a.y}L${b.x} ${b.y}`
  const out = a.x > PATH_WIDTH / 2 ? TURN : -TURN
  return `M${a.x} ${a.y}C${a.x + out} ${a.y} ${b.x + out} ${b.y} ${b.x} ${b.y}`
}

/** Halfway between the last sticker reached and the next one, where the flame stands */
const standing = (reached: number) => {
  if (reached === 0) return { x: 14, y: TOP }
  const a = spot(reached - 1)
  const b = spot(reached)
  if (a.y === b.y) return { x: (a.x + b.x) / 2, y: a.y }
  return { x: a.x + (a.x > PATH_WIDTH / 2 ? TURN_MID : -TURN_MID), y: (a.y + b.y) / 2 }
}

const plural = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`

const MOOD_LINE: Record<FlameMood, string> = {
  asleep: 'Napping until you log today',
  awake: 'Logged today, burning bright',
  excited: 'So close to the next sticker',
}

/** Streak stickers as a path without an end: the ones you have, the next goals, and the flame where you are. */
export function StickerBook({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Sticker book" description="Stickers stay yours, even if a streak ends." size="sm">
      <Book />
    </Modal>
  )
}

function Book() {
  const { logged, streak, best, history, earned, tier, mood, paused, transactions } = useStreak()
  // A paused streak isn't lost yet, so its goal still stands
  const length = paused > 0 ? paused : streak.length
  const goal = nextMilestone(length)
  const own = milestonesUpTo(best)
  const reached = milestonesUpTo(length).length
  const [picked, setPicked] = useState<Milestone>(own[own.length - 1] ?? goal)

  const detail = () => {
    if (picked.days > best) return `${plural(picked.days)} in a row · ${picked.days - length} to go`
    const on = history[picked.id] ?? earned[picked.id]
    if (!on) return `${plural(picked.days)} in a row`
    const [y, m, d] = on.split('-').map(Number)
    const date = new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    if (!history[picked.id]) return `Earned ${date}`
    const from = shiftDate(on, 1 - picked.days)
    const entries = transactions.filter((t) => countsAsLogged(t) && t.date >= from && t.date <= on).length
    return `Earned ${date} · ${entries} ${entries === 1 ? 'entry' : 'entries'} on the way`
  }

  return (
    <div data-flame={tier} className="space-y-3 pt-4">
      <div className="flex items-center gap-4">
        <FlameBuddy tier={tier} mood={mood} tappable className="h-[84px] w-[72px] shrink-0" />
        <div className="min-w-0">
          <p className="font-display text-3xl font-extrabold leading-tight text-flame-ink tnum">
            {length} <span className="text-base">{length === 1 ? 'day' : 'days'} in a row</span>
          </p>
          <p className="text-xs text-ink-muted">
            {paused > 0 ? 'Paused, not lost' : length === 0 && !logged.size ? 'Log anything to light the flame' : MOOD_LINE[mood]}{best > 0 && <span className="tnum"> · Best {best}</span>}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-4 rounded-2xl bg-flame-soft p-3">
        <div className="relative grid h-28 w-28 shrink-0 place-items-center">
          <svg viewBox="0 0 128 128" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="64" cy="64" r="58" fill="none" className="stroke-line-strong" strokeWidth="9" />
            {length > 0 && (
              <circle cx="64" cy="64" r="58" fill="none" className="stroke-flame" strokeWidth="9" strokeLinecap="round" pathLength={100} strokeDasharray={`${(length / goal.days) * 100} 100`} />
            )}
          </svg>
          <Sticker milestone={goal} size="lg" shine className="scale-[0.82]" />
        </div>
        <div className="min-w-0">
          <p className="text-xs text-ink-muted">Next goal</p>
          <p className="font-display text-xl font-extrabold leading-tight text-ink">{goal.name}</p>
          <p className="mt-1 text-sm font-bold text-flame-ink tnum">{plural(goal.days - length)} to go</p>
          <p className="text-xs text-ink-muted tnum">
            {length} / {goal.days} days{goal.days <= best ? ' · you have this one' : ''}
          </p>
        </div>
      </div>

      <Path own={own.length} reached={reached} tier={tier} mood={mood} picked={picked} onPick={setPicked} />

      <div className="rounded-2xl bg-surface-muted px-4 py-3" aria-live="polite">
        <p className="text-sm font-semibold text-ink">{picked.name}</p>
        <p className="text-xs text-ink-muted tnum">{detail()}</p>
      </div>
      <p className="text-center text-xs text-ink-muted">A day counts when you log anything, or mark it as a no-spend day.</p>
    </div>
  )
}

function Path({ own, reached, tier, mood, picked, onPick }: { own: number; reached: number; tier: FlameTier; mood: FlameMood; picked: Milestone; onPick: (m: Milestone) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const total = Math.max(own, reached) + AHEAD
  const height = Math.ceil(total / 3) * ROW + 56
  const here = standing(reached)

  // Open on where you are, not on the first sticker
  useEffect(() => {
    if (box.current) box.current.scrollTop = here.y - box.current.clientHeight / 2
  }, [here.y])

  return (
    <div ref={box} className="-mx-3 max-h-[300px] overflow-y-auto overflow-x-hidden [mask-image:linear-gradient(transparent,black_16px,black_88%,transparent)]">
      <div className="relative mx-auto" style={{ width: PATH_WIDTH, height }}>
        <svg width={PATH_WIDTH} height={height} className="absolute inset-0" aria-hidden="true">
          {Array.from({ length: total - 1 }, (_, i) => {
            const done = i < reached - 1
            return (
              <path
                key={i}
                d={stretch(i)}
                fill="none"
                strokeLinecap="round"
                className={done ? 'stroke-flame' : 'stroke-line-strong'}
                strokeWidth={done ? 9 : 6}
                strokeDasharray={done ? undefined : '1 13'}
              />
            )
          })}
        </svg>
        <ol>
          {Array.from({ length: total }, (_, i) => {
            const m = milestoneAt(i)
            const has = i < own
            const { x, y } = spot(i)
            return (
              <li key={m.id} className="absolute w-[88px] -translate-x-1/2" style={{ left: x, top: y - 32 }}>
                <button
                  type="button"
                  onClick={() => onPick(m)}
                  aria-pressed={picked.id === m.id}
                  aria-label={`${m.name}, ${m.days} days, ${has ? 'earned' : 'not earned yet'}`}
                  className="flex w-full cursor-pointer flex-col items-center rounded-xl text-center"
                >
                  <Sticker milestone={m} locked={!has} shine={has && i === own - 1} />
                  <span className={`mt-1.5 text-xs font-semibold leading-tight ${has ? 'text-ink' : 'text-ink-faint'}`}>{m.name}</span>
                  <span className="text-2xs text-ink-muted tnum">{m.days} days</span>
                </button>
              </li>
            )
          })}
        </ol>
        <span className="pointer-events-none absolute" style={{ left: here.x - 13, top: here.y - 26 }}>
          <FlameBuddy tier={tier} mood={mood} className="h-[31px] w-[26px]" />
        </span>
        <p className="absolute inset-x-0 bottom-3 text-center text-xs text-ink-muted">The path keeps going</p>
      </div>
    </div>
  )
}
