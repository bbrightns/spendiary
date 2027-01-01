import { Fragment, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ConfirmDcaBuyForm } from '../../components/forms/ConfirmDcaBuyForm'
import { ConfirmDividendModal } from '../../components/forms/ConfirmDividendModal'
import { CheckIcon, CreditCardIcon, DcaIcon, DebtIcon, HelpCircleIcon, ReceiptPercentIcon, WalletIcon } from '../../components/icons'
import {
  ASSET_META,
  buyDateThisPeriod,
  getHoldingDpsForMonth,
  getLiabilityDueStatus,
  isBuyDayToday,
  isDividendReceivedThisMonth,
  isLiabilityActionableThisMonth,
  missedDailyBuys,
  shouldConfirmBuy,
} from '../../lib/calc'
import { localDateStr, thb } from '../../lib/format'
import { dividendInUsd } from '../../lib/dividendSchedule'
import { STORAGE_KEYS } from '../../lib/storageKeys'
import type { DcaPlan, Holding } from '../../lib/types'
import { useData } from '../../store/DataContext'
import { useToast } from '../../store/ToastContext'
import { RepeatIcon } from './categories'
import { DEFAULT_BILL_REMINDER_DAYS, daysUntil, dueText } from './logic'
import { openPayBill, openPayLoan, openQuickAdd } from './sheetEvents'
import { recurringInput, useSpend } from './useSpend'
import { useConfirmRecurring } from './useConfirmRecurring'
import { ATTENTION_TONE } from './tones'

type Tone = 'loss' | 'warn' | 'brand' | 'gain'

const TONE: Record<Tone, { card: string; text: string }> = {
  // Pastels with enough body to read (shared in tones): pink-red for late or overdue, yellow for due soon
  loss: ATTENTION_TONE.loss,
  warn: ATTENTION_TONE.warn,
  brand: { card: 'border-brand/30 bg-brand-soft/70', text: 'text-brand-ink' },
  gain: { card: 'border-gain/30 bg-gain-soft', text: 'text-gain-ink' },
}
// Most urgent first, both for groups and for the colour of a folded group
const RANK: Record<Tone, number> = { loss: 0, warn: 1, brand: 2, gain: 3 }

const FREQ: Record<string, string> = { daily: 'daily', weekly: 'weekly', biweekly: 'every 2 weeks', monthly: 'monthly', quarterly: 'quarterly' }
const PILL = 'shrink-0 rounded-full bg-primary px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer'
const NEUTRAL_BADGE = 'bg-ink text-white dark:bg-surface-muted dark:text-ink'

interface Item {
  id: string
  title: string
  /** Shown next to the title from sm up (DCA tickers) */
  tag?: string
  detail: string
  tone: Tone
  /** For the folded card's total */
  amount: number
  /** Days until due (negative when overdue), for payments */
  days?: number
  /** Badge colour for the single card, dot colour in a folded list */
  color?: string
  /** Badge icon for the single card when it differs from the group's */
  icon?: ReactNode
  action: string
  onAction: () => void
  /** Check mark before the action, for a one-tap "Paid" */
  actionCheck?: boolean
  /** Tapping the item itself (not its button) opens this instead, e.g. review a bill before paying a different amount */
  onOpen?: () => void
  /** A quieter second button, e.g. Skip */
  secondary?: { label: string; onClick: () => void }
  /** A DCA buy, so a folded card can show the one-time DCA tip */
  kind?: 'dca'
}

interface Group {
  id: string
  icon: ReactNode
  /** Badge style when the colour isn't per item */
  badge: string
  /** "3 DCA buys" */
  title: (n: number) => string
  summary: (items: Item[]) => string
  items: Item[]
  /** Where these items live when they come from the other side, e.g. DCA plans in Invest */
  source?: { label: string; to: string; linkText: string }
  /** One button for many items at once, at the top of the open list (e.g. skip every missed DCA buy) */
  bulk?: { text: string; label: string; onClick: () => void }
}

/** "2026-12-13" → that day, local time */
const parseLocalDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const shortDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
/** Due today or already past: a bill due in 3 days or a dividend expected this month is not */
const isDueNow = (i: Item) => i.days !== undefined && i.days <= 0

const worst = (items: Item[]): Tone => items.reduce<Tone>((t, i) => (RANK[i.tone] < RANK[t] ? i.tone : t), 'gain')
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** "Buy US Tech Leaders" + its ticker when the name doesn't already say it */
function planTitle(p: DcaPlan) {
  const verb = p.assetClass === 'cash' ? 'Save to' : 'Buy'
  const showTicker = !!p.ticker && !p.name.toUpperCase().includes(p.ticker.toUpperCase())
  return { title: `${verb} ${p.name}`, tag: showTicker ? p.ticker : undefined }
}

/**
 * Everything that needs doing today, from both sides: card bills, loans and recurring bills to pay, DCA buys to
 * confirm and dividends to log. Groups come most urgent first.
 */
function useTodayGroups(onConfirmDca: (p: DcaPlan, date?: string) => void, onLogDividend: (h: Holding, dps: number) => void): Group[] {
  const { data, skipDcaBuy, unskipDcaBuy } = useData()
  const { showToast } = useToast()
  const { reminders, settings, dueRecurring, skipRecurring, unskipRecurring } = useSpend()
  const confirmPaid = useConfirmRecurring()
  const now = new Date()
  const month = now.getMonth() + 1
  const monthName = now.toLocaleDateString('en-GB', { month: 'long' })
  const remindDays = settings.billReminderDays ?? DEFAULT_BILL_REMINDER_DAYS
  const account = (id?: string) => data.cashAccounts.find((a) => a.id === id)?.name

  // Card bills (cards in Spend → Accounts) and loans (Loans, incl. cards tracked as a debt) are
  // both just "pay this", so they share one group
  const bills: Item[] = reminders.map((b) => ({
    id: `bill-${b.card.id}`,
    title: `${b.card.name} bill`,
    detail: `${thb(b.amountDue)} ${dueText(b.daysToDue)}`,
    tone: b.status === 'overdue' ? 'loss' : 'warn',
    amount: b.amountDue,
    days: b.daysToDue,
    color: b.card.color ?? '#0f172a',
    icon: <CreditCardIcon className="h-4 w-4" />,
    action: 'Pay',
    onAction: () => openPayBill(b.card.id),
  }))

  // Same reminder window as card bills, so a payment weeks away doesn't crowd Home
  const loans: Item[] = (data.liabilities ?? []).flatMap((l) => {
    if (!isLiabilityActionableThisMonth(l)) return []
    const s = getLiabilityDueStatus(l)
    const soon = s.status === 'overdue' || s.status === 'due_today' || (s.daysLeft !== undefined && s.daysLeft <= remindDays)
    if (!soon) return []
    const when =
      s.status === 'overdue'
        ? `overdue · was due on the ${l.dueDay}`
        : s.status === 'due_today'
          ? 'due today'
          : s.daysLeft !== undefined
            ? `due in ${count(s.daysLeft, 'day')}`
            : 'due this month'
    const amount = l.monthlyPayment ?? l.balance
    return [
      {
        id: `loan-${l.id}`,
        title: l.name,
        detail: `${thb(amount)} ${when}`,
        tone: s.status === 'overdue' ? 'loss' : 'warn',
        amount,
        days: s.status === 'overdue' ? -1 : s.status === 'due_today' ? 0 : s.daysLeft,
        icon: <DebtIcon className="h-4 w-4" />,
        action: 'Pay',
        onAction: () => openPayLoan(l.id),
      },
    ]
  })
  // Recurring bills (Netflix, rent) due today or missed: they stay here until paid or skipped,
  // like a card bill does once it's overdue. Income and transfers aren't payments, so they stay
  // on the Bills and recurring card only
  const todayStr = localDateStr()
  const recurring: Item[] = dueRecurring
    .filter(({ rec }) => rec.type === 'expense')
    .map(({ rec, date }) => {
      const days = daysUntil(date, todayStr)
      return {
        id: `rec-${rec.id}-${date}`,
        title: rec.name,
        detail: `${thb(rec.amount)} ${dueText(days)}`,
        tone: days < 0 ? 'loss' : 'warn',
        amount: rec.amount,
        days,
        icon: <RepeatIcon className="h-4 w-4" />,
        // One tap logs it at its usual amount, like the Bills page; tap the bill itself to adjust first
        action: 'Paid',
        actionCheck: true,
        onAction: () => confirmPaid(rec, date),
        onOpen: () => openQuickAdd({ prefill: recurringInput(rec), recurring: { id: rec.id, date, name: rec.name } }),
        secondary: {
          label: 'Skip',
          onClick: () => {
            skipRecurring(rec.id, date)
            showToast(`Skipped ${rec.name}`, 'info', { label: 'Undo', onClick: () => unskipRecurring(rec.id, date) })
          },
        },
      }
    })

  // Overdue first, then soonest
  const payments = [...bills, ...loans, ...recurring].sort((a, b) => (a.days ?? 99) - (b.days ?? 99))

  // Missed first, then due today. A missed buy costs nothing, so it isn't red like an overdue bill.
  // A daily plan lists each day it missed in the past 14 days, so each can be logged (or skipped) on its own day
  const dcaItem = (p: DcaPlan, date?: string): Item => {
    const today = !date && isBuyDayToday(p, now)
    const into = p.assetClass === 'cash' ? account(p.cashAccountId) : undefined
    const missedOn = date ? parseLocalDate(date) : buyDateThisPeriod(p, now)
    const skipDate = date ?? localDateStr()
    return {
      id: date ? `${p.id}-${date}` : p.id,
      kind: 'dca',
      ...planTitle(p),
      // When first, so a narrow phone cuts the frequency rather than the date
      detail: `${today ? 'Due today' : `Missed ${shortDate(missedOn)}`} · ${thb(p.monthlyAmount)} ${FREQ[p.frequency ?? 'monthly']}${into ? ` · into ${into}` : ''}`,
      tone: 'brand',
      amount: p.monthlyAmount,
      days: today ? 0 : -1,
      color: ASSET_META[p.assetClass]?.color,
      action: 'Log',
      onAction: () => onConfirmDca(p, date),
      secondary: {
        label: 'Skip',
        onClick: () => {
          skipDcaBuy(p.id, skipDate)
          showToast(`Skipped ${p.name} ${date ? `on ${shortDate(missedOn)}` : 'this time'}`, 'info', { label: 'Undo', onClick: () => unskipDcaBuy(p.id, skipDate) })
        },
      },
    }
  }
  // Every missed buy, for "Skip all missed": the plan and the day each one is skipped for
  const missedSkips = data.dcaPlans.flatMap((p) => [
    ...missedDailyBuys(p, now).map((date) => ({ planId: p.id, date })),
    ...(shouldConfirmBuy(p, now) && !isBuyDayToday(p, now) ? [{ planId: p.id, date: localDateStr() }] : []),
  ])
  const dca: Item[] = data.dcaPlans
    .flatMap((p) => [...missedDailyBuys(p, now).map((date) => dcaItem(p, date)), ...(shouldConfirmBuy(p, now) ? [dcaItem(p)] : [])])
    // Stable: a plan's missed days stay oldest first
    .sort((a, b) => (a.days ?? 0) - (b.days ?? 0))

  const dividends: Item[] = (data.holdings ?? [])
    .filter((h) => h.paysDividend && (h.dividendMonths ?? []).includes(month) && !isDividendReceivedThisMonth(h.id, data.dividendRecords))
    .map((h) => {
      const dps = getHoldingDpsForMonth(h, month)
      return {
        id: h.id,
        title: `Dividend from ${h.name}`,
        detail: `Expected in ${monthName}${dps > 0 ? ` · ${dividendInUsd(h) ? '$' : '฿'}${dps.toLocaleString()} per share` : ''} · log it when it arrives`,
        tone: 'gain',
        amount: 0,
        color: ASSET_META[h.assetClass as keyof typeof ASSET_META]?.color,
        action: 'Log',
        onAction: () => onLogDividend(h, dps),
      }
    })

  const total = (items: Item[]) => thb(items.reduce((s, i) => s + i.amount, 0))
  const lateText = (items: Item[], word: string) => {
    const n = items.filter((i) => i.tone === 'loss').length
    return n > 0 ? ` · ${n} ${word}` : ''
  }

  const groups: Group[] = [
    {
      id: 'pay',
      icon: <WalletIcon className="h-4 w-4" />,
      badge: NEUTRAL_BADGE,
      title: (n) => `${count(n, 'payment')} due`,
      summary: (items) => {
        const next = Math.min(...items.map((i) => i.days ?? Infinity).filter((d) => d >= 0))
        const overdue = lateText(items, 'overdue')
        return `${total(items)}${overdue || (Number.isFinite(next) ? ` · next ${dueText(next).replace('due ', '')}` : '')}`
      },
      items: payments,
    },
    {
      id: 'dca',
      icon: <DcaIcon className="h-4 w-4" />,
      badge: 'bg-brand text-white',
      // Short enough for a phone beside the Invest tag: "2 DCA buys", with "To log" leading the line under it
      title: (n) => count(n, 'DCA buy'),
      summary: (items) => {
        const missed = items.filter((i) => (i.days ?? 0) < 0).length
        return `To log · ${total(items)}${missed > 0 ? ` · ${missed} missed` : ''}`
      },
      items: dca,
      source: { label: 'Invest', to: '/dca', linkText: 'Plans live in Invest → DCA' },
      // Two or more missed: skip them in one go (today's buys stay to log)
      bulk:
        missedSkips.length >= 2
          ? {
              text: `${count(missedSkips.length, 'missed buy')}`,
              label: 'Skip all missed',
              onClick: () => {
                missedSkips.forEach((m) => skipDcaBuy(m.planId, m.date))
                showToast(`Skipped ${count(missedSkips.length, 'missed buy')}`, 'info', {
                  label: 'Undo',
                  onClick: () => missedSkips.forEach((m) => unskipDcaBuy(m.planId, m.date)),
                })
              },
            }
          : undefined,
    },
    {
      id: 'dividends',
      icon: <ReceiptPercentIcon className="h-4 w-4" />,
      badge: 'bg-gain-strong text-white',
      title: (n) => `${count(n, 'dividend')} to log`,
      summary: () => `Expected in ${monthName} · log each when it arrives`,
      items: dividends,
    },
  ]
  return groups.filter((g) => g.items.length > 0).sort((a, b) => RANK[worst(a.items)] - RANK[worst(b.items)])
}

/** "Invest": where an item lives when it isn't a Spend thing */
function SourceTag({ label }: { label: string }) {
  return <span className="shrink-0 rounded-md bg-surface/70 px-1.5 py-0.5 text-2xs font-bold text-ink-soft">{label}</span>
}

const PILL_ICON = `${PILL} flex items-center gap-1`

function ActionLabel({ item }: { item: Item }) {
  return (
    <>
      {item.actionCheck && <CheckIcon className="h-3.5 w-3.5" strokeWidth={2.6} />}
      {item.action}
    </>
  )
}

const SECONDARY = 'shrink-0 rounded-full px-2.5 py-1.5 text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer min-h-8'

/** One item: the whole card is the button (a second action, like Skip, sits beside it). */
function ItemCard({ item, icon, badge, source }: { item: Item; icon: ReactNode; badge: string; source?: Group['source'] }) {
  const t = TONE[item.tone]
  return (
    <div className={`flex w-full items-center gap-1 rounded-2xl border pr-4 animate-rise ${t.card}`}>
      <button
        type="button"
        onClick={item.onOpen ?? item.onAction}
        aria-label={item.onOpen ? `Review ${item.title} and adjust the amount` : undefined}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl py-3 pl-4 text-left transition-[filter] cursor-pointer hover:brightness-[0.98] dark:hover:brightness-110"
      >
        <span
          className={`grid h-9 w-12 shrink-0 place-items-center rounded-lg ${item.color ? 'text-white' : badge}`}
          style={item.color ? { background: item.color } : undefined}
        >
          {item.icon ?? icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5 text-sm font-bold text-ink">
            <span className="truncate">{item.title}</span>
            {/* Phones keep the room for the name; the ticker shows from sm up */}
            {item.tag && <span className="hidden shrink-0 rounded-md bg-surface/70 px-1.5 py-0.5 text-2xs font-bold text-ink-soft sm:inline">{item.tag}</span>}
            {source && <SourceTag label={source.label} />}
          </span>
          <span className={`block truncate text-xs font-semibold tnum ${t.text}`}>{item.detail}</span>
        </span>
      </button>
      {item.secondary && (
        <button type="button" onClick={item.secondary.onClick} className={SECONDARY}>
          {item.secondary.label}
        </button>
      )}
      {item.onOpen ? (
        <button type="button" onClick={item.onAction} aria-label={`${item.action} ${item.title}`} className={PILL_ICON}>
          <ActionLabel item={item} />
        </button>
      ) : (
        <button type="button" onClick={item.onAction} tabIndex={-1} aria-hidden="true" className={PILL_ICON}>
          <ActionLabel item={item} />
        </button>
      )}
    </div>
  )
}

/** Several items of one kind: a summary card that opens into a list with a button per item. */
function GroupCard({ group }: { group: Group }) {
  const [open, setOpen] = useState(false)
  const tone = worst(group.items)
  return (
    <div className={`overflow-hidden rounded-2xl border animate-rise ${TONE[tone].card}`}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left cursor-pointer">
        <span className={`grid h-9 w-12 shrink-0 place-items-center rounded-lg ${group.badge}`}>{group.icon}</span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5 text-sm font-bold text-ink">
            <span className="truncate">{group.title(group.items.length)}</span>
            {group.source && <SourceTag label={group.source.label} />}
          </span>
          <span className={`block truncate text-xs font-semibold tnum ${TONE[tone].text}`}>{group.summary(group.items)}</span>
        </span>
        <span className={PILL}>{open ? 'Hide' : 'Review'}</span>
      </button>
      {open && (
        <ul className="divide-y divide-line/60 border-t border-line/60 bg-surface/60">
          {group.items.some((i) => i.kind === 'dca') && <DcaHint inList />}
          {group.bulk && (
            <li className="flex items-center gap-3 px-4 py-2.5">
              <span className="min-w-0 flex-1 truncate text-xs font-semibold text-ink-muted">{group.bulk.text}</span>
              <button type="button" onClick={group.bulk.onClick} className={SECONDARY}>
                {group.bulk.label}
              </button>
            </li>
          )}
          {group.items.map((i) => (
            <li key={i.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: i.color ?? 'var(--color-ink-faint)' }} />
              {(() => {
                const text = (
                  <>
                    <span className="block truncate text-sm font-semibold text-ink">{i.title}</span>
                    <span className={`block truncate text-xs font-semibold tnum ${i.tone === 'brand' ? 'text-ink-muted' : TONE[i.tone].text}`}>{i.detail}</span>
                  </>
                )
                return i.onOpen ? (
                  <button type="button" onClick={i.onOpen} aria-label={`Review ${i.title} and adjust the amount`} className="min-w-0 flex-1 text-left cursor-pointer">
                    {text}
                  </button>
                ) : (
                  <span className="min-w-0 flex-1">{text}</span>
                )
              })()}
              {i.secondary && (
                <button type="button" onClick={i.secondary.onClick} aria-label={`${i.secondary.label} ${i.title}`} className={SECONDARY}>
                  {i.secondary.label}
                </button>
              )}
              <button type="button" onClick={i.onAction} aria-label={`${i.action} ${i.title}`} className={PILL_ICON}>
                <ActionLabel item={i} />
              </button>
            </li>
          ))}
          {group.source && (
            <li>
              <Link to={group.source.to} className="flex items-center justify-between px-4 py-2.5 text-xs font-semibold text-ink-muted hover:text-ink">
                {group.source.linkText}
                <span aria-hidden="true">→</span>
              </Link>
            </li>
          )}
        </ul>
      )}
    </div>
  )
}

/**
 * DCA buys and dividends both come from Invest, so on Spend Home they share one card
 * ("3 DCA buys · 1 dividend to log") instead of two. Each item keeps its own button inside.
 */
function mergeInvest(groups: Group[]): Group[] {
  const dca = groups.find((g) => g.id === 'dca')
  const div = groups.find((g) => g.id === 'dividends')
  if (!dca || !div) return groups
  const merged: Group = {
    ...dca,
    id: 'invest',
    // Short enough for a phone: "3 DCA buys · 1 dividend", with "to log" leading the line under it
    title: () => `${dca.title(dca.items.length)} · ${div.title(div.items.length).replace(/ to log$/, '')}`,
    summary: () => dca.summary(dca.items),
    items: [...dca.items, ...div.items],
    source: { ...dca.source!, linkText: 'Plans and dividends live in Invest' },
  }
  return groups.filter((g) => g !== div).map((g) => (g === dca ? merged : g))
}

/**
 * Spend Home's "Today" stack for both sides. A kind with one item shows it as its own card;
 * several fold into one card so they don't push the rest of Home down.
 */
export function TodayStack() {
  // The plan to log, and the missed day it's for (unset = today)
  const [confirming, setConfirming] = useState<{ plan: DcaPlan; date?: string } | null>(null)
  const [dividendFor, setDividendFor] = useState<{ holding: Holding; dps: number } | null>(null)
  const groups = mergeInvest(useTodayGroups((plan, date) => setConfirming({ plan, date }), (holding, dps) => setDividendFor({ holding, dps })))

  return (
    <>
      {groups.length > 0 && (
        <div className="space-y-2" role="region" aria-label="To do today">
          {groups.map((g) => (
            <Fragment key={g.id}>
              {g.items.length === 1 ? <ItemCard item={g.items[0]} icon={g.icon} badge={g.badge} source={g.source} /> : <GroupCard group={g} />}
              {g.id === 'dca' && g.items.length === 1 && <DcaHint />}
            </Fragment>
          ))}
        </div>
      )}
      <ConfirmDcaBuyForm open={!!confirming} plan={confirming?.plan ?? null} date={confirming?.date} onClose={() => setConfirming(null)} />
      <ConfirmDividendModal open={!!dividendFor} holding={dividendFor?.holding} initialDps={dividendFor?.dps} onClose={() => setDividendFor(null)} />
    </>
  )
}

function readHintSeen(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.todayDcaHintSeen) === '1'
  } catch {
    return false
  }
}

/** Shown once, the first time a DCA buy lands in the Today stack: what it is and that the app doesn't trade */
function DcaHint({ inList = false }: { inList?: boolean }) {
  const [seen, setSeen] = useState(readHintSeen)
  if (seen) return null
  const dismiss = () => {
    setSeen(true)
    try {
      localStorage.setItem(STORAGE_KEYS.todayDcaHintSeen, '1')
    } catch {
      // Private mode: the hint just shows again next time
    }
  }
  const Box = inList ? 'li' : 'div'
  return (
    <Box
      className={`flex items-start gap-3 px-4 py-3 text-xs leading-relaxed text-ink-muted ${inList ? '' : 'rounded-2xl border border-dashed border-line-strong animate-rise'}`}
    >
      <HelpCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-link" />
      <p className="min-w-0 flex-1">
        <span className="font-semibold text-ink">Your DCA buys show up here on their buy day.</span> Spendiary doesn't buy for you: after you buy at
        your broker, tap Log. Not buying this time? Tap Skip.
      </p>
      <button type="button" onClick={dismiss} className="shrink-0 rounded-full px-2 py-1 font-semibold text-link hover:underline cursor-pointer min-h-8">
        Got it
      </button>
    </Box>
  )
}

const noop = () => {}

/**
 * Invest Home's cards for what's waiting today, in the same style as Spend Home's. Each points where
 * the items live, so DCA buys and dividends stay in Invest (DCA page) and only bills and loans send
 * you to Spend Home.
 */
export function TodayLink({ id }: { id?: string }) {
  const groups = useTodayGroups(noop, noop)
  if (groups.length === 0) return null
  const invest = groups.filter((g) => g.id !== 'pay')
  const spend = groups.filter((g) => g.id === 'pay')
  // Same pages the bottom nav badges: DCA buys on the DCA page, dividends on Dividends
  const investTo = invest.some((g) => g.id === 'dca') ? '/dca' : '/dividends'
  // Most urgent first, like Spend Home
  const cards = [
    { key: 'invest', to: investTo, groups: invest },
    { key: 'spend', to: '/', groups: spend, source: 'Spend' },
  ]
    .filter((c) => c.groups.length > 0)
    .sort((a, b) => RANK[worst(a.groups.flatMap((g) => g.items))] - RANK[worst(b.groups.flatMap((g) => g.items))])
  return (
    <div id={id} className="space-y-2" role="region" aria-label="To do today">
      {cards.map((c) => (
        <TodayLinkCard key={c.key} to={c.to} groups={c.groups} source={c.source} />
      ))}
    </div>
  )
}

function TodayLinkCard({ to, groups, source }: { to: string; groups: Group[]; source?: string }) {
  const items = groups.flatMap((g) => g.items)
  const tone = worst(items)
  const urgent = items.filter(isDueNow).length
  const lead = groups[0]
  return (
    <Link to={to} className={`flex items-center gap-3 rounded-2xl border px-4 py-3 transition-[filter] hover:brightness-[0.98] dark:hover:brightness-110 animate-rise ${TONE[tone].card}`}>
      <span className={`grid h-9 w-12 shrink-0 place-items-center rounded-lg ${lead.badge}`}>{lead.icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5 text-sm font-bold text-ink">
          <span className="truncate">{groups.map((g) => g.title(g.items.length)).join(' · ')}</span>
          {source && <SourceTag label={source} />}
        </span>
        <span className={`block truncate text-xs font-semibold tnum ${TONE[tone].text}`}>
          {urgent > 0 ? `${urgent} due now · ` : ''}
          {groups.map((g) => g.summary(g.items)).join(' · ')}
        </span>
      </span>
      <span className={PILL}>Review</span>
    </Link>
  )
}
