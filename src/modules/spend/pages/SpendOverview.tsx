import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Card } from '../../../components/ui/Card'
import { PageHeader } from '../../../components/layout/PageHeader'
import { AddButton } from '../../../components/ui/AddButton'
import { Button } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { TextLink } from '../../../components/ui/TextLink'
import { Modal } from '../../../components/ui/Modal'
import { HeartIcon, PencilIcon, WalletIcon } from '../../../components/icons'
import { useLook } from '../../../hooks/useLook'
import { getRandomGreeting, localDateStr, thb } from '../../../lib/format'
import { useData } from '../../../store/DataContext'
import { countsInBudget, dayAllowance, inPeriod, periodFor, shiftDate, spendOf, type DayStatus } from '../logic'
import { RecurringDue } from '../RecurringDue'
import { openQuickAdd, setQuickAddDay } from '../sheetEvents'
import { TodayStack } from '../TodayStack'
import { TxnRow } from '../TxnRow'
import { useSpend } from '../useSpend'
import { HOME_CARDS, homeOrder, isDefaultOrder, moveCard, type HomeCardId } from '../homeLayout'
import { toggleHidden } from '../../../lib/cardOrder'
import { ArrangeButton, ReorderSheet } from '../ReorderSheet'
import { HomeAnalysisCard } from '../HomeAnalysisCard'
import { HomeLoansCard } from '../HomeLoansCard'
import { STATUS_TONE } from '../tones'
import { DayStamp, FlameBuddy, PiggyStamp, Sticker } from '../StreakArt'
import { StickerBook } from '../StickerBook'
import { StreakCatchUp } from '../StreakCatchUp'
import { countsAsLogged, MILESTONES, milestoneOn, nextMilestone, toggleNoSpend } from '../streak'
import { useStreak } from '../useStreak'

const STATUS: Record<DayStatus, { label: string; stroke: string; chip: string }> = {
  ok: { label: 'On track', stroke: STATUS_TONE.ok.stroke, chip: STATUS_TONE.ok.chip },
  careful: { label: 'Careful', stroke: STATUS_TONE.careful.stroke, chip: STATUS_TONE.careful.chip },
  over: { label: 'Over today', stroke: STATUS_TONE.over.stroke, chip: STATUS_TONE.over.chip },
}

/** Home shows the newest few of a day; the rest are one tap away in Transactions */
const DAY_LIMIT = 5

const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Half-circle gauge; `pct` 0–1 */
function Gauge({ pct, strokeClass }: { pct: number; strokeClass: string }) {
  const len = Math.PI * 50
  return (
    <svg viewBox="0 0 120 66" className="mx-auto h-28 w-52" aria-hidden="true">
      <path d="M10 60 A50 50 0 0 1 110 60" fill="none" className="stroke-surface-muted" strokeWidth="11" strokeLinecap="round" />
      <path
        d="M10 60 A50 50 0 0 1 110 60"
        fill="none"
        className={`${strokeClass} transition-[stroke-dashoffset] duration-700`}
        strokeWidth="11"
        strokeLinecap="round"
        strokeDasharray={len}
        strokeDashoffset={len * (1 - Math.min(1, Math.max(0, pct)))}
      />
    </svg>
  )
}

/** Mochi's Today ring: a full donut that empties as the day's allowance is spent; `left` 0–1 */
function Donut({ left, strokeClass }: { left: number; strokeClass: string }) {
  const len = 2 * Math.PI * 54
  return (
    <svg viewBox="0 0 132 132" className="h-32 w-32 shrink-0" aria-hidden="true">
      <circle cx="66" cy="66" r="54" fill="none" className="stroke-surface-muted" strokeWidth="16" />
      <circle
        cx="66"
        cy="66"
        r="54"
        fill="none"
        className={`${strokeClass} transition-[stroke-dashoffset] duration-700`}
        strokeWidth="16"
        strokeLinecap="round"
        strokeDasharray={len}
        strokeDashoffset={len * (1 - Math.min(1, Math.max(0, left)))}
        transform="rotate(-90 66 66)"
      />
    </svg>
  )
}

export function SpendOverview() {
  const { transactions, methods, settings, setMonthlyBudget, updateSettings } = useSpend()
  const today = localDateStr()
  const period = useMemo(() => periodFor(today, settings.cycle), [today, settings.cycle])
  const [day, setDay] = useState(today)
  // While a past day is picked, + (and every other Add) starts the new entry on that day
  useEffect(() => {
    setQuickAddDay(day === today ? null : day)
    return () => setQuickAddDay(null)
  }, [day, today])
  const [budgetOpen, setBudgetOpen] = useState(false)
  const [arrangeOpen, setArrangeOpen] = useState(false)
  const [bookOpen, setBookOpen] = useState(false)
  const { logged, noSpend: piggyDays, streak, best, earned, paused } = useStreak()
  const noSpend = (settings.noSpendDays ?? []).includes(day)
  const stickerCount = MILESTONES.filter((m) => earned[m.id]).length
  const nextSticker = nextMilestone(streak.length)
  const userName = useData().data.userName
  const { look } = useLook()
  // Time-aware greeting, picked once per visit
  const greeting = useMemo(() => getRandomGreeting(), [])

  const budget = settings.monthlyBudget ?? 0
  const allowance = useMemo(() => dayAllowance(budget, period, transactions, today), [budget, period, transactions, today])
  // The budget bar counts what the budget covers; one-offs kept outside it are shown on their own line
  const { spentPeriod, outsidePeriod } = useMemo(() => {
    let spent = 0
    let outside = 0
    for (const t of transactions) {
      if (!inPeriod(period, t.date)) continue
      // Money paid back (a split bill) counts as a minus, on either side
      if (countsInBudget(t)) spent += spendOf(t)
      else outside += spendOf(t)
    }
    return { spentPeriod: Math.max(0, spent), outsidePeriod: Math.max(0, outside) }
  }, [transactions, period])

  // Last 7 days ending today, with what was spent each day
  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const date = shiftDate(today, i - 6)
        const spent = Math.max(0, transactions.filter((t) => t.date === date).reduce((s, t) => s + spendOf(t), 0))
        return { date, spent }
      }),
    [transactions, today],
  )
  const daySpent = days.find((d) => d.date === day)?.spent ?? 0
  const dayTxns = transactions.filter((t) => t.date === day)
  const st = STATUS[allowance.status]
  const leftText = `${allowance.leftToday < 0 ? '−' : ''}${thb(Math.abs(allowance.leftToday))}`
  // Long amounts step down so they stay inside the gauge's arc
  const leftSize = leftText.length <= 6 ? 'text-4xl' : leftText.length <= 8 ? 'text-3xl' : 'text-2xl'

  // The reorderable cards; Home shows them in the order saved in Spend settings
  const leftShare = allowance.allowance > 0 ? Math.max(0, allowance.leftToday) / allowance.allowance : 0
  const allowanceCard =
    look === 'mochi' && budget > 0 ? (
      <>
        {/* ── Today's allowance, Mochi: a donut that empties as you spend, the amount and a status chip beside it ── */}
        <Card className="animate-rise relative">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-extrabold text-ink">Today</h2>
              <p className="text-sm text-ink-muted">Your little budget for today</p>
            </div>
            <button
              type="button"
              onClick={() => setBudgetOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-muted px-2.5 py-1 text-xs font-semibold text-ink-soft hover:text-ink cursor-pointer"
              aria-label="Edit monthly budget"
            >
              <PencilIcon className="h-3 w-3" />
              {thb(budget)}
            </button>
          </div>
          <div className="mt-3 flex items-center gap-4">
            <div className="relative">
              <Donut left={leftShare} strokeClass={allowance.status === 'ok' ? 'stroke-brand' : st.stroke} />
              <span className="absolute inset-0 grid place-items-center">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-brand-soft text-link">
                  <HeartIcon className="h-6 w-6" fill="currentColor" strokeWidth={0} />
                </span>
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">{allowance.leftToday < 0 ? 'Over today' : 'Left today'}</p>
              <p className={`font-display font-black leading-none tracking-tight tnum ${leftSize} ${allowance.leftToday < 0 ? 'text-loss-ink' : 'text-ink'}`}>{leftText}</p>
              <span className={`mt-2 inline-block rounded-full px-2.5 py-1 text-xs font-bold ${st.chip}`}>
                {st.label}
                {allowance.leftToday >= 0 && ` · ${Math.round(leftShare * 100)}% left`}
              </span>
              <span className="sr-only">
                of {thb(allowance.allowance)}
                {allowance.soft && `, month ${thb(allowance.overBy)} over`}
              </span>
            </div>
          </div>
        </Card>
      </>
    ) : (
    <>
      {/* ── Today's allowance ── */}
      <Card className="animate-rise relative text-center">
        <h2 className="absolute left-5 top-4 font-display text-lg font-extrabold text-ink">Today</h2>
        {budget > 0 ? (
          <>
            <Gauge pct={allowance.allowance > 0 ? allowance.spentToday / allowance.allowance : 1} strokeClass={st.stroke} />
            <div className="-mt-12">
              <p className={`font-display font-extrabold tracking-tight tnum ${leftSize} ${allowance.leftToday < 0 ? 'text-loss-ink' : 'text-ink'}`}>
                {leftText}
              </p>
              {/* Just the gauge and the number; the gauge colour carries the status, the month card the details */}
              <span className="sr-only">
                {allowance.leftToday < 0 ? 'over' : 'left'} today of {thb(allowance.allowance)}, {st.label}
                {allowance.soft && `, month ${thb(allowance.overBy)} over`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setBudgetOpen(true)}
              className="absolute right-4 top-4 inline-flex items-center gap-1 rounded-full bg-surface-muted px-2.5 py-1 text-xs font-semibold text-ink-soft hover:text-ink cursor-pointer"
              aria-label="Edit monthly budget"
            >
              <PencilIcon className="h-3 w-3" />
              {thb(budget)}
            </button>
          </>
        ) : (
          <div className="pb-2 pt-8">
            <p className="text-sm text-ink-muted">Spent today</p>
            <p className="font-display text-4xl font-extrabold tracking-tight tnum text-ink">{thb(allowance.spentToday)}</p>
            <p className="mt-2 text-sm text-ink-muted">Set a monthly budget to see what you can spend each day.</p>
            <Button variant="secondary" size="sm" className="mt-3" onClick={() => setBudgetOpen(true)}>
              Set budget
            </Button>
          </div>
        )}
      </Card>
    </>
    )
  const monthCard = (
    <>
      {/* ── Month at a glance ── */}
      {budget > 0 && (
        <Link to="/spend/analysis" className="block">
          <Card compact hover>
            <div className="flex justify-between text-sm">
              <span className="text-ink-muted">This month</span>
              <span className="font-bold text-ink tnum">
                {thb(spentPeriod)} <span className="font-semibold text-ink-muted">/ {thb(budget)}</span>
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-muted">
              <div
                className={`progress-candy h-full rounded-full ${spentPeriod > budget ? 'bg-loss' : spentPeriod > budget * 0.85 ? 'bg-warn' : 'bg-brand'}`}
                style={{ width: `${Math.min(100, (spentPeriod / budget) * 100)}%` }}
              />
            </div>
            {outsidePeriod > 0 && <p className="mt-1.5 text-xs text-ink-muted tnum">Plus {thb(outsidePeriod)} kept outside the budget</p>}
            <p className="mt-1.5 text-xs text-ink-muted tnum">
              {allowance.daysLeft} {allowance.daysLeft === 1 ? 'day' : 'days'} {settings.cycle?.mode === 'payday' ? 'to payday' : 'left this month'} · See analysis →
            </p>
          </Card>
        </Link>
      )}
    </>
  )
  const dayCard = (
    <>
      {/* ── Day strip + that day's list ── */}
      <Card>
        {/* Logging streak: tap for the sticker book */}
        <button
          type="button"
          onClick={() => setBookOpen(true)}
          className="-mx-1 mb-4 flex w-[calc(100%+0.5rem)] items-center gap-2.5 rounded-2xl bg-flame-soft px-3 py-2 text-left cursor-pointer"
          aria-label={`${paused > 0 ? `${paused}-day streak, paused` : `${streak.length}-day streak`}, ${stickerCount} of ${MILESTONES.length} stickers. Open the sticker book`}
        >
          <FlameBuddy className={`h-9 w-8 shrink-0 ${streak.today ? 'animate-flame-bob' : ''}`} awake={streak.today} />
          <span className="min-w-0 flex-1">
            <span className="block font-display text-sm font-extrabold text-flame-ink tnum">
              {paused > 0 ? `${paused}-day streak · paused` : streak.length > 0 ? `${streak.length}-day streak` : 'Start a streak'}
            </span>
            <span className="block text-xs text-ink-muted">
              {paused > 0
                ? 'Answer below to keep it going'
                : !streak.today
                ? streak.length > 0
                  ? 'Log today to keep it'
                  : 'Log anything today for your first stamp'
                : nextSticker
                  ? `${nextSticker.days - streak.length} more to ${nextSticker.name}`
                  : 'Every sticker collected'}
            </span>
          </span>
          <span className="flex shrink-0 items-center -space-x-2">
            {MILESTONES.filter((m) => earned[m.id])
              .slice(-3)
              .map((m) => (
                <Sticker key={m.id} milestone={m} size="xs" />
              ))}
            <span className="ml-3 text-xs font-semibold text-ink-soft tnum">
              {stickerCount}/{MILESTONES.length}
            </span>
          </span>
        </button>

        {/* Empty days left behind: ask about them instead of breaking the streak */}
        <StreakCatchUp />

        <div className="grid grid-cols-7 gap-1.5" role="tablist" aria-label="Pick a day">
          {days.map((d) => {
            const on = d.date === day
            const dt = parse(d.date)
            const stamped = logged.has(d.date)
            const sticker = stamped ? milestoneOn(logged, d.date) : undefined
            const piggy = piggyDays.has(d.date)
            return (
              <button
                key={d.date}
                type="button"
                role="tab"
                aria-selected={on}
                aria-label={`${dt.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}${piggy ? ', no-spend day' : stamped ? ', logged' : ''}${sticker ? `, ${sticker.name} sticker` : ''}`}
                onClick={() => setDay(d.date)}
                className={`relative flex flex-col items-center rounded-xl border py-1.5 transition-colors cursor-pointer ${
                  on ? 'border-primary bg-primary text-white' : 'border-line text-ink-muted hover:bg-surface-muted/60'
                }`}
              >
                <span className="text-2xs font-semibold">{dt.toLocaleDateString('en-GB', { weekday: 'short' })}</span>
                <span className={`text-base font-bold tnum ${on ? '' : 'text-ink'}`}>{dt.getDate()}</span>
                {/* A logged day gets a little flame stamp (a piggy bank when you marked it "No spending"); the day a streak hit a milestone wears its sticker */}
                {piggy ? (
                  <PiggyStamp className={`mt-0.5 h-3 w-3 ${on ? 'text-white' : 'text-piggy'}`} />
                ) : (
                  <DayStamp className={`mt-0.5 h-3 w-3 ${stamped ? (on ? 'text-white' : 'text-flame') : 'text-transparent'}`} />
                )}
                {sticker && <Sticker milestone={sticker} size="xs" className="absolute -right-2 -top-3" />}
              </button>
            )
          })}
        </div>

        <div className="mt-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-extrabold text-ink">{day === today ? 'Today' : parse(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}</h2>
          <span className="text-sm font-bold text-ink tnum">
            {daySpent > 0 && '−'}
            {thb(daySpent, true)}
          </span>
        </div>
        {dayTxns.length === 0 ? (
          noSpend ? (
            <EmptyState
              icon={<PiggyStamp className="h-7 w-7" />}
              accent="var(--color-piggy)"
              title="No-spend day"
              description="Stamped. It counts toward your streak."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => updateSettings({ noSpendDays: toggleNoSpend(settings.noSpendDays, day) })}>
                    Undo
                  </Button>
                  <AddButton onClick={() => openQuickAdd()} label="Add transaction" />
                </div>
              }
            />
          ) : (
            <EmptyState
              icon={<WalletIcon className="h-7 w-7" />}
              title={day === today ? 'Nothing logged today' : 'Nothing logged this day'}
              description="Tap + to record what you spend or earn, or stamp the day if you spent nothing."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => updateSettings({ noSpendDays: toggleNoSpend(settings.noSpendDays, day) })}>
                    No spending
                  </Button>
                  <AddButton onClick={() => openQuickAdd()} label="Add transaction" />
                </div>
              }
            />
          )
        ) : (
          <>
            <div className="mt-1 divide-y divide-line">
              {dayTxns.slice(0, DAY_LIMIT).map((t) => (
                <TxnRow key={t.id} txn={t} methods={methods} />
              ))}
            </div>
            {dayTxns.length > DAY_LIMIT && (
              <div className="mt-2 border-t border-line pt-3 text-center">
                <TextLink to={`/spend/txns?from=${day}&to=${day}`}>See all {dayTxns.length} →</TextLink>
              </div>
            )}
            {/* Only rows from Invest (a DCA buy, a dividend): nothing you logged, so the day can still be stamped */}
            {!dayTxns.some(countsAsLogged) && (
              <div className="mt-2 flex items-center justify-between gap-3 border-t border-line pt-3">
                <span className="text-xs text-ink-muted">{noSpend ? 'No-spend day, stamped.' : 'Spent nothing else?'}</span>
                <Button variant="secondary" size="sm" className="shrink-0 whitespace-nowrap" onClick={() => updateSettings({ noSpendDays: toggleNoSpend(settings.noSpendDays, day) })}>
                  {noSpend ? 'Undo' : 'No spending'}
                </Button>
              </div>
            )}
          </>
        )}
      </Card>
    </>
  )
  const cards: Record<HomeCardId, ReactNode> = {
    allowance: allowanceCard,
    month: monthCard,
    analysis: <HomeAnalysisCard />,
    recurring: <RecurringDue />,
    loans: <HomeLoansCard />,
    days: dayCard,
  }
  const order = homeOrder(settings.homeOrder)
  // Only ids of cards that still exist count, so a removed card can't keep "Reset" showing
  const hidden = (settings.homeHidden ?? []).filter((id): id is HomeCardId => order.includes(id as HomeCardId))
  const shown = order.filter((id) => !hidden.includes(id))

  return (
    <div className="space-y-5">
      {/* The standard page header: the date is the eyebrow, the greeting the title */}
      <PageHeader
        eyebrow={parse(today).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
        title={`${greeting}${userName ? `, ${userName}` : ''}`}
        subtitle="Here's where your money stands today."
        action={
          <div className="flex items-center gap-2">
            <div className="hidden lg:block">
              <AddButton onClick={() => openQuickAdd()} label="Add" />
            </div>
            <ArrangeButton label="Arrange cards" onClick={() => setArrangeOpen(true)} />
          </div>
        }
      />

      {/* Card bills, loans, recurring bills, DCA buys and dividends due: both sides' to-dos in one place */}
      <TodayStack />

      {/* Cards in your order; on wide screens they flow down two columns */}
      <div className="flex flex-col gap-5 lg:block lg:columns-2 lg:gap-5">
        {shown.map((id) => (
          <div key={id} className="break-inside-avoid empty:hidden lg:mb-5">
            {cards[id]}
          </div>
        ))}
      </div>
      {shown.length === 0 && <AllHidden onArrange={() => setArrangeOpen(true)} />}

      <ArrangeSheet
        open={arrangeOpen}
        order={order}
        hidden={hidden}
        onChange={(next) => updateSettings({ homeOrder: isDefaultOrder(next) ? undefined : next })}
        onToggle={(id) => updateSettings({ homeHidden: toggleHidden(hidden, id) })}
        onReset={() => updateSettings({ homeOrder: undefined, homeHidden: undefined })}
        onClose={() => setArrangeOpen(false)}
      />

      <StickerBook open={bookOpen} onClose={() => setBookOpen(false)} streak={streak.length} best={best} today={streak.today} earned={earned} />

      <BudgetModal
        open={budgetOpen}
        initial={budget}
        onClose={() => setBudgetOpen(false)}
        onSave={(v) => {
          setMonthlyBudget(v > 0 ? v : undefined)
          setBudgetOpen(false)
        }}
      />
    </div>
  )
}

function BudgetModal({ open, initial, onClose, onSave }: { open: boolean; initial: number; onClose: () => void; onSave: (v: number) => void }) {
  const [value, setValue] = useState('')
  const [lastOpen, setLastOpen] = useState(false)
  if (open !== lastOpen) {
    setLastOpen(open)
    if (open) setValue(initial > 0 ? String(initial) : '')
  }
  const n = Number(value.replace(/,/g, ''))
  const valid = value === '' || (Number.isFinite(n) && n >= 0)

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Monthly budget"
      description="What you plan to spend each month, excluding investing and transfers."
      size="sm"
      footer={
        <Button data-modal-submit className="w-full" disabled={!valid} onClick={() => onSave(value === '' ? 0 : n)}>
          Save
        </Button>
      }
    >
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold text-ink-soft">Budget per month</span>
        <div className="flex h-11 items-center rounded-xl border border-line-strong bg-surface-muted focus-within:bg-surface px-3.5 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15">
          <span className="mr-2 text-ink-muted">฿</span>
          <input
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/[^\d.,]/g, ''))}
            placeholder="Enter baht"
            className="w-full bg-transparent text-base text-ink outline-none tnum placeholder:text-ink-faint"
          />
        </div>
        <span className="mt-1.5 block text-xs text-ink-muted">Leave empty to turn the budget off.</span>
      </label>
    </Modal>
  )
}

/** Shown when every card is switched off, so Home isn't left blank with no way back. */
function AllHidden({ onArrange }: { onArrange: () => void }) {
  return (
    <Card className="text-center">
      <p className="text-sm text-ink-muted">All cards are hidden.</p>
      <Button variant="secondary" size="sm" className="mt-3" onClick={onArrange}>
        Show cards
      </Button>
    </Card>
  )
}

/** Reorder Home's cards and switch them on or off; each change is saved right away. */
function ArrangeSheet({
  open,
  order,
  hidden,
  onChange,
  onToggle,
  onReset,
  onClose,
}: {
  open: boolean
  order: HomeCardId[]
  hidden: HomeCardId[]
  onChange: (next: HomeCardId[]) => void
  onToggle: (id: HomeCardId) => void
  onReset: () => void
  onClose: () => void
}) {
  return (
    <ReorderSheet
      open={open}
      onClose={onClose}
      title="Arrange cards"
      description="Choose which cards show on Home and in what order. Today's bills, loans and buys always stay on top. Loans & installments shows once you add one."
      items={order.map((id) => ({ id, label: HOME_CARDS.find((c) => c.id === id)?.label ?? id }))}
      onMove={(id, delta) => onChange(moveCard(order, id as HomeCardId, delta))}
      hidden={hidden}
      onToggle={(id) => onToggle(id as HomeCardId)}
      canReset={!isDefaultOrder(order) || hidden.length > 0}
      onReset={onReset}
    />
  )
}
