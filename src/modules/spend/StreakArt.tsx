import { Crown, Flame, Gem, Heart, Lock, Rocket, Sprout, Star, type LucideIcon } from 'lucide-react'
import { TONES } from '../../components/tones'
import { ICON_STROKE } from '../../components/appIcon'
import type { Milestone, StickerId } from './streak'

const OUTER = 'M60 6C70 30 104 48 104 88C104 116 84 134 60 134C36 134 16 116 16 88C16 66 30 54 38 40C40 54 46 60 52 62C50 42 52 22 60 6Z'
const CORE = 'M60 56C66 70 86 80 86 100C86 116 74 126 60 126C46 126 34 116 34 100C34 86 50 76 60 56Z'

/**
 * The streak's little flame buddy. `awake` when today is logged; otherwise it dozes (closed eyes),
 * never sad: a missed day is no reason to make anyone feel bad.
 */
export function FlameBuddy({ className = '', awake = true }: { className?: string; awake?: boolean }) {
  return (
    <svg viewBox="0 0 120 140" className={className} aria-hidden="true">
      <path d={OUTER} className="fill-flame-deep" />
      <path d={OUTER} className="fill-flame" transform="translate(60 80) scale(0.9) translate(-60 -76)" />
      <path d={CORE} className="fill-flame-core" />
      {awake ? (
        <>
          <circle cx="50" cy="99" r="5" className="fill-flame-face" />
          <circle cx="70" cy="99" r="5" className="fill-flame-face" />
          <circle cx="51.8" cy="97.2" r="1.7" fill="white" />
          <circle cx="71.8" cy="97.2" r="1.7" fill="white" />
        </>
      ) : (
        <>
          <path d="M45 100q5 4 10 0" fill="none" strokeWidth="2.6" strokeLinecap="round" className="stroke-flame-face" />
          <path d="M65 100q5 4 10 0" fill="none" strokeWidth="2.6" strokeLinecap="round" className="stroke-flame-face" />
        </>
      )}
      <ellipse cx="42" cy="108" rx="5" ry="3" className="fill-flame-cheek" opacity="0.85" />
      <ellipse cx="78" cy="108" rx="5" ry="3" className="fill-flame-cheek" opacity="0.85" />
      <path d="M55 108q5 5 10 0" fill="none" strokeWidth="2.6" strokeLinecap="round" className="stroke-flame-face" />
    </svg>
  )
}

/** A day's stamp on the date strip: a small flame. `className` sets size and colour (fill-current). */
export function DayStamp({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 140" className={className} aria-hidden="true">
      <path d={OUTER} className="fill-current" />
    </svg>
  )
}

const PIGGY =
  'M11 7.2c-4.9 0-8.6 2.9-8.6 6.6 0 2.1 1.1 3.9 2.9 5.1V21a1 1 0 0 0 1 1h1.6a1 1 0 0 0 1-1v-1.1c.7.1 1.4.2 2.1.2s1.4-.1 2.1-.2V21a1 1 0 0 0 1 1h1.6a1 1 0 0 0 1-1v-2.1c1-.7 1.8-1.5 2.3-2.5h1a1.4 1.4 0 0 0 1.4-1.4v-2.6a1.4 1.4 0 0 0-1.4-1.4h-1.1c-.5-.9-1.2-1.7-2-2.3l.5-2.6a.6.6 0 0 0-.8-.6l-2.4 1.1c-.9-.2-1.8-.3-2.8-.3z'

/** A "No spending" day's stamp: a piggy bank with a coin dropping in. `className` sets size and colour (fill-current). */
export function PiggyStamp({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="10.5" cy="3.6" r="2.6" className="fill-current" />
      <path d={PIGGY} className="fill-current" />
      <path d="M2.6 12.6c-1.3-.2-1.9-1.4-1.2-2.2" fill="none" strokeWidth="1.3" strokeLinecap="round" className="stroke-current" />
    </svg>
  )
}

const ICONS: Record<StickerId, LucideIcon> = {
  d3: Sprout,
  d5: Star,
  d10: Flame,
  d15: Heart,
  d20: Rocket,
  d30: Crown,
  d60: Gem,
}

/** A little tilt per sticker, so a row of them looks stuck on by hand */
const TILT: Record<StickerId, string> = {
  d3: '-rotate-6',
  d5: 'rotate-3',
  d10: '-rotate-3',
  d15: 'rotate-6',
  d20: '-rotate-2',
  d30: 'rotate-2',
  d60: '-rotate-6',
}

const SIZE = {
  xs: { box: 'h-5 w-5 p-[2px]', icon: 'h-3 w-3', stroke: 2.4 },
  md: { box: 'h-16 w-16 p-1', icon: 'h-7 w-7', stroke: 2 },
  lg: { box: 'h-24 w-24 p-1.5', icon: 'h-11 w-11', stroke: 1.8 },
}

/** A milestone sticker: a pastel disc with a white die-cut edge. Locked ones are a dashed outline. */
export function Sticker({ milestone, size = 'md', locked = false, className = '' }: { milestone: Milestone; size?: keyof typeof SIZE; locked?: boolean; className?: string }) {
  const s = SIZE[size]
  const Icon = locked ? Lock : ICONS[milestone.id]
  if (locked) {
    return (
      <span className={`grid place-items-center rounded-full border-2 border-dashed border-line-strong text-ink-faint ${s.box} ${className}`}>
        <Icon className={s.icon} strokeWidth={ICON_STROKE} />
      </span>
    )
  }
  return (
    <span className={`inline-block rounded-full bg-surface shadow-[var(--shadow-lift)] ring-1 ring-line ${s.box} ${TILT[milestone.id]} ${className}`}>
      <span className={`grid h-full w-full place-items-center rounded-full ${TONES[milestone.tone].chip}`}>
        <Icon className={s.icon} strokeWidth={s.stroke} />
      </span>
    </span>
  )
}
