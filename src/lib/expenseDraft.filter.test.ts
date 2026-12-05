// No CONTRACT_GAPs: validateTransactionsSearch (extended), transactionsFilter
// and applyTransactionsFilter are specified in the plan's Approach
// (/transactions filter) and the "expenseDraft additions" contract.
//
// The existing expectations (edit alone, add=expense prefill) stay in
// expenseDraft.test.ts; this file covers the new from / to / category params.
// Dates are built as local noon so the local-date rule is exercised.

import { describe, expect, it } from 'vitest'

import {
  applyTransactionsFilter,
  transactionsFilter,
  validateTransactionsSearch,
} from './expenseDraft'
import type { Expense } from './domain'

const RANGE = { from: '2026-11-01', to: '2026-11-30' }

function at(y: number, m: number, d: number, h = 12, min = 0, s = 0): string {
  return new Date(y, m - 1, d, h, min, s).toISOString()
}

describe('validateTransactionsSearch: from / to / category', () => {
  it('keeps a valid date pair', () => {
    expect(validateTransactionsSearch({ ...RANGE })).toEqual(RANGE)
  })

  it('keeps an optional category with the pair', () => {
    expect(validateTransactionsSearch({ ...RANGE, category: 'cat-food' })).toEqual({
      ...RANGE,
      category: 'cat-food',
    })
  })

  it('a single-day range is valid', () => {
    expect(validateTransactionsSearch({ from: '2026-11-05', to: '2026-11-05' })).toEqual({
      from: '2026-11-05',
      to: '2026-11-05',
    })
  })

  it('a lone from, a lone to or a lone category is dropped', () => {
    expect(validateTransactionsSearch({ from: '2026-11-01' })).toEqual({})
    expect(validateTransactionsSearch({ to: '2026-11-30' })).toEqual({})
    expect(validateTransactionsSearch({ category: 'cat-food' })).toEqual({})
  })

  it('invalid dates, or from after to, drop the whole pair', () => {
    expect(validateTransactionsSearch({ from: '2026-02-30', to: '2026-03-10' })).toEqual({})
    expect(validateTransactionsSearch({ from: '2026-11-01', to: 'tomorrow' })).toEqual({})
    expect(validateTransactionsSearch({ from: '2026-11-30', to: '2026-11-01' })).toEqual({})
    expect(validateTransactionsSearch({ from: 20261101, to: 20261130 })).toEqual({})
  })

  it('an invalid category is dropped on its own while the pair stays', () => {
    expect(validateTransactionsSearch({ ...RANGE, category: 'has spaces' })).toEqual(RANGE)
    expect(validateTransactionsSearch({ ...RANGE, category: '../etc' })).toEqual(RANGE)
    expect(validateTransactionsSearch({ ...RANGE, category: 42 })).toEqual(RANGE)
  })

  it('unrelated params never survive', () => {
    expect(validateTransactionsSearch({ ...RANGE, amount: '10', space: 'family' })).toEqual(RANGE)
  })

  it('a valid edit still wins and is returned alone', () => {
    expect(validateTransactionsSearch({ edit: 'e1', ...RANGE, category: 'cat-food' })).toEqual({
      edit: 'e1',
    })
  })

  it('add=expense keeps the category as a prefill and ignores from / to', () => {
    expect(
      validateTransactionsSearch({ add: 'expense', category: 'cat-food', ...RANGE }),
    ).toEqual({ add: 'expense', category: 'cat-food' })
    expect(validateTransactionsSearch({ add: 'expense', ...RANGE })).toEqual({ add: 'expense' })
  })
})

describe('transactionsFilter', () => {
  it('is the date pair, with the category when there is one', () => {
    expect(transactionsFilter({ ...RANGE })).toEqual(RANGE)
    expect(transactionsFilter({ ...RANGE, category: 'cat-food' })).toEqual({
      ...RANGE,
      category: 'cat-food',
    })
  })

  it('has no category key when none was given', () => {
    const filter = transactionsFilter({ ...RANGE })
    expect(filter).not.toBeNull()
    expect(filter && 'category' in filter && filter.category !== undefined).toBe(false)
  })

  it('is null without dates', () => {
    expect(transactionsFilter({})).toBeNull()
    expect(transactionsFilter({ category: 'cat-food' })).toBeNull()
    expect(transactionsFilter({ from: '2026-11-01' })).toBeNull()
  })

  it('is null while the add or edit drawer is addressed', () => {
    expect(transactionsFilter({ add: 'expense', ...RANGE })).toBeNull()
    expect(transactionsFilter({ edit: 'e1', ...RANGE })).toBeNull()
    expect(transactionsFilter({ add: 'expense', category: 'cat-food' })).toBeNull()
  })
})

describe('applyTransactionsFilter', () => {
  const list: Array<Pick<Expense, 'createdAt' | 'categoryId'> & { id: string }> = [
    { id: 'first-day-early', createdAt: at(2026, 11, 1, 0, 0, 0), categoryId: 'cat-food' },
    { id: 'mid-coffee', createdAt: at(2026, 11, 15), categoryId: 'cat-coffee' },
    { id: 'last-day-late', createdAt: at(2026, 11, 30, 23, 59, 59), categoryId: 'cat-food' },
    { id: 'day-before', createdAt: at(2026, 10, 31, 23, 59, 59), categoryId: 'cat-food' },
    { id: 'day-after', createdAt: at(2026, 12, 1, 0, 0, 0), categoryId: 'cat-food' },
    { id: 'december-coffee', createdAt: at(2026, 12, 3), categoryId: 'cat-coffee' },
  ]

  it('keeps the expenses whose local date is in the range, both ends included', () => {
    const ids = applyTransactionsFilter(list, RANGE).map((e) => e.id)
    expect(ids).toEqual(['first-day-early', 'mid-coffee', 'last-day-late'])
  })

  it('a different range gives a different list', () => {
    const ids = applyTransactionsFilter(list, { from: '2026-12-01', to: '2026-12-04' }).map(
      (e) => e.id,
    )
    expect(ids).toEqual(['day-after', 'december-coffee'])
  })

  it('with a category it also requires the category to match', () => {
    const food = applyTransactionsFilter(list, { ...RANGE, category: 'cat-food' }).map((e) => e.id)
    expect(food).toEqual(['first-day-early', 'last-day-late'])
    const coffee = applyTransactionsFilter(list, { ...RANGE, category: 'cat-coffee' }).map(
      (e) => e.id,
    )
    expect(coffee).toEqual(['mid-coffee'])
  })

  it('a category with nothing in the range gives an empty list', () => {
    expect(applyTransactionsFilter(list, { ...RANGE, category: 'cat-nope' })).toEqual([])
  })

  it('does not change the input list', () => {
    const copy = list.map((e) => ({ ...e }))
    applyTransactionsFilter(list, RANGE)
    expect(list).toEqual(copy)
  })
})
