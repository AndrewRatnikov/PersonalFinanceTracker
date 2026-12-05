// No CONTRACT_GAPs: spentToday, recentEntries, groupFeedByDay, feedDayLabel and
// the two limits are specified in the Interface Contract (Lib: homeFeed).
//
// Dates are built with the local Date constructor, so "today" is the local day
// whatever the machine's time zone.

import { describe, expect, it } from 'vitest'

import type { Expense, IncomeEntry } from '@/lib/domain'
import type { RecentItem } from '@/lib/dashboardSummary'
import {
  DESKTOP_RECENT_LIMIT,
  PHONE_FEED_LIMIT,
  feedDayLabel,
  groupFeedByDay,
  recentEntries,
  spentToday,
} from '@/lib/homeFeed'

const NOW = new Date(2026, 11, 4, 12, 0, 0)

const at = (month: number, day: number, hour = 12, minute = 0) =>
  new Date(2026, month, day, hour, minute, 0).toISOString()

function expense(overrides: Partial<Expense> & { id: string }): Expense {
  return {
    amount: 10,
    currency: 'UAH',
    categoryId: 'c1',
    createdAt: at(11, 4),
    ...overrides,
  }
}

function income(overrides: Partial<IncomeEntry> & { id: string }): IncomeEntry {
  return {
    categoryId: 'ic1',
    amount: 100,
    currency: 'UAH',
    createdAt: at(11, 4),
    ...overrides,
  }
}

const asExpense = (e: Expense): RecentItem => ({ ...e, kind: 'expense' })
const asIncome = (i: IncomeEntry): RecentItem => ({ ...i, kind: 'income' })

describe('limits', () => {
  it('are 10 for the phone feed and 6 for the desktop list', () => {
    expect(PHONE_FEED_LIMIT).toBe(10)
    expect(DESKTOP_RECENT_LIMIT).toBe(6)
  })
})

describe('spentToday', () => {
  it('sums the live expenses of the local day of now', () => {
    const list = [
      expense({ id: 'a', amount: 30, createdAt: at(11, 4, 0, 5) }),
      expense({ id: 'b', amount: 12.5, createdAt: at(11, 4, 23, 55) }),
      expense({ id: 'c', amount: 999, createdAt: at(11, 3, 23, 55) }),
      expense({ id: 'd', amount: 999, createdAt: at(11, 5, 0, 5) }),
    ]

    expect(spentToday(list, NOW, 'UAH')).toBe(42.5)
  })

  it('follows the day of now: a different now gives a different total', () => {
    const list = [
      expense({ id: 'a', amount: 30, createdAt: at(11, 4) }),
      expense({ id: 'b', amount: 7, createdAt: at(11, 3) }),
    ]

    expect(spentToday(list, new Date(2026, 11, 4, 8, 0, 0), 'UAH')).toBe(30)
    expect(spentToday(list, new Date(2026, 11, 3, 8, 0, 0), 'UAH')).toBe(7)
    expect(spentToday(list, new Date(2026, 11, 2, 8, 0, 0), 'UAH')).toBe(0)
  })

  it('uses the stored main-currency amount of a converted entry', () => {
    const converted = expense({
      id: 'usd',
      amount: 10,
      currency: 'USD',
      conversion: {
        mainCurrency: 'UAH',
        rate: 41.5,
        mainAmount: 415,
        rateDate: '2026-12-04',
        source: 'nbu',
      },
    })

    expect(spentToday([converted], NOW, 'UAH')).toBe(415)
  })

  it('skips entries that are pending an exchange rate', () => {
    const list = [
      expense({ id: 'a', amount: 20 }),
      expense({ id: 'usd', amount: 500, currency: 'USD' }),
    ]

    expect(spentToday(list, NOW, 'UAH')).toBe(20)
  })

  it('skips deleted entries', () => {
    const list = [
      expense({ id: 'a', amount: 20 }),
      expense({ id: 'gone', amount: 80, deletedAt: at(11, 4, 13) }),
    ]

    expect(spentToday(list, NOW, 'UAH')).toBe(20)
  })

  it('is 0 without entries', () => {
    expect(spentToday([], NOW, 'UAH')).toBe(0)
  })
})

describe('recentEntries', () => {
  it('merges expenses and income, newest first, tagged by kind', () => {
    const result = recentEntries(
      [
        expense({ id: 'e-old', createdAt: at(11, 1) }),
        expense({ id: 'e-new', createdAt: at(11, 4, 15) }),
      ],
      [
        income({ id: 'i-mid', createdAt: at(11, 3) }),
        income({ id: 'i-new', createdAt: at(11, 4, 9) }),
      ],
      10,
    )

    expect(result.map((r) => r.id)).toEqual(['e-new', 'i-new', 'i-mid', 'e-old'])
    expect(result.map((r) => r.kind)).toEqual([
      'expense',
      'income',
      'income',
      'expense',
    ])
  })

  it('cuts the list to the limit after sorting', () => {
    const list = [
      expense({ id: 'a', createdAt: at(11, 1) }),
      expense({ id: 'b', createdAt: at(11, 2) }),
      expense({ id: 'c', createdAt: at(11, 3) }),
    ]

    expect(recentEntries(list, [], 2).map((r) => r.id)).toEqual(['c', 'b'])
    expect(recentEntries(list, [], 1).map((r) => r.id)).toEqual(['c'])
    expect(recentEntries(list, [], 0)).toEqual([])
  })

  it('leaves out deleted entries of both kinds', () => {
    const result = recentEntries(
      [expense({ id: 'e', deletedAt: at(11, 4, 18) })],
      [income({ id: 'i', deletedAt: at(11, 4, 18) }), income({ id: 'ok' })],
      10,
    )

    expect(result.map((r) => r.id)).toEqual(['ok'])
  })
})

describe('groupFeedByDay', () => {
  it('groups by local day, keeping the input order', () => {
    const groups = groupFeedByDay(
      [
        asExpense(expense({ id: 'a', amount: 10, createdAt: at(11, 4, 14) })),
        asIncome(income({ id: 'b', createdAt: at(11, 4, 9) })),
        asExpense(expense({ id: 'd', amount: 1, createdAt: at(11, 4, 8) })),
        asExpense(expense({ id: 'c', amount: 5, createdAt: at(11, 3, 20) })),
        asIncome(income({ id: 'e', createdAt: at(11, 1, 10) })),
      ],
      'UAH',
    )

    expect(groups.map((g) => g.day)).toEqual(['2026-12-04', '2026-12-03', '2026-12-01'])
    expect(groups[0].items.map((i) => i.id)).toEqual(['a', 'b', 'd'])
    expect(groups[1].items.map((i) => i.id)).toEqual(['c'])
  })

  it('puts the late-evening and early-morning entries of different local days in different groups', () => {
    const groups = groupFeedByDay(
      [
        asExpense(expense({ id: 'a', createdAt: at(11, 4, 0, 10) })),
        asExpense(expense({ id: 'b', createdAt: at(11, 3, 23, 50) })),
      ],
      'UAH',
    )

    expect(groups.map((g) => [g.day, g.items.length])).toEqual([
      ['2026-12-04', 1],
      ['2026-12-03', 1],
    ])
  })

  it('totals only the expenses of a group, never income', () => {
    const [group] = groupFeedByDay(
      [
        asExpense(expense({ id: 'a', amount: 30 })),
        asIncome(income({ id: 'b', amount: 5000 })),
        asExpense(expense({ id: 'c', amount: 12 })),
      ],
      'UAH',
    )

    expect(group.expenseTotal).toBe(42)
  })

  it('has no total (null) for a group with only income', () => {
    const groups = groupFeedByDay(
      [
        asIncome(income({ id: 'i', createdAt: at(11, 4) })),
        asExpense(expense({ id: 'e', amount: 8, createdAt: at(11, 3) })),
      ],
      'UAH',
    )

    expect(groups[0].expenseTotal).toBeNull()
    expect(groups[1].expenseTotal).toBe(8)
  })

  it('skips pending expenses in the total', () => {
    const [group] = groupFeedByDay(
      [
        asExpense(expense({ id: 'a', amount: 30 })),
        asExpense(expense({ id: 'usd', amount: 900, currency: 'USD' })),
      ],
      'UAH',
    )

    expect(group.expenseTotal).toBe(30)
  })

  it('uses the main currency passed in: USD entries count when the main currency is USD', () => {
    const items = [
      asExpense(expense({ id: 'usd', amount: 9, currency: 'USD' })),
      asExpense(expense({ id: 'uah', amount: 400, currency: 'UAH' })),
    ]

    expect(groupFeedByDay(items, 'USD')[0].expenseTotal).toBe(9)
    expect(groupFeedByDay(items, 'UAH')[0].expenseTotal).toBe(400)
  })

  it('returns no groups for no items', () => {
    expect(groupFeedByDay([], 'UAH')).toEqual([])
  })
})

describe('feedDayLabel', () => {
  it('labels today, yesterday and any other day', () => {
    expect(feedDayLabel('2026-12-04', NOW)).toBe('today')
    expect(feedDayLabel('2026-12-03', NOW)).toBe('yesterday')
    expect(feedDayLabel('2026-12-02', NOW)).toBe('date')
    expect(feedDayLabel('2026-01-15', NOW)).toBe('date')
  })

  it('moves with now', () => {
    expect(feedDayLabel('2026-12-04', new Date(2026, 11, 5, 9, 0, 0))).toBe('yesterday')
    expect(feedDayLabel('2026-12-04', new Date(2026, 11, 6, 9, 0, 0))).toBe('date')
  })

  it('knows yesterday across a month boundary', () => {
    expect(feedDayLabel('2026-11-30', new Date(2026, 11, 1, 9, 0, 0))).toBe('yesterday')
  })
})
