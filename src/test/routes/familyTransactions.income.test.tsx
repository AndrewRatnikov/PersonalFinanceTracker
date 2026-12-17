// CONTRACT_GAP: none beyond the contract; the category filter (Radix Select)
//   cannot be driven in jsdom, so it is replaced by a native select
//   (fake-category-filter, a test_only id) that renders groups as flat options.
//
// Rewrite of src/test/routes/familyIncome.test.tsx against /transactions, case
// for case (the Income page is gone): the income list in a Family (chips, member
// filter in the header, move controls), bulk move of income through the merged
// page's transactions-bulk-* / transactions-select-all ids, read-only, and the
// IncomeDrawer "Received by" block (kept verbatim, opened with ?add=income).
// The IncomeTable optional-props block runs against EntriesTable with income
// items. The list is the Income type (?type=income) unless a test says
// otherwise. No router is mounted, so Route.useSearch and Route.useNavigate
// are spied (search kept in a tiny external store).

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChangeEvent, ComponentProps, ReactNode } from 'react'
import type * as ReactRouter from '@tanstack/react-router'

import type { Category, IncomeEntry } from '@/lib/domain'
import type { TransactionsSearch } from '@/lib/expenseDraft'
import type { ActiveSpaceState } from '@/lib/spaces/switcher'
import type { CategoryFilterGroup } from '@/components/transactions/CategoryFilter'
import type { ListEntry } from '@/lib/transactionsList'
import { plural, setLang, translate } from '@/i18n/core'
import { buildMemberDirectory } from '@/lib/memberStats'
import { SpaceSwitchProvider } from '@/lib/spaces/switcher'
import { addIncome, moveRecords } from '@/lib/localDb'
import { EntriesTable } from '@/components/transactions/EntriesTable'
import { Route } from '@/routes/transactions'

const h = vi.hoisted(() => ({
  personalCategories: [] as Array<unknown>,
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
  getAllIncomeCategories: vi.fn(() => Promise.resolve([...h.personalCategories])),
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
vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

const FAMILY = { id: 'fam-1', name: 'Our home', role: 'owner' as const, readOnly: false }
const DIR = buildMemberDirectory(
  [
    { id: 'u-me', displayName: 'Andrii', color: 'var(--chart-1)' },
    { id: 'u-olena', displayName: 'Olena', color: 'var(--chart-2)' },
    { id: 'u-left', displayName: 'Maksym', color: 'var(--chart-3)' },
  ],
  ['u-me', 'u-olena'],
  'u-me',
)
const CATEGORIES: Array<Category> = [{ id: 'ic1', name: 'Salary', icon: '💼' }]
const switchTo = vi.fn()
const navigate = vi.fn()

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

function inc(id: string, amount: number, paidBy?: string): IncomeEntry {
  return {
    id,
    categoryId: 'ic1',
    amount,
    currency: 'UAH',
    createdAt: new Date(Date.UTC(2026, 9, 20, 12, 0, 0) - amount * 60_000).toISOString(),
    ...(paidBy === undefined ? {} : { paidBy }),
  }
}

function familyValue(extra: Partial<ActiveSpaceState> = {}): Partial<ActiveSpaceState> {
  return { spaceId: 'fam-1', family: FAMILY, directory: DIR, memberId: 'u-me', switchTo, ...extra }
}

function renderPage(value: Partial<ActiveSpaceState>) {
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

beforeEach(() => {
  vi.clearAllMocks()
  setLang('en', { persist: false })
  search = { type: 'income' }
  listeners.clear()
  h.personalCategories = [{ id: 'ic1', name: 'Salary', icon: '💼' }]
  h.personal = [inc('pi1', 10), inc('pi2', 20)]
  h.family = [inc('fi1', 100, 'u-me'), inc('fi2', 200, 'u-olena'), inc('fi3', 300, 'u-left')]
  fam.getAllIncome.mockImplementation(() => Promise.resolve([...h.family]))
  fam.getAllIncomeCategories.mockResolvedValue(CATEGORIES)
  fam.getAllExpenses.mockResolvedValue([])
  fam.getAllCategories.mockResolvedValue([])
  fam.addIncome.mockResolvedValue(inc('new', 1, 'u-me'))
  fam.addRepeatingIncome.mockResolvedValue(inc('new', 1, 'u-me'))
  vi.mocked(moveRecords).mockResolvedValue({ moved: 1, createdCategories: 0, skipped: 0 })
  vi.spyOn(Route, 'useSearch').mockImplementation(useFakeSearch)
  vi.spyOn(Route, 'useNavigate').mockReturnValue(navigate as never)
})

afterEach(() => {
  cleanup()
  setLang('en', { persist: false })
})

describe('Family income list', () => {
  it('shows chips with the payer and a member filter including a (left) member', async () => {
    renderPage(familyValue())

    await waitFor(() => expect(screen.getAllByTestId('income-row')).toHaveLength(3))
    expect(screen.getAllByTestId('member-chip').map((c) => c.getAttribute('data-member-id')).sort()).toEqual([
      'u-left',
      'u-me',
      'u-olena',
    ])
    const options = Array.from(screen.getByTestId<HTMLSelectElement>('member-filter').options).map((o) => o.textContent)
    expect(options).toContain(translate('en', 'members.left', { name: 'Maksym' }))
    expect(options[0]).toBe(translate('en', 'members.all'))
  })

  it('the member filter narrows the rows', async () => {
    renderPage(familyValue())
    await waitFor(() => expect(screen.getAllByTestId('income-row')).toHaveLength(3))

    fireEvent.change(screen.getByTestId('member-filter'), { target: { value: 'u-me' } })
    expect(screen.getAllByTestId('income-row')).toHaveLength(1)
    fireEvent.change(screen.getByTestId('member-filter'), { target: { value: 'u-left' } })
    expect(screen.getAllByTestId('income-row')).toHaveLength(1)
    expect(screen.getByTestId('member-chip').getAttribute('aria-label')).toBe('Maksym')
  })

  it('the member filter sits in the header next to Add, not inside the table card', async () => {
    renderPage(familyValue())
    await waitFor(() => expect(screen.getAllByTestId('income-row')).toHaveLength(3))

    const filter = screen.getByTestId('member-filter')
    const add = screen.getByTestId('transactions-add-btn')
    const header = add.closest('[class*="md:flex-row"]')
    expect(header?.contains(filter)).toBe(true)
    expect(filter.closest('.overflow-hidden')).toBeNull()
    expect(screen.getAllByTestId('income-row')[0].closest('.overflow-hidden')).not.toBeNull()
  })

  it('Personal (with a Family held) shows move controls but no chips or filter', async () => {
    renderPage({ spaceId: 'personal', family: FAMILY })

    await waitFor(() => expect(screen.getAllByTestId('income-row')).toHaveLength(2))
    expect(screen.queryByTestId('member-chip')).toBeNull()
    expect(screen.queryByTestId('member-filter')).toBeNull()
    expect(screen.getAllByTestId('income-move-button')).toHaveLength(2)
  })

  it('without a Family there is no selection, move UI or member filter', async () => {
    renderPage({ spaceId: 'personal', family: null })

    await waitFor(() => expect(screen.getAllByTestId('income-row')).toHaveLength(2))
    expect(screen.queryByTestId('income-select')).toBeNull()
    expect(screen.queryByTestId('income-select-all')).toBeNull()
    expect(screen.queryByTestId('transactions-select-all')).toBeNull()
    expect(screen.queryByTestId('income-move-button')).toBeNull()
    expect(screen.queryByTestId('income-bulk-bar')).toBeNull()
    expect(screen.queryByTestId('transactions-bulk-bar')).toBeNull()
    expect(screen.queryByTestId('member-filter')).toBeNull()
  })

  it('the row edit button navigates to ?edit=<id>&kind=income', async () => {
    renderPage(familyValue())
    await waitFor(() => expect(screen.getAllByTestId('income-row')).toHaveLength(3))

    fireEvent.click(screen.getAllByTestId('income-edit-button')[0])

    expect(navigate).toHaveBeenCalledWith({ search: { edit: 'fi1', kind: 'income' } })
  })
})

describe('bulk move of income', () => {
  it('Personal to Family: select all, confirm, moveRecords with type income', async () => {
    renderPage({ spaceId: 'personal', family: FAMILY })
    await waitFor(() => expect(screen.getAllByTestId('income-row')).toHaveLength(2))

    fireEvent.click(screen.getByTestId('transactions-select-all'))
    expect(screen.getByTestId('transactions-bulk-bar').textContent).toContain(plural('move.selected', 2))
    fireEvent.click(screen.getByTestId('transactions-bulk-move'))
    expect(screen.getByTestId('move-confirm-title').textContent).toBe(
      plural('move.titleToFamily', 2, { name: 'Our home' }),
    )
    fireEvent.click(screen.getByTestId('move-confirm-btn'))

    await waitFor(() => expect(moveRecords).toHaveBeenCalledTimes(1))
    const input = vi.mocked(moveRecords).mock.calls[0][0]
    expect(input).toMatchObject({ from: 'personal', to: 'fam-1', type: 'income' })
    expect([...input.ids].sort()).toEqual(['pi1', 'pi2'])
    await waitFor(() => expect(screen.queryByTestId('transactions-bulk-bar')).toBeNull())
    expect(toast.success).toHaveBeenCalled()
  })

  it('Family to Personal moves one row from its action', async () => {
    renderPage(familyValue())
    await waitFor(() => expect(screen.getAllByTestId('income-row')).toHaveLength(3))

    fireEvent.click(screen.getAllByTestId('income-move-button')[0])
    expect(screen.getByTestId('move-confirm-text').textContent).toBe(
      translate('en', 'move.bodyToPersonal', { name: 'Our home' }),
    )
    fireEvent.click(screen.getByTestId('move-confirm-btn'))

    await waitFor(() => expect(moveRecords).toHaveBeenCalledTimes(1))
    expect(vi.mocked(moveRecords).mock.calls[0][0]).toMatchObject({ from: 'fam-1', to: 'personal', type: 'income' })
    expect(vi.mocked(moveRecords).mock.calls[0][0].ids).toHaveLength(1)
  })

  it('a failed move toasts the error and moves nothing else', async () => {
    vi.mocked(moveRecords).mockRejectedValue(new Error('refused'))
    renderPage({ spaceId: 'personal', family: FAMILY })
    await waitFor(() => expect(screen.getAllByTestId('income-row')).toHaveLength(2))
    fireEvent.click(screen.getAllByTestId('income-select')[0])
    fireEvent.click(screen.getByTestId('transactions-bulk-move'))

    fireEvent.click(screen.getByTestId('move-confirm-btn'))

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(vi.mocked(toast.error).mock.calls[0][0]).toContain('refused')
    expect(moveRecords).toHaveBeenCalledTimes(1)
  })

  it('the selection is cleared when the category filter changes', async () => {
    h.personalCategories = [
      { id: 'ic1', name: 'Salary', icon: '💼' },
      { id: 'ic2', name: 'Gifts', icon: '🎁' },
    ]
    h.personal = [inc('pi1', 10), { ...inc('pi2', 20), categoryId: 'ic2' }]
    renderPage({ spaceId: 'personal', family: FAMILY })
    await waitFor(() => expect(screen.getAllByTestId('income-row')).toHaveLength(2))
    fireEvent.click(screen.getByTestId('transactions-select-all'))
    expect(screen.getByTestId('transactions-bulk-bar')).toBeTruthy()

    fireEvent.change(await screen.findByTestId('fake-category-filter'), { target: { value: 'ic2' } })

    await waitFor(() => expect(screen.getAllByTestId('income-row')).toHaveLength(1))
    expect(screen.queryByTestId('transactions-bulk-bar')).toBeNull()
  })

  it('the selection is cleared when the active space changes', async () => {
    const Page = Route.options.component
    if (!Page) throw new Error('no component')
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const ui = (value: Partial<ActiveSpaceState>) => (
      <QueryClientProvider client={client}>
        <SpaceSwitchProvider value={{ switchTo, ...value }}>
          <Page />
        </SpaceSwitchProvider>
      </QueryClientProvider>
    )
    const view = render(ui({ spaceId: 'personal', family: FAMILY }))
    await waitFor(() => expect(screen.getAllByTestId('income-row')).toHaveLength(2))
    fireEvent.click(screen.getByTestId('transactions-select-all'))
    expect(screen.getByTestId('transactions-bulk-bar')).toBeTruthy()

    act(() => {
      view.rerender(ui(familyValue()))
    })

    await waitFor(() => expect(screen.getAllByTestId('income-row')).toHaveLength(3))
    expect(screen.queryByTestId('transactions-bulk-bar')).toBeNull()
  })
})

describe('read-only Family income', () => {
  it('disables Add, the FAB, edit, delete, select and move', async () => {
    renderPage(familyValue({ readOnly: true }))

    await waitFor(() => expect(screen.getAllByTestId('income-row')).toHaveLength(3))
    expect(screen.getByTestId('space-readonly-banner')).toBeTruthy()
    expect(screen.getByTestId<HTMLButtonElement>('transactions-add-btn').disabled).toBe(true)
    expect(screen.getByTestId<HTMLButtonElement>('transactions-add-fab').disabled).toBe(true)
    for (const id of ['income-edit-button', 'income-delete-button', 'income-move-button']) {
      for (const el of screen.getAllByTestId<HTMLButtonElement>(id)) expect(el.disabled, id).toBe(true)
    }
    for (const el of screen.getAllByTestId<HTMLInputElement>('income-select')) expect(el.disabled).toBe(true)
  })

  it('a healthy Family keeps them enabled', async () => {
    renderPage(familyValue())

    await waitFor(() => expect(screen.getAllByTestId('income-row')).toHaveLength(3))
    expect(screen.getByTestId<HTMLButtonElement>('transactions-add-btn').disabled).toBe(false)
    expect(screen.getByTestId<HTMLButtonElement>('transactions-add-fab').disabled).toBe(false)
    expect(screen.getAllByTestId<HTMLButtonElement>('income-edit-button')[0].disabled).toBe(false)
    expect(screen.getAllByTestId<HTMLButtonElement>('income-delete-button')[0].disabled).toBe(false)
  })
})

describe('IncomeDrawer: Received by', () => {
  async function openAddDrawer(value: Partial<ActiveSpaceState>) {
    search = { add: 'income' }
    renderPage(value)
    await screen.findByTestId('income-drawer')
  }

  it('shows a Received by select defaulting to me and saves the chosen member', async () => {
    await openAddDrawer(familyValue())
    const select = screen.getByTestId<HTMLSelectElement>('paid-by-select')
    expect(select.value).toBe('u-me')
    expect(screen.getByLabelText(translate('en', 'members.receivedBy'))).toBe(select)
    fireEvent.change(screen.getByTestId('income-drawer-amount'), { target: { value: '500' } })
    fireEvent.change(select, { target: { value: 'u-olena' } })

    fireEvent.click(screen.getByTestId('income-drawer-save'))

    await waitFor(() => expect(fam.addIncome).toHaveBeenCalledTimes(1))
    expect(fam.addIncome.mock.calls[0][0]).toMatchObject({ paidBy: 'u-olena', amount: 500 })
  })

  it('stores me when Received by is left alone', async () => {
    await openAddDrawer(familyValue())
    fireEvent.change(screen.getByTestId('income-drawer-amount'), { target: { value: '70' } })

    fireEvent.click(screen.getByTestId('income-drawer-save'))

    await waitFor(() => expect(fam.addIncome).toHaveBeenCalledTimes(1))
    expect(fam.addIncome.mock.calls[0][0].paidBy).toBe('u-me')
  })

  it('Personal has no select and sends no paidBy key', async () => {
    vi.mocked(addIncome).mockResolvedValue(inc('x', 1))
    await openAddDrawer({ spaceId: 'personal', family: FAMILY })
    expect(screen.queryByTestId('paid-by-select')).toBeNull()
    fireEvent.change(screen.getByTestId('income-drawer-amount'), { target: { value: '70' } })

    fireEvent.click(screen.getByTestId('income-drawer-save'))

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    expect('paidBy' in vi.mocked(addIncome).mock.calls[0][0]).toBe(false)
  })

  it('the edit drawer of a Family entry has no Received by', async () => {
    search = { edit: 'fi2', kind: 'income' }
    renderPage(familyValue())

    const drawer = await screen.findByTestId('income-drawer')
    expect(drawer.getAttribute('data-mode')).toBe('edit')
    expect(screen.queryByTestId('paid-by-select')).toBeNull()
    expect(screen.queryByTestId('income-drawer-repeat')).toBeNull()
  })
})

describe('EntriesTable optional props with income items', () => {
  const item = (e: IncomeEntry): ListEntry => ({ kind: 'income', entry: e })

  function renderTable(extra: Partial<ComponentProps<typeof EntriesTable>> = {}) {
    const onToggle = vi.fn()
    const onToggleAll = vi.fn()
    const onMove = vi.fn()
    render(
      <EntriesTable
        entries={[item(inc('fi1', 100, 'u-me')), item(inc('fi2', 200, 'u-olena'))]}
        isLoading={false}
        isError={false}
        isDeleting={false}
        mainCurrency="UAH"
        onDelete={() => undefined}
        onEdit={() => undefined}
        members={DIR}
        selection={{ selected: new Set(['income:fi1']), onToggle, onToggleAll }}
        onMove={onMove}
        moveLabel="Move to Personal"
        {...extra}
      />,
    )
    return { onToggle, onToggleAll, onMove }
  }

  it('toggles rows and calls onMove with the entry', () => {
    const { onToggle, onToggleAll, onMove } = renderTable()

    const boxes = screen.getAllByTestId<HTMLInputElement>('income-select')
    expect(boxes.map((b) => b.checked)).toEqual([true, false])
    fireEvent.click(boxes[1])
    expect(onToggle).toHaveBeenCalledWith('income:fi2')
    fireEvent.click(screen.getByTestId('transactions-select-all'))
    expect(onToggleAll).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getAllByTestId('income-move-button')[0])
    expect(onMove).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'income', entry: expect.objectContaining({ id: 'fi1' }) }),
    )
  })

  it('shows a chip per row that has a payer', () => {
    render(
      <EntriesTable
        entries={[item(inc('fi1', 100, 'u-me')), item(inc('fi2', 200))]}
        isLoading={false}
        isError={false}
        isDeleting={false}
        mainCurrency="UAH"
        onDelete={() => undefined}
        onEdit={() => undefined}
        members={DIR}
      />,
    )

    expect(screen.getAllByTestId('member-chip')).toHaveLength(1)
  })

  it('without the optional props nothing extra renders, and delete still reports the item', () => {
    const onDelete = vi.fn()
    render(
      <EntriesTable
        entries={[item(inc('fi1', 100, 'u-me'))]}
        isLoading={false}
        isError={false}
        isDeleting={false}
        mainCurrency="UAH"
        onDelete={onDelete}
        onEdit={() => undefined}
      />,
    )

    expect(screen.queryByTestId('member-chip')).toBeNull()
    expect(screen.queryByTestId('income-select')).toBeNull()
    expect(screen.queryByTestId('income-move-button')).toBeNull()
    expect(screen.getByTestId('income-delete-button')).toBeTruthy()
  })

  it('edit reports the entry of its row', () => {
    const onEdit = vi.fn()
    renderTable({ onEdit })

    fireEvent.click(screen.getAllByTestId('income-edit-button')[1])

    expect(onEdit).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'income',
        entry: expect.objectContaining({ id: 'fi2', amount: 200 }),
      }),
    )
  })
})
