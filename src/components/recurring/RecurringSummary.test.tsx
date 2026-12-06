// No CONTRACT_GAPs: RecurringSummary props and testids are specified in the
// Interface Contract (component: RecurringSummary). "—" is U+2014. Expected
// texts are built with the same helpers the component uses (formatNextDate,
// formatRecurringAmount, formatMoney, plural/translate with the catalog keys
// named in plan section 3).

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Category, RecurringItem } from '@/lib/domain'
import type { RecurringSummaryProps } from '@/components/recurring/RecurringSummary'
import { plural, setLang, translate } from '@/i18n/core'
import { I18nProvider } from '@/i18n/react'
import { formatMoney } from '@/lib/money'
import { formatRecurringAmount } from '@/lib/recurrence'
import { formatNextDate } from '@/lib/recurringList'
import { RecurringSummary } from '@/components/recurring/RecurringSummary'

const TODAY = '2026-12-06'
const DASH = '—'

function make(overrides: Partial<RecurringItem> & { id: string }): RecurringItem {
  return {
    kind: 'expense',
    amount: 419,
    currency: 'UAH',
    categoryId: 'c1',
    description: 'Netflix',
    frequency: { unit: 'month', interval: 1 },
    startDate: '2026-12-10',
    end: { type: 'never' },
    mode: 'auto',
    paused: false,
    handledThrough: null,
    handledAhead: [],
    occurrenceCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const FOOD: Category = { id: 'c1', name: 'Food', icon: '🍔' }

function props(overrides: Partial<RecurringSummaryProps> = {}): RecurringSummaryProps {
  return {
    isLoading: false,
    today: TODAY,
    next: { item: make({ id: 'n1' }), date: '2026-12-10' },
    nextCategory: FOOD,
    mainCurrency: 'UAH',
    mainTotals: [
      { kind: 'expense', total: 533.33, approximate: false },
      { kind: 'income', total: 2000, approximate: false },
    ],
    totals: [],
    ratesUnavailable: false,
    activeCounts: { expense: 3, income: 1 },
    ...overrides,
  }
}

function renderSummary(overrides: Partial<RecurringSummaryProps> = {}) {
  return render(<RecurringSummary {...props(overrides)} />)
}

const text = (id: string) => screen.getByTestId(id).textContent

beforeEach(() => {
  setLang('en', { persist: false })
})

afterEach(() => {
  cleanup()
  setLang('en', { persist: false })
})

describe('RecurringSummary: card', () => {
  it('is a labelled region holding the three cells', () => {
    renderSummary()

    const root = screen.getByTestId('recurring-summary')
    expect(root.getAttribute('role')).toBe('region')
    expect(root.getAttribute('aria-label')).toBe(
      translate('en', 'recurring.summary.label'),
    )
    for (const id of [
      'recurring-summary-next',
      'recurring-summary-expense',
      'recurring-summary-income',
    ]) {
      expect(root.contains(screen.getByTestId(id)), id).toBe(true)
    }
  })

  it('renders each testid once', () => {
    renderSummary()

    for (const id of [
      'recurring-summary',
      'recurring-summary-next',
      'recurring-summary-next-main',
      'recurring-summary-next-sub',
      'recurring-summary-expense',
      'recurring-summary-expense-total',
      'recurring-summary-expense-count',
      'recurring-summary-income',
      'recurring-summary-income-total',
      'recurring-summary-income-count',
    ]) {
      expect(screen.getAllByTestId(id), id).toHaveLength(1)
    }
  })
})

describe('RecurringSummary: next payment', () => {
  it('shows date and amount on the main line and name and distance on the sub-line', () => {
    renderSummary()

    expect(text('recurring-summary-next-main')).toBe(
      `${formatNextDate('2026-12-10', TODAY, 'en')} · ${formatRecurringAmount(419, 'UAH')}`,
    )
    expect(text('recurring-summary-next-main')).toContain('10 Dec')
    expect(text('recurring-summary-next-sub')).toBe(
      `Netflix · ${plural('recurring.summary.inDays', 4)}`,
    )
  })

  it('a different next payment gives different lines, in its own currency', () => {
    renderSummary({
      next: {
        item: make({ id: 'n2', description: 'Domain', amount: 12, currency: 'USD' }),
        date: '2027-03-03',
      },
    })

    expect(text('recurring-summary-next-main')).toBe(
      `${formatNextDate('2027-03-03', TODAY, 'en')} · ${formatRecurringAmount(12, 'USD')}`,
    )
    expect(text('recurring-summary-next-main')).toContain('3 Mar 2027')
    expect(text('recurring-summary-next-sub')).toContain('Domain')
    expect(text('recurring-summary-next-sub')).toContain(
      plural('recurring.summary.inDays', 87),
    )
  })

  it('says "today" for a payment due today', () => {
    renderSummary({
      next: { item: make({ id: 'n1' }), date: TODAY },
    })

    expect(text('recurring-summary-next-sub')).toBe(
      `Netflix · ${translate('en', 'recurring.summary.today')}`,
    )
  })

  it('says "tomorrow" for a payment due tomorrow', () => {
    renderSummary({
      next: { item: make({ id: 'n1' }), date: '2026-12-07' },
    })

    expect(text('recurring-summary-next-sub')).toBe(
      `Netflix · ${translate('en', 'recurring.summary.tomorrow')}`,
    )
    expect(text('recurring-summary-next-sub')).not.toBe(
      `Netflix · ${translate('en', 'recurring.summary.today')}`,
    )
  })

  it('uses the plural form for the number of days', () => {
    renderSummary({
      next: { item: make({ id: 'n1' }), date: '2026-12-08' },
    })

    expect(text('recurring-summary-next-sub')).toContain(
      plural('recurring.summary.inDays', 2),
    )
    expect(text('recurring-summary-next-sub')).not.toContain(
      plural('recurring.summary.inDays', 4),
    )
  })

  it('names the item by its category when it has no description', () => {
    renderSummary({
      next: { item: make({ id: 'n1', description: null }), date: '2026-12-10' },
      nextCategory: FOOD,
    })

    expect(text('recurring-summary-next-sub')).toContain('Food')
    expect(text('recurring-summary-next-sub')).not.toContain('Netflix')
  })

  it('names the item "Unknown category" when it has neither', () => {
    renderSummary({
      next: { item: make({ id: 'n1', description: null }), date: '2026-12-10' },
      nextCategory: undefined,
    })

    expect(text('recurring-summary-next-sub')).toContain(
      translate('en', 'recurring.unknownCategory'),
    )
  })

  it('without a candidate shows a dash and "No upcoming payments"', () => {
    renderSummary({ next: null, nextCategory: undefined })

    expect(text('recurring-summary-next-main')).toBe(DASH)
    expect(text('recurring-summary-next-sub')).toBe(
      translate('en', 'recurring.summary.noUpcoming'),
    )
    expect(text('recurring-summary-next-sub')).toContain('No upcoming payments')
  })

  it('while loading shows a dash and an empty sub-line even when a candidate is passed', () => {
    renderSummary({ isLoading: true })

    expect(text('recurring-summary-next-main')).toBe(DASH)
    expect(text('recurring-summary-next-sub').trim()).toBe('')
  })
})

describe('RecurringSummary: monthly totals in the main currency', () => {
  it('shows one exact total per kind', () => {
    renderSummary()

    expect(text('recurring-summary-expense-total')).toBe(formatMoney(533.33, 'UAH'))
    expect(text('recurring-summary-income-total')).toBe(formatMoney(2000, 'UAH'))
    expect(text('recurring-summary-expense-total')).not.toContain('≈')
  })

  it('puts ≈ before an approximate total only', () => {
    renderSummary({
      mainTotals: [
        { kind: 'expense', total: 4671, approximate: true },
        { kind: 'income', total: 2000, approximate: false },
      ],
    })

    expect(text('recurring-summary-expense-total')).toBe(
      `≈ ${formatMoney(4671, 'UAH')}`,
    )
    expect(text('recurring-summary-income-total')).toBe(formatMoney(2000, 'UAH'))
  })

  it('formats the total in the main currency', () => {
    renderSummary({
      mainCurrency: 'EUR',
      mainTotals: [{ kind: 'expense', total: 90, approximate: false }],
    })

    expect(text('recurring-summary-expense-total')).toBe(formatMoney(90, 'EUR'))
  })

  it('shows a dash for a kind without an entry', () => {
    renderSummary({
      mainTotals: [{ kind: 'expense', total: 100, approximate: false }],
    })

    expect(text('recurring-summary-expense-total')).toBe(formatMoney(100, 'UAH'))
    expect(text('recurring-summary-income-total')).toBe(DASH)
  })

  it('colours the income total green and not the expense total', () => {
    renderSummary()

    expect(screen.getByTestId('recurring-summary-income-total').className).toContain(
      'text-emerald-600',
    )
    expect(
      screen.getByTestId('recurring-summary-expense-total').className,
    ).not.toContain('text-emerald-600')
  })

  it('shows dashes while loading, even when totals are passed', () => {
    renderSummary({ isLoading: true })

    expect(text('recurring-summary-expense-total')).toBe(DASH)
    expect(text('recurring-summary-income-total')).toBe(DASH)
  })
})

describe('RecurringSummary: per-currency fallback', () => {
  const totals: RecurringSummaryProps['totals'] = [
    { kind: 'expense', currency: 'UAH', total: 533.33 },
    { kind: 'expense', currency: 'USD', total: 100 },
    { kind: 'income', currency: 'EUR', total: 2000 },
  ]

  it('lists the per-currency totals of each kind joined with " + "', () => {
    renderSummary({ mainTotals: null, totals })

    expect(text('recurring-summary-expense-total')).toBe(
      `${formatRecurringAmount(533.33, 'UAH')} + ${formatRecurringAmount(100, 'USD')}`,
    )
    expect(text('recurring-summary-income-total')).toBe(
      formatRecurringAmount(2000, 'EUR'),
    )
  })

  it('shows a dash for a kind without rows', () => {
    renderSummary({
      mainTotals: null,
      totals: [{ kind: 'expense', currency: 'UAH', total: 50 }],
    })

    expect(text('recurring-summary-expense-total')).toBe(
      formatRecurringAmount(50, 'UAH'),
    )
    expect(text('recurring-summary-income-total')).toBe(DASH)
  })

  it('shows dashes for no rows at all', () => {
    renderSummary({ mainTotals: null, totals: [] })

    expect(text('recurring-summary-expense-total')).toBe(DASH)
    expect(text('recurring-summary-income-total')).toBe(DASH)
  })

  it('ignores the rows when a main-currency total exists', () => {
    renderSummary({ totals })

    expect(text('recurring-summary-expense-total')).not.toContain(' + ')
  })
})

describe('RecurringSummary: active counts', () => {
  it('shows the count of each kind with the plural form', () => {
    renderSummary({ activeCounts: { expense: 3, income: 1 } })

    expect(text('recurring-summary-expense-count')).toBe(
      plural('recurring.summary.active', 3),
    )
    expect(text('recurring-summary-income-count')).toBe(
      plural('recurring.summary.active', 1),
    )
    expect(text('recurring-summary-expense-count')).not.toBe(
      text('recurring-summary-income-count'),
    )
  })

  it('shows "0 active" and keeps it next to a dash', () => {
    renderSummary({
      mainTotals: [],
      activeCounts: { expense: 0, income: 0 },
    })

    expect(text('recurring-summary-expense-total')).toBe(DASH)
    expect(text('recurring-summary-expense-count')).toBe(
      plural('recurring.summary.active', 0),
    )
    expect(text('recurring-summary-income-count')).toBe(
      plural('recurring.summary.active', 0),
    )
  })

  it('is empty while loading', () => {
    renderSummary({ isLoading: true })

    expect(text('recurring-summary-expense-count').trim()).toBe('')
    expect(text('recurring-summary-income-count').trim()).toBe('')
  })
})

describe('RecurringSummary: exchange rates note', () => {
  it('shows the note when ratesUnavailable is true', () => {
    renderSummary({ ratesUnavailable: true, mainTotals: null })

    expect(text('recurring-rates-unavailable')).toBe(
      translate('en', 'recurring.ratesUnavailable'),
    )
    expect(text('recurring-rates-unavailable')).toContain('Exchange rates unavailable')
  })

  it('shows nothing when ratesUnavailable is false', () => {
    renderSummary({ ratesUnavailable: false, mainTotals: null })

    expect(screen.queryByTestId('recurring-rates-unavailable')).toBeNull()
  })
})

describe('RecurringSummary in Ukrainian', () => {
  beforeEach(() => {
    setLang('uk', { persist: false })
  })

  function renderUk(overrides: Partial<RecurringSummaryProps> = {}) {
    return render(
      <I18nProvider initialLang="uk">
        <RecurringSummary {...props(overrides)} />
      </I18nProvider>,
    )
  }

  it('writes the date, amount and distance in Ukrainian', () => {
    renderUk({ next: { item: make({ id: 'n1' }), date: '2026-12-10' } })

    expect(text('recurring-summary-next-main')).toBe(
      `${formatNextDate('2026-12-10', TODAY, 'uk')} · ${formatRecurringAmount(419, 'UAH')}`,
    )
    expect(text('recurring-summary-next-main')).toContain('грн')
    expect(text('recurring-summary-next-sub')).toBe(
      `Netflix · ${plural('recurring.summary.inDays', 4)}`,
    )
    expect(text('recurring-summary-next-sub')).toMatch(/[Ѐ-ӿ]/)
  })

  it('picks the Ukrainian plural form from the count', () => {
    renderUk({ activeCounts: { expense: 2, income: 5 } })

    expect(text('recurring-summary-expense-count')).toBe(
      plural('recurring.summary.active', 2),
    )
    expect(text('recurring-summary-income-count')).toBe(
      plural('recurring.summary.active', 5),
    )
    expect(text('recurring-summary-expense-count')).not.toBe(
      text('recurring-summary-income-count'),
    )
  })

  it('says there are no upcoming payments in Ukrainian', () => {
    renderUk({ next: null, nextCategory: undefined })

    expect(text('recurring-summary-next-sub')).toBe(
      translate('uk', 'recurring.summary.noUpcoming'),
    )
    expect(text('recurring-summary-next-sub')).not.toContain('No upcoming payments')
  })
})
