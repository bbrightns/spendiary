import { describe, expect, it } from 'vitest'
import { notePlaceholder } from './notePlaceholder'

describe('notePlaceholder', () => {
  it('uses the built-in category example', () => {
    expect(notePlaceholder('expense', { id: 'food', label: 'Food' })).toBe('Pad kra pao with egg')
    expect(notePlaceholder('income', { id: 'salary', label: 'Salary' })).toBe('November salary')
  })
  it('matches a category people add themselves by name', () => {
    expect(notePlaceholder('income', { id: 'c_123', label: ' Cashback ' })).toBe('Credit card cashback')
  })
  it('falls back to the entry type', () => {
    expect(notePlaceholder('expense', { id: 'c_9', label: 'Kids' })).toBe('Brown sugar milk tea')
    expect(notePlaceholder('income')).toBe('November salary')
    expect(notePlaceholder('transfer', { id: 'food', label: 'Food' })).toBe('Move to savings')
  })
  it('describes a pay-back', () => {
    expect(notePlaceholder('income', { id: 'food', label: 'Food' }, true)).toBe('Friend paid back for dinner')
  })
})
