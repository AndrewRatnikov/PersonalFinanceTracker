// CONTRACT_GAP: the Ukrainian wording of these screens is the Coder's, so each
// screen is checked for what must not be there (the English words Save, Cancel,
// Add, Delete, Settings, Income, Expenses, in text and in aria-label /
// placeholder / title / alt attributes) and for what must be there (Cyrillic
// text, грн amounts, the plan's key texts where the plan fixes them).
// Fixture user data (category names, descriptions) contains none of the checked
// words. The mock environment follows query-errors.test.tsx: '@/lib/localDb' is
// replaced by a list of vi.fn()s, the router Link by a plain anchor, and the
// route hooks (useSearch / useNavigate) are spied because no router is mounted.
// Settings: there is no tab bar any more. Without matchMedia the route renders
// the phone layout, so /settings without a tab is the grouped index and
// ?tab=<id> is a section page with its title.
// Home: the inline add card needs a window.matchMedia (phone: the card with the
// phone fields, no bar and no sheet), so the home tests install a fake and
// remove it again; every other screen keeps running without matchMedia.
// ResizeObserver / scrollIntoView are stubbed for the Radix category listbox.
// Analytics: the redesigned page reads getAllExpenses, getAllIncome and
// getAllBudgets (not getExpensesForRange) and settles on analytics-summary /
// analytics-where; the empty period settles on analytics-empty. The category
// detail sheet has its own Ukrainian close button, so no English "Close" leaks.
// Income: the Income page is merged into Transactions. The "Income page in
// Ukrainian" block now runs against /transactions (?type=income, ?add=income,
// ?edit=<id>&kind=income, a query error); the Transactions block also checks
// the type filter, the summary line and the add menu.
// Recurring: the page is laid out like Transactions too (header with the Add
// button, summary card, status tabs, one table card, FAB) and its add / edit
// drawer is opened through Route.useSearch (spied, empty by default). The
// fixture items are all active and overdue (their next dates are in the past),
// so the summary has no next payment and the Due badge shows on the Ask item.
// Account-review-fixes run: the router mock gains a useRouterState stub (the
// menu's Settings item reads the location with it; no RouterProvider is
// mounted here). Harness only, no assertion changes.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import dayjs from 'dayjs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ComponentType, ReactNode } from 'react'
import type * as ReactRouter from '@tanstack/react-router'
import type * as AppSettings from '@/lib/appSettings'
import type * as BackupReminder from '@/lib/backupReminder'
import type * as InstallHint from '@/lib/installHint'
import type * as Rates from '@/lib/rates'
import type * as StoragePersistence from '@/lib/storagePersistence'

import type {
  BudgetEntry,
  Category,
  Expense,
  IncomeEntry,
  RecurringItem,
} from '@/lib/domain'
import type { RateTable } from '@/lib/rates/types'
import { plural, setLang } from '@/i18n/core'
import { formatAmount, formatNumericDate } from '@/i18n/format'
import { I18nProvider } from '@/i18n/react'
import { getAppSettings, getCurrencySettings } from '@/lib/appSettings'
import { useAccountSession, useAccountsVisible } from '@/lib/accountSession'
import { getBackupReminderStatus, getBackupSettings } from '@/lib/backupReminder'
import { getConversionStatus } from '@/lib/conversion'
import {
  getAllBudgets,
  getAllCategories,
  getAllExpenses,
  getAllIncome,
  getAllIncomeCategories,
  getAllRecurring,
  getExpensesForRange,
} from '@/lib/localDb'
import { rateProvider } from '@/lib/rates'
import { formatBytes, getStorageStatus } from '@/lib/storagePersistence'
import { cancelCreateVault, setVaultPhase } from '@/lib/vaultSession'
import Header from '@/components/Header'
import { Route as AnalyticsRoute } from '@/routes/analytics'
import { Route as IndexRoute } from '@/routes/index'
import { Route as RecurringRoute } from '@/routes/recurring'
import { Route as SettingsRoute } from '@/routes/settings'
import { Route as TransactionsRoute } from '@/routes/transactions'

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactRouter>()),
  useNavigate: () => vi.fn(),
  useRouterState: () => false,
  Link: ({
    to,
    search,
    children,
    ...rest
  }: {
    to: string
    search?: unknown
    children?: ReactNode
  } & Record<string, unknown>) => {
    void search
    return (
      <a href={to} {...rest}>
        {children}
      </a>
    )
  },
}))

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
  addIncome: vi.fn(),
  deleteIncome: vi.fn(),
  addRepeatingIncome: vi.fn(),
  updateIncome: vi.fn(),
  addRecurring: vi.fn(),
  updateRecurring: vi.fn(),
  setRecurringPaused: vi.fn(),
  deleteRecurring: vi.fn(),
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
}))
vi.mock('@/lib/appSettings', async (importOriginal) => ({
  ...(await importOriginal<typeof AppSettings>()),
  getCurrencySettings: vi.fn(),
  updateCurrencySettings: vi.fn(),
  getAppSettings: vi.fn(),
  updateAppSettings: vi.fn(),
}))
vi.mock('@/lib/conversion', () => {
  class FakeMainCurrencyChangeError extends Error {
    readonly code: string
    constructor(code: string, message: string) {
      super(message)
      this.name = 'MainCurrencyChangeError'
      this.code = code
    }
  }
  return {
    CONVERSION_STATUS_QUERY_KEY: ['conversion-status'],
    MainCurrencyChangeError: FakeMainCurrencyChangeError,
    getConversionStatus: vi.fn(),
    changeMainCurrency: vi.fn(),
    requestConversion: vi.fn(),
  }
})
vi.mock('@/lib/backupReminder', async (importOriginal) => ({
  ...(await importOriginal<typeof BackupReminder>()),
  getBackupReminderStatus: vi.fn(),
  snoozeBackupReminder: vi.fn(),
  getBackupSettings: vi.fn(),
  updateBackupSettings: vi.fn(),
}))
vi.mock('@/lib/installHint', async (importOriginal) => ({
  ...(await importOriginal<typeof InstallHint>()),
  shouldShowInstallHint: () => true,
}))
vi.mock('@/lib/storagePersistence', async (importOriginal) => ({
  ...(await importOriginal<typeof StoragePersistence>()),
  getStorageStatus: vi.fn(),
}))
vi.mock('@/lib/rates', async (importOriginal) => ({
  ...(await importOriginal<typeof Rates>()),
  rateProvider: { id: 'nbu', getRates: vi.fn() },
}))
vi.mock('@/lib/vault', () => ({
  lockVault: vi.fn(),
  changePassword: vi.fn(),
  regenerateRecoveryKey: vi.fn(),
  VaultError: class VaultError extends Error {},
}))
vi.mock('@/lib/backup', () => ({
  downloadBackup: vi.fn(),
  formatRestoreSummary: vi.fn(),
}))
vi.mock('@/lib/localExport', () => ({ exportAllLocalData: vi.fn() }))
vi.mock('@/lib/localImport', () => ({ importLocalDataFile: vi.fn() }))
vi.mock('@/lib/localWipe', () => ({
  reloadToHome: vi.fn(),
  wipeLocalData: vi.fn(),
}))
vi.mock('@/lib/accountSession', () => ({
  ACCOUNT_SESSION_QUERY_KEY: ['account-session'],
  useAccountsVisible: vi.fn(),
  useAccountSession: vi.fn(),
  signOutAccount: vi.fn(),
}))
vi.mock('@/components/RestoreBackupDialog', () => ({
  RestoreBackupDialog: () => null,
}))
vi.mock('@/components/RemoveDataDialog', () => ({
  RemoveDataDialog: () => null,
}))
vi.mock('@/components/settings/DeleteAccountDialog', () => ({
  DeleteAccountDialog: () => null,
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const CYRILLIC = /[Ѐ-ӿ]/
const FORBIDDEN = /\b(Save|Cancel|Add|Delete|Settings|Income|Expenses)\b/

// Everything a user can see or hear on the page: text plus the accessible
// attributes.
function visibleStrings(): Array<string> {
  const strings: Array<string> = [document.body.textContent]
  for (const attribute of ['aria-label', 'placeholder', 'title', 'alt']) {
    document.body
      .querySelectorAll(`[${attribute}]`)
      .forEach((el) => strings.push(el.getAttribute(attribute) ?? ''))
  }
  return strings
}

function expectUkrainianOnly() {
  const strings = visibleStrings()

  expect(strings.join('\n')).toMatch(CYRILLIC)
  expect(strings.filter((s) => FORBIDDEN.test(s))).toEqual([])
}

function renderUk(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider initialLang="uk">{ui}</I18nProvider>
    </QueryClientProvider>,
  )
}

function renderRoute(Route: { options: { component?: unknown } }) {
  const Page = Route.options.component as ComponentType | undefined
  if (!Page) throw new Error('route has no component')
  return renderUk(<Page />)
}

const NOW = new Date().toISOString()
const YESTERDAY = dayjs().subtract(1, 'day').format('YYYY-MM-DD')

const FOOD: Category = { id: 'c1', name: 'Food', icon: '🍔' }
const COFFEE: Category = { id: 'c2', name: 'Coffee', icon: '☕' }
const SALARY: Category = { id: 'ic1', name: 'Salary', icon: '💼' }

const EXPENSES: Array<Expense> = [
  {
    id: 'e1',
    amount: 1250.5,
    currency: 'UAH',
    categoryId: 'c1',
    description: 'Lunch',
    createdAt: NOW,
    category: FOOD,
  },
  {
    id: 'e2',
    amount: 65,
    currency: 'UAH',
    categoryId: 'c2',
    description: 'Latte',
    createdAt: NOW,
    category: COFFEE,
  },
  {
    id: 'e3',
    amount: 20,
    currency: 'USD',
    categoryId: 'c1',
    description: 'Taxi',
    createdAt: NOW,
    category: FOOD,
  },
]

const INCOME: Array<IncomeEntry> = [
  {
    id: 'i1',
    categoryId: 'ic1',
    category: SALARY,
    amount: 30000,
    currency: 'UAH',
    createdAt: NOW,
  },
]

type StoredBudget = BudgetEntry & {
  categoryName: string
  categoryIcon: string | null
}

const BUDGETS: Array<StoredBudget> = [
  {
    id: 'b1',
    categoryId: 'c1',
    monthlyLimit: 5000,
    currency: 'UAH',
    categoryName: 'Food',
    categoryIcon: '🍔',
  },
]

function recurring(overrides: Partial<RecurringItem> & { id: string }): RecurringItem {
  return {
    kind: 'expense',
    amount: 100,
    currency: 'UAH',
    categoryId: 'c1',
    description: null,
    frequency: { unit: 'month', interval: 1 },
    startDate: '2026-01-15',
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

const RECURRING: Array<RecurringItem> = [
  recurring({
    id: 'r1',
    description: 'Gym',
    amount: 400,
    mode: 'ask',
    startDate: YESTERDAY,
  }),
  recurring({
    id: 'r2',
    description: 'Weekly beans',
    frequency: { unit: 'week', interval: 2 },
    startDate: '2026-05-01',
    handledThrough: '2026-05-15',
  }),
  recurring({
    id: 'r3',
    kind: 'income',
    categoryId: 'ic1',
    description: 'Paycheck',
    amount: 2000,
    currency: 'EUR',
    startDate: '2026-05-01',
    handledThrough: '2026-05-01',
  }),
]

const APP_SETTINGS = {
  autoLockMinutes: 15,
  installHintDismissed: false,
  persistRequestedAt: null,
  recoveryKeyConfirmed: false,
}

const RATES: RateTable = {
  base: 'UAH',
  effectiveDate: dayjs().format('YYYY-MM-DD'),
  perBase: { UAH: 1, USD: 41.52, EUR: 45.1 },
}

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  setLang('en', { persist: false })
  cancelCreateVault()
  vi.mocked(getAllCategories).mockResolvedValue([FOOD, COFFEE])
  vi.mocked(getAllIncomeCategories).mockResolvedValue([SALARY])
  vi.mocked(getExpensesForRange).mockResolvedValue(EXPENSES)
  vi.mocked(getAllExpenses).mockResolvedValue(EXPENSES)
  vi.mocked(getAllIncome).mockResolvedValue(INCOME)
  vi.mocked(getAllBudgets).mockResolvedValue(BUDGETS)
  vi.mocked(getAllRecurring).mockResolvedValue(RECURRING)
  vi.mocked(getCurrencySettings).mockResolvedValue({
    mainCurrency: 'UAH',
    fetchExchangeRates: true,
  })
  vi.mocked(getAppSettings).mockResolvedValue(APP_SETTINGS)
  vi.mocked(getBackupReminderStatus).mockResolvedValue({
    show: true,
    daysSinceBackup: 19,
  })
  vi.mocked(getBackupSettings).mockResolvedValue({
    backupReminderDays: 14,
    lastBackupAt: null,
    lastDataChangeAt: null,
    backupReminderSnoozedUntil: null,
  })
  vi.mocked(getConversionStatus).mockResolvedValue({
    mainCurrency: 'UAH',
    fetchExchangeRates: true,
    totalEntries: 3,
    pendingEntries: 1,
    pendingBudgets: 0,
  })
  vi.mocked(getStorageStatus).mockResolvedValue({
    persisted: false,
    usage: 1536,
    quota: 1048576,
  })
  vi.mocked(rateProvider.getRates).mockResolvedValue(RATES)
  vi.mocked(useAccountsVisible).mockReturnValue(false)
  vi.mocked(useAccountSession).mockReturnValue(null)
  vi.spyOn(AnalyticsRoute, 'useSearch').mockReturnValue({})
  vi.spyOn(AnalyticsRoute, 'useNavigate').mockReturnValue(vi.fn() as never)
  vi.spyOn(TransactionsRoute, 'useSearch').mockReturnValue({ add: 'expense' })
  vi.spyOn(TransactionsRoute, 'useNavigate').mockReturnValue(vi.fn() as never)
  // The Recurring page calls both hooks too; an empty search = no drawer.
  vi.spyOn(RecurringRoute, 'useSearch').mockReturnValue({})
  vi.spyOn(RecurringRoute, 'useNavigate').mockReturnValue(vi.fn() as never)
  vi.spyOn(SettingsRoute, 'useSearch').mockReturnValue({})
  vi.spyOn(SettingsRoute, 'useNavigate').mockReturnValue(vi.fn() as never)
})

afterEach(() => {
  cleanup()
  act(() => {
    setVaultPhase('checking')
  })
  setLang('en', { persist: false })
  vi.restoreAllMocks()
})

class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('home in Ukrainian', () => {
  beforeEach(() => {
    // A phone: the (min-width: 1024px) query does not match.
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        dispatchEvent: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      })),
    })
    window.history.replaceState(null, '')
    vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    Element.prototype.scrollIntoView = vi.fn()
  })

  afterEach(() => {
    Reflect.deleteProperty(window, 'matchMedia')
    vi.unstubAllGlobals()
  })

  async function openHome() {
    setVaultPhase('unlocked')
    renderRoute(IndexRoute)
    await screen.findByTestId('home-totals')
  }

  async function expandAttention() {
    fireEvent.click(await screen.findByTestId('attention-toggle'))
    await screen.findByTestId('recovery-key-unconfirmed-banner')
    await screen.findByTestId('backup-reminder-banner')
    await screen.findByTestId('install-hint')
    await screen.findByTestId('recurring-due-row')
  }

  it('has no English UI words, with грн amounts, the attention row, the feed and the add card', async () => {
    await openHome()
    await expandAttention()

    expect((await screen.findAllByTestId('home-feed-row')).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByTestId('add-card')).toBeTruthy()
    expect(screen.getByTestId('add-card-tab-expense').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('add-card-tab-income').textContent).toMatch(CYRILLIC)
    for (const id of ['add-bar', 'add-bar-expense', 'add-bar-income', 'add-sheet']) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
    expect(document.body.textContent).toContain('грн')
    expect(document.body.textContent).toMatch(/1\s250,50 грн/u)
    expect(screen.getByTestId('home-totals').textContent).toMatch(CYRILLIC)
    expectUkrainianOnly()
  })

  it('writes the attention count in Ukrainian and it equals the number of items', async () => {
    await openHome()
    await expandAttention()

    const items = screen.getAllByTestId('attention-item')
    const text = screen.getByTestId('attention-count').textContent
    expect(text).toMatch(CYRILLIC)
    expect(text).toBe(plural('dashboard.attention', items.length))
  })

  it('translates the banners', async () => {
    await openHome()
    await expandAttention()

    const recovery = screen.getByTestId('recovery-key-unconfirmed-text')
    const backup = screen.getByTestId('backup-reminder-text')
    for (const el of [
      recovery,
      backup,
      screen.getByTestId('backup-reminder-now'),
      screen.getByTestId('backup-reminder-later'),
      screen.getByTestId('recovery-key-unconfirmed-action'),
      screen.getByTestId('install-hint-dismiss'),
    ]) {
      expect(el.textContent).toMatch(CYRILLIC)
    }
    expect(backup.textContent).toContain('19')
    expect(recovery.textContent).not.toContain("You haven't saved a recovery key")
  })

  it('translates the recurring items that are due', async () => {
    await openHome()
    await expandAttention()

    const due = screen.getByTestId('recurring-due-row')
    expect(due.textContent).toMatch(CYRILLIC)
    expect(due.textContent).toContain('Gym')
    expect(screen.getByTestId('recurring-due-add').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('recurring-due-skip').textContent).toMatch(CYRILLIC)
  })

  it('the phone add card has no English UI words, a Ukrainian currency pill and the date as numbers', async () => {
    await openHome()

    expect(screen.getByTestId('add-entry-description-toggle').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('add-entry-save').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('add-entry-currency-pill').getAttribute('aria-label')).toBe(
      'Валюта: UAH',
    )
    expect(screen.queryByTestId('add-entry-currency')).toBeNull()
    expect(screen.getByTestId('add-entry-date-value').textContent).toBe(
      formatNumericDate(dayjs().format('YYYY-MM-DD'), 'uk'),
    )
    expectUkrainianOnly()
  })

  it('the Income tab of the add card has no English UI words', async () => {
    await openHome()

    fireEvent.click(screen.getByTestId('add-card-tab-income'))

    expect(screen.getByTestId('add-card-tab-income').getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('add-entry-save').textContent).toMatch(CYRILLIC)
    expectUkrainianOnly()
  })

  it('the open category list has no English UI words', async () => {
    await openHome()

    fireEvent.click(screen.getByTestId('add-entry-category'))

    await screen.findByTestId('add-entry-category-list')
    expect(screen.getAllByTestId('add-entry-category-option')).toHaveLength(2)
    expectUkrainianOnly()
  })

  it('the open currency list has a Ukrainian name and no English UI words', async () => {
    await openHome()

    fireEvent.click(screen.getByTestId('add-entry-currency-pill'))

    const list = screen.getByTestId('add-entry-currency-list')
    expect(list.getAttribute('aria-label')).toBe('Валюта')
    expect(screen.getAllByTestId('add-entry-currency-option')).toHaveLength(3)
    expectUkrainianOnly()
  })
})

describe('Transactions page with the drawer open, in Ukrainian', () => {
  it('has no English UI words in the table, the filter and the drawer', async () => {
    renderRoute(TransactionsRoute)

    await screen.findByTestId('transactions-page')
    await screen.findAllByTestId('transaction-row')
    await screen.findByTestId('expense-drawer')
    expect(screen.getByTestId('expense-drawer-title').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('transactions-add-btn').textContent).toMatch(CYRILLIC)
    expect(document.body.textContent).toMatch(/1\s250,50 грн/u)
    expectUkrainianOnly()
  })

  it('has no English UI words with the drawer closed', async () => {
    vi.spyOn(TransactionsRoute, 'useSearch').mockReturnValue({})

    renderRoute(TransactionsRoute)

    await screen.findAllByTestId('transaction-row')
    expect(screen.queryByTestId('expense-drawer')).toBeNull()
    expectUkrainianOnly()
  })

  it('has no English UI words with the URL filter chip showing', async () => {
    const today = dayjs().format('YYYY-MM-DD')
    vi.spyOn(TransactionsRoute, 'useSearch').mockReturnValue({
      from: dayjs().startOf('month').format('YYYY-MM-DD'),
      to: today,
    })

    renderRoute(TransactionsRoute)

    await screen.findAllByTestId('transaction-row')
    const clear = await screen.findByTestId('transactions-filter-clear')
    expect(clear.getAttribute('aria-label')).toMatch(CYRILLIC)
    expectUkrainianOnly()
  })

  it('lists expenses and income together in Ukrainian, with the type filter and the summary', async () => {
    vi.spyOn(TransactionsRoute, 'useSearch').mockReturnValue({})

    renderRoute(TransactionsRoute)

    await screen.findAllByTestId('transaction-row')
    await screen.findAllByTestId('income-row')
    for (const id of [
      'transactions-type-all',
      'transactions-type-expense',
      'transactions-type-income',
    ]) {
      expect(screen.getByTestId(id).textContent, id).toMatch(CYRILLIC)
    }
    expect(screen.getByTestId('transactions-type-filter').getAttribute('aria-label')).toMatch(
      CYRILLIC,
    )
    const summary = await screen.findByTestId('transactions-summary')
    expect(summary.textContent).toMatch(CYRILLIC)
    expect(summary.textContent).toContain('грн')
    expect(screen.getByTestId('income-row').textContent).toMatch(/30\s000,00 грн/u)
    expectUkrainianOnly()
  })

  it('the add menu is Ukrainian', async () => {
    vi.spyOn(TransactionsRoute, 'useSearch').mockReturnValue({})

    renderRoute(TransactionsRoute)
    await screen.findAllByTestId('transaction-row')

    fireEvent.click(screen.getByTestId('transactions-add-btn'))

    const menu = screen.getByTestId('transactions-add-menu')
    expect(menu.getAttribute('aria-label')).toMatch(CYRILLIC)
    expect(screen.getByTestId('transactions-add-expense').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('transactions-add-income').textContent).toMatch(CYRILLIC)
    expectUkrainianOnly()
  })

  it('has no English UI words with a lone type chip', async () => {
    vi.spyOn(TransactionsRoute, 'useSearch').mockReturnValue({ type: 'expense' })

    renderRoute(TransactionsRoute)

    await screen.findAllByTestId('transaction-row')
    const chip = await screen.findByTestId('transactions-filter-chip')
    expect(chip.textContent).toMatch(CYRILLIC)
    expect(chip.textContent).not.toContain('Expenses')
    expectUkrainianOnly()
  })
})

describe('Transactions page, Income type, in Ukrainian (was the Income page)', () => {
  beforeEach(() => {
    vi.spyOn(TransactionsRoute, 'useSearch').mockReturnValue({ type: 'income' })
  })

  it('has no English UI words in the header, the Add button and the table', async () => {
    renderRoute(TransactionsRoute)

    await screen.findByTestId('transactions-page')
    await screen.findAllByTestId('income-row')
    expect(screen.queryByTestId('add-income-form')).toBeNull()
    expect(screen.getByTestId('transactions-add-btn').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('transactions-add-fab').getAttribute('aria-label')).toMatch(CYRILLIC)
    expect(screen.getByTestId('income-row').textContent).toMatch(/30\s000,00 грн/u)
    expect(screen.getByTestId('income-edit-button').getAttribute('aria-label')).toMatch(CYRILLIC)
    expect(screen.queryByTestId('income-drawer')).toBeNull()
    expect(screen.queryAllByTestId('transaction-row')).toHaveLength(0)
    expectUkrainianOnly()
  })

  it('has no English UI words with the add drawer open', async () => {
    vi.spyOn(TransactionsRoute, 'useSearch').mockReturnValue({ add: 'income' })

    renderRoute(TransactionsRoute)

    await screen.findAllByTestId('income-row')
    const drawer = await screen.findByTestId('income-drawer')
    expect(drawer.getAttribute('data-mode')).toBe('add')
    expect(screen.getByTestId('income-drawer-title').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('income-drawer-save').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('income-drawer-cancel').textContent).toMatch(CYRILLIC)
    expectUkrainianOnly()
  })

  it('has no English UI words with the edit drawer open', async () => {
    vi.spyOn(TransactionsRoute, 'useSearch').mockReturnValue({ edit: 'i1', kind: 'income' })

    renderRoute(TransactionsRoute)

    const drawer = await screen.findByTestId('income-drawer')
    expect(drawer.getAttribute('data-mode')).toBe('edit')
    expect(screen.getByTestId('income-drawer-title').textContent).toMatch(CYRILLIC)
    expect(screen.queryByTestId('income-drawer-repeat')).toBeNull()
    expectUkrainianOnly()
  })

  it('has no English UI words in the query error state', async () => {
    vi.mocked(getAllIncome).mockRejectedValue(new Error('boom'))

    renderRoute(TransactionsRoute)

    await screen.findByTestId('query-error')
    expectUkrainianOnly()
  })

  it('has no English UI words in the income empty state', async () => {
    vi.mocked(getAllIncome).mockResolvedValue([])

    renderRoute(TransactionsRoute)

    await screen.findByTestId('transactions-page')
    await waitFor(() => {
      expect(screen.queryAllByTestId('income-row')).toHaveLength(0)
    })
    await waitFor(() => {
      expect(document.body.textContent).not.toContain('No income recorded yet')
    })
    expectUkrainianOnly()
  })
})

describe('Recurring page in Ukrainian', () => {
  it('has no English UI words in the header, the summary, the tabs and the table', async () => {
    renderRoute(RecurringRoute)

    await screen.findAllByTestId('recurring-row')
    await waitFor(() => {
      expect(screen.getByTestId('recurring-summary-income-total').textContent).toContain('≈')
    })
    expect(screen.getByTestId('recurring-add-btn').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('recurring-add-fab').getAttribute('aria-label')).toMatch(CYRILLIC)
    expect(screen.getByTestId('recurring-summary').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('recurring-summary-next-sub').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('recurring-summary-expense-total').textContent).toContain('грн')
    expect(screen.getByTestId('recurring-summary-expense-count').textContent).toMatch(CYRILLIC)
    for (const id of ['recurring-tab-active', 'recurring-tab-paused', 'recurring-tab-ended']) {
      expect(screen.getByTestId(id).textContent, id).toMatch(CYRILLIC)
    }
    expect(screen.getByTestId('recurring-row-due').textContent).toMatch(CYRILLIC)
    expect(document.body.textContent).toContain('Кожні 2 тижні')
    expect(screen.queryByTestId('recurring-form')).toBeNull()
    expect(screen.queryByTestId('recurring-drawer')).toBeNull()
    expectUkrainianOnly()
  })

  it('has no English UI words with the add drawer open', async () => {
    vi.spyOn(RecurringRoute, 'useSearch').mockReturnValue({ add: 'recurring' })

    renderRoute(RecurringRoute)

    await screen.findAllByTestId('recurring-row')
    const drawer = await screen.findByTestId('recurring-drawer')
    expect(drawer.getAttribute('data-mode')).toBe('add')
    expect(screen.getByTestId('recurring-drawer-title').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('recurring-drawer-save').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('recurring-drawer-cancel').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('recurring-drawer-backfill')).toBeTruthy()
    expectUkrainianOnly()
  })

  it('has no English UI words with the edit drawer open', async () => {
    vi.spyOn(RecurringRoute, 'useSearch').mockReturnValue({ edit: 'r1' })

    renderRoute(RecurringRoute)

    const drawer = await screen.findByTestId('recurring-drawer')
    expect(drawer.getAttribute('data-mode')).toBe('edit')
    expect(screen.getByTestId('recurring-drawer-title').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('recurring-drawer-delete').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('recurring-drawer-edit-note').textContent).toMatch(CYRILLIC)
    expect(screen.queryByTestId('recurring-drawer-backfill')).toBeNull()
    expectUkrainianOnly()
  })

  it('has no English UI words in the empty state', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([])

    renderRoute(RecurringRoute)

    await screen.findByTestId('recurring-empty')
    expect(screen.getByTestId('recurring-empty').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('recurring-empty-add').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('recurring-summary-next-sub').textContent).toMatch(CYRILLIC)
    expectUkrainianOnly()
  })

  it('has no English UI words in the empty Paused tab', async () => {
    renderRoute(RecurringRoute)
    await screen.findAllByTestId('recurring-row')

    fireEvent.click(screen.getByTestId('recurring-tab-paused'))

    const empty = await screen.findByTestId('recurring-empty')
    expect(empty.textContent).toMatch(CYRILLIC)
    expect(empty.textContent).not.toContain('No paused items')
    expectUkrainianOnly()
  })

  it('has no English UI words while loading', async () => {
    vi.mocked(getAllRecurring).mockReturnValue(new Promise(() => {}))

    renderRoute(RecurringRoute)

    await screen.findByTestId('recurring-loading')
    expect(screen.getByTestId('recurring-tab-active').textContent).toMatch(CYRILLIC)
    expectUkrainianOnly()
  })

  it('has no English UI words in the query error state', async () => {
    vi.mocked(getAllRecurring).mockRejectedValue(new Error('boom'))

    renderRoute(RecurringRoute)

    await screen.findByTestId('query-error')
    expectUkrainianOnly()
  })
})

describe('Analytics page in Ukrainian', () => {
  it('has no English UI words in the summary, the categories and the charts', async () => {
    renderRoute(AnalyticsRoute)

    await screen.findByTestId('analytics-summary')
    await screen.findByTestId('analytics-where')
    expect(screen.getByTestId('analytics-spent').textContent).toMatch(/грн/)
    expect(screen.getByTestId('analytics-spent').textContent).toContain(
      formatAmount(1315.5, 'uk'),
    )
    expect(screen.getByTestId('analytics-where').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('analytics-pace').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('analytics-monthly').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('analytics-largest').textContent).toMatch(CYRILLIC)
    expectUkrainianOnly()
  })

  it('has no English UI words in the budget history', async () => {
    renderRoute(AnalyticsRoute)

    await screen.findByTestId('analytics-budget')
    expect(screen.getByTestId('analytics-budget').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('analytics-budget-legend').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('analytics-budget-note').textContent).toMatch(CYRILLIC)
    expectUkrainianOnly()
  })

  it('has no English UI words in the period bar', async () => {
    renderRoute(AnalyticsRoute)

    await screen.findByTestId('analytics-period-bar')
    for (const id of [
      'analytics-preset-this-month',
      'analytics-preset-last-month',
      'analytics-preset-three-months',
      'analytics-preset-year-to-date',
      'analytics-preset-twelve-months',
      'analytics-preset-custom',
    ]) {
      expect(screen.getByTestId(id).textContent, id).toMatch(CYRILLIC)
    }
    expect(screen.getByTestId('analytics-period-prev').getAttribute('aria-label')).toMatch(CYRILLIC)
    expect(screen.getByTestId('analytics-period-next').getAttribute('aria-label')).toMatch(CYRILLIC)
  })

  it('has no English UI words when there is no data', async () => {
    vi.mocked(getAllExpenses).mockResolvedValue([])
    vi.mocked(getAllIncome).mockResolvedValue([])
    vi.mocked(getAllBudgets).mockResolvedValue([])

    renderRoute(AnalyticsRoute)

    await screen.findByTestId('analytics-empty')
    expect(screen.getByTestId('analytics-empty').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('analytics-empty-go-now').textContent).toMatch(CYRILLIC)
    expectUkrainianOnly()
  })

  it('has no English UI words while loading', async () => {
    vi.mocked(getAllIncome).mockReturnValue(new Promise(() => {}))

    renderRoute(AnalyticsRoute)

    await screen.findByTestId('analytics-loading')
    expect(screen.getByTestId('analytics-loading-status').textContent).toMatch(CYRILLIC)
    expectUkrainianOnly()
  })

  it('the category detail has no English UI words and its own Ukrainian close button', async () => {
    renderRoute(AnalyticsRoute)
    await screen.findByTestId('analytics-where')

    const rows = screen.getAllByTestId('analytics-category-row')
    fireEvent.click(rows[0])

    await screen.findByTestId('analytics-detail')
    const close = screen.getByTestId('analytics-detail-close')
    expect(close.getAttribute('aria-label') ?? close.textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('analytics-detail').textContent).not.toMatch(/\bClose\b/)
    expect(screen.getByTestId('analytics-detail-see-all').textContent).toMatch(CYRILLIC)
    expectUkrainianOnly()
  })
})

describe('every Settings tab in Ukrainian', () => {
  function openTab(tab: string) {
    vi.spyOn(SettingsRoute, 'useSearch').mockReturnValue({ tab } as never)
    return renderRoute(SettingsRoute)
  }

  it('General', async () => {
    openTab('general')

    await screen.findByTestId('general-tab')
    await waitFor(() => {
      expect(
        screen.getByTestId<HTMLSelectElement>('settings-main-currency').value,
      ).toBe('UAH')
    })
    await waitFor(() => {
      expect(screen.getByTestId('settings-conversion-status').textContent.trim()).not.toBe('')
    })
    expect(screen.getByTestId('settings-language')).toBeTruthy()
    expectUkrainianOnly()
  })

  it('Categories', async () => {
    openTab('categories')

    await screen.findByTestId('categories-tab')
    await waitFor(() => {
      expect(screen.getAllByTestId('category-row').length).toBeGreaterThan(0)
    })
    expectUkrainianOnly()
  })

  it('Budget', async () => {
    openTab('budget')

    await screen.findByTestId('budget-tab')
    await waitFor(() => {
      expect(screen.getAllByTestId('budget-row-currency').length).toBeGreaterThan(0)
    })
    expectUkrainianOnly()
  })

  it('Security', async () => {
    openTab('security')

    await screen.findByTestId('security-tab')
    await screen.findByTestId('auto-lock-select')
    expect(screen.getByTestId('change-password-submit').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('lock-now-btn').textContent).toMatch(CYRILLIC)
    expectUkrainianOnly()
  })

  it('Data, with the storage status', async () => {
    openTab('data')

    await screen.findByTestId('data-backup-card')
    await screen.findByTestId('storage-status-label')
    expect(screen.getByTestId('danger-zone-card').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('storage-status-label').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('storage-status-label').textContent).not.toBe('Best-effort')
    expect(screen.getByTestId('storage-status-hint').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('storage-status-usage').textContent).toMatch(/КБ/)
    expect(screen.getByTestId('storage-status-usage').textContent).toMatch(/МБ/)
    expectUkrainianOnly()
  })

  it('Account, when accounts are visible', async () => {
    vi.mocked(useAccountsVisible).mockReturnValue(true)

    openTab('account')

    await screen.findByTestId('account-tab')
    expect(screen.getByTestId('settings-section-title').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('account-sign-in-link').textContent).toMatch(CYRILLIC)
    expectUkrainianOnly()
  })

  it('the section title and the back arrow are translated', async () => {
    openTab('general')

    await screen.findByTestId('general-tab')
    expect(screen.getByTestId('settings-section-title').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('settings-back').getAttribute('aria-label')).toMatch(CYRILLIC)
  })

  it('the settings index, its group titles and descriptions are translated', () => {
    vi.mocked(useAccountsVisible).mockReturnValue(true)
    vi.spyOn(SettingsRoute, 'useSearch').mockReturnValue({})

    renderRoute(SettingsRoute)

    expect(screen.getByTestId('settings-index')).toBeTruthy()
    expect(screen.getByTestId('settings-index').getAttribute('aria-label')).toMatch(CYRILLIC)
    for (const group of ['budget', 'device', 'cloud']) {
      const title = screen.getByTestId(`settings-group-${group}-title`).textContent
      expect(title, title).toMatch(CYRILLIC)
    }
    for (const item of ['general', 'categories', 'budget', 'security', 'data', 'account']) {
      const text = screen.getByTestId(`settings-item-${item}`).textContent
      expect(text, text).toMatch(CYRILLIC)
    }
    expect(screen.getByTestId('settings-item-general').textContent).toMatch(CYRILLIC)
    expect(screen.queryAllByRole('tab')).toHaveLength(0)
    expectUkrainianOnly()
  })
})

describe('navigation in Ukrainian', () => {
  it('the menu of an unlocked app has no English UI words', () => {
    setVaultPhase('unlocked')
    renderUk(<Header />)

    fireEvent.click(screen.getByTestId('header-menu-btn'))

    expect(screen.getByTestId('nav-link-recurring').textContent).toMatch(CYRILLIC)
    expectUkrainianOnly()
  })

  it('the menu shows the Account link in Ukrainian when accounts are visible', () => {
    vi.mocked(useAccountsVisible).mockReturnValue(true)
    setVaultPhase('unlocked')
    renderUk(<Header />)

    fireEvent.click(screen.getByTestId('header-menu-btn'))

    const account = screen.getByTestId('nav-link-account')
    expect(account.textContent).toMatch(CYRILLIC)
    expect(account.textContent).toContain('Обліковий запис')
    expect(screen.queryByTestId('nav-link-profile')).toBeNull()
    expectUkrainianOnly()
  })
})

describe('byte sizes in Ukrainian', () => {
  it('uses Ukrainian units and the decimal comma', () => {
    setLang('uk', { persist: false })

    expect(formatBytes(512)).toBe('512 Б')
    expect(formatBytes(1536)).toBe('1,5 КБ')
    expect(formatBytes(1048576)).toBe('1,0 МБ')
    expect(formatBytes(1536)).not.toBe(formatBytes(1048576))
  })

  it('keeps the English units and the decimal point in English', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(1048576)).toBe('1.0 MB')
    expect(formatAmount(1.5, 'en')).toBe('1.50')
  })
})
