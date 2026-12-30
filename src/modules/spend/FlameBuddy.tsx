import { useEffect, useId, useRef } from 'react'
import { FLAME_CORE, FLAME_OUTER, startFlame, type FlameControl } from './flameMotion'
import type { FlameMood, FlameTier } from './streak'

const BANDS = [1, 2, 3, 4, 5, 6, 1]
const LINE = { fill: 'none', strokeWidth: 2.8, strokeLinecap: 'round', className: 'stroke-flame-face' } as const

/**
 * The streak's little flame. Its colour is the best streak's (`tier`) and its face is today's (`mood`):
 * asleep and grey until today is logged, awake after, bouncing when a goal is close. Never sad: a
 * missed day is no reason to make anyone feel bad. `tappable` makes it a button that hops.
 */
export function FlameBuddy({ tier, mood, className = '', tappable = false }: { tier: FlameTier; mood: FlameMood; className?: string; tappable?: boolean }) {
  const svg = useRef<SVGSVGElement>(null)
  const control = useRef<FlameControl | null>(null)
  const shownMood = useRef(mood)
  const id = useId().replace(/:/g, '')

  useEffect(() => {
    if (!svg.current) return
    const c = startFlame(svg.current, shownMood.current)
    control.current = c
    return () => c.stop()
  }, [])

  useEffect(() => {
    // Waking up is a small event: the fire flares as its colour comes back
    if (shownMood.current === 'asleep' && mood !== 'asleep') control.current?.flare()
    shownMood.current = mood
    control.current?.setMood(mood)
  }, [mood])

  const rainbow = tier === 'rainbow'
  const excited = mood === 'excited'
  const drawing = (
    <svg ref={svg} viewBox="0 0 120 140" data-flame={tier} data-mood={mood} className={`flame-buddy ${tappable ? 'h-full w-full' : className}`} aria-hidden="true">
      <defs>
        {rainbow ? (
          <>
            {[`${id}a`, `${id}b`].map((g, n) => (
              <linearGradient key={g} id={g} data-part="rainbow" gradientUnits="userSpaceOnUse" x1="0" y1={n * 24} x2="0" y2={n * 24 + 160} spreadMethod="repeat">
                {BANDS.map((b, i) => (
                  <stop key={i} offset={i / 6} style={{ stopColor: `var(--flame-band-${b})` }} />
                ))}
              </linearGradient>
            ))}
          </>
        ) : (
          <>
            <linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1">
              <stop style={{ stopColor: 'var(--color-flame)' }} />
              <stop offset="0.6" style={{ stopColor: 'var(--color-flame-deep)' }} />
            </linearGradient>
            <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1">
              <stop style={{ stopColor: 'var(--color-flame-core)' }} />
              <stop offset="0.45" style={{ stopColor: 'var(--color-flame)' }} />
            </linearGradient>
          </>
        )}
      </defs>
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <circle
          key={i}
          data-part="spark"
          r={2 + (i % 3)}
          opacity="0"
          style={{ fill: rainbow ? `var(--flame-band-${(i % 6) + 1})` : i % 2 ? 'var(--color-flame)' : 'var(--color-flame-core)' }}
        />
      ))}
      <g data-part="body">
        <path data-part="layer" d={FLAME_OUTER} fill={`url(#${id}a)`} />
        <path data-part="layer" d={FLAME_OUTER} fill={`url(#${id}b)`} transform="translate(60 126) scale(0.8 0.76) translate(-60 -126)" />
        <path data-part="layer" d={FLAME_CORE} className="fill-flame-core" />
        {mood === 'asleep' ? (
          <>
            <path d="M44 99q6 5 12 0M64 99q6 5 12 0" {...LINE} />
            <ellipse cx="60" cy="110" rx="3" ry="2.4" className="fill-flame-face" />
            {[0, 1].map((i) => (
              <text key={i} data-part="snore" x={88 + i * 12} y={60 - i * 20} fontSize={15 + i * 5} className="fill-flame font-display font-extrabold">
                z
              </text>
            ))}
          </>
        ) : (
          <>
            <g data-part="eyes">
              {[50, 70].map((x) => (
                <g key={x}>
                  <circle cx={x} cy="98" r={excited ? 6.6 : 5.4} className="fill-flame-face" />
                  <circle cx={x + 1.9} cy="96" r={excited ? 2.6 : 1.9} fill="white" />
                  <circle cx={x - 1.8} cy="100.4" r="1" fill="white" />
                </g>
              ))}
            </g>
            {excited ? <path d="M53 107h14q-1 9-7 9t-7-9Z" className="fill-flame-face" /> : <path d="M54 108q6 6 12 0" {...LINE} />}
          </>
        )}
        <ellipse cx="40" cy="108" rx="5" ry="3" className="fill-flame-cheek" opacity="0.85" />
        <ellipse cx="80" cy="108" rx="5" ry="3" className="fill-flame-cheek" opacity="0.85" />
      </g>
    </svg>
  )
  if (!tappable) return drawing
  return (
    <button type="button" className={`block cursor-pointer rounded-3xl ${className}`} onClick={() => control.current?.hop()} aria-label="Poke the flame">
      {drawing}
    </button>
  )
}
