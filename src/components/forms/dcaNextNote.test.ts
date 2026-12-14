import { describe, expect, it } from 'vitest'
import type { DcaPlan } from '../../lib/types'
import { dcaNextNote } from './dcaNextNote'

const daily = (over: Partial<DcaPlan> = {}) =>
  ({ id: 'p', name: 'Bitcoin', assetClass: 'crypto', frequency: 'daily', monthlyAmount: 108, dayOfMonth: 1, ...over }) as DcaPlan
const now = new Date(2026, 11, 14, 21, 0)

describe('dcaNextNote', () => {
  it("after a missed day, says today's buy is still to log", () => {
    expect(dcaNextNote(daily({ confirmedDates: ['2026-12-12'] }), '2026-12-13', now)).toBe("Today's buy is still to log")
  })

  it('after today, names a missed day still open, or how many', () => {
    expect(dcaNextNote(daily({ confirmedDates: ['2026-12-12'] }), '2026-12-14', now)).toBe('The 13 Dec buy is still to log')
    expect(dcaNextNote(daily({ confirmedDates: ['2026-12-10'] }), '2026-12-14', now)).toBe('3 more buys to log, from 11 Dec')
  })

  it('with nothing left, gives the next buy day', () => {
    expect(dcaNextNote(daily({ confirmedDates: ['2026-12-13'] }), '2026-12-14', now)).toBe('Next buy Tue 15 Dec')
    expect(dcaNextNote({ ...daily(), frequency: 'monthly', dayOfMonth: 1 }, '2026-12-14', now)).toBe('Next buy Fri 1 Jan')
  })

  it('cash plans count deposits', () => {
    expect(dcaNextNote(daily({ assetClass: 'cash', confirmedDates: ['2026-12-12'] }), '2026-12-13', now)).toBe("Today's deposit is still to log")
  })
})
