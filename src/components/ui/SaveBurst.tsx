import { useEffect, useState, type CSSProperties } from 'react'
import { isMochi } from '../../hooks/useLook'

import { SAVE_BURST_EVENT } from './saveBurstEvent'

const DURATION_MS = 1400

/** Where each piece flies to, relative to the + button in the bottom-right corner */
const BITS: { dx: number; dy: number; rot: number; delay: number; size: number; coin?: boolean }[] = [
  { dx: -40, dy: -190, rot: -20, delay: 0, size: 28 },
  { dx: -120, dy: -140, rot: 15, delay: 50, size: 26, coin: true },
  { dx: -180, dy: -230, rot: -10, delay: 100, size: 22 },
  { dx: -20, dy: -280, rot: 25, delay: 120, size: 22, coin: true },
  { dx: -230, dy: -130, rot: 10, delay: 160, size: 20 },
  { dx: -95, dy: -310, rot: -25, delay: 200, size: 24 },
  { dx: -260, dy: -270, rot: 20, delay: 220, size: 20, coin: true },
  { dx: -150, dy: -70, rot: -15, delay: 260, size: 18 },
]

const HEART = 'M12 21s-7.5-4.6-9.5-9.3C1.2 8.4 3.3 4.5 7 4.5c2.1 0 3.6 1.2 5 3 1.4-1.8 2.9-3 5-3 3.7 0 5.8 3.9 4.5 7.2C19.5 16.4 12 21 12 21z'

/** Mounted once (Layout). Plays nothing in Classic, or when the user prefers reduced motion. */
export function SaveBurst() {
  const [run, setRun] = useState(0)

  useEffect(() => {
    const onSaved = () => {
      if (!isMochi()) return
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
      setRun((n) => n + 1)
    }
    window.addEventListener(SAVE_BURST_EVENT, onSaved)
    return () => window.removeEventListener(SAVE_BURST_EVENT, onSaved)
  }, [])

  useEffect(() => {
    if (!run) return
    const t = window.setTimeout(() => setRun(0), DURATION_MS)
    return () => window.clearTimeout(t)
  }, [run])

  if (!run) return null
  return (
    <div key={run} aria-hidden className="pointer-events-none fixed inset-0 z-[70] overflow-hidden">
      <div className="absolute bottom-[calc(env(safe-area-inset-bottom)+3.5rem)] right-10 lg:bottom-1/3 lg:right-1/2">
        {BITS.map((b, i) => (
          <span
            key={i}
            className="mochi-burst-bit"
            style={{ '--dx': `${b.dx}px`, '--dy': `${b.dy}px`, '--rot': `${b.rot}deg`, animationDelay: `${b.delay}ms` } as CSSProperties}
          >
            {b.coin ? (
              <svg width={b.size} height={b.size} viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="10" strokeWidth="2" className="fill-burst-coin stroke-burst-coin-edge" />
                <text x="12" y="16.5" textAnchor="middle" fontSize="12" fontWeight="900" className="fill-burst-coin-ink">
                  ฿
                </text>
              </svg>
            ) : (
              <svg width={b.size} height={b.size} viewBox="0 0 24 24">
                <path d={HEART} className="fill-burst-heart" />
              </svg>
            )}
          </span>
        ))}
      </div>
      <div className="mochi-burst-note absolute left-1/2 top-[42%] whitespace-nowrap rounded-full border-2 border-line bg-surface px-5 py-2.5 font-display text-base font-black text-link shadow-[var(--shadow-lift)]">
        Saved! Nice one
      </div>
    </div>
  )
}
