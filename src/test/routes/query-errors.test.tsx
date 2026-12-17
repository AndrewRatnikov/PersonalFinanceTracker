// The analytics route reads the shared expenses, income and budgets queries
// (getAllExpenses, getAllIncome, getAllBudgets) and the currency settings
// (useCurrencySettings). Under the mocked '@/lib/localDb' above
// (getLocalStore returns undefined), getCurrencySettings never throws and falls
// back to its defaults. With every query empty the page settles on the empty
// period card (analytics-empty); Route.useSearch() and Route.useNavigate() are
// spied because no router is mounted.
//
// The Transactions page reads Route.useSearch() and Route.useNavigate(); no
// router is mounted, so both are spied in beforeEach (an empty search = no
// drawer). It now loads expenses, income and both category lists: any failure
// shows one query-error. The old Income page block runs against /transactions
// with ?type=income (the Income page is gone; /income only redirects).
//
// The Home route now loads the income categories and the recurring items next
// to categories, expenses, income and budgets; any failure shows the page's
// query-error (Retry refetches only the failed queries). Without matchMedia no
// add host renders, and the page settles on home-totals.
//
// With the Income type the page shows one combined query-error when the income
// query or the income-categories query fails; Add is disabled and the filters
// are hidden.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type * as ReactRouter from '@tanstack/react-router'

import { BudgetTab } from '@/components/settings/BudgetTab'
import { CategoriesTab } from '@/components/settings/CategoriesTab'
import {
  getAllBudgets,
  getAllCategories,
  getAllExpenses,
  getAllIncome,
  getAllIncomeCategories,
  getAllRecurring,
  getExpensesForRange,
} from '@/lib/localDb'
import { setVaultPhase } from '@/lib/vaultSession'
import { Route as AnalyticsRoute } from '@/routes/analytics'
import { Route as IndexRoute } from '@/routes/index'
import { Route as SettingsRoute } from '@/routes/settings'
import { Route as TransactionsRoute } from '@/routes/transactions'

// The Home feed renders a router Link to /transactions; no router is mounted
// here, so Link is a plain anchor.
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
  getAllCategories: vi.fn(),
  getAllIncomeCategories: vi.fn(),
  getExpensesForRange: vi.fn(),
  getAllExpenses: vi.fn(),
  getAllIncome: vi.fn(),
  getAllBudgets: vi.fn(),
  getAllRecurring: vi.fn(),
  addExpense: vi.fn(),
  addRepeatingExpense: vi.fn(),
  deleteExpense: vi.fn(),
  updateExpense: vi.fn(),
  deleteIncome: vi.fn(),
  addIncome: vi.fn(),
  addRepeatingIncome: vi.fn(),
  updateIncome: vi.fn(),
  confirmRecurringOccurrence: vi.fn(),
  skipRecurringOccurrence: vi.fn(),
  addCategory: vi.fn(),
  addIncomeCategory: vi.fn(),
  updateCategory: vi.fn(),
  updateIncomeCategory: vi.fn(),
  deleteCategory: vi.fn(),
  deleteIncomeCategory: vi.fn(),
  upsertBudget: vi.fn(),
  deleteBudget: vi.fn(),
  // Used by the root route and the data problem gate (never at import time).
  initLocalDb: vi.fn(),
  provisionDefaultCategories: vi.fn(),
  prepareUnlockedVault: vi.fn(),
  unlockLocalDb: vi.fn(),
  clearLocalDb: vi.fn(),
  wipeLocalDbKey: vi.fn(),
  quarantineKey: vi.fn(),
  hasLocalData: vi.fn(),
  getLocalStore: vi.fn(),
  getLocalDbKey: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({ getServerUser: vi.fn() }))

// The Home attention row asks whether to show the install hint and the Settings
// page checks whether account UI is visible; neither is under test here, and
// both must stay away from navigator.matchMedia and Supabase in jsdom.
vi.mock('@/lib/installHint', () => ({ shouldShowInstallHint: () => false }))
vi.mock('@/lib/accountSession', () => ({
  ACCOUNT_SESSION_QUERY_KEY: ['account-session'],
  useAccountsVisible: () => false,
  useAccountSession: () => null,
}))

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

function renderPage(Route: { options: { component?: unknown } }) {
  const Page = Route.options.component as React.ComponentType | undefined
  if (!Page) throw new Error('route has no component')
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  )
}

function renderUi(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

// A non-empty list keeps the income drawer on its chips (the empty list shows a
// router Link).
const INCOME_CATEGORIES = [{ id: 'ic1', name: 'Salary', icon: null }]

function mockHealthyData() {
  vi.mocked(getAllCategories).mockResolvedValue([])
  vi.mocked(getAllIncomeCategories).mockResolvedValue(INCOME_CATEGORIES)
  vi.mocked(getExpensesForRange).mockResolvedValue([])
  vi.mocked(getAllExpenses).mockResolvedValue([])
  vi.mocked(getAllIncome).mockResolvedValue([])
  vi.mocked(getAllBudgets).mockResolvedValue([])
  vi.mocked(getAllRecurring).mockResolvedValue([])
}

beforeEach(() => {
  vi.resetAllMocks()
  mockHealthyData()
  // The Analytics page reads the search and navigates (period bar, URL
  // cleanup); no router is mounted.
  vi.spyOn(AnalyticsRoute, 'useSearch').mockReturnValue({})
  vi.spyOn(AnalyticsRoute, 'useNavigate').mockReturnValue(vi.fn() as never)
  // The Transactions page calls both hooks; no router is mounted.
  vi.spyOn(TransactionsRoute, 'useSearch').mockReturnValue({})
  vi.spyOn(TransactionsRoute, 'useNavigate').mockReturnValue(vi.fn() as never)
  // The Dashboard renders only once the vault session is unlocked.
  setVaultPhase('unlocked')
})

afterEach(() => {
  setVaultPhase('checking')
})

describe('Analytics page query error', () => {
  const failures: Array<[string, () => void]> = [
    [
      'income',
      () => vi.mocked(getAllIncome).mockRejectedValue(new Error('boom')),
    ],
    [
      'budgets',
      () => vi.mocked(getAllBudgets).mockRejectedValue(new Error('boom')),
    ],
    [
      'expenses',
      () => vi.mocked(getAllExpenses).mockRejectedValue(new Error('boom')),
    ],
  ]

  it.each(failures)(
    'renders query-error, not a spinner, when %s fails',
    async (_name, fail) => {
      fail()

      renderPage(AnalyticsRoute)

      await screen.findByTestId('query-error')
      expect(screen.queryByTestId('analytics-loading')).toBeNull()
      expect(screen.getByTestId('query-error-retry')).toBeTruthy()
    },
  )

  it.each(failures)(
    'keeps the title and the period bar and drops the content when %s fails',
    async (_name, fail) => {
      fail()

      renderPage(AnalyticsRoute)

      await screen.findByTestId('query-error')
      expect(screen.getByTestId('analytics-title')).toBeTruthy()
      expect(screen.getByTestId('analytics-period-bar')).toBeTruthy()
      expect(screen.queryByTestId('analytics-empty')).toBeNull()
      expect(screen.queryByTestId('analytics-summary')).toBeNull()
      expect(screen.queryByTestId('analytics-grid')).toBeNull()
    },
  )

  it('does not spin forever: the loading wrapper is gone once the query has failed', async () => {
    vi.mocked(getAllIncome).mockRejectedValue(new Error('boom'))

    renderPage(AnalyticsRoute)

    await waitFor(() => {
      expect(screen.queryByTestId('query-error')).toBeTruthy()
    })
    expect(screen.queryByTestId('analytics-loading')).toBeNull()
  })

  it('Retry refetches the failed query and recovers when it succeeds', async () => {
    vi.mocked(getAllIncome)
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue([])

    renderPage(AnalyticsRoute)
    await screen.findByTestId('query-error')
    expect(getAllIncome).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByTestId('query-error-retry'))

    await waitFor(() => {
      expect(getAllIncome).toHaveBeenCalledTimes(2)
    })
    await screen.findByTestId('analytics-empty')
    expect(screen.queryByTestId('query-error')).toBeNull()
  })

  it('Retry does not refetch the queries that succeeded', async () => {
    vi.mocked(getAllIncome)
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue([])

    renderPage(AnalyticsRoute)
    await screen.findByTestId('query-error')
    const expenseCalls = vi.mocked(getAllExpenses).mock.calls.length
    const budgetCalls = vi.mocked(getAllBudgets).mock.calls.length

    fireEvent.click(screen.getByTestId('query-error-retry'))

    await waitFor(() => {
      expect(getAllIncome).toHaveBeenCalledTimes(2)
    })
    expect(vi.mocked(getAllExpenses).mock.calls.length).toBe(expenseCalls)
    expect(vi.mocked(getAllBudgets).mock.calls.length).toBe(budgetCalls)
  })

  it('shows no error block when every query succeeds', async () => {
    renderPage(AnalyticsRoute)

    await screen.findByTestId('analytics-empty')
    expect(screen.queryByTestId('query-error')).toBeNull()
    expect(screen.queryByTestId('analytics-loading')).toBeNull()
  })

  it('shows the loading wrapper while a query is still pending', async () => {
    vi.mocked(getAllIncome).mockReturnValue(new Promise(() => {}))

    renderPage(AnalyticsRoute)

    expect(await screen.findByTestId('analytics-loading')).toBeTruthy()
    expect(screen.queryByTestId('query-error')).toBeNull()
  })
})

describe('Dashboard query error', () => {
  const failures: Array<[string, () => void]> = [
    [
      'categories',
      () => vi.mocked(getAllCategories).mockRejectedValue(new Error('boom')),
    ],
    [
      'income categories',
      () => vi.mocked(getAllIncomeCategories).mockRejectedValue(new Error('boom')),
    ],
    [
      'expenses',
      () => vi.mocked(getExpensesForRange).mockRejectedValue(new Error('boom')),
    ],
    [
      'income',
      () => vi.mocked(getAllIncome).mockRejectedValue(new Error('boom')),
    ],
    [
      'budgets',
      () => vi.mocked(getAllBudgets).mockRejectedValue(new Error('boom')),
    ],
  ]

  it.each(failures)(
    'renders query-error instead of default zeros when %s fails',
    async (_name, fail) => {
      fail()

      renderPage(IndexRoute)

      await screen.findByTestId('query-error')
      expect(screen.queryByTestId('home-totals')).toBeNull()
      expect(screen.queryByTestId('add-bar')).toBeNull()
      expect(screen.queryByTestId('add-card')).toBeNull()
      expect(screen.getByTestId('query-error-retry')).toBeTruthy()
    },
  )

  it('Retry calls the failed getter again', async () => {
    vi.mocked(getAllIncome).mockRejectedValue(new Error('boom'))

    renderPage(IndexRoute)
    await screen.findByTestId('query-error')
    expect(getAllIncome).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByTestId('query-error-retry'))

    await waitFor(() => {
      expect(getAllIncome).toHaveBeenCalledTimes(2)
    })
  })

  it('Retry does not refetch queries that succeeded', async () => {
    vi.mocked(getAllIncome).mockRejectedValue(new Error('boom'))

    renderPage(IndexRoute)
    await screen.findByTestId('query-error')
    const budgetCalls = vi.mocked(getAllBudgets).mock.calls.length

    fireEvent.click(screen.getByTestId('query-error-retry'))

    await waitFor(() => {
      expect(getAllIncome).toHaveBeenCalledTimes(2)
    })
    expect(vi.mocked(getAllBudgets).mock.calls.length).toBe(budgetCalls)
  })

  it('renders query-error when the recurring items fail, and Retry calls getAllRecurring again', async () => {
    vi.mocked(getAllRecurring).mockRejectedValue(new Error('boom'))

    renderPage(IndexRoute)

    await screen.findByTestId('query-error')
    expect(getAllRecurring).toHaveBeenCalledTimes(1)

    vi.mocked(getAllRecurring).mockResolvedValue([])
    fireEvent.click(screen.getByTestId('query-error-retry'))

    await waitFor(() => {
      expect(getAllRecurring).toHaveBeenCalledTimes(2)
    })
    await waitFor(() => {
      expect(screen.queryByTestId('query-error')).toBeNull()
    })
  })

  it('renders query-error when the income categories fail, and Retry calls getAllIncomeCategories again', async () => {
    vi.mocked(getAllIncomeCategories).mockRejectedValue(new Error('boom'))

    renderPage(IndexRoute)

    await screen.findByTestId('query-error')
    expect(getAllIncomeCategories).toHaveBeenCalledTimes(1)
    const expenseCategoryCalls = vi.mocked(getAllCategories).mock.calls.length

    vi.mocked(getAllIncomeCategories).mockResolvedValue(INCOME_CATEGORIES)
    fireEvent.click(screen.getByTestId('query-error-retry'))

    await waitFor(() => {
      expect(getAllIncomeCategories).toHaveBeenCalledTimes(2)
    })
    await screen.findByTestId('home-totals')
    expect(screen.queryByTestId('query-error')).toBeNull()
    expect(vi.mocked(getAllCategories).mock.calls.length).toBe(expenseCategoryCalls)
  })

  it('shows no error block when every query, including recurring, succeeds', async () => {
    renderPage(IndexRoute)

    await screen.findByTestId('home-totals')
    await waitFor(() => {
      expect(getAllRecurring).toHaveBeenCalled()
    })
    expect(screen.queryByTestId('query-error')).toBeNull()
  })
})

describe('Transactions page query error', () => {
  const failures: Array<[string, () => void]> = [
    [
      'expenses',
      () => vi.mocked(getAllExpenses).mockRejectedValue(new Error('boom')),
    ],
    [
      'categories',
      () => vi.mocked(getAllCategories).mockRejectedValue(new Error('boom')),
    ],
    [
      'income',
      () => vi.mocked(getAllIncome).mockRejectedValue(new Error('boom')),
    ],
    [
      'income categories',
      () => vi.mocked(getAllIncomeCategories).mockRejectedValue(new Error('boom')),
    ],
  ]

  it.each(failures)(
    'renders query-error and keeps the page shell when %s fails',
    async (_name, fail) => {
      fail()

      renderPage(TransactionsRoute)

      await screen.findByTestId('query-error')
      expect(screen.getByTestId('transactions-page')).toBeTruthy()
      expect(screen.getByTestId('query-error-retry')).toBeTruthy()
      expect(screen.getAllByTestId('query-error')).toHaveLength(1)
    },
  )

  it.each(failures)(
    'keeps the Add transaction button when %s fails',
    async (_name, fail) => {
      fail()

      renderPage(TransactionsRoute)

      await screen.findByTestId('query-error')
      expect(screen.getByTestId('transactions-add-btn')).toBeTruthy()
      expect(screen.queryByTestId('expense-drawer')).toBeNull()
    },
  )

  it('Retry refetches the failed query and recovers when it succeeds', async () => {
    vi.mocked(getAllExpenses)
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue([])

    renderPage(TransactionsRoute)
    await screen.findByTestId('query-error')

    fireEvent.click(screen.getByTestId('query-error-retry'))

    await waitFor(() => {
      expect(getAllExpenses).toHaveBeenCalledTimes(2)
    })
    await waitFor(() => {
      expect(screen.queryByTestId('query-error')).toBeNull()
    })
    expect(screen.getByTestId('transactions-page')).toBeTruthy()
  })

  it('shows no error block when every query succeeds', async () => {
    renderPage(TransactionsRoute)

    await screen.findByTestId('transactions-page')
    await waitFor(() => {
      expect(getAllExpenses).toHaveBeenCalled()
    })
    await waitFor(() => {
      expect(getAllIncome).toHaveBeenCalled()
    })
    expect(screen.queryByTestId('query-error')).toBeNull()
  })
})

describe('Settings query error', () => {
  const food = [{ id: 'c1', name: 'Food' }]

  it('CategoriesTab renders query-error and Retry calls getAllCategories again', async () => {
    vi.mocked(getAllCategories).mockRejectedValue(new Error('boom'))

    renderUi(<CategoriesTab />)

    await screen.findByTestId('query-error')
    expect(getAllCategories).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByTestId('query-error-retry'))

    await waitFor(() => {
      expect(getAllCategories).toHaveBeenCalledTimes(2)
    })
  })

  it('CategoriesTab shows categories-tab and no error when categories load', async () => {
    vi.mocked(getAllCategories).mockResolvedValue(food as never)

    renderUi(<CategoriesTab />)

    await screen.findByTestId('categories-tab')
    await waitFor(() => {
      expect(getAllCategories).toHaveBeenCalled()
    })
    await waitFor(() => {
      expect(getAllIncomeCategories).toHaveBeenCalled()
    })
    expect(screen.queryByTestId('query-error')).toBeNull()
  })

  it('CategoriesTab shows the income error in the income section and Retry calls getAllIncomeCategories again', async () => {
    vi.mocked(getAllCategories).mockResolvedValue(food as never)
    vi.mocked(getAllIncomeCategories).mockRejectedValue(new Error('boom'))

    renderUi(<CategoriesTab />)

    const income = within(await screen.findByTestId('income-categories-section'))
    await waitFor(() => {
      expect(income.getByTestId('query-error')).toBeTruthy()
    })
    expect(getAllIncomeCategories).toHaveBeenCalledTimes(1)
    const expenseCalls = vi.mocked(getAllCategories).mock.calls.length

    fireEvent.click(income.getByTestId('query-error-retry'))

    await waitFor(() => {
      expect(getAllIncomeCategories).toHaveBeenCalledTimes(2)
    })
    expect(vi.mocked(getAllCategories).mock.calls.length).toBe(expenseCalls)
  })

  it('BudgetTab renders query-error and Retry calls getAllBudgets again', async () => {
    vi.mocked(getAllBudgets).mockRejectedValue(new Error('boom'))

    renderUi(<BudgetTab categories={food as never} />)

    await screen.findByTestId('query-error')
    expect(getAllBudgets).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByTestId('query-error-retry'))

    await waitFor(() => {
      expect(getAllBudgets).toHaveBeenCalledTimes(2)
    })
  })

  it('BudgetTab shows budget-tab and no error when budgets load', async () => {
    renderUi(<BudgetTab categories={food as never} />)

    await screen.findByTestId('budget-tab')
    await waitFor(() => {
      expect(getAllBudgets).toHaveBeenCalled()
    })
    expect(screen.queryByTestId('query-error')).toBeNull()
  })

  it('SettingsPage shows query-error instead of the tab when categories fail', async () => {
    vi.spyOn(SettingsRoute, 'useSearch').mockReturnValue({ tab: 'budget' })
    vi.mocked(getAllCategories).mockRejectedValue(new Error('boom'))
    vi.mocked(getAllBudgets).mockResolvedValue([])

    renderPage(SettingsRoute)

    await screen.findByTestId('query-error')
    expect(screen.queryByTestId('budget-tab')).toBeNull()
  })
})

describe('Transactions page, Income type: query error (was the Income page)', () => {
  beforeEach(() => {
    vi.spyOn(TransactionsRoute, 'useSearch').mockReturnValue({ type: 'income' })
  })

  it('renders query-error and keeps the page shell when income fails', async () => {
    vi.mocked(getAllIncome).mockRejectedValue(new Error('boom'))

    renderPage(TransactionsRoute)

    await screen.findByTestId('query-error')
    expect(screen.getByTestId('transactions-page')).toBeTruthy()
    expect(screen.getByTestId('query-error-retry')).toBeTruthy()
    expect(screen.queryByTestId('income-page')).toBeNull()
  })

  it('disables Add and the FAB when income fails', async () => {
    vi.mocked(getAllIncome).mockRejectedValue(new Error('boom'))

    renderPage(TransactionsRoute)

    await screen.findByTestId('query-error')
    expect(screen.getByTestId<HTMLButtonElement>('transactions-add-btn').disabled).toBe(true)
    expect(screen.getByTestId<HTMLButtonElement>('transactions-add-fab').disabled).toBe(true)
    expect(screen.queryByTestId('income-drawer')).toBeNull()
  })

  it('Retry refetches income and recovers when it succeeds', async () => {
    vi.mocked(getAllIncome)
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue([])

    renderPage(TransactionsRoute)
    await screen.findByTestId('query-error')
    expect(getAllIncome).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByTestId('query-error-retry'))

    await waitFor(() => {
      expect(getAllIncome).toHaveBeenCalledTimes(2)
    })
    await waitFor(() => {
      expect(screen.queryByTestId('query-error')).toBeNull()
    })
    expect(screen.getByTestId<HTMLButtonElement>('transactions-add-btn').disabled).toBe(false)
  })

  it('renders one query-error and a disabled Add when the income categories fail, and Retry calls getAllIncomeCategories again', async () => {
    vi.mocked(getAllIncomeCategories).mockRejectedValue(new Error('boom'))

    renderPage(TransactionsRoute)

    await screen.findByTestId('query-error')
    expect(screen.getByTestId('transactions-page')).toBeTruthy()
    expect(screen.getAllByTestId('query-error')).toHaveLength(1)
    expect(screen.getByTestId<HTMLButtonElement>('transactions-add-btn').disabled).toBe(true)
    expect(getAllIncomeCategories).toHaveBeenCalledTimes(1)

    vi.mocked(getAllIncomeCategories).mockResolvedValue(INCOME_CATEGORIES)
    fireEvent.click(screen.getByTestId('query-error-retry'))

    await waitFor(() => {
      expect(getAllIncomeCategories).toHaveBeenCalledTimes(2)
    })
    await waitFor(() => {
      expect(screen.queryByTestId('query-error')).toBeNull()
    })
    expect(screen.getByTestId<HTMLButtonElement>('transactions-add-btn').disabled).toBe(false)
  })

  it('shows one combined error when both queries fail, and Retry refetches both', async () => {
    vi.mocked(getAllIncome).mockRejectedValue(new Error('boom'))
    vi.mocked(getAllIncomeCategories).mockRejectedValue(new Error('boom'))

    renderPage(TransactionsRoute)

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

  it('Retry does not refetch the queries that succeeded', async () => {
    vi.mocked(getAllIncome)
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue([])

    renderPage(TransactionsRoute)
    await screen.findByTestId('query-error')
    const expenseCalls = vi.mocked(getAllExpenses).mock.calls.length
    const incomeCategoryCalls = vi.mocked(getAllIncomeCategories).mock.calls.length

    fireEvent.click(screen.getByTestId('query-error-retry'))

    await waitFor(() => {
      expect(getAllIncome).toHaveBeenCalledTimes(2)
    })
    expect(vi.mocked(getAllExpenses).mock.calls.length).toBe(expenseCalls)
    expect(vi.mocked(getAllIncomeCategories).mock.calls.length).toBe(incomeCategoryCalls)
  })

  it('shows no error block when income loads', async () => {
    renderPage(TransactionsRoute)

    await screen.findByTestId('transactions-page')
    await waitFor(() => {
      expect(getAllIncome).toHaveBeenCalled()
    })
    expect(screen.queryByTestId('query-error')).toBeNull()
  })
})
