export type AssetClass = 'fund' | 'stock' | 'crypto' | 'gold' | 'real_estate' | 'cash'
export type InvestAssetClass = 'fund' | 'stock' | 'crypto' | 'gold' | 'real_estate'

/**
 * One place a holding is kept: a wallet or vault for BTC and gold, a broker for US stocks.
 * The holding's units and cost are the sums of its locations (src/lib/locations.ts).
 */
export interface HoldingLocation {
  id: string
  /** e.g. "Ledger", "Hua Seng Heng", "Webull", "Dime" */
  name: string
  /** Quantity held here, in the holding's own unit: BTC, grams or shares */
  qty: number
  /** Total THB spent on what is held here */
  thbSpent: number
  /** US stocks: total USD spent on what is held here, so each broker keeps its own $ average */
  usdSpent?: number
  /** Locked pockets cannot be sold from or moved out of */
  isLocked?: boolean
}

export interface Holding {
  id: string
  name: string
  ticker: string
  assetClass: AssetClass
  /** Optional custom tag or category (e.g. "อสังหา", "หุ้นเมกา", "หุ้นเทค", "ตราสารหนี้", "ปันผล") */
  tag?: string
  /** Units / shares / coins held (totalUnits) */
  units: number
  /** Total units held */
  totalUnits?: number
  /** Total THB actually spent/invested */
  totalThbInvested?: number
  /** Total USD actually spent/invested */
  totalUsdInvested?: number
  /** Average cost per unit in USD */
  avgCostUsd?: number
  /** Average cost per unit in THB */
  avgCostThb?: number
  /** Average cost per unit, in THB (for backwards compatibility) */
  avgCost: number
  /** Latest market price / NAV per unit you filled in, in THB */
  price: number
  /**
   * Set when no real price was known and `price` was filled with the average cost instead.
   * While `price` still equals it the holding has no real price: it counts at cost, with no P/L.
   * Any real price (live quote, a buy, a sale, one typed in) replaces `price` and ends that.
   */
  placeholderPrice?: number
  /** ISO date the price was last updated */
  updatedAt?: string
  /** Where it is kept, for BTC, gold and US stocks; when set, units and cost are the sums of these */
  locations?: HoldingLocation[]
  /** Whether this holding pays dividends */
  paysDividend?: boolean
  /** Expected dividend per share (in THB or USD based on holding) */
  expectedDps?: number
  /** Specific months (1-12) when dividend is expected to be paid */
  dividendMonths?: number[]
  /** Month-specific expected DPS schedule (supports varying DPS across payout rounds) */
  dividendPayouts?: DividendPayoutSchedule[]
  /** Default cash account ID to deposit dividends into */
  defaultCashAccountId?: string
  /** Whether this holding is locked in Safe-Haven to prevent accidental sales or deletion */
  isLocked?: boolean
}

export interface DividendPayoutSchedule {
  month: number // 1-12
  dps: number   // Dividend per share for this round
}

export interface RetirementSettings {
  /** Monthly spend after retirement, in THB (in today's money) */
  monthlySpend: number
  /** Target age to retire */
  retireAge: number
  /** Age at which you expect to die */
  deadAge: number
  /** Expected annual inflation rate, e.g. 0.03 for 3% */
  inflationRate?: number
  /** Expected annual portfolio return, e.g. 0.08 for 8% */
  expectedReturn?: number
  /** Date of birth, YYYY-MM-DD */
  birthDate?: string
  /** Monthly investment override — defaults to sum of DCA plans if not set */
  monthlyInvest?: number
  /** Annual growth rate for savings/investment, as decimal (e.g. 0.05 for 5%) */
  annualSavingsGrowth?: number
  /** Post-retirement withdrawal strategy: lump_sum (withdraw all) or drawdown (keep invested) */
  withdrawalStrategy?: 'lump_sum' | 'drawdown'
}

export type DcaFrequency = 'daily' | 'weekly' | 'monthly'

export interface DcaPlan {
  id: string
  name: string
  ticker?: string
  assetClass: AssetClass
  /** How often the buy executes */
  frequency?: DcaFrequency   // defaults to 'monthly' for legacy plans
  /** Amount per frequency period, in THB */
  monthlyAmount: number
  /**
   * Monthly: day of month (1–28)
   * Weekly:  day of week (1=Mon … 7=Sun)
   * Daily:   unused
   */
  dayOfMonth: number
  /**
   * HH:mm the buy is logged at, whenever it's confirmed (e.g. "09:00" for a broker's morning run);
   * unset = the time it's confirmed
   */
  time?: string
  /** Linked portfolio holding id — set when created from "From my portfolio" */
  holdingId?: string
  /** Location (wallet, vault or broker) each confirmed buy goes into by default */
  locationId?: string
  /** For Cash plans: linked cash account id to deposit funds into when confirming */
  cashAccountId?: string
  /** Cash account each buy is paid from by default (balance goes down on confirm); unset = not tracked */
  payFromAccountId?: string
  /** ISO date strings of confirmed buys, newest first */
  confirmedDates?: string[]
  /** ISO date strings of skipped periods, newest first */
  skippedDates?: string[]
}

export type Frequency = 'weekly' | 'biweekly' | 'monthly' | 'quarterly'
export type CashAccountCategory = 'spending' | 'locked'
export type CashPayoutSchedule = 'monthly' | 'semi_annual' | 'annual' | 'custom'

export interface Transfer {
  id: string
  recipient: string
  note?: string
  /** Amount per transfer, in THB */
  amount: number
  frequency: Frequency
  /** Transfers already sent */
  completed: number
  /** Total transfers in the schedule */
  total: number
  /** ISO date the schedule expires */
  expiryDate: string
}

export interface CashAccount {
  id: string
  /** Where the cash sits, e.g. "KBank", "SCB" */
  name: string
  /** Balance amount */
  balance: number
  /** Currency of the account: THB or USD (defaults to THB if undefined) */
  currency?: 'THB' | 'USD'
  /**
   * USD accounts: what the current balance cost in baht, so its average rate is thbCost ÷ balance.
   * Exchanges add what they cost, sales add the proceeds at the sale's rate, and any other change
   * keeps the average rate (store/usdCost.ts). Unset = not known, and today's rate stands in.
   */
  thbCost?: number
  /** Purpose / Liquidity bucket */
  category?: CashAccountCategory
  /**
   * Closed or no longer used: kept with its history and balance (still in net worth), but folded away on
   * Spend → Accounts and left out of the pickers for new entries
   */
  archived?: boolean
  /** Bank / institution preset key */
  bankPreset?: string
  /** Optional custom color */
  color?: string
  /** Annual interest rate in percentage (e.g. 2.22 or 5.50) */
  interestRate?: number
  /** Maximum principal amount eligible for the interest rate (e.g. 10000 for Dime 3%) */
  maxEligibleBalance?: number
  /** Payout schedule pattern */
  payoutSchedule?: CashPayoutSchedule
  /** Specific months (1-12) when interest is paid */
  payoutMonths?: number[]
}

export interface DividendRecord {
  id: string
  holdingId?: string
  holdingName: string
  ticker: string
  assetClass: AssetClass
  /** ISO date string YYYY-MM-DD */
  paymentDate: string
  /** Dividend Per Share in THB (or USD for US stocks) */
  dps: number
  /** Number of shares eligible on record date */
  shares: number
  /** Total gross dividend (dps * shares) */
  grossAmount: number
  /** Tax rate as decimal (e.g. 0.10 for 10%) */
  taxRate: number
  /** Withholding tax amount */
  taxAmount: number
  /** Net cash received (grossAmount - taxAmount) */
  netAmount: number
  /**
   * The currency grossAmount, taxAmount and netAmount are in: the receiving account's (a US dividend
   * paid into a baht account is converted when recorded). Older records leave it out; see
   * dividendRecordCurrency for how they are read.
   */
  currency?: 'THB' | 'USD'
  /** Destination cash account id */
  cashAccountId?: string
  /** Destination cash account name snapshot */
  cashAccountName?: string
  note?: string
  /** ISO timestamp when record was created */
  createdAt: string
}

export interface HoldingLog {
  id: string
  timestamp: string        // ISO datetime
  /** When it was really saved, once `timestamp` has been changed */
  savedAt?: string
  action: 'add' | 'buy_more' | 'edit' | 'sell' | 'dividend' | 'note' | 'transfer'
  holdingName: string
  ticker: string
  assetClass: AssetClass
  note: string             // human-readable detail line
  holdingId?: string
  previousHoldingState?: Holding
  afterHoldingState?: Holding
  previousCashAccountsState?: CashAccount[]
  afterCashAccountsState?: CashAccount[]
  dcaPlanId?: string
  dcaDate?: string
  soldUnits?: number
  soldPrice?: number
  proceeds?: number
  realizedPnL?: number
  realizedPnLPercent?: number
  fee?: number
  cashAccountId?: string
  /** DCA buys: the cash account the money came out of, and how much (THB) */
  paidFromAccountId?: string
  paidAmount?: number
  dividendPerShare?: number
  grossDividend?: number
  withholdingTax?: number
  netDividend?: number
  dividendRecordId?: string
  /** Set on 'transfer' logs: coins / grams moved between two storage locations of one holding */
  transfer?: LocationTransfer
  /** 'add' / 'buy_more' logs: how the units were acquired (unset = bought) */
  source?: AcquisitionSource
  /** Who gave the units, when source is 'received' (e.g. "Brother") */
  receivedFrom?: string
  /** 'edit' logs: each field the edit changed, as [before, after]; undo reverts these (store/actions/undoEdit.ts) */
  changes?: Record<string, [before: unknown, after: unknown]>
  /** add / buy / sell logs: exactly what this entry changed; undo reverses it (store/actions/undoDelta.ts) */
  delta?: HoldingDelta
}

/** What one buy, sale or add did to a holding and to cash accounts, signed (+ in, − out) */
export interface HoldingDelta {
  /** Units added (+) or sold (−), in the holding's own unit */
  units: number
  /** Cost basis added (+) or removed (−), THB */
  thb: number
  /** US stocks: USD cost basis added (+) or removed (−) */
  usd?: number
  /** The wallet / vault / broker that changed, and by how much (its own figures, signed) */
  location?: { id: string; name?: string; qty: number; thb: number; usd?: number; created?: boolean }
  /** The holding's figures before and after, for the trade history (missing = it didn't exist) */
  before?: HoldingFigures
  after?: HoldingFigures
  /** This entry created the holding */
  holdingCreated?: boolean
  /** This entry sold the whole holding, so it was removed */
  holdingRemoved?: boolean
  /** Cash that moved with it: + into an account, − out of it (in the account's currency) */
  /**
   * `thbCost`: USD accounts whose cost is known, money going out only: the baht cost that left with the
   * dollars (negative), so undo puts back exactly that instead of working it out from the rate at the time.
   */
  cash?: { accountId: string; amount: number; name?: string; currency?: 'THB' | 'USD'; balanceAfter?: number; thbCost?: number }[]
}

/** The few numbers of a holding the trade history shows */
export interface HoldingFigures {
  units: number
  /** Cost basis, THB */
  thb: number
  usd?: number
  /** Price per unit, THB */
  price: number
}

/** Bought with own money, or received for free (gift / inheritance) at the market value on that day. */
export type AcquisitionSource = 'bought' | 'received'

/** Details of moving a holding between its own locations (amounts are sats for BTC, grams for gold, shares for stocks). */
export interface LocationTransfer {
  fromLocationId: string
  fromName: string
  toLocationId: string
  toName: string
  /** True when the destination location was created by this transfer */
  destCreated: boolean
  unit: 'sats' | 'grams' | 'shares'
  /** Amount that left the source location */
  amount: number
  /** Network / handling fee that disappeared in transit (same unit) */
  fee: number
  /** Amount that arrived at the destination (amount - fee) */
  received: number
  /** Cost basis (THB) that travelled with the coins */
  costMoved: number
  /** US stocks: USD cost basis that travelled with the shares */
  costMovedUsd?: number
}

export interface FixedCostItem {
  id: string
  /** Label, e.g. "Rent", "Mom + Dad" */
  name: string
  /** Amount in THB */
  amount: number
}

export interface NetWorthSnapshot {
  /** YYYY-MM-DD in local timezone */
  date: string
  /** Total net worth in THB at this point */
  value: number
}

export type RebalanceMode = 'class' | 'holding'

export interface PlannedAsset {
  id: string
  name: string
  ticker: string
  assetClass: InvestAssetClass
}

export type DebtCategory = 'installment' | 'credit_card' | 'mortgage' | 'auto_loan' | 'personal_loan' | 'student_loan' | 'other'

export interface Liability {
  id: string
  name: string
  category: DebtCategory
  balance: number
  interestRate?: number
  monthlyPayment?: number
  lender?: string
  dueDay?: number
  note?: string
  createdAt?: string
  updatedAt?: string
  /** Whether the first due payment cycle starts in 'current' or 'next' month */
  firstPaymentMonth?: 'current' | 'next'
  /** Whether this liability is an installment plan (e.g. 0% 10-month phone, goods financing) */
  isInstallment?: boolean
  /** Total number of installments (e.g. 10) */
  totalInstallments?: number
  /** Number of installments paid so far (e.g. 4) */
  paidInstallments?: number
  /** ISO date string YYYY-MM-DD of the most recent payment confirmed */
  lastPaidDate?: string
  /** What that payment took off the balance, so Undo puts back exactly the same */
  lastPaidAmount?: number
  /** Wallet or card it's usually paid from (Spend); preselected when paying */
  payFromId?: string
  /** YYYY-MM-DD of the first payment, when it's known exactly (e.g. a card installment bills on the next statement) */
  firstDueDate?: string
  /** Original total cost/balance of the installment purchase (used for progress tracking) */
  originalBalance?: number
  /** YYYY-MM-DD the installment was bought (card installments) */
  startDate?: string
  /**
   * Card installments the app bills by itself: the statement closing date (YYYY-MM-DD) the next
   * installment posts on. Each installment is charged to the card (`payFromId`) on its statement day,
   * as the bank does, so there's no Pay for it: it is paid with the card bill. Unset: paid by hand.
   */
  nextStatement?: string
}

export type SpendTxnType = 'expense' | 'income' | 'transfer'

export interface SpendTransaction {
  id: string
  type: SpendTxnType
  /** Always positive, in THB */
  amount: number
  /** Category id (expense / income only) */
  categoryId?: string
  /** Wallet the money leaves (expense, transfer) or lands in (income) */
  accountId?: string
  /** Destination wallet for transfers */
  toAccountId?: string
  /** YYYY-MM-DD, local timezone */
  date: string
  /** HH:mm, local timezone; unset when the time of day wasn't recorded */
  time?: string
  /** Label of one subcategory under `categoryId` (see SpendSettings.subcategories) */
  subcategory?: string
  note?: string
  /**
   * Backdated entry already reflected in the wallet / card balance: recorded for history
   * and totals, but never moves a balance (on add, edit or delete).
   */
  alreadyInBalance?: boolean
  /**
   * A one-off kept out of the daily budget (a trip, a big purchase): it still counts in totals,
   * Analysis and category budgets, but not in "left today" or the month's budget bar. Expenses only.
   */
  outsideBudget?: boolean
  /**
   * Income that is someone paying you back (your half of a shared meal, a shop's refund): it lowers
   * `categoryId`'s spending (an expense category) instead of counting as income. Wallets still go up.
   */
  paidBack?: boolean
  /** Lowercase hashtags parsed from the note, without the leading # */
  tags?: string[]
  /** ISO timestamp */
  createdAt: string
  updatedAt?: string
  /**
   * Set only on read-only rows derived from the Invest side (never stored):
   * dividends received, DCA buys and Buy more. Their cash moves are already applied there.
   */
  source?: 'dividend' | 'dca' | 'buy' | 'fx'
  /** Invest rows only (never stored): what the money bought, e.g. "+6,596 sats" */
  units?: string
  /** A loan / installment payment: the liability it paid toward */
  liabilityId?: string
  /**
   * A new balance typed in for a wallet (Edit wallet): a one-sided transfer for the difference,
   * `toAccountId` when it went up and `accountId` when it went down. It keeps the wallet's
   * statement adding up and, as a transfer, never counts as spending or income.
   */
  adjustment?: boolean
  /** Logged from a recurring item's occurrence; deleting it puts that occurrence back as due */
  recurring?: { id: string; date: string }
  /**
   * Card charges only: the statement closing date (YYYY-MM-DD) it billed on, when the bank posted
   * it on a later statement than its date implies. `date` stays the day it was spent, for reports.
   */
  statement?: string
  /**
   * A card installment paid before its statement, from a wallet: the statement it was due on, which no
   * longer bills it. Deleting the payment (while it is the plan's latest) puts the plan back on that statement.
   */
  paysAhead?: string
}

export interface RemovedAccount {
  name: string
  removedAt: string
  pending?: number
}

/**
 * When Quick add asks whether an expense belongs in the daily budget: from so many of the budget's usual
 * days (the monthly budget spread over the spending month), or from a fixed amount in THB
 */
export type BigExpenseRule = { mode: 'days'; days: number } | { mode: 'amount'; amount: number }

export interface SpendSettings {
  /** Monthly spending budget in THB, drives the "per day left" readout */
  monthlyBudget?: number
  /** When a big expense asks to be kept out of the daily budget; 2 usual days when unset */
  bigExpenseRule?: BigExpenseRule
  /** Payment method (cash account or card id) preselected in Quick Add */
  defaultAccountId?: string
  /** Payment methods pinned as one-tap chips in Quick Add */
  favoriteAccountIds?: string[]
  /** How a spending "month" is counted; calendar month when unset */
  cycle?: PayCycle
  /** Remind about a card bill this many days before it's due (default 5) */
  billReminderDays?: number
  /** Spending limit per expense category id, in THB per spending month */
  categoryBudgets?: Record<string, number>
  /** Set once the old Invest-side fixed cost list has been copied into Spend recurring */
  fixedCostsImported?: boolean
  /** Order of the cards on Spend's Home, by card id; unknown or missing ids fall back to the default order */
  homeOrder?: string[]
  /** Home cards switched off in Arrange cards, by card id */
  homeHidden?: string[]
  /** Order of the Credit cards and Wallets sections on Accounts ('cards', 'wallets'); cards first when unset */
  accountsOrder?: string[]
  /** Order of the cards on Analysis, by card id; unknown or missing ids fall back to the default order */
  analysisOrder?: string[]
  /** Analysis cards switched off in Arrange cards, by card id */
  analysisHidden?: string[]
  /** Order of credit cards on Accounts and in pickers, by card id; cards not listed follow in their saved order */
  cardOrder?: string[]
  /** Order of wallets on Accounts and in pickers, by account id; wallets not listed follow in their saved order */
  walletOrder?: string[]
  /** Categories the user added (expense or income) */
  customCategories?: SpendCustomCategory[]
  /** Changes to built-in categories, by id */
  categoryEdits?: Record<string, SpendCategoryEdit>
  /** Subcategory labels per category id (built-in or custom), in the order they're offered */
  subcategories?: Record<string, string[]>
  /** How categories are offered in Quick add and recurring: a grid of tiles (default) or compact chips */
  categoryLayout?: 'chips' | 'tiles'
  /** Order of categories in the pickers, by id, per type; unlisted ones follow, and "Other" stays last */
  categoryOrder?: Partial<Record<'expense' | 'income', string[]>>
  /** Category order in pickers and Settings: by how many transactions use each (default) or `categoryOrder` */
  categorySort?: 'auto' | 'manual'
  /**
   * Deleted wallets and cards by id: the name, so past transactions still say where the money went,
   * and `pending`, the money edits to those transactions would have moved (+ in, − out), put on the
   * balance if the account comes back through an undo
   */
  removedAccounts?: Record<string, RemovedAccount>
  /** Streak stickers earned, by milestone id (see spend/streak.ts) → the day it was earned; kept after a streak breaks */
  streakStickers?: Record<string, string>
  /** Days marked "no spending" on Home (YYYY-MM-DD, newest first): they count as logged for the streak */
  noSpendDays?: string[]
  /** Empty days you answered "Start over" on in the streak catch-up card (YYYY-MM-DD), so it stops asking about them */
  streakSkippedDays?: string[]
}

/** A user-made Spend category. `tone` and `icon` are keys from the Spend module's palettes. */
export interface SpendCustomCategory {
  id: string
  label: string
  type: 'expense' | 'income'
  tone: string
  icon: string
  /** Kept for old transactions but no longer offered in pickers */
  hidden?: boolean
}

/** Something to save up for. Progress follows a linked wallet's balance, or a typed amount. */
export interface SpendGoal {
  id: string
  name: string
  /** THB */
  target: number
  /** Cash wallet whose balance counts as saved */
  walletId?: string
  /** Saved so far, when no wallet is linked */
  saved?: number
  /** YYYY-MM-DD */
  deadline?: string
  /** Key from the Spend category icon set */
  icon?: string
  tone?: string
  createdAt: string
}

export type SpendCategoryEdit = Partial<Pick<SpendCustomCategory, 'label' | 'tone' | 'icon' | 'hidden'>>

export type RecurringFrequency = 'weekly' | 'monthly' | 'yearly'

/** A bill, income or transfer that repeats; each occurrence waits for you to confirm or skip it. */
export interface SpendRecurring {
  id: string
  name: string
  type: 'expense' | 'income' | 'transfer'
  /** Usual amount in THB (editable when confirming) */
  amount: number
  /** Empty for transfers */
  categoryId: string
  /** Wallet or card it's paid with / paid into; for a transfer, the wallet the money leaves */
  accountId?: string
  /** Transfer only: the wallet the money goes to */
  toAccountId?: string
  frequency: RecurringFrequency
  /** Weekly: 1 = Mon … 7 = Sun. Monthly / yearly: day of month (clamped to short months) */
  day: number
  /** Yearly only: 1–12 */
  month?: number
  /** No occurrences before this date (YYYY-MM-DD) */
  startDate: string
  /** Name first, then #tags, like a transaction's note; `name` is its title */
  note?: string
  /** Label of one subcategory under `categoryId`, carried onto each logged occurrence */
  subcategory?: string
  /**
   * Expense only: count toward fixed costs (DCA Plans salary split). Unset = yes,
   * so bills are fixed costs unless you opt one out.
   */
  fixedCost?: boolean
  /** Occurrence dates already logged */
  doneDates?: string[]
  /** Occurrence dates skipped */
  skippedDates?: string[]
  paused?: boolean
  /** Set when the app paused it because its wallet or card was deleted; it resumes once they're all back */
  pausedReason?: 'accountRemoved'
}

/** When the payday rule lands on Sat/Sun: move to Friday before, Monday after, or keep it */
export type WeekendShift = 'before' | 'after' | 'keep'

export type PayDayRule =
  /** A fixed day of the month, e.g. 25 (clamped to short months) */
  | { kind: 'day'; day: number }
  /** Counted back from the month's last day: 0 = last day, 1 = the day before, … */
  | { kind: 'fromEnd'; daysBefore: number }

export interface PayCycle {
  /** calendar: 1st → last day. payday: from one payday up to the day before the next */
  mode: 'calendar' | 'payday'
  rule?: PayDayRule
  weekend?: WeekendShift
  /** Also move payday off Thai public holidays (fixed-date ones, with substitution days) */
  holidays?: boolean
  /** Extra days off to move payday off (YYYY-MM-DD), e.g. Buddhist holidays or special days */
  extraHolidays?: string[]
}

export interface SpendCard {
  id: string
  name: string
  /** Last 4 digits, display only */
  last4?: string
  color?: string
  /** Credit limit in THB */
  creditLimit: number
  /** Amount currently owed in THB */
  balance: number
  /** Statement closing day of month (วันตัดรอบ), 1–31 */
  statementDay: number
  /** Payment due day of month (วันครบกำหนดชำระ), 1–31 */
  dueDay: number
  /** Leave out of net worth / total debts (e.g. it's already tracked in Debts) */
  excludeFromNetWorth?: boolean
  /** Minimum payment as a % of the amount due (Thai cards: 8%); default 8 */
  minPaymentPercent?: number
  /** Shares this card's limit (id of the main card); its own creditLimit is kept for if it's ever unlinked */
  sharedLimitWith?: string
  /**
   * Part of the owed amount typed in by hand that isn't on a statement yet. It counts as this
   * cycle's charges until the statement closing on `statement` (YYYY-MM-DD), then it's simply
   * part of that bill. Never a transaction, so it isn't spending.
   */
  unbilled?: { amount: number; statement: string }
}

/** Baht exchanged into a USD account (e.g. THB savings to a Dime FCD wallet) */
export interface FxExchange {
  id: string
  /** Day of the exchange, YYYY-MM-DD */
  date: string
  createdAt: string
  /** The THB account the baht left; unset = not tracked in the app */
  fromAccountId?: string
  /** The USD account the dollars went into */
  toAccountId: string
  /** Baht paid */
  thb: number
  /** Dollars received */
  usd: number
}

export interface SpendiaryData {
  /**
   * Shape of the saved data, stamped on every save (DATA_SCHEMA in store/migrate.ts). A device whose code
   * knows an older shape stops saving instead of writing data it doesn't understand.
   */
  dataSchema?: number
  /** Display name shown in the Dashboard greeting */
  userName?: string
  /** Liquid cash, broken down by where it's stored. Total cash = sum of balances. */
  cashAccounts: CashAccount[]
  /** Monthly take-home salary in THB, used to compute the savings/invest rate. */
  monthlyIncome: number
  /**
   * @deprecated Read only from old data / backups: fixed costs now live in `spendRecurring`
   * (expense items with `fixedCost` not false). Copied over on load, then removed.
   */
  fixedCostItems?: FixedCostItem[]
  /** Legacy single fixed-cost number — migrated to fixedCostItems on load */
  monthlyFixedCost?: number
  /** @deprecated Unused; replaced by Spend's monthly budget. Removed from data on load. */
  monthlyPersonal?: number
  /** Daily net worth snapshots — one per day, auto-recorded, last 365 */
  netWorthHistory?: NetWorthSnapshot[]
  /** Daily portfolio-value-only snapshots — one per day, auto-recorded, last 365 */
  portfolioHistory?: NetWorthSnapshot[]
  holdings: Holding[]
  holdingLogs?: HoldingLog[]
  dcaPlans: DcaPlan[]
  transfers: Transfer[]
  retirement?: RetirementSettings
  rebalanceMode?: RebalanceMode
  rebalanceTargets?: Record<InvestAssetClass, number>
  rebalanceHoldingTargets?: Record<string, number>
  plannedAssets?: PlannedAsset[]
  dividendRecords?: DividendRecord[]
  liabilities?: Liability[]
  /** Spend module: day-to-day income / expense / transfer records */
  spendTransactions?: SpendTransaction[]
  /** Order of the cards on DCA plans, by card id; unknown or missing ids fall back to the default order */
  dcaCardOrder?: string[]
  /** DCA plans cards switched off in Arrange cards, by card id */
  dcaCardHidden?: string[]
  /** Spend module: user settings such as the monthly spending budget */
  spendSettings?: SpendSettings
  /** Spend module: credit cards usable as a payment method */
  spendCards?: SpendCard[]
  /** Spend module: repeating bills and income */
  spendRecurring?: SpendRecurring[]
  /** Spend module: savings goals */
  spendGoals?: SpendGoal[]
  /** Baht exchanged into a USD account, newest first */
  fxExchanges?: FxExchange[]
  /** Timestamp in ms when this data was last modified locally */
  lastUpdatedAt?: number
}

export interface SpendiaryBackupPreferences {
  theme?: 'light' | 'dark' | 'system'
  pnlDisplay?: 'pct' | 'thb'
  goldSellUnit?: 'grams' | 'baht'
}

export interface SpendiaryBackup {
  schemaVersion: 1
  exportedAt: string
  data: SpendiaryData
  preferences: SpendiaryBackupPreferences
}
