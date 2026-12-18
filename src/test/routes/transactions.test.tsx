// CONTRACT_GAP: the add menu is a hand-rolled disclosure (no DropdownMenu or
//   Popover exists in src/components/ui); it is found through the testids
//   transactions-add-menu / transactions-add-expense / transactions-add-income
//   declared in the contract. Escape and an outside pointerdown close it (plan
//   Approach section 7, D4).
//
// The transactions route approach, the fake testids and the search / navigate
// harness are specified in the Interface Contract (route: /transactions). No
// router is mounted, so both Route.useSearch and Route.useNavigate are spied.
// The search lives in a tiny external store that the spied useSearch subscribes
// to, so a navigate call re-renders the page the way the router would.
// Page-width additions: the page renders inside a full-width PageContainer
// that keeps its old vertical spacing, min height and animation.
//
// The merged page: the table is replaced by a fake EntriesTable (fake-row with
// data-entry-key `${kind}-${id}`), and the localDb mock now also has the income
// functions. Every case of the old file is kept; the header Add button with
// All now opens the add menu first.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Category, Expense, IncomeEntry } from '@/lib/domain'
import type { TransactionsSearch } from '@/lib/expenseDraft'
import type { ListEntry } from '@/lib/transactionsList'
import { translate } from '@/i18n/core'
import {
  addExpense,
  addIncome,
  deleteExpense,
  deleteIncome,
  getAllExpenses,
  updateExpense,
} from '@/lib/localDb'
import { computeGate } from '@/lib/vaultSession'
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
  deleteExpense: vi.fn((id: string) => {
    const index = items.findIndex((e) => e.id === id)
    if (index !== -1) items.splice(index, 1)
    return Promise.resolve()
  }),
  deleteIncome: vi.fn((id: string) => {
    const index = incomeItems.findIndex((e) => e.id === id)
    if (index !== -1) incomeItems.splice(index, 1)
    return Promise.resolve()
  }),
  updateExpense: vi.fn(),
  addExpense: vi.fn(),
  addRepeatingExpense: vi.fn(),
  addIncome: vi.fn(),
  addRepeatingIncome: vi.fn(),
  updateIncome: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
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
    onDelete,
    onEdit,
  }: {
    entries: Array<ListEntry>
    onDelete: (item: ListEntry) => void
    onEdit: (item: ListEntry) => void
  }) => (
    <div data-testid="fake-entries-table">
      {entries.map((item) => (
        <div
          data-testid="fake-row"
          data-entry-key={`${item.kind}-${item.entry.id}`}
          key={`${item.kind}-${item.entry.id}`}
        >
          <button data-testid="fake-row-delete" onClick={() => onDelete(item)} />
          <button data-testid="fake-row-edit" onClick={() => onEdit(item)} />
        </div>
      ))}
    </div>
  ),
}))

// The search the page reads, and the listeners of the pages showing it.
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

const BASE_TIME = Date.UTC(2024, 0, 31, 12, 0, 0)

function fill(count: number) {
  items.length = 0
  for (let i = 0; i < count; i++) {
    items.push({
      id: `e${i}`,
      amount: 10 + i,
      currency: 'UAH',
      categoryId: 'cat-food',
      // Distinct, descending createdAt.
      createdAt: new Date(BASE_TIME - i * 3_600_000).toISOString(),
    })
  }
}

// Income entries half an hour older than the expense of the same index, so the
// merged list alternates e0, i0, e1, i1, ...
function fillIncome(count: number) {
  incomeItems.length = 0
  for (let i = 0; i < count; i++) {
    incomeItems.push({
      id: `i${i}`,
      amount: 500 + i,
      currency: 'UAH',
      categoryId: 'ic-salary',
      createdAt: new Date(BASE_TIME - i * 3_600_000 - 1_800_000).toISOString(),
    })
  }
}

function renderPage() {
  const Page = Route.options.component
  if (!Page) throw new Error('transactions route has no component')
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  )
}

const shownKeys = () =>
  screen.queryAllByTestId('fake-row').map((r) => r.getAttribute('data-entry-key'))

beforeEach(() => {
  vi.clearAllMocks()
  search = {}
  listeners.clear()
  incomeItems.length = 0
  categoryItems.length = 0
  categoryItems.push(
    { id: 'cat-food', name: 'Food', icon: '🍔' },
    { id: 'cat-coffee', name: 'Coffee', icon: '☕' },
    { id: 'cat-server', name: 'Server Costs', icon: '🖥️', defaultCurrency: 'USD' },
  )
  incomeCategoryItems.length = 0
  incomeCategoryItems.push(
    { id: 'ic-salary', name: 'Salary', icon: '💼' },
    { id: 'ic-gift', name: 'Gifts', icon: '🎁' },
  )
  vi.spyOn(Route, 'useSearch').mockImplementation(useFakeSearch)
  vi.spyOn(Route, 'useNavigate').mockReturnValue(navigate as never)
})

describe('transactions page clamps the page index (#5)', () => {
  beforeEach(() => {
    fill(31)
  })

  it('falls back to the last page when the only row on the current page is deleted', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(15)
    })

    fireEvent.click(screen.getByTestId('fake-pagination-next'))
    fireEvent.click(screen.getByTestId('fake-pagination-next'))
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(1)
    })

    fireEvent.click(screen.getByTestId('fake-row-delete'))

    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(15)
    })
    const pagination = screen.getByTestId('fake-pagination')
    expect(pagination.getAttribute('data-page-index')).toBe('1')
    expect(pagination.getAttribute('data-total-pages')).toBe('2')
  })

  it('shows the first page for a small list and does not clamp prematurely', async () => {
    fill(20)
    renderPage()

    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(15)
    })
    expect(
      screen.getByTestId('fake-pagination').getAttribute('data-page-index'),
    ).toBe('0')

    fireEvent.click(screen.getByTestId('fake-pagination-next'))

    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(5)
    })
    expect(
      screen.getByTestId('fake-pagination').getAttribute('data-page-index'),
    ).toBe('1')
  })
})

describe('transactions page lists expenses and income together (AC2)', () => {
  beforeEach(() => {
    fill(10)
    fillIncome(10)
  })

  it('shows both kinds in one list, newest first, 15 per page', async () => {
    renderPage()

    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(15)
    })
    expect(shownKeys()).toEqual([
      'expense-e0',
      'income-i0',
      'expense-e1',
      'income-i1',
      'expense-e2',
      'income-i2',
      'expense-e3',
      'income-i3',
      'expense-e4',
      'income-i4',
      'expense-e5',
      'income-i5',
      'expense-e6',
      'income-i6',
      'expense-e7',
    ])
    const pagination = screen.getByTestId('fake-pagination')
    expect(pagination.getAttribute('data-total-pages')).toBe('2')
  })

  it('the next page continues the same merged order across pages', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(15)
    })

    fireEvent.click(screen.getByTestId('fake-pagination-next'))

    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(5)
    })
    expect(shownKeys()).toEqual([
      'income-i7',
      'expense-e8',
      'income-i8',
      'expense-e9',
      'income-i9',
    ])
  })

  it('a newer income entry sorts above the expenses', async () => {
    incomeItems.push({
      id: 'i-newest',
      amount: 9,
      currency: 'UAH',
      categoryId: 'ic-salary',
      createdAt: new Date(BASE_TIME + 3_600_000).toISOString(),
    })
    renderPage()

    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(15)
    })
    expect(shownKeys()[0]).toBe('income-i-newest')
    expect(shownKeys()[1]).toBe('expense-e0')
  })

  it('loads both lists and both category lists', async () => {
    renderPage()

    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(15)
    })
    const localDb = await import('@/lib/localDb')
    expect(localDb.getAllExpenses).toHaveBeenCalled()
    expect(localDb.getAllIncome).toHaveBeenCalled()
    expect(localDb.getAllCategories).toHaveBeenCalled()
    expect(localDb.getAllIncomeCategories).toHaveBeenCalled()
  })

  it('the heading stays "Transactions"', async () => {
    renderPage()

    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(15)
    })
    expect(screen.getByTestId('transactions-page').textContent).toContain(
      translate('en', 'transactions.title'),
    )
    expect(screen.queryByTestId('income-page')).toBeNull()
  })
})

describe('transactions page: Add transaction button and FAB', () => {
  beforeEach(() => {
    fill(3)
  })

  it('shows both buttons, no menu and no drawer by default', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })

    expect(screen.getByTestId('transactions-add-btn').textContent).toContain(
      'Add transaction',
    )
    expect(
      screen.getByTestId('transactions-add-fab').getAttribute('aria-label'),
    ).toBe('Add transaction')
    expect(screen.queryByTestId('expense-drawer')).toBeNull()
    expect(screen.queryByTestId('income-drawer')).toBeNull()
    expect(screen.queryByTestId('transactions-add-menu')).toBeNull()
  })

  it('with All, the button opens the add menu instead of navigating', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })
    expect(screen.getByTestId('transactions-add-btn').getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(screen.getByTestId('transactions-add-btn'))

    expect(navigate).not.toHaveBeenCalled()
    const menu = screen.getByTestId('transactions-add-menu')
    expect(menu.getAttribute('role')).toBe('group')
    expect(menu.getAttribute('aria-label')).toBe(translate('en', 'transactions.addMenu.label'))
    expect(screen.getByTestId('transactions-add-btn').getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByTestId('transactions-add-expense').textContent).toContain(
      translate('en', 'transactions.addMenu.expense'),
    )
    expect(screen.getByTestId('transactions-add-income').textContent).toContain(
      translate('en', 'transactions.addMenu.income'),
    )
  })

  it('a second click on the button closes the menu again', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })

    fireEvent.click(screen.getByTestId('transactions-add-btn'))
    fireEvent.click(screen.getByTestId('transactions-add-btn'))

    expect(screen.queryByTestId('transactions-add-menu')).toBeNull()
    expect(screen.getByTestId('transactions-add-btn').getAttribute('aria-expanded')).toBe('false')
  })

  it('the menu Expense item navigates to ?add=expense and the drawer opens with the amount focused', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })

    fireEvent.click(screen.getByTestId('transactions-add-btn'))
    fireEvent.click(screen.getByTestId('transactions-add-expense'))

    expect(navigate).toHaveBeenCalledTimes(1)
    expect(navigate).toHaveBeenCalledWith({ search: { add: 'expense' } })
    const drawer = await screen.findByTestId('expense-drawer')
    expect(drawer.getAttribute('data-mode')).toBe('add')
    expect(screen.queryByTestId('income-drawer')).toBeNull()
    expect(screen.queryByTestId('transactions-add-menu')).toBeNull()
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByTestId('drawer-amount'))
    })
  })

  it('the menu Income item navigates to ?add=income and the income drawer opens', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })

    fireEvent.click(screen.getByTestId('transactions-add-btn'))
    fireEvent.click(screen.getByTestId('transactions-add-income'))

    expect(navigate).toHaveBeenCalledTimes(1)
    expect(navigate).toHaveBeenCalledWith({ search: { add: 'income' } })
    const drawer = await screen.findByTestId('income-drawer')
    expect(drawer.getAttribute('data-mode')).toBe('add')
    expect(screen.queryByTestId('expense-drawer')).toBeNull()
    expect(screen.queryByTestId('transactions-add-menu')).toBeNull()
  })

  it('the floating button opens the same menu with All', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })

    fireEvent.click(screen.getByTestId('transactions-add-fab'))

    expect(navigate).not.toHaveBeenCalled()
    expect(screen.getAllByTestId('transactions-add-menu')).toHaveLength(1)
    fireEvent.click(screen.getByTestId('transactions-add-expense'))
    expect(navigate).toHaveBeenCalledWith({ search: { add: 'expense' } })
    expect((await screen.findByTestId('expense-drawer')).getAttribute('data-mode')).toBe(
      'add',
    )
  })

  it('Escape closes the menu without navigating', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })
    fireEvent.click(screen.getByTestId('transactions-add-btn'))
    expect(screen.getByTestId('transactions-add-menu')).toBeTruthy()

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(screen.queryByTestId('transactions-add-menu')).toBeNull()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('a pointerdown outside the menu closes it', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })
    fireEvent.click(screen.getByTestId('transactions-add-btn'))

    fireEvent.pointerDown(screen.getAllByTestId('fake-row')[0])

    expect(screen.queryByTestId('transactions-add-menu')).toBeNull()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('a pointerdown inside the menu does not close it', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })
    fireEvent.click(screen.getByTestId('transactions-add-btn'))

    fireEvent.pointerDown(screen.getByTestId('transactions-add-menu'))

    expect(screen.getByTestId('transactions-add-menu')).toBeTruthy()
  })

  it('keeps the button when the expenses fail to load', async () => {
    vi.mocked(getAllExpenses).mockRejectedValueOnce(new Error('boom'))
    renderPage()

    await screen.findByTestId('query-error')

    expect(screen.getByTestId('transactions-add-btn')).toBeTruthy()
  })
})

describe('transactions page: add buttons with a single type', () => {
  beforeEach(() => {
    fill(3)
    fillIncome(2)
  })

  it('with type=expense the button opens the expense drawer directly', async () => {
    search = { type: 'expense' }
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })

    fireEvent.click(screen.getByTestId('transactions-add-btn'))

    expect(screen.queryByTestId('transactions-add-menu')).toBeNull()
    expect(navigate).toHaveBeenCalledTimes(1)
    expect(navigate).toHaveBeenCalledWith({ search: { add: 'expense' } })
    expect((await screen.findByTestId('expense-drawer')).getAttribute('data-mode')).toBe('add')
  })

  it('with type=income the button opens the income drawer directly', async () => {
    search = { type: 'income' }
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(2)
    })

    fireEvent.click(screen.getByTestId('transactions-add-btn'))

    expect(screen.queryByTestId('transactions-add-menu')).toBeNull()
    expect(navigate).toHaveBeenCalledTimes(1)
    expect(navigate).toHaveBeenCalledWith({ search: { add: 'income' } })
    expect((await screen.findByTestId('income-drawer')).getAttribute('data-mode')).toBe('add')
  })

  it('the floating button follows the type too', async () => {
    search = { type: 'income' }
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(2)
    })

    fireEvent.click(screen.getByTestId('transactions-add-fab'))

    expect(navigate).toHaveBeenCalledWith({ search: { add: 'income' } })
    expect(screen.queryByTestId('transactions-add-menu')).toBeNull()
    expect(await screen.findByTestId('income-drawer')).toBeTruthy()
  })

  it('a single type has no aria-expanded on the button', async () => {
    search = { type: 'expense' }
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })

    expect(screen.getByTestId('transactions-add-btn').getAttribute('aria-expanded')).not.toBe('true')
  })
})

describe('transactions page: the drawer follows the URL', () => {
  beforeEach(() => {
    fill(3)
  })

  it('opens the add drawer when the page mounts with ?add=expense (also after an unlock)', async () => {
    const locked = computeGate({
      mounted: true,
      phase: 'locked',
      createRequested: false,
      pathname: '/transactions',
    })
    expect(locked.showChildren).toBe(false)
    const unlocked = computeGate({
      mounted: true,
      phase: 'unlocked',
      createRequested: false,
      pathname: '/transactions',
    })
    expect(unlocked.showChildren).toBe(true)
    search = { add: 'expense' }

    renderPage()

    const drawer = await screen.findByTestId('expense-drawer')
    expect(drawer.getAttribute('data-mode')).toBe('add')
    expect(navigate).not.toHaveBeenCalled()
  })

  it('prefills the drawer from the URL params', async () => {
    search = {
      add: 'expense',
      category: 'cat-coffee',
      amount: '12.5',
      currency: 'EUR',
      description: 'Tea',
    }

    renderPage()

    await screen.findByTestId('expense-drawer')
    expect(screen.getByTestId<HTMLInputElement>('drawer-amount').value).toBe('12.5')
    expect(screen.getByTestId<HTMLInputElement>('drawer-description').value).toBe('Tea')
    expect(screen.getByTestId('drawer-currency-EUR').getAttribute('aria-pressed')).toBe(
      'true',
    )
    await waitFor(() => {
      expect(screen.getByTestId('drawer-category-cat-coffee').getAttribute('aria-checked')).toBe(
        'true',
      )
    })
  })

  it('opens the income drawer when the page mounts with ?add=income', async () => {
    search = { add: 'income' }

    renderPage()

    const drawer = await screen.findByTestId('income-drawer')
    expect(drawer.getAttribute('data-mode')).toBe('add')
    expect(screen.queryByTestId('expense-drawer')).toBeNull()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('a row edit button navigates to ?edit=<id> and opens the edit drawer with that expense', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })

    fireEvent.click(screen.getAllByTestId('fake-row-edit')[1])

    expect(navigate).toHaveBeenCalledWith({ search: { edit: 'e1' } })
    const drawer = await screen.findByTestId('expense-drawer')
    expect(drawer.getAttribute('data-mode')).toBe('edit')
    expect(screen.getByTestId<HTMLInputElement>('drawer-amount').value).toBe('11')
    expect(
      screen.getByTestId('drawer-category-cat-food').getAttribute('aria-checked'),
    ).toBe('true')
  })

  it('opens the edit drawer of another row with its own values', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })

    fireEvent.click(screen.getAllByTestId('fake-row-edit')[2])

    await screen.findByTestId('expense-drawer')
    expect(screen.getByTestId<HTMLInputElement>('drawer-amount').value).toBe('12')
  })

  it('an income row edit button navigates to ?edit=<id>&kind=income and opens the income drawer', async () => {
    fillIncome(2)
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(5)
    })

    // Newest first: e0, i0, e1, i1, e2.
    fireEvent.click(screen.getAllByTestId('fake-row-edit')[1])

    expect(navigate).toHaveBeenCalledWith({ search: { edit: 'i0', kind: 'income' } })
    const drawer = await screen.findByTestId('income-drawer')
    expect(drawer.getAttribute('data-mode')).toBe('edit')
    expect(screen.queryByTestId('expense-drawer')).toBeNull()
    expect(screen.getByTestId<HTMLInputElement>('income-drawer-amount').value).toBe('500')
  })

  it('opens the edit drawer when the page mounts with ?edit=<id>', async () => {
    search = { edit: 'e0' }

    renderPage()

    const drawer = await screen.findByTestId('expense-drawer')
    expect(drawer.getAttribute('data-mode')).toBe('edit')
    expect(screen.getByTestId<HTMLInputElement>('drawer-amount').value).toBe('10')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('an expense id without kind does not open an income entry of the same id', async () => {
    fillIncome(1)
    items.push({
      id: 'i0',
      amount: 77,
      currency: 'UAH',
      categoryId: 'cat-food',
      createdAt: new Date(BASE_TIME - 99 * 3_600_000).toISOString(),
    })
    search = { edit: 'i0' }

    renderPage()

    const drawer = await screen.findByTestId('expense-drawer')
    expect(drawer.getAttribute('data-mode')).toBe('edit')
    expect(screen.getByTestId<HTMLInputElement>('drawer-amount').value).toBe('77')
    expect(screen.queryByTestId('income-drawer')).toBeNull()
  })

  it('waits for the expenses to load before judging ?edit=<id>', async () => {
    let release: (list: Array<Expense>) => void = () => {}
    const pending = new Promise<Array<Expense>>((resolve) => {
      release = resolve
    })
    vi.mocked(getAllExpenses).mockImplementationOnce(() => pending)
    search = { edit: 'e0' }

    renderPage()
    await act(async () => {
      await Promise.resolve()
    })

    expect(toast.error).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
    expect(screen.queryByTestId('expense-drawer')).toBeNull()

    await act(async () => {
      release([...items])
      await pending
    })

    const drawer = await screen.findByTestId('expense-drawer')
    expect(drawer.getAttribute('data-mode')).toBe('edit')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('toasts once and drops the param for an unknown edit id', async () => {
    search = { edit: 'nope' }

    renderPage()

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Transaction not found')
    })
    expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    await act(async () => {
      await Promise.resolve()
    })
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(navigate).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('expense-drawer')).toBeNull()
    expect(search).toEqual({})
  })

  it('closing with Cancel removes the params with a replace', async () => {
    search = { add: 'expense' }
    renderPage()
    await screen.findByTestId('expense-drawer')

    fireEvent.click(screen.getByTestId('drawer-cancel'))

    expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    await waitFor(() => {
      expect(screen.queryByTestId('expense-drawer')).toBeNull()
    })
  })

  it('closing with Escape removes the params with a replace', async () => {
    search = { edit: 'e0' }
    renderPage()
    await screen.findByTestId('expense-drawer')

    fireEvent.keyDown(screen.getByTestId('drawer-amount'), { key: 'Escape' })

    expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    await waitFor(() => {
      expect(screen.queryByTestId('expense-drawer')).toBeNull()
    })
    expect(updateExpense).not.toHaveBeenCalled()
  })

  it('closing the income drawer with Cancel removes the params with a replace', async () => {
    search = { add: 'income' }
    renderPage()
    await screen.findByTestId('income-drawer')

    fireEvent.click(screen.getByTestId('income-drawer-cancel'))

    expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    await waitFor(() => {
      expect(screen.queryByTestId('income-drawer')).toBeNull()
    })
  })

  it('follows the URL when it changes (the back button)', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })
    expect(screen.queryByTestId('expense-drawer')).toBeNull()

    setSearch({ add: 'expense' })
    expect(await screen.findByTestId('expense-drawer')).toBeTruthy()

    setSearch({})
    await waitFor(() => {
      expect(screen.queryByTestId('expense-drawer')).toBeNull()
    })
  })

  it('saving from the drawer adds the expense, refreshes the list and closes', async () => {
    vi.mocked(addExpense).mockResolvedValue({
      id: 'new1',
      amount: 65,
      currency: 'UAH',
      categoryId: 'cat-coffee',
      createdAt: new Date().toISOString(),
    })
    search = { add: 'expense' }
    renderPage()
    await screen.findByTestId('expense-drawer')
    await waitFor(() => expect(getAllExpenses).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByTestId('drawer-category-cat-coffee'))
    fireEvent.change(screen.getByTestId('drawer-amount'), { target: { value: '65' } })

    fireEvent.click(screen.getByTestId('drawer-save'))

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addExpense).mock.calls[0][0]).toMatchObject({
      amount: 65,
      categoryId: 'cat-coffee',
    })
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    })
    expect(toast.success).toHaveBeenCalledWith('Expense saved')
    await waitFor(() => {
      expect(vi.mocked(getAllExpenses).mock.calls.length).toBeGreaterThan(1)
    })
  })

  it('saving an income add from the drawer calls addIncome and closes', async () => {
    vi.mocked(addIncome).mockResolvedValue({
      id: 'new-i',
      amount: 321,
      currency: 'UAH',
      categoryId: 'ic-salary',
      createdAt: new Date().toISOString(),
    })
    search = { add: 'income' }
    renderPage()
    await screen.findByTestId('income-drawer')
    fireEvent.change(screen.getByTestId('income-drawer-amount'), { target: { value: '321' } })

    fireEvent.click(screen.getByTestId('income-drawer-save'))

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addIncome).mock.calls[0][0]).toMatchObject({ amount: 321 })
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    })
    expect(toast.success).toHaveBeenCalledWith(translate('en', 'toasts.incomeSaved'))
  })

  it('saving an edit updates that expense by id and createdAt', async () => {
    vi.mocked(updateExpense).mockResolvedValue(items[0])
    search = { edit: 'e0' }
    renderPage()
    await screen.findByTestId('expense-drawer')
    fireEvent.change(screen.getByTestId('drawer-amount'), { target: { value: '99' } })

    fireEvent.click(screen.getByTestId('drawer-save'))

    await waitFor(() => expect(updateExpense).toHaveBeenCalledTimes(1))
    expect(updateExpense).toHaveBeenCalledWith(
      'e0',
      items[0].createdAt,
      expect.objectContaining({ amount: 99 }),
    )
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    })
    expect(toast.success).toHaveBeenCalledWith('Transaction updated')
  })

  it('deleting from the edit drawer removes the row and closes', async () => {
    search = { edit: 'e1' }
    renderPage()
    await screen.findByTestId('expense-drawer')
    const createdAt = items[1].createdAt

    fireEvent.click(screen.getByTestId('drawer-delete'))
    fireEvent.click(screen.getByTestId('drawer-delete-confirm'))

    await waitFor(() => expect(deleteExpense).toHaveBeenCalledWith('e1', createdAt))
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    })
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(2)
    })
  })

  it('the row delete button still deletes without the drawer', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })

    fireEvent.click(screen.getAllByTestId('fake-row-delete')[0])

    await waitFor(() => expect(deleteExpense).toHaveBeenCalledTimes(1))
    expect(deleteExpense).toHaveBeenCalledWith('e0', expect.any(String))
    expect(deleteIncome).not.toHaveBeenCalled()
    expect(screen.queryByTestId('expense-drawer')).toBeNull()
  })

  it('the row delete button of an income row calls deleteIncome and toasts', async () => {
    fillIncome(1)
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(4)
    })

    // Newest first: e0, i0, e1, e2.
    fireEvent.click(screen.getAllByTestId('fake-row-delete')[1])

    await waitFor(() => expect(deleteIncome).toHaveBeenCalledTimes(1))
    expect(deleteIncome).toHaveBeenCalledWith('i0')
    expect(deleteExpense).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(translate('en', 'toasts.incomeDeleted'))
    })
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })
    expect(shownKeys()).not.toContain('income-i0')
  })
})

describe('transactions page: page container', () => {
  beforeEach(() => {
    fill(3)
  })

  it('renders inside a full-width PageContainer that keeps spacing, min height and animation', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })

    const page = screen.getByTestId('transactions-page')
    expect(page.getAttribute('data-page-container')).toBe('full')
    const classes = page.className.split(/\s+/)
    for (const token of [
      'max-w-6xl',
      'mx-auto',
      'px-4',
      'md:px-8',
      'py-4',
      'md:py-8',
      'min-h-screen',
      'animate-in',
      'fade-in',
    ]) {
      expect(classes, token).toContain(token)
    }
    expect(classes).not.toContain('pt-6')
    expect(classes).not.toContain('p-4')
  })

  it('the rows and the Add button are inside the page container', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })

    const page = screen.getByTestId('transactions-page')
    expect(page.contains(screen.getByTestId('transactions-add-btn'))).toBe(true)
    for (const row of screen.getAllByTestId('fake-row')) expect(page.contains(row)).toBe(true)
  })

  it('the add menu stays inside the page container when open', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })

    fireEvent.click(screen.getByTestId('transactions-add-btn'))

    expect(
      screen.getByTestId('transactions-page').contains(screen.getByTestId('transactions-add-menu')),
    ).toBe(true)
  })
})
