import { useLayoutEffect, useState, type RefObject } from 'react'

/** Room left beside a revealed chip, so the edge fade doesn't cover it */
const REVEAL_PAD = 28

/**
 * Where a sideways row should scroll so the chip at `left` (`width` wide, both relative to the row's
 * content) is fully in view with `pad` px to spare; undefined when it already is.
 */
export function revealScroll(o: { scroll: number; view: number; left: number; width: number; pad?: number }): number | undefined {
  const pad = o.pad ?? REVEAL_PAD
  if (o.left - pad < o.scroll) return Math.max(0, o.left - pad)
  if (o.left + o.width + pad > o.scroll + o.view) return o.left + o.width + pad - o.view
  return undefined
}

/**
 * A row of chips that scrolls sideways: returns the fade classes for the ends with more to scroll
 * to (`fade-x-start` / `fade-x-end`). With `reveal`, whenever `key` changes the picked chip
 * (`aria-pressed="true"`, a single choice) scrolls into view. `active` off (e.g. while the row wraps
 * for editing) turns both off.
 */
export function useChipScroll(ref: RefObject<HTMLElement | null>, key: string, { active = true, reveal = false } = {}): string {
  const [edges, setEdges] = useState({ start: false, end: false })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !active) return setEdges({ start: false, end: false })
    const read = () => {
      const max = el.scrollWidth - el.clientWidth
      const next = { start: el.scrollLeft > 1, end: el.scrollLeft < max - 1 }
      setEdges((prev) => (prev.start === next.start && prev.end === next.end ? prev : next))
    }
    read()
    el.addEventListener('scroll', read, { passive: true })
    const ro = new ResizeObserver(read)
    ro.observe(el)
    // Chips change width too once a web font (Thai) loads
    for (const child of el.children) ro.observe(child)
    return () => {
      el.removeEventListener('scroll', read)
      ro.disconnect()
    }
  }, [ref, active, key])

  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !active || !reveal) return
    const chip = el.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!chip) return
    const box = el.getBoundingClientRect()
    const r = chip.getBoundingClientRect()
    const to = revealScroll({ scroll: el.scrollLeft, view: el.clientWidth, left: r.left - box.left + el.scrollLeft, width: r.width })
    // Set directly, not scrollIntoView, so the sheet around it never scrolls up or down
    if (to !== undefined) el.scrollLeft = to
  }, [ref, active, reveal, key])

  return `${edges.start ? 'fade-x-start' : ''} ${edges.end ? 'fade-x-end' : ''}`
}

/** Gap between chips in a row (`gap-1.5`) */
const CHIP_GAP = 6

/** How many wrapped lines chips `widths` wide (in order) take in a `view` px wide box */
export function lineCount(widths: number[], view: number, gap = CHIP_GAP): number {
  let lines = 1
  let run = 0
  for (const w of widths) {
    if (run && run + gap + w > view + 1) {
      lines++
      run = w
    } else run += (run ? gap : 0) + w
  }
  return lines
}

/**
 * Which chips (indices, in order) to show when wrapped chips fold to `rows` lines in a `view` px wide
 * box. All of them when they fit with the `add` button after them; otherwise as many as fit in
 * reading order with a `more` chip and the `add` button after them. `keep` (the picked chip) always
 * shows: it takes the last place when it falls past the fold.
 */
export function foldChips(
  widths: number[],
  view: number,
  { rows = 2, more, add, keep, gap = CHIP_GAP }: { rows?: number; more: number; add: number; keep?: number; gap?: number },
): number[] {
  const all = widths.map((_, i) => i)
  if (lineCount([...widths, add], view, gap) <= rows) return all
  const at = keep !== undefined && keep >= 0 && keep < widths.length ? keep : undefined
  for (let n = widths.length - 1; n >= 1; n--) {
    const shown = at !== undefined && at >= n ? [...all.slice(0, n - 1), at] : all.slice(0, n)
    if (lineCount([...shown.map((i) => widths[i]), more, add], view, gap) <= rows) return shown
  }
  return at !== undefined ? [at] : all.slice(0, 1)
}

/**
 * Which chips to show while the wrapped chips inside `view` fold to two lines (see `foldChips`), or
 * undefined while `active` is off. Widths come from a hidden copy in `measure`: one `[data-chip]` per
 * chip, then `[data-more]` and `[data-add]`, so the fold never depends on what it last showed.
 */
export function useChipFold(
  view: RefObject<HTMLElement | null>,
  measure: RefObject<HTMLElement | null>,
  key: string,
  { keep, active = true }: { keep?: number; active?: boolean } = {},
): number[] | undefined {
  // Kept with the `key` it was measured for: right after the chips change, the last fold's indices
  // point into the old list, so it is ignored until it is measured again (before paint)
  const [fold, setFold] = useState<{ key: string; shown: number[] } | undefined>()

  useLayoutEffect(() => {
    const box = view.current
    const copy = measure.current
    if (!box || !copy || !active) return setFold(undefined)
    const read = () => {
      const widths = Array.from(copy.querySelectorAll<HTMLElement>('[data-chip]'), (c) => c.offsetWidth)
      const more = copy.querySelector<HTMLElement>('[data-more]')?.offsetWidth ?? 0
      const add = copy.querySelector<HTMLElement>('[data-add]')?.offsetWidth ?? 0
      const next = foldChips(widths, box.clientWidth, { more, add, keep })
      setFold((prev) => (prev && prev.key === key && prev.shown.join() === next.join() ? prev : { key, shown: next }))
    }
    read()
    const ro = new ResizeObserver(read)
    ro.observe(box)
    // Chips change width once a web font (Thai) loads
    ro.observe(copy)
    return () => ro.disconnect()
  }, [view, measure, key, keep, active])

  return fold && fold.key === key ? fold.shown : undefined
}
