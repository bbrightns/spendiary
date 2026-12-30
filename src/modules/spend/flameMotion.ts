/**
 * Keeps the flame buddy alive: the three layers of fire waver out of step, sparks drift up, and the
 * eyes blink and wander. It writes straight to the SVG's attributes, so React doesn't re-render per
 * frame. One loop drives every flame on screen; flames out of view are skipped, and nothing moves
 * under prefers-reduced-motion (the drawing itself is a complete still picture).
 */
import type { FlameMood } from './streak'

export const FLAME_OUTER = 'M60 6C70 30 104 48 104 88C104 116 84 134 60 134C36 134 16 116 16 88C16 66 30 54 38 40C40 54 46 60 52 62C50 42 52 22 60 6Z'
export const FLAME_CORE = 'M60 56C66 70 86 80 86 100C86 116 74 126 60 126C46 126 34 116 34 100C34 86 50 76 60 56Z'

/** Small flames skip every other frame: nobody sees the difference, the battery does */
const SMALL_PX = 60
const SMALL_STEP = 1 / 31
/** The rainbow slides one full repeat of its gradient (its length along y) */
const RAINBOW_REPEAT = 160

export const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Bend a path: the higher a point, the more it sways, in a wave that travels upwards */
function waver(path: string, t: number, amount: number, phase: number, flare: number): string {
  return path.replace(/([\d.]+) ([\d.]+)/g, (_, xs: string, ys: string) => {
    const x = Number(xs)
    const y = Number(ys)
    const h = Math.max(0, (130 - y) / 124)
    const nx = x + (Math.sin(y * 0.055 + t * 5 + phase) * 8 + Math.sin(y * 0.11 + t * 8.3 + phase * 2) * 3.5) * amount * h ** 1.5
    const ny = y + Math.sin(t * 6.4 + x * 0.09 + phase) * 4 * amount * h - (130 - y) * flare * 0.22 * h
    return `${nx.toFixed(1)} ${ny.toFixed(1)}`
  })
}

interface Flame {
  visible: boolean
  frame: (t: number, dt: number) => void
  wait: number
  small: () => boolean
}

const flames = new Set<Flame>()
let raf = 0
let last = 0

function tick(now: number) {
  const t = now / 1000
  const dt = Math.min(0.05, Math.max(0, t - last))
  last = t
  for (const f of flames) {
    if (!f.visible) continue
    f.wait += dt
    if (f.small() && f.wait < SMALL_STEP) continue
    f.frame(t, Math.min(0.05, f.wait))
    f.wait = 0
  }
  raf = flames.size > 0 ? requestAnimationFrame(tick) : 0
}

export interface FlameControl {
  setMood: (mood: FlameMood) => void
  /** Flare up for a moment */
  flare: () => void
  /** Squash and jump */
  hop: () => void
  stop: () => void
}

const STILL: FlameControl = { setMood: () => {}, flare: () => {}, hop: () => {}, stop: () => {} }

export function startFlame(svg: SVGSVGElement, firstMood: FlameMood): FlameControl {
  if (reducedMotion()) return STILL
  const all = (part: string) => [...svg.querySelectorAll<SVGElement>(`[data-part="${part}"]`)]
  const [body] = all('body')
  const layers = all('layer')
  const sparks = all('spark')
  const phase = Math.random() * 9
  let mood = firstMood
  let energy = firstMood === 'asleep' ? 0.3 : 1
  let flare = 0
  let look = [0, 0]
  let aim = [0, 0]
  let nextLook = 1.5
  let nextBlink = 1.2
  let blink = 0

  const frame = (t: number, dt: number) => {
    const asleep = mood === 'asleep'
    const excited = mood === 'excited'
    energy += ((asleep ? 0.3 : excited ? 1.45 : 1) - energy) * Math.min(1, dt * 3)
    flare *= Math.exp(-dt * 1.9)
    const lt = phase + t * (asleep ? 0.45 : 1)
    const amount = energy + flare
    layers[0]?.setAttribute('d', waver(FLAME_OUTER, lt, amount, 0, flare))
    layers[1]?.setAttribute('d', waver(FLAME_OUTER, lt, amount * 1.1, 1.7, flare))
    layers[2]?.setAttribute('d', waver(FLAME_CORE, lt, amount * 0.9, 3.1, flare))

    // Slow breaths asleep, a bounce when excited
    const beat = Math.abs(Math.sin(t * 6))
    const sy = asleep ? 0.86 + Math.sin(t * 1.7) * 0.015 : 1 + (excited ? beat * 0.03 : Math.sin(t * 2.6) * 0.012)
    const sx = Math.min(1.02, 2 - sy)
    body?.setAttribute('transform', `translate(60 ${134 - (excited ? beat * 7 : 0)}) scale(${sx} ${sy}) translate(-60 -134)`)

    const lively = excited || flare > 0.2
    sparks.forEach((s, i) => {
      const q = (t * (0.35 + i * 0.05) + i * 0.37) % 1
      s.setAttribute('cx', String(60 + Math.sin(i * 2.4 + q * 4) * (20 + i * 4)))
      s.setAttribute('cy', String(78 - q * (100 + flare * 40)))
      s.setAttribute('opacity', String(asleep ? 0 : Math.sin(q * Math.PI) * (lively ? 1 : i < 4 ? 0.8 : 0)))
    })

    all('snore').forEach((z, i) => {
      const q = (t * 0.32 + i * 0.5) % 1
      z.setAttribute('x', String(84 + q * 22))
      z.setAttribute('y', String(72 - q * 46))
      z.setAttribute('font-size', String(13 + q * 13))
      z.setAttribute('opacity', String(Math.sin(q * Math.PI)))
    })

    const [eyes] = all('eyes')
    if (eyes) {
      if ((nextLook -= dt) < 0) {
        aim = Math.random() < 0.35 ? [0, 0] : [(Math.random() - 0.5) * 7, (Math.random() - 0.6) * 4]
        nextLook = 1 + Math.random() * 2.5
      }
      if ((nextBlink -= dt) < 0) {
        blink = 1
        nextBlink = Math.random() < 0.2 ? 0.3 : 2 + Math.random() * 3
      }
      blink = Math.max(0, blink - dt * 6)
      look = look.map((v, i) => v + (aim[i] - v) * Math.min(1, dt * 9))
      eyes.setAttribute('transform', `translate(${look[0]} ${98 + look[1]}) scale(1 ${1 - Math.sin(blink * Math.PI) * 0.92}) translate(0 -98)`)
    }

    for (const g of all('rainbow')) g.setAttribute('gradientTransform', `translate(0 ${-((t * 30) % RAINBOW_REPEAT)})`)
  }

  const flame: Flame = { visible: true, frame, wait: 0, small: () => svg.clientWidth < SMALL_PX }
  const seen = new IntersectionObserver(([e]) => {
    flame.visible = e.isIntersecting
  })
  seen.observe(svg)
  flames.add(flame)
  if (!raf) raf = requestAnimationFrame(tick)

  return {
    setMood: (m) => {
      mood = m
    },
    flare: () => {
      flare = 1.1
    },
    hop: () => {
      flare = 1.1
      svg.animate(
        [
          { transform: 'none' },
          { transform: 'scale(1.14, 0.8)', offset: 0.15 },
          { transform: 'translateY(-14%) scale(0.92, 1.12) rotate(-7deg)', offset: 0.45 },
          { transform: 'scale(1.1, 0.88)', offset: 0.75 },
          { transform: 'none' },
        ],
        { duration: 680, easing: 'ease-out' },
      )
    },
    stop: () => {
      seen.disconnect()
      flames.delete(flame)
    },
  }
}
