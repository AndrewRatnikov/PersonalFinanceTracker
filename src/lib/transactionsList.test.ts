// No CONTRACT_GAPs: mergeEntries, selectionKey, splitSelectionKeys,
// categoryKindOf, filterEntries and summarizeEntries are specified in plan
// Approach section 2 (module: src/lib/transactionsList.ts). Pure functions.

import { describe, expect, it } from 'vitest'

import type { EntryConversion, Expense, IncomeEntry } from '@/lib/domain'
import type { ListEntry } from '@/lib/transactionsList'
import {
  categoryKindOf,
  filterEntries,
  mergeEntries,
  selectionKey,
  splitSelectionKeys,
  summarizeEntries,
} from '@/lib/transactionsList'

function at(y: number, m: number, d: number, h = 12): string {
  return new Date(y, m - 1, d, h).toISOString()
}

function exp(id: string, createdAt: string, extra: Partial<Expense> = {}): Expense {
  return { id, amount: 10, currency: 'UAH', categoryId: 'cat-food', createdAt, ...extra }
}

function inc(id: string, createdAt: string, extra: Partial<IncomeEntry> = {}): IncomeEntry {
  return { id, amount: 100, currency: 'UAH', categoryId: 'ic-salary', createdAt, ...extra }
}

function conversion(mainAmount: number, mainCurrency: EntryConversion['mainCurrency'] = 'UAH'): EntryConversion {
  return { mainCurrency, rate: 40, mainAmount, rateDate: '2026-11-01', source: 'nbu' }
}

const ids = (list: ReadonlyArray<ListEntry>) => list.map((i) => `${i.kind}:${i.entry.id}`)

describe('mergeEntries', () => {
  it('puts both kinds in one list, newest first by createdAt', () => {
    const list = mergeEntries(
      [exp('e-old', at(2026, 11, 1)), exp('e-new', at(2026, 11, 20))],
      [inc('i-mid', at(2026, 11, 10)), inc('i-newest', at(2026, 11, 25))],
    )

    expect(ids(list)).toEqual(['income:i-newest', 'expense:e-new', 'income:i-mid', 'expense:e-old'])
  })

  it('tags each item with its kind and keeps the entry as is', () => {
    const e = exp('e1', at(2026, 11, 1))
    const i = inc('i1', at(2026, 11, 2))

    const list = mergeEntries([e], [i])

    expect(list[0]).toEqual({ kind: 'income', entry: i })
    expect(list[1]).toEqual({ kind: 'expense', entry: e })
  })

  it('the order does not depend on the input order', () => {
    const a = exp('a', at(2026, 5, 1))
    const b = exp('b', at(2026, 6, 1))
    const c = inc('c', at(2026, 5, 15))

    expect(ids(mergeEntries([a, b], [c]))).toEqual(ids(mergeEntries([b, a], [c])))
    expect(ids(mergeEntries([a, b], [c]))).toEqual(['expense:b', 'income:c', 'expense:a'])
  })

  it('ties on createdAt: expense before income', () => {
    const when = at(2026, 11, 1)

    const list = mergeEntries([exp('e1', when)], [inc('i1', when)])

    expect(ids(list)).toEqual(['expense:e1', 'income:i1'])
  })

  it('ties on createdAt and kind: id ascending', () => {
    const when = at(2026, 11, 1)

    expect(ids(mergeEntries([exp('b', when), exp('a', when)], []))).toEqual([
      'expense:a',
      'expense:b',
    ])
    expect(ids(mergeEntries([], [inc('z', when), inc('m', when)]))).toEqual([
      'income:m',
      'income:z',
    ])
  })

  it('returns an empty list for empty inputs and does not mutate them', () => {
    expect(mergeEntries([], [])).toEqual([])
    const expenses = [exp('a', at(2026, 1, 1)), exp('b', at(2026, 2, 1))]
    const copy = [...expenses]

    mergeEntries(expenses, [])

    expect(expenses).toEqual(copy)
  })
})

describe('selectionKey and splitSelectionKeys', () => {
  it('builds `${kind}:${id}`', () => {
    expect(selectionKey({ kind: 'expense', entry: exp('e1', at(2026, 1, 1)) })).toBe('expense:e1')
    expect(selectionKey({ kind: 'income', entry: inc('e1', at(2026, 1, 1)) })).toBe('income:e1')
  })

  it('the same id of two kinds gives two different keys', () => {
    expect(selectionKey({ kind: 'expense', entry: { id: 'x' } })).not.toBe(
      selectionKey({ kind: 'income', entry: { id: 'x' } }),
    )
  })

  it('splits the keys per kind, keeping the given order', () => {
    expect(
      splitSelectionKeys(['income:i2', 'expense:e1', 'income:i1', 'expense:e9']),
    ).toEqual({ expense: ['e1', 'e9'], income: ['i2', 'i1'] })
  })

  it('works on a Set and returns empty arrays for an empty input', () => {
    expect(splitSelectionKeys(new Set(['expense:e1']))).toEqual({ expense: ['e1'], income: [] })
    expect(splitSelectionKeys([])).toEqual({ expense: [], income: [] })
  })

  it('ignores unknown prefixes and keys without a prefix', () => {
    expect(splitSelectionKeys(['other:1', 'plain', 'expense:e1'])).toEqual({
      expense: ['e1'],
      income: [],
    })
  })

  it('round-trips selectionKey', () => {
    const keys = [
      selectionKey({ kind: 'expense', entry: { id: 'a' } }),
      selectionKey({ kind: 'income', entry: { id: 'b' } }),
    ]

    expect(splitSelectionKeys(keys)).toEqual({ expense: ['a'], income: ['b'] })
  })
})

describe('categoryKindOf', () => {
  const expenseCategories = [{ id: 'cat-food' }, { id: 'cat-home' }]
  const incomeCategories = [{ id: 'ic-salary' }, { id: 'ic-gift' }]

  it('finds the kind of each list', () => {
    expect(categoryKindOf('cat-food', expenseCategories, incomeCategories)).toBe('expense')
    expect(categoryKindOf('ic-gift', expenseCategories, incomeCategories)).toBe('income')
  })

  it('is null for an id in neither list', () => {
    expect(categoryKindOf('nope', expenseCategories, incomeCategories)).toBeNull()
  })

  it('an id in both lists is an expense category', () => {
    expect(categoryKindOf('same', [{ id: 'same' }], [{ id: 'same' }])).toBe('expense')
  })

  it('is null while both lists are empty', () => {
    expect(categoryKindOf('cat-food', [], [])).toBeNull()
  })
})

describe('filterEntries', () => {
  const list = mergeEntries(
    [
      exp('e-nov-food', at(2026, 11, 5), { categoryId: 'cat-food', paidBy: 'u-me' }),
      exp('e-nov-home', at(2026, 11, 20), { categoryId: 'cat-home', paidBy: 'u-olena' }),
      exp('e-dec-food', at(2026, 12, 2), { categoryId: 'cat-food', paidBy: 'u-me' }),
    ],
    [
      inc('i-nov-salary', at(2026, 11, 10), { categoryId: 'ic-salary', paidBy: 'u-me' }),
      inc('i-nov-gift', at(2026, 11, 25), { categoryId: 'ic-gift', paidBy: 'u-olena' }),
      inc('i-oct-salary', at(2026, 10, 10), { categoryId: 'ic-salary', paidBy: 'u-olena' }),
    ],
  )
  const NOVEMBER = { from: '2026-11-01', to: '2026-11-30' }

  it('with no filter returns everything, in order', () => {
    expect(ids(filterEntries(list, {}))).toEqual(ids(list))
    expect(list).toHaveLength(6)
  })

  it('type keeps only that kind', () => {
    expect(ids(filterEntries(list, { type: 'income' }))).toEqual([
      'income:i-nov-gift',
      'income:i-nov-salary',
      'income:i-oct-salary',
    ])
    expect(ids(filterEntries(list, { type: 'expense' }))).toEqual([
      'expense:e-dec-food',
      'expense:e-nov-home',
      'expense:e-nov-food',
    ])
  })

  it('the URL range keeps entries of both kinds in the range', () => {
    expect(ids(filterEntries(list, { url: NOVEMBER }))).toEqual([
      'income:i-nov-gift',
      'expense:e-nov-home',
      'income:i-nov-salary',
      'expense:e-nov-food',
    ])
  })

  it('the URL category narrows to that category, whatever its kind', () => {
    expect(ids(filterEntries(list, { url: { ...NOVEMBER, category: 'ic-salary' } }))).toEqual([
      'income:i-nov-salary',
    ])
    expect(ids(filterEntries(list, { url: { ...NOVEMBER, category: 'cat-food' } }))).toEqual([
      'expense:e-nov-food',
    ])
  })

  it('a null URL filter does nothing', () => {
    expect(filterEntries(list, { url: null })).toHaveLength(6)
  })

  it('the dropdown category narrows by categoryId; null shows all', () => {
    expect(ids(filterEntries(list, { categoryId: 'ic-salary' }))).toEqual([
      'income:i-nov-salary',
      'income:i-oct-salary',
    ])
    expect(filterEntries(list, { categoryId: null })).toHaveLength(6)
  })

  it('the member filter applies to both kinds', () => {
    expect(ids(filterEntries(list, { memberId: 'u-olena' }))).toEqual([
      'income:i-nov-gift',
      'expense:e-nov-home',
      'income:i-oct-salary',
    ])
    expect(ids(filterEntries(list, { memberId: 'u-me' }))).toEqual([
      'expense:e-dec-food',
      'income:i-nov-salary',
      'expense:e-nov-food',
    ])
  })

  it('the member value "all" and an undefined member keep everything', () => {
    expect(filterEntries(list, { memberId: 'all' })).toHaveLength(6)
    expect(filterEntries(list, { memberId: undefined })).toHaveLength(6)
  })

  it('all four filters apply together', () => {
    expect(
      ids(
        filterEntries(list, {
          type: 'income',
          url: NOVEMBER,
          categoryId: 'ic-salary',
          memberId: 'u-me',
        }),
      ),
    ).toEqual(['income:i-nov-salary'])
    expect(
      ids(
        filterEntries(list, {
          type: 'income',
          url: NOVEMBER,
          categoryId: 'ic-salary',
          memberId: 'u-olena',
        }),
      ),
    ).toEqual([])
  })

  it('the type step comes first: a URL category of the other kind leaves nothing', () => {
    expect(
      filterEntries(list, { type: 'expense', url: { ...NOVEMBER, category: 'ic-salary' } }),
    ).toEqual([])
  })

  it('does not mutate the input', () => {
    const before = ids(list)

    filterEntries(list, { type: 'income', memberId: 'u-me' })

    expect(ids(list)).toEqual(before)
  })
})

describe('summarizeEntries', () => {
  it('sums income and expenses in the main currency and gives the net', () => {
    const list = mergeEntries(
      [exp('e1', at(2026, 11, 1), { amount: 30 }), exp('e2', at(2026, 11, 2), { amount: 20 })],
      [inc('i1', at(2026, 11, 3), { amount: 500 })],
    )

    expect(summarizeEntries(list, 'UAH')).toEqual({
      income: 500,
      expenses: 50,
      net: 450,
      pending: 0,
    })
  })

  it('a different list gives different totals', () => {
    const list = mergeEntries(
      [exp('e1', at(2026, 11, 1), { amount: 700 })],
      [inc('i1', at(2026, 11, 3), { amount: 200 })],
    )

    const totals = summarizeEntries(list, 'UAH')

    expect(totals.net).toBe(-500)
    expect(totals.income).toBe(200)
    expect(totals.expenses).toBe(700)
  })

  it('an empty list sums to zero', () => {
    expect(summarizeEntries([], 'UAH')).toEqual({ income: 0, expenses: 0, net: 0, pending: 0 })
  })

  it('uses the stored conversion for a foreign-currency entry', () => {
    const list = mergeEntries(
      [exp('e1', at(2026, 11, 1), { amount: 10, currency: 'USD', conversion: conversion(410) })],
      [inc('i1', at(2026, 11, 3), { amount: 5, currency: 'EUR', conversion: conversion(225) })],
    )

    expect(summarizeEntries(list, 'UAH')).toEqual({
      income: 225,
      expenses: 410,
      net: -185,
      pending: 0,
    })
  })

  it('leaves out entries without a main amount and counts them as pending, both kinds', () => {
    const list = mergeEntries(
      [
        exp('e1', at(2026, 11, 1), { amount: 40 }),
        exp('e2', at(2026, 11, 2), { amount: 99, currency: 'USD' }),
      ],
      [
        inc('i1', at(2026, 11, 3), { amount: 100 }),
        inc('i2', at(2026, 11, 4), { amount: 77, currency: 'EUR' }),
        inc('i3', at(2026, 11, 5), { amount: 66, currency: 'EUR' }),
      ],
    )

    expect(summarizeEntries(list, 'UAH')).toEqual({
      income: 100,
      expenses: 40,
      net: 60,
      pending: 3,
    })
  })

  it('a conversion to another main currency does not count', () => {
    const list = mergeEntries(
      [exp('e1', at(2026, 11, 1), { amount: 10, currency: 'USD', conversion: conversion(9, 'EUR') })],
      [],
    )

    expect(summarizeEntries(list, 'UAH')).toMatchObject({ expenses: 0, pending: 1 })
    expect(summarizeEntries(list, 'EUR')).toMatchObject({ expenses: 9, pending: 0 })
  })
})
