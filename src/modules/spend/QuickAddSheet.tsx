import { useEffect, useRef, useState } from 'react'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { FormActions } from '../../components/forms/FormActions'
import { TransactionDateField } from '../../components/forms/TransactionDateField'
import { useToast } from '../../store/ToastContext'
import { celebrateSave } from '../../components/ui/saveBurstEvent'
import { useData } from '../../store/DataContext'
import { localDateStr, localTimeStr, money, thb, thbExact, thbSigned } from '../../lib/format'
import type { Liability, SpendSettings, SpendTransaction, SpendTxnType } from '../../lib/types'
import { categoriesFor, getCategory } from './categories'
import { notePlaceholder } from './notePlaceholder'
import { bigExpenseRule, canConvertCharge, doneWord, followingStatement, inPeriod, isBigExpense, isNearCutoff, noteTitle, periodFor, statementFor, walletOverdraw } from './logic'
import { TYPE_ACTIVE } from './tones'
import { useSpend, type PayMethod } from './useSpend'
import { NOT_TRACKED, PayMethodPicker } from './PayMethodPicker'
import { TransferAccountsField } from './TransferAccountsField'
import { SwitchVisual } from '../../components/ui/SwitchVisual'
import { CategoryPicker } from './CategoryPicker'
import { NoteField } from './NoteField'
import { paidDetail } from './billPaid'
import { firstInstallmentDue, installmentAmount, nextInstallmentDue } from './loans'
import { SHEET_EVENTS, type QuickAddDetail } from './sheetEvents'
import { AlertIcon, CalculatorIcon } from '../../components/icons'
import { IconButton } from '../../components/ui/IconButton'
import { afterTap } from '../../lib/afterTap'
import { NumberField } from '../../components/ui/Field'
import { isValidRate } from '../../lib/fx'
import { resolveExchange } from '../../lib/fxExchange'
import { fieldNumber } from '../../lib/usdTrade'
import { OPERATORS, appendOperator, cleanAmountInput, evalAmount, hasOperator, settleAmount } from './amountExpr'

const OPEN_EVENT = SHEET_EVENTS.quickAdd

const TYPE_OPTIONS = [
  { value: 'expense' as const, label: 'Expense', activeClassName: TYPE_ACTIVE.expense },
  { value: 'income' as const, label: 'Income', activeClassName: TYPE_ACTIVE.income },
  { value: 'transfer' as const, label: 'Transfer', activeClassName: TYPE_ACTIVE.transfer },
]

const AMOUNT_COLOR: Record<SpendTxnType, string> = {
  expense: 'text-ink',
  income: 'text-gain-ink',
  transfer: 'text-brand-ink',
}

const OPERATOR_LABEL: Record<(typeof OPERATORS)[number], string> = { '+': 'Plus', '−': 'Minus', '×': 'Times', '÷': 'Divided by' }

/** Keeps focus (and the phone keyboard) in the amount while an operator button is tapped */
const keepFocus = (e: { preventDefault: () => void }) => e.preventDefault()

/** Smaller type as a sum gets longer, so it stays on one line in a phone-wide sheet */
const amountSize = (len: number) => (len > 13 ? 'text-3xl' : len > 9 ? 'text-4xl' : 'text-5xl')

const NO_WALLET = NOT_TRACKED

/** Current local time as HH:mm */
const nowTime = () => localTimeStr()

const shortDue = (iso: string) => {
  if (!iso) return ''
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/** Preselected "from" / "to" for a new entry: the default method first, then habit. */
function pickDefaults(type: SpendTxnType, txns: SpendTransaction[], methods: PayMethod[], settings: SpendSettings) {
  const valid = (id?: string) => (id && methods.some((m) => m.id === id) ? id : undefined)
  const isCash = (id?: string) => methods.find((m) => m.id === id)?.kind === 'cash'
  const cash = methods.filter((m) => m.kind === 'cash')
  const firstCash = cash.find((m) => !m.locked)?.id ?? cash[0]?.id
  const def = valid(settings.defaultAccountId)
  const lastUsed = (t: SpendTxnType) => valid(txns.find((x) => x.type === t && x.accountId)?.accountId)

  if (type === 'expense') {
    return { from: def ?? lastUsed('expense') ?? methods.find((m) => !m.locked)?.id ?? NO_WALLET, to: NO_WALLET }
  }
  if (type === 'income') {
    return { from: (isCash(def) ? def : undefined) ?? lastUsed('income') ?? firstCash ?? NO_WALLET, to: NO_WALLET }
  }
  const from = (isCash(def) ? def : undefined) ?? firstCash ?? NO_WALLET
  // Paying a card bill is the most common transfer, so suggest a card first
  const to = methods.find((m) => m.kind === 'card')?.id ?? cash.find((m) => m.id !== from)?.id ?? NO_WALLET
  return { from, to }
}

export function QuickAddSheet() {
  const { transactions, methods, cards, settings, recurring, addTransaction, updateTransaction, removeTransaction, convertToInstallment, undoInstallment, undoNewPlan } =
    useSpend()
  const { data, usdThb, exchangeToUsd, setLiabilities } = useData()
  const { showToast } = useToast()

  const [open, setOpen] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [fromRecurring, setFromRecurring] = useState<QuickAddDetail['recurring'] | null>(null)
  const [type, setType] = useState<SpendTxnType>('expense')
  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState('food')
  const [accountId, setAccountId] = useState(NO_WALLET)
  const [toAccountId, setToAccountId] = useState(NO_WALLET)
  const [date, setDate] = useState(localDateStr())
  const [time, setTime] = useState('')
  const [subcategory, setSubcategory] = useState('')
  const [note, setNote] = useState('')
  const [alreadyIn, setAlreadyIn] = useState(false)
  // Card charge the bank posted on a later statement (see SpendTransaction.statement)
  const [statement, setStatement] = useState<string | undefined>()
  // A one-off kept out of the daily budget (offered only for big expenses)
  const [outside, setOutside] = useState(false)
  // Income that is someone paying you back: it lowers an expense category instead of counting as income
  const [paidBack, setPaidBack] = useState(false)
  // Card purchase paid off in monthly installments (off unless picked)
  const [split, setSplit] = useState(false)
  const [months, setMonths] = useState(10)
  const [hint, setHint] = useState<string | undefined>()
  // Editing a loan payment: its transfer goes to the loan, so there's no "to" wallet to pick
  const [loanPayment, setLoanPayment] = useState(false)
  // A transfer into a USD account (an exchange): the dollars received or the rate, either one
  const [usdIn, setUsdIn] = useState<number | string | ''>('')
  const [fxRate, setFxRate] = useState<number | string | ''>('')
  const amountRef = useRef<HTMLInputElement>(null)
  // The + − × ÷ = row: hidden until the calculator button opens it (sums are rare)
  const [calcOpen, setCalcOpen] = useState(false)

  // Latest values for the event listener without re-subscribing on every keystroke
  const stateRef = useRef({ transactions, methods, settings })
  stateRef.current = { transactions, methods, settings }

  useEffect(() => {
    function onOpen(e: Event) {
      const detail = (e as CustomEvent<QuickAddDetail>).detail ?? {}
      const { transactions: txns, methods: ms, settings: st } = stateRef.current
      const existing = detail.editId ? txns.find((t) => t.id === detail.editId) : undefined
      // Editing fills from the saved transaction; a recurring occurrence fills from its template
      const source = existing ?? detail.prefill
      setFromRecurring(existing ? null : detail.recurring ?? null)
      setLoanPayment(!!existing?.liabilityId)
      setHint(existing ? undefined : detail.hint)
      setUsdIn('')
      setFxRate('')

      if (source) {
        setEditId(existing?.id ?? null)
        setType(source.type)
        setAmount(String(source.amount))
        setCategoryId(source.categoryId ?? categoriesFor(source.type)[0]?.id ?? '')
        setAccountId(source.accountId ?? NO_WALLET)
        setToAccountId(source.toAccountId ?? NO_WALLET)
        setDate(source.date)
        setTime(source.time ?? '')
        setSubcategory(source.subcategory ?? '')
        setNote(source.note ?? '')
        setAlreadyIn(!!existing?.alreadyInBalance)
        setStatement(existing?.statement)
        setOutside(!!existing?.outsideBudget)
        setPaidBack(!!existing?.paidBack)
        setSplit(false)
      } else {
        const draft = detail.draft ?? {}
        const t = draft.type ?? detail.type ?? 'expense'
        const d = pickDefaults(t, txns, ms, st)
        setEditId(null)
        setType(t)
        setAmount(draft.amount ? String(draft.amount) : '')
        setCategoryId(draft.categoryId ?? categoriesFor(t)[0]?.id ?? '')
        // Started from a wallet: it's the "from" side; a transfer then goes to another wallet first
        const from = draft.accountId && ms.some((m) => m.id === draft.accountId) ? draft.accountId : d.from
        const otherCash = ms.filter((m) => m.kind === 'cash' && m.id !== from).sort((a, b) => Number(!!a.locked) - Number(!!b.locked))[0]?.id
        setAccountId(from)
        setToAccountId(t === 'transfer' && draft.accountId ? otherCash ?? (d.to !== from ? d.to : NO_WALLET) : d.to === from ? NO_WALLET : d.to)
        setDate(detail.date && /^\d{4}-\d{2}-\d{2}$/.test(detail.date) ? detail.date : localDateStr())
        setTime(nowTime())
        setSubcategory('')
        setNote(draft.note ?? '')
        setAlreadyIn(false)
        setStatement(undefined)
        setOutside(false)
        setPaidBack(false)
        setSplit(false)
        setMonths(10)
      }
      // Each opening starts with the operator buttons hidden
      setCalcOpen(false)
      setOpen(true)
    }
    window.addEventListener(OPEN_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_EVENT, onOpen)
  }, [])

  // The modal focuses its close button first; the amount is what you type, so take focus
  useEffect(() => {
    if (!open) return
    const t = window.setTimeout(() => amountRef.current?.focus(), 60)
    return () => window.clearTimeout(t)
  }, [open])

  // The amount can be a sum ("120+45"); everything below works with its result
  const isSum = hasOperator(amount)
  const showCalc = calcOpen || isSum
  const value = evalAmount(amount) ?? NaN
  const amountValid = Number.isFinite(value) && value > 0
  // A new transfer can go into a USD account too: that's an exchange, saved with its rate (store/actions/fx.ts)
  const usdAccounts = (data.cashAccounts ?? []).filter((a) => a.currency === 'USD' && !a.archived)
  const toMethods: PayMethod[] = editId || loanPayment
    ? methods
    : [...methods, ...usdAccounts.map((a) => ({ id: a.id, kind: 'cash' as const, name: `${a.name} (USD)`, color: a.color, balance: a.balance, currency: 'USD' as const }))]
  const toUsd = type === 'transfer' && !editId && usdAccounts.find((a) => a.id === toAccountId)
  const liveFx = isValidRate(usdThb) ? usdThb : 0
  const exchange = toUsd && amountValid
    ? resolveExchange(value, fieldNumber(usdIn), fieldNumber(fxRate) > 0 ? fieldNumber(fxRate) : fieldNumber(usdIn) > 0 ? 0 : liveFx)
    : null
  // Baht only leave a wallet (not a card) for an exchange
  const fromWallet = methods.find((m) => m.id === accountId)?.kind === 'cash'
  const transferValid =
    type !== 'transfer' ||
    (loanPayment
      ? accountId !== NO_WALLET
      : accountId !== NO_WALLET && toAccountId !== NO_WALLET && accountId !== toAccountId && (!toUsd || (fromWallet && exchange !== null)))
  const canSave = amountValid && transferValid
  const saveHint = !amountValid ? (isSum && Number.isFinite(value) ? 'The sum must be more than ฿0' : 'Enter an amount') : !transferValid ? (loanPayment ? 'Pick the account you pay from' : toUsd && !fromWallet ? 'Exchange from a wallet, not a card' : toUsd ? 'Enter the dollars received or the rate' : 'Pick two different accounts') : undefined
  // Installments: a card expense of ฿1,000 or more, new or already logged (not a recurring bill or a loan payment)
  const card = cards.find((c) => c.id === accountId)
  const editing = editId ? transactions.find((t) => t.id === editId) : undefined
  // Which bill a card charge lands on: by its date, or the next one when made just before the cut-off
  const naturalStatement = card ? statementFor(card, date) : ''
  const laterStatement = card ? followingStatement(card, naturalStatement) : ''
  const canSplit =
    !fromRecurring && !loanPayment && !editing?.recurring && !editing?.source && !editing?.liabilityId && type === 'expense' && !!card && amountValid && value >= 1000
  // Banks convert a charge only until its bill is due
  const splitBlocked = canSplit && !!editId && !canConvertCharge(card, statement ?? naturalStatement)
  const splitting = canSplit && split && !splitBlocked
  const billsLater = !!card && statement === laterStatement
  const showBillsOn = !!card && type !== 'transfer' && !splitting && (isNearCutoff(card, date) || billsLater)
  const perMonth = splitting ? installmentAmount(value, months) : 0
  const firstDue = splitting && card ? firstInstallmentDue(card, date) : ''
  // Converting: installment 1 takes the charge's place on its bill (by its own date, or the later statement it was moved to on
  // the same card), so installment 2 is due with the bill after that one
  const convertedOn = splitting && card && editing ? (editing.accountId === card.id && editing.statement) || statementFor(card, editing.date) : ''
  const nextDue = convertedOn && card ? nextInstallmentDue(card, convertedOn) : ''
  // A past date may already be in the balance the wallet / card shows today
  const backdated = date < localDateStr()
  const touchesBalance = accountId !== NO_WALLET || (type === 'transfer' && toAccountId !== NO_WALLET)
  // Picked the wrong wallet? Say so before saving, but never block: the app's balance can lag the bank's
  const overdraw = amountValid && !splitting
    ? walletOverdraw(
        methods.filter((m) => m.kind === 'cash'),
        {
          type,
          amount: value,
          accountId: accountId || undefined,
          toAccountId: type === 'transfer' ? toAccountId || undefined : undefined,
          alreadyInBalance: backdated && touchesBalance && alreadyIn,
        },
        editId ? transactions.find((t) => t.id === editId) : undefined,
      )
    : undefined
  const overdrawName = overdraw && methods.find((m) => m.id === overdraw.accountId)?.name
  const isPaidBack = type === 'income' && paidBack
  // A big one-off (from the amount or days of budget chosen in Settings) asks whether it belongs in the daily budget.
  // An entry already kept out, or switched on here, keeps the switch, so it can be put back and never vanishes unseen
  // when the amount is lowered.
  const spendPeriod = periodFor(date, settings.cycle)
  const big = amountValid && isBigExpense(value, settings.monthlyBudget ?? 0, spendPeriod, bigExpenseRule(settings.bigExpenseRule))
  const wasOutside = !!editId && !!transactions.find((t) => t.id === editId)?.outsideBudget
  // Money paid back for a one-off kept outside the budget must stay outside too, or it would give the budget money
  // back that it never spent. Asked only when such a one-off exists that month (not per category, so picking a
  // category below never makes the switch appear and push the picker down under the finger).
  const repaysOutside =
    isPaidBack && transactions.some((t) => t.type === 'expense' && t.outsideBudget && inPeriod(spendPeriod, t.date))
  const offerOutside =
    (type === 'expense' && !splitting && (big || wasOutside || outside)) || (isPaidBack && (repaysOutside || wasOutside || outside))
  // Hidden again (type changed): it doesn't apply
  const keepOut = offerOutside && outside
  // Paid back money comes off a spending category, so it picks from those
  const togglePaidBack = () => {
    const next = !paidBack
    setPaidBack(next)
    // The switch means something else for money paid back
    setOutside(false)
    const kind = next ? 'expense' : 'income'
    if (getCategory(categoryId)?.type !== kind) {
      setCategoryId(categoriesFor(kind)[0]?.id ?? '')
      setSubcategory('')
    }
  }

  const changeType = (t: SpendTxnType) => {
    setType(t)
    setPaidBack(false)
    // Tapping the type it already has changes nothing, so a switch already on stays on
    if (t !== type) setOutside(false)
    if (t !== 'transfer' && getCategory(categoryId)?.type !== t) {
      setCategoryId(categoriesFor(t)[0]?.id ?? '')
      setSubcategory('')
    }
    // New entries follow the defaults for the new type; edits keep what was recorded
    if (!editId) {
      const d = pickDefaults(t, transactions, methods, settings)
      setAccountId(d.from)
      setToAccountId(d.to)
    }
  }

  /**
   * Bought on installment: nothing is spent today, so it becomes an installment plan paid each month
   * from the card. Editing a logged charge converts it: the charge comes off the card for the plan.
   */
  const saveInstallment = () => {
    if (!card) return
    const total = Math.round(value * 100) / 100
    const today = localDateStr()
    const id = `lib-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const name = noteTitle(note, subcategory) || getCategory(categoryId)?.label || 'Installment'
    const plan: Liability = {
      id,
      name,
      category: 'installment',
      balance: total,
      originalBalance: total,
      monthlyPayment: perMonth,
      isInstallment: true,
      totalInstallments: months,
      paidInstallments: 0,
      dueDay: card.dueDay,
      firstDueDate: firstDue,
      // The card bills each installment itself, starting with the statement this purchase lands on
      startDate: date,
      nextStatement: naturalStatement,
      payFromId: card.id,
      lender: card.name,
      note: note.trim() || undefined,
      createdAt: today,
      updatedAt: today,
    }
    const message = `${thbExact(total)} split into ${months} × ${thb(perMonth, true)} on ${card.name}`
    if (editId) {
      // Installment 1 replaces the charge now, so the plan starts one paid with the next due next month
      const done = convertToInstallment(editId, {
        ...plan,
        balance: Math.round((total - perMonth) * 100) / 100,
        paidInstallments: 1,
        firstDueDate: nextDue,
        nextStatement: followingStatement(card, convertedOn),
      })
      showToast(message, 'success', done ? { label: 'Undo', onClick: () => undoInstallment(done.original, done.first, id) } : undefined)
    } else {
      setLiabilities([...(data.liabilities ?? []), plan])
      showToast(message, 'success', { label: 'Undo', onClick: () => undoNewPlan(id) })
    }
    setOpen(false)
  }

  const save = () => {
    if (!canSave) return
    if (splitting) return saveInstallment()
    if (toUsd && exchange) {
      // Dollars already there with no known cost count at today's rate, so the new ones aren't lost in an unknown cost
      const opening = toUsd.thbCost === undefined && toUsd.balance > 0 && liveFx > 0 ? Math.round(toUsd.balance * liveFx * 100) / 100 : undefined
      exchangeToUsd({ fromAccountId: accountId, toAccountId: toUsd.id, thb: exchange.thb, usd: exchange.usd, date, openingThbCost: opening })
      showToast(`${thbExact(exchange.thb)} → ${money(exchange.usd, 'USD', true)} · ${toUsd.name}`)
      setOpen(false)
      return
    }
    const input = {
      type,
      amount: Math.round(value * 100) / 100,
      categoryId: type === 'transfer' ? undefined : categoryId,
      accountId: accountId || undefined,
      toAccountId: type === 'transfer' ? toAccountId || undefined : undefined,
      date,
      time: time || undefined,
      subcategory: type === 'transfer' ? undefined : subcategory || undefined,
      note: note.trim() || undefined,
      alreadyInBalance: backdated && touchesBalance && alreadyIn ? true : undefined,
      // Always set, so an edit can clear it
      outsideBudget: keepOut ? true : undefined,
      paidBack: isPaidBack ? true : undefined,
      // Always set, so an edit can clear it (or drop one left stale by a new date or card)
      statement: showBillsOn && billsLater ? laterStatement : undefined,
    }
    if (editId) {
      updateTransaction(editId, input)
      showToast('Transaction updated')
    } else {
      const txn = addTransaction(input, fromRecurring ? { id: fromRecurring.id, date: fromRecurring.date } : undefined)
      celebrateSave()
      const label = type === 'transfer' ? 'Transfer' : `${getCategory(categoryId)?.label ?? ''}${isPaidBack ? ' paid back' : ''}`
      const sign = type === 'income' ? '+' : type === 'expense' ? '−' : ''
      if (fromRecurring) {
        // Like marking it paid from the bills card: Undo puts the bill back as due
        showToast(
          `${sign}${thbExact(input.amount)} · ${fromRecurring.name}`,
          'success',
          { label: 'Undo', onClick: () => removeTransaction(txn.id) },
          {
            popup: true,
            title: doneWord(type),
            // What was actually logged, which may differ from the bill's usual amount or wallet
            detail: paidDetail({
              rec: recurring.find((r) => r.id === fromRecurring.id),
              date: fromRecurring.date,
              name: fromRecurring.name,
              amount: input.amount,
              accountName:
                type === 'transfer'
                  ? `${methods.find((m) => m.id === input.accountId)?.name ?? '—'} → ${methods.find((m) => m.id === input.toAccountId)?.name ?? '—'}`
                  : methods.find((m) => m.id === input.accountId)?.name,
              categoryId: input.categoryId,
              subcategory: input.subcategory,
            }),
          },
        )
      } else showToast(`${sign}${thbExact(input.amount)} · ${label}`)
    }
    setOpen(false)
  }

  const remove = () => {
    if (!editId) return
    removeTransaction(editId)
    showToast('Transaction deleted', 'info')
    setOpen(false)
  }

  const pickerProps = {
    methods,
    favoriteIds: settings.favoriteAccountIds ?? [],
    defaultId: settings.defaultAccountId,
  }

  return (
    <>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editId ? 'Edit transaction' : fromRecurring ? fromRecurring.name : 'Quick add'}
        description={fromRecurring ? `Mark as ${doneWord(type).toLowerCase()}. Adjust the amount if this one was different.` : hint}
        size="md"
        footer={<FormActions editing={!!editId} canSave={canSave} onSave={save} onDelete={remove} hint={saveHint} />}
      >
        <div className="space-y-5">
          <SegmentedControl options={TYPE_OPTIONS} value={type} onChange={changeType} ariaLabel="Transaction type" />

          {/* Amount: a plain number or a short sum, worked out when you leave the field */}
          <div
            className="relative"
            onBlur={(e) => {
              const box = e.currentTarget
              if (box.contains(e.relatedTarget as Node | null)) return
              // Hiding the operator row (and the "= sum" line) moves everything below it up. Done mid-tap,
              // the tap on a category or wallet lands on something else, so wait until it has landed
              afterTap(() => {
                if (box.contains(document.activeElement)) return
                setAmount(settleAmount)
              })
            }}
          >
            <label className="block text-center">
              <span className="sr-only">Amount in baht</span>
              {/* Side room so a long amount never runs under the calculator button */}
              <div className="flex min-w-0 items-baseline justify-center gap-1.5 px-10">
                <span className={`shrink-0 font-display text-3xl font-extrabold ${amount ? 'text-ink-muted' : 'text-ink-faint'}`}>฿</span>
                <input
                  ref={amountRef}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Enter amount"
                  value={amount}
                  onChange={(e) => setAmount(cleanAmountInput(e.target.value))}
                  aria-describedby={isSum ? 'quick-add-sum' : undefined}
                  className={`min-w-0 max-w-[20ch] bg-transparent text-center font-display ${amountSize(amount.length)} font-extrabold tracking-tight tnum outline-none placeholder:text-2xl placeholder:font-bold placeholder:tracking-normal placeholder:text-ink-faint ${AMOUNT_COLOR[type]}`}
                  style={{ width: `min(${amount ? Math.max(2, amount.length + 1) : 5}ch, 100%)` }}
                />
              </div>
            </label>
            <div className="absolute right-0 top-2">
              <IconButton
              icon={<CalculatorIcon className="h-5 w-5" />}
              label={showCalc ? 'Hide calculator' : 'Calculator'}
              aria-expanded={showCalc}
              aria-controls="quick-add-calc"
              className={showCalc ? 'bg-surface-muted text-ink' : ''}
              onPointerDown={keepFocus}
              onMouseDown={keepFocus}
              onClick={() => {
                // Closing works out a sum left half done, so the amount is a plain number again
                if (showCalc) setAmount(settleAmount)
                setCalcOpen(!showCalc)
                amountRef.current?.focus()
              }}
              />
            </div>
            {isSum && (
              <p id="quick-add-sum" aria-live="polite" className="mt-1 text-center text-sm font-semibold text-ink-muted tnum">
                {Number.isNaN(value) ? 'Check the sum' : `= ${thbSigned(value, !Number.isInteger(value))}`}
              </p>
            )}
            {/* Also open while the amount holds a sum, typed with + on a keyboard */}
            {showCalc && (
              <div id="quick-add-calc" role="group" aria-label="Add a sum" className="mt-3 flex justify-center gap-2">
                {OPERATORS.map((op) => (
                  <Button
                    key={op}
                    type="button"
                    variant="tonal"
                    size="sm"
                    aria-label={OPERATOR_LABEL[op]}
                    className="min-w-12"
                    onPointerDown={keepFocus}
                    onMouseDown={keepFocus}
                    onClick={() => {
                      setAmount((a) => appendOperator(a, op))
                      amountRef.current?.focus()
                    }}
                  >
                    <span aria-hidden className="text-lg leading-none">{op}</span>
                  </Button>
                ))}
                <Button
                  type="button"
                  variant="tonal"
                  size="sm"
                  aria-label="Work out the sum"
                  className="min-w-12"
                  onPointerDown={keepFocus}
                  onMouseDown={keepFocus}
                  onClick={() => {
                    setAmount(settleAmount)
                    amountRef.current?.focus()
                  }}
                >
                  <span aria-hidden className="text-lg leading-none">=</span>
                </Button>
              </div>
            )}
          </div>

          {overdraw && (
            <p role="status" className="-mt-2 flex gap-2 rounded-xl border border-warn/30 bg-warn-soft px-3 py-2 text-xs leading-snug text-ink-soft">
              <AlertIcon aria-hidden className="mt-px h-4 w-4 shrink-0 text-warn-ink" />
              <span>
                {overdraw.before >= 0
                  ? <>More than <b>{overdrawName}</b> has ({thbSigned(overdraw.before, true)}). It would go to {thbSigned(overdraw.after, true)}. Right wallet?</>
                  : <><b>{overdrawName}</b> is already below zero ({thbSigned(overdraw.before, true)}). Right wallet?</>}
              </span>
            </p>
          )}

          {type === 'income' && (
            <button
              type="button"
              role="switch"
              aria-checked={paidBack}
              onClick={togglePaidBack}
              className={`-mt-2 flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-colors cursor-pointer ${
                paidBack ? 'border-brand/40 bg-brand-soft/40' : 'border-line hover:bg-surface-muted/50'
              }`}
            >
              <span>
                <span className="block text-sm font-bold text-ink">Paid back, not income</span>
                <span className="block text-xs text-ink-muted">
                  {paidBack
                    ? `Takes ${thb(amountValid ? value : 0)} off ${getCategory(categoryId)?.label ?? 'the category'} spending`
                    : 'Someone paid you back their share, or a shop refunded you'}
                </span>
              </span>
              <SwitchVisual on={paidBack} />
            </button>
          )}

          {offerOutside && (
            <button
              type="button"
              role="switch"
              aria-checked={outside}
              onClick={() => setOutside((v) => !v)}
              className={`-mt-2 flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-colors cursor-pointer ${
                outside ? 'border-brand/40 bg-brand-soft/40' : 'border-line hover:bg-surface-muted/50'
              }`}
            >
              <span>
                <span className="block text-sm font-bold text-ink">{isPaidBack ? 'Repays a one-off kept outside the budget' : 'Keep out of the daily budget'}</span>
                <span className="block text-xs text-ink-muted">
                  {isPaidBack
                    ? outside
                      ? "Stays outside too, so the budget isn't given money it never spent"
                      : 'Leave off if it repays everyday spending'
                    : outside
                      ? "Counts in totals and Analysis, not in what's left each day"
                      : 'A one-off, like a trip or a big buy? Today and the rest of the month stay usable'}
                </span>
              </span>
              <SwitchVisual on={outside} />
            </button>
          )}

          {/* Category */}
          {type !== 'transfer' && (
            <CategoryPicker
              type={isPaidBack ? 'expense' : type}
              value={categoryId}
              onChange={setCategoryId}
              subcategory={subcategory}
              onSubcategoryChange={setSubcategory}
            />
          )}

          {/* Note right after the category: it's filled in almost every time, so it sits before the account and date */}
          <NoteField value={note} onChange={setNote} placeholder={notePlaceholder(type, getCategory(categoryId), isPaidBack)} />

          {/* Pay with / into */}
          {type === 'transfer' ? (
            <TransferAccountsField
              fromMethods={methods}
              toMethods={toMethods}
              from={accountId}
              to={toAccountId}
              onFromChange={setAccountId}
              onToChange={setToAccountId}
              amount={amountValid ? value : 0}
              toLoan={loanPayment}
            />
          ) : (
            <PayMethodPicker
              {...pickerProps}
              label={type === 'income' ? 'Into' : 'Pay with'}
              value={accountId}
              onChange={setAccountId}
              allowNone
            />
          )}

          {toUsd && (
            <div className="-mt-1 space-y-2">
              <div className="grid grid-cols-2 items-end gap-3">
                <NumberField
                  label="Dollars received"
                  prefix="$"
                  value={usdIn}
                  onChange={setUsdIn}
                  placeholder={exchange && exchange.derived === 'usd' ? `≈ ${exchange.usd.toFixed(2)}` : 'Enter USD'}
                  step={0.01}
                />
                <NumberField
                  label="Rate (THB per USD)"
                  value={fxRate}
                  onChange={setFxRate}
                  placeholder={exchange && exchange.derived === 'rate' ? `≈ ${exchange.rate.toFixed(4)}` : liveFx > 0 ? `≈ ${liveFx.toFixed(2)}` : 'Enter rate'}
                  step={0.0001}
                />
              </div>
              <p className="text-xs text-ink-muted">
                {exchange
                  ? <>Exchange <span className="font-semibold tnum text-ink">{thbExact(exchange.thb)} → {money(exchange.usd, 'USD', true)}</span>{` at ฿${exchange.rate.toFixed(2)}/USD`}{!(fieldNumber(usdIn) > 0) && !(fieldNumber(fxRate) > 0) ? " (today's rate)" : ''}. {toUsd.name} keeps what the dollars cost.</>
                  : 'Enter the dollars received or the rate.'}
                {!fromWallet && accountId !== NO_WALLET && ' Exchange from a wallet, not a card.'}
              </p>
            </div>
          )}

          {canSplit && (
            <div className={`-mt-2 rounded-2xl border transition-colors ${splitting ? 'border-brand/40 bg-brand-soft/40' : 'border-line'}`}>
              <button
                type="button"
                role="switch"
                aria-checked={splitting}
                disabled={splitBlocked}
                onClick={() => setSplit((v) => !v)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer disabled:cursor-default disabled:opacity-60"
              >
                <span>
                  <span className="block text-sm font-bold text-ink">{editId ? 'Convert to installments' : 'Pay in installments'}</span>
                  <span className="block text-xs text-ink-muted">
                    {splitBlocked
                      ? "Its bill is already due, so the bank won't split it now"
                      : splitting
                        ? `${thb(perMonth, true)} × ${months} months · 0%`
                        : `Split this ${card!.name} purchase into monthly payments`}
                  </span>
                </span>
                <SwitchVisual on={splitting} />
              </button>
              {splitting && (
                <div className="space-y-2.5 border-t border-line/70 px-4 pb-3.5 pt-3">
                  <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Number of months">
                    {[3, 4, 6, 10, 12].map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={months === n}
                        onClick={() => setMonths(n)}
                        className={`h-9 rounded-xl border text-sm font-bold tnum transition-colors cursor-pointer ${
                          months === n ? 'border-brand bg-brand text-white' : 'border-line bg-surface text-ink-soft hover:bg-surface-muted/60'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    {editId ? (
                      <>
                        Payment 1 of <span className="font-semibold text-ink-soft">{thb(perMonth, true)}</span> replaces this charge now, the next
                        is due <span className="font-semibold text-ink-soft">{shortDue(nextDue)}</span>. Each one counts as
                        spending.
                      </>
                    ) : (
                      <>
                        First payment due <span className="font-semibold text-ink-soft">{shortDue(firstDue)}</span>. Each one counts as spending
                        when you pay it. Nothing is spent today.
                      </>
                    )}{' '}
                    It's added to Loans &amp; installments.
                  </p>
                </div>
              )}
            </div>
          )}

          <TransactionDateField value={date} onChange={setDate} time={time} onTimeChange={setTime} />

          {showBillsOn && (
            <div className="-mt-2 space-y-1.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-ink-soft">Bills on</span>
                <span className="rounded-full bg-warn-soft px-2.5 py-0.5 text-xs font-bold text-warn-ink">Near the cut-off</span>
              </div>
              <SegmentedControl
                ariaLabel="Bills on"
                size="sm"
                value={billsLater ? 'next' : 'date'}
                onChange={(v) => setStatement(v === 'next' ? laterStatement : undefined)}
                options={[
                  { value: 'date', label: `${shortDue(naturalStatement)} bill` },
                  { value: 'next', label: `${shortDue(laterStatement)} bill` },
                ]}
              />
              <p className="text-xs text-ink-muted">
                {billsLater
                  ? 'Posted late by the bank. Reports still count it on its own date.'
                  : 'Pick the next bill if the bank posted it after the cut-off.'}
              </p>
            </div>
          )}

          {backdated && touchesBalance && !toUsd && (
            <button
              type="button"
              role="switch"
              aria-checked={alreadyIn}
              onClick={() => setAlreadyIn((v) => !v)}
              className="-mt-2 flex w-full items-center justify-between gap-3 rounded-2xl border border-line px-4 py-3 text-left cursor-pointer hover:bg-surface-muted/50"
            >
              <span>
                <span className="block text-sm font-bold text-ink">Already in my balance</span>
                <span className="block text-xs text-ink-muted">
                  {alreadyIn ? 'Recorded for history only; balances stay as they are' : 'Turn on if the balance shown today already includes this'}
                </span>
              </span>
              <SwitchVisual on={alreadyIn} />
            </button>
          )}
        </div>
      </Modal>
    </>
  )
}
