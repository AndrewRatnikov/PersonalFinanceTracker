// No CONTRACT_GAPs: the add / kind / type rules of validateTransactionsSearch
// and transactionsFilter are specified in plan Approach section 1. The
// validator is pure: it never looks at category kinds (that check lives in the
// page, see transactions.filter.test.tsx).

import { describe, expect, it } from 'vitest'

import type { TransactionsSearch } from '@/lib/expenseDraft'
import { transactionsFilter, validateTransactionsSearch } from '@/lib/expenseDraft'

const RANGE = { from: '2026-11-01', to: '2026-11-30' }

describe('validateTransactionsSearch: add=income', () => {
  it('keeps add=income on its own', () => {
    expect(validateTransactionsSearch({ add: 'income' })).toEqual({ add: 'income' })
  })

  it('keeps space together with add=income', () => {
    expect(validateTransactionsSearch({ add: 'income', space: 'family' })).toEqual({
      add: 'income',
      space: 'family',
    })
    expect(validateTransactionsSearch({ add: 'income', space: 'personal' })).toEqual({
      add: 'income',
      space: 'personal',
    })
  })

  it('drops an unknown space value but keeps add', () => {
    expect(validateTransactionsSearch({ add: 'income', space: 'work' })).toEqual({
      add: 'income',
    })
  })

  it('keeps space with add=expense as before', () => {
    expect(validateTransactionsSearch({ add: 'expense', space: 'family' })).toEqual({
      add: 'expense',
      space: 'family',
    })
  })

  it('drops space without an add value', () => {
    expect(validateTransactionsSearch({ space: 'family' })).toEqual({})
  })

  it('drops the expense prefill params with add=income', () => {
    expect(
      validateTransactionsSearch({
        add: 'income',
        category: 'cat-food',
        amount: '12.5',
        currency: 'EUR',
        description: 'Coffee',
      }),
    ).toEqual({ add: 'income' })
  })

  it('keeps the prefill params with add=expense (so the drop above is not a no-op)', () => {
    expect(
      validateTransactionsSearch({
        add: 'expense',
        category: 'cat-food',
        amount: '12.5',
        currency: 'EUR',
        description: 'Coffee',
      }),
    ).toEqual({
      add: 'expense',
      category: 'cat-food',
      amount: '12.5',
      currency: 'EUR',
      description: 'Coffee',
    })
  })

  it('drops type, list filter and kind with add=income', () => {
    expect(
      validateTransactionsSearch({
        add: 'income',
        type: 'income',
        ...RANGE,
        kind: 'income',
      }),
    ).toEqual({ add: 'income' })
  })

  it('drops type and list filter with add=expense', () => {
    expect(
      validateTransactionsSearch({ add: 'expense', type: 'expense', ...RANGE }),
    ).toEqual({ add: 'expense' })
  })
})

describe('validateTransactionsSearch: edit and kind', () => {
  it('keeps edit + kind=income', () => {
    expect(validateTransactionsSearch({ edit: 'i1', kind: 'income' })).toEqual({
      edit: 'i1',
      kind: 'income',
    })
  })

  it('keeps a different id with kind=income', () => {
    expect(validateTransactionsSearch({ edit: 'abc_9', kind: 'income' })).toEqual({
      edit: 'abc_9',
      kind: 'income',
    })
  })

  it('an edit without kind is an expense edit', () => {
    const result = validateTransactionsSearch({ edit: 'e1' })

    expect(result).toEqual({ edit: 'e1' })
    expect('kind' in result).toBe(false)
  })

  it('drops kind alone', () => {
    expect(validateTransactionsSearch({ kind: 'income' })).toEqual({})
  })

  it('drops kind with add', () => {
    expect(validateTransactionsSearch({ add: 'expense', kind: 'income' })).toEqual({
      add: 'expense',
    })
    expect(validateTransactionsSearch({ add: 'income', kind: 'income' })).toEqual({
      add: 'income',
    })
  })

  it('drops kind with an invalid edit id', () => {
    expect(validateTransactionsSearch({ edit: 'a b', kind: 'income' })).toEqual({})
  })

  it('drops any kind value other than income', () => {
    expect(validateTransactionsSearch({ edit: 'e1', kind: 'expense' })).toEqual({
      edit: 'e1',
    })
    expect(validateTransactionsSearch({ edit: 'e1', kind: 'Income' })).toEqual({
      edit: 'e1',
    })
    expect(validateTransactionsSearch({ edit: 'e1', kind: 1 })).toEqual({ edit: 'e1' })
  })

  it('edit stays alone: type, list filter, add and space are dropped', () => {
    expect(
      validateTransactionsSearch({
        edit: 'i1',
        kind: 'income',
        type: 'income',
        add: 'income',
        space: 'family',
        ...RANGE,
        category: 'ic1',
      }),
    ).toEqual({ edit: 'i1', kind: 'income' })
  })

  it('kind does not leak into the list filter', () => {
    expect(validateTransactionsSearch({ ...RANGE, kind: 'income' })).toEqual({ ...RANGE })
  })
})

describe('validateTransactionsSearch: type', () => {
  it('keeps type on its own', () => {
    expect(validateTransactionsSearch({ type: 'income' })).toEqual({ type: 'income' })
    expect(validateTransactionsSearch({ type: 'expense' })).toEqual({ type: 'expense' })
  })

  it('keeps type together with from/to', () => {
    expect(validateTransactionsSearch({ type: 'income', ...RANGE })).toEqual({
      type: 'income',
      ...RANGE,
    })
    expect(validateTransactionsSearch({ type: 'expense', ...RANGE })).toEqual({
      type: 'expense',
      ...RANGE,
    })
  })

  it('keeps type with from/to and a category (the validator does not check the kind)', () => {
    expect(
      validateTransactionsSearch({ type: 'income', ...RANGE, category: 'ic1' }),
    ).toEqual({ type: 'income', ...RANGE, category: 'ic1' })
    expect(
      validateTransactionsSearch({ type: 'expense', ...RANGE, category: 'ic1' }),
    ).toEqual({ type: 'expense', ...RANGE, category: 'ic1' })
  })

  it('drops an unknown type value', () => {
    expect(validateTransactionsSearch({ type: 'all' })).toEqual({})
    expect(validateTransactionsSearch({ type: 'Income' })).toEqual({})
    expect(validateTransactionsSearch({ type: 1 })).toEqual({})
  })

  it('an unknown type does not drop the valid range', () => {
    expect(validateTransactionsSearch({ type: 'all', ...RANGE })).toEqual({ ...RANGE })
  })

  it('a valid type survives an invalid range, which is dropped', () => {
    expect(
      validateTransactionsSearch({ type: 'income', from: '2026-11-30', to: '2026-11-01' }),
    ).toEqual({ type: 'income' })
  })

  it('a category without a valid pair is still dropped, with or without type', () => {
    expect(validateTransactionsSearch({ category: 'ic1' })).toEqual({})
    expect(validateTransactionsSearch({ type: 'income', category: 'ic1' })).toEqual({
      type: 'income',
    })
    expect(
      validateTransactionsSearch({ type: 'income', from: '2026-11-01', category: 'ic1' }),
    ).toEqual({ type: 'income' })
  })

  it('is dropped when edit is present', () => {
    expect(validateTransactionsSearch({ edit: 'e1', type: 'income' })).toEqual({ edit: 'e1' })
  })
})

describe('validateTransactionsSearch: old expense URLs parse as before', () => {
  it.each<[string, Record<string, unknown>, TransactionsSearch]>([
    ['empty', {}, {}],
    ['shortcut', { add: 'expense' }, { add: 'expense' }],
    [
      'prefill',
      { add: 'expense', category: 'cat-food', amount: '65', currency: 'uah', description: 'Tea' },
      { add: 'expense', category: 'cat-food', amount: '65', currency: 'UAH', description: 'Tea' },
    ],
    ['add with space', { add: 'expense', space: 'personal' }, { add: 'expense', space: 'personal' }],
    ['edit', { edit: 'abc-1' }, { edit: 'abc-1' }],
    ['range', { ...RANGE }, { ...RANGE }],
    [
      'range and category',
      { ...RANGE, category: 'cat-food' },
      { ...RANGE, category: 'cat-food' },
    ],
    ['half a range', { from: '2026-11-01' }, {}],
    ['reversed range', { from: '2026-11-30', to: '2026-11-01' }, {}],
    ['analytics link', { from: '2026-09-01', to: '2026-09-30', category: 'c9' }, {
      from: '2026-09-01',
      to: '2026-09-30',
      category: 'c9',
    }],
  ])('%s', (_name, input, expected) => {
    expect(validateTransactionsSearch(input)).toEqual(expected)
  })
})

describe('transactionsFilter with type', () => {
  it('ignores type: it is not part of the range filter', () => {
    expect(transactionsFilter({ type: 'income', ...RANGE })).toEqual({ ...RANGE })
    expect(transactionsFilter({ type: 'expense', ...RANGE, category: 'c1' })).toEqual({
      ...RANGE,
      category: 'c1',
    })
  })

  it('is null for a lone type', () => {
    expect(transactionsFilter({ type: 'income' })).toBeNull()
  })

  it('is null while add or edit is present', () => {
    expect(transactionsFilter({ add: 'income', ...RANGE })).toBeNull()
    expect(transactionsFilter({ edit: 'i1', kind: 'income', ...RANGE })).toBeNull()
  })
})
