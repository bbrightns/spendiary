import type { SpendTransaction, SpendiaryData } from '../../lib/types'
import { trackRemovedMoves } from './accountRemoval'
import { applyToBalances } from './logic'

/**
 * Wallet and card balances after adding (1) or taking back (−1) these transactions. Money a change
 * would move on a deleted account is kept with its saved name, for an undo of the delete.
 */
export function moveMoney(d: SpendiaryData, moves: [SpendTransaction, 1 | -1][]): Pick<SpendiaryData, 'cashAccounts' | 'spendCards' | 'spendSettings'> {
  let balances = { cashAccounts: d.cashAccounts ?? [], spendCards: d.spendCards ?? [] }
  const before = d.spendSettings?.removedAccounts
  let removed = before
  for (const [txn, sign] of moves) {
    balances = applyToBalances(balances, txn, sign)
    removed = trackRemovedMoves(removed, txn, sign)
  }
  return { ...balances, ...(removed !== before ? { spendSettings: { ...d.spendSettings, removedAccounts: removed } } : {}) }
}
