// No CONTRACT_GAPs: the URL-driven drawer, the navigate calls and the toasts are
// specified in the Interface Contract (route: /recurring, test notes) and plan
// section 7. No router is mounted, so Route.useSearch and Route.useNavigate are
// spied; the search lives in a small external store the spied useSearch
// subscribes to, so a navigate call re-renders the page the way the router
// would (as src/test/routes/income.drawer.test.tsx does).
//
// The real RecurringTable and RecurringDrawer are rendered. "Today" is pinned
// with a fake Date to local 2026-12-06.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type * as ReactRouter from '@tanstack/react-router'
import type * as AppSettings from '@/lib/appSettings'
import type * as Rates from '@/lib/rates'

import type { Category, RecurringItem } from '@/lib/domain'
import type { RecurringSearch } from '@/lib/recurringDraft'
import type { RateTable } from '@/lib/rates/types'
import type { ActiveSpaceState } from '@/lib/spaces/switcher'
import { setLang, translate } from '@/i18n/core'
import { getCurrencySettings } from '@/lib/appSettings'
import {
  addRecurring,
  deleteRecurring,
  getAllCategories,
  getAllIncomeCategories,
  getAllRecurring,
  spaceDb,
  updateRecurring,
} from '@/lib/localDb'
import { buildMemberDirectory } from '@/lib/memberStats'
import { rateProvider } from '@/lib/rates'
import { SpaceSwitchProvider } from '@/lib/spaces/switcher'
import { Route } from '@/routes/recurring'

const fam = vi.hoisted(() => ({
  getAllRecurring: vi.fn(),
  getAllCategories: vi.fn(),
  getAllIncomeCategories: vi.fn(),
  addRecurring: vi.fn(),
  updateRecurring: vi.fn(),
  setRecurringPaused: vi.fn(),
  deleteRecurring: vi.fn(),
}))

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>()
  return {
    ...actual,
    Link: ({ to, children }: { to: string; children?: ReactNode }) => (
      <a href={to}>{children}</a>
    ),
  }
})
vi.mock('@/lib/localDb', () => ({
  getAllRecurring: vi.fn(),
  getAllCategories: vi.fn(),
  getAllIncomeCategories: vi.fn(),
  addRecurring: vi.fn(),
  updateRecurring: vi.fn(),
  setRecurringPaused: vi.fn(),
  deleteRecurring: vi.fn(),
  moveRecords: vi.fn(),
  spaceDb: vi.fn(() => fam),
}))
vi.mock('@/lib/appSettings', async (importOriginal) => ({
  ...(await importOriginal<typeof AppSettings>()),
  getCurrencySettings: vi.fn(),
}))
vi.mock('@/lib/rates', async (importOriginal) => ({
  ...(await importOriginal<typeof Rates>()),
  rateProvider: { id: 'nbu', getRates: vi.fn() },
}))
vi.mock('@/lib/vault', () => ({ lockVault: vi.fn() }))
vi.mock('@/lib/localWipe', () => ({ reloadToHome: vi.fn() }))
vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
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
const switchTo = vi.fn()

const EXPENSE_CATEGORIES: Array<Category> = [
  { id: 'c1', name: 'Food', icon: '🍔' },
  { id: 'c2', name: 'Rent', icon: '🏠' },
]
const INCOME_CATEGORIES: Array<Category> = [{ id: 'ic1', name: 'Salary', icon: '💼' }]

function make(overrides: Partial<RecurringItem> & { id: string }): RecurringItem {
  return {
    kind: 'expense',
    amount: 100,
    currency: 'UAH',
    categoryId: 'c1',
    description: null,
    frequency: { unit: 'month', interval: 1 },
    startDate: '2026-12-15',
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

const GYM = make({ id: 'e1', description: 'Gym', amount: 100, startDate: '2026-12-15' })
const NETFLIX = make({ id: 'e2', description: 'Netflix', amount: 419, startDate: '2026-12-10' })
const FAMILY_RENT = make({ id: 'f1', description: 'Family rent', amount: 9000 })

let search: RecurringSearch = {}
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

function setSearch(next: RecurringSearch) {
  search = next
  act(() => {
    listeners.forEach((listener) => listener())
  })
}

const navigate = vi.fn((options: { search: RecurringSearch; replace?: boolean }) => {
  search = options.search
  listeners.forEach((listener) => listener())
})

function renderPage(value: Partial<ActiveSpaceState> | null = null) {
  const Page = Route.options.component
  if (!Page) throw new Error('no component')
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      {value === null ? (
        <Page />
      ) : (
        <SpaceSwitchProvider value={{ switchTo, ...value }}>
          <Page />
        </SpaceSwitchProvider>
      )}
    </QueryClientProvider>,
  )
}

const amountInput = () => screen.getByTestId<HTMLInputElement>('recurring-drawer-amount')
const saveButton = () => screen.getByTestId<HTMLButtonElement>('recurring-drawer-save')

async function rowsReady() {
  await screen.findAllByTestId('recurring-row')
}

beforeEach(() => {
  vi.resetAllMocks()
  setLang('en', { persist: false })
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 6, 10, 0, 0))
  search = {}
  listeners.clear()
  navigate.mockImplementation((options: { search: RecurringSearch; replace?: boolean }) => {
    search = options.search
    listeners.forEach((listener) => listener())
  })
  vi.mocked(getAllRecurring).mockResolvedValue([GYM, NETFLIX])
  vi.mocked(getAllCategories).mockResolvedValue(EXPENSE_CATEGORIES)
  vi.mocked(getAllIncomeCategories).mockResolvedValue(INCOME_CATEGORIES)
  vi.mocked(addRecurring).mockResolvedValue(make({ id: 'new' }))
  vi.mocked(updateRecurring).mockResolvedValue(GYM)
  vi.mocked(deleteRecurring).mockResolvedValue(undefined)
  vi.mocked(getCurrencySettings).mockResolvedValue({
    mainCurrency: 'UAH',
    fetchExchangeRates: true,
  })
  vi.mocked(rateProvider.getRates).mockReturnValue(new Promise<RateTable>(() => {}))
  vi.mocked(spaceDb).mockReturnValue(fam as never)
  fam.getAllRecurring.mockResolvedValue([FAMILY_RENT])
  fam.getAllCategories.mockResolvedValue(EXPENSE_CATEGORIES)
  fam.getAllIncomeCategories.mockResolvedValue(INCOME_CATEGORIES)
  fam.addRecurring.mockResolvedValue(make({ id: 'new' }))
  fam.updateRecurring.mockResolvedValue(FAMILY_RENT)
  vi.spyOn(Route, 'useSearch').mockImplementation(useFakeSearch)
  vi.spyOn(Route, 'useNavigate').mockReturnValue(navigate as never)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('recurring drawer from the URL: opening', () => {
  it('no params means no drawer', async () => {
    renderPage()

    await rowsReady()
    expect(screen.queryByTestId('recurring-drawer')).toBeNull()
  })

  it('?add=recurring opens the drawer in add mode', async () => {
    search = { add: 'recurring' }
    renderPage()

    const drawer = await screen.findByTestId('recurring-drawer')
    expect(drawer.getAttribute('data-mode')).toBe('add')
    expect(screen.getByTestId('recurring-drawer-title').textContent).toBe(
      translate('en', 'recurring.addTitle'),
    )
    expect(screen.getByTestId<HTMLInputElement>('recurring-drawer-start').value).toBe(
      '2026-12-06',
    )
  })

  it('the Add button opens the drawer through the URL', async () => {
    renderPage()
    await rowsReady()

    fireEvent.click(screen.getByTestId('recurring-add-btn'))

    expect(navigate).toHaveBeenCalledWith({ search: { add: 'recurring' } })
    expect((await screen.findByTestId('recurring-drawer')).getAttribute('data-mode')).toBe('add')
  })

  it('the FAB opens the drawer through the URL', async () => {
    renderPage()
    await rowsReady()

    fireEvent.click(screen.getByTestId('recurring-add-fab'))

    expect((await screen.findByTestId('recurring-drawer')).getAttribute('data-mode')).toBe('add')
  })

  it('does not mount the drawer while the categories are loading', async () => {
    vi.mocked(getAllCategories).mockReturnValue(new Promise(() => {}))
    search = { add: 'recurring' }
    renderPage()

    await screen.findByTestId('recurring-page')
    await act(() => Promise.resolve())
    expect(screen.queryByTestId('recurring-drawer')).toBeNull()
  })

  it('does not mount the drawer when a query failed', async () => {
    vi.mocked(getAllIncomeCategories).mockRejectedValue(new Error('boom'))
    search = { add: 'recurring' }
    renderPage()

    await screen.findByTestId('query-error')
    expect(screen.queryByTestId('recurring-drawer')).toBeNull()
  })

  it('a row Edit opens the edit drawer prefilled with that item', async () => {
    renderPage()
    await rowsReady()
    const row = screen
      .getAllByTestId('recurring-row')
      .find((r) => within(r).getByTestId('recurring-row-name').textContent === 'Netflix')
    if (!row) throw new Error('no Netflix row')

    fireEvent.click(within(row).getByTestId('recurring-edit-btn'))

    const drawer = await screen.findByTestId('recurring-drawer')
    expect(drawer.getAttribute('data-mode')).toBe('edit')
    expect(navigate).toHaveBeenCalledWith({ search: { edit: 'e2' } })
    expect(amountInput().value).toBe('419')
    expect(screen.getByTestId<HTMLInputElement>('recurring-drawer-description').value).toBe(
      'Netflix',
    )
    expect(screen.getByTestId('recurring-drawer-title').textContent).toBe(
      translate('en', 'recurring.editTitle'),
    )
    expect(screen.getByTestId('recurring-drawer-edit-note')).toBeTruthy()
    expect(screen.queryByTestId('recurring-drawer-backfill')).toBeNull()
  })

  it('?edit=<id> opens the edit drawer with that item, another id shows another item', async () => {
    search = { edit: 'e1' }
    renderPage()

    await screen.findByTestId('recurring-drawer')
    expect(amountInput().value).toBe('100')
    expect(screen.getByTestId<HTMLInputElement>('recurring-drawer-description').value).toBe('Gym')
    cleanup()

    search = { edit: 'e2' }
    renderPage()
    await screen.findByTestId('recurring-drawer')
    expect(amountInput().value).toBe('419')
    expect(screen.getByTestId<HTMLInputElement>('recurring-drawer-description').value).toBe(
      'Netflix',
    )
  })

  it('opens the drawer after the list arrives, not before', async () => {
    let resolve: (items: Array<RecurringItem>) => void = () => {}
    vi.mocked(getAllRecurring).mockReturnValue(
      new Promise((r) => {
        resolve = r
      }),
    )
    search = { edit: 'e1' }
    renderPage()

    await screen.findByTestId('recurring-page')
    expect(screen.queryByTestId('recurring-drawer')).toBeNull()
    expect(toast.error).not.toHaveBeenCalled()
    await act(async () => {
      resolve([GYM])
      await Promise.resolve()
    })

    await screen.findByTestId('recurring-drawer')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('a valid edit wins over add', async () => {
    search = { edit: 'e1', add: 'recurring' } as RecurringSearch
    renderPage()

    expect((await screen.findByTestId('recurring-drawer')).getAttribute('data-mode')).toBe('edit')
  })
})

describe('recurring drawer from the URL: closing', () => {
  it('Cancel clears the params with a replace and closes the drawer', async () => {
    search = { add: 'recurring' }
    renderPage()
    await screen.findByTestId('recurring-drawer')

    fireEvent.click(screen.getByTestId('recurring-drawer-cancel'))

    expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    await waitFor(() => expect(screen.queryByTestId('recurring-drawer')).toBeNull())
  })

  it('Escape clears the params with a replace and closes the drawer', async () => {
    search = { add: 'recurring' }
    renderPage()
    await screen.findByTestId('recurring-drawer')

    fireEvent.keyDown(screen.getByTestId('recurring-drawer'), { key: 'Escape' })

    expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    await waitFor(() => expect(screen.queryByTestId('recurring-drawer')).toBeNull())
  })

  it('the browser Back (search back to {}) closes the drawer', async () => {
    search = { add: 'recurring' }
    renderPage()
    await screen.findByTestId('recurring-drawer')

    setSearch({})

    await waitFor(() => expect(screen.queryByTestId('recurring-drawer')).toBeNull())
  })

  it('closing an edit drawer does not toast not-found', async () => {
    search = { edit: 'e1' }
    renderPage()
    await screen.findByTestId('recurring-drawer')

    fireEvent.click(screen.getByTestId('recurring-drawer-cancel'))

    await waitFor(() => expect(screen.queryByTestId('recurring-drawer')).toBeNull())
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('opening again after a close starts with a fresh form', async () => {
    search = { add: 'recurring' }
    renderPage()
    await screen.findByTestId('recurring-drawer')
    fireEvent.change(amountInput(), { target: { value: '77' } })
    fireEvent.click(screen.getByTestId('recurring-drawer-cancel'))
    await waitFor(() => expect(screen.queryByTestId('recurring-drawer')).toBeNull())

    setSearch({ add: 'recurring' })

    await screen.findByTestId('recurring-drawer')
    expect(amountInput().value).toBe('')
  })
})

describe('recurring drawer from the URL: saving', () => {
  it('a valid add saves with createThroughToday, closes the drawer and clears the URL', async () => {
    search = { add: 'recurring' }
    renderPage()
    await screen.findByTestId('recurring-drawer')
    fireEvent.change(amountInput(), { target: { value: '40' } })
    fireEvent.change(screen.getByTestId('recurring-drawer-description'), {
      target: { value: 'Newspaper' },
    })

    fireEvent.click(saveButton())

    await waitFor(() => expect(addRecurring).toHaveBeenCalledTimes(1))
    const [input, options] = vi.mocked(addRecurring).mock.calls[0]
    expect(input).toMatchObject({
      kind: 'expense',
      amount: 40,
      currency: 'UAH',
      categoryId: 'c1',
      description: 'Newspaper',
      startDate: '2026-12-06',
      mode: 'auto',
    })
    expect(options.createThroughToday).toBe(true)
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true }))
    await waitFor(() => expect(screen.queryByTestId('recurring-drawer')).toBeNull())
    expect(toast.success).toHaveBeenCalledWith(translate('en', 'toasts.recurringSaved'))
    expect(updateRecurring).not.toHaveBeenCalled()
  })

  it('saving refetches the list', async () => {
    search = { add: 'recurring' }
    renderPage()
    await screen.findByTestId('recurring-drawer')
    const callsBefore = vi.mocked(getAllRecurring).mock.calls.length
    fireEvent.change(amountInput(), { target: { value: '40' } })

    fireEvent.click(saveButton())

    await waitFor(() => {
      expect(vi.mocked(getAllRecurring).mock.calls.length).toBeGreaterThan(callsBefore)
    })
  })

  it('a new item defaults to the main currency from the settings', async () => {
    vi.mocked(getCurrencySettings).mockResolvedValue({
      mainCurrency: 'EUR',
      fetchExchangeRates: true,
    })
    search = { add: 'recurring' }
    renderPage()
    await screen.findByTestId('recurring-drawer')
    await waitFor(() =>
      expect(
        screen.getByTestId('recurring-drawer-currency-EUR').getAttribute('aria-pressed'),
      ).toBe('true'),
    )
    fireEvent.change(amountInput(), { target: { value: '40' } })

    fireEvent.click(saveButton())

    await waitFor(() => expect(addRecurring).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addRecurring).mock.calls[0][0]).toMatchObject({ currency: 'EUR' })
  })

  it('a valid edit calls updateRecurring with the id and closes', async () => {
    search = { edit: 'e1' }
    renderPage()
    await screen.findByTestId('recurring-drawer')
    fireEvent.change(amountInput(), { target: { value: '150' } })

    fireEvent.click(saveButton())

    await waitFor(() => expect(updateRecurring).toHaveBeenCalledTimes(1))
    const [id, patch] = vi.mocked(updateRecurring).mock.calls[0]
    expect(id).toBe('e1')
    expect(patch).toMatchObject({ amount: 150, description: 'Gym', kind: 'expense' })
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true }))
    await waitFor(() => expect(screen.queryByTestId('recurring-drawer')).toBeNull())
    expect(toast.success).toHaveBeenCalledWith(translate('en', 'toasts.recurringSaved'))
    expect(addRecurring).not.toHaveBeenCalled()
  })

  it('a failed save toasts the error and keeps the drawer open with the typed values', async () => {
    vi.mocked(addRecurring).mockRejectedValue(new Error('Category not found'))
    search = { add: 'recurring' }
    renderPage()
    await screen.findByTestId('recurring-drawer')
    fireEvent.change(amountInput(), { target: { value: '40' } })

    fireEvent.click(saveButton())

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(String(vi.mocked(toast.error).mock.calls[0][0])).toContain('Category not found')
    expect(screen.getByTestId('recurring-drawer')).toBeTruthy()
    expect(amountInput().value).toBe('40')
    expect(navigate).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('deleting from the edit drawer asks first, deletes the item and closes', async () => {
    search = { edit: 'e1' }
    renderPage()
    await screen.findByTestId('recurring-drawer')

    fireEvent.click(screen.getByTestId('recurring-drawer-delete'))

    expect(screen.getByTestId('recurring-drawer-delete-description').textContent).toBe(
      translate('en', 'recurring.row.deleteQuestion', { name: 'Gym' }),
    )
    expect(deleteRecurring).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('recurring-drawer-delete-confirm'))

    await waitFor(() => expect(deleteRecurring).toHaveBeenCalledTimes(1))
    expect(vi.mocked(deleteRecurring).mock.calls[0][0]).toBe('e1')
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true }))
    await waitFor(() => expect(screen.queryByTestId('recurring-drawer')).toBeNull())
    expect(toast.success).toHaveBeenCalledWith(translate('en', 'toasts.recurringDeleted'))
  })

  it('a failed delete keeps the drawer open and toasts the error', async () => {
    vi.mocked(deleteRecurring).mockRejectedValue(new Error('cannot delete'))
    search = { edit: 'e1' }
    renderPage()
    await screen.findByTestId('recurring-drawer')
    fireEvent.click(screen.getByTestId('recurring-drawer-delete'))

    fireEvent.click(screen.getByTestId('recurring-drawer-delete-confirm'))

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(String(vi.mocked(toast.error).mock.calls[0][0])).toContain('cannot delete')
    expect(screen.getByTestId('recurring-drawer')).toBeTruthy()
    expect(navigate).not.toHaveBeenCalled()
  })
})

describe('recurring URL: unknown ?edit', () => {
  it('toasts not-found once, after the list has loaded, and drops the param', async () => {
    search = { edit: 'nowhere' }
    renderPage()

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(translate('en', 'recurring.notFound')),
    )
    expect(translate('en', 'recurring.notFound')).toBe('Recurring item not found')
    expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
    expect(screen.queryByTestId('recurring-drawer')).toBeNull()
    await rowsReady()
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(navigate).toHaveBeenCalledTimes(1)
  })

  it('does not toast while the recurring list is still loading', async () => {
    vi.mocked(getAllRecurring).mockReturnValue(new Promise(() => {}))
    search = { edit: 'nowhere' }
    renderPage()

    await screen.findByTestId('recurring-page')
    await act(() => Promise.resolve())
    expect(toast.error).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('does not look in the other space, switch space or toast when the id is the other space', async () => {
    search = { edit: 'f1' }
    renderPage({ spaceId: 'personal', family: FAMILY })

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(translate('en', 'recurring.notFound')),
    )
    expect(fam.getAllRecurring).not.toHaveBeenCalled()
    expect(switchTo).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledTimes(1)
  })

  it('an id of the active Family space opens the drawer with that item', async () => {
    search = { edit: 'f1' }
    renderPage({ spaceId: 'fam-1', family: FAMILY, directory: DIR, memberId: 'u-me' })

    await screen.findByTestId('recurring-drawer')
    expect(amountInput().value).toBe('9000')
    expect(toast.error).not.toHaveBeenCalled()
    expect(switchTo).not.toHaveBeenCalled()
  })

  it('an id of Personal while in the Family is not found, and the page does not switch', async () => {
    search = { edit: 'e1' }
    renderPage({ spaceId: 'fam-1', family: FAMILY, directory: DIR, memberId: 'u-me' })

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(translate('en', 'recurring.notFound')),
    )
    expect(switchTo).not.toHaveBeenCalled()
    expect(getAllRecurring).not.toHaveBeenCalled()
  })
})

describe('recurring drawer: read-only space', () => {
  const READ_ONLY: Partial<ActiveSpaceState> = {
    spaceId: 'fam-1',
    family: { ...FAMILY, readOnly: true },
    directory: DIR,
    memberId: 'u-me',
    readOnly: true,
  }

  it('?add=recurring still opens the drawer with every control but Cancel disabled', async () => {
    search = { add: 'recurring' }
    renderPage(READ_ONLY)

    await screen.findByTestId('recurring-drawer')
    expect(saveButton().disabled).toBe(true)
    expect(amountInput().disabled).toBe(true)
    expect(screen.getByTestId<HTMLButtonElement>('recurring-drawer-kind-income').disabled).toBe(
      true,
    )
    expect(screen.getByTestId<HTMLButtonElement>('recurring-drawer-currency-USD').disabled).toBe(
      true,
    )
    expect(screen.getByTestId<HTMLButtonElement>('recurring-drawer-category-c1').disabled).toBe(
      true,
    )
    expect(screen.getByTestId<HTMLSelectElement>('paid-by-select').disabled).toBe(true)
    expect(screen.getByTestId<HTMLButtonElement>('recurring-drawer-cancel').disabled).toBe(false)
  })

  it('?edit=<id> still opens the drawer with Save and Delete disabled', async () => {
    search = { edit: 'f1' }
    renderPage(READ_ONLY)

    await screen.findByTestId('recurring-drawer')
    expect(saveButton().disabled).toBe(true)
    expect(screen.getByTestId<HTMLButtonElement>('recurring-drawer-delete').disabled).toBe(true)
    expect(screen.getByTestId<HTMLButtonElement>('recurring-drawer-cancel').disabled).toBe(false)
  })

  it('Cancel still closes it', async () => {
    search = { add: 'recurring' }
    renderPage(READ_ONLY)
    await screen.findByTestId('recurring-drawer')

    fireEvent.click(screen.getByTestId('recurring-drawer-cancel'))

    expect(navigate).toHaveBeenCalledWith({ search: {}, replace: true })
  })

  it('a healthy space leaves the drawer controls enabled', async () => {
    search = { add: 'recurring' }
    renderPage({ spaceId: 'fam-1', family: FAMILY, directory: DIR, memberId: 'u-me' })

    await screen.findByTestId('recurring-drawer')
    expect(saveButton().disabled).toBe(false)
    expect(amountInput().disabled).toBe(false)
  })
})
