import { useId } from 'react'
import {
  Anchor,
  Cake,
  CalendarCheck,
  Compass,
  Crown,
  Diamond,
  Flame,
  Gem,
  Heart,
  Mountain,
  Orbit,
  Rocket,
  Sprout,
  Star,
  Sunrise,
  TreePine,
  Trophy,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { FLAME_OUTER } from './flameMotion'
import type { Material, Milestone } from './streak'

/** A day's stamp on the date strip: a small flame. `className` sets size and colour (fill-current). */
export function DayStamp({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 140" className={className} aria-hidden="true">
      <path d={FLAME_OUTER} className="fill-current" />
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

const ICONS: Record<string, LucideIcon> = {
  d2: Zap,
  d3: Sprout,
  d5: Star,
  d7: CalendarCheck,
  d10: Flame,
  d15: Heart,
  d20: Rocket,
  d30: Crown,
  d45: Anchor,
  d60: Gem,
  d80: Mountain,
  d100: Trophy,
  d150: TreePine,
  d200: Compass,
  d250: Orbit,
  d300: Sunrise,
  d365: Cake,
}

/** A twelve-point seal */
const SEAL = Array.from({ length: 24 }, (_, i) => {
  const a = (Math.PI * i) / 12 - Math.PI / 2
  const r = i % 2 ? 42 : 49
  return `${(50 + r * Math.cos(a)).toFixed(1)} ${(50 + r * Math.sin(a)).toFixed(1)}`
}).join('L')

/** Each material has its own outline, so rank shows even in grey */
const SHAPE: Record<Material, string> = {
  enamel: 'M50 6A44 44 0 1 1 50 94A44 44 0 1 1 50 6Z',
  bronze: 'M50 4C62 12 76 14 90 14V50C90 74 72 88 50 97C28 88 10 74 10 50V14C24 14 38 12 50 4Z',
  silver: 'M50 5L90 27V73L50 95L10 73V27Z',
  gold: `M${SEAL}Z`,
  crystal: 'M30 5H70L95 34L86 72L50 97L14 72L5 34Z',
}

/** Light catching the crystal's cut faces */
const FACETS = [
  { d: 'M30 5L50 34H5Z', o: 0.28 },
  { d: 'M70 5L50 34H95Z', o: 0.14 },
  { d: 'M5 34H50L14 72Z', o: 0.1 },
  { d: 'M95 34H50L86 72Z', o: 0.22 },
  { d: 'M50 97L14 72L50 34Z', o: 0.06 },
]

const SIZE = { xs: 'h-[22px] w-[22px]', sm: 'h-7 w-7', md: 'h-16 w-16', lg: 'h-[92px] w-[92px]' }

/**
 * A milestone sticker: the days it takes, big, on a rim whose metal and outline show how far that is.
 * Locked ones are the same outline, empty, with the number to reach. The small sizes drop the icon.
 */
export function Sticker({
  milestone: m,
  size = 'md',
  locked = false,
  shine = false,
  className = '',
}: {
  milestone: Milestone
  size?: keyof typeof SIZE
  locked?: boolean
  /** A glint sweeps over it now and then */
  shine?: boolean
  className?: string
}) {
  const id = useId().replace(/:/g, '')
  const shape = SHAPE[m.material]
  const small = size === 'xs' || size === 'sm'
  const digits = String(m.days).length
  const Icon = ICONS[m.id] ?? Diamond
  const fontSize = small ? [46, 46, 34, 27][digits - 1] : [33, 33, 27, 22][digits - 1]
  const number = { x: 50, textAnchor: 'middle', fontSize: fontSize ?? 20, className: 'font-display font-extrabold' } as const

  if (locked) {
    return (
      <svg viewBox="0 0 100 100" className={`shrink-0 ${SIZE[size]} ${className}`} aria-hidden="true">
        <path d={shape} className="fill-surface-muted stroke-line-strong" strokeWidth="3" strokeLinejoin="round" strokeDasharray="7 5" />
        <text {...number} y="60" className={`${number.className} fill-ink-faint`}>
          {m.days}
        </text>
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 100 100" className={`shrink-0 overflow-visible badge-${m.material} badge-face-${m.tone} ${SIZE[size]} ${className}`} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="1" y2="1">
          <stop style={{ stopColor: 'var(--badge-hi)' }} />
          <stop offset="0.5" style={{ stopColor: 'var(--badge-mid)' }} />
          <stop offset="0.62" style={{ stopColor: 'var(--badge-hi)' }} />
          <stop offset="1" style={{ stopColor: 'var(--badge-low)' }} />
        </linearGradient>
        <radialGradient id={`${id}f`} cx="0.35" cy="0.2" r="1">
          <stop style={{ stopColor: 'color-mix(in srgb, var(--badge-face) 78%, white)' }} />
          <stop offset="0.5" style={{ stopColor: 'var(--badge-face)' }} />
          <stop offset="1" style={{ stopColor: 'color-mix(in srgb, var(--badge-face) 68%, black)' }} />
        </radialGradient>
        <clipPath id={`${id}c`}>
          <path d={shape} />
        </clipPath>
      </defs>
      <path d={shape} transform="translate(0 4)" style={{ fill: 'var(--badge-edge)' }} />
      <path d={shape} fill={`url(#${id}m)`} />
      <g transform="translate(50 50) scale(0.84) translate(-50 -50)">
        <path d={shape} fill={`url(#${id}f)`} />
        {m.material === 'crystal' && FACETS.map((f) => <path key={f.d} d={f.d} fill="white" opacity={f.o} />)}
      </g>
      {!small && <Icon x={38.5} y={17} width={23} height={23} color="white" strokeWidth={2.4} />}
      <text {...number} y={small ? 50 + number.fontSize * 0.36 : 70} fill="white" stroke="black" strokeOpacity="0.2" strokeWidth="3" paintOrder="stroke">
        {m.days}
      </text>
      {shine && (
        <g clipPath={`url(#${id}c)`} className="motion-reduce:hidden">
          <rect className="badge-shine" y="-10" width="22" height="120" fill="white" opacity="0.42" />
        </g>
      )}
    </svg>
  )
}
