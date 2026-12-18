// CONTRACT_GAP: the header Add button keeps its label "Add transaction" in
//   every type (plan Risks (d)), so the old "Add income" label assertion
//   becomes an assertion on the income behaviour of the button.
//
// Rewrite of src/test/routes/income.test.tsx against /transactions with
// ?type=income (the Income page is gone; /income only redirects). Mapping:
//   - clamping of the page index          -> "income list clamps the page index"
//   - layout matches Transactions         -> "income type layout"
//   - add and edit navigation             -> "income add and edit navigation"
//     (?add=income, ?edit=<id>&kind=income)
//   - category filter (incl. the reset on a space switch, and "does not touch
//     the URL" which now holds for a pick of the type already set)
//                                         -> "income category filter"
//   - query errors (income / categories)  -> "income query errors"
//   - page container                      -> "income page container"
// No router is mounted, so Route.useSearch and Route.useNavigate are spied (the
// search lives in a small external store). The IncomeDrawer itself is covered
// in transactions.incomeDrawer.test.tsx and IncomeDrawer*.test.tsx.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChangeEvent, ReactNode } from 'react'
import type * as ReactRouter from '@tanstack/react-router'

import type { Category, IncomeEntry } from '@/lib/domain'
import type { TransactionsSearch } from '@/lib/expenseDraft'
import type { ActiveSpaceState } from '@/lib/spaces/switcher'
import type { CategoryFilterGroup } from '@/components/transactions/CategoryFilter'
import type { ListEntry } from '@/lib/transactionsList'
import { translate } from '@/i18n/core'
import { SpaceSwitchProvider } from '@/lib/spaces/switcher'
import { Route } from '@/routes/transactions'
import { getAllIncome, getAllIncomeCategories } from '@/lib/localDb'

const { items, famHandle } = vi.hoisted(() => ({
  items: [] as Array<IncomeEntry>,
  famHandle: {
    getAllExpenses: () => Promise.resolve([]),
    getAllCategories: () => Promise.resolve([]),
    getAllIncome: () => Promise.resolve([] as Array<unknown>),
    getAllIncomeCategories: () => Promise.resolve([] as Array<unknown>),
  },
}))

vi.mock('@/lib/localDb', () => ({
  getAllExpenses: vi.fn(() => Promise.resolve([])),
  getAllCategories: vi.fn(() => Promise.resolve([])),
  getAllIncome: vi.fn(),
  getAllIncomeCategories: vi.fn(),
  addIncome: vi.fn(),
  addRepeatingIncome: vi.fn(),
  updateIncome: vi.fn(),
  addExpense: vi.fn(),
  addRepeatingExpense: vi.fn(),
  updateExpense: vi.fn(),
  deleteExpense: vi.fn(),
  deleteIncome: vi.fn((id: string) => {
    const index = items.findIndex((e) => e.id === id)
    if (index !== -1) items.splice(index, 1)
    return Promise.resolve()
  }),
  // The Family handle used by the space-change test.
  spaceDb: vi.fn(() => famHandle),
}))

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>()
  return {
    ...actual,
    Link: ({ to, children }: { to: string; children?: ReactNode }) => <a href={to}>{children}</a>,
  }
})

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
      {(groups === undefined ? categories : groups.flatMap((g) => g.categories)).map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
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
          data-category-id={item.entry.categoryId}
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

const CATEGORIES: Array<Category> = [
  { id: 'ic1', name: 'Salary', icon: '💼' },
  { id: 'ic2', name: 'Other', icon: '🪙' },
]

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

function fill(count: number, categoryOf: (i: number) => string = () => 'ic1') {
  items.length = 0
  for (let i = 0; i < count; i++) {
    items.push({
      id: `i${i}`,
      categoryId: categoryOf(i),
      amount: 100 + i,
      currency: 'UAH',
      createdAt: new Date(Date.UTC(2024, 0, 31, 12, 0, 0) - i * 3_600_000)
        .toISOString(),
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

const shownCategories = () =>
  screen.getAllByTestId('fake-row').map((r) => r.getAttribute('data-category-id'))

beforeEach(() => {
  vi.clearAllMocks()
  search = { type: 'income' }
  listeners.clear()
  vi.mocked(getAllIncome).mockImplementation(() => Promise.resolve([...items]))
  vi.mocked(getAllIncomeCategories).mockReset()
  vi.mocked(getAllIncomeCategories).mockResolvedValue(CATEGORIES)
  vi.spyOn(Route, 'useSearch').mockImplementation(useFakeSearch)
  vi.spyOn(Route, 'useNavigate').mockReturnValue(navigate as never)
})

describe('income list clamps the page index (#5)', () => {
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

    fireEvent.click(screen.getByTestId('fake-pagination-next'))

    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(5)
    })
    expect(
      screen.getByTestId('fake-pagination').getAttribute('data-page-index'),
    ).toBe('1')
  })
})

describe('income type layout matches Transactions', () => {
  beforeEach(() => {
    fill(2)
  })

  it('has the Add button in the header and no inline income form', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(2)
    })

    expect(screen.getByTestId('transactions-add-btn').textContent).toContain(
      translate('en', 'drawer.addTitle'),
    )
    for (const id of ['income-page', 'income-add-btn', 'income-add-fab']) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
  })

  it('the header row stacks on mobile, sits in a row from md, and holds the filter and Add together', async () => {
    renderPage()
    const add = await screen.findByTestId('transactions-add-btn')

    const header = add.closest('[class*="md:flex-row"]')
    expect(header).not.toBeNull()
    const headerTokens = header?.className.split(/\s+/) ?? []
    for (const token of ['flex', 'flex-col', 'md:flex-row', 'md:items-center', 'justify-between', 'gap-6', 'mb-8']) {
      expect(headerTokens, token).toContain(token)
    }
    expect(header?.contains(screen.getByTestId('fake-category-filter'))).toBe(true)
    expect(header?.contains(screen.getByTestId('transactions-type-filter'))).toBe(true)
  })

  it('the category filter lists the income categories of the Income type', async () => {
    renderPage()

    await waitFor(() => {
      const filter = screen.getByTestId<HTMLSelectElement>('fake-category-filter')
      expect(Array.from(filter.options).map((o) => o.textContent)).toEqual([
        'All',
        'Salary',
        'Other',
      ])
    })
  })

  it('has no member filter without a Family', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(2)
    })

    expect(screen.queryByTestId('member-filter')).toBeNull()
  })

  it('the rows and pagination sit in one full-width card', async () => {
    fill(20)
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(15)
    })

    const card = screen.getAllByTestId('fake-row')[0].closest('.overflow-hidden')
    expect(card).not.toBeNull()
    expect(card?.className.split(/\s+/)).toEqual(
      expect.arrayContaining(['border', 'shadow-sm', 'overflow-hidden']),
    )
    expect(card?.contains(screen.getByTestId('fake-pagination'))).toBe(true)
    expect(card?.contains(screen.getByTestId('transactions-add-btn'))).toBe(false)
  })

  it('has a mobile FAB with the Transactions classes', async () => {
    renderPage()

    const fab = await screen.findByTestId('transactions-add-fab')
    const tokens = fab.className.split(/\s+/)
    for (const token of ['fixed', 'right-4', 'z-40', 'h-14', 'w-14', 'rounded-full', 'shadow-lg', 'sm:hidden']) {
      expect(tokens, token).toContain(token)
    }
    expect(fab.getAttribute('aria-label')).toBe(translate('en', 'drawer.addTitle'))
  })
})

describe('income add and edit navigation', () => {
  beforeEach(() => {
    fill(3)
  })

  it('the header Add button navigates to ?add=income with the Income type', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })

    fireEvent.click(screen.getByTestId('transactions-add-btn'))

    expect(navigate).toHaveBeenCalledTimes(1)
    expect(navigate).toHaveBeenCalledWith({ search: { add: 'income' } })
  })

  it('the FAB navigates to ?add=income too', async () => {
    renderPage()

    fireEvent.click(await screen.findByTestId('transactions-add-fab'))

    expect(navigate).toHaveBeenCalledWith({ search: { add: 'income' } })
  })

  it('a row edit navigates to ?edit=<id>&kind=income of that row', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })

    fireEvent.click(screen.getAllByTestId('fake-row-edit')[1])

    expect(navigate).toHaveBeenCalledWith({ search: { edit: 'i1', kind: 'income' } })
    await waitFor(() => {
      expect(screen.getByTestId('income-drawer')).toBeTruthy()
    })
    expect(screen.queryByTestId('expense-drawer')).toBeNull()
  })

  it('another row edit navigates with its own id', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(3)
    })

    fireEvent.click(screen.getAllByTestId('fake-row-edit')[2])

    expect(navigate).toHaveBeenLastCalledWith({ search: { edit: 'i2', kind: 'income' } })
  })
})

describe('income category filter', () => {
  // The 20 newest rows are Salary, the 20 oldest Other.
  beforeEach(() => {
    fill(40, (i) => (i < 20 ? 'ic1' : 'ic2'))
  })

  it('filters the rows by category and "all" shows them again', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(15)
    })
    expect(new Set(shownCategories())).toEqual(new Set(['ic1']))

    fireEvent.change(screen.getByTestId('fake-category-filter'), { target: { value: 'ic2' } })

    await waitFor(() => {
      expect(new Set(shownCategories())).toEqual(new Set(['ic2']))
    })
    expect(screen.getByTestId('fake-pagination').getAttribute('data-total-pages')).toBe('2')

    fireEvent.change(screen.getByTestId('fake-category-filter'), { target: { value: 'all' } })

    await waitFor(() => {
      expect(screen.getByTestId('fake-pagination').getAttribute('data-total-pages')).toBe('3')
    })
    expect(new Set(shownCategories())).toEqual(new Set(['ic1']))
  })

  it('changing the filter resets to the first page (not just clamps)', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(15)
    })
    fireEvent.click(screen.getByTestId('fake-pagination-next'))
    fireEvent.click(screen.getByTestId('fake-pagination-next'))
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(10)
    })

    fireEvent.change(screen.getByTestId('fake-category-filter'), { target: { value: 'ic2' } })

    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(15)
    })
    expect(screen.getByTestId('fake-pagination').getAttribute('data-page-index')).toBe('0')
  })

  it('resets the filter when the active space changes', async () => {
    const Page = Route.options.component
    if (!Page) throw new Error('transactions route has no component')
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const ui = (value: Partial<ActiveSpaceState>) => (
      <QueryClientProvider client={client}>
        <SpaceSwitchProvider value={{ switchTo: vi.fn(), ...value }}>
          <Page />
        </SpaceSwitchProvider>
      </QueryClientProvider>
    )
    const view = render(ui({ spaceId: 'personal', family: null }))
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(15)
    })
    fireEvent.change(screen.getByTestId('fake-category-filter'), { target: { value: 'ic2' } })
    await waitFor(() => {
      expect(screen.getByTestId<HTMLSelectElement>('fake-category-filter').value).toBe('ic2')
    })

    act(() => {
      view.rerender(
        ui({
          spaceId: 'fam-1',
          family: { id: 'fam-1', name: 'Our home', role: 'owner', readOnly: false },
        }),
      )
    })

    await waitFor(() => {
      expect(screen.getByTestId<HTMLSelectElement>('fake-category-filter').value).toBe('all')
    })
  })

  it('the category filter does not touch the URL when the type is already Income', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(15)
    })

    fireEvent.change(screen.getByTestId('fake-category-filter'), { target: { value: 'ic2' } })

    await waitFor(() => {
      expect(new Set(shownCategories())).toEqual(new Set(['ic2']))
    })
    expect(navigate).not.toHaveBeenCalled()
  })

  it('with All a pick does set the type to Income (by design)', async () => {
    search = {}
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(15)
    })

    fireEvent.change(screen.getByTestId('fake-category-filter'), { target: { value: 'ic2' } })

    await waitFor(() => {
      expect(new Set(shownCategories())).toEqual(new Set(['ic2']))
    })
    expect(navigate).toHaveBeenCalledWith({ search: { type: 'income' }, replace: true })
  })
})

describe('income query errors', () => {
  beforeEach(() => {
    fill(2)
  })

  function expectErrorShell() {
    expect(screen.getByTestId('transactions-page')).toBeTruthy()
    expect(screen.queryByTestId('fake-category-filter')).toBeNull()
    expect(screen.queryByTestId('member-filter')).toBeNull()
    expect(screen.queryAllByTestId('fake-row')).toHaveLength(0)
    expect(screen.getByTestId<HTMLButtonElement>('transactions-add-btn').disabled).toBe(true)
    expect(screen.getByTestId<HTMLButtonElement>('transactions-add-fab').disabled).toBe(true)
  }

  it('a failed categories query shows one retryable error and disables Add', async () => {
    vi.mocked(getAllIncomeCategories).mockRejectedValue(new Error('read failed'))

    renderPage()

    await waitFor(() => {
      expect(screen.getByTestId('query-error')).toBeTruthy()
    })
    expectErrorShell()
    expect(screen.getAllByTestId('query-error')).toHaveLength(1)

    vi.mocked(getAllIncomeCategories).mockResolvedValue(CATEGORIES)
    fireEvent.click(screen.getByTestId('query-error-retry'))

    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(2)
    })
    expect(screen.queryByTestId('query-error')).toBeNull()
    expect(screen.getByTestId<HTMLButtonElement>('transactions-add-btn').disabled).toBe(false)
    expect(screen.getByTestId('fake-category-filter')).toBeTruthy()
  })

  it('a failed income query shows the same single error state', async () => {
    vi.mocked(getAllIncome).mockRejectedValue(new Error('boom'))

    renderPage()

    await waitFor(() => {
      expect(screen.getByTestId('query-error')).toBeTruthy()
    })
    expectErrorShell()
    expect(screen.getAllByTestId('query-error')).toHaveLength(1)
  })

  it('Retry refetches only the failed query', async () => {
    vi.mocked(getAllIncome)
      .mockRejectedValueOnce(new Error('boom'))
      .mockImplementation(() => Promise.resolve([...items]))

    renderPage()
    await screen.findByTestId('query-error')
    await waitFor(() => expect(getAllIncomeCategories).toHaveBeenCalledTimes(1))
    expect(getAllIncome).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByTestId('query-error-retry'))

    await waitFor(() => expect(getAllIncome).toHaveBeenCalledTimes(2))
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(2)
    })
    expect(getAllIncomeCategories).toHaveBeenCalledTimes(1)
  })

  it('when both queries fail there is still one error state and Retry refetches both', async () => {
    vi.mocked(getAllIncome).mockRejectedValue(new Error('boom'))
    vi.mocked(getAllIncomeCategories).mockRejectedValue(new Error('boom'))

    renderPage()
    await screen.findByTestId('query-error')
    await waitFor(() => {
      expect(getAllIncome).toHaveBeenCalledTimes(1)
      expect(getAllIncomeCategories).toHaveBeenCalledTimes(1)
    })
    expect(screen.getAllByTestId('query-error')).toHaveLength(1)

    fireEvent.click(screen.getByTestId('query-error-retry'))

    await waitFor(() => {
      expect(getAllIncome).toHaveBeenCalledTimes(2)
      expect(getAllIncomeCategories).toHaveBeenCalledTimes(2)
    })
  })

  it('the error state replaces the table card', async () => {
    vi.mocked(getAllIncomeCategories).mockRejectedValue(new Error('read failed'))

    renderPage()

    const error = await screen.findByTestId('query-error')
    expect(within(screen.getByTestId('transactions-page')).getByTestId('query-error')).toBe(error)
    expect(screen.queryByTestId('fake-pagination')).toBeNull()
  })

  it('with All the Add button stays enabled and the menu disables only the income item', async () => {
    search = {}
    vi.mocked(getAllIncome).mockRejectedValue(new Error('boom'))

    renderPage()
    await screen.findByTestId('query-error')

    const add = screen.getByTestId<HTMLButtonElement>('transactions-add-btn')
    expect(add.disabled).toBe(false)
    fireEvent.click(add)
    expect(screen.getByTestId<HTMLButtonElement>('transactions-add-income').disabled).toBe(true)
    expect(screen.getByTestId<HTMLButtonElement>('transactions-add-expense').disabled).toBe(false)
  })
})

describe('income page container', () => {
  beforeEach(() => {
    fill(2)
  })

  it('renders inside a full-width PageContainer that keeps spacing, min height and animation', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(2)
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

  it('the header, the Add button and the rows are inside the page container', async () => {
    renderPage()

    const add = await screen.findByTestId('transactions-add-btn')
    await waitFor(() => {
      expect(screen.getAllByTestId('fake-row')).toHaveLength(2)
    })
    const page = screen.getByTestId('transactions-page')
    expect(page.contains(add)).toBe(true)
    for (const row of screen.getAllByTestId('fake-row')) expect(page.contains(row)).toBe(true)
  })
})
