import { useEffect, useRef, useState } from 'react'
import { Modal } from '../ui/Modal'
import { SegmentedControl } from '../ui/SegmentedControl'
import { NumberField, SelectField } from '../ui/Field'
import { FormActions } from './FormActions'
import { BUY_SELL_SEGMENT_OPTIONS } from './buySellOptions'
import { useData } from '../../store/DataContext'
import { useToast } from '../../store/ToastContext'
import { ASSET_META, GRAMS_PER_BAHT_GOLD, hasRealPrice, holdingMetrics } from '../../lib/calc'
import type { Holding } from '../../lib/types'
import { formatLocationQty, hasLocations, qtyEpsilon, takeFromLocation, visibleLocations, withLocations } from '../../lib/locations'
import { dateStrToTimestamp, thb, localDateStr } from '../../lib/format'
import { isValidRate } from '../../lib/fx'
import { TransactionDateField } from './TransactionDateField'
import { CashAccountField } from './CashAccountField'
import { UsdTradeFields } from './UsdTradeFields'
import { fieldNumber, resolveUsdTrade, type TradeCurrency } from '../../lib/usdTrade'
import { amountInAccountCurrency, type TradeAmount } from '../../lib/cashPayment'
import { LockClosedIcon, PencilIcon, UndoIcon } from '../icons'
import { STORAGE_KEYS } from '../../lib/storageKeys'

interface Props {
  open: boolean
  holding: Holding | null
  onClose: () => void
  onSwitchToBuy?: () => void
  /** When set, the form is locked to this storage location — the picker is hidden. */
  lockedLocationId?: string | null
}

const SATS_PER_BTC = 100_000_000
const GOLD_SELL_UNIT_KEY = STORAGE_KEYS.goldSellUnit

export function SellHoldingModal({ open, holding, onClose, onSwitchToBuy, lockedLocationId }: Props) {
  const { sellHolding, data, usdThb } = useData()
  const { showToast } = useToast()

  const isBtc = holding?.assetClass === 'crypto'
  const isGold = holding?.assetClass === 'gold'
  const isStock = holding?.assetClass === 'stock'
  // The real USD/THB rate, or 0 when none has loaded: then the FX field starts empty and must be filled in
  const rate = isValidRate(usdThb) ? usdThb : 0

  // Cash Account integration
  const [cashAccountId, setCashAccountId] = useState<string>('none')

  // Backdated transaction date
  const [txDate, setTxDate] = useState<string>(localDateStr())

  // Shared / Generic State
  const [units, setUnits] = useState<number | ''>('')
  const [price, setPrice] = useState<number | ''>('')
  const [showErrors, setShowErrors] = useState(false)

  // Custom proceeds / fee override state
  const [isCustomProceeds, setIsCustomProceeds] = useState(false)
  const [customProceeds, setCustomProceeds] = useState<number | ''>('')
  const [customFee, setCustomFee] = useState<number | ''>('')

  // Stock-specific State
  const [stockShares, setStockShares] = useState<number | string | ''>('')
  const [stockPriceUsd, setStockPriceUsd] = useState<number | string | ''>('')
  // '' = today's rate (USD sale) or the rate from the amounts (THB sale)
  const [stockFxRate, setStockFxRate] = useState<number | string | ''>('')
  // THB sale: the baht that arrived
  const [stockAmountThb, setStockAmountThb] = useState<number | string | ''>('')
  // No account picked: which currency the money arrived in
  const [receivedIn, setReceivedIn] = useState<TradeCurrency>('USD')
  // USD sales: the broker's fee, taken off the proceeds
  const [stockFeeUsd, setStockFeeUsd] = useState<number | string | ''>('')

  // BTC-specific State
  const [satoshi, setSatoshi] = useState<number | ''>('')
  // Wallet, vault or broker the sale comes from (when the holding has locations)
  const [sellLocId, setSellLocId] = useState<string>('')
  const [btcThbProceeds, setBtcThbProceeds] = useState<number | ''>('')

  // Gold-specific State (remembers last choice)
  const [goldUnit, setGoldUnit] = useState<'grams' | 'baht'>(() => {
    try {
      const saved = localStorage.getItem(GOLD_SELL_UNIT_KEY)
      if (saved === 'baht' || saved === 'grams') return saved
    } catch {
      // ignore
    }
    return 'grams'
  })
  const [goldGrams, setGoldGrams] = useState<number | ''>('')
  const [goldBaht, setGoldBaht] = useState<number | ''>('')
  const [goldThbProceeds, setGoldThbProceeds] = useState<number | ''>('')

  const handleGoldUnitChange = (unit: 'grams' | 'baht') => {
    setGoldUnit(unit)
    try {
      localStorage.setItem(GOLD_SELL_UNIT_KEY, unit)
    } catch {
      // ignore
    }
  }

  // Reset when opening
  const wasOpen = useRef(false)
  useEffect(() => {
    if (open && !wasOpen.current && holding) {
      setTxDate(localDateStr())
      setShowErrors(false)
      setCashAccountId('none')
      // The locked-to location, else the first unlocked one that holds something
      const locs = visibleLocations(holding)
      const lockedTo = lockedLocationId ? (holding.locations ?? []).find((l) => l.id === lockedLocationId) : undefined
      setSellLocId(lockedTo?.id ?? locs.find((l) => !l.isLocked)?.id ?? locs[0]?.id ?? '')
      setIsCustomProceeds(false)
      setCustomProceeds('')
      setCustomFee('')

      // Initial defaults: only a real price is offered; a cost stand-in stays empty for the user to fill
      const knownPrice = hasRealPrice(holding) ? holding.price : 0
      if (holding.assetClass === 'stock') {
        setStockShares('')
        const defaultUsdPrice = rate > 0 ? Number((knownPrice / rate).toFixed(2)) : 0
        setStockPriceUsd(defaultUsdPrice > 0 ? defaultUsdPrice : '')
        setStockFxRate('')
        setStockAmountThb('')
        setReceivedIn('USD')
        setStockFeeUsd('')
      } else if (holding.assetClass === 'crypto') {
        setSatoshi('')
        setBtcThbProceeds('')
      } else if (holding.assetClass === 'gold') {
        setGoldGrams('')
        setGoldBaht('')
        setGoldThbProceeds('')
      } else {
        setUnits('')
        setPrice(knownPrice > 0 ? knownPrice : '')
      }
    }
    wasOpen.current = open
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lockedLocationId is only read on the open transition (wasOpen guard), like the rest of the reset
  }, [open, holding, rate])

  if (!holding) return null

  const label = holding.assetClass === 'fund' ? 'units' : 'shares'
  const currentUnits = holding.units ?? holding.totalUnits ?? 0
  const currentCostBasis = holding.totalThbInvested ?? (currentUnits * (holding.avgCostThb ?? holding.avgCost ?? 0))
  const avgCostPerUnitThb = currentUnits > 0 ? currentCostBasis / currentUnits : (holding.avgCostThb ?? holding.avgCost ?? 0)
  // Pocket-locked title name ('' when unlocked or the pocket no longer exists → selector stays visible as fallback)
  const lockedSellLocName = lockedLocationId
    ? ((holding.locations ?? []).find((l) => l.id === lockedLocationId)?.name ?? '')
    : ''
  // Locations to sell from: those holding something, plus the one locked to
  const sellLocs = (holding.locations ?? []).filter((l) => l.qty > qtyEpsilon(holding.assetClass) || l.id === lockedLocationId)
  const sellLoc = hasLocations(holding) ? sellLocs.find((l) => l.id === sellLocId) : undefined
  /** Location to sell from, as select options (locked ones can't be picked) */
  const sellLocOptions = sellLocs.map((l) => ({
    value: l.id,
    label: `${l.name}${l.isLocked ? ' (locked)' : ''} (${formatLocationQty(holding.assetClass, l.qty)}${holding.assetClass === 'gold' ? ` · ${(l.qty / GRAMS_PER_BAHT_GOLD).toFixed(2)} gold baht` : ''} · ฿${l.thbSpent.toLocaleString()})`,
    disabled: l.isLocked,
  }))

  // Sell All (100%) applicator
  const handleSellAll = () => {
    setIsCustomProceeds(false)
    setCustomProceeds('')
    setCustomFee('')
    if (isBtc) {
      const availableSats = Math.round((sellLoc ? sellLoc.qty : currentUnits) * SATS_PER_BTC)
      setSatoshi(availableSats > 0 ? availableSats : '')
      setBtcThbProceeds('')
    } else if (isGold) {
      const availableGrams = sellLoc ? sellLoc.qty : currentUnits
      const g = Number(availableGrams.toFixed(4))
      setGoldGrams(g > 0 ? g : '')
      setGoldBaht(g > 0 ? Number((g / GRAMS_PER_BAHT_GOLD).toFixed(4)) : '')
      setGoldThbProceeds('')
    } else if (isStock) {
      const available = sellLoc ? sellLoc.qty : currentUnits
      setStockShares(available > 0 ? available : '')
    } else {
      setUnits(currentUnits > 0 ? currentUnits : '')
    }
  }

  const renderMaxButton = () => (
    <button
      type="button"
      onClick={handleSellAll}
      className="rounded-md bg-surface-muted hover:bg-brand/15 hover:text-link border border-line hover:border-brand/30 px-2 py-0.5 text-xs font-bold text-ink-muted active:scale-95 transition-all cursor-pointer shadow-2xs"
      title="Sell everything (100%)"
    >
      100%
    </button>
  )

  const handleSellLocationChange = (newLocId: string) => {
    setSellLocId(newLocId)
    setSatoshi('')
    setBtcThbProceeds('')
    setGoldGrams('')
    setGoldBaht('')
    setGoldThbProceeds('')
    setStockShares('')
  }

  /** Takes the sold quantity out of the chosen location, with that location's share of the cost */
  const takeSold = (qty: number) =>
    sellLoc && qty > 0 ? takeFromLocation(holding.assetClass, holding.locations ?? [], sellLoc.id, qty) : null

  // The account the money goes into; for a US stock its currency picks the fields (no account: the toggle)
  const depositTo = cashAccountId !== 'none' ? data.cashAccounts.find((c) => c.id === cashAccountId) : undefined
  const stockCurrency: TradeCurrency = depositTo ? (depositTo.currency ?? 'THB') : receivedIn
  const stockTrade = isStock && fieldNumber(stockShares) > 0
    ? resolveUsdTrade({
        currency: stockCurrency,
        shares: fieldNumber(stockShares),
        priceUsd: fieldNumber(stockPriceUsd),
        amountThb: fieldNumber(stockAmountThb),
        fx: fieldNumber(stockFxRate),
        liveFx: rate,
        feeUsd: fieldNumber(stockFeeUsd),
        side: 'sell',
      })
    : null
  // A US stock has its own fee field (USD sale), or its amount is already what arrived (THB sale): nothing to adjust
  const canAdjust = !isStock
  const adjusting = isCustomProceeds && canAdjust

  // Calculate sell outcomes per asset type
  let sellUnitsCount = 0
  let grossProceedsThb = 0
  let costBasisSoldThb = 0
  let isValid = false

  if (isStock) {
    // A sale always names its shares, so a THB sale gets its rate from the amount received
    const sShares = fieldNumber(stockShares)
    sellUnitsCount = sShares
    // Before the fee, so the fee shows on its own and counts against the profit
    grossProceedsThb = stockTrade ? Math.round(stockTrade.grossUsd * stockTrade.fx * 100) / 100 : 0
    // From a broker: its own average cost; otherwise the holding's
    const available = sellLoc ? sellLoc.qty : currentUnits
    costBasisSoldThb = takeSold(Math.min(sShares, available))?.costThb ?? sShares * avgCostPerUnitThb
    isValid = sShares > 0 && sShares <= available + 0.0001 && stockTrade !== null
  } else if (isBtc) {
    const availableSats = Math.round((sellLoc ? sellLoc.qty : currentUnits) * SATS_PER_BTC)
    const sSats = Number(satoshi) || 0
    sellUnitsCount = sSats / SATS_PER_BTC
    grossProceedsThb = Number(btcThbProceeds) || 0
    costBasisSoldThb = sellLoc
      ? (takeSold(Math.min(sSats, availableSats) / SATS_PER_BTC)?.costThb ?? 0)
      : sSats * (avgCostPerUnitThb / SATS_PER_BTC)
    isValid = sSats > 0 && sSats <= availableSats && grossProceedsThb > 0
  } else if (isGold) {
    const availableGrams = sellLoc ? sellLoc.qty : currentUnits
    const sGrams = Number(goldGrams) || 0
    sellUnitsCount = sGrams
    grossProceedsThb = Number(goldThbProceeds) || 0
    costBasisSoldThb = sellLoc
      ? (takeSold(Math.min(sGrams, availableGrams))?.costThb ?? 0)
      : sGrams * avgCostPerUnitThb
    isValid = sGrams > 0 && sGrams <= availableGrams + 0.0001 && grossProceedsThb > 0
  } else {
    const u = Number(units) || 0
    const p = Number(price) || 0
    sellUnitsCount = u
    grossProceedsThb = u * p
    costBasisSoldThb = u * avgCostPerUnitThb
    isValid = u > 0 && u <= currentUnits + 0.0001 && p > 0
  }

  // Determine effective proceeds & fee
  let totalProceedsThb = grossProceedsThb
  let effectiveFee = 0

  if (adjusting && customProceeds !== '') {
    const cVal = Number(customProceeds)
    if (!isNaN(cVal) && cVal >= 0) {
      totalProceedsThb = cVal
      effectiveFee = Math.max(0, grossProceedsThb - totalProceedsThb)
    }
  } else if (adjusting && customFee !== '') {
    const fVal = Number(customFee)
    if (!isNaN(fVal) && fVal >= 0) {
      effectiveFee = fVal
      totalProceedsThb = Math.max(0, grossProceedsThb - fVal)
    }
  }

  if (adjusting) {
    isValid = isValid && totalProceedsThb > 0
  }

  // US stock sold in USD with a fee: what arrives is the proceeds less the fee
  if (isStock && stockTrade && stockTrade.feeUsd > 0) {
    totalProceedsThb = stockTrade.thb
    effectiveFee = Math.max(0, Math.round((grossProceedsThb - totalProceedsThb) * 100) / 100)
  }

  // What the sale puts into the chosen account, in its own currency: a US stock pays out USD
  // (the net proceeds at the trade's own rate), anything else converts at today's rate for a USD account
  const depositTrade: TradeAmount = { thb: totalProceedsThb, ...(isStock && stockTrade ? { usd: stockTrade.usd } : {}) }
  const depositAmount = amountInAccountCurrency(depositTo, depositTrade, rate)

  const isCurrentLocLocked = !!sellLoc?.isLocked

  if (holding.isLocked || isCurrentLocLocked) {
    isValid = false
  }

  const realizedPnL = totalProceedsThb - costBasisSoldThb
  const realizedPnLPercent = costBasisSoldThb > 0 ? (realizedPnL / costBasisSoldThb) * 100 : 0
  const remainingUnits = Math.max(0, currentUnits - sellUnitsCount)
  const isFullSell = remainingUnits <= 0.00001

  const estBtcProceeds =
    isBtc && holding.price > 0 && hasRealPrice(holding) && satoshi !== '' && Number(satoshi) > 0
      ? Math.round((Number(satoshi) / SATS_PER_BTC) * holding.price)
      : 0

  const estGoldProceeds =
    isGold && holding.price > 0 && hasRealPrice(holding) && goldGrams !== '' && Number(goldGrams) > 0
      ? Math.round(Number(goldGrams) * holding.price)
      : 0

  // Handle Save Sell
  const handleSave = () => {
    if (!isValid || (depositTo && depositAmount === null)) {
      setShowErrors(true)
      return
    }

    let remainingHolding: Holding | null = null
    const chosenCashAccount = cashAccountId !== 'none' ? data.cashAccounts.find((c) => c.id === cashAccountId) : undefined
    const cashNoteSuffix = chosenCashAccount ? ` · Deposited to ${chosenCashAccount.name}` : ''

    let note = ''
    let soldPriceDisplay = 0

    if (isStock) {
      const sShares = stockTrade!.shares
      const sPriceUsd = stockTrade!.priceUsd
      const sFx = stockTrade!.fx
      soldPriceDisplay = sPriceUsd * sFx

      const taken = takeSold(sShares)
      if (!isFullSell && taken) {
        // From a broker: totals follow from all brokers, each keeping its own THB and USD cost
        remainingHolding = { ...withLocations(holding, taken.locations), price: sPriceUsd * sFx, updatedAt: localDateStr(new Date()) }
      } else if (!isFullSell) {
        const remainingCostBasis = Math.max(0, currentCostBasis - costBasisSoldThb)
        remainingHolding = {
          ...holding,
          units: remainingUnits,
          totalUnits: remainingUnits,
          totalThbInvested: remainingCostBasis,
          totalUsdInvested: holding.totalUsdInvested ? Math.max(0, holding.totalUsdInvested - (sShares * (holding.avgCostUsd ?? 0))) : undefined,
          price: sPriceUsd * sFx,
          updatedAt: localDateStr(new Date()),
        }
      }

      const feeNote = effectiveFee > 0 ? ` · Fee: ฿${effectiveFee.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''
      const pnlSign = realizedPnL >= 0 ? '+' : ''
      const pnlWord = 'Realized PnL'
      note = `Sold ${sShares.toLocaleString(undefined, { maximumFractionDigits: 4 })} shares${sellLoc ? ` from ${sellLoc.name}` : ''} @ $${sPriceUsd.toFixed(2)} (FX ${sFx.toFixed(2)})${feeNote} · Proceeds: ฿${totalProceedsThb.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} · ${pnlWord}: ${pnlSign}฿${realizedPnL.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${pnlSign}${realizedPnLPercent.toFixed(1)}%)${cashNoteSuffix}`
    } else if (isBtc) {
      const sSats = Number(satoshi)
      const locName = sellLoc ? sellLoc.name : 'Wallet'
      soldPriceDisplay = sellUnitsCount > 0 ? totalProceedsThb / sellUnitsCount : holding.price

      if (!isFullSell) {
        const taken = takeSold(sSats / SATS_PER_BTC)
        const after = taken ? withLocations(holding, taken.locations) : holding
        remainingHolding = { ...after, price: soldPriceDisplay, updatedAt: localDateStr(new Date()) }
      }

      const feeNote = effectiveFee > 0 ? ` · Fee: ฿${effectiveFee.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''
      const pnlSign = realizedPnL >= 0 ? '+' : ''
      const pnlWord = 'Realized PnL'
      note = `Sold ${sSats.toLocaleString()} sats from ${locName}${feeNote} · Proceeds: ฿${totalProceedsThb.toLocaleString()} · ${pnlWord}: ${pnlSign}฿${realizedPnL.toLocaleString()} (${pnlSign}${realizedPnLPercent.toFixed(1)}%)${cashNoteSuffix}`
    } else if (isGold) {
      const sGrams = Number(goldGrams)
      const sBaht = Number((sGrams / GRAMS_PER_BAHT_GOLD).toFixed(4))
      const locName = sellLoc ? sellLoc.name : 'Location'
      soldPriceDisplay = sGrams > 0 ? totalProceedsThb / sGrams : holding.price

      if (!isFullSell) {
        const taken = takeSold(sGrams)
        const after = taken ? withLocations(holding, taken.locations) : holding
        remainingHolding = { ...after, price: soldPriceDisplay, updatedAt: localDateStr(new Date()) }
      }

      const feeNote = effectiveFee > 0 ? ` · Fee: ฿${effectiveFee.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''
      const soldPricePerBaht = Math.round(soldPriceDisplay * GRAMS_PER_BAHT_GOLD)
      note = `Sold ${sGrams.toFixed(4)} g (${sBaht.toFixed(4)} gold baht) from ${locName} @ ฿${soldPricePerBaht.toLocaleString()}/gold baht${feeNote} · Proceeds: ฿${totalProceedsThb.toLocaleString()}${cashNoteSuffix}`
    } else {
      const u = Number(units)
      const p = Number(price)
      soldPriceDisplay = p

      if (!isFullSell) {
        const remainingCostBasis = Math.max(0, currentCostBasis - costBasisSoldThb)
        remainingHolding = {
          ...holding,
          units: remainingUnits,
          totalUnits: remainingUnits,
          totalThbInvested: remainingCostBasis,
          price: p,
          updatedAt: localDateStr(new Date()),
        }
      }

      const feeNote = effectiveFee > 0 ? ` · Fee: ฿${effectiveFee.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''
      const pnlSign = realizedPnL >= 0 ? '+' : ''
      const pnlWord = 'Realized PnL'
      note = `Sold ${u.toLocaleString(undefined, { maximumFractionDigits: 4 })} ${label} @ ฿${p.toLocaleString()}${feeNote} · Proceeds: ฿${totalProceedsThb.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} · ${pnlWord}: ${pnlSign}฿${realizedPnL.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${pnlSign}${realizedPnLPercent.toFixed(1)}%)${cashNoteSuffix}`
    }

    sellHolding({
      holdingId: holding.id,
      soldUnits: sellUnitsCount,
      soldPrice: soldPriceDisplay,
      proceeds: totalProceedsThb,
      realizedPnL,
      realizedPnLPercent,
      fee: effectiveFee > 0 ? effectiveFee : undefined,
      remainingHolding,
      cashAccountId: depositTo?.id,
      cashDepositAmount: depositTo ? depositAmount ?? undefined : undefined,
      note,
      timestamp: dateStrToTimestamp(txDate),
    })

    const pnlBadge = `${realizedPnL >= 0 ? '+' : ''}฿${Math.round(realizedPnL).toLocaleString()}`
    showToast(`${holding.name}: ${realizedPnL >= 0 ? 'profit' : 'loss'} of ${pnlBadge}`, realizedPnL >= 0 ? 'success' : 'info', undefined, { popup: true, title: 'Sale recorded' })
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Sell"
      description={`${holding.name}${lockedSellLocName ? ` · from "${lockedSellLocName}"` : ''} · see your profit or loss and move the money into a cash account.`}
      footer={
        <FormActions
          editing={false}
          canSave={isValid}
          onSave={handleSave}
          submitLabel={isFullSell ? 'Sell all' : 'Record sale'}
          hint="Enter an amount up to what you hold, and the price"
        />
      }
    >
      <div className="space-y-4">
        {holding.isLocked && (
          <div className="rounded-2xl border border-warn/30 bg-warn/10 p-3.5 flex items-start gap-2.5 text-xs text-warn-ink">
            <LockClosedIcon className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-sm">This asset is locked</p>
              <p className="mt-0.5 text-ink-muted">It is locked to protect it from being sold. Unlock it on the Portfolio page before selling.</p>
            </div>
          </div>
        )}
        {!holding.isLocked && isCurrentLocLocked && (
          <div className="rounded-2xl border border-warn/30 bg-warn/10 p-3.5 flex items-start gap-2.5 text-xs text-warn-ink">
            <LockClosedIcon className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-sm">This location is locked</p>
              <p className="mt-0.5 text-ink-muted">It is locked to protect it from being sold. Pick another location or unlock this one first.</p>
            </div>
          </div>
        )}

        {onSwitchToBuy && (
          <div className="mb-2">
            <SegmentedControl
              value="sell"
              onChange={(val) => {
                if (val === 'buy') onSwitchToBuy()
              }}
              options={BUY_SELL_SEGMENT_OPTIONS}
            />
          </div>
        )}

        {/* Transaction Date */}
        <TransactionDateField value={txDate} onChange={setTxDate} />

        {/* Context: Current holding */}
        <div className="rounded-2xl bg-surface-muted px-4 py-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-ink-muted">Currently holding</span>
            <span className="font-semibold tnum text-ink">
              {isBtc
                ? `${Math.round(currentUnits * SATS_PER_BTC).toLocaleString()} sats (${currentUnits.toFixed(8)} BTC)`
                : isGold
                ? `${currentUnits.toFixed(4)} g (${(currentUnits / GRAMS_PER_BAHT_GOLD).toFixed(4)} gold baht)`
                : `${currentUnits.toLocaleString(undefined, { maximumFractionDigits: 4 })} ${label}`}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between text-xs">
            <span className="text-ink-muted">Avg Cost · Market Value</span>
            <span className="font-medium tnum text-ink-soft">
              {isStock && rate > 1
                ? `$${(holding.avgCost / rate).toFixed(2)} ($${(holding.price / rate).toFixed(2)}/sh)`
                : `${thb(holding.avgCost, true)}`}
              {' · '}
              {thb(holdingMetrics(holding).marketValue)}
            </span>
          </div>
          {sellLoc && (
            <div className="mt-1 flex items-center justify-between text-xs">
              <span className="text-ink-muted">At {sellLoc.name}</span>
              <span className="font-semibold tnum text-ink-soft">{formatLocationQty(holding.assetClass, sellLoc.qty)}</span>
            </div>
          )}
        </div>

        {/* Where the money goes first: for a US stock it decides which numbers are asked for */}
        <CashAccountField
          label="Deposit the money into a cash account"
          accounts={data.cashAccounts ?? []}
          value={cashAccountId}
          onChange={setCashAccountId}
          direction="deposit"
          amount={totalProceedsThb > 0 ? depositAmount : 0}
          showErrors={showErrors}
        />

        {/* Inputs per Asset Class */}
        {isStock ? (
          <div className="grid grid-cols-1 gap-3">
            {sellLocs.length > 0 && !lockedSellLocName && (
              <div className="space-y-1">
                <SelectField
                  label="Sell from broker"
                  value={sellLocId}
                  onChange={handleSellLocationChange}
                  options={sellLocOptions}
                />
                {sellLoc && sellLoc.qty > 0 && sellLoc.usdSpent !== undefined && (
                  <div className="flex items-center justify-between text-xs px-1 text-ink-muted">
                    <span>Average cost at this broker: <strong className="text-ink-soft font-semibold">${(sellLoc.usdSpent / sellLoc.qty).toFixed(2)}/share</strong></span>
                    <span className="text-xs text-ink-faint">*Profit or loss is based on this broker only</span>
                  </div>
                )}
              </div>
            )}
            <UsdTradeFields
              kind="sell"
              currency={stockCurrency}
              onCurrencyChange={depositTo ? undefined : setReceivedIn}
              shares={stockShares}
              onSharesChange={setStockShares}
              priceUsd={stockPriceUsd}
              onPriceUsdChange={setStockPriceUsd}
              amountThb={stockAmountThb}
              onAmountThbChange={setStockAmountThb}
              fx={stockFxRate}
              onFxChange={setStockFxRate}
              feeUsd={stockFeeUsd}
              onFeeUsdChange={setStockFeeUsd}
              liveFx={rate}
              trade={stockTrade}
              showErrors={showErrors}
              sharesRightElement={renderMaxButton()}
              sharesError={
                showErrors && (fieldNumber(stockShares) <= 0 || fieldNumber(stockShares) > (sellLoc ? sellLoc.qty : currentUnits) + 0.0001)
                  ? `Enter 0 < shares ≤ ${(sellLoc ? sellLoc.qty : currentUnits).toLocaleString()}`
                  : undefined
              }
            />
          </div>
        ) : isBtc ? (
          <div className="grid grid-cols-1 gap-3">
            {sellLocs.length > 0 && (
              <div className="space-y-1">
                {!lockedSellLocName && (
                  <SelectField
                    label="Sell from location"
                    value={sellLocId}
                    onChange={handleSellLocationChange}
                    options={sellLocOptions}
                  />
                )}
                {(() => {
                  const loc = sellLoc
                  if (!loc || loc.qty <= 0) return null
                  const avgBtcThb = loc.thbSpent / loc.qty
                  return (
                    <div className="flex items-center justify-between text-xs px-1 text-ink-muted">
                      <span>Average cost of this location: <strong className="text-ink-soft font-semibold">฿{Math.round(avgBtcThb).toLocaleString()}/BTC</strong></span>
                      <span className="text-xs text-ink-faint">*Profit or loss is based on this location only</span>
                    </div>
                  )
                })()}
              </div>
            )}
            <NumberField
              label="Satoshi to sell"
              value={satoshi}
              rightElement={renderMaxButton()}
              error={
                showErrors && (satoshi === '' || Number(satoshi) <= 0)
                  ? 'Required (> 0)'
                  : undefined
              }
              onChange={(val) => setSatoshi(val === '' ? '' : Number(val))}
              placeholder="Enter sats"
            />
            <div className="space-y-1.5">
              <NumberField
                label="THB received"
                prefix="฿"
                value={btcThbProceeds}
                error={showErrors && (btcThbProceeds === '' || Number(btcThbProceeds) <= 0) ? 'Required' : undefined}
                onChange={(val) => setBtcThbProceeds(val === '' ? '' : Number(val))}
                placeholder={estBtcProceeds > 0 ? `Estimated ฿${estBtcProceeds.toLocaleString()}` : 'Enter baht'}
              />
              {estBtcProceeds > 0 && (
                <div className="flex items-center justify-between text-xs px-1 text-ink-muted">
                  <span>Estimated at market price: <strong className="text-ink-soft font-medium">฿{estBtcProceeds.toLocaleString()}</strong></span>
                  <button
                    type="button"
                    onClick={() => setBtcThbProceeds(estBtcProceeds)}
                    className="text-link hover:underline font-medium cursor-pointer"
                  >
                    Use this
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : isGold ? (
          <div className="grid grid-cols-1 gap-3">
            {sellLocs.length > 0 && (
              <div className="space-y-1">
                {!lockedSellLocName && (
                  <SelectField
                    label="Sell from location"
                    value={sellLocId}
                    onChange={handleSellLocationChange}
                    options={sellLocOptions}
                  />
                )}
                {(() => {
                  const loc = sellLoc
                  if (!loc || loc.qty <= 0) return null
                  const avgPerBaht = (loc.thbSpent / loc.qty) * GRAMS_PER_BAHT_GOLD
                  const avgPerGram = loc.thbSpent / loc.qty
                  return (
                    <div className="flex items-center justify-between text-xs px-1 text-ink-muted">
                      <span>Average cost of this location: <strong className="text-ink-soft font-semibold">฿{Math.round(avgPerBaht).toLocaleString()}/gold baht</strong> <span className="text-ink-faint font-normal">(฿{Math.round(avgPerGram).toLocaleString()}/g)</span></span>
                      <span className="text-xs text-ink-faint">*Profit or loss is based on this location only</span>
                    </div>
                  )
                })()}
              </div>
            )}
            <div className="space-y-1">
              <label className="text-sm font-medium text-ink-soft">Sale unit</label>
              <SegmentedControl
                size="sm"
                value={goldUnit}
                onChange={handleGoldUnitChange}
                options={[
                  { value: 'grams', label: 'Grams' },
                  { value: 'baht', label: 'Gold baht' },
                ]}
              />
            </div>
            {goldUnit === 'grams' ? (
              <NumberField
                label="Grams to sell"
                value={goldGrams}
                rightElement={renderMaxButton()}
                error={showErrors && (goldGrams === '' || Number(goldGrams) <= 0) ? 'Required' : undefined}
                onChange={(val) => {
                  const num = val === '' ? '' : Number(val)
                  setGoldGrams(num)
                  if (num !== '' && num > 0) {
                    setGoldBaht(Number((num / GRAMS_PER_BAHT_GOLD).toFixed(4)))
                  } else {
                    setGoldBaht('')
                  }
                }}
                step={0.0001}
                placeholder="Enter grams"
              />
            ) : (
              <NumberField
                label="Weight to sell in gold baht"
                value={goldBaht}
                rightElement={renderMaxButton()}
                error={showErrors && (goldBaht === '' || Number(goldBaht) <= 0) ? 'Required' : undefined}
                onChange={(val) => {
                  const num = val === '' ? '' : Number(val)
                  setGoldBaht(num)
                  if (num !== '' && num > 0) {
                    const g = Number((num * GRAMS_PER_BAHT_GOLD).toFixed(4))
                    setGoldGrams(g)
                  } else {
                    setGoldGrams('')
                  }
                }}
                step={0.0001}
                placeholder="Enter gold baht"
              />
            )}
            <div className="space-y-1.5">
              <NumberField
                label="THB received"
                prefix="฿"
                value={goldThbProceeds}
                error={showErrors && (goldThbProceeds === '' || Number(goldThbProceeds) <= 0) ? 'Required' : undefined}
                onChange={(val) => setGoldThbProceeds(val === '' ? '' : Number(val))}
                placeholder={estGoldProceeds > 0 ? `Estimated ฿${estGoldProceeds.toLocaleString()}` : 'Enter baht'}
              />
              {estGoldProceeds > 0 && (
                <div className="flex items-center justify-between text-xs px-1 text-ink-muted">
                  <span>Estimated at market price: <strong className="text-ink-soft font-medium">฿{estGoldProceeds.toLocaleString()}</strong></span>
                  <button
                    type="button"
                    onClick={() => setGoldThbProceeds(estGoldProceeds)}
                    className="text-link hover:underline font-medium cursor-pointer"
                  >
                    Use this
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            <NumberField
              label={`${label} to sell`}
              value={units}
              rightElement={renderMaxButton()}
              error={
                showErrors && (units === '' || Number(units) <= 0 || Number(units) > currentUnits + 0.0001)
                  ? `Enter 0 < units ≤ ${currentUnits.toLocaleString()}`
                  : undefined
              }
              onChange={(val) => setUnits(val === '' ? '' : Number(val))}
              placeholder="Enter units"
              step={0.0001}
            />
            <NumberField
              label="Sell price / unit"
              prefix="฿"
              value={price}
              error={showErrors && (price === '' || Number(price) <= 0) ? 'Required (> 0)' : undefined}
              onChange={(val) => setPrice(val === '' ? '' : Number(val))}
              placeholder="Enter price"
            />
          </div>
        )}


        {/* Live Preview Card */}
        {sellUnitsCount > 0 && grossProceedsThb > 0 && (
          <div
            className="rounded-2xl border px-4 py-3 space-y-2.5"
            style={{
              borderColor: `color-mix(in srgb, ${ASSET_META[holding.assetClass].color} 35%, transparent)`,
              background: `color-mix(in srgb, ${ASSET_META[holding.assetClass].color} 8%, transparent)`,
            }}
          >
            {/* Total Proceeds Row */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-sm gap-2">
                <span className="text-ink-soft shrink-0">Total you receive</span>
                <div className="flex items-center gap-2">
                  <span className="font-bold tnum text-ink text-sm">{thb(totalProceedsThb)}</span>
                  {!canAdjust ? null : !isCustomProceeds ? (
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomProceeds(true)
                        setCustomProceeds(Number(grossProceedsThb.toFixed(2)))
                        setCustomFee('')
                      }}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-medium text-brand-ink bg-brand-soft hover:bg-brand/15 border border-brand/30 transition-colors cursor-pointer shrink-0 shadow-2xs"
                      title="Enter the exact amount you received if there were fees or discounts"
                    >
                      <PencilIcon className="h-3 w-3" />
                      <span>Adjust</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomProceeds(false)
                        setCustomProceeds('')
                        setCustomFee('')
                      }}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-medium text-ink-muted hover:text-ink bg-surface border border-line hover:border-line-strong transition-colors cursor-pointer shrink-0 shadow-2xs"
                      title="Go back to the automatic amount"
                    >
                      <UndoIcon className="h-3 w-3" />
                      <span>Auto</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Custom Net Proceeds & Fee Input Drawer */}
              {adjusting && (
                <div className="rounded-2xl bg-surface-muted p-4 space-y-2.5 text-left">
                  <div className="flex items-center justify-between text-xs text-ink-muted">
                    <span>Sale value at market price: <strong className="text-ink font-semibold tnum">{thb(grossProceedsThb)}</strong></span>
                    <span className="text-xs text-ink-soft">Enter the amount received or the fee</span>
                  </div>
                  <div className="grid items-end grid-cols-2 gap-2">
                    <NumberField
                      label="Amount actually received (฿)"
                      prefix="฿"
                      value={customProceeds}
                      onChange={(val) => {
                        const num = val === '' ? '' : Number(val)
                        setCustomProceeds(num)
                        if (num !== '' && grossProceedsThb > 0) {
                          const diff = grossProceedsThb - num
                          setCustomFee(diff > 0 ? Number(diff.toFixed(2)) : 0)
                        } else {
                          setCustomFee('')
                        }
                      }}
                      placeholder={grossProceedsThb.toFixed(2)}
                      step={0.01}
                    />
                    <NumberField
                      label="Or the fee taken (฿)"
                      prefix="฿"
                      value={customFee}
                      onChange={(val) => {
                        const num = val === '' ? '' : Number(val)
                        setCustomFee(num)
                        if (num !== '' && grossProceedsThb > 0) {
                          setCustomProceeds(Number(Math.max(0, grossProceedsThb - num).toFixed(2)))
                        } else {
                          setCustomProceeds(Number(grossProceedsThb.toFixed(2)))
                        }
                      }}
                      placeholder="Enter fee"
                      step={0.01}
                    />
                  </div>
                  {effectiveFee > 0 && (
                    <div className="flex items-center justify-between text-xs text-loss-ink bg-loss/10 border border-loss/20 rounded-lg px-2.5 py-1">
                      <span>Fee taken:</span>
                      <span className="font-bold tnum">
                        -฿{effectiveFee.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ({grossProceedsThb > 0 ? ((effectiveFee / grossProceedsThb) * 100).toFixed(2) : '0'}%)
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-ink-soft">
                {isGold || isBtc ? 'Cost of what you sold (based on the selected location)' : 'Cost of what you sold'}
              </span>
              <span className="font-medium tnum text-ink-muted">{thb(costBasisSoldThb)}</span>
            </div>
            <div className="flex items-center justify-between text-sm border-t border-line/60 pt-1.5">
              <span className="font-semibold text-ink">Profit / loss from this sale</span>
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold tnum ${
                  realizedPnL >= 0
                    ? 'bg-gain/15 text-gain-ink border border-gain/20'
                    : 'bg-loss/15 text-loss-ink border border-loss/20'
                }`}
              >
                {realizedPnL >= 0 ? '+' : ''}
                {thb(realizedPnL)} ({realizedPnL >= 0 ? '+' : ''}
                {realizedPnLPercent.toFixed(1)}%)
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-ink-muted pt-0.5">
              <span>Left after sale</span>
              <span className="font-medium tnum">
                {isFullSell ? (
                  <span className="text-loss-ink font-semibold">
                    0 {label} (sold everything)
                  </span>
                ) : (
                  `${remainingUnits.toLocaleString(undefined, { maximumFractionDigits: 4 })} ${label}`
                )}
              </span>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
