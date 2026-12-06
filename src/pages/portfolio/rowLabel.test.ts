import { describe, expect, it } from 'vitest'
import { holdingMetrics } from '../../lib/calc'
import type { Holding } from '../../lib/types'
import { compactPrice, holdingRowLabel as parts, rowLabelText } from './rowLabel'

const holdingRowLabel = (...a: Parameters<typeof parts>) => rowLabelText(parts(...a))

const S = ' '
const m = (h: Partial<Holding>) => holdingMetrics({ id: 'x', name: 'X', ticker: 'X', price: 1, avgCost: 0, ...h } as Holding)

describe('compactPrice', () => {
  it('keeps cents under 100, whole numbers under 10k, K and M above', () => {
    expect(compactPrice(42.236)).toBe(`฿${S}42.24`)
    expect(compactPrice(8_500.4)).toBe(`฿${S}8,500`)
    expect(compactPrice(61_870)).toBe(`฿${S}61.9K`)
    expect(compactPrice(2_310_000, 'USD')).toBe(`$${S}2.31M`)
  })
})

describe('holdingRowLabel', () => {
  it('shows units and the average cost of a fund', () => {
    const fund = m({ assetClass: 'fund', units: 4424.681, totalThbInvested: 183_400 })
    expect(holdingRowLabel(fund, 35)).toBe(`4,424.68 units · avg ฿${S}41.45`)
  })

  it('shows a US stock average in dollars from what was paid in USD', () => {
    const sgov = m({ assetClass: 'stock', units: 58.339, totalThbInvested: 177_000, totalUsdInvested: 5_850 })
    expect(holdingRowLabel(sgov, 34)).toBe(`58.34 shares · avg $${S}100.28`)
  })

  it('falls back to the THB cost at today\'s rate for a stock with no USD cost', () => {
    const s = m({ assetClass: 'stock', units: 10, totalThbInvested: 35_000 })
    expect(holdingRowLabel(s, 35)).toBe(`10 shares · avg $${S}100.00`)
    expect(holdingRowLabel(s, null)).toBe(`10 shares · avg ฿${S}3,500`)
  })

  it('shortens sats and shows BTC average per coin', () => {
    const btc = m({ assetClass: 'crypto', units: 0.02580047, totalThbInvested: 58_900 })
    expect(holdingRowLabel(btc, 33)).toBe(`2.58M sats · avg $${S}69.2K`)
  })

  it('drops trailing zeros from a quantity in millions', () => {
    expect(holdingRowLabel(m({ assetClass: 'crypto', units: 0.52, totalThbInvested: 1_000_000 }), 34)).toBe(`52M sats · avg $${S}56.6K`)
  })

  it('shows gold in gold baht with the average per gold baht', () => {
    const gold = m({ assetClass: 'gold', units: 9.1615, totalThbInvested: 40_000 })
    expect(holdingRowLabel(gold, 35)).toBe(`0.601 gold baht · avg ฿${S}66.6K`)
  })

  it('leaves the average out when nothing is held or nothing was spent', () => {
    expect(holdingRowLabel(m({ assetClass: 'fund', units: 0, totalThbInvested: 5_000 }), 35)).toBe('0 units')
    expect(holdingRowLabel(m({ assetClass: 'fund', units: 10, totalThbInvested: 0 }), 35)).toBe('10 units')
    expect(holdingRowLabel(m({ assetClass: 'crypto', units: -0.1, totalThbInvested: 1 }), 35)).not.toContain('avg')
  })

  it('keeps the average apart from the quantity so the row can cut the quantity first', () => {
    expect(parts(m({ assetClass: 'fund', units: 10, totalThbInvested: 100 }), 35)).toEqual({ qty: '10 units', avg: `avg ฿${S}10.00` })
    expect(parts(m({ assetClass: 'fund', units: 0 }), 35)).toEqual({ qty: '0 units', avg: null })
  })

  it('shows the total cost of a property', () => {
    expect(holdingRowLabel(m({ assetClass: 'real_estate', units: 1, avgCost: 2_600_000 }), 35)).toBe(`1 unit · cost ฿${S}2.60M`)
  })
})
