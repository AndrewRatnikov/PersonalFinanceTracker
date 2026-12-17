// No CONTRACT_GAPs: the summary line (transactions-summary, -in, -out, -net),
// its rules (whole filtered list, not just the page; single type shows one
// figure; pending entries left out and counted; hidden when empty) and the
// phone DOM order are specified in plan Approach section 7.
//
// The real EntriesTable is rendered here (the "+" and the positive chart token
// of income rows at page level); only the pagination is a fake. The search /
// navigate harness is the one of transactions.test.tsx. The main currency
// comes from the mocked getCurrencySettings (UAH unless a test sets it).

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as AppSettings from '@/lib/appSettings'

import type { CurrencySettings } from '@/lib/appSettings'
import type { Category, EntryConversion, Expense, IncomeEntry } from '@/lib/domain'
import type { TransactionsSearch } from '@/lib/expenseDraft'
import { setLang, translate } from '@/i18n/core'
import { formatMoney, formatSignedMoney } from '@/i18n/format'
import { getCurrencySettings } from '@/lib/appSettings'
import { getAllExpenses, getAllIncome } from '@/lib/localDb'
import { Route } from '@/routes/transactions'

const { items, incomeItems } = vi.hoisted(() => ({
  items: [] as Array<Expense>,
  incomeItems: [] as Array<IncomeEntry>,
}))

const CATEGORIES: Array<Category> = [{ id: 'cat-food', name: 'Food', icon: '🍔' }]
const INCOME_CATEGORIES: Array<Category> = [{ id: 'ic-salary', name: 'Salary', icon: '💼' }]

vi.mock('@/lib/localDb', () => ({
  getAllCategories: vi.fn(() => Promise.resolve([{ id: 'cat-food', name: 'Food', icon: '🍔' }])),
  getAllExpenses: vi.fn(() => Promise.resolve([...items])),
  getAllIncomeCategories: vi.fn(() =>
    Promise.resolve([{ id: 'ic-salary', name: 'Salary', icon: '💼' }]),
  ),
  getAllIncome: vi.fn(() => Promise.resolve([...incomeItems])),
  deleteExpense: vi.fn(),
  deleteIncome: vi.fn(),
  updateExpense: vi.fn(),
  addExpense: vi.fn(),
  addRepeatingExpense: vi.fn(),
  addIncome: vi.fn(),
  addRepeatingIncome: vi.fn(),
  updateIncome: vi.fn(),
}))

vi.mock('@/lib/appSettings', async (importOriginal) => ({
  ...(await importOriginal<typeof AppSettings>()),
  getCurrencySettings: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

vi.mock('@/components/transactions/TransactionsPagination', () => ({
  TransactionsPagination: ({
    pageIndex,
    totalPages,
    onPageChange,
  }: {
    pageIndex: number
    totalPages: number
    onPageChange: (next: number) => void
  }) => (
    <div
      data-testid="fake-pagination"
      data-page-index={pageIndex}
      data-total-pages={totalPages}
    >
      <button data-testid="fake-pagination-next" onClick={() => onPageChange(pageIndex + 1)} />
    </div>
  ),
}))

let search: TransactionsSearch = {}
const listeners = new Set<() => void>()

function useFakeSearch() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => search,
  )
}

const navigate = vi.fn((options: { search: TransactionsSearch; replace?: boolean }) => {
  search = options.search
  listeners.forEach((listener) => listener())
})

const BASE_TIME = Date.UTC(2026, 10, 20, 12, 0, 0)
let seq = 0

function exp(id: string, amount: number, extra: Partial<Expense> = {}): Expense {
  seq += 1
  return {
    id,
    amount,
    currency: 'UAH',
    categoryId: 'cat-food',
    category: CATEGORIES[0],
    createdAt: new Date(BASE_TIME - seq * 3_600_000).toISOString(),
    ...extra,
  }
}

function inc(id: string, amount: number, extra: Partial<IncomeEntry> = {}): IncomeEntry {
  seq += 1
  return {
    id,
    amount,
    currency: 'UAH',
    categoryId: 'ic-salary',
    category: INCOME_CATEGORIES[0],
    createdAt: new Date(BASE_TIME - seq * 3_600_000).toISOString(),
    ...extra,
  }
}

function conversion(mainAmount: number, mainCurrency: EntryConversion['mainCurrency'] = 'UAH'): EntryConversion {
  return { mainCurrency, rate: 40, mainAmount, rateDate: '2026-11-20', source: 'nbu' }
}

function setSettings(settings: Partial<CurrencySettings> = {}) {
  vi.mocked(getCurrencySettings).mockResolvedValue({
    mainCurrency: 'UAH',
    fetchExchangeRates: true,
    ...settings,
  })
}

function renderPage() {
  const Page = Route.options.component
  if (!Page) throw new Error('transactions route has no component')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  )
}

const money = (n: number) => formatMoney(n, 'UAH', 'en')
const line = (key: 'in' | 'out' | 'net', amount: string) =>
  translate('en', `transactions.summary.${key}` as 'transactions.summary.in', { amount })
const text = (id: string) => screen.getByTestId(id).textContent
const follows = (a: Element, b: Element) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

beforeEach(() => {
  vi.clearAllMocks()
  setLang('en', { persist: false })
  search = {}
  seq = 0
  listeners.clear()
  items.length = 0
  incomeItems.length = 0
  setSettings()
  vi.spyOn(Route, 'useSearch').mockImplementation(useFakeSearch)
  vi.spyOn(Route, 'useNavigate').mockReturnValue(navigate as never)
})

afterEach(() => {
  cleanup()
})

describe('transactions summary: figures', () => {
  beforeEach(() => {
    items.push(exp('e1', 100), exp('e2', 50))
    incomeItems.push(inc('i1', 1000), inc('i2', 300))
  })

  it('with All shows In, Out and the signed Net in the main currency', async () => {
    renderPage()

    await screen.findByTestId('transactions-summary')
    expect(text('transactions-summary-in')).toBe(line('in', money(1300)))
    expect(text('transactions-summary-out')).toBe(line('out', money(150)))
    expect(text('transactions-summary-net')).toBe(line('net', formatSignedMoney(1150, 'UAH', 'en')))
    expect(text('transactions-summary-net')).toContain('+')
  })

  it('a negative Net carries the minus sign', async () => {
    items.push(exp('big', 5000))
    renderPage()

    await screen.findByTestId('transactions-summary')
    expect(text('transactions-summary-out')).toBe(line('out', money(5150)))
    expect(text('transactions-summary-net')).toBe(
      line('net', formatSignedMoney(1300 - 5150, 'UAH', 'en')),
    )
    expect(text('transactions-summary-net')).toContain('−')
  })

  it('Expenses shows only Out of the expenses', async () => {
    search = { type: 'expense' }
    renderPage()

    await screen.findByTestId('transactions-summary')
    expect(text('transactions-summary-out')).toBe(line('out', money(150)))
    expect(screen.queryByTestId('transactions-summary-in')).toBeNull()
    expect(screen.queryByTestId('transactions-summary-net')).toBeNull()
  })

  it('Income shows only In of the income', async () => {
    search = { type: 'income' }
    renderPage()

    await screen.findByTestId('transactions-summary')
    expect(text('transactions-summary-in')).toBe(line('in', money(1300)))
    expect(screen.queryByTestId('transactions-summary-out')).toBeNull()
    expect(screen.queryByTestId('transactions-summary-net')).toBeNull()
  })

  it('follows a type change from All to Expenses', async () => {
    renderPage()
    await screen.findByTestId('transactions-summary-in')

    fireEvent.click(screen.getByTestId('transactions-type-expense'))

    await waitFor(() => {
      expect(screen.queryByTestId('transactions-summary-in')).toBeNull()
    })
    expect(text('transactions-summary-out')).toBe(line('out', money(150)))
  })
})

describe('transactions summary: the whole filtered list, not the page', () => {
  it('sums every entry although only 15 are on the page', async () => {
    for (let i = 0; i < 20; i += 1) items.push(exp(`e${i}`, 10))
    incomeItems.push(inc('i1', 500))
    renderPage()

    await screen.findByTestId('transactions-summary')
    await waitFor(() => {
      expect(screen.getAllByTestId('entry-amount')).toHaveLength(15)
    })
    expect(text('transactions-summary-out')).toBe(line('out', money(200)))
    expect(text('transactions-summary-in')).toBe(line('in', money(500)))
    expect(text('transactions-summary-net')).toBe(line('net', formatSignedMoney(300, 'UAH', 'en')))
  })

  it('does not change when the page changes', async () => {
    for (let i = 0; i < 20; i += 1) items.push(exp(`e${i}`, 10))
    renderPage()
    await screen.findByTestId('transactions-summary')
    const before = text('transactions-summary')

    fireEvent.click(screen.getByTestId('fake-pagination-next'))

    await waitFor(() => {
      expect(screen.getByTestId('fake-pagination').getAttribute('data-page-index')).toBe('1')
    })
    expect(text('transactions-summary')).toBe(before)
  })

  it('follows the URL range filter', async () => {
    items.push(
      exp('in-range', 100, { createdAt: new Date(2026, 10, 10, 12).toISOString() }),
      exp('out-of-range', 900, { createdAt: new Date(2026, 9, 10, 12).toISOString() }),
    )
    incomeItems.push(inc('in-range-i', 400, { createdAt: new Date(2026, 10, 12, 12).toISOString() }))
    search = { from: '2026-11-01', to: '2026-11-30' }
    renderPage()

    await screen.findByTestId('transactions-summary')
    expect(text('transactions-summary-out')).toBe(line('out', money(100)))
    expect(text('transactions-summary-in')).toBe(line('in', money(400)))
  })

  it('follows the type of a URL category without changing which figures are shown', async () => {
    items.push(exp('e1', 100, { createdAt: new Date(2026, 10, 10, 12).toISOString() }))
    incomeItems.push(inc('i1', 400, { createdAt: new Date(2026, 10, 12, 12).toISOString() }))
    search = { from: '2026-11-01', to: '2026-11-30', category: 'ic-salary' }
    renderPage()

    await screen.findByTestId('transactions-summary')
    expect(text('transactions-summary-in')).toBe(line('in', money(400)))
    expect(text('transactions-summary-out')).toBe(line('out', money(0)))
  })
})

describe('transactions summary: pending entries', () => {
  it('leaves them out of the sums and counts them with the pending note', async () => {
    items.push(exp('e1', 100), exp('pending-usd', 999, { currency: 'USD' }))
    incomeItems.push(inc('i1', 1000), inc('pending-eur', 777, { currency: 'EUR' }))
    renderPage()

    await screen.findByTestId('transactions-summary')
    expect(text('transactions-summary-out')).toBe(line('out', money(100)))
    expect(text('transactions-summary-in')).toBe(line('in', money(1000)))
    expect(text('conversion-pending-note')).toBe('2 entries waiting for exchange rates')
    expect(screen.getByTestId('transactions-summary').contains(screen.getByTestId('conversion-pending-note'))).toBe(true)
  })

  it('uses the stored conversion of a foreign-currency entry', async () => {
    items.push(exp('e1', 10, { currency: 'USD', conversion: conversion(410) }))
    incomeItems.push(inc('i1', 5, { currency: 'EUR', conversion: conversion(225) }))
    renderPage()

    await screen.findByTestId('transactions-summary')
    expect(text('transactions-summary-out')).toBe(line('out', money(410)))
    expect(text('transactions-summary-in')).toBe(line('in', money(225)))
    expect(screen.queryByTestId('conversion-pending-note')).toBeNull()
  })

  it('with a single type only that kind is counted as pending', async () => {
    items.push(exp('pending-usd', 999, { currency: 'USD' }))
    incomeItems.push(inc('i1', 1000), inc('pending-eur', 777, { currency: 'EUR' }), inc('p2', 1, { currency: 'EUR' }))
    search = { type: 'expense' }
    renderPage()

    await screen.findByTestId('transactions-summary')
    expect(text('conversion-pending-note')).toBe('1 entry waiting for exchange rates')
  })

  it('follows the main currency from the settings', async () => {
    setSettings({ mainCurrency: 'EUR' })
    items.push(exp('e-eur', 50, { currency: 'EUR' }), exp('e-uah', 1000))
    incomeItems.push(inc('i-eur', 250, { currency: 'EUR' }))
    renderPage()

    await screen.findByTestId('transactions-summary')
    await waitFor(() => {
      expect(text('transactions-summary-out')).toContain('EUR')
    })
    expect(text('transactions-summary-out')).toBe(line('out', formatMoney(50, 'EUR', 'en')))
    expect(text('transactions-summary-in')).toBe(line('in', formatMoney(250, 'EUR', 'en')))
    expect(text('conversion-pending-note')).toBe('1 entry waiting for exchange rates')
  })
})

describe('transactions summary: hidden states', () => {
  it('is hidden when the filtered list is empty', async () => {
    items.push(exp('e1', 100))
    search = { type: 'income' }
    renderPage()

    await waitFor(() => {
      expect(screen.getByText(translate('en', 'income.emptyTitle'))).toBeTruthy()
    })
    expect(screen.queryByTestId('transactions-summary')).toBeNull()
  })

  it('is hidden with no entries at all', async () => {
    renderPage()

    await waitFor(() => {
      expect(screen.getByText(translate('en', 'transactions.emptyTitle'))).toBeTruthy()
    })
    expect(screen.queryByTestId('transactions-summary')).toBeNull()
  })

  it('is hidden while the entries load', async () => {
    incomeItems.push(inc('i1', 500))
    vi.mocked(getAllExpenses).mockReturnValueOnce(new Promise(() => {}))
    renderPage()

    await screen.findByTestId('transactions-page')
    await waitFor(() => expect(getAllIncome).toHaveBeenCalled())
    await act(() => new Promise((r) => setTimeout(r, 0)))
    await act(() => new Promise((r) => setTimeout(r, 0)))
    expect(screen.queryByTestId('transactions-summary')).toBeNull()
  })

  it('is hidden on a query error', async () => {
    items.push(exp('e1', 100))
    vi.mocked(getAllExpenses).mockRejectedValueOnce(new Error('boom'))
    renderPage()

    await screen.findByTestId('query-error')
    expect(screen.queryByTestId('transactions-summary')).toBeNull()
  })
})

describe('transactions page: income rows and layout', () => {
  beforeEach(() => {
    items.push(exp('e1', 100, { description: 'Lunch' }))
    incomeItems.push(inc('i1', 1000, { description: 'Paycheck' }))
  })

  it('income rows show "+" in the positive chart token, expense rows do not', async () => {
    renderPage()

    const incomeRow = await screen.findByTestId('income-row')
    const expenseRow = screen.getByTestId('transaction-row')
    const incomeAmount = within(incomeRow).getByTestId('entry-amount')
    const expenseAmount = within(expenseRow).getByTestId('entry-amount')
    expect(incomeAmount.textContent).toBe(`+${money(1000)}`)
    expect(incomeAmount.className.split(/\s+/)).toContain('text-chart-positive')
    expect(expenseAmount.textContent).toBe(money(100))
    expect(expenseAmount.className.split(/\s+/)).not.toContain('text-chart-positive')
  })

  it('lists both kinds in one table with the kind-specific testids', async () => {
    renderPage()

    await screen.findByTestId('income-row')
    expect(screen.getAllByTestId('entries-table')).toHaveLength(1)
    expect(screen.getAllByTestId('transaction-row')).toHaveLength(1)
    expect(screen.getAllByTestId('income-row')).toHaveLength(1)
    expect(screen.getByTestId('income-row').getAttribute('data-entry-key')).toBe('income-i1')
    expect(screen.getByTestId('transaction-row').getAttribute('data-entry-key')).toBe('expense-e1')
  })

  it('phone DOM order: type filter, chip, summary, table card, then the FAB', async () => {
    search = { type: 'income' }
    renderPage()

    const summary = await screen.findByTestId('transactions-summary')
    const typeFilter = screen.getByTestId('transactions-type-filter')
    const chip = screen.getByTestId('transactions-filter-chip')
    const table = screen.getByTestId('entries-table')
    const fab = screen.getByTestId('transactions-add-fab')
    expect(follows(typeFilter, chip)).toBe(true)
    expect(follows(chip, summary)).toBe(true)
    expect(follows(summary, table)).toBe(true)
    expect(follows(table, fab)).toBe(true)
  })

  it('mounts every section once and uses no lg:hidden duplicate', async () => {
    renderPage()

    await screen.findByTestId('transactions-summary')
    for (const id of [
      'transactions-summary',
      'transactions-type-filter',
      'transactions-add-btn',
      'transactions-add-fab',
      'entries-table',
    ]) {
      expect(screen.getAllByTestId(id), id).toHaveLength(1)
    }
    const page = screen.getByTestId('transactions-page')
    for (const el of [page, ...Array.from(page.querySelectorAll('*'))]) {
      expect((el.getAttribute('class') ?? '').split(/\s+/)).not.toContain('lg:hidden')
    }
  })

  it('the PageContainer carries no own max-w / px / mx beyond the shared frame', async () => {
    renderPage()

    const page = await screen.findByTestId('transactions-page')
    expect(page.getAttribute('data-page-container')).toBe('full')
  })
})
