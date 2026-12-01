import type { DcaPlan, SpendiaryData } from '../lib/types'
import { importFixedCosts } from '../modules/spend/migrate'
import { liveAccountIds, syncRecurringAccounts } from '../modules/spend/accountRemoval'
import { newId } from '../lib/id'
import { roundMoney } from '../lib/money'
import { upgradeLocations } from './legacyLocations'
import { dropInvalidEntries } from './sanitize'

export const emptyData: SpendiaryData = {
  cashAccounts: [],
  monthlyIncome: 0,
  holdings: [],
  dcaPlans: [],
  transfers: [],
  dividendRecords: [],
  liabilities: [],
}

export { newId }

/**
 * Shape of the saved data this code reads and writes. Raise it whenever older code would misread data
 * saved by this version: such a device then stops saving and asks for a refresh.
 * 2: locations for BTC, gold and US stocks; trade entries keep a delta instead of whole snapshots.
 * 3: card installments bill themselves on each statement day (`Liability.nextStatement`); older code
 *    would still offer Pay on them and log each installment twice.
 */
export const DATA_SCHEMA = 3

/** Saved by a newer version of the app than this one: don't save over it, refresh first */
export function isFromNewerApp(payload: { dataSchema?: unknown } | null | undefined): boolean {
  return typeof payload?.dataSchema === 'number' && payload.dataSchema > DATA_SCHEMA
}

type LegacyPlan = DcaPlan & { monthlyTarget?: number; contributed?: number }

/** Migrate older saved shapes into the current model. */
export function migrate(input: SpendiaryData & { cash?: number }): SpendiaryData {
  // A null inside a list would throw below and lock the user out: drop what can't be read, keep the rest
  const { data: raw, dropped } = dropInvalidEntries(input)
  if (dropped.length > 0) console.warn(`Spendiary: dropped unreadable entries from the saved data (${dropped.join(', ')})`)
  // Old BTC / gold location fields → `locations` first, so everything below reads the new shape
  const merged = upgradeLocations({ ...emptyData, ...raw } as SpendiaryData) as SpendiaryData & { cash?: number }
  if (typeof merged.monthlyIncome !== 'number') merged.monthlyIncome = 0
  if (!Array.isArray(merged.cashAccounts)) merged.cashAccounts = []
  if (merged.rebalanceMode !== 'class' && merged.rebalanceMode !== 'holding') merged.rebalanceMode = 'class'
  if (!Array.isArray(merged.plannedAssets)) merged.plannedAssets = []
  if (typeof merged.rebalanceHoldingTargets !== 'object' || merged.rebalanceHoldingTargets === null || Array.isArray(merged.rebalanceHoldingTargets)) {
    merged.rebalanceHoldingTargets = {}
  }
  // Old single-cash field → a default account.
  if (merged.cashAccounts.length === 0 && typeof raw.cash === 'number' && raw.cash > 0) {
    merged.cashAccounts = [{ id: newId(), name: 'Cash', balance: raw.cash }]
  }
  // Old DCA plans used `monthlyTarget` + `contributed`.
  // Spread first to preserve ALL fields (frequency, holdingId, confirmedDates, skippedDates, etc.)
  merged.dcaPlans = (merged.dcaPlans ?? []).map((p) => {
    const lp = p as LegacyPlan
    return {
      ...lp,
      id: lp.id ?? newId(),
      monthlyAmount: lp.monthlyAmount ?? lp.monthlyTarget ?? 0,
      dayOfMonth: lp.dayOfMonth ?? 1,
    }
  })
  // Migrate legacy single monthlyFixedCost → fixedCostItems array
  if (!Array.isArray(merged.fixedCostItems) || merged.fixedCostItems.length === 0) {
    if (typeof merged.monthlyFixedCost === 'number' && merged.monthlyFixedCost > 0) {
      merged.fixedCostItems = [{ id: newId(), name: 'Fixed Cost', amount: merged.monthlyFixedCost }]
    } else {
      merged.fixedCostItems = []
    }
  }
  // Migrate holdings to strictly track totalThbInvested and totalUnits.
  // The saved price is kept as is: live quotes (useLivePrices) are the only thing that changes it.
  merged.holdings = (merged.holdings ?? []).map((h) => {
    const units = h.units ?? h.totalUnits ?? 0
    let totalThb = h.totalThbInvested
    if (typeof totalThb !== 'number') {
      if (h.locations && h.locations.length > 0) {
        totalThb = h.locations.reduce((s, l) => s + l.thbSpent, 0)
      } else {
        totalThb = units * (h.avgCostThb ?? h.avgCost ?? 0)
      }
    }

    return {
      ...h,
      totalUnits: units,
      units,
      totalThbInvested: totalThb,
      avgCostThb: h.avgCostThb ?? h.avgCost,
      ...(typeof h.price === 'number' && h.price > 0
        ? { price: h.price }
        : { price: h.avgCostThb ?? h.avgCost ?? 0, placeholderPrice: h.avgCostThb ?? h.avgCost ?? 0 }),
    }
  })
  delete (merged as { cash?: number }).cash
  // Stamped on save only; the data in memory doesn't carry it
  delete merged.dataSchema
  merged.liabilities = Array.isArray(merged.liabilities) ? merged.liabilities : []
  // Money used to be added and subtracted without rounding, leaving e.g. 1.1e-13 on a loan that was fully
  // paid, or -1e-13 on a wallet (shown as overdrawn, and never "exactly zero" for the hide-zero filter).
  // `+ 0` turns the -0 that rounding -1e-13 gives into 0.
  const satang = <T,>(n: T): T => (typeof n === 'number' && Number.isFinite(n) ? ((roundMoney(n) + 0) as T) : n)
  merged.liabilities = merged.liabilities.map((l) => {
    if (!l || (Object.is(satang(l.balance), l.balance) && Object.is(satang(l.lastPaidAmount), l.lastPaidAmount))) return l
    return { ...l, balance: satang(l.balance), ...(l.lastPaidAmount !== undefined ? { lastPaidAmount: satang(l.lastPaidAmount) } : {}) }
  })
  const roundBalance = <T extends { balance: number }>(entry: T): T => (Object.is(satang(entry.balance), entry.balance) ? entry : { ...entry, balance: satang(entry.balance) })
  merged.cashAccounts = merged.cashAccounts.map(roundBalance)
  if (Array.isArray(merged.spendCards)) merged.spendCards = merged.spendCards.map(roundBalance)
  // Required lists saved as null would crash the pages that read them
  if (!Array.isArray(merged.transfers)) merged.transfers = []
  if (!Array.isArray(merged.dividendRecords)) merged.dividendRecords = []
  // Optional: absent until the first THB → USD exchange; anything else is unreadable
  if (merged.fxExchanges !== undefined && !Array.isArray(merged.fxExchanges)) delete merged.fxExchanges
  // Recurring items whose wallet or card was deleted before the app paused them on delete
  if (Array.isArray(merged.spendRecurring)) merged.spendRecurring = syncRecurringAccounts(merged.spendRecurring, liveAccountIds(merged))
  // Fixed costs moved to Spend (recurring bills); copy the old list over once
  return importFixedCosts(merged)
}

/** True when this migrate() call just moved the old fixed costs into Spend, so the result must be saved back once */
export function justImportedFixedCosts(before: Partial<SpendiaryData> | null | undefined, after: SpendiaryData): boolean {
  return !before?.spendSettings?.fixedCostsImported && !!after.spendSettings?.fixedCostsImported
}
