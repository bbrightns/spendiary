import { describe, expect, it } from 'vitest'
import { cardChipLabel } from './cardLabel'

describe('cardChipLabel', () => {
  it('shortens to the first word and the last four digits', () => {
    expect(cardChipLabel({ name: 'ttb So Smart', last4: '9452' })).toBe('ttb ··9452')
    expect(cardChipLabel({ name: '  KTC   Visa Platinum ', last4: '4821' })).toBe('KTC ··4821')
  })
  it('keeps a one-word name', () => {
    expect(cardChipLabel({ name: 'Krungsri', last4: '0937' })).toBe('Krungsri ··0937')
  })
  it('keeps the full name without last4', () => {
    expect(cardChipLabel({ name: 'ttb So Smart' })).toBe('ttb So Smart')
    expect(cardChipLabel({ name: 'ttb So Smart', last4: ' ' })).toBe('ttb So Smart')
  })
  it('shows only the digits when the name is blank', () => {
    expect(cardChipLabel({ name: ' ', last4: '1234' })).toBe('··1234')
  })
})
