import { useEffect, useRef, useState } from 'react'
import { Modal } from '../ui/Modal'
import { SegmentedControl } from '../ui/SegmentedControl'
import { NumberField, SelectField } from '../ui/Field'
import { Button } from '../ui/Button'
import { useData } from '../../store/DataContext'
import { useToast, type ResultDetail } from '../../store/ToastContext'
import type { DcaPlan } from '../../lib/types'
import { localDateStr, thb } from '../../lib/format'
import { isValidRate } from '../../lib/fx'
import { hasLocations, initialLocationId, locationNoun, NEW_LOCATION } from '../../lib/locations'
import { LocationSelect } from './LocationSelect'
import { findMatchingHolding, GRAMS_PER_BAHT_GOLD, hasRealPrice, looksSwapped, priceGap } from '../../lib/calc'
import { dcaNextNote } from './dcaNextNote'
import { fetchStockPricesUsd } from '../../lib/prices'
import { BuyPreview, BuyWarning } from './BuyPreview'
import { ChevronDownIcon } from '../icons'
import { STORAGE_KEYS } from '../../lib/storageKeys'

const FUND_INPUTS = ['nav', 'units'] as const
const GOLD_INPUTS = ['grams', 'baht', 'price', 'price_baht'] as const

/** The way this device last typed in a buy, or the first option */
function lastInput<T extends string>(key: string, options: readonly T[]): T {
  const saved = localStorage.getItem(key)
  return options.find((o) => o === saved) ?? options[0]
}

interface Props {
  open: boolean
  plan: DcaPlan | null
  /** A missed day being logged late ("YYYY-MM-DD"); unset = today */
  date?: string
  onClose: () => void
}

function fmtNum(val: number | undefined | null, maxDec = 4): string {
  if (val === undefined || val === null || isNaN(val) || !isFinite(val)) return '0'
  return val.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDec,
  })
}

/**
 * Logs a DCA buy. Opens short: the amount (filled in from the plan) and what it bought, so typing one
 * number and pressing Enter is enough. "View more details" unfolds the rest in place. Something only
 * the user can fill in (a name for a first location, a missing FX rate) shows without it.
 */
export function ConfirmDcaBuyForm({ open, plan, date, onClose }: Props) {
  const { data, confirmDcaBuy, undoDcaBuy, usdThb } = useData()
  const { showToast, showResult, hideResult } = useToast()

  // Target Holding state
  const [targetHoldingId, setTargetHoldingId] = useState<string>('')

  // Shared Amount Spent THB (editable for ALL asset classes)
  const [amountSpentThb, setAmountSpentThb] = useState<number | ''>('')

  // US Stock specific state
  const [fxRate, setFxRate] = useState<number | ''>('')
  const [unitsBought, setUnitsBought] = useState<number | ''>('')
  const [liveStockPrice, setLiveStockPrice] = useState<number | null>(null)
  const [showFxEdit, setShowFxEdit] = useState(false)

  // Mutual Fund specific state
  const [fundInputMode, setFundInputMode] = useState<(typeof FUND_INPUTS)[number]>('nav')
  const [fundNav, setFundNav] = useState<number | ''>('')
  const [fundUnits, setFundUnits] = useState<number | ''>('')

  // Gold specific state
  const [goldInputMode, setGoldInputMode] = useState<(typeof GOLD_INPUTS)[number]>('grams')
  const [goldPricePerGram, setGoldPricePerGram] = useState<number | ''>('')
  const [goldPricePerBaht, setGoldPricePerBaht] = useState<number | ''>('')
  const [goldGrams, setGoldGrams] = useState<number | ''>('')
  const [goldBaht, setGoldBaht] = useState<number | ''>('')

  // Crypto / BTC specific state
  const [sats, setSats] = useState<number | ''>('')

  // Location selection state (BTC / Gold)
  const [selectedLocId, setSelectedLocId] = useState<string>('')
  const [newLocName, setNewLocName] = useState('')

  // Cash account this buy is paid from ('' = not tracked)
  const [payFromId, setPayFromId] = useState('')

  const [showMore, setShowMore] = useState(false)
  const [showErrors, setShowErrors] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const wasOpen = useRef(false)
  const SATS_PER_BTC = 100_000_000

  // Target holding resolution: find matching holding or fall back to targetHoldingId
  const matchedHolding = plan ? findMatchingHolding(data.holdings, plan) : null
  const holding = (targetHoldingId && targetHoldingId !== '__new__')
    ? (data.holdings.find((h) => h.id === targetHoldingId) ?? matchedHolding)
    : (targetHoldingId === '__new__' ? null : matchedHolding)

  const assetClass = plan?.assetClass ?? holding?.assetClass
  const isCash  = assetClass === 'cash' || !!plan?.cashAccountId
  const isStock = !isCash && assetClass === 'stock'
  const isCrypto = !isCash && assetClass === 'crypto'
  const isBtc   = isCrypto && (
    (holding?.ticker ?? plan?.ticker ?? '').toUpperCase() === 'BTC' ||
    (holding?.name ?? plan?.name ?? '').toLowerCase().includes('bitcoin')
  )
  const isGold  = !isCash && assetClass === 'gold'
  const isFund  = !isCash && assetClass === 'fund'
  // The real USD/THB rate, or 0 when none has loaded: then the FX field starts empty and must be filled in
  const rate = isValidRate(usdThb) ? usdThb : 0
  const locations = holding?.locations ?? []
  // BTC and gold always go into a location; a US stock picks a broker once it has brokers
  const usesLocation = isBtc || isGold || (isStock && hasLocations(holding))

  const targetCashAccount = plan?.cashAccountId
    ? data.cashAccounts.find((a) => a.id === plan.cashAccountId)
    : data.cashAccounts.find((a) => a.name.toLowerCase() === plan?.name.toLowerCase())

  useEffect(() => {
    const justOpened = !wasOpen.current && open
    wasOpen.current = open
    if (!justOpened || !plan) return
    setShowErrors(false)
    setShowMore(false)

    // Initial target holding
    const initialMatched = findMatchingHolding(data.holdings, plan)
    setTargetHoldingId(initialMatched?.id ?? '__new__')

    // Shared amount initialization
    setAmountSpentThb(plan.monthlyAmount)
    setPayFromId(plan.payFromAccountId && data.cashAccounts.some((a) => a.id === plan.payFromAccountId) ? plan.payFromAccountId : '')

    // US Stock initialization
    setFxRate(rate > 0 ? rate : '')
    setUnitsBought('')
    setLiveStockPrice(null)
    // No real rate yet: it has to be typed in
    setShowFxEdit(rate <= 0)

    if (plan.assetClass === 'stock') {
      const ticker = initialMatched?.ticker || plan.ticker || plan.name
      if (ticker) {
        fetchStockPricesUsd([ticker])
          .then((prices) => {
            const p = prices[ticker.toUpperCase()]
            if (p && p > 0) {
              setLiveStockPrice(p)
            }
          })
          .catch((err) => console.warn('Could not fetch stock price in DCA confirm modal:', err))
      }
    }

    // Mutual Fund initialization
    setFundInputMode(lastInput(STORAGE_KEYS.logBuyFundInput, FUND_INPUTS))
    setFundNav('')
    setFundUnits('')

    // Gold initialization
    setGoldInputMode(lastInput(STORAGE_KEYS.logBuyGoldInput, GOLD_INPUTS))
    setGoldPricePerGram('')
    setGoldPricePerBaht('')
    setGoldGrams('')
    setGoldBaht('')

    // Crypto initialization
    setSats('')

    // Location selection initialization: the plan's own location, else the first one holding something
    setSelectedLocId(initialLocationId(initialMatched?.locations ?? [], plan.locationId, plan.assetClass))
    setNewLocName('')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- resets only when the form opens or the plan changes; new holdings or a rate tick must not wipe what was typed
  }, [open, plan])

  if (!plan) return null

  const amountThbNum = Number(amountSpentThb) || 0

  // --------------------------------------------------------------------------
  // Target Holding / Location Subtitle Resolution
  // --------------------------------------------------------------------------
  const selectedLoc = locations.find((l) => l.id === selectedLocId)

  const resolvedLocationName = selectedLocId === NEW_LOCATION
    ? newLocName.trim() || `New ${locationNoun(assetClass)}`
    : selectedLoc?.name ?? holding?.name ?? plan.name

  const logName = isCash ? (targetCashAccount?.name ?? plan.name) : (holding?.name ?? plan.name)
  const targetSubtitleText = isCash
    ? (targetCashAccount?.name ?? plan.name)
    : usesLocation
      ? resolvedLocationName
      : holding?.name ?? plan.name

  // --------------------------------------------------------------------------
  // 1. Mutual Fund Real-time Calculations
  // --------------------------------------------------------------------------
  // By NAV: the units follow from the amount (fund units are kept to 4 decimals)
  const fundNavNum = Number(fundNav) || 0
  const fundUnitsNum = fundInputMode === 'nav'
    ? (fundNavNum > 0 ? Math.round((amountThbNum / fundNavNum) * 10_000) / 10_000 : 0)
    : Number(fundUnits) || 0
  const fundImpliedNav = fundInputMode === 'nav' && fundNavNum > 0
    ? fundNavNum
    : fundUnitsNum > 0 ? amountThbNum / fundUnitsNum : (holding?.price ?? 0)

  const fundCurrentUnits = holding?.units ?? holding?.totalUnits ?? 0
  const fundCurrentThbInvested = holding?.totalThbInvested ?? (fundCurrentUnits * (holding?.avgCostThb ?? holding?.avgCost ?? 0))

  const fundNewTotalUnits = fundCurrentUnits + fundUnitsNum
  const fundNewTotalThbInvested = fundCurrentThbInvested + amountThbNum
  const fundNewAvgCostThb = fundNewTotalUnits > 0 ? fundNewTotalThbInvested / fundNewTotalUnits : 0

  const hasValidFund = (fundInputMode === 'nav' ? fundNav !== '' : fundUnits !== '') && fundUnitsNum > 0 && amountThbNum > 0

  // --------------------------------------------------------------------------
  // 2. US Stock Real-time Calculations
  // --------------------------------------------------------------------------
  const fxRateNum = Number(fxRate) || 0
  const stockUnitsBoughtNum = Number(unitsBought) || 0
  const stockUsdSpentThisTx = fxRateNum > 0 ? amountThbNum / fxRateNum : 0
  const stockImpliedPriceUsd = stockUnitsBoughtNum > 0 ? stockUsdSpentThisTx / stockUnitsBoughtNum : 0

  const stockCurrentUnits = holding?.units ?? holding?.totalUnits ?? 0
  const stockCurrentThbInvested = holding?.totalThbInvested ?? stockCurrentUnits * (holding?.avgCostThb ?? holding?.avgCost ?? 0)

  const stockNewTotalUnits = stockCurrentUnits + stockUnitsBoughtNum
  const stockNewTotalThbInvested = stockCurrentThbInvested + amountThbNum

  const stockNewAvgCostThb = stockNewTotalUnits > 0 ? stockNewTotalThbInvested / stockNewTotalUnits : 0

  const hasValidStock = unitsBought !== '' && stockUnitsBoughtNum > 0 && amountThbNum > 0 && fxRateNum > 0

  // --------------------------------------------------------------------------
  // 3. Crypto / BTC Real-time Calculations
  // --------------------------------------------------------------------------
  const satsNum = Number(sats) || 0
  const btcImpliedPriceThbPerBtc = satsNum > 0 ? (amountThbNum / satsNum) * SATS_PER_BTC : 0

  const btcCurrentTotalSats = holding?.units ? Math.round(holding.units * SATS_PER_BTC) : Math.round(locations.reduce((s, l) => s + l.qty, 0) * SATS_PER_BTC)
  const btcCurrentTotalThb  = holding?.totalThbInvested ?? locations.reduce((s, l) => s + l.thbSpent, 0)

  const btcNewTotalSats = btcCurrentTotalSats + satsNum
  const btcNewTotalThbInvested = btcCurrentTotalThb + amountThbNum
  const btcNewAvgCostThb = btcNewTotalSats > 0 ? (btcNewTotalThbInvested / btcNewTotalSats) * SATS_PER_BTC : 0

  const hasValidBtc = sats !== '' && satsNum > 0 && amountThbNum > 0

  // --------------------------------------------------------------------------
  // 4. Gold Real-time Calculations
  // --------------------------------------------------------------------------
  const goldPriceNum = Number(goldPricePerGram) || 0
  const goldPriceBahtNum = Number(goldPricePerBaht) || 0
  const goldGramsNum = Number(goldGrams) || 0
  const goldBahtNum = Number(goldBaht) || 0

  let goldGramsToAdd = 0
  let goldImpliedPricePerGram = 0

  if (goldInputMode === 'grams') {
    goldGramsToAdd = goldGramsNum
    goldImpliedPricePerGram = goldGramsToAdd > 0 ? amountThbNum / goldGramsToAdd : 0
  } else if (goldInputMode === 'baht') {
    goldGramsToAdd = goldBahtNum * GRAMS_PER_BAHT_GOLD
    goldImpliedPricePerGram = goldGramsToAdd > 0 ? amountThbNum / goldGramsToAdd : 0
  } else if (goldInputMode === 'price') {
    goldImpliedPricePerGram = goldPriceNum
    goldGramsToAdd = goldPriceNum > 0 ? amountThbNum / goldPriceNum : 0
  } else if (goldInputMode === 'price_baht') {
    goldImpliedPricePerGram = goldPriceBahtNum > 0 ? goldPriceBahtNum / GRAMS_PER_BAHT_GOLD : 0
    goldGramsToAdd = goldImpliedPricePerGram > 0 ? amountThbNum / goldImpliedPricePerGram : 0
  }

  const goldCurrentTotalGrams = holding?.units ?? locations.reduce((s, l) => s + l.qty, 0)
  const goldCurrentTotalThb = holding?.totalThbInvested ?? locations.reduce((s, l) => s + l.thbSpent, 0)

  const goldNewTotalGrams = goldCurrentTotalGrams + goldGramsToAdd
  const goldNewTotalThbInvested = goldCurrentTotalThb + amountThbNum
  const goldNewAvgCostThb = goldNewTotalGrams > 0 ? goldNewTotalThbInvested / goldNewTotalGrams : 0

  const hasValidGold = goldGramsToAdd > 0 && amountThbNum > 0

  // --------------------------------------------------------------------------
  // Validation Logic
  // --------------------------------------------------------------------------
  const cryptoPricePerUnit = holding?.price ?? holding?.avgCost ?? 0
  const cryptoUnitsToAdd = cryptoPricePerUnit > 0 ? amountThbNum / cryptoPricePerUnit : 0
  const cryptoCurrentUnits = holding?.units ?? holding?.totalUnits ?? 0
  const cryptoTicker = holding?.ticker ?? plan.ticker ?? 'units'

  // --------------------------------------------------------------------------
  // Typo check: this buy's price against the latest market price (THB per unit)
  // --------------------------------------------------------------------------
  const marketPrice = holding && hasRealPrice(holding) && holding.price > 0 ? holding.price : null
  const stockMarketThb = liveStockPrice && fxRateNum > 0 ? liveStockPrice * fxRateNum : marketPrice

  /** "฿108,519 / BTC is 90% below the market price (฿3,400,000). Check the sats?" */
  function gapWarning(paid: number, market: number | null, unit: string, field: string): string | undefined {
    const gap = priceGap(paid, market)
    if (gap === null || market === null) return undefined
    return `${thb(paid)} ${unit} is ${Math.round(Math.abs(gap) * 100)}% ${gap < 0 ? 'below' : 'above'} the market price (${thb(market)}). Check the ${field}?`
  }

  // Funds have no live NAV, so only a units/NAV swap is caught, against the average cost (not a stored NAV that may be stale)
  const fundAvgCost = fundCurrentUnits > 0 ? fundCurrentThbInvested / fundCurrentUnits : 0
  // The same check works both ways: a units count typed as the NAV gives units that look like a NAV
  const fundSwapWarning = hasValidFund && looksSwapped(amountThbNum, fundUnitsNum, fundAvgCost)
    ? fundInputMode === 'nav'
      ? `฿${fmtNum(fundNavNum, 4)} looks like a units count, not a NAV (your average is ฿${fmtNum(fundAvgCost, 2)} / unit). Did you type the units?`
      : `${fmtNum(fundUnitsNum, 4)} units looks like a NAV (your average is ฿${fmtNum(fundAvgCost, 2)} / unit). Did you swap the units and the NAV?`
    : undefined

  const warning = isFund
    ? fundSwapWarning
    : isStock && hasValidStock
    ? gapWarning(stockImpliedPriceUsd * fxRateNum, stockMarketThb, '/ share', 'shares')
    : isBtc && hasValidBtc
    ? gapWarning(btcImpliedPriceThbPerBtc, marketPrice, '/ BTC', 'sats')
    : isGold && hasValidGold
    ? gapWarning(goldImpliedPricePerGram * GRAMS_PER_BAHT_GOLD, marketPrice ? marketPrice * GRAMS_PER_BAHT_GOLD : null, '/ gold baht', goldInputMode === 'grams' || goldInputMode === 'baht' ? 'weight' : 'price')
    : isCrypto && !isBtc && cryptoPricePerUnit <= 0
    ? 'Set a current price for this coin first: the units are worked out from it.'
    : undefined

  const valid = isStock
    ? stockUnitsBoughtNum > 0 && amountThbNum > 0 && fxRateNum > 0
    : isFund
    ? fundUnitsNum > 0 && amountThbNum > 0
    : isGold
    ? goldGramsToAdd > 0 && amountThbNum > 0
    : isBtc
    ? satsNum > 0 && amountThbNum > 0
    : isCrypto
    ? cryptoUnitsToAdd > 0 && amountThbNum > 0
    : amountThbNum > 0

  const payFrom = data.cashAccounts.find((a) => a.id === payFromId)
  // The plan's accounts that have since been deleted, by the name they had
  const removed = data.spendSettings?.removedAccounts
  const goneName = (id?: string) => (id && !data.cashAccounts.some((a) => a.id === id) ? removed?.[id]?.name ?? 'Its account' : undefined)
  // A savings deposit into a deleted account would land nowhere, so it can't be logged
  const depositGone = isCash ? goneName(plan?.cashAccountId) : undefined
  const payFromGone = goneName(plan?.payFromAccountId)

  const locValid = !usesLocation ||
    (selectedLocId !== NEW_LOCATION) ||
    (newLocName.trim().length > 0)

  // Paint the spinner first, then apply the buy — instant feedback and no double-confirm
  function confirm() {
    if (submitting || depositGone) return
    if (!valid || !locValid) { setShowErrors(true); return }
    setSubmitting(true)
    showResult({
      status: 'loading',
      title: isCash ? 'Adding your deposit…' : 'Recording your buy…',
      message: plan?.name,
    })
    requestAnimationFrame(() => {
      window.setTimeout(() => {
        try {
          applyConfirm()
        } catch (err) {
          console.error('Confirm DCA buy failed:', err)
          showResult({
            status: 'error',
            title: 'Could not save this buy',
            message: 'Nothing was changed. Please try again.',
          })
        } finally {
          setSubmitting(false)
          // If nothing replaced the working popup (e.g. no plan), close it
          hideResult(true)
        }
      }, 0)
    })
  }

  /** The popup after logging: the amount leads, then what it bought, where the money went, and the next one */
  function boughtDetail(p: DcaPlan): ResultDetail {
    const qty = isCash
      ? undefined
      : isStock
      ? `${fmtNum(stockUnitsBoughtNum)} shares`
      : isFund
      ? `${fmtNum(fundUnitsNum)} units`
      : isGold
      ? `${fmtNum(goldGramsToAdd, 2)} g`
      : isBtc
      ? `${satsNum.toLocaleString()} sats`
      : `${fmtNum(cryptoUnitsToAdd)} ${holding?.ticker ?? p.ticker ?? 'units'}`
    const name = isCash ? (targetCashAccount?.name ?? p.name) : (holding?.name ?? p.name)
    // Where the money went, so the Spend ↔ Invest link is visible: "KBank Savings → ColdCard"
    const into = isBtc || isGold ? resolvedLocationName : name
    return {
      amount: thb(amountThbNum),
      name: [name, qty].filter(Boolean).join(' · '),
      meta: payFrom ? `${payFrom.name} → ${into}` : `into ${into}`,
      // What of this plan is still to log, or when the next buy is
      footnote: dcaNextNote(p, date ?? localDateStr()),
    }
  }

  function applyConfirm() {
    if (!plan) return
    const p = plan
    if (isFund) localStorage.setItem(STORAGE_KEYS.logBuyFundInput, fundInputMode)
    if (isGold) localStorage.setItem(STORAGE_KEYS.logBuyGoldInput, goldInputMode)
    // The day this buy is for: a missed day when logging one late
    const today = date ?? localDateStr()
    const payment = payFromId && amountThbNum > 0 ? { accountId: payFromId, amount: amountThbNum } : undefined

    const resolvedTargetId = targetHoldingId !== '__new__' ? (holding?.id ?? targetHoldingId) : undefined
    // Where this buy goes: the picked location, or a new one by name
    const location = !usesLocation
      ? undefined
      : selectedLocId === NEW_LOCATION
        ? { name: newLocName.trim() }
        : { id: selectedLocId }
    const undo = {
      label: 'Undo',
      onClick: () => {
        undoDcaBuy(p.id, today)
        showToast(`Removed the ${thb(amountThbNum)} ${isCash ? 'deposit' : 'buy'}`, 'info')
      },
    }

    if (isCash) {
      confirmDcaBuy(
        p.id,
        amountThbNum,
        today,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        payment,
      )
      showToast(`Added ${thb(amountThbNum)} to ${targetCashAccount?.name || p.name}`, 'success', undo, { popup: true, title: 'Logged', detail: boughtDetail(p) })
      onClose()
      return
    }

    if (isStock) {
      confirmDcaBuy(
        p.id,
        0,
        today,
        undefined,
        undefined,
        undefined,
        location,
        {
          unitsBought: stockUnitsBoughtNum,
          amountSpentThb: amountThbNum,
          fxRate: fxRateNum,
        },
        undefined,
        resolvedTargetId,
        undefined,
        undefined,
        payment,
      )
    } else if (isFund) {
      confirmDcaBuy(
        p.id,
        fundImpliedNav,
        today,
        undefined,
        undefined,
        fundImpliedNav,
        undefined,
        undefined,
        {
          unitsBought: fundUnitsNum,
          amountSpentThb: amountThbNum,
          nav: fundImpliedNav,
        },
        resolvedTargetId,
        undefined,
        undefined,
        payment,
      )
    } else if (isGold) {
      confirmDcaBuy(
        p.id,
        goldImpliedPricePerGram,
        today,
        undefined,
        undefined,
        undefined,
        location,
        undefined,
        undefined,
        resolvedTargetId,
        undefined,
        {
          gramsBought: goldGramsToAdd,
          amountSpentThb: amountThbNum,
        },
        payment,
      )
    } else if (isBtc) {
      confirmDcaBuy(
        p.id,
        btcImpliedPriceThbPerBtc,
        today,
        undefined,
        undefined,
        undefined,
        location,
        undefined,
        undefined,
        resolvedTargetId,
        {
          satsBought: satsNum,
          amountSpentThb: amountThbNum,
        },
        undefined,
        payment,
      )
    } else if (isCrypto) {
      confirmDcaBuy(
        p.id,
        cryptoPricePerUnit,
        today,
        cryptoUnitsToAdd,
        cryptoPricePerUnit,
        cryptoPricePerUnit,
        undefined,
        undefined,
        undefined,
        resolvedTargetId,
        undefined,
        undefined,
        payment,
      )
    } else {
      confirmDcaBuy(
        p.id,
        0,
        today,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        resolvedTargetId,
        undefined,
        undefined,
        payment,
      )
    }

    showToast(`Your DCA buy for ${holding?.name ?? plan.name} is logged.`, 'success', undo, { popup: true, title: 'Logged', detail: boughtDetail(p) })
    onClose()
  }

  // A first or new location needs a name, so it can't stay folded away
  const locationPicker = (showMore || selectedLocId === NEW_LOCATION) && (
    <LocationSelect
      assetClass={assetClass}
      locations={locations}
      value={selectedLocId}
      onChange={setSelectedLocId}
      newName={newLocName}
      onNewNameChange={setNewLocName}
      error={showErrors && !locValid ? `${locationNoun(assetClass) === 'broker' ? 'Broker' : 'Location'} name required` : undefined}
    />
  )

  // The short form's one line on what was filled in for you, so a buy never lands somewhere unnoticed
  const summary = [
    `Into ${!isCash && !holding ? `a new holding, ${plan.name}` : targetSubtitleText}`,
    isCrypto && !isBtc && cryptoUnitsToAdd > 0 ? `${fmtNum(cryptoUnitsToAdd, 8)} ${cryptoTicker}` : undefined,
    payFrom ? `paid from ${payFrom.name}` : 'no account set',
  ].filter(Boolean).join(' · ')
  const payFromMissing = !!payFromGone && !payFromId

  return (
    <Modal
      open={open}
      onClose={onClose}
      // A missed day says which day it's for
      title={`${isCash ? 'Log deposit' : 'Log buy'}${date ? ` · ${new Date(`${date}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''}`}
      description={!showMore ? logName : `${logName}${targetSubtitleText !== logName ? ` · into "${targetSubtitleText}"` : ''} · ${
        isCash ? 'log it after you move the money.' : "Spendiary doesn't trade for you; log it after you buy at your broker."
      }`}
      footer={
        <div className="w-full">
          {depositGone && (
            <p role="status" className="mb-2.5 text-center text-xs font-medium text-ink-muted">
              Pick another account in the plan first
            </p>
          )}
          <Button data-modal-submit onClick={confirm} loading={submitting} disabled={!!depositGone} className="w-full">
            {submitting ? 'Saving…' : `Log ${amountThbNum > 0 ? `${thb(amountThbNum)} ` : ''}${isCash ? 'deposit' : 'buy'}`}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {showMore && data.holdings.length > 0 && !isCash && (
          <SelectField
            label="Target holding in portfolio"
            value={targetHoldingId}
            onChange={(id) => {
              setTargetHoldingId(id)
              // Locations belong to a holding: start over on the new one's
              const next = data.holdings.find((h) => h.id === id)
              setSelectedLocId(initialLocationId(next?.locations ?? [], plan.locationId, plan.assetClass))
              setNewLocName('')
            }}
            options={[
              ...data.holdings
                .filter((h) => !assetClass || h.assetClass === assetClass)
                .map((h) => ({ value: h.id, label: `${h.name} (${h.ticker})` })),
              { value: '__new__', label: `+ Create new holding "${plan?.name ?? 'New'}"` },
            ]}
          />
        )}

        {/* ------------------------------------------------------------------ */}
        {/* 0. Cash / Savings Deposit Form */}
        {/* ------------------------------------------------------------------ */}
        {isCash && depositGone && (
          <p className="rounded-2xl bg-loss-soft px-4 py-3 text-sm font-semibold text-loss-ink">
            {depositGone} was deleted, so this deposit has nowhere to go. Edit the plan in DCA plans and pick another account.
          </p>
        )}
        {isCash && !depositGone && (
          <div className="space-y-4">
            {showMore && (
            <div className="rounded-2xl bg-surface-muted p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink-muted">Destination account</span>
                <span className="text-sm font-bold text-ink">{targetCashAccount?.name || plan.name}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-ink-muted">Current balance</span>
                <span className="font-display font-semibold text-ink tnum">
                  {targetCashAccount?.currency === 'USD' ? '$' : '฿'}
                  {(targetCashAccount?.balance ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs border-t border-line/40 pt-2">
                <span className="text-cash font-semibold">New balance after deposit</span>
                <span className="font-display font-extrabold text-cash tnum">
                  {targetCashAccount?.currency === 'USD' ? '$' : '฿'}
                  {((targetCashAccount?.balance ?? 0) + (typeof amountSpentThb === 'number' ? amountSpentThb : 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>
            )}

            <NumberField
              label="Deposit amount (THB)"
              prefix="฿"
              value={amountSpentThb}
              onChange={setAmountSpentThb}
              placeholder="Enter baht"
              autoFocus
              error={showErrors && amountThbNum <= 0 ? 'Required (> 0)' : undefined}
            />
          </div>
        )}

        {/* ------------------------------------------------------------------ */}
        {/* 1. Mutual Fund Form */}
        {/* ------------------------------------------------------------------ */}
        {isFund && (
          <div className="space-y-4">
            <NumberField
              label="Amount spent (THB)"
              prefix="฿"
              value={amountSpentThb}
              onChange={setAmountSpentThb}
              placeholder="Enter baht"
              error={showErrors && amountThbNum <= 0 ? 'Required (> 0)' : undefined}
            />

            {showMore && (
              <SegmentedControl
                size="sm"
                gridCols={2}
                value={fundInputMode}
                onChange={setFundInputMode}
                options={[
                  { value: 'nav', label: 'NAV / unit' },
                  { value: 'units', label: 'Units received' },
                ]}
              />
            )}

            {fundInputMode === 'nav' ? (
              <NumberField
                label="NAV / unit (THB)"
                prefix="฿"
                value={fundNav}
                onChange={setFundNav}
                placeholder="Enter NAV"
                autoFocus
                error={showErrors && fundUnitsNum <= 0 ? 'NAV required (> 0)' : undefined}
              />
            ) : (
              <NumberField
                label="Units received"
                value={fundUnits}
                onChange={setFundUnits}
                placeholder="Enter units"
                autoFocus
                error={showErrors && fundUnitsNum <= 0 ? 'Units received required (> 0)' : undefined}
              />
            )}

            {showMore && (
              <BuyPreview
                paid={thb(amountThbNum)}
                got={hasValidFund ? `${fmtNum(fundUnitsNum, 4)} units` : undefined}
                total={`${fmtNum(hasValidFund ? fundNewTotalUnits : fundCurrentUnits, 4)} units`}
                warning={warning}
                details={[
                  { label: 'NAV this buy', value: hasValidFund ? `฿${fmtNum(fundImpliedNav, 4)} / unit` : '—' },
                  { label: 'Average cost', value: hasValidFund ? `฿${fmtNum(fundNewAvgCostThb, 4)} / unit` : fundCurrentUnits > 0 ? `฿${fmtNum(fundCurrentThbInvested / fundCurrentUnits, 4)} / unit` : '—' },
                  { label: 'Total put in', value: thb(hasValidFund ? fundNewTotalThbInvested : fundCurrentThbInvested) },
                ]}
              />
            )}
          </div>
        )}

        {/* ------------------------------------------------------------------ */}
        {/* 2. US Stock Form */}
        {/* ------------------------------------------------------------------ */}
        {isStock && (
          <div className="space-y-4">
            {/* Live Market Price Banner if fetched */}
            {showMore && liveStockPrice !== null && liveStockPrice > 0 && (
              <div className="flex items-center justify-between rounded-2xl bg-surface-muted px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-ink-soft">Market price</span>
                  <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold text-link">Live</span>
                </div>
                <span className="text-sm font-bold tnum text-ink">
                  ${liveStockPrice.toFixed(2)} <span className="text-xs font-normal text-ink-muted">/ share</span>
                </span>
              </div>
            )}

            {/* Amount spent with inline conversion & non-intrusive FX info */}
            <div className="space-y-1.5">
              <NumberField
                label="Amount spent (THB)"
                prefix="฿"
                value={amountSpentThb}
                onChange={setAmountSpentThb}
                placeholder="Enter baht"
                error={showErrors && amountThbNum <= 0 ? 'Required (> 0)' : undefined}
              />
              {showMore && (
                <div className="flex items-center justify-between px-1 text-xs text-ink-muted">
                  <span>
                    ≈ <strong className="font-semibold text-ink">${fxRateNum > 0 ? (amountThbNum / fxRateNum).toFixed(2) : '0.00'} USD</strong>
                    {' · '}
                    Live FX: ฿{fxRateNum.toFixed(2)}
                  </span>
                  {!showFxEdit ? (
                    <button
                      type="button"
                      onClick={() => setShowFxEdit(true)}
                      className="font-semibold text-link hover:underline cursor-pointer"
                    >
                      Adjust FX rate
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowFxEdit(false)}
                      className="font-medium text-ink-muted hover:text-ink cursor-pointer"
                    >
                      Hide
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Optional Collapsible FX Rate editor */}
            {showFxEdit && (
              <div className="rounded-2xl bg-surface-muted p-4 transition-all">
                <NumberField
                  label="Custom FX rate (USD/THB)"
                  hint="Override if broker used different rate"
                  value={fxRate}
                  onChange={setFxRate}
                  placeholder="Your broker's rate"
                  error={showErrors && fxRateNum <= 0 ? 'Required (> 0)' : undefined}
                />
              </div>
            )}

            {/* Shares bought - The primary field user fills */}
            <div>
              <NumberField
                label="Shares bought"
                value={unitsBought}
                onChange={setUnitsBought}
                placeholder="Enter shares"
                autoFocus
                error={showErrors && stockUnitsBoughtNum <= 0 ? 'Shares bought required (> 0)' : undefined}
              />
              {/* Quick fill estimated shares button if live price available and user hasn't typed shares yet */}
              {liveStockPrice !== null && liveStockPrice > 0 && amountThbNum > 0 && fxRateNum > 0 && (
                <div className="mt-1.5 flex items-center justify-between">
                  <span className="text-xs text-ink-muted">
                    ≈ {((amountThbNum / fxRateNum) / liveStockPrice).toFixed(4)} shares @ ${liveStockPrice.toFixed(2)}
                  </span>
                  {unitsBought === '' && (
                    <button
                      type="button"
                      onClick={() => setUnitsBought(Number(((amountThbNum / fxRateNum) / liveStockPrice).toFixed(4)))}
                      className="text-xs font-bold text-link hover:underline cursor-pointer"
                    >
                      Fill estimated
                    </button>
                  )}
                </div>
              )}
            </div>

            {usesLocation && locationPicker}

            {showMore && (
              <BuyPreview
                paid={thb(amountThbNum)}
                got={hasValidStock ? `${fmtNum(stockUnitsBoughtNum, 4)} shares` : undefined}
                total={`${fmtNum(hasValidStock ? stockNewTotalUnits : stockCurrentUnits, 4)} shares`}
                warning={warning}
                details={[
                  { label: 'Price this buy', value: hasValidStock ? `$${fmtNum(stockImpliedPriceUsd, 2)} / share (≈ ${thb(stockImpliedPriceUsd * fxRateNum)})` : '—' },
                  { label: 'Average cost', value: hasValidStock ? `${thb(stockNewAvgCostThb)} / share` : stockCurrentUnits > 0 ? `${thb(stockCurrentThbInvested / stockCurrentUnits)} / share` : '—' },
                  { label: 'Total put in', value: thb(hasValidStock ? stockNewTotalThbInvested : stockCurrentThbInvested) },
                ]}
              />
            )}
          </div>
        )}

        {/* ------------------------------------------------------------------ */}
        {/* 3. Crypto / BTC Form */}
        {/* ------------------------------------------------------------------ */}
        {isBtc && (
          <div className="space-y-4">
            <NumberField
              label="Amount spent (THB)"
              prefix="฿"
              value={amountSpentThb}
              onChange={setAmountSpentThb}
              placeholder="Enter baht"
              error={showErrors && amountThbNum <= 0 ? 'Required (> 0)' : undefined}
            />

            <NumberField
              label="Sats bought"
              value={sats}
              onChange={setSats}
              placeholder="Enter sats"
              autoFocus
              step={1}
              error={showErrors && satsNum <= 0 ? 'Sats bought required (> 0)' : undefined}
            />

            {locationPicker}

            {showMore && (
              <BuyPreview
                paid={thb(amountThbNum)}
                got={hasValidBtc ? `${fmtNum(satsNum, 0)} sats` : undefined}
                total={`${fmtNum(hasValidBtc ? btcNewTotalSats : btcCurrentTotalSats, 0)} sats`}
                totalSub={`${fmtNum((hasValidBtc ? btcNewTotalSats : btcCurrentTotalSats) / SATS_PER_BTC, 8)} BTC`}
                warning={warning}
                details={[
                  { label: 'Price this buy', value: hasValidBtc ? `${thb(btcImpliedPriceThbPerBtc)} / BTC` : '—' },
                  { label: 'Average cost', value: hasValidBtc ? `${thb(btcNewAvgCostThb)} / BTC` : btcCurrentTotalSats > 0 ? `${thb((btcCurrentTotalThb / btcCurrentTotalSats) * SATS_PER_BTC)} / BTC` : '—' },
                  { label: 'Total put in', value: thb(hasValidBtc ? btcNewTotalThbInvested : btcCurrentTotalThb) },
                ]}
              />
            )}
          </div>
        )}

        {isCrypto && !isBtc && (
          <div className="space-y-4">
            <NumberField
              label="Amount spent (THB)"
              prefix="฿"
              value={amountSpentThb}
              onChange={setAmountSpentThb}
              placeholder="Enter baht"
              autoFocus
              error={showErrors && amountThbNum <= 0 ? 'Required (> 0)' : undefined}
            />
            {showMore && (
              <BuyPreview
                paid={thb(amountThbNum)}
                got={cryptoUnitsToAdd > 0 ? `${fmtNum(cryptoUnitsToAdd, 8)} ${cryptoTicker}` : undefined}
                total={`${fmtNum(cryptoCurrentUnits + cryptoUnitsToAdd, 8)} ${cryptoTicker}`}
                warning={warning}
                details={[{ label: 'Price used', value: cryptoPricePerUnit > 0 ? `฿${fmtNum(cryptoPricePerUnit, 8)} / ${cryptoTicker}` : '—' }]}
              />
            )}
          </div>
        )}

        {/* ------------------------------------------------------------------ */}
        {/* 4. Gold Form */}
        {/* ------------------------------------------------------------------ */}
        {isGold && (
          <div className="space-y-4">
            <NumberField
              label="Amount spent (THB)"
              prefix="฿"
              value={amountSpentThb}
              onChange={setAmountSpentThb}
              placeholder="Enter baht"
              error={showErrors && amountThbNum <= 0 ? 'Required (> 0)' : undefined}
            />

            {showMore && (
              <SegmentedControl
                size="sm"
                gridCols={2}
                value={goldInputMode}
                onChange={setGoldInputMode}
                options={[
                  { value: 'grams', label: 'Weight (g)' },
                  { value: 'baht', label: 'Weight (gold baht)' },
                  { value: 'price', label: 'Price / gram (฿/g)' },
                  { value: 'price_baht', label: 'Price / gold baht' },
                ]}
              />
            )}

            {goldInputMode === 'grams' && (
              <NumberField
                label="Grams bought (g)"
                value={goldGrams}
                onChange={setGoldGrams}
                placeholder="Enter grams"
                autoFocus
                step={0.0001}
                error={showErrors && goldGramsToAdd <= 0 ? 'Grams bought required (> 0)' : undefined}
              />
            )}
            {goldInputMode === 'baht' && (
              <NumberField
                label="Weight bought in gold baht (1 gold baht = 15.244 g)"
                value={goldBaht}
                onChange={setGoldBaht}
                placeholder="Enter gold baht"
                autoFocus
                step={0.0001}
                error={showErrors && goldGramsToAdd <= 0 ? 'Weight in gold baht required (> 0)' : undefined}
              />
            )}
            {goldInputMode === 'price' && (
              <NumberField
                label="Price per gram (฿/g)"
                prefix="฿"
                value={goldPricePerGram}
                onChange={setGoldPricePerGram}
                placeholder="Enter price"
                autoFocus
                error={showErrors && goldGramsToAdd <= 0 ? 'Price per gram required (> 0)' : undefined}
              />
            )}
            {goldInputMode === 'price_baht' && (
              <NumberField
                label="Price per gold baht (฿)"
                prefix="฿"
                value={goldPricePerBaht}
                onChange={setGoldPricePerBaht}
                placeholder="Enter price"
                autoFocus
                error={showErrors && goldGramsToAdd <= 0 ? 'Price per gold baht required (> 0)' : undefined}
              />
            )}

            {locationPicker}

            {showMore && (
              <BuyPreview
                paid={thb(amountThbNum)}
                got={hasValidGold ? `${fmtNum(goldGramsToAdd, 4)} g` : undefined}
                total={`${fmtNum(hasValidGold ? goldNewTotalGrams : goldCurrentTotalGrams, 4)} g`}
                totalSub={`≈ ${fmtNum((hasValidGold ? goldNewTotalGrams : goldCurrentTotalGrams) / GRAMS_PER_BAHT_GOLD, 4)} gold baht`}
                warning={warning}
                details={[
                  { label: 'Price this buy', value: hasValidGold ? `${thb(goldImpliedPricePerGram * GRAMS_PER_BAHT_GOLD)} / gold baht` : '—' },
                  { label: 'Average cost', value: hasValidGold ? `${thb(goldNewAvgCostThb * GRAMS_PER_BAHT_GOLD)} / gold baht` : goldCurrentTotalGrams > 0 ? `${thb((goldCurrentTotalThb / goldCurrentTotalGrams) * GRAMS_PER_BAHT_GOLD)} / gold baht` : '—' },
                  { label: 'Total put in', value: thb(hasValidGold ? goldNewTotalThbInvested : goldCurrentTotalThb) },
                ]}
              />
            )}
          </div>
        )}

        {/* Where the money came from: that account's balance goes down (Undo puts it back) */}
        {(showMore || payFromMissing) && (
        <div className={showMore ? 'border-t border-line pt-4' : undefined}>
          <SelectField
            label="Pay from account"
            value={payFromId}
            onChange={setPayFromId}
            options={[
              { value: '', label: 'Not set (no balance change)' },
              ...data.cashAccounts
                .filter((a) => a.currency !== 'USD' && !(isCash && a.id === targetCashAccount?.id))
                .map((a) => ({ value: a.id, label: `${a.name} (฿${a.balance.toLocaleString(undefined, { maximumFractionDigits: 2 })})` })),
            ]}
          />
          {payFromMissing && (
            <p className="mt-1.5 text-xs font-semibold text-loss-ink">Usually paid from {payFromGone}, which was deleted. Pick another account or leave it not set.</p>
          )}
          <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
            {payFrom
              ? `฿${fmtNum(amountThbNum, 2)} leaves ${payFrom.name} → ฿${fmtNum(payFrom.balance - amountThbNum, 2)} left. Shows in Spend as ${isCash ? 'a transfer' : 'invested'}, not spending.`
              : isCash
                ? 'Shows in Spend as money saved, with no account it came from.'
                : 'Shows in Spend as invested, with no account. No balance changes.'}
          </p>
        </div>
        )}

        {!showMore && warning && <BuyWarning>{warning}</BuyWarning>}
        {!depositGone && (
          <div>
            {!showMore && <p className="text-xs text-ink-muted">{summary}</p>}
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              aria-expanded={showMore}
              className="-mb-2 flex min-h-11 cursor-pointer items-center gap-1 text-xs font-semibold text-link hover:underline"
            >
              {showMore ? 'Show less' : 'View more details'}
              <ChevronDownIcon className={`h-3.5 w-3.5 transition-transform duration-200 ${showMore ? 'rotate-180' : ''}`} />
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}
