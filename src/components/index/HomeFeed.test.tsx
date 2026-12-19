// CONTRACT_GAP: the category name and icon of a row come from the entry's
//   embedded `category` (HomeFeed has no categories prop); the contract does not
//   say so, it is the same shape RecentActivityList read.
// CONTRACT_GAP: whether "All transactions" is also shown next to the empty card
//   is not specified; it is not asserted for the empty state.
//
// HomeFeed renders a TanStack Link, so Link is a plain anchor (as in
// index.test.tsx). The time and day texts are built with the format helpers,
// and "now" is passed in explicitly.
// Mobile-layout run: the last describe block asserts the row layout through
// class tokens and the converted-amount split (jsdom has no layout).

import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

import type { RecentItem } from '@/lib/dashboardSummary'
import type { Category, Expense, IncomeEntry } from '@/lib/domain'
import { setLang, translate } from '@/i18n/core'
import {
  formatAmount,
  formatDay,
  formatDayWithWeekday,
  formatMoney,
  formatTime,
} from '@/i18n/format'
import { HomeFeed } from '@/components/index/HomeFeed'

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    children,
    ...rest
  }: {
    to: string
    children?: ReactNode
    [key: string]: unknown
  }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}))

const NOW = new Date(2026, 11, 4, 12, 0, 0)
const at = (month: number, day: number, hour = 12, minute = 0) =>
  new Date(2026, month, day, hour, minute, 0).toISOString()

const FOOD: Category = { id: 'c1', name: 'Food', icon: '🍔' }
const SALARY: Category = { id: 'ic1', name: 'Salary', icon: '💼' }

function exp(overrides: Partial<Expense> & { id: string }): RecentItem {
  const expense: Expense = {
    amount: 10,
    currency: 'UAH',
    categoryId: 'c1',
    category: FOOD,
    createdAt: at(11, 4),
    ...overrides,
  }
  return { ...expense, kind: 'expense' }
}

function inc(overrides: Partial<IncomeEntry> & { id: string }): RecentItem {
  const entry: IncomeEntry = {
    categoryId: 'ic1',
    category: SALARY,
    amount: 100,
    currency: 'UAH',
    createdAt: at(11, 4),
    ...overrides,
  }
  return { ...entry, kind: 'income' }
}

function renderFeed(
  items: Array<RecentItem>,
  variant: 'grouped' | 'list' = 'grouped',
) {
  return render(<HomeFeed variant={variant} items={items} mainCurrency="UAH" now={NOW} />)
}

const money = (n: number) => formatMoney(n, 'UAH', 'en')

beforeEach(() => {
  setLang('en', { persist: false })
})

afterEach(() => {
  cleanup()
  setLang('en', { persist: false })
})

describe('HomeFeed grouped', () => {
  const items = [
    exp({ id: 'a', amount: 30, createdAt: at(11, 4, 14, 5) }),
    inc({ id: 'b', amount: 5000, createdAt: at(11, 4, 9, 30) }),
    exp({ id: 'c', amount: 12.5, createdAt: at(11, 3, 20, 15) }),
    inc({ id: 'd', amount: 700, createdAt: at(11, 1, 10, 0) }),
    exp({ id: 'e', amount: 8, createdAt: at(11, 1, 8, 0) }),
  ]

  it('groups the rows by local day, newest first, with data-day', () => {
    renderFeed(items)

    const days = screen.getAllByTestId('home-feed-day')
    expect(days.map((d) => d.getAttribute('data-day'))).toEqual([
      '2026-12-04',
      '2026-12-03',
      '2026-12-01',
    ])
    expect(within(days[0]).getAllByTestId('home-feed-row')).toHaveLength(2)
    expect(within(days[1]).getAllByTestId('home-feed-row')).toHaveLength(1)
    expect(within(days[2]).getAllByTestId('home-feed-row')).toHaveLength(2)
  })

  it('labels the days Today, Yesterday and a weekday date', () => {
    renderFeed(items)

    const labels = screen.getAllByTestId('home-feed-day-label').map((l) => l.textContent)
    expect(labels).toEqual([
      translate('en', 'dashboard.today'),
      translate('en', 'dashboard.yesterday'),
      formatDayWithWeekday('2026-12-01', 'en'),
    ])
  })

  it('shows the expense total of a day, never counting income, and none for an income-only day', () => {
    renderFeed([
      exp({ id: 'a', amount: 30, createdAt: at(11, 4, 14) }),
      exp({ id: 'a2', amount: 12, createdAt: at(11, 4, 13) }),
      inc({ id: 'b', amount: 5000, createdAt: at(11, 4, 9) }),
      inc({ id: 'd', amount: 700, createdAt: at(11, 2, 10) }),
    ])

    const days = screen.getAllByTestId('home-feed-day')
    expect(within(days[0]).getByTestId('home-feed-day-total').textContent).toBe(money(42))
    expect(within(days[1]).queryByTestId('home-feed-day-total')).toBeNull()
  })

  it('totals follow the data: another set gives another total', () => {
    renderFeed([exp({ id: 'a', amount: 99, createdAt: at(11, 4, 14) })])

    expect(screen.getByTestId('home-feed-day-total').textContent).toBe(money(99))
    expect(screen.getByTestId('home-feed-day-total').textContent).not.toBe(money(42))
  })

  it('a row shows the category icon and name, the time and the signed amount', () => {
    renderFeed([exp({ id: 'a', amount: 30, createdAt: at(11, 4, 14, 5) })])

    const row = screen.getByTestId('home-feed-row')
    expect(row.getAttribute('data-kind')).toBe('expense')
    expect(row.textContent).toContain('🍔')
    expect(row.textContent).toContain('Food')
    expect(within(row).getByTestId('home-feed-row-time').textContent).toBe(
      formatTime(at(11, 4, 14, 5), 'en'),
    )
    const amount = within(row).getByTestId('home-feed-row-amount').textContent
    expect(amount.trim().startsWith('-')).toBe(true)
    expect(amount).toContain(money(30))
  })

  it('shows two rows at two times with two different times', () => {
    renderFeed([
      exp({ id: 'a', createdAt: at(11, 4, 14, 5) }),
      exp({ id: 'b', createdAt: at(11, 4, 9, 30) }),
    ])

    const times = screen.getAllByTestId('home-feed-row-time').map((t) => t.textContent)
    expect(times).toEqual([formatTime(at(11, 4, 14, 5), 'en'), formatTime(at(11, 4, 9, 30), 'en')])
    expect(times[0]).not.toBe(times[1])
  })

  it('an income row has a plus sign and the income colour; an expense row does not', () => {
    renderFeed([
      inc({ id: 'i', amount: 5000, createdAt: at(11, 4, 15) }),
      exp({ id: 'e', amount: 30, createdAt: at(11, 4, 14) }),
    ])

    const [incomeRow, expenseRow] = screen.getAllByTestId('home-feed-row')
    expect(incomeRow.getAttribute('data-kind')).toBe('income')
    const incomeAmount = within(incomeRow).getByTestId('home-feed-row-amount')
    expect(incomeAmount.textContent.trim().startsWith('+')).toBe(true)
    expect(incomeAmount.textContent).toContain(money(5000))
    expect(incomeAmount.outerHTML).toContain('text-emerald-600')
    expect(incomeRow.textContent).toContain('Salary')
    expect(incomeRow.textContent).toContain('💼')

    const expenseAmount = within(expenseRow).getByTestId('home-feed-row-amount')
    expect(expenseAmount.outerHTML).not.toContain('text-emerald')
  })

  it('falls back to Uncategorized with a tag icon for an expense without a category', () => {
    renderFeed([exp({ id: 'e', category: undefined, categoryId: 'gone' })])

    const row = screen.getByTestId('home-feed-row')
    expect(row.textContent).toContain(translate('en', 'common.uncategorized'))
    expect(row.textContent).toContain('🏷️')
  })

  it('falls back to the source text and a money-bag icon for income without a category', () => {
    renderFeed([inc({ id: 'i', category: undefined, categoryId: 'gone', source: 'Gift' })])

    const row = screen.getByTestId('home-feed-row')
    expect(row.textContent).toContain('Gift')
    expect(row.textContent).toContain('💰')
  })

  it('shows at most 10 entries, in the given order', () => {
    const many = Array.from({ length: 13 }, (_, i) =>
      exp({ id: `x${i}`, amount: i + 1, createdAt: at(11, 4, 20 - i, 0) }),
    )

    renderFeed(many)

    expect(screen.getAllByTestId('home-feed-row')).toHaveLength(10)
    expect(screen.getAllByTestId('home-feed-row')[0].textContent).toContain(money(1))
    expect(screen.getAllByTestId('home-feed-row')[9].textContent).toContain(money(10))
  })

  it('shows all entries when there are fewer than 10', () => {
    renderFeed(
      Array.from({ length: 4 }, (_, i) => exp({ id: `x${i}`, createdAt: at(11, 4, 20 - i) })),
    )

    expect(screen.getAllByTestId('home-feed-row')).toHaveLength(4)
  })

  it('links to /transactions with "All transactions"', () => {
    renderFeed(items)

    const link = screen.getByTestId('home-feed-all')
    expect(link.getAttribute('href')).toBe('/transactions')
    expect(link.textContent).toBe(translate('en', 'dashboard.allTransactions'))
  })

  it('uses the real clock when "now" is not passed', () => {
    render(
      <HomeFeed
        variant="grouped"
        items={[exp({ id: 'now', createdAt: new Date().toISOString() })]}
        mainCurrency="UAH"
      />,
    )

    expect(screen.getByTestId('home-feed-day-label').textContent).toBe(
      translate('en', 'dashboard.today'),
    )
  })

  it('writes the labels in Ukrainian when the language is Ukrainian', () => {
    setLang('uk', { persist: false })

    renderFeed(items)

    const labels = screen.getAllByTestId('home-feed-day-label').map((l) => l.textContent)
    expect(labels[0]).toBe('Сьогодні')
    expect(labels[1]).toBe('Вчора')
    expect(screen.getByTestId('home-feed-all').textContent).toBe('Усі операції')
  })
})

describe('HomeFeed list', () => {
  it('has the Recent activity heading and no day groups', () => {
    renderFeed(
      [exp({ id: 'a', createdAt: at(11, 4, 14) }), exp({ id: 'b', createdAt: at(11, 3, 14) })],
      'list',
    )

    expect(screen.getByTestId('home-feed').textContent).toContain(
      translate('en', 'dashboard.recentActivity'),
    )
    expect(screen.queryAllByTestId('home-feed-day')).toHaveLength(0)
    expect(screen.queryAllByTestId('home-feed-day-label')).toHaveLength(0)
    expect(screen.queryAllByTestId('home-feed-day-total')).toHaveLength(0)
    expect(screen.getAllByTestId('home-feed-row')).toHaveLength(2)
  })

  it('shows the day and the time on each row', () => {
    renderFeed([exp({ id: 'a', createdAt: at(11, 3, 14, 5) })], 'list')

    expect(screen.getByTestId('home-feed-row-time').textContent).toBe(
      `${formatDay(at(11, 3, 14, 5), 'en')} • ${formatTime(at(11, 3, 14, 5), 'en')}`,
    )
  })

  it('shows at most 6 entries, in the given order', () => {
    const many = Array.from({ length: 9 }, (_, i) =>
      exp({ id: `x${i}`, amount: i + 1, createdAt: at(11, 4, 20 - i, 0) }),
    )

    renderFeed(many, 'list')

    expect(screen.getAllByTestId('home-feed-row')).toHaveLength(6)
    expect(screen.getAllByTestId('home-feed-row')[0].textContent).toContain(money(1))
    expect(screen.getAllByTestId('home-feed-row')[5].textContent).toContain(money(6))
  })

  it('signs and colours the amounts like the grouped feed', () => {
    renderFeed(
      [inc({ id: 'i', amount: 500, createdAt: at(11, 4, 15) }), exp({ id: 'e', amount: 20, createdAt: at(11, 4, 14) })],
      'list',
    )

    const [incomeRow, expenseRow] = screen.getAllByTestId('home-feed-row')
    const incomeAmount = within(incomeRow).getByTestId('home-feed-row-amount')
    expect(incomeAmount.textContent.trim().startsWith('+')).toBe(true)
    expect(incomeAmount.outerHTML).toContain('text-emerald-600')
    const expenseAmount = within(expenseRow).getByTestId('home-feed-row-amount')
    expect(expenseAmount.textContent.trim().startsWith('-')).toBe(true)
    expect(expenseAmount.outerHTML).not.toContain('text-emerald')
  })

  it('links to /transactions with "All transactions"', () => {
    renderFeed([exp({ id: 'a' })], 'list')

    expect(screen.getByTestId('home-feed-all').getAttribute('href')).toBe('/transactions')
    expect(screen.getByTestId('home-feed-all').textContent).toBe('All transactions')
  })
})

describe.each(['grouped', 'list'] as const)('HomeFeed %s with no entries', (variant) => {
  it('shows the empty card in place of the rows', () => {
    renderFeed([], variant)

    expect(screen.getByTestId('home-feed-empty').textContent).toContain(
      translate('en', 'dashboard.noRecentActivity'),
    )
    expect(screen.queryAllByTestId('home-feed-row')).toHaveLength(0)
    expect(screen.queryAllByTestId('home-feed-day')).toHaveLength(0)
  })

  it('does not show the empty card when there is an entry', () => {
    renderFeed([exp({ id: 'a' })], variant)

    expect(screen.queryByTestId('home-feed-empty')).toBeNull()
  })
})

describe('HomeFeed row layout on phones', () => {
  const tokens = (el: Element) =>
    (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

  const BIG = exp({
    id: 'big',
    amount: 99999.99,
    currency: 'EUR',
    createdAt: at(11, 4, 14),
    conversion: {
      mainCurrency: 'UAH',
      rate: 45.1,
      mainAmount: 4509999.55,
      rateDate: '2026-12-04',
      source: 'nbu',
    },
  })

  it('the icon and name side keeps room for the name and shrinks only after the amount', () => {
    renderFeed([exp({ id: 'a' })])

    const main = screen.getByTestId('home-feed-row-main')
    for (const token of ['flex', 'min-w-[8rem]', 'shrink', 'items-center', 'gap-3']) {
      expect(tokens(main), token).toContain(token)
    }
    expect(main.textContent).toContain('Food')
    expect(main.textContent).toContain('🍔')
    expect(within(main).queryByTestId('home-feed-row-amount')).toBeNull()
  })

  it('the amount side gives way first', () => {
    renderFeed([exp({ id: 'a' })])

    const amount = screen.getByTestId('home-feed-row-amount')
    expect(tokens(amount)).toContain('shrink-[9999]')
    expect(tokens(amount)).not.toContain('shrink')
  })

  it('the name side comes before the amount side in the row', () => {
    renderFeed([exp({ id: 'a' })])

    expect(
      screen
        .getByTestId('home-feed-row-main')
        .compareDocumentPosition(screen.getByTestId('home-feed-row-amount')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('a converted row splits the typed part from the "≈ …" part', () => {
    renderFeed([BIG])

    const amount = screen.getByTestId('home-feed-row-amount')
    expect(within(amount).getByTestId('entry-amount').getAttribute('data-state')).toBe('converted')
    expect(within(amount).getByTestId('entry-amount-typed').textContent).toBe(
      `-${formatAmount(99999.99, 'en')} EUR`,
    )
    expect(within(amount).getByTestId('entry-amount-converted').textContent).toBe(
      `≈ ${formatAmount(4509999.55, 'en')} UAH`,
    )
    expect(amount.textContent).toBe(
      `-${formatAmount(99999.99, 'en')} EUR ≈ ${formatAmount(4509999.55, 'en')} UAH`,
    )
  })

  it('an income row splits the same way and keeps its plus sign', () => {
    renderFeed([
      inc({
        id: 'i',
        amount: 100,
        currency: 'USD',
        createdAt: at(11, 4, 15),
        conversion: {
          mainCurrency: 'UAH',
          rate: 41.5,
          mainAmount: 4150,
          rateDate: '2026-12-04',
          source: 'nbu',
        },
      }),
    ])

    const amount = screen.getByTestId('home-feed-row-amount')
    expect(within(amount).getByTestId('entry-amount-typed').textContent).toBe(
      `+${formatAmount(100, 'en')} USD`,
    )
    expect(within(amount).getByTestId('entry-amount-converted').textContent).toBe(
      `≈ ${formatAmount(4150, 'en')} UAH`,
    )
  })

  it('a row in the main currency has no "≈ …" part', () => {
    renderFeed([exp({ id: 'a', amount: 30 })])

    const amount = screen.getByTestId('home-feed-row-amount')
    expect(within(amount).queryByTestId('entry-amount-converted')).toBeNull()
    expect(amount.textContent).toContain(money(30))
  })

  it('the list variant uses the same row layout', () => {
    renderFeed([BIG], 'list')

    expect(tokens(screen.getByTestId('home-feed-row-main'))).toContain('min-w-[8rem]')
    expect(tokens(screen.getByTestId('home-feed-row-amount'))).toContain('shrink-[9999]')
    expect(screen.getByTestId('entry-amount-converted').textContent).toContain('≈')
  })
})
