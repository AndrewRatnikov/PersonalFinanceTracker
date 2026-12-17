// No CONTRACT_GAPs: the URL-driven Income drawer (?add=income, ?edit=<id>&kind=
// income, the space param, the cross-space lookup and the toasts) is specified
// in plan Approach section 7 (Drawers, Unknown edit id, Space param).
//
// Rewrite of src/test/routes/income.drawer.test.tsx against /transactions, case
// for case: the page is /transactions, an income edit carries `kind: 'income'`,
// the add buttons are reached through ?type=income (a single type opens the
// drawer directly; the add menu with All is covered in transactions.test.tsx).
// No router is mounted, so Route.useSearch and Route.useNavigate are spied; the
// search lives in a small external store the spied useSearch subscribes to, so a
// navigate call re-renders the page the way the router would.
//
// The real IncomeDrawer is rendered; EntriesTable and the pagination are
// replaced by fakes. The Link to Settings is a plain anchor.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type * as ReactRouter from '@tanstack/react-router'

import type { Category, IncomeEntry } from '@/lib/domain'
import type { TransactionsSearch } from '@/lib/expenseDraft'
import type { ActiveSpaceState } from '@/lib/spaces/switcher'
import type { ListEntry } from '@/lib/transactionsList'
import { setLang, translate } from '@/i18n/core'
import { buildMemberDirectory } from '@/lib/memberStats'
import { SpaceSwitchProvider } from '@/lib/spaces/switcher'
import { addIncome, addRepeatingIncome, updateIncome } from '@/lib/localDb'
import { Route } from '@/routes/transactions'

const h = vi.hoisted(() => ({
  personal: [] as Array<unknown>,
  family: [] as Array<unknown>,
}))
const fam = vi.hoisted(() => ({
  getAllIncome: vi.fn(),
  getAllIncomeCategories: vi.fn(),
  getAllExpenses: vi.fn(),
  getAllCategories: vi.fn(),
  addIncome: vi.fn(),
  addRepeatingIncome: vi.fn(),
  updateIncome: vi.fn(),
  deleteIncome: vi.fn(),
}))

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>()
  return {
    ...actual,
    Link: ({ to, children, ...rest }: { to: string; children?: ReactNode; [key: string]: unknown }) => (
      <a href={to} {...rest}>
        {children}
      </a>
    ),
  }
})
vi.mock('@/lib/localDb', () => ({
  getAllIncome: vi.fn(() => Promise.resolve([...h.personal])),
  getAllIncomeCategories: vi.fn(),
  getAllExpenses: vi.fn(() => Promise.resolve([])),
  getAllCategories: vi.fn(() => Promise.resolve([])),
  addIncome: vi.fn(),
  addRepeatingIncome: vi.fn(),
  updateIncome: vi.fn(),
  deleteIncome: vi.fn(),
  addExpense: vi.fn(),
  addRepeatingExpense: vi.fn(),
  updateExpense: vi.fn(),
  deleteExpense: vi.fn(),
  moveRecords: vi.fn(),
  spaceDb: vi.fn(() => fam),
}))
vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))
vi.mock('@/components/transactions/TransactionsPagination', () => ({
  TransactionsPagination: () => <div data-testid="fake-pagination" />,
}))
vi.mock('@/components/transactions/EntriesTable', () => ({
  EntriesTable: ({
    entries,
    onEdit,
  }: {
    entries: Array<ListEntry>
    onEdit: (item: ListEntry) => void
  }) => (
    <div data-testid="fake-entries-table">
      {entries.map((item) => (
        <div
          data-testid="fake-row"
          data-entry-key={`${item.kind}-${item.entry.id}`}
          key={`${item.kind}-${item.entry.id}`}
        >
          <button data-testid="fake-row-edit" onClick={() => onEdit(item)} />
        </div>
      ))}
    </div>
  ),
}))

const FAMILY = { id: 'fam-1', name: 'Our home', role: 'owner' as const, readOnly: false }
const DIR = buildMemberDirectory(
  [
    { id: 'u-me', displayName: 'Andrii', color: 'var(--chart-1)' },
    { id: 'u-olena', displayName: 'Olena', color: 'var(--chart-2)' },
  ],
  ['u-me', 'u-olena'],
  'u-me',
)
const CATEGORIES: Array<Category> = [
  { id: 'ic1', name: 'Salary', icon: '💼' },
  { id: 'ic2', name: 'Other', icon: '🪙' },
]

const switchTo = vi.fn()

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

function setSearch(next: TransactionsSearch) {
  search = next
  act(() => {
    listeners.forEach((listener) => listener())
  })
}

const navigate = vi.fn((options: { search: TransactionsSearch; replace?: boolean }) => {
  search = options.search
  listeners.forEach((listener) => listener())
})

function inc(id: string, amount: number, extra: Partial<IncomeEntry> = {}): IncomeEntry {
  return {
    id,
    categoryId: 'ic1',
    amount,
    currency: 'UAH',
    createdAt: new Date(Date.UTC(2026, 9, 20, 12, 0, 0) - amount * 60_000).toISOString(),
    ...extra,
  }
}

function familyValue(extra: Partial<ActiveSpaceState> = {}): Partial<ActiveSpaceState> {
  return { spaceId: 'fam-1', family: FAMILY, directory: DIR, memberId: 'u-me', switchTo, ...extra }
}

function renderPage(value: Partial<ActiveSpaceState> = { spaceId: 'personal', family: null }) {
  const Page = Route.options.component
  if (!Page) throw new Error('no component')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <SpaceSwitchProvider value={{ switchTo, ...value }}>
        <Page />
      </SpaceSwitchProvider>
    </QueryClientProvider>,
  )
}

const amountInput = () => screen.getByTestId<HTMLInputElement>('income-drawer-amount')

beforeEach(async () => {
  vi.clearAllMocks()
  setLang('en', { persist: false })
  search = { type: 'income' }
  listeners.clear()
  h.personal = [inc('p1', 101), inc('p2', 202, { description: 'Second' })]
  h.family = [inc('f1', 301), inc('f2', 402)]
  const localDb = await import('@/lib/localDb')
  vi.mocked(localDb.getAllIncomeCategories).mockResolvedValue(CATEGORIES)
  vi.mocked(localDb.getAllIncome).mockImplementation(() => Promise.resolve([...h.personal] as Array<IncomeEntry>))
  fam.getAllIncome.mockImplementation(() => Promise.resolve([...h.family]))
  fam.getAllIncomeCategories.mockResolvedValue(CATEGORIES)
  fam.getAllExpenses.mockResolvedValue([])
  fam.getAllCategories.mockResolvedValue([])
  fam.addIncome.mockResolvedValue(inc('new', 1))
  vi.mocked(addIncome).mockResolvedValue(inc('new', 1))
  vi.mocked(addRepeatingIncome).mockResolvedValue(inc('new', 1))
  vi.mocked(updateIncome).mockResolvedValue(inc('p1', 1))
  vi.spyOn(Route, 'useSearch').mockImplementation(useFakeSearch)
  vi.spyOn(Route, 'useNavigate').mockReturnValue(navigate as never)
})

afterEach(() => {
  cleanup()
})

describe('income drawer from the URL: opening', () => {
  it('no drawer params means no drawer', async () => {
    renderPage()

    await waitFor(() => expect(screen.getAllByTestId('fake-row')).toHaveLength(2))
    expect(screen.queryByTestId('income-drawer')).toBeNull()
    expect(screen.queryByTestId('expense-drawer')).toBeNull()
  })

  it('?add=income opens the drawer in add mode', async () => {
    search = { add: 'income' }
    renderPage()

    const drawer = await screen.findByTestId('income-drawer')
    expect(drawer.getAttribute('data-mode')).toBe('add')
    expect(screen.getByTestId('income-drawer-title').textContent).toBe(
      translate('en', 'income.addTitle'),
    )
    expect(screen.queryByTestId('expense-drawer')).toBeNull()
  })

  it('the Add button opens the drawer through the URL', async () => {
    renderPage()
    await waitFor(() => expect(screen.getAllByTestId('fake-row')).toHaveLength(2))

    fireEvent.click(screen.getByTestId('transactions-add-btn'))

    expect(navigate).toHaveBeenCalledWith({ search: { add: 'income' } })
    expect((await screen.findByTestId('income-drawer')).getAttribute('data-mode')).toBe('add')
  })

  it('the FAB opens the drawer through the URL', async () => {
    renderPage()

    fireEvent.click(await screen.findByTestId('transactions-add-fab'))

    expect((await screen.findByTestId('income-drawer')).getAttribute('data-mode')).toBe('add')
  })

  it('does not mount the drawer while the categories are loading', async () => {
    const localDb = await import('@/lib/localDb')
    vi.mocked(localDb.getAllIncomeCategories).mockReturnValue(new Promise(() => {}))
    search = { add: 'income' }
    renderPage()

    await waitFor(() => expect(screen.getAllByTestId('fake-row')).toHaveLength(2))
    expect(screen.queryByTestId('income-drawer')).toBeNull()
    expect(screen.queryByTestId('income-form-no-categories')).toBeNull()
  })

  it('does not mount the drawer when a query failed', async () => {
    const localDb = await import('@/lib/localDb')
    vi.mocked(localDb.getAllIncomeCategories).mockRejectedValue(new Error('boom'))
    search = { add: 'income' }
    renderPage()

    await screen.findByTestId('query-error')
    expect(screen.queryByTestId('income-drawer')).toBeNull()
  })

  it('shows the Settings link when there are no income categories', async () => {
    const localDb = await import('@/lib/localDb')
    vi.mocked(localDb.getAllIncomeCategories).mockResolvedValue([])
    search = { add: 'income' }
    renderPage()

    expect(await screen.findByTestId('income-form-no-categories')).toBeTruthy()
    expect(screen.getByTestId<HTMLButtonElement>('income-drawer-save').disabled).toBe(true)
  })

  it('the row edit opens the edit drawer prefilled with that entry', async () => {
    renderPage()
    await waitFor(() => expect(screen.getAllByTestId('fake-row')).toHaveLength(2))

    // Newest first: p1 (101) is newer than p2 (202 minutes earlier is older).
    fireEvent.click(screen.getAllByTestId('fake-row-edit')[1])

    const drawer = await screen.findByTestId('income-drawer')
    expect(drawer.getAttribute('data-mode')).toBe('edit')
    expect(amountInput().value).toBe('202')
    expect(screen.getByTestId<HTMLInputElement>('income-drawer-description').value).toBe('Second')
    expect(navigate).toHaveBeenCalledWith({ search: { edit: 'p2', kind: 'income' } })
  })

  it('?edit=<id>&kind=income opens the edit drawer with that entry, another id shows another entry', async () => {
    search = { edit: 'p1', kind: 'income' }
    renderPage()

    await screen.findByTestId('income-drawer')
    expect(amountInput().value).toBe('101')
    cleanup()

    search = { edit: 'p2', kind: 'income' }
    renderPage()
    await screen.findByTestId('income-drawer')
    expect(amountInput().value).toBe('202')
  })

  it('?edit=<id> without kind never opens the income drawer', async () => {
    search = { edit: 'p1' }
    renderPage()

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(translate('en', 'toasts.transactionNotFound'))
    })
    expect(screen.queryByTestId('income-drawer')).toBeNull()
  })
})

describe('income drawer from the URL: closing', () => {
  it('Cancel clears the params with a replace and closes the drawer', async () => {
    search = { add: 'income' }
    renderPage()
    await screen.findByTestId('income-drawer')

    fireEvent.click(screen.getByTestId('income-drawer-cancel'))

    expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    await waitFor(() => expect(screen.queryByTestId('income-drawer')).toBeNull())
  })

  it('the browser Back (search back to {}) closes the drawer', async () => {
    search = { add: 'income' }
    renderPage()
    await screen.findByTestId('income-drawer')

    setSearch({})

    await waitFor(() => expect(screen.queryByTestId('income-drawer')).toBeNull())
  })

  it('closing an edit drawer does not toast not-found', async () => {
    search = { edit: 'p1', kind: 'income' }
    renderPage()
    await screen.findByTestId('income-drawer')

    fireEvent.click(screen.getByTestId('income-drawer-cancel'))

    await waitFor(() => expect(screen.queryByTestId('income-drawer')).toBeNull())
    expect(toast.error).not.toHaveBeenCalled()
  })
})

describe('income drawer from the URL: saving', () => {
  it('a valid add saves, closes the drawer and clears the URL', async () => {
    search = { add: 'income' }
    renderPage()
    await screen.findByTestId('income-drawer')
    fireEvent.change(amountInput(), { target: { value: '321' } })

    fireEvent.click(screen.getByTestId('income-drawer-save'))

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addIncome).mock.calls[0][0]).toMatchObject({
      categoryId: 'ic1',
      amount: 321,
      currency: 'UAH',
    })
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true }))
    await waitFor(() => expect(screen.queryByTestId('income-drawer')).toBeNull())
    expect(toast.success).toHaveBeenCalledWith(translate('en', 'toasts.incomeSaved'))
  })

  it('a valid edit calls updateIncome with the id and closes', async () => {
    search = { edit: 'p2', kind: 'income' }
    renderPage()
    await screen.findByTestId('income-drawer')
    fireEvent.change(amountInput(), { target: { value: '555' } })

    fireEvent.click(screen.getByTestId('income-drawer-save'))

    await waitFor(() => expect(updateIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateIncome).mock.calls[0][0]).toBe('p2')
    expect(vi.mocked(updateIncome).mock.calls[0][1]).toMatchObject({ amount: 555 })
    await waitFor(() => expect(screen.queryByTestId('income-drawer')).toBeNull())
    expect(toast.success).toHaveBeenCalledWith(translate('en', 'toasts.incomeUpdated'))
  })
})

describe('income URL: unknown ?edit', () => {
  it('toasts not-found once, after the list has loaded, and drops the param', async () => {
    search = { edit: 'nowhere', kind: 'income' }
    renderPage()

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(translate('en', 'toasts.incomeNotFound')),
    )
    expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    expect(screen.queryByTestId('income-drawer')).toBeNull()
    await waitFor(() => expect(screen.getAllByTestId('fake-row')).toHaveLength(2))
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(toast.error).not.toHaveBeenCalledWith(translate('en', 'toasts.transactionNotFound'))
  })

  it('an unknown expense id keeps its own message', async () => {
    search = { edit: 'nowhere' }
    renderPage()

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(translate('en', 'toasts.transactionNotFound')),
    )
    expect(toast.error).not.toHaveBeenCalledWith(translate('en', 'toasts.incomeNotFound'))
  })

  it('does not toast while the income list is still loading', async () => {
    const localDb = await import('@/lib/localDb')
    vi.mocked(localDb.getAllIncome).mockReturnValue(new Promise(() => {}))
    search = { edit: 'nowhere', kind: 'income' }
    renderPage()

    await screen.findByTestId('transactions-page')
    await waitFor(() => expect(localDb.getAllExpenses).toHaveBeenCalled())
    await act(() => new Promise((r) => setTimeout(r, 0)))
    await act(() => new Promise((r) => setTimeout(r, 0)))
    expect(toast.error).not.toHaveBeenCalled()
    expect(screen.queryByTestId('income-drawer')).toBeNull()
  })

  it('without a Family only the active space is searched', async () => {
    search = { edit: 'f2', kind: 'income' }
    renderPage({ spaceId: 'personal', family: null })

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(translate('en', 'toasts.incomeNotFound')),
    )
    expect(fam.getAllIncome).not.toHaveBeenCalled()
    expect(switchTo).not.toHaveBeenCalled()
  })
})

describe('income URL: cross-space edit', () => {
  it('finds the id in the other space, switches and toasts, keeping ?edit and kind', async () => {
    search = { edit: 'f2', kind: 'income' }
    renderPage({ spaceId: 'personal', family: FAMILY })

    await waitFor(() => expect(switchTo).toHaveBeenCalledWith('fam-1'))
    expect(toast).toHaveBeenCalledWith(translate('en', 'space.switchedTo', { name: 'Our home' }))
    expect(toast.error).not.toHaveBeenCalled()
    expect(search).toEqual({ edit: 'f2', kind: 'income' })
  })

  it('an id in the active space needs no switch', async () => {
    search = { edit: 'p1', kind: 'income' }
    renderPage({ spaceId: 'personal', family: FAMILY })

    await screen.findByTestId('income-drawer')
    expect(switchTo).not.toHaveBeenCalled()
    expect(fam.getAllIncome).not.toHaveBeenCalled()
  })

  it('an id in neither space gives the not-found toast, and no switch', async () => {
    search = { edit: 'nowhere', kind: 'income' }
    renderPage({ spaceId: 'personal', family: FAMILY })

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(translate('en', 'toasts.incomeNotFound')),
    )
    expect(fam.getAllIncome).toHaveBeenCalled()
    expect(switchTo).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledTimes(1)
  })

  it('a failed lookup in the other space counts as not found', async () => {
    fam.getAllIncome.mockRejectedValue(new Error('read failed'))
    search = { edit: 'f2', kind: 'income' }
    renderPage({ spaceId: 'personal', family: FAMILY })

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(translate('en', 'toasts.incomeNotFound')),
    )
    expect(switchTo).not.toHaveBeenCalled()
  })

  it('from the Family, an id of Personal switches to personal', async () => {
    search = { edit: 'p2', kind: 'income' }
    renderPage(familyValue())

    await waitFor(() => expect(switchTo).toHaveBeenCalledWith('personal'))
  })
})

describe('income URL: space param', () => {
  it('?add=income&space=family while in Personal switches first and strips the param', async () => {
    search = { add: 'income', space: 'family' }
    renderPage({ spaceId: 'personal', family: FAMILY })

    await waitFor(() => expect(switchTo).toHaveBeenCalledWith('fam-1'))
    await waitFor(() => expect(navigate).toHaveBeenCalled())
    expect(navigate).toHaveBeenCalledWith({ search: { add: 'income' }, replace: true })
    expect(navigate).toHaveBeenCalledTimes(1)
  })

  it('?space=personal while in the Family switches to Personal', async () => {
    search = { add: 'income', space: 'personal' }
    renderPage(familyValue())

    await waitFor(() => expect(switchTo).toHaveBeenCalledWith('personal'))
    expect(navigate).toHaveBeenCalledWith({ search: { add: 'income' }, replace: true })
  })

  it('a space equal to the active one is only stripped, no switch', async () => {
    search = { add: 'income', space: 'family' }
    renderPage(familyValue())

    await waitFor(() => expect(navigate).toHaveBeenCalled())
    expect(switchTo).not.toHaveBeenCalled()
    expect(navigate).toHaveBeenCalledWith({ search: { add: 'income' }, replace: true })
  })

  it('does not open the drawer before the space param is handled', async () => {
    navigate.mockImplementationOnce(() => undefined)
    search = { add: 'income', space: 'family' }
    renderPage({ spaceId: 'personal', family: FAMILY })

    await waitFor(() => expect(switchTo).toHaveBeenCalledWith('fam-1'))
    expect(screen.queryByTestId('income-drawer')).toBeNull()
  })

  it('without a Family the param is ignored and nothing navigates', async () => {
    search = { add: 'income', space: 'family' }
    renderPage({ spaceId: 'personal', family: null })

    await screen.findByTestId('income-drawer')
    expect(switchTo).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('?add=income alone opens the drawer in the active space', async () => {
    search = { add: 'income' }
    renderPage(familyValue())

    await screen.findByTestId('income-drawer')
    expect(switchTo).not.toHaveBeenCalled()
    expect(screen.getByTestId('paid-by-select')).toBeTruthy()
  })
})

describe('income drawer: read-only space', () => {
  it('disables the header Add button and the FAB', async () => {
    renderPage(familyValue({ readOnly: true }))
    await waitFor(() => expect(screen.getAllByTestId('fake-row')).toHaveLength(2))

    expect(screen.getByTestId<HTMLButtonElement>('transactions-add-btn').disabled).toBe(true)
    expect(screen.getByTestId<HTMLButtonElement>('transactions-add-fab').disabled).toBe(true)
    fireEvent.click(screen.getByTestId('transactions-add-btn'))
    expect(navigate).not.toHaveBeenCalled()
  })

  it('a healthy space keeps them enabled', async () => {
    renderPage(familyValue())
    await waitFor(() => expect(screen.getAllByTestId('fake-row')).toHaveLength(2))

    expect(screen.getByTestId<HTMLButtonElement>('transactions-add-btn').disabled).toBe(false)
    expect(screen.getByTestId<HTMLButtonElement>('transactions-add-fab').disabled).toBe(false)
  })
})
