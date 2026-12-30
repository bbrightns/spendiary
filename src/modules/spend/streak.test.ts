import { describe, expect, it } from 'vitest'
import { addNoSpend, addSkipped, bestStreak, catchUpDays, currentStreak, earnedDates, flameMood, flameTier, loggedDays, milestoneOn, milestonesUpTo, newStickers, nextMilestone, noSpendOnlyDays, stickerRecord, toggleNoSpend } from './streak'

const tx = (date: string, extra: Record<string, unknown> = {}) => ({ date, ...extra })

describe('loggedDays', () => {
  it('counts your own entries and no-spend days, not Invest rows or balance edits', () => {
    const days = loggedDays(
      [tx('2026-12-20'), tx('2026-12-21', { source: 'dca' }), tx('2026-12-22', { adjustment: true }), tx('2026-12-23', { recurring: { id: 'r', date: '2026-12-23' } })],
      ['2026-12-24'],
    )
    expect([...days].sort()).toEqual(['2026-12-20', '2026-12-23', '2026-12-24'])
  })
})

describe('noSpendOnlyDays', () => {
  it('keeps no-spend days without an entry of your own; Invest rows leave the piggy bank on', () => {
    const days = noSpendOnlyDays([tx('2026-12-20'), tx('2026-12-21', { source: 'dca' })], ['2026-12-20', '2026-12-21', '2026-12-22'])
    expect([...days].sort()).toEqual(['2026-12-21', '2026-12-22'])
  })
})

describe('currentStreak', () => {
  const logged = new Set(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'])
  it('keeps yesterday’s run alive while today is still open', () => {
    expect(currentStreak(logged, '2026-12-24')).toEqual({ length: 4, today: false })
  })
  it('counts today once logged', () => {
    expect(currentStreak(new Set([...logged, '2026-12-24']), '2026-12-24')).toEqual({ length: 5, today: true })
  })
  it('is 0 after a missed day', () => {
    expect(currentStreak(logged, '2026-12-25')).toEqual({ length: 0, today: false })
  })
  it('runs across month and year ends', () => {
    expect(currentStreak(new Set(['2026-12-31', '2027-01-01']), '2027-01-01').length).toBe(2)
  })
})

describe('milestones', () => {
  it('finds the best run', () => {
    expect(bestStreak(new Set(['2026-12-01', '2026-12-02', '2026-12-05', '2026-12-06', '2026-12-07']), '2026-12-07')).toBe(3)
    expect(bestStreak(new Set(), '2026-12-07')).toBe(0)
  })
  it('leaves entries dated ahead out of the best run', () => {
    expect(bestStreak(new Set(['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09']), '2026-12-07')).toBe(2)
  })
  it('marks the day a run hits a milestone', () => {
    const logged = new Set(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'])
    expect(milestoneOn(logged, '2026-12-03')?.days).toBe(3)
    expect(milestoneOn(logged, '2026-12-04')).toBeUndefined()
  })
  it('only offers stickers not earned yet', () => {
    expect(newStickers(10, { d3: '2026-12-01' }).map((m) => m.days)).toEqual([2, 5, 7, 10])
    expect(newStickers(1)).toEqual([])
  })
  it('always has a next sticker', () => {
    expect(nextMilestone(0).days).toBe(2)
    expect(nextMilestone(84).days).toBe(100)
    expect(nextMilestone(365).days).toBe(400)
    expect(nextMilestone(400).days).toBe(500)
    expect(nextMilestone(2345).days).toBe(2400)
  })
  it('keeps the ids already saved in people’s data', () => {
    const ids = milestonesUpTo(60).map((m) => m.id)
    for (const id of ['d3', 'd5', 'd10', 'd15', 'd20', 'd30', 'd60']) expect(ids).toContain(id)
  })
  it('dates each sticker by the first run that reached it', () => {
    const logged = new Set(['2026-11-01', '2026-11-02', '2026-11-03', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'])
    expect(earnedDates(logged, '2026-12-05')).toEqual({ d2: '2026-11-02', d3: '2026-11-03', d5: '2026-12-05' })
    expect(earnedDates(logged, '2026-12-04').d5).toBeUndefined()
    expect(earnedDates(new Set(), '2026-12-05')).toEqual({})
  })
  it('reads the record back from saved stickers', () => {
    expect(stickerRecord({ d3: 'x', d60: 'x', d15: 'x' })).toBe(60)
    expect(stickerRecord({})).toBe(0)
  })
})

describe('the flame', () => {
  it('changes colour with the best streak', () => {
    expect([0, 29, 30, 60, 99, 100, 364, 365, 900].map(flameTier)).toEqual(['orange', 'orange', 'gold', 'magenta', 'magenta', 'blue', 'blue', 'rainbow', 'rainbow'])
  })
  it('sleeps until today is logged, or while the streak is paused', () => {
    expect(flameMood({ length: 84, today: false })).toBe('asleep')
    expect(flameMood({ length: 84, today: true })).toBe('awake')
    expect(flameMood({ length: 1, today: true }, 84)).toBe('asleep')
  })
  it('gets excited near a goal, but not over the first few', () => {
    expect(flameMood({ length: 97, today: true })).toBe('excited')
    expect(flameMood({ length: 96, today: true })).toBe('awake')
    expect(flameMood({ length: 1, today: true })).toBe('awake')
  })
})

describe('toggleNoSpend', () => {
  it('adds and removes a day, newest first', () => {
    const a = toggleNoSpend(undefined, '2026-12-20')
    const b = toggleNoSpend(a, '2026-12-22')
    expect(b).toEqual(['2026-12-22', '2026-12-20'])
    expect(toggleNoSpend(b, '2026-12-22')).toEqual(['2026-12-20'])
  })
})

describe('catchUpDays', () => {
  const today = '2026-12-25'
  const run = (from: string, to: string) => {
    const out: string[] = []
    for (let d = from; d <= to; d = new Date(Date.parse(d + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10)) out.push(d)
    return out
  }
  it('asks about a forgotten day 8 days back, even when every day after it is logged', () => {
    const logged = new Set([...run('2026-12-01', '2026-12-16'), ...run('2026-12-18', '2026-12-25')])
    expect(catchUpDays(logged, today)).toEqual(['2026-12-17'])
  })
  it('asks about the days since you last opened the app, oldest first, but not today', () => {
    expect(catchUpDays(new Set(run('2026-12-10', '2026-12-20')), today)).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'])
  })
  it('asks about a long trip too, past the 7-day strip', () => {
    expect(catchUpDays(new Set([...run('2026-12-01', '2026-12-05'), '2026-12-25']), today)).toEqual(run('2026-12-06', '2026-12-24'))
  })
  it('joins several gaps when real runs sit between them', () => {
    const logged = new Set([...run('2026-12-01', '2026-12-10'), ...run('2026-12-12', '2026-12-18'), ...run('2026-12-20', '2026-12-25')])
    expect(catchUpDays(logged, today)).toEqual(['2026-12-11', '2026-12-19'])
  })
  it('stops at a gap after only a day or two of logging, so casual logging isn’t questioned', () => {
    const logged = new Set(['2026-12-15', ...run('2026-12-17', '2026-12-18'), ...run('2026-12-20', '2026-12-25')])
    expect(catchUpDays(logged, today)).toEqual([])
    expect(catchUpDays(new Set(['2026-12-20']), today)).toEqual([])
  })
  it('never asks about days before your first stamp, or when nothing is logged', () => {
    expect(catchUpDays(new Set(run('2026-12-20', '2026-12-24')), today)).toEqual([])
    expect(catchUpDays(new Set(), today)).toEqual([])
  })
  it('stops at a day you chose to start over on', () => {
    const logged = new Set([...run('2026-12-10', '2026-12-18'), ...run('2026-12-21', '2026-12-23')])
    expect(catchUpDays(logged, today)).toEqual(['2026-12-19', '2026-12-20', '2026-12-24'])
    expect(catchUpDays(logged, today, ['2026-12-19', '2026-12-20'])).toEqual(['2026-12-24'])
  })
  it('only looks back 60 days', () => {
    expect(catchUpDays(new Set(run('2026-09-01', '2026-09-30')), today)).toEqual([])
  })
})

describe('addNoSpend / addSkipped', () => {
  it('adds many days at once, newest first, without duplicates', () => {
    expect(addNoSpend(['2026-12-20'], ['2026-12-18', '2026-12-20'])).toEqual(['2026-12-20', '2026-12-18'])
  })
  it('drops skipped days older than the catch-up window', () => {
    expect(addSkipped(['2026-01-01'], ['2026-12-24'], '2026-12-25')).toEqual(['2026-12-24'])
  })
})
