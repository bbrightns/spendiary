import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { AcquisitionSource, CashAccount, DcaPlan, DividendRecord, Holding, HoldingLocation, HoldingLog, InvestAssetClass, Liability, PlannedAsset, RebalanceMode, RetirementSettings, SpendiaryData, Transfer } from '../lib/types'
import { isValidRate, readCachedUsdThb, writeCachedUsdThb, type UsdThbRate } from '../lib/fx'
import { fetchUsdThb } from '../lib/prices'
import { seedData } from './seed'
import { syncCategories } from '../modules/spend/categories'
import { emptyData, migrate, newId } from './migrate'
import type { DcaPayment } from './dataHelpers'
import { useAuth } from './useAuth'
import { useCloudSync, type SyncStatus, type UnsavedChanges } from './useCloudSync'
import * as cashActions from './actions/cash'
import * as liabilityActions from './actions/liabilities'
import * as holdingActions from './actions/holdings'
import * as holdingLogActions from './actions/holdingLogs'
import * as fxActions from './actions/fx'
import { syncUsdCosts } from './usdCost'
import * as dcaActions from './actions/dca'
import * as dividendActions from './actions/dividends'
import * as planningActions from './actions/planning'
import { applyImport, prepareImport } from './actions/importPortfolio'
import { applyPreferences, downloadBackup, makeBackup, parseBackup, readPreferences } from './backup'
import { STORAGE_KEYS, clearPersonalTraces } from '../lib/storageKeys'
import { reconcileAccounts } from '../modules/spend/accountRemoval'
import { needsInstallmentSync, syncCardInstallments } from '../modules/spend/cardInstallments'
import { localDateStr } from '../lib/format'

/** Result returned by importData — UI can react to success/error */
export type ImportResult =
  | { ok: true }
  | { ok: false; error: string }

/** Result returned by importPortfolioAndCash */
export type ImportPortfolioAndCashResult =
  | { ok: true; count: { holdings: number; cashAccounts: number; liabilities?: number } }
  | { ok: false; error: string }

export interface DataContextValue {
  data: SpendiaryData
  setData: (next: SpendiaryData | ((prev: SpendiaryData) => SpendiaryData)) => void
  loadSample: () => void
  clearAll: () => Promise<void>
  syncStatus: SyncStatus
  /** False until the initial load (cloud or test data) for the current user has finished. */
  dataReady: boolean
  /** True when the cloud load failed. Saving stays off so the real data is never overwritten. */
  loadError: boolean
  /** True when another tab or device saved first. Saving stays off so their changes are not overwritten. */
  syncConflict: boolean
  /** The cloud data was saved by a newer version of the app: saving is off until this page is refreshed */
  needsRefresh: boolean
  /** Try the cloud load again after a failure */
  retryLoad: () => void
  /** After a conflict: keep this device's unsaved version, or load the one in the cloud */
  resolveConflict: (keep: 'mine' | 'cloud') => void
  /** Goes up when another device's data replaced the data under an open page: a key for pages that copy it into their own state */
  dataVersion: number
  /** The user's changes that aren't in the cloud yet; null when everything is saved */
  unsaved: UnsavedChanges | null
  /** Try saving them right now */
  saveNow: () => void
  user: User | null
  loginWithGoogle: () => void
  /** Emails a one-time sign-in code to an existing account; true when sent */
  sendEmailCode: (email: string) => Promise<boolean>
  /** Signs in with the emailed code; true when signed in */
  verifyEmailCode: (email: string, code: string) => Promise<boolean>
  loginAsTestMode: () => void
  authError: string | null
  logout: () => Promise<void>
  setCashAccounts: (accounts: CashAccount[]) => void
  setMonthlyIncome: (income: number) => void
  setUserName: (name: string) => void
  upsertLiability: (item: Omit<Liability, 'id'> & { id?: string }) => void
  removeLiability: (id: string) => void
  setLiabilities: (liabilities: Liability[]) => void
  /** Mark one payment made; `amount` defaults to the monthly payment (or the balance spread over what's left) */
  payLiabilityInstallment: (id: string, amount?: number) => void
  undoLiabilityPayment: (id: string) => void
  /** USD/THB: the latest real rate (fetched now or on an earlier visit). Null when none was ever fetched; never a guess. */
  usdThb: number | null
  /** When usdThb was fetched, so screens can say how fresh it is */
  usdThbAsOf: Date | null
  setUsdThb: (rate: number) => void

  upsertHolding: (holding: Omit<Holding, 'id'> & { id?: string }) => void
  removeHolding: (id: string) => void
  toggleHoldingLock: (id: string) => void
  toggleLocationLock: (holdingId: string, locationId: string) => void
  transferLocation: (params: {
    holdingId: string
    fromLocationId: string
    /** Existing destination; omit to create one with `newLocationName` */
    toLocationId?: string
    newLocationName?: string
    /** Sats (BTC) or grams (gold) leaving the source */
    amount: number
    /** Part of `amount` lost in transit (same unit) */
    fee?: number
    timestamp?: string
  }) => void
  reorderHoldings: (ids: string[]) => void
  sellHolding: (params: {
    holdingId: string
    soldUnits: number
    soldPrice: number
    proceeds: number
    realizedPnL: number
    realizedPnLPercent: number
    fee?: number
    remainingHolding?: Holding | null
    cashAccountId?: string
    cashDepositAmount?: number
    note: string
    timestamp?: string
  }) => void
  buyMoreHolding: (params: {
    updatedHolding: Holding
    cashAccountId?: string
    cashDeductAmount?: number
    note: string
    timestamp?: string
    source?: AcquisitionSource
    receivedFrom?: string
  }) => void
  addHoldingLog: (log: Omit<HoldingLog, 'id' | 'timestamp'> & {
    id?: string
    timestamp?: string
    /** An add paid from a cash account: the amount, in that account's currency, comes out of it (undo puts it back) */
    payment?: { accountId: string; amount: number }
  }) => void
  removeHoldingLog: (logId: string) => void
  removeHoldingLogs: (logIds: string[]) => void
  undoHoldingLog: (logId: string) => void
  /** Baht exchanged into a USD account; `openingThbCost` = what the dollars already there cost, when not known yet */
  exchangeToUsd: (params: { fromAccountId?: string; toAccountId: string; thb: number; usd: number; date: string; openingThbCost?: number }) => void
  undoFxExchange: (id: string) => void
  updateHoldingLogTimestamp: (logId: string, timestamp: string) => void
  /** Edit a log's own record (date, note, how it was acquired) without touching holdings or cash */
  updateHoldingLog: (logId: string, patch: Partial<Pick<HoldingLog, 'timestamp' | 'note' | 'source' | 'receivedFrom'>>) => void

  upsertPlan: (plan: Omit<DcaPlan, 'id'> & { id?: string }) => void
  removePlan: (id: string) => void
  confirmDcaBuy: (
    planId: string,
    pricePerUnit: number,
    date: string,
    overrideUnits?: number,
    overrideAvgCost?: number,
    overridePrice?: number,
    /** Wallet, vault or broker this buy goes into: an existing one by id, or a new one by name */
    location?: { id?: string; name?: string },
    stockUpdate?: {
      unitsBought: number
      amountSpentThb: number
      fxRate: number
    },
    fundUpdate?: {
      unitsBought: number
      amountSpentThb: number
      nav: number
    },
    targetHoldingId?: string,
    btcUpdate?: {
      satsBought: number
      amountSpentThb: number
    },
    goldUpdate?: {
      gramsBought: number
      amountSpentThb: number
    },
    /** Take the money for this buy out of a cash account */
    payment?: DcaPayment,
  ) => void
  skipDcaBuy: (planId: string, date: string) => void
  /** Undo a skip: the buy is waiting again and the skip's log entry goes away */
  unskipDcaBuy: (planId: string, date: string) => void
  /** Undo the buy just logged for this plan and day: holding, cash and the plan go back */
  undoDcaBuy: (planId: string, date: string) => void

  upsertTransfer: (transfer: Omit<Transfer, 'id'> & { id?: string }) => void
  removeTransfer: (id: string) => void

  /** Returns the new record's id, so it can be undone with `removeDividendRecord` */
  recordDividend: (record: Omit<DividendRecord, 'id' | 'createdAt'>) => string
  removeDividendRecord: (id: string) => void

  setRetirement: (settings: RetirementSettings) => void
  setRebalanceMode: (mode: RebalanceMode) => void
  setRebalanceTargets: (targets: Record<InvestAssetClass, number>) => void
  setRebalanceHoldingTargets: (targets: Record<string, number>) => void
  upsertPlannedAsset: (asset: Omit<PlannedAsset, 'id'> & { id?: string }) => void
  removePlannedAsset: (id: string) => void
  recordNetWorthSnapshot: (value: number) => void
  recordPortfolioSnapshot: (value: number) => void
  /** ISO timestamp of the last successful cloud sync, or null */
  lastSyncedAt: Date | null

  /** Adds or edits a wallet / vault / broker; the holding's units and cost follow from its locations */
  upsertLocation: (holdingId: string, loc: Omit<HoldingLocation, 'id'> & { id?: string }) => void
  removeLocation: (holdingId: string, locId: string) => void

  /** Download the current data as a dated JSON file (browser download). */
  exportData: () => void
  /**
   * Parse + validate a backup file and, if valid, replace the data with it, restore its
   * preferences and save to the cloud right away (skips the debounce).
   * Returns { ok: true } on success or { ok: false; error } on failure.
   */
  importData: (jsonString: string) => ImportResult
  /**
   * Import portfolio holdings and cash accounts, either merging with or replacing existing data.
   */
  importPortfolioAndCash: (
    payload: { holdings?: unknown[]; cashAccounts?: unknown[]; liabilities?: unknown[] },
    mode: 'merge' | 'replace',
  ) => ImportPortfolioAndCashResult
}

const DataContext = createContext<DataContextValue | null>(null)

export function DataProvider({ children }: { children: ReactNode }) {
  const [data, setDataState] = useState<SpendiaryData>(emptyData)
  // Spend category lookups are plain functions read while rendering, so the list has to match
  // this render's data before the children render; an effect would leave them one render behind.
  // syncCategories only rebuilds when the settings objects change, so calling it here is a cache.
  syncCategories(data.spendSettings, data.spendTransactions)
  // A render React throws away could leave the list on its settings; snap back to what committed
  useLayoutEffect(() => {
    syncCategories(data.spendSettings, data.spendTransactions)
  }, [data.spendSettings, data.spendTransactions])
  // Start from the last real rate this device saw, then fetch a fresh one right away
  const [fx, setFx] = useState<UsdThbRate | null>(() => readCachedUsdThb())
  const usdThb = fx?.rate ?? null
  const usdThbAsOf = fx?.asOf ?? null
  const setUsdThb = (rate: number) => {
    if (!isValidRate(rate)) return
    const asOf = new Date()
    setFx({ rate, asOf })
    writeCachedUsdThb(rate, asOf)
  }
  useEffect(() => {
    // Once per app load; useLivePrices keeps it fresh on the pages that show prices
    fetchUsdThb().then(setUsdThb, (err) => console.warn('USD/THB rate unavailable:', err))
  }, [])
  const { user, setUser, authError, setAuthError, loginWithGoogle, sendEmailCode, verifyEmailCode } = useAuth()
  const {
    syncStatus, setSyncStatus, dataReady, loadError, syncConflict, needsRefresh, lastSyncedAt, updateLastSynced,
    retryLoad, resolveConflict, dataVersion, unsaved, saveNow, flushSaves, pushNow, syncReady, lastSynced,
  } = useCloudSync(user, data, setDataState)

  // Card installments post themselves on each statement day (modules/spend/cardInstallments.ts).
  // Checked on load, after any change, when the app comes back to the front, and hourly for a new day.
  const [today, setToday] = useState(localDateStr)
  useEffect(() => {
    const tick = () => setToday(localDateStr())
    document.addEventListener('visibilitychange', tick)
    const timer = window.setInterval(tick, 60 * 60 * 1000)
    return () => {
      document.removeEventListener('visibilitychange', tick)
      window.clearInterval(timer)
    }
  }, [])
  useEffect(() => {
    // Not before the cloud data is in, and never over data this device mustn't save
    if (!dataReady || needsRefresh || syncConflict || !needsInstallmentSync(data, today)) return
    setDataState((prev) => {
      const next = syncCardInstallments(prev, today)
      return next === prev ? prev : { ...next, lastUpdatedAt: Date.now() }
    })
  }, [data, dataReady, needsRefresh, syncConflict, today])

  // Mirror of current data as a ref so callbacks can read it without
  // capturing a stale closure.
  const dataRef = useRef(data)
  dataRef.current = data

  const loginAsTestMode = () => {
    setAuthError(null)
    localStorage.removeItem(STORAGE_KEYS.testData)
    const testUser: User = {
      id: 'test-user-local',
      app_metadata: { provider: 'test' },
      user_metadata: { name: 'Test Mode User' },
      aud: 'authenticated',
      created_at: new Date().toISOString(),
      email: 'test@spendiary.local',
      role: 'authenticated'
    }
    const freshSample = migrate(JSON.parse(JSON.stringify(seedData)))
    setDataState(freshSample)
    lastSynced.current = JSON.stringify(freshSample)
    setUser(testUser)
  }

  const logout = async () => {
    if (user?.id !== 'test-user-local') {
      await flushSaves()
      await supabase.auth.signOut()
    }
    localStorage.removeItem(STORAGE_KEYS.lastUserId)
    localStorage.removeItem(STORAGE_KEYS.lastSyncedTime)
    clearPersonalTraces(localStorage)
    setUser(null)
    setDataState(emptyData)
    updateLastSynced(null)
  }

  const clearAll = async () => {
    syncReady.current = false
    const currentUser = user

    if (currentUser) {
      if (currentUser.id === 'test-user-local') {
        localStorage.removeItem(STORAGE_KEYS.testData)
      } else {
        // Cloud Supabase user: delete row from user_data table
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the client has no generated table types
          const { error } = await (supabase.from('user_data') as any)
            .delete()
            .eq('id', currentUser.id)
          if (error) {
            console.warn('Supabase delete failed, falling back to empty payload upsert:', error)
            await supabase
              .from('user_data')
              .upsert({
                id: currentUser.id,
                payload: emptyData,
                updated_at: new Date().toISOString()
              })
              // Clearing replaces the data on purpose; the database's write lock lets it through
              .setHeader('x-spendiary-force', '1')
          }
        } catch (err) {
          console.error('Error clearing remote user data:', err)
        }

        try {
          await supabase.auth.signOut()
        } catch (err) {
          console.error('Error signing out during clearAll:', err)
        }
      }
    }

    localStorage.removeItem(STORAGE_KEYS.lastUserId)
    localStorage.removeItem(STORAGE_KEYS.lastSyncedTime)
    clearPersonalTraces(localStorage)

    lastSynced.current = ''
    setDataState(emptyData)
    updateLastSynced(null)
    setSyncStatus('idle')
    setUser(null)

    try {
      window.history.replaceState(null, '', '/')
    } catch {
      // ignore: storage or JSON unavailable
    }
  }

  // A wrapper for setDataState that automatically adds/updates lastUpdatedAt.
  const updateData = (next: SpendiaryData | ((prev: SpendiaryData) => SpendiaryData)) => {
    setDataState((prev) => {
      // Edits (not whole-data replacements) also keep recurring items and saved names in step with
      // wallets and cards being deleted or brought back by an undo
      // and USD accounts' baht cost in step with their balances (store/usdCost.ts)
      const resolved = typeof next === 'function' ? reconcileAccounts(prev, syncUsdCosts(prev, next(prev))) : next
      return {
        ...resolved,
        lastUpdatedAt: Date.now(),
      }
    })
  }

  const value = useMemo<DataContextValue>(
    () => ({
      data,
      setData: updateData,
      loadSample: () => {
        const freshSample = migrate(JSON.parse(JSON.stringify(seedData)))
        updateData(freshSample)
      },
      clearAll,
      syncStatus,
      dataReady,
      loadError,
      syncConflict,
      needsRefresh,
      retryLoad,
      resolveConflict,
      dataVersion,
      unsaved,
      saveNow,
      lastSyncedAt,
      user,
      loginWithGoogle,
      sendEmailCode,
      verifyEmailCode,
      loginAsTestMode,
      authError,
      logout,
      usdThb,
      usdThbAsOf,
      setUsdThb,
      setCashAccounts: (cashAccounts) => updateData((prev) => cashActions.setCashAccounts(prev, cashAccounts)),
      setMonthlyIncome: (monthlyIncome) => updateData((prev) => cashActions.setMonthlyIncome(prev, monthlyIncome)),
      setUserName: (userName) => updateData((prev) => cashActions.setUserName(prev, userName)),

      upsertLiability: (item) => updateData((prev) => liabilityActions.upsertLiability(prev, item)),
      removeLiability: (id) => updateData((prev) => liabilityActions.removeLiability(prev, id)),
      setLiabilities: (liabilities) => updateData((prev) => liabilityActions.setLiabilities(prev, liabilities)),

      payLiabilityInstallment: (id, amount) => updateData((prev) => liabilityActions.payLiabilityInstallment(prev, id, amount)),

      undoLiabilityPayment: (id) => updateData((prev) => liabilityActions.undoLiabilityPayment(prev, id)),

      upsertHolding: (holding) => updateData((prev) => holdingActions.upsertHolding(prev, holding)),
      removeHolding: (id) => updateData((prev) => holdingActions.removeHolding(prev, id)),
      toggleHoldingLock: (id) => updateData((prev) => holdingActions.toggleHoldingLock(prev, id)),
      transferLocation: (params) => updateData((prev) => holdingActions.transferLocation(prev, params)),
      toggleLocationLock: (holdingId, locationId) => updateData((prev) => holdingActions.toggleLocationLock(prev, holdingId, locationId)),

      reorderHoldings: (ids) => updateData((prev) => holdingActions.reorderHoldings(prev, ids)),

      sellHolding: (params) => updateData((prev) => holdingActions.sellHolding(prev, params)),

      buyMoreHolding: (params) => updateData((prev) => holdingActions.buyMoreHolding(prev, params)),

      addHoldingLog: (log) => updateData((prev) => holdingLogActions.addHoldingLog(prev, log)),
      exchangeToUsd: (params) => updateData((prev) => fxActions.exchangeToUsd(prev, params)),
      undoFxExchange: (id) => updateData((prev) => fxActions.undoFxExchange(prev, id)),

      removeHoldingLog: (logId) => updateData((prev) => holdingLogActions.removeHoldingLog(prev, logId)),

      removeHoldingLogs: (logIds) => updateData((prev) => holdingLogActions.removeHoldingLogs(prev, logIds)),

      updateHoldingLogTimestamp: (logId, timestamp) => updateData((prev) => holdingLogActions.updateHoldingLogTimestamp(prev, logId, timestamp)),

      updateHoldingLog: (logId, patch) => updateData((prev) => holdingLogActions.updateHoldingLog(prev, logId, patch)),

      undoHoldingLog: (logId) => updateData((prev) => holdingLogActions.undoHoldingLog(prev, logId)),

      upsertPlan: (plan) => updateData((prev) => dcaActions.upsertPlan(prev, plan)),
      removePlan: (id) => updateData((prev) => dcaActions.removePlan(prev, id)),

      confirmDcaBuy: (
        planId,
        pricePerUnit,
        date,
        overrideUnits,
        overrideAvgCost,
        overridePrice,
        location,
        stockUpdate,
        fundUpdate,
        targetHoldingId,
        btcUpdate,
        goldUpdate,
        payment,
      ) =>
        updateData((prev) =>
          dcaActions.confirmDcaBuy(
            prev, planId, pricePerUnit, date, overrideUnits, overrideAvgCost, overridePrice, location,
            stockUpdate, fundUpdate, targetHoldingId, btcUpdate, goldUpdate, payment,
          ),
        ),

      skipDcaBuy: (planId, date) => updateData((prev) => dcaActions.skipDcaBuy(prev, planId, date)),
      unskipDcaBuy: (planId, date) => updateData((prev) => dcaActions.unskipDcaBuy(prev, planId, date)),
      undoDcaBuy: (planId, date) => updateData((prev) => dcaActions.undoDcaBuy(prev, planId, date)),

      upsertTransfer: (transfer) => updateData((prev) => planningActions.upsertTransfer(prev, transfer)),
      removeTransfer: (id) => updateData((prev) => planningActions.removeTransfer(prev, id)),

      recordDividend: (record) => {
        const id = newId()
        updateData((prev) => dividendActions.recordDividend(prev, record, id))
        return id
      },

      removeDividendRecord: (recordId) => updateData((prev) => dividendActions.removeDividendRecord(prev, recordId)),

      setRetirement: (retirement) => updateData((prev) => planningActions.setRetirement(prev, retirement)),
      setRebalanceMode: (rebalanceMode) => updateData((prev) => planningActions.setRebalanceMode(prev, rebalanceMode)),
      setRebalanceTargets: (rebalanceTargets) => updateData((prev) => planningActions.setRebalanceTargets(prev, rebalanceTargets)),
      setRebalanceHoldingTargets: (rebalanceHoldingTargets) => updateData((prev) => planningActions.setRebalanceHoldingTargets(prev, rebalanceHoldingTargets)),
      upsertPlannedAsset: (asset) => updateData((prev) => planningActions.upsertPlannedAsset(prev, asset)),
      removePlannedAsset: (id) => updateData((prev) => planningActions.removePlannedAsset(prev, id)),

      recordNetWorthSnapshot: (value) => updateData((prev) => planningActions.recordNetWorthSnapshot(prev, value)),

      recordPortfolioSnapshot: (value) => updateData((prev) => planningActions.recordPortfolioSnapshot(prev, value)),



      // ── Export ────────────────────────────────────────────────
      exportData: () => downloadBackup(makeBackup(dataRef.current, readPreferences())),

      // ── Import ────────────────────────────────────────────────
      importData: (jsonString) => {
        const parsed = parseBackup(jsonString)
        if (!parsed.ok) return parsed
        setDataState(parsed.data)
        if (parsed.preferences) applyPreferences(parsed.preferences)
        // Save to the cloud right away instead of after the usual 2-second wait
        if (user) pushNow(user.id, parsed.data)
        return { ok: true }
      },

      importPortfolioAndCash: (payload, mode) => {
        try {
          const result = prepareImport(payload, mode, usdThb)
          if (!result.ok) return result
          const { prepared } = result
          updateData((prev) => applyImport(prev, prepared, mode))
          return {
            ok: true,
            count: {
              holdings: prepared.sanitizedHoldings.length,
              cashAccounts: prepared.sanitizedCash.length,
              liabilities: prepared.sanitizedLiabilities.length,
            },
          }
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : 'Unknown error during import.' }
        }
      },

      upsertLocation: (holdingId, loc) => updateData((prev) => holdingActions.upsertLocation(prev, holdingId, loc)),

      removeLocation: (holdingId, locId) => updateData((prev) => holdingActions.removeLocation(prev, holdingId, locId)),
    }),
    // The auth and sync actions are rebuilt every render but only read user (listed), refs and setters
    // eslint-disable-next-line react-hooks/exhaustive-deps -- listing them would rebuild the context value and re-render every consumer on every render
    [data, syncStatus, dataReady, loadError, syncConflict, needsRefresh, dataVersion, unsaved, lastSyncedAt, user, authError, usdThb, usdThbAsOf],
  )

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useData(): DataContextValue {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('useData must be used within DataProvider')
  return ctx
}
