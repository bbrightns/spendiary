import { GRAMS_PER_BAHT_GOLD, SATS_PER_BTC, type HoldingMetrics } from '../../lib/calc'
import { isValidRate } from '../../lib/fx'
import { unitLabel } from './portfolioCsv'

/** Narrow no-break space, as in lib/format, so ฿ stays clear of the digits. */
const NBSP = ' '

const int = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const dec2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const upTo2 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const upTo3 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 })

/** A price short enough for the row's second line: ฿42.24, $100.28, ฿8,500, ฿61.9K, $1.24M. */
export function compactPrice(value: number, currency: 'THB' | 'USD' = 'THB'): string {
  const symbol = currency === 'USD' ? '$' : '฿'
  const abs = Math.abs(value)
  let n: string
  if (abs >= 1_000_000) n = `${(abs / 1_000_000).toFixed(2)}M`
  else if (abs >= 10_000) n = `${(abs / 1_000).toFixed(1)}K`
  // Cents matter for a US share price; for baht only under ฿100
  else if (abs >= (currency === 'USD' ? 1_000 : 100)) n = int.format(Math.round(abs))
  else n = dec2.format(abs)
  return `${value < 0 ? '-' : ''}${symbol}${NBSP}${n}`
}

/** A quantity in at most 2 decimals, or M past a million: 4,424.68, 2.58M or 52M */
function compactQty(value: number): string {
  return Math.abs(value) >= 1_000_000 ? `${upTo2.format(value / 1_000_000)}M` : upTo2.format(value)
}

/** Second line of a holding row: how much is held, and the average cost per unit (or a property's cost) */
export interface HoldingRowLabel {
  qty: string
  avg: string | null
}

/**
 * The parts of a holding row's second line, kept short enough to fit next to the P/L pill
 * on a phone. They are separate so the row can keep `avg` whole and cut `qty` instead.
 */
export function holdingRowLabel(h: HoldingMetrics, usdThb: number | null | undefined): HoldingRowLabel {
  const hasUnits = h.units > 0 && isFinite(h.units)
  // Average cost in THB per unit; none when nothing is held or nothing was spent
  const avgThb = hasUnits && h.costBasis > 0 ? h.costBasis / h.units : null
  const withAvg = (qty: string, avg: string | null): HoldingRowLabel => ({ qty, avg: avg ? `avg ${avg}` : null })

  switch (h.assetClass) {
    case 'crypto': {
      const sats = `${compactQty(Math.round(h.units * SATS_PER_BTC))} sats`
      if (avgThb === null) return withAvg(sats, null)
      const perBtc = isValidRate(usdThb) ? compactPrice(avgThb / usdThb, 'USD') : compactPrice(avgThb)
      return withAvg(sats, perBtc)
    }
    case 'gold': {
      const baht = `${upTo3.format(h.units / GRAMS_PER_BAHT_GOLD)} gold baht`
      return withAvg(baht, avgThb === null ? null : compactPrice(avgThb * GRAMS_PER_BAHT_GOLD))
    }
    case 'real_estate':
      return { qty: `${h.units} ${h.units > 1 ? 'units' : 'unit'}`, avg: `cost ${compactPrice(h.costBasis)}` }
    case 'stock': {
      // US stocks are priced in USD: what was paid in dollars, else the THB cost at today's rate
      const qty = `${compactQty(h.units)} ${unitLabel(h.assetClass)}`
      if (avgThb === null) return withAvg(qty, null)
      const usdPerShare = h.totalUsdInvested && h.totalUsdInvested > 0
        ? h.totalUsdInvested / h.units
        : h.avgCostUsd && h.avgCostUsd > 0
          ? h.avgCostUsd
          : isValidRate(usdThb) ? avgThb / usdThb : null
      return withAvg(qty, usdPerShare === null ? compactPrice(avgThb) : compactPrice(usdPerShare, 'USD'))
    }
    case 'cash':
      return withAvg(`${compactQty(h.units)} ${unitLabel(h.assetClass)}`, null)
    default:
      return withAvg(`${compactQty(h.units)} ${unitLabel(h.assetClass)}`, avgThb === null ? null : compactPrice(avgThb))
  }
}

/** The whole second line as one string, e.g. for a tooltip: "4,424.68 units · avg ฿42.24" */
export function rowLabelText({ qty, avg }: HoldingRowLabel): string {
  return avg ? `${qty} · ${avg}` : qty
}
