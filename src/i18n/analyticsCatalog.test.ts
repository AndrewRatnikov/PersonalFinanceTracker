// No CONTRACT_GAPs: the copy table is the design's "Copy" section, which the
// Interface Contract adopts verbatim (en and uk, including the typographic
// apostrophe U+2019 in "today’s" and "з’явиться"). Plural nodes are called with
// the parameters named in the contract: plural('analytics.monthly.overMonths',
// n, { k, n }) and plural('analytics.detail.daysSoFar', n, { d, n }).

import { describe, expect, it } from 'vitest'

import { catalogKeys, translate, translatePlural } from './core'
import { en } from './messages/en'
import { uk } from './messages/uk'
import type { MessageKey } from './core'

const COPY: Array<[MessageKey, string, string]> = [
  ['analytics.period.thisMonth', 'This month', 'Цей місяць'],
  ['analytics.period.lastMonth', 'Last month', 'Минулий місяць'],
  ['analytics.period.threeMonths', '3 months', '3 місяці'],
  ['analytics.period.yearToDate', 'Year to date', 'З початку року'],
  ['analytics.period.twelveMonths', '12 months', '12 місяців'],
  ['analytics.period.custom', 'Custom', 'Свій період'],
  ['analytics.period.previous', 'Previous period', 'Попередній період'],
  ['analytics.period.next', 'Next period', 'Наступний період'],
  ['analytics.period.soFar', '{range} · so far', '{range} · поки що'],
  ['analytics.income', 'Income', 'Доходи'],
  ['analytics.net', 'Net', 'Залишок'],
  ['analytics.saved', 'Saved {p}%', 'Заощаджено {p}%'],
  ['analytics.overspent', 'Spent {p}% more than earned', 'Витрачено на {p}% більше, ніж зароблено'],
  ['analytics.avgPerDay', 'Avg per day', 'У середньому за день'],
  ['analytics.vs', 'vs {p}', 'проти {p}'],
  ['analytics.noDataFor', 'No data for {p}', 'Немає даних за {p}'],
  ['analytics.whereItWent', 'Where it went', 'Куди пішли гроші'],
  ['analytics.spending', 'Spending', 'Витрати'],
  ['analytics.new', 'New', 'Нова'],
  ['analytics.showAll', 'Show all ({n})', 'Показати всі ({n})'],
  ['analytics.showLess', 'Show less', 'Згорнути'],
  ['analytics.pace.title', 'Spending pace', 'Темп витрат'],
  ['analytics.pace.lessByDay', '{a} less than by this day in {p}', 'На {a} менше, ніж на цей день у {p}'],
  ['analytics.pace.moreByDay', '{a} more than by this day in {p}', 'На {a} більше, ніж на цей день у {p}'],
  ['analytics.pace.sameByDay', 'Same as by this day in {p}', 'Стільки ж, як на цей день у {p}'],
  ['analytics.pace.less', '{a} less than in {p}', 'На {a} менше, ніж у {p}'],
  ['analytics.pace.more', '{a} more than in {p}', 'На {a} більше, ніж у {p}'],
  ['analytics.pace.same', 'Same as in {p}', 'Стільки ж, як у {p}'],
  ['analytics.pace.noPrevious', 'No {p} data to compare with yet', 'Ще немає даних за {p} для порівняння'],
  ['analytics.noSpending', 'No spending in this period', 'У цьому періоді витрат немає'],
  ['analytics.monthly.title', 'Income vs spending', 'Доходи й витрати'],
  ['analytics.monthly.last12', 'Last 12 months', 'Останні 12 місяців'],
  ['analytics.monthly.avgSpending', 'Avg spending', 'Середні витрати'],
  ['analytics.monthly.avgLater', 'The average line appears after 3 full months', 'Лінія середнього з’явиться після 3 повних місяців'],
  ['analytics.budget.title', 'Budget history', 'Історія бюджетів'],
  ['analytics.budget.under', 'Under limit', 'У межах ліміту'],
  ['analytics.budget.over', 'Over limit', 'Понад ліміт'],
  ['analytics.budget.inProgress', 'In progress', 'Триває'],
  ['analytics.budget.note', 'Past months are compared with today’s limits.', 'Минулі місяці порівнюються з поточними лімітами.'],
  ['analytics.budget.ofLimit', '{spent} of {limit}', '{spent} з {limit}'],
  ['analytics.budget.overBy', '{a} over', 'на {a} більше'],
  ['analytics.budget.left', '{a} left', 'залишилось {a}'],
  ['analytics.largest', 'Largest expenses', 'Найбільші витрати'],
  ['analytics.members.title', 'Members', 'Учасники'],
  ['analytics.members.expenses', 'Expenses', 'Витрати'],
  ['analytics.members.income', 'Income', 'Доходи'],
  ['analytics.detail.avgPerMonth', 'Average per month', 'У середньому за місяць'],
  ['analytics.detail.thisVsAvg', 'This period vs average', 'Цей період і середнє'],
  ['analytics.detail.ofAvg', '{p}% of your monthly average', '{p}% від вашого середнього за місяць'],
  ['analytics.detail.avgLabel', 'avg {a}', 'сер. {a}'],
  ['analytics.detail.topDescriptions', 'Top descriptions', 'Найчастіші описи'],
  ['analytics.detail.largestEntries', 'Largest entries', 'Найбільші записи'],
  ['analytics.detail.noDescription', 'No description', 'Без опису'],
  ['analytics.detail.times', '{n}×', '{n}×'],
  ['analytics.detail.seeAll', 'See all transactions', 'Переглянути всі транзакції'],
  ['analytics.detail.close', 'Close', 'Закрити'],
  ['analytics.empty.title', 'Nothing recorded in {p}', 'У {p} нічого не записано'],
  ['analytics.empty.body', 'Pick another period, or add an entry for these dates.', 'Оберіть інший період або додайте запис за ці дати.'],
  ['analytics.empty.goNow', 'Go to this month', 'До цього місяця'],
  ['analytics.loading', 'Loading analytics', 'Завантаження аналітики'],
  ['transactions.clearFilter', 'Clear filter', 'Скинути фільтр'],
]

// Placeholder values that make every row's text differ from its template.
const PARAMS = {
  p: 'P',
  a: 'A',
  n: 'N',
  range: 'R',
  spent: 'S',
  limit: 'L',
}

describe('analytics copy: English', () => {
  it.each(COPY)('%s', (key, enText) => {
    expect(translate('en', key)).toBe(enText)
  })

  it('fills the placeholders', () => {
    expect(translate('en', 'analytics.vs', { p: '1–4 Nov' })).toBe('vs 1–4 Nov')
    expect(translate('en', 'analytics.noDataFor', { p: 'November' })).toBe('No data for November')
    expect(translate('en', 'analytics.saved', { p: 65 })).toBe('Saved 65%')
    expect(translate('en', 'analytics.pace.lessByDay', { a: '2,490 UAH', p: 'November' })).toBe(
      '2,490 UAH less than by this day in November',
    )
  })
})

describe('analytics copy: Ukrainian', () => {
  it.each(COPY)('%s', (key, _en, ukText) => {
    expect(translate('uk', key)).toBe(ukText)
  })

  it('every Ukrainian text really differs from the English one (no fallback)', () => {
    for (const [key, enText, ukText] of COPY) {
      if (enText === ukText) continue
      expect(translate('uk', key, PARAMS), key).not.toBe(translate('en', key, PARAMS))
    }
  })

  it('the canvas sentences read right once filled', () => {
    expect(
      translate('uk', 'analytics.pace.lessByDay', { a: '2 490 грн', p: 'листопаді' }),
    ).toBe('На 2 490 грн менше, ніж на цей день у листопаді')
    expect(translate('uk', 'analytics.pace.noPrevious', { p: 'листопад' })).toBe(
      'Ще немає даних за листопад для порівняння',
    )
    expect(translate('uk', 'analytics.empty.title', { p: 'жовтні 2026' })).toBe(
      'У жовтні 2026 нічого не записано',
    )
  })
})

describe('analytics plurals', () => {
  it('overMonths in English: one and other', () => {
    expect(translatePlural('en', 'analytics.monthly.overMonths', 1, { k: 1, n: 1 })).toBe(
      'Spent more than earned in 1 of 1 full month',
    )
    expect(translatePlural('en', 'analytics.monthly.overMonths', 11, { k: 4, n: 11 })).toBe(
      'Spent more than earned in 4 of 11 full months',
    )
    expect(translatePlural('en', 'analytics.monthly.overMonths', 3, { k: 0, n: 3 })).toBe(
      'Spent more than earned in 0 of 3 full months',
    )
  })

  it('overMonths in Ukrainian: one, few/many/other', () => {
    expect(translatePlural('uk', 'analytics.monthly.overMonths', 1, { k: 1, n: 1 })).toBe(
      'Витрати перевищили доходи у 1 з 1 повного місяця',
    )
    expect(translatePlural('uk', 'analytics.monthly.overMonths', 21, { k: 2, n: 21 })).toBe(
      'Витрати перевищили доходи у 2 з 21 повного місяця',
    )
    expect(translatePlural('uk', 'analytics.monthly.overMonths', 5, { k: 3, n: 5 })).toBe(
      'Витрати перевищили доходи у 3 з 5 повних місяців',
    )
    expect(translatePlural('uk', 'analytics.monthly.overMonths', 3, { k: 1, n: 3 })).toBe(
      'Витрати перевищили доходи у 1 з 3 повних місяців',
    )
    expect(translatePlural('uk', 'analytics.monthly.overMonths', 11, { k: 4, n: 11 })).toBe(
      'Витрати перевищили доходи у 4 з 11 повних місяців',
    )
  })

  it('daysSoFar in English: one and other', () => {
    expect(translatePlural('en', 'analytics.detail.daysSoFar', 1, { d: 1, n: 1 })).toBe(
      '1 of 1 day so far',
    )
    expect(translatePlural('en', 'analytics.detail.daysSoFar', 31, { d: 4, n: 31 })).toBe(
      '4 of 31 days so far',
    )
  })

  it('daysSoFar in Ukrainian: 21 and 31 take the "one" form, 30 and 22 the other', () => {
    expect(translatePlural('uk', 'analytics.detail.daysSoFar', 31, { d: 4, n: 31 })).toBe(
      'Минуло 4 з 31 дня',
    )
    expect(translatePlural('uk', 'analytics.detail.daysSoFar', 21, { d: 4, n: 21 })).toBe(
      'Минуло 4 з 21 дня',
    )
    expect(translatePlural('uk', 'analytics.detail.daysSoFar', 30, { d: 4, n: 30 })).toBe(
      'Минуло 4 з 30 днів',
    )
    expect(translatePlural('uk', 'analytics.detail.daysSoFar', 28, { d: 4, n: 28 })).toBe(
      'Минуло 4 з 28 днів',
    )
  })
})

describe('analytics catalog shape', () => {
  const analyticsKeys = (catalog: object) =>
    catalogKeys(catalog).filter((k) => k.startsWith('analytics.'))

  it('en and uk have exactly the same analytics keys', () => {
    expect(analyticsKeys(uk)).toEqual(analyticsKeys(en))
  })

  it('keeps the keys that stay', () => {
    const keys = analyticsKeys(en)
    for (const key of [
      'analytics.spent',
      'analytics.title',
      'analytics.other',
      'analytics.filters.from',
      'analytics.filters.to',
      'analytics.filters.bothDates',
      'analytics.filters.invalidDates',
      'analytics.filters.startAfterEnd',
      'analytics.filters.endInFuture',
    ]) {
      expect(keys, key).toContain(key)
    }
  })

  it('the old copy keys are gone from both catalogs', () => {
    const removed = [
      'analytics.totalSpent',
      'analytics.totalIncome',
      'analytics.byCategory',
      'analytics.spendingByCategory',
      'analytics.incomeSources',
      'analytics.incomeByCategory',
      'analytics.noIncome',
      'analytics.overTime',
      'analytics.budgetVsActual',
      'analytics.actual',
      'analytics.noBudgetData',
      'analytics.noData',
      'analytics.noDataForPeriod',
      'analytics.spentThisMonth',
      'analytics.filters.showing',
      'analytics.filters.presetDays',
      // "budget" used to be a string; it is now a group of keys.
      'analytics.budget',
    ]
    for (const catalog of [en, uk]) {
      const keys = catalogKeys(catalog)
      for (const key of removed) {
        expect(keys, key).not.toContain(key)
      }
    }
  })

  it('analytics.budget is now a group', () => {
    expect(typeof (en.analytics as Record<string, unknown>).budget).toBe('object')
  })

  it('the Ukrainian plural nodes have the four forms the language needs', () => {
    const node = (key: string) =>
      key.split('.').reduce<unknown>((acc, part) => (acc as Record<string, unknown>)[part], uk)
    for (const key of ['analytics.monthly.overMonths', 'analytics.detail.daysSoFar']) {
      expect(Object.keys(node(key) as object).sort(), key).toEqual(['few', 'many', 'one', 'other'])
    }
    for (const key of ['analytics.monthly.overMonths', 'analytics.detail.daysSoFar']) {
      expect(Object.keys(
        key.split('.').reduce<unknown>((acc, part) => (acc as Record<string, unknown>)[part], en) as object,
      ).sort(), key).toEqual(['one', 'other'])
    }
  })
})
