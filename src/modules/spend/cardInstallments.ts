import type { Liability, SpendCard, SpendTransaction, SpendiaryData } from '../../lib/types'
import { roundMoney } from '../../lib/money'
import { cardCycle, followingStatement, parseTags, statementFor } from './logic'
import { isLoanDone, loanPaymentAmount } from './loans'
import { moveMoney } from './moveMoney'

/**
 * Card installments, billed the way the bank does: each installment is charged to the card on its
 * statement day and paid with the card bill, so there's nothing to Pay on the loan itself.
 *
 * A plan carries `nextStatement`, the statement the next installment posts on. On load (and whenever
 * the data changes) every statement that has closed since gets its installment: an expense on the
 * card dated that statement day, the loan's balance and count going down with it. Transaction ids
 * are fixed per installment (`inst-<loan>-<n>`), so two devices catching up never post one twice.
 */

type Cycle = Pick<SpendCard, 'statementDay' | 'dueDay'>

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** Billed to a card by the app, not paid by hand */
export const isCardBilled = (l: Pick<Liability, 'nextStatement'>): boolean => !!l.nextStatement

/** The card a plan is billed to, when it is card-billed and the card still exists */
export function billingCard<C extends Pick<SpendCard, 'id'>>(l: Liability, cards: C[]): C | undefined {
  return l.nextStatement && l.payFromId ? cards.find((c) => c.id === l.payFromId) : undefined
}

/** Id of the transaction for installment `n` of a plan */
export const installmentTxnId = (loanId: string, n: number) => `inst-${loanId}-${n}`

/**
 * Which statement a card plan's next installment bills on.
 * - Nothing paid yet: the statement its purchase day lands on (installment 1).
 * - Some paid already (a plan added part way through): the statement still open today, since the
 *   ones before it are already in the card's balance.
 */
export function startStatement(card: Cycle, opts: { startDate?: string; paid: number; today: string }): string {
  if (opts.paid > 0 || !opts.startDate) return statementFor(card, opts.today)
  return statementFor(card, opts.startDate)
}

/** The statement whose bill is due on `due` (the latest one closing on or before it) */
function statementDueOn(card: Cycle, due: string): string {
  const [y, m, d] = due.split('-').map(Number)
  const cyc = cardCycle(card, new Date(y, m - 1, d))
  return cyc.lastStatement === due ? statementFor(card, due) : cyc.lastStatement
}

/**
 * Where an installment plan on a card picks up when it moves to card billing (plans made before it
 * existed, paid with Pay). Never a statement that already holds one of its payments, so no bill
 * gets two installments of the same plan.
 */
export function resumeStatement(l: Liability, card: Cycle, txns: SpendTransaction[], today: string): string {
  const paid = l.paidInstallments ?? 0
  const onCard = txns.filter((t) => t.liabilityId === l.id && t.accountId === l.payFromId && t.type === 'expense')
  if (onCard.length > 0) {
    const billed = onCard.map((t) => (t.statement && t.statement > t.date ? t.statement : statementFor(card, t.date))).sort()
    return followingStatement(card, billed[billed.length - 1])
  }
  if (paid === 0 && l.firstDueDate) return statementDueOn(card, l.firstDueDate)
  return startStatement(card, { startDate: l.startDate ?? l.createdAt, paid, today })
}

/** Installment plans on a card that should be card-billed but aren't yet */
function plansToStart(d: SpendiaryData): Liability[] {
  const cards = d.spendCards ?? []
  return (d.liabilities ?? []).filter(
    (l) => l.category === 'installment' && !l.nextStatement && !!l.payFromId && cards.some((c) => c.id === l.payFromId) && !isLoanDone(l),
  )
}

/** A plan with an installment whose statement has closed by `today` */
function hasDue(l: Liability, cards: SpendCard[], today: string): boolean {
  return !!billingCard(l, cards) && !isLoanDone(l) && l.nextStatement! <= today
}

/** Anything for syncCardInstallments to do; cheap enough to ask on every render */
export function needsInstallmentSync(d: SpendiaryData, today: string): boolean {
  const cards = d.spendCards ?? []
  return plansToStart(d).length > 0 || (d.liabilities ?? []).some((l) => hasDue(l, cards, today))
}

/** The expense for one installment, on its statement day */
export function installmentTxn(l: Liability, n: number, amount: number, statement: string, now: string): SpendTransaction {
  const note = `${l.name} payment ${n}${l.totalInstallments ? `/${l.totalInstallments}` : ''}`
  return {
    id: installmentTxnId(l.id, n),
    type: 'expense',
    amount,
    categoryId: 'bills',
    accountId: l.payFromId,
    date: statement,
    note,
    tags: parseTags(note),
    liabilityId: l.id,
    createdAt: now,
  }
}

/**
 * Bring card installments up to date: start card billing for installment plans on a card, then post
 * every installment whose statement has closed by `today`. Returns `d` itself when nothing changed.
 */
export function syncCardInstallments(d: SpendiaryData, today: string, now = new Date().toISOString()): SpendiaryData {
  if (!needsInstallmentSync(d, today)) return d
  const cards = d.spendCards ?? []
  const txns = d.spendTransactions ?? []
  const have = new Set(txns.map((t) => t.id))
  const added: SpendTransaction[] = []
  const starting = new Set(plansToStart(d).map((l) => l.id))
  let changed = false

  const liabilities = (d.liabilities ?? []).map((orig) => {
    let l = orig
    if (starting.has(l.id)) {
      const card = cards.find((c) => c.id === l.payFromId)!
      l = { ...l, nextStatement: resumeStatement(l, card, txns, today), dueDay: card.dueDay }
      changed = true
    }
    const card = billingCard(l, cards)
    if (!card) return l
    // A guard against a statement that never moves on (bad card settings); 20 years of statements
    for (let i = 0; i < 240 && !isLoanDone(l) && l.nextStatement! <= today; i++) {
      const statement = l.nextStatement!
      const following = followingStatement(card, statement)
      // A statement that doesn't move on (unreadable card days) would post forever: leave it
      if (!ISO_DATE.test(following) || following <= statement) break
      const n = (l.paidInstallments ?? 0) + 1
      const amount = Math.min(loanPaymentAmount(l), roundMoney(l.balance))
      const id = installmentTxnId(l.id, n)
      if (!have.has(id)) {
        added.push(installmentTxn(l, n, amount, statement, now))
        have.add(id)
      }
      l = {
        ...l,
        balance: Math.max(0, roundMoney(l.balance - amount)),
        paidInstallments: n,
        lastPaidDate: statement,
        lastPaidAmount: amount,
        nextStatement: following,
        updatedAt: today,
      }
      changed = true
    }
    return l
  })
  if (!changed) return d

  return {
    ...d,
    ...(added.length ? moveMoney(d, added.map((t) => [t, 1])) : {}),
    ...(added.length ? { spendTransactions: [...txns, ...added] } : {}),
    liabilities,
  }
}

/**
 * Close a card plan early: the bank bills everything left on the next statement. Logged as one
 * expense on the card today; the plan is then done. Returns the data and the transaction (for Undo).
 */
export function payOffOnCard(d: SpendiaryData, loanId: string, today: string, now = new Date().toISOString()): { data: SpendiaryData; txn?: SpendTransaction } {
  const loans = d.liabilities ?? []
  const l = loans.find((x) => x.id === loanId)
  if (!l || !l.payFromId || isLoanDone(l)) return { data: d }
  const amount = roundMoney(l.balance)
  const note = `${l.name} paid off early`
  const txn: SpendTransaction = {
    id: `inst-${l.id}-payoff`,
    type: 'expense',
    amount,
    categoryId: 'bills',
    accountId: l.payFromId,
    date: today,
    note,
    tags: parseTags(note),
    liabilityId: l.id,
    createdAt: now,
  }
  const done: Liability = {
    ...l,
    balance: 0,
    paidInstallments: l.totalInstallments ?? l.paidInstallments,
    lastPaidDate: today,
    lastPaidAmount: amount,
    updatedAt: today,
  }
  return {
    data: {
      ...d,
      ...moveMoney(d, [[txn, 1]]),
      spendTransactions: [...(d.spendTransactions ?? []), txn],
      liabilities: loans.map((x) => (x.id === l.id ? done : x)),
    },
    txn,
  }
}

/** Id of an installment paid ahead of its statement */
export const earlyTxnId = (loanId: string, n: number) => `inst-${loanId}-${n}-early`

/**
 * Pay a card plan's next installment before its statement (straight to the bank, from a wallet): it counts
 * as paid now, and the statement it was due on (`nextStatement`) skips it, so the card bill never gets it too.
 * Returns the data and the transaction (for Undo).
 */
export function payAheadOnCard(
  d: SpendiaryData,
  loanId: string,
  p: { amount: number; accountId?: string; today: string; time?: string; now?: string },
): { data: SpendiaryData; txn?: SpendTransaction } {
  const loans = d.liabilities ?? []
  const l = loans.find((x) => x.id === loanId)
  const card = l && billingCard(l, d.spendCards ?? [])
  if (!l || !card || isLoanDone(l) || !(p.amount > 0)) return { data: d }
  const statement = l.nextStatement!
  const following = followingStatement(card, statement)
  if (!ISO_DATE.test(following) || following <= statement) return { data: d }
  const amount = roundMoney(Math.min(p.amount, l.balance))
  const n = (l.paidInstallments ?? 0) + 1
  const note = `${l.name} payment ${n}${l.totalInstallments ? `/${l.totalInstallments}` : ''} paid early`
  const txn: SpendTransaction = {
    id: earlyTxnId(l.id, n),
    type: 'expense',
    amount,
    categoryId: 'bills',
    accountId: p.accountId,
    date: p.today,
    ...(p.time ? { time: p.time } : {}),
    note,
    tags: parseTags(note),
    liabilityId: l.id,
    paysAhead: statement,
    createdAt: p.now ?? new Date().toISOString(),
  }
  const paid: Liability = {
    ...l,
    balance: Math.max(0, roundMoney(l.balance - amount)),
    paidInstallments: n,
    lastPaidDate: p.today,
    lastPaidAmount: amount,
    nextStatement: following,
    updatedAt: p.today,
  }
  return {
    data: {
      ...d,
      ...(p.accountId ? moveMoney(d, [[txn, 1]]) : {}),
      spendTransactions: [...(d.spendTransactions ?? []), txn],
      liabilities: loans.map((x) => (x.id === l.id ? paid : x)),
    },
    txn,
  }
}

/**
 * Deleting an early payment (from History) while it is still the plan's latest: the plan goes back one
 * installment and onto the statement it skipped. Returns undefined for any other transaction.
 */
export function unpayAhead(d: SpendiaryData, txn: SpendTransaction): SpendiaryData | undefined {
  if (!txn.paysAhead || !txn.liabilityId) return undefined
  const l = (d.liabilities ?? []).find((x) => x.id === txn.liabilityId)
  if (!l || !isCardBilled(l) || txn.id !== earlyTxnId(l.id, l.paidInstallments ?? 0)) return undefined
  const back: Liability = {
    ...l,
    balance: roundMoney(l.balance + txn.amount),
    paidInstallments: Math.max(0, (l.paidInstallments ?? 0) - 1),
    nextStatement: txn.paysAhead,
  }
  return { ...d, liabilities: (d.liabilities ?? []).map((x) => (x.id === l.id ? back : x)) }
}

/** Undo payOffOnCard or payAheadOnCard: the charge comes off the card and the plan is as it was */
export function undoPayOff(d: SpendiaryData, before: Liability, txn: SpendTransaction): SpendiaryData {
  const list = d.spendTransactions ?? []
  const logged = list.some((t) => t.id === txn.id)
  return {
    ...d,
    ...(logged ? moveMoney(d, [[txn, -1]]) : {}),
    spendTransactions: list.filter((t) => t.id !== txn.id),
    liabilities: (d.liabilities ?? []).map((x) => (x.id === before.id ? before : x)),
  }
}

/** Take every installment the app posted for a plan back off its card (for an Undo of the plan itself) */
export function dropPlanInstallments(d: SpendiaryData, planId: string): SpendiaryData {
  const list = d.spendTransactions ?? []
  const posted = list.filter((t) => t.liabilityId === planId && t.id.startsWith(`inst-${planId}-`))
  if (posted.length === 0) return d
  return {
    ...d,
    ...moveMoney(d, posted.map((t) => [t, -1])),
    spendTransactions: list.filter((t) => !posted.includes(t)),
  }
}

/** Undo adding a plan: it goes, with anything already posted for it */
export function removeNewPlan(d: SpendiaryData, planId: string): SpendiaryData {
  const next = dropPlanInstallments(d, planId)
  return { ...next, liabilities: (next.liabilities ?? []).filter((l) => l.id !== planId) }
}
