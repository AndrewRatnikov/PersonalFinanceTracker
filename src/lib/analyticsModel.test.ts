// No CONTRACT_GAPs: every function, field and rule used here is in the
// Interface Contract (module analyticsModel) and the Approach section.
//
// Everything is deterministic: "today" is passed in (2026-12-04), dates are
// built as local noon so the local-date rule is exercised, the language is
// pinned to English, and the main currency is UAH. Totals were computed by hand
// from the fixture below (see the comments next to each expectation).
//
// Fixture (UAH unless noted):
//   Dec 2026  e1 100 Food ' Lunch ' (Dec 2), e2 300 Taxi (Dec 3), e3 50 Food
//             'lunch' (Dec 4), o1 40 with a missing category join (Dec 4),
//             income 5000 (Dec 1)
//   Nov 2026  n1 250 Food (Nov 2), n2 400 Taxi (Nov 3), n3 1000 Food (Nov 20),
//             income 4000 (Nov 1)
//   Oct 2026  s2 700 Food (Oct 10)
//   Sep 2026  s1 500 Food (Sep 15), income 3000 (Sep 10)  -> first month
//   left out  p1 20 USD without conversion (pending), d1 999 soft deleted
//
// categorySeeAll: both kinds now link to /transactions with a `type`; the
// income link used to be { to: '/income' } without a filter.

import { beforeEach, describe, expect, it } from 'vitest'

import { previousPeriod } from './analyticsPeriod'
import {
  OTHER_CATEGORY_KEY,
  budgetHistory,
  categoryDetail,
  categoryRows,
  categorySeeAll,
  changePercent,
  countExcludedBudgets,
  countPending,
  defaultKind,
  largestExpenses,
  memberBreakdown,
  monthlySeries,
  paceSeries,
  periodTotals,
  prepareAnalytics,
} from './analyticsModel'
import type { Period } from './analyticsPeriod'
import type {
  AnalyticsBudget,
  AnalyticsInput,
  PeriodTotals,
} from './analyticsModel'
import type { Category, Expense, IncomeEntry } from './domain'
import { setLang } from '@/i18n/core'

const TODAY = '2026-12-04'
const DEC: Period = { from: '2026-12-01', to: TODAY }
const NOV: Period = { from: '2026-11-01', to: '2026-11-30' }

const FOOD: Category = { id: 'c-food', name: 'Food', icon: '🍔' }
const TAXI: Category = { id: 'c-taxi', name: 'Taxi', icon: '🚕' }
const SALARY: Category = { id: 'ic-salary', name: 'Salary', icon: '💼' }

// Local noon of a YYYY-MM-DD date as an ISO timestamp.
function at(date: string, hour = 12): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d, hour).toISOString()
}

function exp(
  id: string,
  date: string,
  amount: number,
  category: Category | null = FOOD,
  extra: Partial<Expense> = {},
): Expense {
  return {
    id,
    amount,
    currency: 'UAH',
    categoryId: category === null ? 'gone' : category.id,
    createdAt: at(date),
    ...(category === null ? {} : { category }),
    ...extra,
  }
}

function inc(
  id: string,
  date: string,
  amount: number,
  category: Category | null = SALARY,
  extra: Partial<IncomeEntry> = {},
): IncomeEntry {
  return {
    id,
    amount,
    currency: 'UAH',
    categoryId: category === null ? 'gone' : category.id,
    createdAt: at(date),
    ...(category === null ? {} : { category }),
    ...extra,
  }
}

const EXPENSES: Array<Expense> = [
  exp('e1', '2026-12-02', 100, FOOD, { description: ' Lunch ' }),
  exp('e2', '2026-12-03', 300, TAXI),
  exp('e3', '2026-12-04', 50, FOOD, { description: 'lunch' }),
  exp('o1', '2026-12-04', 40, null),
  exp('n1', '2026-11-02', 250, FOOD),
  exp('n2', '2026-11-03', 400, TAXI),
  exp('n3', '2026-11-20', 1000, FOOD),
  exp('s2', '2026-10-10', 700, FOOD),
  exp('s1', '2026-09-15', 500, FOOD),
  exp('p1', '2026-12-03', 20, FOOD, { currency: 'USD' }),
  exp('d1', '2026-12-02', 999, FOOD, { deletedAt: at('2026-12-03') }),
]

const INCOME: Array<IncomeEntry> = [
  inc('i1', '2026-12-01', 5000),
  inc('i2', '2026-11-01', 4000),
  inc('i0', '2026-09-10', 3000),
  inc('pi', '2026-12-02', 10, SALARY, { currency: 'USD' }),
]

const BUDGETS: Array<AnalyticsBudget> = [
  {
    id: 'b-food',
    categoryId: FOOD.id,
    monthlyLimit: 1000,
    currency: 'UAH',
    categoryName: 'Food',
    categoryIcon: '🍔',
  },
  {
    id: 'b-taxi',
    categoryId: TAXI.id,
    monthlyLimit: 2000,
    currency: 'UAH',
    categoryName: 'Taxi',
    categoryIcon: '🚕',
  },
  {
    id: 'b-usd',
    categoryId: 'c-gym',
    monthlyLimit: 50,
    currency: 'USD',
    categoryName: 'Gym',
    categoryIcon: null,
  },
  {
    id: 'b-gone',
    categoryId: 'c-deleted',
    monthlyLimit: 500,
    currency: 'UAH',
    categoryName: '',
    categoryIcon: null,
  },
]

function input(extra: Partial<AnalyticsInput> = {}): AnalyticsInput {
  return {
    expenses: EXPENSES,
    income: INCOME,
    budgets: BUDGETS,
    mainCurrency: 'UAH',
    ...extra,
  }
}

const BASE = prepareAnalytics(input())

beforeEach(() => {
  setLang('en', { persist: false })
})

describe('prepareAnalytics', () => {
  it('counts live entries in the main currency with a positive amount, as local dates', () => {
    const ids = BASE.counted.map((e) => e.id).sort()
    expect(ids).toEqual(
      ['e1', 'e2', 'e3', 'o1', 'n1', 'n2', 'n3', 's1', 's2', 'i0', 'i1', 'i2'].sort(),
    )
    const e1 = BASE.counted.find((e) => e.id === 'e1')
    expect(e1).toMatchObject({
      kind: 'expense',
      date: '2026-12-02',
      amount: 100,
      categoryKey: 'c-food',
      description: 'Lunch',
    })
    expect(BASE.counted.find((e) => e.id === 'i1')).toMatchObject({
      kind: 'income',
      amount: 5000,
      categoryKey: 'ic-salary',
    })
  })

  it('leaves out pending, deleted and non-positive entries', () => {
    const base = prepareAnalytics(
      input({
        expenses: [
          exp('ok', '2026-12-02', 10),
          exp('zero', '2026-12-02', 0),
          exp('neg', '2026-12-02', -5),
          exp('pending', '2026-12-02', 5, FOOD, { currency: 'USD' }),
          exp('gone', '2026-12-02', 5, FOOD, { deletedAt: at('2026-12-03') }),
        ],
        income: [],
      }),
    )
    expect(base.counted.map((e) => e.id)).toEqual(['ok'])
  })

  it('uses the stored conversion for another currency', () => {
    const base = prepareAnalytics(
      input({
        expenses: [
          exp('usd', '2026-12-02', 100, FOOD, {
            currency: 'USD',
            conversion: {
              mainCurrency: 'UAH',
              rate: 41.52,
              mainAmount: 4152,
              rateDate: '2026-12-02',
              source: 'nbu',
            },
          }),
        ],
        income: [],
      }),
    )
    expect(base.counted).toHaveLength(1)
    expect(base.counted[0].amount).toBe(4152)
  })

  it('an entry whose category join is missing gets the Other key', () => {
    const o1 = BASE.counted.find((e) => e.id === 'o1')
    expect(o1?.categoryKey).toBe(OTHER_CATEGORY_KEY)
  })

  it('firstMonth is the month of the earliest live entry, pending included, deleted ignored', () => {
    expect(BASE.firstMonth).toBe('2026-09')

    const withPending = prepareAnalytics(
      input({
        expenses: [
          ...EXPENSES,
          exp('p0', '2026-08-20', 5, FOOD, { currency: 'USD' }),
          exp('d0', '2026-01-05', 5, FOOD, { deletedAt: at('2026-01-06') }),
        ],
      }),
    )
    expect(withPending.firstMonth).toBe('2026-08')
  })

  it('firstMonth is null for a space without entries', () => {
    expect(prepareAnalytics(input({ expenses: [], income: [] })).firstMonth).toBeNull()
  })

  it('the member filter narrows the counted entries but not firstMonth', () => {
    const expenses = [
      exp('b-old', '2026-09-01', 150, FOOD, { paidBy: 'u-b' }),
      exp('a1', '2026-12-02', 100, FOOD, { paidBy: 'u-a' }),
      exp('b1', '2026-12-03', 300, FOOD, { paidBy: 'u-b' }),
    ]
    const all = prepareAnalytics(input({ expenses, income: [] }))
    const onlyA = prepareAnalytics(input({ expenses, income: [], memberId: 'u-a' }))
    expect(all.counted).toHaveLength(3)
    expect(onlyA.counted.map((e) => e.id)).toEqual(['a1'])
    expect(onlyA.firstMonth).toBe('2026-09')
    expect(all.firstMonth).toBe(onlyA.firstMonth)
  })
})

describe('countPending and countExcludedBudgets', () => {
  it('counts live pending expenses and income dated in the period', () => {
    expect(countPending(input(), DEC)).toBe(2)
    expect(countPending(input(), NOV)).toBe(0)
  })

  it('does not count deleted or already converted entries', () => {
    const count = countPending(
      input({
        expenses: [
          exp('p', '2026-12-02', 5, FOOD, { currency: 'USD' }),
          exp('p-del', '2026-12-02', 5, FOOD, { currency: 'USD', deletedAt: at('2026-12-03') }),
        ],
        income: [],
      }),
      DEC,
    )
    expect(count).toBe(1)
  })

  it('ignores the member filter (the whole space is counted)', () => {
    const expenses = [
      exp('p-a', '2026-12-02', 5, FOOD, { currency: 'USD', paidBy: 'u-a' }),
      exp('p-b', '2026-12-02', 5, FOOD, { currency: 'USD', paidBy: 'u-b' }),
    ]
    expect(countPending(input({ expenses, income: [], memberId: 'u-a' }), DEC)).toBe(2)
  })

  it('counts budgets in another currency', () => {
    expect(countExcludedBudgets(BUDGETS, 'UAH')).toBe(1)
    expect(countExcludedBudgets(BUDGETS, 'USD')).toBe(3)
  })
})

describe('periodTotals', () => {
  it('sums the period by hand: spent 490, income 5000, net 4510', () => {
    const totals = periodTotals(BASE, DEC, TODAY)
    expect(totals.spent).toBe(490)
    expect(totals.income).toBe(5000)
    expect(totals.net).toBe(4510)
    expect(totals.expenseCount).toBe(4)
    expect(totals.incomeCount).toBe(1)
    expect(totals.hasEntries).toBe(true)
  })

  it('the savings rate is round(net / income * 100)', () => {
    expect(periodTotals(BASE, DEC, TODAY).savingsRate).toBe(90)
    // November: income 4000, spent 1650 -> net 2350 -> 58.75 -> 59
    expect(periodTotals(BASE, NOV, TODAY).savingsRate).toBe(59)
  })

  it('the savings rate is negative when spending beats income and null without income', () => {
    const over = prepareAnalytics(
      input({
        expenses: [exp('x', '2026-12-02', 300)],
        income: [inc('y', '2026-12-01', 1000)],
      }),
    )
    // net 700 of 1000 -> 70; flip: spent 1500 of 1000 -> -50
    expect(periodTotals(over, DEC, TODAY).savingsRate).toBe(70)
    const bust = prepareAnalytics(
      input({
        expenses: [exp('x', '2026-12-02', 1500)],
        income: [inc('y', '2026-12-01', 1000)],
      }),
    )
    expect(periodTotals(bust, DEC, TODAY).savingsRate).toBe(-50)
    const noIncome = prepareAnalytics(input({ expenses: [exp('x', '2026-12-02', 10)], income: [] }))
    expect(periodTotals(noIncome, DEC, TODAY).savingsRate).toBeNull()
  })

  it('avgPerDay divides by the days up to and including today', () => {
    const totals = periodTotals(BASE, DEC, TODAY)
    expect(totals.days).toBe(4)
    expect(totals.avgPerDay).toBeCloseTo(122.5, 5)
    // The previous period uses its own length: 1-4 Nov = 4 days, spent 650.
    const prev = periodTotals(BASE, previousPeriod(DEC, TODAY), TODAY)
    expect(prev.spent).toBe(650)
    expect(prev.days).toBe(4)
    expect(prev.avgPerDay).toBeCloseTo(162.5, 5)
    // A complete month divides by its whole length: 1650 / 30.
    expect(periodTotals(BASE, NOV, TODAY).avgPerDay).toBeCloseTo(55, 5)
  })

  it('includes an entry on the first and on the last day of the period, but not the day after', () => {
    const base = prepareAnalytics(
      input({
        expenses: [
          exp('first', '2026-11-01', 1),
          exp('last', '2026-11-30', 10),
          exp('after', '2026-12-01', 100),
          exp('before', '2026-10-31', 1000),
        ],
        income: [],
      }),
    )
    expect(periodTotals(base, NOV, TODAY).spent).toBe(11)
  })

  it('hasEntries is false for a period without counted entries', () => {
    const totals = periodTotals(BASE, { from: '2026-06-01', to: '2026-06-30' }, TODAY)
    expect(totals.hasEntries).toBe(false)
    expect(totals.spent).toBe(0)
    expect(totals.income).toBe(0)
  })

  it('the member filter changes every figure, including the previous period', () => {
    const expenses = [
      exp('a1', '2026-12-02', 100, FOOD, { paidBy: 'u-a' }),
      exp('b1', '2026-12-03', 300, FOOD, { paidBy: 'u-b' }),
      exp('b2', '2026-11-02', 200, FOOD, { paidBy: 'u-b' }),
    ]
    const all = prepareAnalytics(input({ expenses, income: [] }))
    const onlyA = prepareAnalytics(input({ expenses, income: [], memberId: 'u-a' }))
    const previous = previousPeriod(DEC, TODAY)
    expect(periodTotals(all, DEC, TODAY).spent).toBe(400)
    expect(periodTotals(onlyA, DEC, TODAY).spent).toBe(100)
    expect(periodTotals(all, previous, TODAY).hasEntries).toBe(true)
    expect(periodTotals(onlyA, previous, TODAY).hasEntries).toBe(false)
  })
})

describe('changePercent', () => {
  it('is (current - previous) / |previous| * 100, rounded', () => {
    expect(changePercent(50, 100)).toBe(-50)
    expect(changePercent(150, 100)).toBe(50)
    expect(changePercent(100, 50)).toBe(100)
    expect(changePercent(1, 3)).toBe(-67)
    expect(changePercent(2, 3)).toBe(-33)
  })

  it('is null when the previous value is 0', () => {
    expect(changePercent(100, 0)).toBeNull()
    expect(changePercent(0, 0)).toBeNull()
  })

  it('is 0, never -0, for no change', () => {
    const result = changePercent(100, 100)
    expect(result).toBe(0)
    expect(Object.is(result, -0)).toBe(false)
    expect(Object.is(changePercent(100.001, 100), -0)).toBe(false)
  })

  it('uses the absolute previous value for a negative base', () => {
    // net went from -100 to 50: (50 - -100) / 100 = +150%
    expect(changePercent(50, -100)).toBe(150)
    expect(changePercent(-150, -100)).toBe(-50)
  })
})

describe('defaultKind', () => {
  function totals(expenseCount: number, incomeCount: number): PeriodTotals {
    return {
      spent: expenseCount * 10,
      income: incomeCount * 10,
      net: (incomeCount - expenseCount) * 10,
      savingsRate: null,
      avgPerDay: 0,
      days: 1,
      expenseCount,
      incomeCount,
      hasEntries: expenseCount + incomeCount > 0,
    }
  }

  it('starts on income only when there is income and no expense', () => {
    expect(defaultKind(totals(0, 2))).toBe('income')
    expect(defaultKind(totals(1, 2))).toBe('expense')
    expect(defaultKind(totals(3, 0))).toBe('expense')
    expect(defaultKind(totals(0, 0))).toBe('expense')
  })
})

describe('categoryRows', () => {
  const previous = previousPeriod(DEC, TODAY)

  it('ranks expense categories by amount with the Other row for a missing category', () => {
    const rows = categoryRows(BASE, DEC, previous, 'expense', true, 'en')
    expect(rows.map((r) => r.key)).toEqual(['c-taxi', 'c-food', OTHER_CATEGORY_KEY])
    expect(rows.map((r) => r.amount)).toEqual([300, 150, 40])
    expect(rows[0]).toMatchObject({ name: 'Taxi', icon: '🚕', categoryId: 'c-taxi', isOther: false })
    expect(rows[2]).toMatchObject({
      name: 'Other',
      icon: null,
      categoryId: null,
      isOther: true,
    })
  })

  it('compares each row with the previous period', () => {
    const rows = categoryRows(BASE, DEC, previous, 'expense', true, 'en')
    const taxi = rows.find((r) => r.key === 'c-taxi')
    const food = rows.find((r) => r.key === 'c-food')
    const other = rows.find((r) => r.isOther)
    // 1-4 Nov: Taxi 400, Food 250
    expect(taxi?.previousAmount).toBe(400)
    expect(taxi?.change).toBe(-25)
    expect(food?.previousAmount).toBe(250)
    expect(food?.change).toBe(-40)
    // Other had 0 in a previous period that has entries -> New
    expect(other?.isNew).toBe(true)
    expect(other?.change).toBeNull()
    expect(taxi?.isNew).toBe(false)
  })

  it('without previous data there is no change and no New', () => {
    const rows = categoryRows(BASE, DEC, previous, 'expense', false, 'en')
    for (const row of rows) {
      expect(row.change).toBeNull()
      expect(row.isNew).toBe(false)
    }
  })

  it('share is of the list total and barRatio of the top amount', () => {
    const rows = categoryRows(BASE, DEC, previous, 'expense', true, 'en')
    expect(rows[0].share).toBeCloseTo((300 / 490) * 100, 6)
    expect(rows[1].share).toBeCloseTo((150 / 490) * 100, 6)
    expect(rows[2].share).toBeCloseTo((40 / 490) * 100, 6)
    expect(rows.map((r) => r.barRatio)).toEqual([1, 0.5, 40 / 300])
    expect(rows.reduce((sum, r) => sum + r.share, 0)).toBeCloseTo(100, 6)
  })

  it('the income list uses income categories only', () => {
    const rows = categoryRows(BASE, DEC, previous, 'income', true, 'en')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ key: 'ic-salary', name: 'Salary', amount: 5000, previousAmount: 4000 })
    expect(rows[0].change).toBe(25)
  })

  it('income without a category join goes to Other', () => {
    const base = prepareAnalytics(
      input({ expenses: [], income: [inc('x', '2026-12-02', 70, null)] }),
    )
    const rows = categoryRows(base, DEC, previous, 'income', false, 'en')
    expect(rows).toHaveLength(1)
    expect(rows[0].isOther).toBe(true)
    expect(rows[0].name).toBe('Other')
  })

  it('ties on amount are sorted by name', () => {
    const base = prepareAnalytics(
      input({
        expenses: [
          exp('z', '2026-12-02', 100, { id: 'c-zoo', name: 'Zoo', icon: null }),
          exp('a', '2026-12-02', 100, { id: 'c-apple', name: 'Apple', icon: null }),
          exp('m', '2026-12-02', 100, { id: 'c-mid', name: 'Mid', icon: null }),
        ],
        income: [],
      }),
    )
    const names = categoryRows(base, DEC, previous, 'expense', false, 'en').map((r) => r.name)
    expect(names).toEqual(['Apple', 'Mid', 'Zoo'])
  })

  it('a different period gives different rows', () => {
    const rows = categoryRows(BASE, NOV, { from: '2026-10-01', to: '2026-10-31' }, 'expense', true, 'en')
    expect(rows.map((r) => [r.key, r.amount])).toEqual([
      ['c-food', 1250],
      ['c-taxi', 400],
    ])
    // Food had 700 in October, Taxi had nothing -> New
    expect(rows[0].change).toBe(79)
    expect(rows[1].isNew).toBe(true)
  })
})

describe('paceSeries', () => {
  it('a month in progress: current up to today, previous over the whole previous month', () => {
    const series = paceSeries(BASE, DEC, TODAY, true)
    expect(series.inProgress).toBe(true)
    expect(series.todayIndex).toBe(4)
    expect(series.currentTotal).toBe(490)
    expect(series.hasSpending).toBe(true)
    // The previous cumulative at day 4 is 1-4 Nov: 250 + 400.
    expect(series.previousAtDay).toBe(650)
    // The x axis spans the longer month: December has 31 days.
    expect(series.points).toHaveLength(31)
    expect(series.points[0]).toEqual({ day: 1, current: 0, previous: 0 })
    expect(series.points[1]).toEqual({ day: 2, current: 100, previous: 250 })
    expect(series.points[2]).toEqual({ day: 3, current: 400, previous: 650 })
    expect(series.points[3]).toEqual({ day: 4, current: 490, previous: 650 })
    expect(series.points[4].current).toBeNull()
    expect(series.points[4].previous).toBe(650)
    expect(series.points[19].previous).toBe(1650)
    expect(series.points[29].previous).toBe(1650)
    // November has 30 days: no previous point on day 31.
    expect(series.points[30].previous).toBeNull()
  })

  it('a complete month compares totals and draws the current line to its end', () => {
    const series = paceSeries(BASE, NOV, TODAY, true)
    expect(series.inProgress).toBe(false)
    expect(series.todayIndex).toBe(30)
    expect(series.currentTotal).toBe(1650)
    // October (31 days) total.
    expect(series.previousAtDay).toBe(700)
    expect(series.points).toHaveLength(31)
    expect(series.points[29].current).toBe(1650)
    expect(series.points[30].current).toBeNull()
    expect(series.points[8].previous).toBe(0)
    expect(series.points[9].previous).toBe(700)
  })

  it('without previous data there is no previous line and no comparison value', () => {
    const series = paceSeries(BASE, DEC, TODAY, false)
    expect(series.previousAtDay).toBeNull()
    expect(series.points.every((p) => p.previous === null)).toBe(true)
    expect(series.currentTotal).toBe(490)
  })

  it('the current line never goes down', () => {
    const series = paceSeries(BASE, NOV, TODAY, true)
    const values = series.points.flatMap((p) => (p.current === null ? [] : [p.current]))
    for (let i = 1; i < values.length; i += 1) {
      expect(values[i]).toBeGreaterThanOrEqual(values[i - 1])
    }
  })

  it('an income-only period has no spending', () => {
    const base = prepareAnalytics(
      input({ expenses: [], income: [inc('i', '2026-12-02', 500)] }),
    )
    expect(paceSeries(base, DEC, TODAY, false).hasSpending).toBe(false)
  })
})

describe('monthlySeries', () => {
  it('has 12 months ending with the month of the period end, oldest first', () => {
    const series = monthlySeries(BASE, DEC, TODAY)
    expect(series.months).toHaveLength(12)
    expect(series.months[0].month).toBe('2026-01')
    expect(series.months[11].month).toBe('2026-12')
    const november = monthlySeries(BASE, NOV, TODAY)
    expect(november.months[0].month).toBe('2025-12')
    expect(november.months[11].month).toBe('2026-11')
  })

  it('computes income, spent, net per month from the counted entries', () => {
    const months = monthlySeries(BASE, DEC, TODAY).months
    const byMonth = (m: string) => months.find((x) => x.month === m)
    expect(byMonth('2026-12')).toMatchObject({ income: 5000, spent: 490, net: 4510, hasEntries: true })
    expect(byMonth('2026-11')).toMatchObject({ income: 4000, spent: 1650, net: 2350 })
    expect(byMonth('2026-10')).toMatchObject({ income: 0, spent: 700, net: -700 })
    expect(byMonth('2026-09')).toMatchObject({ income: 3000, spent: 500, net: 2500 })
    expect(byMonth('2026-01')).toMatchObject({ income: 0, spent: 0, net: 0, hasEntries: false })
  })

  it('flags the months that overlap the period', () => {
    const decSeries = monthlySeries(BASE, DEC, TODAY)
    expect(decSeries.months.filter((m) => m.inPeriod).map((m) => m.month)).toEqual(['2026-12'])
    const threeMonths = monthlySeries(BASE, { from: '2026-10-01', to: TODAY }, TODAY)
    expect(threeMonths.months.filter((m) => m.inPeriod).map((m) => m.month)).toEqual([
      '2026-10',
      '2026-11',
      '2026-12',
    ])
  })

  it('full months run from the first month up to, not including, the current month', () => {
    const series = monthlySeries(BASE, DEC, TODAY)
    expect(series.months.filter((m) => m.full).map((m) => m.month)).toEqual([
      '2026-09',
      '2026-10',
      '2026-11',
    ])
    expect(series.fullMonths).toBe(3)
    // The same count when the viewed period is an older month.
    expect(monthlySeries(BASE, NOV, TODAY).fullMonths).toBe(3)
  })

  it('counts the months where spending beat income and averages the full months', () => {
    const series = monthlySeries(BASE, DEC, TODAY)
    // Only October (spent 700, income 0).
    expect(series.overMonths).toBe(1)
    // (500 + 700 + 1650) / 3
    expect(series.avgSpending).toBeCloseTo(950, 5)
  })

  it('has no average with fewer than 3 full months', () => {
    const twoMonths = prepareAnalytics(
      input({
        expenses: [exp('a', '2026-10-05', 100), exp('b', '2026-11-05', 300)],
        income: [],
      }),
    )
    const two = monthlySeries(twoMonths, DEC, TODAY)
    expect(two.fullMonths).toBe(2)
    expect(two.avgSpending).toBeNull()

    const oneMonth = prepareAnalytics(
      input({ expenses: [exp('a', '2026-11-20', 100)], income: [] }),
    )
    const one = monthlySeries(oneMonth, DEC, TODAY)
    expect(one.fullMonths).toBe(1)
    expect(one.avgSpending).toBeNull()
  })

  it('no full month when the first entry is in the current month or the space is empty', () => {
    const current = prepareAnalytics(input({ expenses: [exp('a', '2026-12-02', 100)], income: [] }))
    expect(monthlySeries(current, DEC, TODAY).fullMonths).toBe(0)
    const empty = prepareAnalytics(input({ expenses: [], income: [] }))
    const series = monthlySeries(empty, DEC, TODAY)
    expect(series.fullMonths).toBe(0)
    expect(series.months.every((m) => !m.hasEntries)).toBe(true)
  })

  it('the member filter changes the amounts but not which months are full', () => {
    const expenses = [
      exp('b-old', '2026-09-01', 150, FOOD, { paidBy: 'u-b' }),
      exp('a-nov', '2026-11-05', 100, FOOD, { paidBy: 'u-a' }),
    ]
    const onlyA = prepareAnalytics(input({ expenses, income: [], memberId: 'u-a' }))
    const series = monthlySeries(onlyA, DEC, TODAY)
    expect(series.fullMonths).toBe(3)
    expect(series.months.find((m) => m.month === '2026-09')?.spent).toBe(0)
    expect(series.months.find((m) => m.month === '2026-11')?.spent).toBe(100)
  })
})

describe('budgetHistory', () => {
  it('has 6 months ending with the month of the period end', () => {
    expect(budgetHistory(BASE, BUDGETS, 'UAH', DEC, TODAY, 'en').months).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ])
    expect(budgetHistory(BASE, BUDGETS, 'UAH', NOV, TODAY, 'en').months[0]).toBe('2026-06')
  })

  it('rows are the live budgets in the main currency, by limit then name', () => {
    const data = budgetHistory(BASE, BUDGETS, 'UAH', DEC, TODAY, 'en')
    expect(data.rows.map((r) => r.categoryId)).toEqual(['c-taxi', 'c-food'])
    expect(data.rows[0]).toMatchObject({ name: 'Taxi', icon: '🚕', limit: 2000 })
  })

  it('a limit tie is sorted by name', () => {
    const budgets: Array<AnalyticsBudget> = [
      { id: 'b1', categoryId: 'c-zoo', monthlyLimit: 1000, currency: 'UAH', categoryName: 'Zoo', categoryIcon: null },
      { id: 'b2', categoryId: 'c-apple', monthlyLimit: 1000, currency: 'UAH', categoryName: 'Apple', categoryIcon: null },
    ]
    const names = budgetHistory(BASE, budgets, 'UAH', DEC, TODAY, 'en').rows.map((r) => r.name)
    expect(names).toEqual(['Apple', 'Zoo'])
  })

  it('has no rows when there is no usable budget', () => {
    expect(budgetHistory(BASE, [], 'UAH', DEC, TODAY, 'en').rows).toEqual([])
    expect(budgetHistory(BASE, [BUDGETS[2], BUDGETS[3]], 'UAH', DEC, TODAY, 'en').rows).toEqual([])
  })

  it('months before the first entry are "before" with no percent', () => {
    const food = budgetHistory(BASE, BUDGETS, 'UAH', DEC, TODAY, 'en').rows.find(
      (r) => r.categoryId === 'c-food',
    )
    expect(food?.cells.slice(0, 2).map((c) => [c.month, c.state, c.percent])).toEqual([
      ['2026-07', 'before', null],
      ['2026-08', 'before', null],
    ])
  })

  it('computes spent / limit per month and the state of each cell', () => {
    const rows = budgetHistory(BASE, BUDGETS, 'UAH', DEC, TODAY, 'en').rows
    const food = rows.find((r) => r.categoryId === 'c-food')
    const taxi = rows.find((r) => r.categoryId === 'c-taxi')
    const cell = (row: typeof food, month: string) => row?.cells.find((c) => c.month === month)

    expect(cell(food, '2026-09')).toMatchObject({ spent: 500, limit: 1000, percent: 50, state: 'under' })
    expect(cell(food, '2026-10')).toMatchObject({ spent: 700, percent: 70, state: 'under' })
    // November: 250 + 1000 = 1250 of 1000
    expect(cell(food, '2026-11')).toMatchObject({ spent: 1250, percent: 125, state: 'over' })
    // December is the current month and not over
    expect(cell(food, '2026-12')).toMatchObject({ spent: 150, percent: 15, state: 'progress' })

    expect(cell(taxi, '2026-09')).toMatchObject({ spent: 0, percent: 0, state: 'under' })
    expect(cell(taxi, '2026-11')).toMatchObject({ spent: 400, limit: 2000, percent: 20, state: 'under' })
    expect(cell(taxi, '2026-12')).toMatchObject({ spent: 300, percent: 15, state: 'progress' })
  })

  it('the current month over its limit is "over", not "progress"', () => {
    const base = prepareAnalytics(
      input({ expenses: [exp('big', '2026-12-02', 1200), exp('old', '2026-11-02', 10)], income: [] }),
    )
    const food = budgetHistory(base, BUDGETS, 'UAH', DEC, TODAY, 'en').rows.find(
      (r) => r.categoryId === 'c-food',
    )
    expect(food?.cells.find((c) => c.month === '2026-12')).toMatchObject({
      percent: 120,
      state: 'over',
    })
  })

  it('a viewed past month has no cell in progress', () => {
    const food = budgetHistory(BASE, BUDGETS, 'UAH', NOV, TODAY, 'en').rows.find(
      (r) => r.categoryId === 'c-food',
    )
    expect(food?.cells.map((c) => c.state)).toEqual([
      'before',
      'before',
      'before',
      'under',
      'under',
      'over',
    ])
  })

  it('a space without entries makes every cell "before"', () => {
    const empty = prepareAnalytics(input({ expenses: [], income: [] }))
    const rows = budgetHistory(empty, BUDGETS, 'UAH', DEC, TODAY, 'en').rows
    expect(rows.length).toBe(2)
    for (const row of rows) {
      expect(row.cells.every((c) => c.state === 'before')).toBe(true)
    }
  })
})

describe('largestExpenses', () => {
  it('lists the counted expenses of the period by amount', () => {
    const rows = largestExpenses(BASE, DEC)
    expect(rows.map((r) => r.id)).toEqual(['e2', 'e1', 'e3', 'o1'])
    expect(rows[0]).toMatchObject({
      id: 'e2',
      amount: 300,
      categoryName: 'Taxi',
      icon: '🚕',
      date: '2026-12-03',
      description: null,
    })
    expect(rows[1].description).toBe('Lunch')
    expect(rows[3]).toMatchObject({ categoryName: null, icon: null })
  })

  it('shows at most 5 by default and at most the given limit', () => {
    const many = prepareAnalytics(
      input({
        expenses: Array.from({ length: 8 }, (_, i) => exp(`x${i}`, '2026-12-02', 10 + i)),
        income: [],
      }),
    )
    expect(largestExpenses(many, DEC)).toHaveLength(5)
    expect(largestExpenses(many, DEC).map((r) => r.amount)).toEqual([17, 16, 15, 14, 13])
    expect(largestExpenses(many, DEC, 2)).toHaveLength(2)
  })

  it('ties are newest first', () => {
    const base = prepareAnalytics(
      input({
        expenses: [
          exp('old', '2026-12-02', 100),
          exp('new', '2026-12-04', 100),
          exp('mid', '2026-12-03', 100),
        ],
        income: [],
      }),
    )
    expect(largestExpenses(base, DEC).map((r) => r.id)).toEqual(['new', 'mid', 'old'])
  })

  it('leaves out income, pending and entries outside the period', () => {
    expect(largestExpenses(BASE, DEC).some((r) => r.id === 'i1' || r.id === 'p1')).toBe(false)
    expect(largestExpenses(BASE, DEC).some((r) => r.id === 'n3')).toBe(false)
    expect(largestExpenses(BASE, { from: '2026-06-01', to: '2026-06-30' })).toEqual([])
  })
})

describe('memberBreakdown', () => {
  const expenses = [
    exp('a1', '2026-12-02', 100, FOOD, { paidBy: 'u-a' }),
    exp('b1', '2026-12-03', 300, FOOD, { paidBy: 'u-b' }),
    exp('n1', '2026-12-03', 100, FOOD),
    exp('p', '2026-12-03', 5, FOOD, { paidBy: 'u-a', currency: 'USD' }),
    exp('old', '2026-11-03', 900, FOOD, { paidBy: 'u-a' }),
  ]
  const income = [inc('ia', '2026-12-01', 1000, SALARY, { paidBy: 'u-a' })]

  it('totals the period by member with shares, biggest first, pending left out', () => {
    const result = memberBreakdown(input({ expenses, income }), DEC)
    expect(result.expense.map((r) => [r.memberId, r.total])).toEqual([
      ['u-b', 300],
      ['u-a', 100],
      ['unknown', 100],
    ].sort((x, y) => (y[1] as number) - (x[1] as number)))
    expect(result.expense[0].share).toBeCloseTo(0.6, 6)
    expect(result.income).toHaveLength(1)
    expect(result.income[0]).toMatchObject({ memberId: 'u-a', total: 1000, share: 1 })
  })

  it('ignores the member filter', () => {
    const filtered = memberBreakdown(input({ expenses, income, memberId: 'u-a' }), DEC)
    expect(filtered.expense.map((r) => r.memberId)).toContain('u-b')
  })

  it('a different period gives different totals', () => {
    const november = memberBreakdown(input({ expenses, income }), NOV)
    expect(november.expense.map((r) => [r.memberId, r.total])).toEqual([['u-a', 900]])
    expect(november.income).toEqual([])
  })
})

describe('categoryDetail', () => {
  it('12 monthly bars for the category with the period flagged', () => {
    const detail = categoryDetail(BASE, DEC, TODAY, 'expense', 'c-food')
    expect(detail.months).toHaveLength(12)
    expect(detail.months[0].month).toBe('2026-01')
    const amountOf = (m: string) => detail.months.find((x) => x.month === m)?.amount
    expect(amountOf('2026-09')).toBe(500)
    expect(amountOf('2026-10')).toBe(700)
    expect(amountOf('2026-11')).toBe(1250)
    expect(amountOf('2026-12')).toBe(150)
    expect(amountOf('2026-01')).toBe(0)
    expect(detail.months.filter((m) => m.inPeriod).map((m) => m.month)).toEqual(['2026-12'])
  })

  it('the average covers the full months of the space, months with 0 counting', () => {
    const detail = categoryDetail(BASE, DEC, TODAY, 'expense', 'c-food')
    // (500 + 700 + 1250) / 3
    expect(detail.average).toBeCloseTo(816.6667, 3)
    expect(detail.averageRange).toEqual({ from: '2026-09', to: '2026-11' })

    // Taxi had nothing in September and October: (0 + 0 + 400) / 3
    const taxi = categoryDetail(BASE, DEC, TODAY, 'expense', 'c-taxi')
    expect(taxi.average).toBeCloseTo(133.3333, 3)
  })

  it('a single month in progress shows the comparison with the average and the days so far', () => {
    const detail = categoryDetail(BASE, DEC, TODAY, 'expense', 'c-food')
    expect(detail.periodAmount).toBe(150)
    expect(detail.showVsAverage).toBe(true)
    // 150 / 816.67 = 18.4%
    expect(detail.ofAverage).toBe(18)
    expect(detail.daysSoFar).toEqual({ day: 4, days: 31 })
  })

  it('a complete month has the comparison but no days so far', () => {
    const detail = categoryDetail(BASE, NOV, TODAY, 'expense', 'c-food')
    expect(detail.periodAmount).toBe(1250)
    expect(detail.showVsAverage).toBe(true)
    expect(detail.ofAverage).toBe(153)
    expect(detail.daysSoFar).toBeNull()
  })

  it('a longer period has no comparison tile data', () => {
    const detail = categoryDetail(BASE, { from: '2026-10-01', to: TODAY }, TODAY, 'expense', 'c-food')
    expect(detail.showVsAverage).toBe(false)
    expect(detail.ofAverage).toBeNull()
    expect(detail.daysSoFar).toBeNull()
    expect(detail.periodAmount).toBe(700 + 1250 + 150)
    expect(detail.months.filter((m) => m.inPeriod).map((m) => m.month)).toEqual([
      '2026-10',
      '2026-11',
      '2026-12',
    ])
  })

  it('has no average before the first full month', () => {
    const base = prepareAnalytics(
      input({ expenses: [exp('a', '2026-12-02', 100)], income: [] }),
    )
    const detail = categoryDetail(base, DEC, TODAY, 'expense', 'c-food')
    expect(detail.average).toBeNull()
    expect(detail.averageRange).toBeNull()
    expect(detail.ofAverage).toBeNull()
  })

  it('groups the top descriptions case-insensitively and keeps the newest spelling', () => {
    const base = prepareAnalytics(
      input({
        expenses: [
          exp('c1', '2026-12-01', 10, FOOD, { description: 'Coffee' }),
          exp('c2', '2026-12-02', 20, FOOD, { description: ' coffee ' }),
          exp('c3', '2026-12-03', 5, FOOD, { description: 'COFFEE' }),
          exp('f1', '2026-12-01', 40, FOOD, { description: 'Café' }),
          exp('n1', '2026-12-02', 100, FOOD),
          exp('b1', '2026-12-03', 35, FOOD, { description: 'Bus' }),
        ],
        income: [],
      }),
    )
    const groups = categoryDetail(base, DEC, TODAY, 'expense', 'c-food').topDescriptions
    expect(groups).toEqual([
      { label: null, count: 1, total: 100 },
      { label: 'Café', count: 1, total: 40 },
      { label: 'COFFEE', count: 3, total: 35 },
      { label: 'Bus', count: 1, total: 35 },
    ])
  })

  it('shows at most 5 descriptions and 5 largest entries', () => {
    const base = prepareAnalytics(
      input({
        expenses: Array.from({ length: 7 }, (_, i) =>
          exp(`x${i}`, '2026-12-02', 10 + i, FOOD, { description: `item ${i}` }),
        ),
        income: [],
      }),
    )
    const detail = categoryDetail(base, DEC, TODAY, 'expense', 'c-food')
    expect(detail.topDescriptions).toHaveLength(5)
    expect(detail.largest).toHaveLength(5)
    expect(detail.largest.map((e) => e.amount)).toEqual([16, 15, 14, 13, 12])
  })

  it('the largest entries are by amount, ties newest first, with their kind', () => {
    const detail = categoryDetail(BASE, DEC, TODAY, 'expense', 'c-food')
    expect(detail.largest.map((e) => e.id)).toEqual(['e1', 'e3'])
    expect(detail.largest[0]).toMatchObject({ kind: 'expense', description: 'Lunch', date: '2026-12-02', amount: 100 })

    const ties = prepareAnalytics(
      input({
        expenses: [exp('old', '2026-12-01', 50), exp('new', '2026-12-03', 50)],
        income: [],
      }),
    )
    expect(categoryDetail(ties, DEC, TODAY, 'expense', 'c-food').largest.map((e) => e.id)).toEqual([
      'new',
      'old',
    ])
  })

  it('the Other key covers the entries without a category', () => {
    const detail = categoryDetail(BASE, DEC, TODAY, 'expense', OTHER_CATEGORY_KEY)
    expect(detail.periodAmount).toBe(40)
    expect(detail.largest.map((e) => e.id)).toEqual(['o1'])
    expect(detail.topDescriptions).toEqual([{ label: null, count: 1, total: 40 }])
  })

  it('an income category uses income entries', () => {
    const detail = categoryDetail(BASE, DEC, TODAY, 'income', 'ic-salary')
    expect(detail.periodAmount).toBe(5000)
    expect(detail.months.find((m) => m.month === '2026-11')?.amount).toBe(4000)
    // (3000 + 0 + 4000) / 3
    expect(detail.average).toBeCloseTo(2333.3333, 3)
    expect(detail.largest).toHaveLength(1)
    expect(detail.largest[0]).toMatchObject({ id: 'i1', kind: 'income', amount: 5000 })
  })
})

describe('categorySeeAll', () => {
  it('an expense category links to the filtered transactions, typed as expenses', () => {
    expect(categorySeeAll('expense', 'c-food', DEC)).toEqual({
      to: '/transactions',
      search: { type: 'expense', category: 'c-food', from: '2026-12-01', to: '2026-12-04' },
    })
    expect(categorySeeAll('expense', 'c-taxi', NOV)).toEqual({
      to: '/transactions',
      search: { type: 'expense', category: 'c-taxi', from: '2026-11-01', to: '2026-11-30' },
    })
  })

  it('the Other row has no category param', () => {
    const link = categorySeeAll('expense', OTHER_CATEGORY_KEY, DEC)
    expect(link.to).toBe('/transactions')
    expect('category' in link.search).toBe(false)
    expect(link.search).toMatchObject({ type: 'expense', from: '2026-12-01', to: '2026-12-04' })
  })

  it('an income category links to /transactions with type=income, the period and the category', () => {
    expect(categorySeeAll('income', 'ic-salary', DEC)).toEqual({
      to: '/transactions',
      search: { type: 'income', category: 'ic-salary', from: '2026-12-01', to: '2026-12-04' },
    })
    expect(categorySeeAll('income', 'ic-gift', NOV)).toEqual({
      to: '/transactions',
      search: { type: 'income', category: 'ic-gift', from: '2026-11-01', to: '2026-11-30' },
    })
  })

  it('the income Other row has type and range but no category param', () => {
    const link = categorySeeAll('income', OTHER_CATEGORY_KEY, DEC)
    expect(link.to).toBe('/transactions')
    expect('category' in link.search).toBe(false)
    expect(link.search).toEqual({ type: 'income', from: '2026-12-01', to: '2026-12-04' })
  })

  it('the two kinds differ only by the type (and the category id given)', () => {
    const expenseLink = categorySeeAll('expense', 'c1', DEC)
    const incomeLink = categorySeeAll('income', 'c1', DEC)

    expect(expenseLink.search.type).toBe('expense')
    expect(incomeLink.search.type).toBe('income')
    expect({ ...expenseLink.search, type: 'income' }).toEqual(incomeLink.search)
  })
})
