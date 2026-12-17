// CONTRACT_GAP: the id of a fake row is exposed through plain data-entry-id /
//   data-entry-key attributes on the test-only fake-row element (not test ids).
// CONTRACT_GAP: the exact toast / drawer behaviour is out of scope here; the
//   ExpenseDrawer and the IncomeDrawer are replaced by components that render
//   nothing.
//
// The /transactions URL filter (from / to / optional category) and the new
// type filter (All / Expenses / Income): which rows show, the one removable
// chip, independence from the category dropdown, the grouped dropdown, the
// cleanup of orphaned, conflicting or unknown params, and the add / edit
// exceptions.
//
// Harness as in transactions.test.tsx: no router is mounted, Route.useSearch
// and Route.useNavigate are spied, and the search lives in a tiny store the
// spied hook subscribes to, so a navigate call re-renders the page like the
// router would. "Today" is fixed with fake timers that only fake Date.
// Rows are newest first, so the November expenses list as nov-coffee (Nov 20)
// before nov-food (Nov 5). Radix Select can't be driven in jsdom, so
// CategoryFilter is replaced by a native select (fake-category-filter) that
// renders `groups` as <optgroup label>.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChangeEvent } from 'react'

import type { Category, Expense, IncomeEntry } from '@/lib/domain'
import type { TransactionsSearch } from '@/lib/expenseDraft'
import type { CategoryFilterGroup } from '@/components/transactions/CategoryFilter'
import type { ListEntry } from '@/lib/transactionsList'
import { setLang, translate } from '@/i18n/core'
import { formatPeriodLabel } from '@/lib/analyticsPeriod'
import { getAllCategories, getAllIncomeCategories } from '@/lib/localDb'
import { Route } from '@/routes/transactions'

const { items, categoryItems, incomeItems, incomeCategoryItems } = vi.hoisted(() => ({
  items: [] as Array<Expense>,
  categoryItems: [] as Array<Category>,
  incomeItems: [] as Array<IncomeEntry>,
  incomeCategoryItems: [] as Array<Category>,
}))

vi.mock('@/lib/localDb', () => ({
  getAllCategories: vi.fn(() => Promise.resolve([...categoryItems])),
  getAllExpenses: vi.fn(() => Promise.resolve([...items])),
  getAllIncomeCategories: vi.fn(() => Promise.resolve([...incomeCategoryItems])),
  getAllIncome: vi.fn(() => Promise.resolve([...incomeItems])),
  deleteExpense: vi.fn(() => Promise.resolve()),
  deleteIncome: vi.fn(() => Promise.resolve()),
  updateExpense: vi.fn(),
  addExpense: vi.fn(),
  addRepeatingExpense: vi.fn(),
  addIncome: vi.fn(),
  addRepeatingIncome: vi.fn(),
  updateIncome: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

vi.mock('@/components/transactions/ExpenseDrawer', () => ({
  ExpenseDrawer: () => null,
}))

vi.mock('@/components/income/IncomeDrawer', () => ({
  IncomeDrawer: () => null,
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

vi.mock('@/components/transactions/EntriesTable', () => ({
  EntriesTable: ({
    entries,
    onEdit,
    onDelete,
  }: {
    entries: Array<ListEntry>
    onEdit: (item: ListEntry) => void
    onDelete: (item: ListEntry) => void
  }) => (
    <div data-testid="fake-entries-table">
      {entries.map((item) => (
        <div
          data-testid="fake-row"
          data-entry-id={item.entry.id}
          data-entry-key={`${item.kind}-${item.entry.id}`}
          key={`${item.kind}-${item.entry.id}`}
        >
          <button data-testid="fake-row-edit" onClick={() => onEdit(item)} />
          <button data-testid="fake-row-delete" onClick={() => onDelete(item)} />
        </div>
      ))}
    </div>
  ),
}))

vi.mock('@/components/transactions/CategoryFilter', () => ({
  CategoryFilter: ({
    categories = [],
    groups,
    value,
    onChange,
  }: {
    categories?: Array<Category>
    groups?: ReadonlyArray<CategoryFilterGroup>
    value: string | null
    onChange: (value: string) => void
  }) => (
    <select
      data-testid="fake-category-filter"
      value={value ?? 'all'}
      onChange={(e: ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)}
    >
      <option value="all">All</option>
      {groups === undefined
        ? categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))
        : groups.map((g) => (
            <optgroup key={g.kind} label={g.label} data-kind={g.kind}>
              {g.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </optgroup>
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

function income(id: string, createdAt: string, categoryId: string): IncomeEntry {
  return { id, amount: 100, currency: 'UAH', categoryId, createdAt }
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

function seedIncome() {
  incomeItems.length = 0
  incomeItems.push(
    income('nov-salary', at(2026, 11, 10), 'ic-salary'),
    income('nov-gift', at(2026, 11, 25), 'ic-gift'),
    income('oct-salary', at(2026, 10, 15), 'ic-salary'),
    income('dec-salary', at(2026, 12, 1), 'ic-salary'),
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
  screen.queryAllByTestId('fake-row').map((r) => r.getAttribute('data-entry-id'))
const shownKeys = () =>
  screen.queryAllByTestId('fake-row').map((r) => r.getAttribute('data-entry-key'))
const pressed = (id: string) => screen.getByTestId(id).getAttribute('aria-pressed')

const NOVEMBER = { from: '2026-11-01', to: '2026-11-30' }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 4, 12))
  setLang('en', { persist: false })
  vi.clearAllMocks()
  search = {}
  listeners.clear()
  seed()
  incomeItems.length = 0
  categoryItems.length = 0
  categoryItems.push(
    { id: 'cat-food', name: 'Food', icon: '🍔' },
    { id: 'cat-coffee', name: 'Coffee', icon: '☕' },
  )
  incomeCategoryItems.length = 0
  incomeCategoryItems.push(
    { id: 'ic-salary', name: 'Salary', icon: '💼' },
    { id: 'ic-gift', name: 'Gifts', icon: '🎁' },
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
      expect(shownIds()).toEqual(['nov-coffee', 'nov-food'])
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

  it('both apply together and a dropdown pick of the same kind never touches the URL', async () => {
    search = { ...NOVEMBER, type: 'expense' }
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toEqual(['nov-coffee', 'nov-food'])
    })

    fireEvent.change(screen.getByTestId('fake-category-filter'), {
      target: { value: 'cat-coffee' },
    })

    await waitFor(() => {
      expect(shownIds()).toEqual(['nov-coffee'])
    })
    expect(navigate).not.toHaveBeenCalled()
    expect(screen.getByTestId('transactions-filter-chip').textContent).toBe(
      'Expenses · November 2026',
    )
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
    search = { ...NOVEMBER, type: 'expense' }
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
      expect(shownIds()).toEqual(['nov-coffee', 'nov-food'])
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

  it('a bad type value is removed from the address bar', async () => {
    window.history.replaceState(null, '', '/transactions?type=bogus')
    search = {}
    renderPage()

    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    })
  })

  it('a stray kind param without an edit is removed from the address bar', async () => {
    window.history.replaceState(null, '', '/transactions?kind=income')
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

  it('a clean address bar with a type is left alone', async () => {
    window.history.replaceState(null, '', '/transactions?type=income')
    search = { type: 'income' }
    renderPage()

    await screen.findByTestId('transactions-filter-chip')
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

  it('add=income shows every entry of both kinds and no chip', async () => {
    seedIncome()
    search = { add: 'income' }
    renderPage()

    await waitFor(() => {
      expect(shownIds()).toHaveLength(8)
    })
    expect(screen.queryByTestId('transactions-filter-chip')).toBeNull()
  })

  it('edit + kind=income shows every entry and no chip', async () => {
    seedIncome()
    search = { edit: 'nov-salary', kind: 'income' }
    renderPage()

    await waitFor(() => {
      expect(shownIds()).toHaveLength(8)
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

describe('type filter (All / Expenses / Income)', () => {
  beforeEach(() => {
    seedIncome()
  })

  it('has the three buttons in a labelled group, All pressed without a type', async () => {
    renderPage()

    await waitFor(() => {
      expect(shownIds()).toHaveLength(8)
    })
    const group = screen.getByTestId('transactions-type-filter')
    expect(group.getAttribute('role')).toBe('group')
    expect(group.getAttribute('aria-label')).toBe(translate('en', 'transactions.type.label'))
    expect(screen.getByTestId('transactions-type-all').textContent).toBe(
      translate('en', 'transactions.type.all'),
    )
    expect(screen.getByTestId('transactions-type-expense').textContent).toBe(
      translate('en', 'transactions.type.expense'),
    )
    expect(screen.getByTestId('transactions-type-income').textContent).toBe(
      translate('en', 'transactions.type.income'),
    )
    expect(pressed('transactions-type-all')).toBe('true')
    expect(pressed('transactions-type-expense')).toBe('false')
    expect(pressed('transactions-type-income')).toBe('false')
  })

  it('with All the list has both kinds, newest first', async () => {
    renderPage()

    await waitFor(() => {
      expect(shownKeys()).toEqual([
        'expense-dec-food',
        'income-dec-salary',
        'income-nov-gift',
        'expense-nov-coffee',
        'income-nov-salary',
        'expense-nov-food',
        'expense-oct-food',
        'income-oct-salary',
      ])
    })
  })

  it('?type=income shows only income and presses Income', async () => {
    search = { type: 'income' }
    renderPage()

    await waitFor(() => {
      expect(shownKeys()).toEqual([
        'income-dec-salary',
        'income-nov-gift',
        'income-nov-salary',
        'income-oct-salary',
      ])
    })
    expect(pressed('transactions-type-income')).toBe('true')
    expect(pressed('transactions-type-all')).toBe('false')
  })

  it('?type=expense shows only expenses and presses Expenses', async () => {
    search = { type: 'expense' }
    renderPage()

    await waitFor(() => {
      expect(shownKeys()).toEqual([
        'expense-dec-food',
        'expense-nov-coffee',
        'expense-nov-food',
        'expense-oct-food',
      ])
    })
    expect(pressed('transactions-type-expense')).toBe('true')
  })

  it('Expenses writes ?type=expense with a replace and shows only expenses', async () => {
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toHaveLength(8)
    })

    fireEvent.click(screen.getByTestId('transactions-type-expense'))

    expect(navigate).toHaveBeenCalledTimes(1)
    expect(navigate).toHaveBeenCalledWith({ search: { type: 'expense' }, replace: true })
    await waitFor(() => {
      expect(shownKeys().every((k) => k?.startsWith('expense-'))).toBe(true)
    })
    expect(shownIds()).toHaveLength(4)
    expect(pressed('transactions-type-expense')).toBe('true')
  })

  it('Income writes ?type=income with a replace and shows only income', async () => {
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toHaveLength(8)
    })

    fireEvent.click(screen.getByTestId('transactions-type-income'))

    expect(navigate).toHaveBeenCalledWith({ search: { type: 'income' }, replace: true })
    await waitFor(() => {
      expect(shownKeys().every((k) => k?.startsWith('income-'))).toBe(true)
    })
    expect(shownIds()).toHaveLength(4)
  })

  it('All removes the type with a replace and lists everything again', async () => {
    search = { type: 'income' }
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toHaveLength(4)
    })

    fireEvent.click(screen.getByTestId('transactions-type-all'))

    expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    await waitFor(() => {
      expect(shownIds()).toHaveLength(8)
    })
    expect(pressed('transactions-type-all')).toBe('true')
  })

  it('clicking the type that is already set does nothing', async () => {
    search = { type: 'income' }
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toHaveLength(4)
    })

    fireEvent.click(screen.getByTestId('transactions-type-income'))

    expect(navigate).not.toHaveBeenCalled()
  })

  it('clicking All while All is set does nothing', async () => {
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toHaveLength(8)
    })

    fireEvent.click(screen.getByTestId('transactions-type-all'))

    expect(navigate).not.toHaveBeenCalled()
  })

  it('keeps the range when the type changes', async () => {
    search = { ...NOVEMBER }
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toHaveLength(4)
    })

    fireEvent.click(screen.getByTestId('transactions-type-income'))

    expect(navigate).toHaveBeenCalledWith({
      search: { ...NOVEMBER, type: 'income' },
      replace: true,
    })
    await waitFor(() => {
      expect(shownKeys()).toEqual(['income-nov-gift', 'income-nov-salary'])
    })
  })

  it('All keeps the range and drops only the type', async () => {
    search = { ...NOVEMBER, type: 'income' }
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toHaveLength(2)
    })

    fireEvent.click(screen.getByTestId('transactions-type-all'))

    expect(navigate).toHaveBeenCalledWith({ search: { ...NOVEMBER }, replace: true })
    await waitFor(() => {
      expect(shownIds()).toHaveLength(4)
    })
  })

  it('switching type keeps a URL category of that kind and drops one of the other kind', async () => {
    search = { ...NOVEMBER, category: 'ic-salary' }
    renderPage()
    await waitFor(() => {
      expect(shownKeys()).toEqual(['income-nov-salary'])
    })

    fireEvent.click(screen.getByTestId('transactions-type-income'))
    expect(navigate).toHaveBeenLastCalledWith({
      search: { ...NOVEMBER, type: 'income', category: 'ic-salary' },
      replace: true,
    })
    await waitFor(() => {
      expect(shownKeys()).toEqual(['income-nov-salary'])
    })

    fireEvent.click(screen.getByTestId('transactions-type-expense'))
    expect(navigate).toHaveBeenLastCalledWith({
      search: { ...NOVEMBER, type: 'expense' },
      replace: true,
    })
    await waitFor(() => {
      expect(shownKeys()).toEqual(['expense-nov-coffee', 'expense-nov-food'])
    })
  })

  it('a type change goes back to the first page', async () => {
    items.length = 0
    incomeItems.length = 0
    for (let i = 0; i < 20; i += 1) {
      items.push(expense(`e-${i}`, at(2026, 11, 1 + (i % 28)), 'cat-food'))
      incomeItems.push(income(`i-${i}`, at(2026, 10, 1 + (i % 28)), 'ic-salary'))
    }
    renderPage()
    await waitFor(() => {
      expect(screen.getByTestId('fake-pagination').getAttribute('data-total-pages')).toBe('3')
    })
    fireEvent.click(screen.getByTestId('fake-pagination-next'))
    await waitFor(() => {
      expect(screen.getByTestId('fake-pagination').getAttribute('data-page-index')).toBe('1')
    })

    fireEvent.click(screen.getByTestId('transactions-type-expense'))

    await waitFor(() => {
      expect(screen.getByTestId('fake-pagination').getAttribute('data-total-pages')).toBe('2')
    })
    expect(screen.getByTestId('fake-pagination').getAttribute('data-page-index')).toBe('0')
    expect(screen.getAllByTestId('fake-row')).toHaveLength(15)
  })

  it('a type change resets a dropdown pick of the other kind', async () => {
    search = { type: 'expense' }
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toHaveLength(4)
    })
    fireEvent.change(screen.getByTestId('fake-category-filter'), { target: { value: 'cat-food' } })
    await waitFor(() => {
      expect(shownIds()).toEqual(['dec-food', 'nov-food', 'oct-food'])
    })

    fireEvent.click(screen.getByTestId('transactions-type-income'))

    await waitFor(() => {
      expect(shownIds()).toHaveLength(4)
    })
    expect(screen.getByTestId<HTMLSelectElement>('fake-category-filter').value).toBe('all')
  })

  it('a type change keeps a dropdown pick of the same kind', async () => {
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toHaveLength(8)
    })
    fireEvent.change(screen.getByTestId('fake-category-filter'), {
      target: { value: 'ic-salary' },
    })
    await waitFor(() => {
      expect(search.type).toBe('income')
    })

    fireEvent.click(screen.getByTestId('transactions-type-all'))

    await waitFor(() => {
      expect(shownKeys()).toEqual(['income-dec-salary', 'income-nov-salary', 'income-oct-salary'])
    })
    expect(screen.getByTestId<HTMLSelectElement>('fake-category-filter').value).toBe('ic-salary')
  })

  it('the type buttons are in the header, before the list', async () => {
    renderPage()

    await waitFor(() => {
      expect(shownIds()).toHaveLength(8)
    })
    const group = screen.getByTestId('transactions-type-filter')
    expect(screen.getByTestId('transactions-page').contains(group)).toBe(true)
    expect(
      Boolean(group.compareDocumentPosition(screen.getAllByTestId('fake-row')[0]) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true)
  })
})

describe('category dropdown with the type filter', () => {
  beforeEach(() => {
    seedIncome()
  })

  const optionTexts = (select: HTMLSelectElement) =>
    Array.from(select.options).map((o) => o.textContent)

  it('with All it has two headed groups: Expenses then Income', async () => {
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toHaveLength(8)
    })

    const select = screen.getByTestId<HTMLSelectElement>('fake-category-filter')
    await waitFor(() => {
      expect(select.querySelectorAll('optgroup')).toHaveLength(2)
    })
    const groups = Array.from(select.querySelectorAll('optgroup'))
    expect(groups.map((g) => g.label)).toEqual([
      translate('en', 'transactions.filterGroups.expense'),
      translate('en', 'transactions.filterGroups.income'),
    ])
    expect(Array.from(groups[0].querySelectorAll('option')).map((o) => o.textContent)).toEqual([
      'Food',
      'Coffee',
    ])
    expect(Array.from(groups[1].querySelectorAll('option')).map((o) => o.textContent)).toEqual([
      'Salary',
      'Gifts',
    ])
    expect(optionTexts(select)[0]).toBe('All')
  })

  it('with type=expense only the expense categories are listed, without groups', async () => {
    search = { type: 'expense' }
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toHaveLength(4)
    })

    const select = screen.getByTestId<HTMLSelectElement>('fake-category-filter')
    await waitFor(() => {
      expect(optionTexts(select)).toEqual(['All', 'Food', 'Coffee'])
    })
    expect(select.querySelectorAll('optgroup')).toHaveLength(0)
  })

  it('with type=income only the income categories are listed', async () => {
    search = { type: 'income' }
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toHaveLength(4)
    })

    const select = screen.getByTestId<HTMLSelectElement>('fake-category-filter')
    await waitFor(() => {
      expect(optionTexts(select)).toEqual(['All', 'Salary', 'Gifts'])
    })
  })

  it('picking an income category with All sets type=income (replace) and filters the list', async () => {
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toHaveLength(8)
    })

    fireEvent.change(screen.getByTestId('fake-category-filter'), {
      target: { value: 'ic-gift' },
    })

    expect(navigate).toHaveBeenCalledTimes(1)
    expect(navigate).toHaveBeenCalledWith({ search: { type: 'income' }, replace: true })
    await waitFor(() => {
      expect(shownKeys()).toEqual(['income-nov-gift'])
    })
    expect(pressed('transactions-type-income')).toBe('true')
    expect(screen.getByTestId<HTMLSelectElement>('fake-category-filter').value).toBe('ic-gift')
  })

  it('picking an expense category with All sets type=expense', async () => {
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toHaveLength(8)
    })

    fireEvent.change(screen.getByTestId('fake-category-filter'), {
      target: { value: 'cat-coffee' },
    })

    expect(navigate).toHaveBeenCalledWith({ search: { type: 'expense' }, replace: true })
    await waitFor(() => {
      expect(shownKeys()).toEqual(['expense-nov-coffee'])
    })
  })

  it('picking a category keeps the URL range', async () => {
    search = { ...NOVEMBER }
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toHaveLength(4)
    })

    fireEvent.change(screen.getByTestId('fake-category-filter'), {
      target: { value: 'ic-salary' },
    })

    expect(navigate).toHaveBeenCalledWith({
      search: { ...NOVEMBER, type: 'income' },
      replace: true,
    })
    await waitFor(() => {
      expect(shownKeys()).toEqual(['income-nov-salary'])
    })
  })

  it('picking a category of the type already set does not touch the URL', async () => {
    search = { type: 'income' }
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toHaveLength(4)
    })

    fireEvent.change(screen.getByTestId('fake-category-filter'), {
      target: { value: 'ic-salary' },
    })

    await waitFor(() => {
      expect(shownKeys()).toEqual(['income-dec-salary', 'income-nov-salary', 'income-oct-salary'])
    })
    expect(navigate).not.toHaveBeenCalled()
  })

  it('picking "All" clears the dropdown and leaves the URL type alone', async () => {
    search = { type: 'income' }
    renderPage()
    await waitFor(() => {
      expect(shownIds()).toHaveLength(4)
    })
    fireEvent.change(screen.getByTestId('fake-category-filter'), { target: { value: 'ic-gift' } })
    await waitFor(() => {
      expect(shownIds()).toEqual(['nov-gift'])
    })

    fireEvent.change(screen.getByTestId('fake-category-filter'), { target: { value: 'all' } })

    await waitFor(() => {
      expect(shownIds()).toHaveLength(4)
    })
    expect(navigate).not.toHaveBeenCalled()
    expect(pressed('transactions-type-income')).toBe('true')
  })

  it('a dropdown pick goes back to the first page', async () => {
    items.length = 0
    incomeItems.length = 0
    for (let i = 0; i < 20; i += 1) {
      items.push(expense(`e-${i}`, at(2026, 11, 1 + (i % 28)), 'cat-food'))
      incomeItems.push(income(`i-${i}`, at(2026, 10, 1 + (i % 28)), 'ic-salary'))
    }
    renderPage()
    await waitFor(() => {
      expect(screen.getByTestId('fake-pagination').getAttribute('data-total-pages')).toBe('3')
    })
    fireEvent.click(screen.getByTestId('fake-pagination-next'))
    await waitFor(() => {
      expect(screen.getByTestId('fake-pagination').getAttribute('data-page-index')).toBe('1')
    })

    fireEvent.change(screen.getByTestId('fake-category-filter'), { target: { value: 'ic-salary' } })

    await waitFor(() => {
      expect(screen.getByTestId('fake-pagination').getAttribute('data-page-index')).toBe('0')
    })
  })
})

describe('type and the URL filter chip', () => {
  beforeEach(() => {
    seedIncome()
  })

  it('a lone ?type=income shows the chip "Income" and lists only income', async () => {
    search = { type: 'income' }
    renderPage()

    const chip = await screen.findByTestId('transactions-filter-chip')
    expect(chip.textContent).toBe(translate('en', 'transactions.chipType.income'))
    expect(chip.textContent).toBe('Income')
    await waitFor(() => {
      expect(shownIds()).toHaveLength(4)
    })
  })

  it('a lone ?type=expense shows the chip "Expenses"', async () => {
    search = { type: 'expense' }
    renderPage()

    const chip = await screen.findByTestId('transactions-filter-chip')
    expect(chip.textContent).toBe('Expenses')
  })

  it('the chip puts the type first: "{type} · {range}"', async () => {
    search = { ...NOVEMBER, type: 'income' }
    renderPage()

    const chip = await screen.findByTestId('transactions-filter-chip')
    expect(chip.textContent).toBe('Income · November 2026')
    await waitFor(() => {
      expect(shownKeys()).toEqual(['income-nov-gift', 'income-nov-salary'])
    })
  })

  it('an income category in a range filters income and shows "{type} · {category} · {range}"', async () => {
    search = { ...NOVEMBER, type: 'income', category: 'ic-salary' }
    renderPage()

    const chip = await screen.findByTestId('transactions-filter-chip')
    await waitFor(() => {
      expect(chip.textContent).toBe('Income · Salary · November 2026')
    })
    await waitFor(() => {
      expect(shownKeys()).toEqual(['income-nov-salary'])
    })
    expect(navigate).not.toHaveBeenCalled()
  })

  it('a category without a type uses the category kind for the list only', async () => {
    search = { ...NOVEMBER, category: 'ic-salary' }
    renderPage()

    await waitFor(() => {
      expect(shownKeys()).toEqual(['income-nov-salary'])
    })
    const chip = screen.getByTestId('transactions-filter-chip')
    expect(chip.textContent).toBe('Salary · November 2026')
    expect(pressed('transactions-type-all')).toBe('true')
    expect(pressed('transactions-type-income')).toBe('false')
    expect(navigate).not.toHaveBeenCalled()
  })

  it('an expense category without a type lists expenses only, though income exists in the range', async () => {
    search = { ...NOVEMBER, category: 'cat-coffee' }
    renderPage()

    await waitFor(() => {
      expect(shownKeys()).toEqual(['expense-nov-coffee'])
    })
  })

  it('clear removes type, from, to and category in one replace', async () => {
    search = { ...NOVEMBER, type: 'income', category: 'ic-salary' }
    renderPage()
    await screen.findByTestId('transactions-filter-chip')

    fireEvent.click(screen.getByTestId('transactions-filter-clear'))

    expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    await waitFor(() => {
      expect(screen.queryByTestId('transactions-filter-chip')).toBeNull()
    })
    expect(shownIds()).toHaveLength(8)
    expect(pressed('transactions-type-all')).toBe('true')
  })

  it('clear on a lone type removes it', async () => {
    search = { type: 'income' }
    renderPage()
    await screen.findByTestId('transactions-filter-chip')

    fireEvent.click(screen.getByTestId('transactions-filter-clear'))

    expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    await waitFor(() => {
      expect(shownIds()).toHaveLength(8)
    })
  })

  it('has no chip with All and no range', async () => {
    renderPage()

    await waitFor(() => {
      expect(shownIds()).toHaveLength(8)
    })
    expect(screen.queryByTestId('transactions-filter-chip')).toBeNull()
  })

  it('has no chip while an add or edit param is present', async () => {
    search = { add: 'income' }
    renderPage()

    await waitFor(() => {
      expect(shownIds()).toHaveLength(8)
    })
    expect(screen.queryByTestId('transactions-filter-chip')).toBeNull()
  })
})

describe('category cleanup once both category lists have loaded', () => {
  beforeEach(() => {
    seedIncome()
  })

  it('an unknown category with a type is dropped and the type stays', async () => {
    search = { ...NOVEMBER, type: 'income', category: 'nope' }
    renderPage()

    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith({
        search: { ...NOVEMBER, type: 'income' },
        replace: true,
      })
    })
    await waitFor(() => {
      expect(shownKeys()).toEqual(['income-nov-gift', 'income-nov-salary'])
    })
  })

  it('an unknown id is not dropped while the income categories are still loading', async () => {
    vi.mocked(getAllIncomeCategories).mockReturnValueOnce(new Promise(() => {}))
    search = { ...NOVEMBER, category: 'ic-salary' }
    renderPage()

    await waitFor(() => {
      expect(shownKeys()).toEqual(['income-nov-salary'])
    })
    await waitFor(() => expect(getAllCategories).toHaveBeenCalled())
    await act(() => new Promise((r) => setTimeout(r, 0)))
    await act(() => new Promise((r) => setTimeout(r, 0)))
    expect(navigate).not.toHaveBeenCalled()
  })

  it('an income category id is known (not dropped) once both lists loaded', async () => {
    search = { ...NOVEMBER, category: 'ic-salary' }
    renderPage()

    await waitFor(() => {
      expect(shownKeys()).toEqual(['income-nov-salary'])
    })
    expect(navigate).not.toHaveBeenCalled()
  })

  it('a category of the other kind than the type is dropped, keeping the type and range', async () => {
    search = { ...NOVEMBER, type: 'income', category: 'cat-food' }
    renderPage()

    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith({
        search: { ...NOVEMBER, type: 'income' },
        replace: true,
      })
    })
    await waitFor(() => {
      expect(shownKeys()).toEqual(['income-nov-gift', 'income-nov-salary'])
    })
  })

  it('the same conflict the other way round is dropped too', async () => {
    search = { ...NOVEMBER, type: 'expense', category: 'ic-salary' }
    renderPage()

    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith({
        search: { ...NOVEMBER, type: 'expense' },
        replace: true,
      })
    })
    await waitFor(() => {
      expect(shownKeys()).toEqual(['expense-nov-coffee', 'expense-nov-food'])
    })
  })

  it('a category matching its type is left alone', async () => {
    search = { ...NOVEMBER, type: 'expense', category: 'cat-food' }
    renderPage()

    await waitFor(() => {
      expect(shownKeys()).toEqual(['expense-nov-food'])
    })
    expect(navigate).not.toHaveBeenCalled()
  })
})
