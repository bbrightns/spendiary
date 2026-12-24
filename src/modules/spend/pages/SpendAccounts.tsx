import { useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '../../../components/layout/PageHeader'
import { Card } from '../../../components/ui/Card'
import { AddButton } from '../../../components/ui/AddButton'
import { Button } from '../../../components/ui/Button'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { CashLiquidity } from '../../../pages/CashLiquidity'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ChevronDownIcon, CreditCardIcon, LockClosedIcon } from '../../../components/icons'
import { localDateStr, thb, thbCompact, thbSigned } from '../../../lib/format'
import type { CashAccount, SpendCard } from '../../../lib/types'
import { newCashAccount, sortCashAccounts } from '../../../lib/calc'
import { EditAccountModal } from '../../../components/forms/EditCashAccountModal'
import { useToast } from '../../../store/ToastContext'
import { CardSheet, WalletSheet } from '../AccountSheets'
import { GoalsSection } from '../Goals'
import { inPeriod, isCalendar, moveId, periodFor } from '../logic'
import { CardStack } from '../CardStack'
import { totalAvailable } from '../credit'
import { useData } from '../../../store/DataContext'
import { MethodIcon } from '../PayMethodPicker'
import { ArrangeButton, ReorderSheet } from '../ReorderSheet'
import { cardOrder, isDefaultOrder, moveInOrder } from '../../../lib/cardOrder'
import { DEFAULT_CARD_FILTER, filterCards, isFiltering, readCardFilter, writeCardFilter, type CardFilter, type CardFilterMode } from '../cardFilter'
import { useSpend, type PayMethod } from '../useSpend'

const ACCOUNT_SECTIONS = ['cards', 'wallets'] as const
/** Everyday wallets shown before the rest fold behind a "more" tile */
const EVERYDAY_SHOWN = 6
type AccountSection = (typeof ACCOUNT_SECTIONS)[number]

/** 1234 → 1.2K, for the tiny in / out line on a wallet tile. */
const compact = (v: number) => thbCompact(v).replace(/^฿\s/, '')

type AccountsView = 'pay' | 'cash'
const VIEW_OPTIONS = [
  { value: 'pay', label: 'Cards & wallets' },
  { value: 'cash', label: 'Cash & interest' },
] as const

/** About how many em a tile's amount takes without its satang (tabular digits ~0.62em, comma ~0.3em, "฿ " ~0.9em) */
function amountEms(balance: number): number {
  if (Math.abs(balance) >= 1_000_000) return 5.4 // "฿ 1.06M", no satang
  const digits = String(Math.floor(Math.abs(balance))).length
  return 0.9 + digits * 0.62 + Math.floor((digits - 1) / 3) * 0.3 + (balance < 0 ? 0.6 : 0)
}

/**
 * One font size for every wallet tile, set by the longest amount: 18px when it fits, smaller so
 * the satang (12px, ~20px wide) still show on a third of a phone. The same size keeps a row level.
 */
function amountSize(balances: number[]): string {
  const ems = Math.max(4, ...balances.map(amountEms)) * 1.04
  return `min(1.125rem, calc((100cqw - 20px) / ${ems.toFixed(2)}))`
}

export function SpendAccounts() {
  const { transactions, methods, cards, settings, bills, toggleFavorite, updateSettings } = useSpend()
  // Cash & liquidity (bucket, interest, USD accounts) is a second view of the same wallets
  const [searchParams, setSearchParams] = useSearchParams()
  const view: AccountsView = searchParams.get('view') === 'cash' ? 'cash' : 'pay'
  const setView = (v: AccountsView) => {
    const next = new URLSearchParams(searchParams)
    if (v === 'cash') next.set('view', 'cash')
    else next.delete('view')
    setSearchParams(next, { replace: true })
  }
  const { data, setCashAccounts, usdThb } = useData()
  const liabilities = data.liabilities ?? []
  const { showToast } = useToast()
  // Adding a wallet happens here, with the same form Cash & Liquidity uses
  const [newWallet, setNewWallet] = useState<CashAccount | null>(null)
  const [cardSheet, setCardSheet] = useState<{ open: boolean; card?: SpendCard }>({ open: false })
  const [walletSheet, setWalletSheet] = useState<PayMethod | undefined>()
  const [arrange, setArrange] = useState<'cards' | 'wallets' | 'sections' | null>(null)
  // Credit cards or wallets first: stacked on phones, left and right columns from md
  const sectionOrder = cardOrder(ACCOUNT_SECTIONS, settings.accountsOrder)
  const walletsFirst = sectionOrder[0] === 'wallets'
  const period = useMemo(() => periodFor(localDateStr(), settings.cycle), [settings.cycle])
  const periodName = isCalendar(settings.cycle) ? 'This month' : 'This pay cycle'
  const favs = settings.favoriteAccountIds ?? []
  const [filter, setFilterState] = useState<CardFilter>(readCardFilter)
  const setFilter = (f: CardFilter) => {
    setFilterState(f)
    writeCardFilter(f)
  }
  const shownCards = filterCards(cards, filter, favs)
  const hiddenCards = cards.filter((c) => !shownCards.includes(c))
  // Hidden cards can still owe money or have a bill coming, so say so instead of just dropping them
  const hiddenOwed = hiddenCards.reduce((s, c) => s + c.balance, 0)
  const hiddenDue = bills.filter((b) => b.amountDue > 0 && (b.status === 'overdue' || b.status === 'due') && hiddenCards.some((c) => c.id === b.card.id)).length

  const wallets = methods.filter((m) => m.kind === 'cash')
  const walletAmountSize = amountSize(wallets.map((w) => w.balance))
  // Locked savings aren't for spending; the rest is ready to use
  const walletTotal = wallets.reduce((s, w) => s + w.balance, 0)
  const lockedTotal = wallets.filter((w) => w.locked).reduce((s, w) => s + w.balance, 0)
  // An overpaid card is below zero and shows as a negative amount owed
  const owed = cards.reduce((s, c) => s + c.balance, 0)
  // Each shared limit counted once, less installment holds
  const credit = totalAvailable(cards, liabilities)
  const limit = credit.limit
  const usedPct = limit > 0 ? Math.min(100, Math.max(0, ((limit - credit.left) / limit) * 100)) : 0

  // This month's in / out per wallet (transfers count on both sides)
  const flows = useMemo(() => {
    const map = new Map<string, { in: number; out: number }>()
    const bump = (id: string | undefined, key: 'in' | 'out', v: number) => {
      if (!id) return
      const f = map.get(id) ?? { in: 0, out: 0 }
      f[key] += v
      map.set(id, f)
    }
    for (const t of transactions) {
      if (!inPeriod(period, t.date)) continue
      if (t.type === 'income') bump(t.accountId, 'in', t.amount)
      else if (t.type === 'expense') bump(t.accountId, 'out', t.amount)
      else {
        bump(t.accountId, 'out', t.amount)
        bump(t.toAccountId, 'in', t.amount)
      }
    }
    return map
  }, [transactions, period])

  // Everyday wallets up front; savings and archived ones fold away under their own row
  const [showAllEveryday, setShowAllEveryday] = useState(false)
  const [openGroups, setOpenGroups] = useState({ savings: false, archived: false })
  const toggleGroup = (g: 'savings' | 'archived') => setOpenGroups((o) => ({ ...o, [g]: !o[g] }))
  const active = wallets.filter((w) => !w.archived)
  const everyday = active.filter((w) => !w.locked)
  const savings = active.filter((w) => w.locked)
  const archived = wallets.filter((w) => w.archived)
  // Past six wallets, show the ones in use (starred, the default, or moved this period) and fold the rest
  const inUse = everyday.filter((w) => favs.includes(w.id) || settings.defaultAccountId === w.id || flows.has(w.id))
  const trim = !showAllEveryday && everyday.length > EVERYDAY_SHOWN
  const shownEveryday = trim ? (inUse.length >= 3 ? inUse : everyday.slice(0, EVERYDAY_SHOWN)) : everyday
  const hiddenEveryday = everyday.length - shownEveryday.length

  // One wallet tile; archived ones are faded
  const walletTile = (w: PayMethod) => {
    const f = flows.get(w.id)
    const isDefault = settings.defaultAccountId === w.id
    // Wallets can't really go below zero, so this is almost always a txn logged to the wrong one
    const overdrawn = w.balance < 0
    return (
      <div
        key={w.id}
        role="button"
        tabIndex={0}
        onClick={() => setWalletSheet(w)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
          e.preventDefault()
          setWalletSheet(w)
        }}
        aria-label={`${w.name}${isDefault ? ', default' : ''}${w.locked ? ', locked savings' : ''}, ${thbSigned(w.balance, true)}${overdrawn ? ', overdrawn' : ''}`}
        title={`${w.name} · ${thbSigned(w.balance, true)}`}
        // The wallet's color washes in from the top and is gone before the amount
        style={w.color ? { background: `linear-gradient(180deg, color-mix(in srgb, ${w.color} var(--wallet-wash), transparent), transparent var(--wallet-wash-end)), var(--color-surface)` } : undefined}
        className={`@container relative ${w.archived ? 'opacity-60' : ''} flex aspect-square min-w-0 flex-col rounded-2xl border bg-surface p-1.5 min-[370px]:p-2 sm:p-2.5 text-left shadow-[var(--shadow-soft)] transition-all cursor-pointer hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
          overdrawn ? 'border-loss/60 ring-1 ring-loss/25' : isDefault ? 'border-brand/60 ring-1 ring-brand/30' : 'border-line'
        }`}
      >
        <p className="line-clamp-2 min-w-0 text-xs font-semibold leading-snug text-ink [overflow-wrap:break-word]">{w.name}</p>

        {/* Baht big with satang small and faint; millions go compact. The activity line keeps its
            height when empty, so the amounts in a row line up */}
        <div className="mt-auto min-w-0">
          <p
            className={`truncate font-display font-extrabold leading-tight tracking-tight tnum ${overdrawn ? 'text-loss-ink' : 'text-ink'}`}
            style={{ fontSize: walletAmountSize }}
          >
            {Math.abs(w.balance) >= 1_000_000 ? (
              thbCompact(w.balance)
            ) : (
              <>
                {thbSigned(w.balance, true).slice(0, -3)}
                <span className={`text-2xs font-bold ${overdrawn ? 'text-loss-ink/70' : 'text-ink-faint'}`}>{thbSigned(w.balance, true).slice(-3)}</span>
              </>
            )}
          </p>
          <p className="mt-0.5 flex min-h-[1lh] items-center gap-1 truncate text-2xs leading-tight text-ink-faint tnum">
            {/* Savings you can't spend */}
            {w.locked && <LockClosedIcon aria-label="Locked" className="h-3 w-3 shrink-0" />}
            {overdrawn ? (
              <span className="font-bold text-loss-ink">Overdrawn</span>
            ) : f ? (
              <>+{compact(f.in)} · −{compact(f.out)}</>
            ) : null}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Spend"
        title="Accounts"
        subtitle="Every wallet and credit card lives here. Star the ones you use most."
        action={view === 'pay' ? <ArrangeButton label="Arrange sections" onClick={() => setArrange('sections')} /> : undefined}
      />

      <SegmentedControl
        options={VIEW_OPTIONS}
        value={view}
        onChange={setView}
        size="sm"
        shape="pill"
        fullWidth={false}
        ariaLabel="Accounts view"
      />

      {view === 'cash' ? (
        <CashLiquidity />
      ) : (
      <>
      {/* md+: card stack on the left, wallets fill the rest */}
      <div
        className={`flex flex-col gap-6 md:grid md:items-start xl:gap-8 ${walletsFirst ? 'md:grid-cols-[minmax(0,1fr)_360px]' : 'md:grid-cols-[360px_minmax(0,1fr)]'}`}
      >
        {/* ── Credit cards ── */}
        <section className="space-y-3">
          <div>
            <div className="flex items-center justify-between px-1">
              <h2 className="font-display text-lg font-extrabold text-ink">Credit cards</h2>
              {cards.length > 0 && (
                <div className="flex items-center gap-2">
                  {cards.length > 1 && <ArrangeButton label="Arrange credit cards" onClick={() => setArrange('cards')} />}
                  <AddButton onClick={() => setCardSheet({ open: true })} label="Add card" />
                </div>
              )}
            </div>
            {/* One line for all cards: owed, share of the limit used (installment holds count), and what's left */}
            {cards.length > 0 && (
              <p className="mt-1 px-1 text-xs text-ink-muted tnum">
                Owed <span className="font-semibold text-ink-soft">{thbSigned(owed)}</span>
                {limit > 0 && (
                  <>
                    {' · '}
                    <span className="font-semibold text-ink-soft">{usedPct.toFixed(0)}%</span> used{' · '}
                    <span className="font-semibold text-ink-soft">{thb(Math.max(0, credit.left))}</span> left
                  </>
                )}
              </p>
            )}
            {cards.length > 1 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 px-1" role="group" aria-label="Filter credit cards">
                {([['all', 'All'], ['starred', 'Starred'], ['balance', 'Has balance']] as [CardFilterMode, string][]).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={filter.mode === mode}
                    onClick={() => setFilter({ ...filter, mode })}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                      filter.mode === mode ? 'border-brand bg-brand text-white' : 'border-line bg-surface text-ink-soft hover:bg-surface-muted'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={filter.hideZero || filter.mode === 'balance'}
                  disabled={filter.mode === 'balance'}
                  onClick={() => setFilter({ ...filter, hideZero: !filter.hideZero })}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                    filter.hideZero || filter.mode === 'balance' ? 'border-brand/50 bg-brand-soft text-brand-ink' : 'border-dashed border-line bg-surface text-ink-muted hover:bg-surface-muted'
                  }`}
                >
                  Hide ฿0
                </button>
              </div>
            )}
            {hiddenCards.length > 0 && (
              <div role="status" className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-warn/40 bg-warn-soft px-3 py-2 text-xs text-warn-ink">
                <span className="min-w-0">
                  <span className="font-bold">
                    {hiddenCards.length} of {cards.length} cards hidden
                  </span>
                  {hiddenOwed !== 0 && <span className="tnum"> · {thbSigned(hiddenOwed)} owed on them</span>}
                  {hiddenDue > 0 && <span className="font-bold"> · {hiddenDue} bill{hiddenDue > 1 ? 's' : ''} due</span>}
                </span>
                <button type="button" onClick={() => setFilter(DEFAULT_CARD_FILTER)} className="shrink-0 rounded-full bg-warn px-3 py-1 font-bold text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                  Show all
                </button>
              </div>
            )}
          </div>
          {cards.length === 0 ? (
            <Card>
              <EmptyState
                icon={<CreditCardIcon className="h-7 w-7" />}
                title="Add a credit card"
                description="Pay with it in Quick add, and see what you owe, your limit, and when the bill is due."
                action={<AddButton onClick={() => setCardSheet({ open: true })} label="Add card" />}
              />
            </Card>
          ) : shownCards.length === 0 ? (
            <Card>
              <EmptyState
                icon={<CreditCardIcon className="h-7 w-7" />}
                title="No cards match"
                description={isFiltering(filter) ? 'Every card is hidden by the current filter.' : ''}
                action={<Button onClick={() => setFilter(DEFAULT_CARD_FILTER)}>Show all cards</Button>}
              />
            </Card>
          ) : (
            <CardStack
              cards={shownCards}
              bills={bills}
              transactions={transactions}
              defaultId={settings.defaultAccountId}
              favoriteIds={favs}
              onToggleFavorite={toggleFavorite}
              onEdit={(card) => setCardSheet({ open: true, card })}
            />
          )}
        </section>

        {/* ── Wallets ── */}
        <section className={`space-y-3 ${walletsFirst ? 'order-first' : ''}`}>
          <div>
            <div className="flex items-center justify-between px-1">
              <h2 className="font-display text-lg font-extrabold text-ink">Wallets</h2>
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => setView('cash')} className="text-sm font-semibold text-link hover:underline cursor-pointer">
                  Interest & buckets
                </button>
                {wallets.length > 1 && <ArrangeButton label="Arrange wallets" onClick={() => setArrange('wallets')} />}
              </div>
            </div>
            {/* One line for all wallets: the total, what's ready to spend, and what sits in locked savings */}
            {wallets.length > 0 && (
              <p className="mt-1 px-1 text-xs text-ink-muted tnum">
                Total <span className="font-semibold text-ink-soft">{thbSigned(walletTotal)}</span>
                {lockedTotal !== 0 && (
                  <>
                    {' · '}
                    <span className="font-semibold text-ink-soft">{thbSigned(walletTotal - lockedTotal)}</span> ready{' · '}
                    <span className="font-semibold text-ink-soft">{thbSigned(lockedTotal)}</span> locked
                  </>
                )}
              </p>
            )}
          </div>
          {wallets.length === 0 ? (
            <Card>
              <EmptyState
                icon={<MethodIcon method={{ kind: 'cash' }} className="h-7 w-7" />}
                title="Add a wallet"
                description="Add the bank accounts and cash you pay from, then log spending against them here."
                action={<Button onClick={() => setNewWallet(newCashAccount())}>Add wallet</Button>}
              />
            </Card>
          ) : (
            <div className="space-y-3">
              {/* Bento: three square tiles a row on phones; wider screens fit as many 120px+ tiles as
                  the row holds and stretch them to fill it, so there's no empty strip at the sides */}
              <div className="grid w-full grid-cols-3 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(120px,1fr))] sm:gap-3 auto-rows-fr">
                {shownEveryday.map(walletTile)}
                {/* The rest of the everyday wallets wait behind one tile */}
                {(hiddenEveryday > 0 || showAllEveryday) && everyday.length > EVERYDAY_SHOWN && (
                  <button
                    type="button"
                    onClick={() => setShowAllEveryday((v) => !v)}
                    className="flex aspect-square flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-line-strong text-xs font-bold text-ink-soft transition-colors cursor-pointer hover:bg-surface-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    <ChevronDownIcon className={`h-5 w-5 transition-transform ${showAllEveryday ? 'rotate-180' : ''}`} />
                    {showAllEveryday ? 'Show less' : `${hiddenEveryday} more`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNewWallet(newCashAccount())}
                  // Brand-tinted so it reads as an action in both themes, not as an empty slot
                  className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-brand/40 bg-brand-soft/30 text-xs font-bold text-brand-ink transition-colors cursor-pointer hover:border-brand/70 hover:bg-brand-soft/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  <span className="grid h-8 w-8 place-items-center rounded-xl bg-brand text-lg font-bold leading-none text-white shadow-xs">+</span>
                  Add wallet
                </button>
              </div>
              {savings.length > 0 && (
                <WalletGroup title="Savings & locked" wallets={savings} open={openGroups.savings} onToggle={() => toggleGroup('savings')}>
                  <div className="grid w-full grid-cols-3 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(120px,1fr))] sm:gap-3 auto-rows-fr">{savings.map(walletTile)}</div>
                </WalletGroup>
              )}
              {archived.length > 0 && (
                <WalletGroup title="Archived" wallets={archived} open={openGroups.archived} onToggle={() => toggleGroup('archived')}>
                  <div className="grid w-full grid-cols-3 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(120px,1fr))] sm:gap-3 auto-rows-fr">{archived.map(walletTile)}</div>
                </WalletGroup>
              )}
            </div>
          )}
          <p className="px-1 text-center text-xs text-ink-muted md:text-left">In / out is {periodName.toLowerCase()}. USD accounts are under Cash & interest.</p>
        </section>
      </div>

      {newWallet && (
        <EditAccountModal
          open
          initialAccount={newWallet}
          onClose={() => setNewWallet(null)}
          onSave={(saved) => {
            setCashAccounts(sortCashAccounts([...(data.cashAccounts ?? []), saved], usdThb))
            setNewWallet(null)
            showToast(`Added "${saved.name}"`, 'success')
          }}
        />
      )}

      <GoalsSection />
      </>
      )}

      <ReorderSheet
        open={arrange === 'sections'}
        onClose={() => setArrange(null)}
        title="Arrange sections"
        description="Show wallets or credit cards first. On a wide screen the first one sits on the left."
        items={sectionOrder.map((id) => ({ id, label: id === 'cards' ? 'Credit cards' : 'Wallets' }))}
        onMove={(id, delta) => {
          const next = moveInOrder(sectionOrder, id as AccountSection, delta)
          updateSettings({ accountsOrder: isDefaultOrder(ACCOUNT_SECTIONS, next) ? undefined : next })
        }}
        canReset={walletsFirst}
        onReset={() => updateSettings({ accountsOrder: undefined })}
      />
      <ReorderSheet
        open={arrange === 'cards'}
        onClose={() => setArrange(null)}
        title="Arrange credit cards"
        description="Sets the order of the card stack and the cards in Quick add."
        items={cards.map((c) => ({
          id: c.id,
          label: c.last4 ? `${c.name} •• ${c.last4}` : c.name,
          leading: <span className="h-6 w-9 shrink-0 rounded-md shadow-xs" style={{ background: c.color ?? '#0f172a' }} />,
        }))}
        onMove={(id, delta) => updateSettings({ cardOrder: moveId(cards.map((c) => c.id), id, delta) })}
        canReset={!!settings.cardOrder}
        onReset={() => updateSettings({ cardOrder: undefined })}
      />
      <ReorderSheet
        open={arrange === 'wallets'}
        onClose={() => setArrange(null)}
        title="Arrange wallets"
        description="Sets the order of the wallet tiles and the wallets in Quick add."
        items={wallets.map((w) => ({
          id: w.id,
          label: w.name,
          leading: (
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-surface-muted" style={w.color ? { background: `${w.color}22` } : undefined}>
              <MethodIcon method={w} className="h-4 w-4" />
            </span>
          ),
        }))}
        onMove={(id, delta) => updateSettings({ walletOrder: moveId(wallets.map((w) => w.id), id, delta) })}
        canReset={!!settings.walletOrder}
        onReset={() => updateSettings({ walletOrder: undefined })}
      />
      <CardSheet open={cardSheet.open} card={cardSheet.card ? cards.find((c) => c.id === cardSheet.card!.id) : undefined} onClose={() => setCardSheet({ open: false })} />
      <WalletSheet wallet={walletSheet} onClose={() => setWalletSheet(undefined)} />
    </div>
  )
}

/** A folded group of wallets (savings, archived): one plain row with their count and total, the tiles when open. */
function WalletGroup({ title, wallets, open, onToggle, children }: { title: string; wallets: PayMethod[]; open: boolean; onToggle: () => void; children: ReactNode }) {
  const total = wallets.reduce((s, w) => s + w.balance, 0)
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2 rounded-xl px-1 py-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        <span className="text-sm font-semibold text-ink-soft">{title}</span>
        <span className="min-w-0 flex-1 truncate text-xs text-ink-muted tnum">
          {wallets.length} {wallets.length === 1 ? 'wallet' : 'wallets'} · {thbSigned(total)}
        </span>
        <ChevronDownIcon className={`h-4 w-4 shrink-0 text-ink-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="mt-2">{children}</div>}
    </div>
  )
}
