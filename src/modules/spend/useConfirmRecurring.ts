import { useCallback } from 'react'
import type { SpendRecurring } from '../../lib/types'
import { thbExact } from '../../lib/format'
import { useToast } from '../../store/ToastContext'
import { paidDetail } from './billPaid'
import { doneWord, recurringSign } from './logic'
import { useSpend } from './useSpend'

/**
 * One tap "Paid" for a due recurring item: logs it at its usual amount and shows the Paid popup with Undo.
 * Shared by the Bills page and the Home "payments due" card, so both behave the same.
 */
export function useConfirmRecurring() {
  const { accountName, confirmRecurring, removeTransaction } = useSpend()
  const { showToast } = useToast()

  return useCallback(
    (rec: SpendRecurring, date: string) => {
      const txn = confirmRecurring(rec, date)
      // Undo deletes the logged transaction, which puts the bill back as due
      showToast(
        `${recurringSign(rec.type)}${thbExact(rec.amount)} · ${rec.name}`,
        'success',
        { label: 'Undo', onClick: () => removeTransaction(txn.id) },
        {
          popup: true,
          title: doneWord(rec.type),
          detail: paidDetail({
            rec,
            date,
            name: rec.name,
            amount: rec.amount,
            accountName:
              rec.type === 'transfer' ? `${accountName(rec.accountId) ?? '—'} → ${accountName(rec.toAccountId) ?? '—'}` : accountName(rec.accountId),
            categoryId: rec.categoryId,
            subcategory: rec.subcategory,
          }),
        },
      )
    },
    [accountName, confirmRecurring, removeTransaction, showToast],
  )
}
