import type { SpendiaryData } from '../lib/types'
import { STORAGE_KEYS } from '../lib/storageKeys'
import { DATA_SCHEMA, migrate } from './migrate'
import { sameSavedData } from './remoteSave'

/**
 * The outbox: a copy of changes the cloud has not confirmed yet, kept on this device so a refresh, a
 * closed tab or an expired sign-in can't lose them. It is written on every change and removed as soon
 * as the save is confirmed (and on sign-out, see clearPersonalTraces). The next load reads it and
 * either saves it, drops it, or asks which version to keep.
 */
export interface OutboxEntry {
  userId: string
  /** The page that wrote it, so one tab's finished save doesn't remove another tab's unsaved change */
  tab: string
  /** The cloud row's stamp these changes were made on top of; null when there was no row */
  base: string | null
  /**
   * `lastUpdatedAt` of every version already sent whose answer hasn't come back. If the cloud holds one
   * of them, the row is our own save, not another device's.
   */
  sent: number[]
  /** False when only live prices and daily snapshots changed: nothing the user would miss */
  edited: boolean
  savedAt: number
  dataSchema: number
  payload: SpendiaryData
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** False when the device couldn't keep it (storage full or blocked) */
export function writeOutbox(storage: Store, entry: OutboxEntry): boolean {
  try {
    storage.setItem(STORAGE_KEYS.outbox, JSON.stringify(entry))
    return true
  } catch {
    return false
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The unsaved changes of this user, or null when there are none or they can't be read */
export function readOutbox(storage: Store, userId: string): OutboxEntry | null {
  try {
    const raw: unknown = JSON.parse(storage.getItem(STORAGE_KEYS.outbox) ?? 'null')
    if (!isObject(raw) || raw.userId !== userId || !isObject(raw.payload)) return null
    if (raw.base !== null && typeof raw.base !== 'string') return null
    return {
      userId,
      tab: typeof raw.tab === 'string' ? raw.tab : '',
      base: raw.base,
      sent: Array.isArray(raw.sent) ? raw.sent.filter((n): n is number => typeof n === 'number') : [],
      edited: raw.edited !== false,
      savedAt: typeof raw.savedAt === 'number' ? raw.savedAt : 0,
      dataSchema: typeof raw.dataSchema === 'number' ? raw.dataSchema : DATA_SCHEMA,
      payload: raw.payload as unknown as SpendiaryData,
    }
  } catch {
    return null
  }
}

/** Removes the entry; with `tab`, only if that page wrote it */
export function clearOutbox(storage: Store, tab?: string) {
  try {
    if (tab !== undefined) {
      const raw: unknown = JSON.parse(storage.getItem(STORAGE_KEYS.outbox) ?? 'null')
      if (isObject(raw) && raw.tab !== tab) return
    }
    storage.removeItem(STORAGE_KEYS.outbox)
  } catch {
    // storage unavailable: nothing was kept either
  }
}

export type OutboxDecision =
  /** Nothing worth saving is left in it */
  | 'drop'
  /** The cloud is still what these changes were made on: save them */
  | 'replay'
  /** The cloud changed since: only the user can say which version to keep */
  | 'ask'

/** What to do with unsaved changes found on load, given what the cloud holds now (null: no row) */
export function resolveOutbox(entry: OutboxEntry, cloud: { payload: unknown; updatedAt: string | null } | null): OutboxDecision {
  if (cloud) {
    const stored = cloud.payload as SpendiaryData
    // It did arrive; only the answer was missed
    if (sameSavedData(migrate(stored), migrate(entry.payload))) return 'drop'
    if (typeof stored.lastUpdatedAt === 'number' && entry.sent.includes(stored.lastUpdatedAt)) return 'replay'
  }
  if ((cloud?.updatedAt ?? null) === entry.base) return 'replay'
  return entry.edited ? 'ask' : 'drop'
}

/** Asset classes whose price useLivePrices keeps up to date */
const LIVE_PRICED = new Set(['stock', 'crypto', 'gold'])

/**
 * The data without what the app writes by itself (live prices, daily snapshots), as text. Two versions
 * with the same text differ in nothing the user did.
 */
export function userPart(data: SpendiaryData): string {
  return JSON.stringify({
    ...data,
    lastUpdatedAt: undefined,
    netWorthHistory: undefined,
    portfolioHistory: undefined,
    holdings: data.holdings.map((h) =>
      LIVE_PRICED.has(h.assetClass) ? { ...h, price: undefined, placeholderPrice: undefined, updatedAt: undefined } : h,
    ),
  })
}
