import { describe, expect, it } from 'vitest'
import type { Holding, SpendiaryData } from '../lib/types'
import { STORAGE_KEYS } from '../lib/storageKeys'
import { DATA_SCHEMA, emptyData, migrate } from './migrate'
import { clearOutbox, readOutbox, resolveOutbox, userPart, writeOutbox, type OutboxEntry } from './outbox'

const memory = () => {
  const map = new Map<string, string>()
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  }
}
const data = (over: Partial<SpendiaryData> = {}): SpendiaryData => migrate({ ...emptyData, userName: 'A', lastUpdatedAt: 10, ...over })
const entry = (over: Partial<OutboxEntry> = {}): OutboxEntry => ({
  userId: 'u', tab: 't', base: 's0', sent: [], edited: true, savedAt: 1, dataSchema: DATA_SCHEMA, payload: data({ userName: 'Mine', lastUpdatedAt: 20 }), ...over,
})

describe('outbox storage', () => {
  it('reads back what was written, for the same user only', () => {
    const s = memory()
    expect(writeOutbox(s, entry())).toBe(true)
    expect(readOutbox(s, 'u')).toEqual(entry())
    expect(readOutbox(s, 'someone-else')).toBeNull()
  })

  it('ignores what it cannot read', () => {
    const s = memory()
    for (const bad of ['{', '[]', '"x"', 'null', JSON.stringify({ userId: 'u', base: null }), JSON.stringify({ ...entry(), base: 5 })]) {
      s.setItem(STORAGE_KEYS.outbox, bad)
      expect(readOutbox(s, 'u'), bad).toBeNull()
    }
  })

  it('says when the device could not keep it', () => {
    const full = { ...memory(), setItem: () => { throw new Error('QuotaExceededError') } }
    expect(writeOutbox(full, entry())).toBe(false)
  })

  it("leaves another tab's entry alone", () => {
    const s = memory()
    writeOutbox(s, entry())
    clearOutbox(s, 'other-tab')
    expect(readOutbox(s, 'u')).not.toBeNull()
    clearOutbox(s, 't')
    expect(readOutbox(s, 'u')).toBeNull()
  })
})

describe('resolveOutbox', () => {
  const cloud = (updatedAt: string | null, over: Partial<SpendiaryData> = {}) => ({ payload: data(over), updatedAt })

  it('replays when the cloud has not moved on', () => {
    expect(resolveOutbox(entry(), cloud('s0'))).toBe('replay')
    expect(resolveOutbox(entry({ base: null }), null)).toBe('replay')
  })

  it('drops what the cloud already holds', () => {
    expect(resolveOutbox(entry(), { payload: entry().payload, updatedAt: 's1' })).toBe('drop')
  })

  it("replays on top of this device's own earlier save", () => {
    expect(resolveOutbox(entry({ sent: [15] }), cloud('s1', { lastUpdatedAt: 15 }))).toBe('replay')
  })

  it('asks when another device saved, or removed the row', () => {
    expect(resolveOutbox(entry({ sent: [15] }), cloud('s1', { lastUpdatedAt: 16 }))).toBe('ask')
    expect(resolveOutbox(entry(), null)).toBe('ask')
    expect(resolveOutbox(entry({ base: null }), cloud('s1'))).toBe('ask')
  })

  it('drops price-only changes instead of asking', () => {
    expect(resolveOutbox(entry({ edited: false }), cloud('s1'))).toBe('drop')
  })
})

describe('userPart', () => {
  const holding = (over: Partial<Holding>): Holding => ({ id: 'h', name: 'H', ticker: 'H', assetClass: 'stock', units: 1, avgCost: 1, price: 1, ...over })

  it('ignores live prices and daily snapshots', () => {
    const before = data({ holdings: [holding({})] })
    const after = { ...before, lastUpdatedAt: 99, netWorthHistory: [{ date: '2026-12-30', value: 5 }], holdings: [{ ...before.holdings[0], price: 9, updatedAt: '2026-12-30' }] }
    expect(userPart(after)).toBe(userPart(before))
  })

  it('sees real edits, including the price of a fund, which is typed in by hand', () => {
    const before = data({ holdings: [holding({ assetClass: 'fund' as Holding['assetClass'] })] })
    expect(userPart({ ...before, holdings: [{ ...before.holdings[0], price: 9 }] })).not.toBe(userPart(before))
    expect(userPart({ ...before, holdings: [{ ...before.holdings[0], units: 2 }] })).not.toBe(userPart(before))
    expect(userPart({ ...before, userName: 'B' })).not.toBe(userPart(before))
  })
})
