import { describe, expect, it } from 'vitest'
import { foldChips, lineCount, revealScroll } from './chipScroll'

describe('revealScroll', () => {
  const base = { view: 200, width: 60, pad: 20 }
  it('leaves a chip already in view alone', () => {
    expect(revealScroll({ ...base, scroll: 0, left: 50 })).toBeUndefined()
  })
  it('scrolls right to a chip past the end, with room for the fade', () => {
    expect(revealScroll({ ...base, scroll: 0, left: 300 })).toBe(180)
  })
  it('scrolls back to a chip before the start, never below 0', () => {
    expect(revealScroll({ ...base, scroll: 300, left: 100 })).toBe(80)
    expect(revealScroll({ ...base, scroll: 300, left: 10 })).toBe(0)
  })
})

describe('foldChips', () => {
  const o = { more: 50, add: 30 }
  it('shows every chip when they fit in two lines with the add button', () => {
    expect(foldChips([60, 60, 60], 200, o)).toEqual([0, 1, 2])
    expect(foldChips([], 200, o)).toEqual([])
  })
  it('folds to two lines with a more chip and the add button at the end', () => {
    // line 1: 0,1,2 (192) · line 2: 3, more, add (60+50+30+12 = 152)
    expect(foldChips([60, 60, 60, 60, 60, 60], 200, o)).toEqual([0, 1, 2, 3])
  })
  it('keeps the picked chip in view, in the last place', () => {
    expect(foldChips([60, 60, 60, 60, 60, 60], 200, { ...o, keep: 5 })).toEqual([0, 1, 2, 5])
    expect(foldChips([60, 60, 60, 60, 60, 60], 200, { ...o, keep: 1 })).toEqual([0, 1, 2, 3])
  })
  it('still shows one chip when even that leaves no room', () => {
    expect(foldChips([190, 190, 190], 200, o)).toEqual([0])
  })
})

describe('lineCount', () => {
  it('wraps like flex-wrap, a too-wide chip on a line of its own', () => {
    expect(lineCount([100, 94], 200)).toBe(1)
    expect(lineCount([100, 96], 200)).toBe(2)
    expect(lineCount([300, 10], 200)).toBe(2)
  })
})
