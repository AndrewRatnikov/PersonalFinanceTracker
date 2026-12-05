// CONTRACT_GAP: the expense id of a fake row is exposed through a plain
//   data-expense-id attribute on the test-only fake-row element (not a test id).
// CONTRACT_GAP: the exact toast / drawer behaviour is out of scope here; the
//   ExpenseDrawer is replaced by a component that renders nothing.
//
// The /transactions URL filter (from / to / optional category): which rows
// show, the one removable chip, independence from the category dropdown, the
// cleanup of orphaned or unknown params, and the add / edit exceptions.
//
// Harness as in transactions.test.tsx: no router is mounted, Route.useSearch
// and Route.useNavigate are spied, and the search lives in a tiny store the
// spied hook subscribes to, so a navigate call re-renders the page like the
// router would. "Today" is fixed with fake timers that only fake Date.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChangeEvent } from 'react'

import type { Category, Expense } from '@/lib/domain'
import type { TransactionsSearch } from '@/lib/expenseDraft'
import { setLang } from '@/i18n/core'
import { formatPeriodLabel } from '@/lib/analyticsPeriod'
import { Route } from '@/routes/transactions'

const { items, categoryItems } = vi.hoisted(() => ({
  items: [] as Array<Expense>,
  categoryItems: [] as Array<Category>,
}))

vi.mock('@/lib/localDb', () => ({
  getAllCategories: vi.fn(() => Promise.resolve([...categoryItems])),
  getAllExpenses: vi.fn(() => Promise.resolve([...items])),
  deleteExpense: vi.fn(() => Promise.resolve()),
  updateExpense: vi.fn(),
  addExpense: vi.fn(),
  addRepeatingExpense: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

vi.mock('@/components/transactions/ExpenseDrawer', () => ({
  ExpenseDrawer: () => null,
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
      <button
        data-testid="fake-pagination-next"
        onClick={() => onPageChange(pageIndex + 1)}
      />
    </div>
  ),
}))

vi.mock('@/components/transactions/TransactionsTable', () => ({
  TransactionsTable: ({
    transactions,
    onEdit,
    onDelete,
  }: {
    transactions: Array<Expense>
    onEdit: (expense: Expense) => void
    onDelete: (id: string, createdAt: string) => void
  }) => (
    <div>
      {transactions.map((t) => (
        <div data-testid="fake-row" data-expense-id={t.id} key={t.id}>
          <button data-testid="fake-row-edit" onClick={() => onEdit(t)} />
          <button data-testid="fake-row-delete" onClick={() => onDelete(t.id, t.createdAt)} />
        </div>
      ))}
    </div>
  ),
}))

vi.mock('@/components/transactions/CategoryFilter', () => ({
  CategoryFilter: ({
    categories,
    value,
    onChange,
  }: {
    categories: Array<Category>
    value: string | null
    onChange: (value: string) => void
  }) => (
    <select
      data-testid="fake-category-filter"
      value={value ?? 'all'}
      onChange={(e: ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)}
    >
      <option value="all">All</option>
      {categories.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  ),
}))

let search: TransactionsSearch = {}
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function useFakeSearch() {
  return useSyncExternalStore(subscribe, () => search)
}

function setSearch(next: TransactionsSearch) {
  search = next
  act(() => {
    listeners.forEach((listener) => listener())
  })
}

const navigate = vi.fn(
  (options: { search: TransactionsSearch; replace?: boolean }) => {
    search = options.search
    listeners.forEach((listener) => listener())
  },
)

function at(y: number, m: number, d: number): string {
  return new Date(y, m - 1, d, 12).toISOString()
}

function expense(id: string, createdAt: string, categoryId: string): Expense {
  return { id, amount: 10, currency: 'UAH', categoryId, createdAt }
}

function seed() {
  items.length = 0
  items.push(
    expense('nov-food', at(2026, 11, 5), 'cat-food'),
    expense('nov-coffee', at(2026, 11, 20), 'cat-coffee'),
    expense('dec-food', at(2026, 12, 2), 'cat-food'),
    expense('oct-food', at(2026, 10, 30), 'cat-food'),
  )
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

const shownIds = () =>
  screen.queryAllByTestId('fake-row').map((r) => r.getAttribute('data-expense-id'))

const NOVEMBER = { from: '2026-11-01', to: '2026-11-30' }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 4, 12))
  setLang('en', { persist: false })
  vi.clearAllMocks()
  search = {}
  listeners.clear()
  seed()
  categoryItems.length = 0
  categoryItems.push(
    { id: 'cat-food', name: 'Food', icon: '🍔' },
    { id: 'cat-coffee', name: 'Coffee', icon: '☕' },
  )
  vi.spyOn(Route, 'useSearch').mockImplementation(useFakeSearch)
  vi.spyOn(Route, 'useNavigate').mockReturnValue(navigate as never)
  window.history.replaceState(null, '', '/')
})

afterEach(() => {
  vi.useRealTimers()
  window.history.replaceState(null, '', '/')
})

describe('transactions URL filter: rows', () => {
  it('without the params every expense is listed and there is no chip', async () => {
    renderPage()

    await waitFor(() => {
      expect(shownIds()).toHaveLength(4)
    })
    expect(screen.queryByTestId('transactions-filter-chip')).toBeNull()
  })

  it('from + to keep only the expenses in the range', async () => {
    search = { ...NOVEMBER }
    renderPage()

    await waitFor(() => {
      expect(shownIds()).toEqual(['nov-food', 'nov-coffee'])
    })
  })

  it('another range gives another list', async () => {
    search = { from: '2026-12-01', to: '2026-12-04' }
    renderPage()

    await waitFor(() => {
      expect(shownIds()).toEqual(['dec-food'])
    })
  })

  it('with a category it is the range and the category together', async () => {
    search = { ...NOVEMBER, category: 'cat-food' }
    renderPage()

    await waitFor(() => {
      expect(shownIds()).toEqual(['nov-food'])
    })
  })
})

describe('transactions URL filter: chip', () => {
  it('shows the range alone without a category', async () => {
    search = { ...NOVEMBER }
    renderPage()

    const chip = await screen.findByTestId('transactions-filter-chip')
    expect(chip.textContent).toContain('November 2026')
    expect(chip.textContent).toBe(
      formatPeriodLabel({ from: '2026-11-01', to: '2026-11-30' }, '2026-12-04', 'en'),
    )
  })

  it('shows "{category} · {range}" with a category', async () => {
    search = { ...NOVEMBER, category: 'cat-food' }
    renderPage()

    const chip = await screen.findByTestId('transactions-filter-chip')
    await waitFor(() => {
      expect(chip.textContent).toBe('Food · November 2026')
    })
  })

  it('a different category gives a different chip', async () => {
    search = { ...NOVEMBER, category: 'cat-coffee' }
    renderPage()

    const chip = await screen.findByTestId('transactions-filter-chip')
    await waitFor(() => {
      expect(chip.textContent).toBe('Coffee · November 2026')
    })
  })

  it('the range is formatted like the Analytics period label', async () => {
    search = { from: '2026-09-01', to: '2026-10-20' }
    renderPage()

    const chip = await screen.findByTestId('transactions-filter-chip')
    expect(chip.textContent).toBe('1 Sep – 20 Oct 2026')
  })

  it('there is exactly one chip, and it is above the list', async () => {
    search = { ...NOVEMBER, category: 'cat-food' }
    renderPage()

    await screen.findByTestId('transactions-filter-chip')
    expect(screen.getAllByTestId('transactions-filter-chip')).toHaveLength(1)
    await waitFor(() => {
      expect(shownIds()).toHaveLength(1)
    })
    const chip = screen.getByTestId('transactions-filter-chip')
    const row = screen.getByTestId('fake-row')
    expect(chip.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('its clear button is named and removes every filter param', async () => {
    search = { ...NOVEMBER, category: 'cat-food' }
    renderPage()
    await screen.findByTestId('transactions-filter-chip')

    const clear = screen.getByTestId('transactions-filter-clear')
    expect(clear.getAttribute('aria-label')).toBe('Clear filter')
    fireEvent.click(clear)

    expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    await waitFor(() => {
      expect(screen.queryByTestId('transactions-filter-chip')).toBeNull()
    })
    expect(shownIds()).toHaveLength(4)
  })
})

describe('transactions URL filter and the category dropdown', () => {
  it('the dropdown is not driven by the URL category', async () => {
    search = { ...NOVEMBER, category: 'cat-food' }
    renderPage()

    await screen.findByTestId('transactions-filter-chip')
    expect(screen.getByTestId<HTMLSelectElement>('fake-category-filter').value).toBe('all')
  })

  it('both apply together and the dropdown never touches the URL', async () => {
    search = { ...NOVEMBER }
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toEqual(['nov-food', 'nov-coffee'])
    })

    fireEvent.change(screen.getByTestId('fake-category-filter'), {
      target: { value: 'cat-coffee' },
    })

    await waitFor(() => {
      expect(shownIds()).toEqual(['nov-coffee'])
    })
    expect(navigate).not.toHaveBeenCalled()
    expect(screen.getByTestId('transactions-filter-chip').textContent).toBe('November 2026')
  })

  it('an entry must match both the URL category and the dropdown', async () => {
    search = { ...NOVEMBER, category: 'cat-food' }
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toEqual(['nov-food'])
    })

    fireEvent.change(screen.getByTestId('fake-category-filter'), {
      target: { value: 'cat-coffee' },
    })

    await waitFor(() => {
      expect(shownIds()).toEqual([])
    })
  })

  it('clearing the chip leaves the dropdown choice alone', async () => {
    search = { ...NOVEMBER }
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toHaveLength(2)
    })
    fireEvent.change(screen.getByTestId('fake-category-filter'), {
      target: { value: 'cat-coffee' },
    })

    fireEvent.click(screen.getByTestId('transactions-filter-clear'))

    await waitFor(() => {
      expect(shownIds()).toEqual(['nov-coffee'])
    })
    expect(screen.getByTestId<HTMLSelectElement>('fake-category-filter').value).toBe('cat-coffee')
  })
})

describe('transactions URL filter: cleanup of params', () => {
  it('an unknown category is dropped on its own while the range still applies', async () => {
    search = { ...NOVEMBER, category: 'cat-nope' }
    renderPage()

    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith({ search: { ...NOVEMBER }, replace: true })
    })
    await waitFor(() => {
      expect(shownIds()).toEqual(['nov-food', 'nov-coffee'])
    })
    expect(screen.getByTestId('transactions-filter-chip').textContent).toBe('November 2026')
  })

  it('a known category is left alone', async () => {
    search = { ...NOVEMBER, category: 'cat-food' }
    renderPage()

    await waitFor(() => {
      expect(shownIds()).toEqual(['nov-food'])
    })
    expect(navigate).not.toHaveBeenCalled()
  })

  it('params the validator dropped are removed from the address bar', async () => {
    window.history.replaceState(null, '', '/transactions?from=2026-11-01')
    search = {}
    renderPage()

    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    })
  })

  it('a clean address bar is left alone', async () => {
    window.history.replaceState(null, '', '/transactions?from=2026-11-01&to=2026-11-30')
    search = { ...NOVEMBER }
    renderPage()

    await waitFor(() => {
      expect(shownIds()).toHaveLength(2)
    })
    expect(navigate).not.toHaveBeenCalled()
  })

  it('with the add drawer open the filter params are not touched', async () => {
    window.history.replaceState(
      null,
      '',
      '/transactions?add=expense&from=2026-11-01&to=2026-11-30',
    )
    search = { add: 'expense' }
    renderPage()

    await waitFor(() => {
      expect(shownIds()).toHaveLength(4)
    })
    expect(navigate).not.toHaveBeenCalled()
    expect(screen.queryByTestId('transactions-filter-chip')).toBeNull()
  })
})

describe('transactions URL filter and the drawer params', () => {
  it('add shows every expense and no chip', async () => {
    search = { add: 'expense', category: 'cat-food' }
    renderPage()

    await waitFor(() => {
      expect(shownIds()).toHaveLength(4)
    })
    expect(screen.queryByTestId('transactions-filter-chip')).toBeNull()
  })

  it('edit shows every expense and no chip', async () => {
    search = { edit: 'nov-food' }
    renderPage()

    await waitFor(() => {
      expect(shownIds()).toHaveLength(4)
    })
    expect(screen.queryByTestId('transactions-filter-chip')).toBeNull()
  })
})

describe('transactions URL filter: paging', () => {
  it('a change of filter goes back to the first page', async () => {
    items.length = 0
    for (let i = 0; i < 20; i += 1) {
      items.push(expense(`nov-${i}`, at(2026, 11, 1 + (i % 28)), 'cat-food'))
      items.push(expense(`dec-${i}`, at(2026, 12, 1 + (i % 3)), 'cat-food'))
    }
    search = { ...NOVEMBER }
    renderPage()
    await waitFor(() => {
      expect(screen.getByTestId('fake-pagination').getAttribute('data-total-pages')).toBe('2')
    })

    fireEvent.click(screen.getByTestId('fake-pagination-next'))
    await waitFor(() => {
      expect(screen.getByTestId('fake-pagination').getAttribute('data-page-index')).toBe('1')
    })

    setSearch({ from: '2026-12-01', to: '2026-12-04' })

    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row').length).toBeGreaterThan(0)
    })
    expect(screen.getByTestId('fake-pagination').getAttribute('data-page-index')).toBe('0')
  })
})
