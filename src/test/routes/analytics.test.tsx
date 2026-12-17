// CONTRACT_GAP: the skeleton cards of the loading block have no test id of their
//   own (only analytics-loading and analytics-loading-status), so the skeleton
//   count and the "first spans both columns" class are asserted on the
//   analytics-loading block's children.
// CONTRACT_GAP: the header row wrapper has no test id; its order is asserted
//   through the title, the period bar and the summary (document position).
//
// Rewrite of the Analytics route tests for the redesigned page. The page reads
// three space queries (mocked here on '@/lib/localDb': getAllExpenses,
// getAllIncome, getAllBudgets) and the currency settings (mocked
// getCurrencySettings). No router is mounted: Route.useSearch and
// Route.useNavigate are spied, and the router Link is a plain anchor that
// prints its `search` so link targets can be read. "Today" is fixed to
// 2026-12-04 with fake timers that only fake Date, so React Query keeps
// working. The UI language is pinned to English; amounts and sentences are
// built with the format helpers.
//
// Fixture (UAH): Dec 2 100 Food ('Lunch'), Dec 3 300 Taxi, Nov 2 250 Food,
// Nov 3 400 Taxi, Sep 15 500 Food; income 5000 on Dec 1 and 4000 on Nov 1.
// This month (1-4 Dec): spent 400, income 5000, net +4600, saved 92%, 100 a
// day. Previous (1-4 Nov): spent 650, income 4000, net 3350: changes -38%,
// +25%, +37%, -38%. First month is September, so Sep, Oct, Nov are the full
// months: the average spending is (500 + 0 + 650) / 3.
//
// "See all transactions" of a category detail now always goes to /transactions
// with a `type` (an income category used to link to /income). The pre-existing
// require-await lint warning of the last test is fixed without changing what
// it asserts.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type * as ReactRouter from '@tanstack/react-router'
import type * as AppSettings from '@/lib/appSettings'

import type { CurrencySettings } from '@/lib/appSettings'
import type { AnalyticsBudget } from '@/lib/analyticsModel'
import type { AnalyticsSearch } from '@/lib/analyticsPeriod'
import type { Category, Expense, IncomeEntry } from '@/lib/domain'
import type { Lang } from '@/i18n/lang'
import { setLang, translate } from '@/i18n/core'
import { formatMoney, formatShortMoney } from '@/i18n/format'
import { I18nProvider } from '@/i18n/react'
import { formatPeriodName, previousPeriod } from '@/lib/analyticsPeriod'
import { getCurrencySettings } from '@/lib/appSettings'
import { getAllBudgets, getAllExpenses, getAllIncome } from '@/lib/localDb'
import { Route } from '@/routes/analytics'

vi.mock('@/lib/localDb', () => ({
  getAllExpenses: vi.fn(),
  getAllIncome: vi.fn(),
  getAllBudgets: vi.fn(),
}))

vi.mock('@/lib/appSettings', async (importOriginal) => ({
  ...(await importOriginal<typeof AppSettings>()),
  getCurrencySettings: vi.fn(),
}))

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactRouter>()),
  Link: ({
    to,
    search,
    children,
    ...rest
  }: {
    to: string
    search?: Record<string, string>
    children?: ReactNode
  } & Record<string, unknown>) => (
    <a
      href={search === undefined ? to : `${to}?${new URLSearchParams(search).toString()}`}
      {...rest}
    >
      {children}
    </a>
  ),
}))

const TODAY = '2026-12-04'
const MINUS = '−'
const CYRILLIC = /[Ѐ-ӿ]/

const FOOD: Category = { id: 'c-food', name: 'Food', icon: '🍔' }
const TAXI: Category = { id: 'c-taxi', name: 'Taxi', icon: '🚕' }
const SALARY: Category = { id: 'ic-salary', name: 'Salary', icon: '💼' }

const money = (n: number) => formatMoney(n, 'UAH', 'en')
const short = (n: number) => formatShortMoney(n, 'UAH', 'en')

function at(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d, 12).toISOString()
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

function inc(id: string, date: string, amount: number, extra: Partial<IncomeEntry> = {}): IncomeEntry {
  return {
    id,
    amount,
    currency: 'UAH',
    categoryId: SALARY.id,
    category: SALARY,
    createdAt: at(date),
    ...extra,
  }
}

function budget(over: Partial<AnalyticsBudget> = {}): AnalyticsBudget {
  return {
    id: 'b-food',
    categoryId: FOOD.id,
    monthlyLimit: 1000,
    currency: 'UAH',
    categoryName: 'Food',
    categoryIcon: '🍔',
    ...over,
  }
}

const EXPENSES: Array<Expense> = [
  exp('e1', '2026-12-02', 100, FOOD, { description: 'Lunch' }),
  exp('e2', '2026-12-03', 300, TAXI),
  exp('n1', '2026-11-02', 250, FOOD),
  exp('n2', '2026-11-03', 400, TAXI),
  exp('s1', '2026-09-15', 500, FOOD),
]
const INCOME: Array<IncomeEntry> = [inc('i1', '2026-12-01', 5000), inc('i2', '2026-11-01', 4000)]

function setData(data: {
  expenses?: Array<Expense>
  income?: Array<IncomeEntry>
  budgets?: Array<AnalyticsBudget>
}) {
  vi.mocked(getAllExpenses).mockResolvedValue(data.expenses ?? EXPENSES)
  vi.mocked(getAllIncome).mockResolvedValue(data.income ?? INCOME)
  vi.mocked(getAllBudgets).mockResolvedValue(data.budgets ?? [])
}

function setSettings(settings: Partial<CurrencySettings> = {}) {
  vi.mocked(getCurrencySettings).mockResolvedValue({
    mainCurrency: 'UAH',
    fetchExchangeRates: true,
    ...settings,
  })
}

const navigate = vi.fn()
let currentSearch: AnalyticsSearch = {}

function renderPage(lang: Lang | null = null) {
  const Page = Route.options.component
  if (!Page) throw new Error('analytics route has no component')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const tree = () => (
    <QueryClientProvider client={client}>
      {lang === null ? (
        <Page />
      ) : (
        <I18nProvider initialLang={lang}>
          <Page />
        </I18nProvider>
      )}
    </QueryClientProvider>
  )
  const view = render(tree())
  return { ...view, rerenderPage: () => view.rerender(tree()) }
}

const text = (id: string) => screen.getByTestId(id).textContent
const classesOf = (el: Element) => el.className.split(/\s+/)
const rows = () => screen.getAllByTestId('analytics-category-row')
const follows = (a: Element, b: Element) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 4, 12))
  vi.resetAllMocks()
  setLang('en', { persist: false })
  currentSearch = {}
  vi.spyOn(Route, 'useSearch').mockImplementation(() => currentSearch)
  vi.spyOn(Route, 'useNavigate').mockReturnValue(navigate as never)
  setData({})
  setSettings()
  window.history.replaceState(null, '', '/')
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  setLang('en', { persist: false })
  window.history.replaceState(null, '', '/')
})

describe('analytics page: this month', () => {
  it('shows spent, income, net, the savings line and the daily average', async () => {
    renderPage()

    await screen.findByTestId('analytics-summary')
    expect(text('analytics-spent')).toContain(money(400))
    expect(text('analytics-income')).toContain(money(5000))
    expect(text('analytics-net')).toContain(`+${money(4600)}`)
    expect(text('analytics-savings')).toContain('Saved 92%')
    expect(text('analytics-avg-day')).toContain(money(100))
  })

  it('compares each figure with 1-4 November', async () => {
    renderPage()

    await screen.findByTestId('analytics-summary')
    expect(text('analytics-spent-change')).toContain(`${MINUS}38%`)
    expect(text('analytics-spent-change')).toContain('vs 1–4 Nov')
    expect(text('analytics-income-change')).toContain('+25%')
    expect(text('analytics-net-change')).toContain('+37%')
    expect(text('analytics-avg-day-change')).toContain(`${MINUS}38%`)
  })

  it('has the title, the period bar with its label and the This month chip on', async () => {
    renderPage()

    await screen.findByTestId('analytics-summary')
    expect(text('analytics-title')).toBe('Analytics')
    expect(text('analytics-period-label')).toBe('December 2026')
    expect(text('analytics-period-sublabel')).toBe('1–4 Dec · so far')
    expect(screen.getByTestId('analytics-preset-this-month').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId<HTMLButtonElement>('analytics-period-next').disabled).toBe(true)
  })

  it('the pace card compares with the same days of November', async () => {
    renderPage()

    await screen.findByTestId('analytics-summary')
    expect(text('analytics-pace-caption')).toContain(`${short(250)} less than by this day in November`)
  })

  it('the 12-month card has the average line and the full-month footer', async () => {
    renderPage()

    await screen.findByTestId('analytics-summary')
    expect(text('analytics-monthly-avg-legend')).toContain(formatShortMoney(1150 / 3, 'UAH', 'en'))
    expect(text('analytics-monthly-footer')).toBe('Spent more than earned in 1 of 3 full months')
    expect(screen.getAllByTestId('analytics-monthly-month')).toHaveLength(12)
  })

  it('the largest expenses are listed by amount and link to the edit drawer', async () => {
    renderPage()

    const largest = await screen.findAllByTestId('analytics-largest-row')
    expect(largest.map((r) => r.getAttribute('data-expense-id'))).toEqual(['e2', 'e1'])
    expect(largest[0].getAttribute('href')).toBe('/transactions?edit=e2')
    expect(largest[0].textContent).toContain(money(300))
    expect(largest[1].textContent).toContain('Lunch')
  })

  it('shows at most 5 largest expenses', async () => {
    setData({
      expenses: Array.from({ length: 8 }, (_, i) => exp(`x${i}`, '2026-12-02', 10 + i)),
    })
    renderPage()

    expect(await screen.findAllByTestId('analytics-largest-row')).toHaveLength(5)
  })
})

describe('analytics page: pending entries', () => {
  const pendingUsd = (id: string, date = '2026-12-03') => exp(id, date, 100, FOOD, { currency: 'USD' })

  it('leaves them out of the figures and counts them in the note', async () => {
    setData({ expenses: [...EXPENSES, pendingUsd('p1')] })
    renderPage()

    await screen.findByTestId('analytics-summary')
    expect(text('analytics-spent')).toContain(money(400))
    const note = screen.getByTestId('conversion-pending-note')
    expect(note.textContent).toBe('1 entry waiting for exchange rates')
    expect(screen.getByTestId('analytics-pending').contains(note)).toBe(true)
  })

  it('counts every pending entry of the period, income included', async () => {
    setData({
      expenses: [...EXPENSES, pendingUsd('p1'), pendingUsd('p2')],
      income: [...INCOME, inc('pi', '2026-12-02', 10, { currency: 'USD' })],
    })
    renderPage()

    await screen.findByTestId('analytics-summary')
    expect(text('conversion-pending-note')).toBe('3 entries waiting for exchange rates')
  })

  it('does not count pending entries of other periods', async () => {
    setData({ expenses: [...EXPENSES, pendingUsd('old', '2026-09-20')] })
    renderPage()

    await screen.findByTestId('analytics-summary')
    expect(screen.queryByTestId('analytics-pending')).toBeNull()
    expect(screen.queryByTestId('conversion-pending-note')).toBeNull()
  })

  it('has no pending wrapper when nothing is pending', async () => {
    renderPage()

    await screen.findByTestId('analytics-summary')
    expect(screen.queryByTestId('analytics-pending')).toBeNull()
  })

  it('links to Settings only while exchange rates are off', async () => {
    setData({ expenses: [...EXPENSES, pendingUsd('p1')] })
    renderPage()
    await screen.findByTestId('conversion-pending-note')
    expect(screen.queryByTestId('conversion-pending-settings-link')).toBeNull()
    cleanup()

    setSettings({ fetchExchangeRates: false })
    renderPage()
    const link = await screen.findByTestId('conversion-pending-settings-link')
    expect(link.getAttribute('href')).toBe('/settings?tab=general')
  })

  it('notes budgets in another currency in the same wrapper', async () => {
    setData({ budgets: [budget({ id: 'b-usd', currency: 'USD' })] })
    renderPage()

    const note = await screen.findByTestId('budget-conversion-pending-note')
    expect(screen.getByTestId('analytics-pending').contains(note)).toBe(true)
  })

  it('follows the main currency from the settings', async () => {
    setSettings({ mainCurrency: 'EUR' })
    setData({
      expenses: [exp('e1', '2026-12-02', 50, FOOD, { currency: 'EUR' }), exp('e2', '2026-12-03', 1000)],
      income: [inc('i1', '2026-12-01', 250, { currency: 'EUR' }), inc('i2', '2026-12-01', 9000)],
    })
    renderPage()

    await screen.findByTestId('analytics-summary')
    expect(text('analytics-spent')).toContain(formatMoney(50, 'EUR', 'en'))
    expect(text('analytics-spent')).not.toContain('UAH')
    expect(text('analytics-income')).toContain(formatMoney(250, 'EUR', 'en'))
    expect(text('conversion-pending-note')).toBe('2 entries waiting for exchange rates')
  })
})

describe('analytics page: a period from the URL', () => {
  it('shows a complete month without a sub-label and with › enabled', async () => {
    currentSearch = { from: '2026-11-01', to: '2026-11-30' }
    renderPage()

    await screen.findByTestId('analytics-summary')
    expect(text('analytics-period-label')).toBe('November 2026')
    expect(screen.queryByTestId('analytics-period-sublabel')).toBeNull()
    expect(screen.getByTestId<HTMLButtonElement>('analytics-period-next').disabled).toBe(false)
    expect(screen.getByTestId('analytics-preset-last-month').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('analytics-preset-this-month').getAttribute('aria-pressed')).toBe('false')
    expect(text('analytics-spent')).toContain(money(650))
    expect(text('analytics-income')).toContain(money(4000))
  })

  it('without data in the previous period every change says so', async () => {
    currentSearch = { from: '2026-11-01', to: '2026-11-30' }
    renderPage()

    await screen.findByTestId('analytics-summary')
    for (const id of [
      'analytics-spent-change',
      'analytics-income-change',
      'analytics-net-change',
      'analytics-avg-day-change',
    ]) {
      expect(text(id), id).toContain('No data for October')
    }
    expect(text('analytics-pace-caption')).toBe('No October data to compare with yet')
    expect(screen.queryByTestId('analytics-pace-legend-previous')).toBeNull()
    for (const r of rows()) {
      expect(within(r).getByTestId('analytics-category-change').textContent.trim()).toBe('—')
    }
  })

  it('a custom range is labelled with its dates and highlights no preset', async () => {
    currentSearch = { from: '2026-11-02', to: '2026-12-03' }
    renderPage()

    await screen.findByTestId('analytics-summary')
    expect(text('analytics-period-label')).toBe('2 Nov – 3 Dec 2026')
    for (const id of ['this-month', 'last-month', 'three-months', 'year-to-date', 'twelve-months']) {
      expect(screen.getByTestId(`analytics-preset-${id}`).getAttribute('aria-pressed'), id).toBe('false')
    }
    expect(text('analytics-spent')).toContain(money(400 + 650 - 0))
  })
})

describe('analytics page: where it went', () => {
  it('ranks the categories of the period and shows the total', async () => {
    renderPage()

    await screen.findByTestId('analytics-where')
    const names = rows().map((r) => within(r).getByTestId('analytics-category-name').textContent)
    expect(names).toEqual(['Taxi', 'Food'])
    expect(text('analytics-where-total')).toContain(money(400))
    expect(text('analytics-where-total')).toContain('vs 1–4 Nov')
    const taxi = rows()[0]
    expect(within(taxi).getByTestId('analytics-category-amount').textContent).toBe(money(300))
    expect(within(taxi).getByTestId('analytics-category-share').textContent).toBe('75%')
    expect(within(taxi).getByTestId('analytics-category-change').textContent).toContain(`${MINUS}25%`)
  })

  it('the Income toggle lists the income categories', async () => {
    renderPage()
    await screen.findByTestId('analytics-where')

    fireEvent.click(screen.getByTestId('analytics-toggle-income'))

    const names = rows().map((r) => within(r).getByTestId('analytics-category-name').textContent)
    expect(names).toEqual(['Salary'])
    expect(text('analytics-where-total')).toContain(money(5000))
  })

  it('entries without a category join are grouped as Other', async () => {
    setData({ expenses: [...EXPENSES, exp('o1', '2026-12-04', 40, null)] })
    renderPage()

    await screen.findByTestId('analytics-where')
    const other = rows().find((r) => r.getAttribute('data-category-key') === '__other')
    expect(other).toBeTruthy()
    expect(within(other as HTMLElement).getByTestId('analytics-category-name').textContent).toBe('Other')
    expect(within(other as HTMLElement).getByTestId('analytics-category-new').textContent).toBe('New')
  })

  it('the toggle goes back to its default when the period changes', async () => {
    const view = renderPage()
    await screen.findByTestId('analytics-where')
    fireEvent.click(screen.getByTestId('analytics-toggle-income'))
    expect(screen.getByTestId('analytics-toggle-income').getAttribute('aria-pressed')).toBe('true')

    currentSearch = { from: '2026-11-01', to: '2026-11-30' }
    view.rerenderPage()

    await waitFor(() => {
      expect(screen.getByTestId('analytics-toggle-spending').getAttribute('aria-pressed')).toBe('true')
    })
    expect(screen.getByTestId('analytics-toggle-income').getAttribute('aria-pressed')).toBe('false')
  })

  it('Show all goes back to 8 rows when the period changes', async () => {
    const categories = Array.from({ length: 10 }, (_, i) => ({
      id: `c-${i}`,
      name: `Category ${i}`,
      icon: '🧾',
    }))
    setData({ expenses: categories.map((c, i) => exp(`x${i}`, '2026-12-02', 100 + i, c)) })
    const view = renderPage()
    await screen.findByTestId('analytics-where')
    expect(rows()).toHaveLength(8)

    fireEvent.click(screen.getByTestId('analytics-show-all'))
    expect(rows()).toHaveLength(10)

    currentSearch = { from: '2026-12-01', to: '2026-12-03' }
    view.rerenderPage()

    await waitFor(() => {
      expect(rows()).toHaveLength(8)
    })
    expect(text('analytics-show-all')).toBe('Show all (10)')
  })

  it('no data period starts on Income when there is only income', async () => {
    setData({ expenses: [] })
    renderPage()

    await screen.findByTestId('analytics-where')
    expect(screen.getByTestId('analytics-toggle-income').getAttribute('aria-pressed')).toBe('true')
  })
})

describe('analytics page: category detail', () => {
  it('opens from a category row as a bottom sheet and closes again', async () => {
    renderPage()
    await screen.findByTestId('analytics-where')
    expect(screen.queryByTestId('analytics-detail')).toBeNull()

    fireEvent.click(rows().find((r) => r.getAttribute('data-category-key') === 'c-food') as HTMLElement)

    const detail = await screen.findByTestId('analytics-detail')
    expect(detail.getAttribute('data-side')).toBe('bottom')
    expect(text('analytics-detail-title')).toBe('Food')
    expect(text('analytics-detail-subtitle')).toContain('December 2026')
    const params = new URL(
      screen.getByTestId('analytics-detail-see-all').getAttribute('href') ?? '',
      'http://localhost',
    ).searchParams
    expect(params.get('category')).toBe('c-food')
    expect(params.get('from')).toBe('2026-12-01')
    expect(params.get('to')).toBe(TODAY)
    expect(params.get('type')).toBe('expense')

    fireEvent.click(screen.getByTestId('analytics-detail-close'))
    await waitFor(() => {
      expect(screen.queryByTestId('analytics-detail')).toBeNull()
    })
  })

  it('another row opens its own detail', async () => {
    renderPage()
    await screen.findByTestId('analytics-where')

    fireEvent.click(rows().find((r) => r.getAttribute('data-category-key') === 'c-taxi') as HTMLElement)

    await screen.findByTestId('analytics-detail')
    expect(text('analytics-detail-title')).toBe('Taxi')
    const entries = screen.getAllByTestId('analytics-detail-largest-row')
    expect(entries.map((e) => e.getAttribute('data-entry-id'))).toEqual(['e2'])
  })

  it('an income category links to /transactions with type=income, the period and the category', async () => {
    renderPage()
    await screen.findByTestId('analytics-where')
    fireEvent.click(screen.getByTestId('analytics-toggle-income'))

    fireEvent.click(rows()[0])

    await screen.findByTestId('analytics-detail')
    const href = screen.getByTestId('analytics-detail-see-all').getAttribute('href') ?? ''
    const url = new URL(href, 'http://localhost')
    expect(url.pathname).toBe('/transactions')
    expect(url.searchParams.get('type')).toBe('income')
    expect(url.searchParams.get('category')).toBe('ic-salary')
    expect(url.searchParams.get('from')).toBe('2026-12-01')
    expect(url.searchParams.get('to')).toBe(TODAY)
    expect(screen.getByTestId('analytics-detail-largest-row').tagName).toBe('DIV')
  })

  it('the Other row links to the range without a category', async () => {
    setData({ expenses: [...EXPENSES, exp('o1', '2026-12-04', 40, null)] })
    renderPage()
    await screen.findByTestId('analytics-where')

    fireEvent.click(rows().find((r) => r.getAttribute('data-category-key') === '__other') as HTMLElement)

    await screen.findByTestId('analytics-detail')
    const params = new URL(
      screen.getByTestId('analytics-detail-see-all').getAttribute('href') ?? '',
      'http://localhost',
    ).searchParams
    expect(params.has('category')).toBe(false)
    expect(params.get('from')).toBe('2026-12-01')
    expect(params.get('type')).toBe('expense')
  })
})

describe('analytics page: budget history', () => {
  it('shows the grid with the six months when there is a budget', async () => {
    setData({ budgets: [budget()] })
    renderPage()

    await screen.findByTestId('analytics-budget')
    const cells = within(screen.getByTestId('analytics-budget-row')).getAllByTestId('analytics-budget-cell')
    expect(cells.map((c) => c.getAttribute('data-month'))).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ])
    expect(cells.map((c) => c.getAttribute('data-state'))).toEqual([
      'before',
      'before',
      'under',
      'under',
      'under',
      'progress',
    ])
    expect(cells[2].textContent).toContain('50%')
    expect(cells[4].textContent).toContain('25%')
    expect(cells[5].textContent).toContain('10%')
  })

  it('is not rendered without a budget', async () => {
    renderPage()

    await screen.findByTestId('analytics-summary')
    expect(screen.queryByTestId('analytics-budget')).toBeNull()
  })

  it('is not rendered when every budget is in another currency', async () => {
    setData({ budgets: [budget({ currency: 'USD' })] })
    renderPage()

    await screen.findByTestId('analytics-summary')
    expect(screen.queryByTestId('analytics-budget')).toBeNull()
  })
})

describe('analytics page: states', () => {
  it('an empty period shows the empty card and the 12-month card only', async () => {
    currentSearch = { from: '2026-06-01', to: '2026-06-30' }
    renderPage()

    const empty = await screen.findByTestId('analytics-empty')
    expect(empty.textContent).toContain('Nothing recorded in June 2026')
    expect(empty.textContent).toContain('Pick another period, or add an entry for these dates.')
    expect(text('analytics-empty-go-now')).toBe('Go to this month')
    expect(screen.getByTestId('analytics-monthly')).toBeTruthy()
    expect(screen.getAllByTestId('analytics-monthly-month')).toHaveLength(12)
    for (const id of [
      'analytics-summary',
      'analytics-grid',
      'analytics-where',
      'analytics-pace',
      'analytics-largest',
      'analytics-budget',
      'analytics-pending',
    ]) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
    expect(screen.getByTestId('analytics-period-bar')).toBeTruthy()
    expect(screen.getByTestId('analytics-title')).toBeTruthy()
  })

  it('an empty period highlights no preset and has › enabled', async () => {
    currentSearch = { from: '2026-06-01', to: '2026-06-30' }
    renderPage()

    await screen.findByTestId('analytics-empty')
    for (const id of ['this-month', 'last-month', 'three-months', 'year-to-date', 'twelve-months', 'custom']) {
      expect(screen.getByTestId(`analytics-preset-${id}`).getAttribute('aria-pressed'), id).toBe('false')
    }
    expect(screen.getByTestId<HTMLButtonElement>('analytics-period-next').disabled).toBe(false)
  })

  it('"Go to this month" clears the period', async () => {
    currentSearch = { from: '2026-06-01', to: '2026-06-30' }
    renderPage()

    fireEvent.click(await screen.findByTestId('analytics-empty-go-now'))

    expect(navigate).toHaveBeenCalledTimes(1)
    expect(navigate.mock.calls[0][0]).toEqual({ search: {} })
  })

  it('a period with only pending entries is empty and has no pending note', async () => {
    currentSearch = { from: '2026-06-01', to: '2026-06-30' }
    setData({ expenses: [...EXPENSES, exp('p', '2026-06-10', 20, FOOD, { currency: 'USD' })] })
    renderPage()

    await screen.findByTestId('analytics-empty')
    expect(screen.queryByTestId('analytics-pending')).toBeNull()
    expect(screen.queryByTestId('conversion-pending-note')).toBeNull()
  })

  it('a space without any entry shows the empty card and an empty 12-month card', async () => {
    setData({ expenses: [], income: [] })
    renderPage()

    const empty = await screen.findByTestId('analytics-empty')
    expect(empty.textContent).toContain('Nothing recorded in December 2026')
    expect(screen.queryByTestId('analytics-monthly-footer')).toBeNull()
    expect(screen.queryByTestId('analytics-monthly-avg-legend')).toBeNull()
  })

  it('income only: Spent is 0, the toggle starts on Income, no pace line and no largest expenses', async () => {
    setData({ expenses: [], budgets: [budget()] })
    renderPage()

    await screen.findByTestId('analytics-summary')
    expect(text('analytics-spent')).toContain(money(0))
    expect(screen.getByTestId('analytics-toggle-income').getAttribute('aria-pressed')).toBe('true')
    expect(text('analytics-pace-empty')).toBe('No spending in this period')
    expect(screen.queryByTestId('analytics-largest')).toBeNull()
    expect(screen.getByTestId('analytics-budget')).toBeTruthy()
  })

  it('a new user sees "No data" notes and the "after 3 full months" footer', async () => {
    setData({
      expenses: [exp('e1', '2026-11-20', 100), exp('e2', '2026-12-02', 50)],
      income: [],
      budgets: [budget()],
    })
    renderPage()

    await screen.findByTestId('analytics-summary')
    expect(text('analytics-spent-change')).toContain('No data for 1–4 Nov')
    expect(text('analytics-pace-caption')).toBe('No November data to compare with yet')
    expect(text('analytics-monthly-footer')).toBe('The average line appears after 3 full months')
    expect(screen.queryByTestId('analytics-monthly-avg-legend')).toBeNull()
    const cells = within(screen.getByTestId('analytics-budget-row')).getAllByTestId('analytics-budget-cell')
    expect(cells.slice(0, 4).map((c) => c.getAttribute('data-state'))).toEqual([
      'before',
      'before',
      'before',
      'before',
    ])
  })

  it('shows the loading block with a status line while a query is pending', async () => {
    vi.mocked(getAllIncome).mockReturnValue(new Promise(() => {}))
    renderPage()

    expect(await screen.findByTestId('analytics-loading')).toBeTruthy()
    const status = screen.getByTestId('analytics-loading-status')
    expect(status.textContent).toBe('Loading analytics')
    expect(status.getAttribute('role')).toBe('status')
    expect(classesOf(status)).toContain('sr-only')
    expect(screen.getByTestId('analytics-title')).toBeTruthy()
    expect(screen.getByTestId('analytics-period-bar')).toBeTruthy()
    expect(screen.queryByTestId('analytics-summary')).toBeNull()
    expect(screen.queryByTestId('analytics-empty')).toBeNull()
    expect(screen.queryByTestId('query-error')).toBeNull()
  })

  it('the loading block has three skeleton cards, the first spanning both columns on desktop', async () => {
    vi.mocked(getAllIncome).mockReturnValue(new Promise(() => {}))
    renderPage()

    const loading = await screen.findByTestId('analytics-loading')
    const cards = Array.from(loading.children).filter(
      (c) => c.getAttribute('data-testid') !== 'analytics-loading-status',
    )
    expect(cards).toHaveLength(3)
    expect(classesOf(cards[0])).toContain('lg:col-span-2')
    expect(classesOf(cards[1])).not.toContain('lg:col-span-2')
    for (const token of ['flex', 'flex-col', 'gap-6', 'lg:grid', 'lg:grid-cols-2']) {
      expect(classesOf(loading), token).toContain(token)
    }
  })

  it('a failed query shows the error with Retry in place of the content', async () => {
    vi.mocked(getAllBudgets).mockRejectedValue(new Error('boom'))
    renderPage()

    await screen.findByTestId('query-error')
    expect(screen.getByTestId('query-error-retry')).toBeTruthy()
    expect(screen.getByTestId('analytics-period-bar')).toBeTruthy()
    expect(screen.queryByTestId('analytics-summary')).toBeNull()
    expect(screen.queryByTestId('analytics-loading')).toBeNull()
  })
})

describe('analytics page: navigation and the URL', () => {
  it('‹ pushes the previous month', async () => {
    renderPage()
    await screen.findByTestId('analytics-summary')

    fireEvent.click(screen.getByTestId('analytics-period-prev'))

    expect(navigate).toHaveBeenCalledTimes(1)
    const call = navigate.mock.calls[0][0] as { search: AnalyticsSearch; replace?: boolean }
    expect(call.search).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(call.replace).toBeUndefined()
  })

  it('a preset chip pushes its dates, and This month pushes an empty search', async () => {
    currentSearch = { from: '2026-11-01', to: '2026-11-30' }
    renderPage()
    await screen.findByTestId('analytics-summary')

    fireEvent.click(screen.getByTestId('analytics-preset-three-months'))
    expect(navigate.mock.calls[0][0]).toEqual({ search: { from: '2026-10-01', to: TODAY } })

    fireEvent.click(screen.getByTestId('analytics-preset-this-month'))
    expect(navigate.mock.calls[1][0]).toEqual({ search: {} })
  })

  it('changing the period does not refetch the data', async () => {
    const view = renderPage()
    await screen.findByTestId('analytics-summary')
    const calls = [
      vi.mocked(getAllExpenses).mock.calls.length,
      vi.mocked(getAllIncome).mock.calls.length,
      vi.mocked(getAllBudgets).mock.calls.length,
    ]

    currentSearch = { from: '2026-11-01', to: '2026-11-30' }
    view.rerenderPage()
    await waitFor(() => {
      expect(text('analytics-period-label')).toBe('November 2026')
    })

    expect([
      vi.mocked(getAllExpenses).mock.calls.length,
      vi.mocked(getAllIncome).mock.calls.length,
      vi.mocked(getAllBudgets).mock.calls.length,
    ]).toEqual(calls)
  })

  it('a param the validator dropped is removed from the address bar with a replace', async () => {
    window.history.replaceState(null, '', '/analytics?from=2026-11-01')
    currentSearch = {}
    renderPage()

    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    })
  })

  it('a clean address bar triggers no cleanup', async () => {
    window.history.replaceState(null, '', '/analytics?from=2026-11-01&to=2026-11-30')
    currentSearch = { from: '2026-11-01', to: '2026-11-30' }
    renderPage()

    await screen.findByTestId('analytics-summary')
    expect(navigate).not.toHaveBeenCalled()
  })
})

describe('analytics page: layout', () => {
  async function renderWithBudget() {
    setData({ budgets: [budget()] })
    renderPage()
    await screen.findByTestId('analytics-budget')
  }

  const cellIds = () =>
    Array.from(screen.getByTestId('analytics-grid').children).map((c) => c.getAttribute('data-testid'))

  it('is one full-width PageContainer column', async () => {
    renderPage()

    await screen.findByTestId('analytics-grid')
    const page = screen.getByTestId('analytics-page')
    expect(page.getAttribute('data-page-container')).toBe('full')
    for (const token of ['max-w-6xl', 'mx-auto', 'px-4', 'md:px-8', 'flex', 'flex-col', 'gap-6']) {
      expect(classesOf(page), token).toContain(token)
    }
  })

  it('the grid is one column and two columns from lg', async () => {
    renderPage()

    await screen.findByTestId('analytics-grid')
    for (const token of ['flex', 'flex-col', 'gap-6', 'lg:grid', 'lg:grid-cols-2', 'lg:items-start']) {
      expect(classesOf(screen.getByTestId('analytics-grid')), token).toContain(token)
    }
  })

  it('phone order: title, period bar, summary, pending note, then the grid', async () => {
    setData({
      expenses: [...EXPENSES, exp('p1', '2026-12-03', 100, FOOD, { currency: 'USD' })],
    })
    renderPage()

    await screen.findByTestId('analytics-grid')
    const order = [
      'analytics-title',
      'analytics-period-bar',
      'analytics-summary',
      'analytics-pending',
      'analytics-grid',
    ].map((id) => screen.getByTestId(id))
    for (let i = 1; i < order.length; i += 1) {
      expect(follows(order[i - 1], order[i]), String(i)).toBe(true)
    }
    const grid = screen.getByTestId('analytics-grid')
    for (const id of ['analytics-summary', 'analytics-pending', 'analytics-period-bar']) {
      expect(grid.contains(screen.getByTestId(id)), id).toBe(false)
    }
  })

  it('with a budget the cells are in phone order and placed with lg classes', async () => {
    await renderWithBudget()

    expect(cellIds()).toEqual([
      'analytics-where',
      'analytics-pace',
      'analytics-monthly',
      'analytics-budget',
      'analytics-largest',
    ])
    const classes = (id: string) => classesOf(screen.getByTestId(id))
    expect(classes('analytics-where')).toEqual(expect.arrayContaining(['lg:col-start-1', 'lg:row-start-1']))
    expect(classes('analytics-pace')).toEqual(expect.arrayContaining(['lg:col-start-2', 'lg:row-start-1']))
    expect(classes('analytics-monthly')).toEqual(expect.arrayContaining(['lg:col-span-2', 'lg:row-start-2']))
    expect(classes('analytics-budget')).toEqual(expect.arrayContaining(['lg:col-start-1', 'lg:row-start-3']))
    expect(classes('analytics-largest')).toEqual(expect.arrayContaining(['lg:col-start-2', 'lg:row-start-3']))
  })

  it('without a budget Largest expenses takes the left column and nothing is left empty', async () => {
    renderPage()

    await screen.findByTestId('analytics-largest')
    expect(cellIds()).toEqual([
      'analytics-where',
      'analytics-pace',
      'analytics-monthly',
      'analytics-largest',
    ])
    expect(classesOf(screen.getByTestId('analytics-largest'))).toEqual(
      expect.arrayContaining(['lg:col-start-1', 'lg:row-start-3']),
    )
    expect(classesOf(screen.getByTestId('analytics-largest'))).not.toContain('lg:col-start-2')
  })

  it('income only with a budget: the budget keeps the left column and there is no largest cell', async () => {
    setData({ expenses: [], budgets: [budget()] })
    renderPage()

    await screen.findByTestId('analytics-budget')
    expect(cellIds()).toEqual(['analytics-where', 'analytics-pace', 'analytics-monthly', 'analytics-budget'])
    expect(classesOf(screen.getByTestId('analytics-budget'))).toContain('lg:col-start-1')
  })

  it('every section is mounted once and nothing is hidden by class', async () => {
    await renderWithBudget()

    for (const id of [
      'analytics-summary',
      'analytics-where',
      'analytics-pace',
      'analytics-monthly',
      'analytics-budget',
      'analytics-largest',
    ]) {
      expect(screen.getAllByTestId(id), id).toHaveLength(1)
    }
    const page = screen.getByTestId('analytics-page')
    for (const el of [page, ...Array.from(page.querySelectorAll('*'))]) {
      const classes = classesOf(el)
      expect(classes).not.toContain('hidden')
      expect(classes).not.toContain('lg:hidden')
    }
  })

  it('has no Members card or member filter outside a Family', async () => {
    renderPage()

    await screen.findByTestId('analytics-grid')
    expect(screen.queryByTestId('analytics-members')).toBeNull()
    expect(screen.queryByTestId('analytics-member-filter')).toBeNull()
  })
})

describe('analytics page in Ukrainian', () => {
  it('shows amounts with грн and the uk sentences with the right month cases', async () => {
    renderPage('uk')

    await screen.findByTestId('analytics-summary')
    expect(text('analytics-spent')).toMatch(/400,00 грн/u)
    expect(text('analytics-spent')).not.toContain('UAH')
    expect(text('analytics-title')).toMatch(CYRILLIC)
    expect(text('analytics-where')).toMatch(CYRILLIC)
    expect(text('analytics-pace-caption')).toBe('На 250 грн менше, ніж на цей день у листопаді')
    expect(text('analytics-spent-change')).toContain(
      translate('uk', 'analytics.vs', {
        p: formatPeriodName(previousPeriod({ from: '2026-12-01', to: TODAY }, TODAY), 'genitive', 'uk'),
      }),
    )
  })

  it('says there is nothing before the period with the accusative month', async () => {
    currentSearch = { from: '2026-11-01', to: '2026-11-30' }
    renderPage('uk')

    await screen.findByTestId('analytics-summary')
    expect(text('analytics-spent-change')).toContain('Немає даних за жовтень')
    expect(text('analytics-pace-caption')).toBe('Ще немає даних за жовтень для порівняння')
  })

  it('the empty card names the month in the locative case', async () => {
    currentSearch = { from: '2026-06-01', to: '2026-06-30' }
    renderPage('uk')

    const empty = await screen.findByTestId('analytics-empty')
    expect(empty.textContent).toContain('У червні 2026 нічого не записано')
    expect(text('analytics-empty-go-now')).toBe('До цього місяця')
  })

  it('the loading status is Ukrainian', async () => {
    vi.mocked(getAllIncome).mockReturnValue(new Promise(() => {}))
    renderPage('uk')

    expect((await screen.findByTestId('analytics-loading-status')).textContent).toBe(
      'Завантаження аналітики',
    )
  })

  it('the pending note uses the Ukrainian plural', async () => {
    setData({
      expenses: [
        ...EXPENSES,
        exp('p1', '2026-12-03', 100, FOOD, { currency: 'USD' }),
        exp('p2', '2026-12-03', 100, FOOD, { currency: 'USD' }),
      ],
    })
    renderPage('uk')

    const note = await screen.findByTestId('conversion-pending-note')
    expect(note.textContent).toMatch(CYRILLIC)
    expect(note.textContent).not.toContain('entries')
  })
})

describe('analytics page: moving to another period in place', () => {
  it('re-renders on a new search and shows the empty card for a month without entries', async () => {
    const view = renderPage()
    await screen.findByTestId('analytics-summary')

    currentSearch = { from: '2026-10-01', to: '2026-10-31' }
    act(() => {
      view.rerenderPage()
    })

    expect(await screen.findByTestId('analytics-empty')).toBeTruthy()
    expect(text('analytics-empty')).toContain('Nothing recorded in October 2026')
  })
})
