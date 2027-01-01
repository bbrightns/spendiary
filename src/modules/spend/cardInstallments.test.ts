import { describe, expect, it } from 'vitest'
import type { Liability, SpendCard, SpendTransaction, SpendiaryData } from '../../lib/types'
import { needsInstallmentSync, payAheadOnCard, payOffOnCard, removeNewPlan, resumeStatement, startStatement, syncCardInstallments, undoPayOff } from './cardInstallments'
import { isLiabilityActionableThisMonth } from '../../lib/calc'
import { removeTransactionData } from './useSpend'

// Statement on the 25th, due on the 10th of the month after
const card: SpendCard = { id: 'c1', name: 'KTC', color: 'x', creditLimit: 100_000, balance: 0, statementDay: 25, dueDay: 10 }
const plan = (p: Partial<Liability> = {}): Liability => ({
  id: 'p1',
  name: 'Phone',
  category: 'installment',
  balance: 30_000,
  originalBalance: 30_000,
  monthlyPayment: 3_000,
  isInstallment: true,
  totalInstallments: 10,
  paidInstallments: 0,
  payFromId: 'c1',
  createdAt: '2026-11-08',
  ...p,
})
const data = (loans: Liability[], txns: SpendTransaction[] = [], cards = [card]) =>
  ({ cashAccounts: [], spendCards: cards, spendTransactions: txns, liabilities: loans }) as unknown as SpendiaryData
const NOW = '2026-12-01T00:00:00Z'

describe('startStatement', () => {
  it('bills installment 1 on the statement the purchase lands on', () => {
    expect(startStatement(card, { startDate: '2026-11-08', paid: 0, today: '2026-12-01' })).toBe('2026-11-25')
    expect(startStatement(card, { startDate: '2026-11-25', paid: 0, today: '2026-12-01' })).toBe('2026-11-25')
    expect(startStatement(card, { startDate: '2026-11-26', paid: 0, today: '2026-12-01' })).toBe('2026-12-25')
  })
  it('a plan part way through picks up on the statement still open', () => {
    expect(startStatement(card, { startDate: '2026-03-01', paid: 4, today: '2026-12-01' })).toBe('2026-12-25')
  })
})

describe('syncCardInstallments', () => {
  it('posts every installment whose statement has closed, on the card, dated the statement day', () => {
    const d = syncCardInstallments(data([plan({ nextStatement: '2026-10-25' })]), '2026-12-01', NOW)
    expect(d.spendTransactions?.map((t) => [t.id, t.date, t.amount, t.accountId])).toEqual([
      ['inst-p1-1', '2026-10-25', 3_000, 'c1'],
      ['inst-p1-2', '2026-11-25', 3_000, 'c1'],
    ])
    expect(d.spendTransactions?.[0]).toMatchObject({ type: 'expense', categoryId: 'bills', liabilityId: 'p1', note: 'Phone payment 1/10' })
    expect(d.spendCards?.[0].balance).toBe(6_000)
    expect(d.liabilities?.[0]).toMatchObject({ balance: 24_000, paidInstallments: 2, nextStatement: '2026-12-25', lastPaidDate: '2026-11-25' })
  })

  it('posts on the statement day itself', () => {
    const d = syncCardInstallments(data([plan({ nextStatement: '2026-12-25' })]), '2026-12-25', NOW)
    expect(d.spendTransactions).toHaveLength(1)
  })

  it('returns the same data when nothing is due', () => {
    const d = data([plan({ nextStatement: '2026-12-25' })])
    expect(needsInstallmentSync(d, '2026-12-01')).toBe(false)
    expect(syncCardInstallments(d, '2026-12-01')).toBe(d)
  })

  it('runs twice without posting twice', () => {
    const once = syncCardInstallments(data([plan({ nextStatement: '2026-10-25' })]), '2026-12-01', NOW)
    expect(syncCardInstallments(once, '2026-12-01', NOW)).toBe(once)
  })

  it('skips an installment another device already posted, keeping the loan in step', () => {
    const posted: SpendTransaction = { id: 'inst-p1-1', type: 'expense', amount: 3_000, accountId: 'c1', date: '2026-11-25', createdAt: NOW, liabilityId: 'p1' }
    const d = syncCardInstallments(data([plan({ nextStatement: '2026-11-25' })], [posted]), '2026-12-01', NOW)
    expect(d.spendTransactions).toHaveLength(1)
    expect(d.spendCards?.[0].balance).toBe(0)
    expect(d.liabilities?.[0].paidInstallments).toBe(1)
  })

  it('stops at the last installment, which clears the rounding', () => {
    const l = plan({ balance: 10_000, originalBalance: 10_000, monthlyPayment: 3_333.33, totalInstallments: 3, nextStatement: '2026-09-25' })
    const d = syncCardInstallments(data([l]), '2027-06-01', NOW)
    expect(d.spendTransactions?.map((t) => t.amount)).toEqual([3_333.33, 3_333.33, 3_333.34])
    expect(d.liabilities?.[0]).toMatchObject({ balance: 0, paidInstallments: 3 })
  })

  it('leaves the data as it is when a card\'s days are unreadable, so it never posts forever', () => {
    const broken = { ...card, statementDay: Number.NaN }
    const d = data([plan({ nextStatement: '2026-10-25' })], [], [broken])
    expect(syncCardInstallments(d, '2026-12-01')).toBe(d)
  })

  it('leaves a plan alone when its card is gone', () => {
    const d = data([plan({ nextStatement: '2026-10-25' })], [], [])
    expect(syncCardInstallments(d, '2026-12-01')).toBe(d)
  })

  it('a card-billed plan has no Pay of its own', () => {
    expect(isLiabilityActionableThisMonth(plan({ nextStatement: '2026-12-25', dueDay: 10 }), new Date(2026, 11, 8))).toBe(false)
  })
})

describe('moving older card plans to card billing', () => {
  it('starts a plan with nothing paid on the statement its first payment is due from', () => {
    const d = syncCardInstallments(data([plan({ firstDueDate: '2026-12-10' })]), '2026-12-01', NOW)
    expect(d.spendTransactions?.map((t) => t.date)).toEqual(['2026-11-25'])
    expect(d.liabilities?.[0]).toMatchObject({ paidInstallments: 1, nextStatement: '2026-12-25', dueDay: 10 })
  })

  it('carries on after the statement holding its last Pay, never billing that one twice', () => {
    const paid: SpendTransaction = { id: 'x', type: 'expense', amount: 3_000, accountId: 'c1', date: '2026-11-10', createdAt: NOW, liabilityId: 'p1' }
    expect(resumeStatement(plan({ paidInstallments: 2 }), card, [paid], '2026-12-01')).toBe('2026-12-25')
    const d = syncCardInstallments(data([plan({ paidInstallments: 2, balance: 24_000 })], [paid]), '2026-12-01', NOW)
    expect(d.spendTransactions).toHaveLength(1)
    expect(d.liabilities?.[0].nextStatement).toBe('2026-12-25')
  })

  it('a plan entered part way, with no payments logged, starts on the open statement', () => {
    expect(resumeStatement(plan({ paidInstallments: 3, createdAt: '2026-06-01' }), card, [], '2026-12-01')).toBe('2026-12-25')
  })

  it('leaves loans, plans paid from a wallet and finished plans alone', () => {
    const d = data([
      plan({ id: 'a', category: 'personal_loan' }),
      plan({ id: 'b', payFromId: 'wallet' }),
      plan({ id: 'c', balance: 0, paidInstallments: 10 }),
    ])
    expect(syncCardInstallments(d, '2026-12-01')).toBe(d)
  })
})

describe('deleting a billed installment', () => {
  it('takes it off the card but keeps the plan where it is (the bank billed it)', () => {
    const d = syncCardInstallments(data([plan({ nextStatement: '2026-11-25' })]), '2026-12-01', NOW)
    const after = removeTransactionData(d, 'inst-p1-1')
    expect(after.spendCards?.[0].balance).toBe(0)
    expect(after.liabilities?.[0]).toMatchObject({ paidInstallments: 1, balance: 27_000 })
    // and it isn't posted again
    expect(syncCardInstallments(after, '2026-12-01')).toBe(after)
  })
})

describe('payOffOnCard', () => {
  it('charges what is left to the card and closes the plan; Undo puts both back', () => {
    const before = plan({ nextStatement: '2026-12-25', paidInstallments: 2, balance: 24_000 })
    const d = data([before])
    const { data: paid, txn } = payOffOnCard(d, 'p1', '2026-12-01', NOW)
    expect(txn).toMatchObject({ amount: 24_000, accountId: 'c1', date: '2026-12-01' })
    expect(paid.spendCards?.[0].balance).toBe(24_000)
    expect(paid.liabilities?.[0]).toMatchObject({ balance: 0, paidInstallments: 10 })
    expect(syncCardInstallments(paid, '2027-12-01')).toBe(paid)
    const back = undoPayOff(paid, before, txn!)
    expect(back.spendCards?.[0].balance).toBe(0)
    expect(back.spendTransactions).toHaveLength(0)
    expect(back.liabilities?.[0]).toEqual(before)
  })
})

describe('payAheadOnCard', () => {
  const wallet = { id: 'k', name: 'KBank', balance: 10_000 }
  const withWallet = (loans: Liability[]) => ({ ...data(loans), cashAccounts: [wallet] }) as unknown as SpendiaryData

  it('pays this round from a wallet now; that statement skips it, the next one bills the one after', () => {
    const before = plan({ nextStatement: '2026-12-25', paidInstallments: 3, balance: 21_000 })
    const { data: paid, txn } = payAheadOnCard(withWallet([before]), 'p1', { amount: 3_000, accountId: 'k', today: '2026-12-20', now: NOW })
    expect(txn).toMatchObject({ amount: 3_000, accountId: 'k', date: '2026-12-20', paysAhead: '2026-12-25', liabilityId: 'p1' })
    expect(paid.cashAccounts[0].balance).toBe(7_000)
    expect(paid.liabilities?.[0]).toMatchObject({ balance: 18_000, paidInstallments: 4, nextStatement: '2027-01-25' })
    // The Dec statement closes: nothing posts to the card for it
    const dec = syncCardInstallments(paid, '2026-12-26', NOW)
    expect(dec).toBe(paid)
    expect(dec.spendCards?.[0].balance).toBe(0)
    // Jan statement bills installment 5, not 4 again
    const jan = syncCardInstallments(paid, '2027-01-26', NOW)
    const posted = jan.spendTransactions?.filter((t) => t.accountId === 'c1') ?? []
    expect(posted).toHaveLength(1)
    expect(posted[0]).toMatchObject({ id: 'inst-p1-5', amount: 3_000, date: '2027-01-25' })
    expect(jan.liabilities?.[0]).toMatchObject({ balance: 15_000, paidInstallments: 5 })
  })

  it('Undo puts the wallet and the plan back', () => {
    const before = plan({ nextStatement: '2026-12-25', paidInstallments: 3, balance: 21_000 })
    const d = withWallet([before])
    const { data: paid, txn } = payAheadOnCard(d, 'p1', { amount: 3_000, accountId: 'k', today: '2026-12-20', now: NOW })
    const back = undoPayOff(paid, before, txn!)
    expect(back.cashAccounts[0].balance).toBe(10_000)
    expect(back.spendTransactions).toHaveLength(0)
    expect(back.liabilities?.[0]).toEqual(before)
  })

  it('deleting it from History puts the plan back on the statement it skipped', () => {
    const before = plan({ nextStatement: '2026-12-25', paidInstallments: 3, balance: 21_000 })
    const { data: paid, txn } = payAheadOnCard(withWallet([before]), 'p1', { amount: 3_000, accountId: 'k', today: '2026-12-20', now: NOW })
    const back = removeTransactionData(paid, txn!.id)
    expect(back.cashAccounts[0].balance).toBe(10_000)
    expect(back.liabilities?.[0]).toMatchObject({ balance: 21_000, paidInstallments: 3, nextStatement: '2026-12-25' })
  })

  it('the last installment closes the plan; a plan not on a card is left alone', () => {
    const last = plan({ nextStatement: '2026-12-25', paidInstallments: 9, balance: 3_000 })
    const { data: paid } = payAheadOnCard(withWallet([last]), 'p1', { amount: 5_000, accountId: 'k', today: '2026-12-20', now: NOW })
    expect(paid.liabilities?.[0]).toMatchObject({ balance: 0, paidInstallments: 10 })
    expect(paid.spendTransactions?.[0].amount).toBe(3_000)
    expect(syncCardInstallments(paid, '2027-06-01')).toBe(paid)
    const byHand = withWallet([plan({ payFromId: 'k' })])
    expect(payAheadOnCard(byHand, 'p1', { amount: 3_000, accountId: 'k', today: '2026-12-20' }).txn).toBeUndefined()
  })
})

describe('removeNewPlan', () => {
  it('Undo of a new plan takes back what the card already billed for it', () => {
    const d = syncCardInstallments(data([plan({ nextStatement: '2026-11-25' })]), '2026-12-01', NOW)
    const back = removeNewPlan(d, 'p1')
    expect(back.liabilities).toHaveLength(0)
    expect(back.spendTransactions).toHaveLength(0)
    expect(back.spendCards?.[0].balance).toBe(0)
  })
})
