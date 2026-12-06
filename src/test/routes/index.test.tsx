// CONTRACT_GAP: the loading state of the route is asserted through
//   aria-busy="true" (plan: PageContainer aria-busy), because the contract
//   gives no test id for it; the one query below is an attribute query, not a
//   class query.
// CONTRACT_GAP: the exact day of an entry made "now" can be the previous local
//   day when a run crosses midnight; the feed tests only count rows.
//
// The Home route (inline add card on both layouts). Environment:
// - window.matchMedia is a fake: wide=true is desktop, wide=false phone (the
//   same card with the phone fields; no bar, no sheet), wide=null no matchMedia
//   at all (no add card).
// - ResizeObserver and scrollIntoView are stubbed (Radix Popover).
// - The banners are the real components behind AttentionRow; the three data
//   readers (installHint, appSettings, backupReminder) are mocked.
// - Link is a plain anchor.
// Dates are built from the real clock, so the tests hold on any day.
// "Focus inside the click" is read by a listener on the document while the
// click is still being dispatched (before act() flushes effects).

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import dayjs from 'dayjs'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type * as ReactRouter from '@tanstack/react-router'
import type * as AppSettings from '@/lib/appSettings'

import type { Expense, IncomeEntry, RecurringItem } from '@/lib/domain'
import { setLang, translate } from '@/i18n/core'
import { formatMoney } from '@/i18n/format'
import { getAppSettings, getCurrencySettings } from '@/lib/appSettings'
import { getBackupReminderStatus } from '@/lib/backupReminder'
import { shouldShowInstallHint } from '@/lib/installHint'
import {
  addExpense,
  addIncome,
  getAllBudgets,
  getAllCategories,
  getAllIncome,
  getAllIncomeCategories,
  getAllRecurring,
  getExpensesForRange,
} from '@/lib/localDb'
import { WIDE_QUERY } from '@/lib/useWideLayout'
import { cancelCreateVault, setVaultPhase } from '@/lib/vaultSession'
import { Route } from '@/routes/index'

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>()
  return {
    ...actual,
    Link: ({
      to,
      search,
      children,
      ...rest
    }: {
      to: string
      search?: Record<string, string>
      children?: ReactNode
      [key: string]: unknown
    }) => (
      <a
        href={search ? `${to}?${new URLSearchParams(search).toString()}` : to}
        {...rest}
      >
        {children}
      </a>
    ),
  }
})

vi.mock('@/lib/localDb', () => ({
  getAllCategories: vi.fn(),
  getAllIncomeCategories: vi.fn(),
  getExpensesForRange: vi.fn(),
  getAllIncome: vi.fn(),
  getAllBudgets: vi.fn(),
  getAllRecurring: vi.fn(),
  addExpense: vi.fn(),
  addIncome: vi.fn(),
  deleteExpense: vi.fn(),
  confirmRecurringOccurrence: vi.fn(),
  skipRecurringOccurrence: vi.fn(),
  spaceDb: vi.fn(),
}))
vi.mock('@/lib/vault', () => ({ lockVault: vi.fn() }))
vi.mock('@/lib/localWipe', () => ({ reloadToHome: vi.fn() }))
vi.mock('@/lib/backup', () => ({
  formatRestoreSummary: vi.fn(),
  downloadBackup: vi.fn(),
}))
vi.mock('@/lib/installHint', () => ({ shouldShowInstallHint: vi.fn() }))
vi.mock('@/lib/appSettings', async (importOriginal) => ({
  ...(await importOriginal<typeof AppSettings>()),
  getAppSettings: vi.fn(),
  updateAppSettings: vi.fn(),
  getCurrencySettings: vi.fn(),
}))
vi.mock('@/lib/backupReminder', () => ({
  BACKUP_REMINDER_QUERY_KEY: ['backup-reminder'],
  getBackupReminderStatus: vi.fn(),
  snoozeBackupReminder: vi.fn(),
  backupReminderText: (days: number | null) =>
    days === null ? 'No backup yet.' : `Last backup: ${days} days ago.`,
}))
vi.mock('@/components/RestoreBackupDialog', () => ({ RestoreBackupDialog: () => null }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const FOOD = { id: 'c1', name: 'Food', icon: '🍔' }
const SALARY = { id: 'ic1', name: 'Salary', icon: '💼' }

const REMOVED_IDS = [
  'add-bar',
  'add-bar-expense',
  'add-bar-income',
  'add-sheet',
  'add-sheet-title',
  'add-sheet-close',
]

const SETTINGS = {
  autoLockMinutes: 15,
  installHintDismissed: false,
  persistRequestedAt: null,
  recoveryKeyConfirmed: true,
}

function expenseOf(overrides: Partial<Expense> & { id: string }): Expense {
  return {
    amount: 30,
    currency: 'UAH',
    categoryId: 'c1',
    category: FOOD,
    description: 'Lunch',
    createdAt: new Date().toISOString(),
    ...overrides,
  }
}

function incomeOf(overrides: Partial<IncomeEntry> & { id: string }): IncomeEntry {
  return {
    categoryId: 'ic1',
    category: SALARY,
    amount: 1000,
    currency: 'UAH',
    createdAt: new Date().toISOString(),
    ...overrides,
  }
}

function recurringItem(
  overrides: Partial<RecurringItem> & { id: string },
): RecurringItem {
  return {
    kind: 'expense',
    amount: 100,
    currency: 'UAH',
    categoryId: 'c1',
    description: null,
    frequency: { unit: 'month', interval: 1 },
    startDate: dayjs().format('YYYY-MM-DD'),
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

// ── environment fakes ───────────────────────────────────────────────────────

const media = { wide: false, listeners: new Set<() => void>() }

function installMatchMedia(wide: boolean) {
  media.wide = wide
  media.listeners.clear()
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      get matches() {
        return query === WIDE_QUERY ? media.wide : false
      },
      media: query,
      onchange: null,
      dispatchEvent: vi.fn(),
      addEventListener: (_type: string, l: () => void) => media.listeners.add(l),
      removeEventListener: (_type: string, l: () => void) => media.listeners.delete(l),
      addListener: (l: () => void) => media.listeners.add(l),
      removeListener: (l: () => void) => media.listeners.delete(l),
    })),
  })
}

function setWide(next: boolean) {
  media.wide = next
  act(() => {
    for (const listener of Array.from(media.listeners)) listener()
  })
}

class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function renderIndex() {
  const Page = Route.options.component as React.ComponentType | undefined
  if (!Page) throw new Error('route has no component')
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  )
}

interface HomeOptions {
  wide?: boolean | null
  expenses?: Array<Expense>
  income?: Array<IncomeEntry>
  budgets?: Array<unknown>
  recurring?: Array<RecurringItem>
  categories?: Array<typeof FOOD>
  incomeCategories?: Array<typeof SALARY>
}

async function renderHome(options: HomeOptions = {}) {
  const wide = options.wide === undefined ? false : options.wide
  if (wide !== null) installMatchMedia(wide)
  vi.mocked(getAllCategories).mockResolvedValue(options.categories ?? [FOOD])
  vi.mocked(getAllIncomeCategories).mockResolvedValue(options.incomeCategories ?? [SALARY])
  vi.mocked(getExpensesForRange).mockResolvedValue(options.expenses ?? [])
  vi.mocked(getAllIncome).mockResolvedValue(options.income ?? [])
  vi.mocked(getAllBudgets).mockResolvedValue((options.budgets ?? []) as never)
  vi.mocked(getAllRecurring).mockResolvedValue(options.recurring ?? [])
  setVaultPhase('unlocked')
  renderIndex()
  await screen.findByTestId('home-totals')
}

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30))
  })

const money = (n: number) => formatMoney(n, 'UAH', 'en')
const follows = (a: HTMLElement, b: HTMLElement) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

// document.activeElement as seen by a listener on the document while the event
// is still being dispatched: before act() flushes effects, so a focus() in an
// effect or a timer is not seen.
function activeElementDuringDispatch(type: string, fire: () => void): Element | null {
  let seen = null as Element | null
  const listener = () => {
    seen = document.activeElement
  }
  document.addEventListener(type, listener, { once: true })
  fire()
  document.removeEventListener(type, listener)
  return seen
}

const amountInput = () => screen.getByTestId<HTMLInputElement>('add-entry-amount')

beforeEach(() => {
  vi.resetAllMocks()
  setLang('en', { persist: false })
  window.history.replaceState(null, '')
  // A real history.back() fires popstate later, into whatever test runs then.
  vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  Element.prototype.scrollIntoView = vi.fn()
  vi.mocked(getAllCategories).mockResolvedValue([])
  vi.mocked(getAllIncomeCategories).mockResolvedValue([])
  vi.mocked(getExpensesForRange).mockResolvedValue([])
  vi.mocked(getAllIncome).mockResolvedValue([])
  vi.mocked(getAllBudgets).mockResolvedValue([])
  vi.mocked(getAllRecurring).mockResolvedValue([])
  vi.mocked(getCurrencySettings).mockResolvedValue({
    mainCurrency: 'UAH',
    fetchExchangeRates: true,
  })
  vi.mocked(getAppSettings).mockResolvedValue(SETTINGS)
  vi.mocked(shouldShowInstallHint).mockReturnValue(false)
  vi.mocked(getBackupReminderStatus).mockResolvedValue({ show: false, daysSinceBackup: 1 })
  cancelCreateVault()
})

afterEach(() => {
  cleanup()
  act(() => {
    setVaultPhase('checking')
  })
  Reflect.deleteProperty(window, 'matchMedia')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('index route: vault phase', () => {
  it('renders the Home, not the landing page, when unlocked', async () => {
    await renderHome()

    expect(screen.getByTestId('dashboard-page')).toBeTruthy()
    expect(screen.queryByTestId('landing-start-tracking')).toBeNull()
  })

  it.each(['none', 'locked', 'checking'] as const)(
    'renders the landing page when the phase is %s',
    (phase) => {
      installMatchMedia(false)
      setVaultPhase(phase)
      renderIndex()

      expect(screen.getByTestId('landing-start-tracking')).toBeTruthy()
      expect(screen.queryByTestId('home-totals')).toBeNull()
      expect(screen.queryByTestId('add-bar')).toBeNull()
      expect(screen.queryByTestId('add-card')).toBeNull()
      expect(screen.queryByTestId('dashboard-grid')).toBeNull()
      expect(getAllCategories).not.toHaveBeenCalled()
      expect(getAllRecurring).not.toHaveBeenCalled()
    },
  )

  it('switches from the landing page to the Home when the vault unlocks', async () => {
    installMatchMedia(false)
    vi.mocked(getAllCategories).mockResolvedValue([FOOD])
    setVaultPhase('locked')
    renderIndex()
    expect(screen.getByTestId('landing-start-tracking')).toBeTruthy()

    act(() => {
      setVaultPhase('unlocked')
    })

    await screen.findByTestId('home-totals')
    expect(screen.queryByTestId('landing-start-tracking')).toBeNull()
  })
})

describe('index route: one add card on both layouts, following the 1024 px query', () => {
  it('phone: the card with the phone fields, no bar, no sheet', async () => {
    await renderHome({ wide: false })

    expect(screen.getAllByTestId('add-card')).toHaveLength(1)
    expect(screen.getAllByTestId('add-entry-amount')).toHaveLength(1)
    expect(screen.getByTestId('add-entry-currency-pill')).toBeTruthy()
    expect(screen.queryByTestId('add-entry-currency')).toBeNull()
    expect(screen.getByTestId('add-entry-description-toggle')).toBeTruthy()
    expect(screen.getByTestId('add-entry-date-toggle')).toBeTruthy()
    for (const id of REMOVED_IDS) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
  })

  it('desktop: the card with the desktop fields, no bar, no sheet', async () => {
    await renderHome({ wide: true })

    expect(screen.getAllByTestId('add-card')).toHaveLength(1)
    expect(screen.getAllByTestId('add-entry-amount')).toHaveLength(1)
    expect(screen.getByTestId('add-entry-currency')).toBeTruthy()
    expect(screen.queryByTestId('add-entry-currency-pill')).toBeNull()
    expect(screen.getByTestId('add-entry-description')).toBeTruthy()
    expect(screen.queryByTestId('add-entry-date-toggle')).toBeNull()
    for (const id of REMOVED_IDS) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
  })

  it('without matchMedia there is no add card, and totals use the phone presentation', async () => {
    await renderHome({ wide: null, expenses: [expenseOf({ id: 'a' })] })

    expect(screen.queryByTestId('add-bar')).toBeNull()
    expect(screen.queryByTestId('add-card')).toBeNull()
    expect(screen.queryByTestId('add-entry-amount')).toBeNull()
    expect(screen.getByTestId('home-totals').textContent).toContain(
      translate('en', 'dashboard.thisMonth'),
    )
    expect(screen.getAllByTestId('home-feed-day').length).toBeGreaterThan(0)
  })

  it('asks matchMedia for the 1024 px query', async () => {
    await renderHome({ wide: true })

    expect(window.matchMedia).toHaveBeenCalledWith('(min-width: 1024px)')
  })

  it('shows no add card while the data is loading, and marks the page busy', async () => {
    installMatchMedia(false)
    vi.mocked(getAllCategories).mockReturnValue(new Promise(() => {}))
    setVaultPhase('unlocked')
    renderIndex()

    await waitFor(() => expect(getAllCategories).toHaveBeenCalled())
    expect(document.querySelector('[aria-busy="true"]')).toBeTruthy()
    expect(screen.queryByTestId('add-bar')).toBeNull()
    expect(screen.queryByTestId('add-card')).toBeNull()
    expect(screen.queryByTestId('home-totals')).toBeNull()
    expect(screen.queryByTestId('home-feed')).toBeNull()
  })

  it('shows no add card in the error state', async () => {
    installMatchMedia(false)
    vi.mocked(getAllIncomeCategories).mockRejectedValue(new Error('boom'))
    setVaultPhase('unlocked')
    renderIndex()

    await screen.findByTestId('query-error')
    expect(screen.queryByTestId('add-bar')).toBeNull()
    expect(screen.queryByTestId('add-card')).toBeNull()
    expect(screen.queryByTestId('home-totals')).toBeNull()
  })

  it('loads the income categories and the recurring items itself', async () => {
    await renderHome()

    expect(getAllIncomeCategories).toHaveBeenCalled()
    expect(getAllRecurring).toHaveBeenCalled()
  })

  it('crossing 1024 px remounts the card empty and never shows it twice', async () => {
    await renderHome({ wide: false })
    const phoneCard = screen.getByTestId('add-card')
    fireEvent.change(amountInput(), { target: { value: '77' } })
    expect(amountInput().value).toBe('77')

    setWide(true)

    await waitFor(() => expect(screen.queryByTestId('add-entry-currency-pill')).toBeNull())
    expect(screen.getAllByTestId('add-card')).toHaveLength(1)
    expect(screen.getByTestId('add-card')).not.toBe(phoneCard)
    expect(screen.getByTestId('add-entry-currency')).toBeTruthy()
    expect(amountInput().value).toBe('')
    expect(screen.getByTestId<HTMLInputElement>('add-entry-description').value).toBe('')
    for (const id of REMOVED_IDS) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }

    fireEvent.change(amountInput(), { target: { value: '55' } })
    setWide(false)

    await waitFor(() => expect(screen.queryByTestId('add-entry-currency')).toBeNull())
    expect(screen.getAllByTestId('add-card')).toHaveLength(1)
    expect(screen.getByTestId('add-entry-currency-pill')).toBeTruthy()
    expect(amountInput().value).toBe('')
  })
})

describe('index route: removed sections', () => {
  it.each([false, true])('shows none of the old dashboard (wide = %s)', async (wide) => {
    await renderHome({
      wide,
      expenses: [expenseOf({ id: 'a' })],
      recurring: [
        recurringItem({
          id: 'soon',
          startDate: dayjs().add(2, 'day').format('YYYY-MM-DD'),
        }),
      ],
    })

    for (const id of [
      ...REMOVED_IDS,
      'dashboard-main',
      'dashboard-quick-add',
      'quick-add-space-cue',
      'dashboard-summary',
      'dashboard-hero',
      'dashboard-left-to-spend',
      'dashboard-pace',
      'budget-watch',
      'budget-summary-card',
      'speed-entry-form',
      'recent-activity',
      'recent-activity-item',
      'recurring-due',
      'recurring-upcoming',
      'family-month-card',
      'expense-drawer',
    ]) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
  })
})

describe('index route: layout', () => {
  const classesOf = (testId: string) => screen.getByTestId(testId).className.split(/\s+/)

  it('renders inside a full-width PageContainer with a single column of gap-6', async () => {
    await renderHome()

    expect(screen.getByTestId('dashboard-page').getAttribute('data-page-container')).toBe('full')
    const classes = classesOf('dashboard-page')
    for (const token of ['max-w-6xl', 'mx-auto', 'px-4', 'md:px-8', 'flex', 'flex-col', 'gap-6']) {
      expect(classes, token).toContain(token)
    }
    expect(classes).not.toContain('max-w-xl')
  })

  it('the grid is one column and two columns from lg, with no md: classes', async () => {
    await renderHome()

    const classes = classesOf('dashboard-grid')
    for (const token of ['flex', 'flex-col', 'gap-6', 'lg:grid', 'lg:grid-cols-2', 'lg:items-start', 'lg:gap-8']) {
      expect(classes, token).toContain(token)
    }
    expect(classes.filter((c) => c.startsWith('md:'))).toEqual([])
  })

  it('the side column sits in the second grid column', async () => {
    await renderHome()

    const side = classesOf('dashboard-side')
    for (const token of ['min-w-0', 'flex', 'flex-col', 'gap-6', 'lg:col-start-2', 'lg:row-start-1']) {
      expect(side, token).toContain(token)
    }
    expect(side).not.toContain('lg:col-start-1')
  })

  it.each([
    ['desktop', true],
    ['phone', false],
  ])('%s: the add card is the first grid child, in the first column, before the side column', async (_name, wide) => {
    await renderHome({ wide })

    const grid = screen.getByTestId('dashboard-grid')
    const card = screen.getByTestId('add-card')
    const side = screen.getByTestId('dashboard-side')
    expect(card.parentElement).toBe(grid)
    expect(side.parentElement).toBe(grid)
    expect(grid.children).toHaveLength(2)
    expect(grid.firstElementChild).toBe(card)
    expect(grid.lastElementChild).toBe(side)
    expect(card.className).toContain('lg:col-start-1')
    expect(card.className).toContain('lg:row-start-1')
    expect(follows(card, side)).toBe(true)
  })

  it('phone: the card is inside the page container and no bar is anywhere', async () => {
    await renderHome({ wide: false })

    const page = screen.getByTestId('dashboard-page')
    expect(page.contains(screen.getByTestId('add-card'))).toBe(true)
    for (const id of REMOVED_IDS) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
  })

  it('the side column keeps the phone order: attention row, totals, feed', async () => {
    vi.mocked(getAppSettings).mockResolvedValue({ ...SETTINGS, recoveryKeyConfirmed: false })
    await renderHome({ wide: true, expenses: [expenseOf({ id: 'a' })] })
    const row = await screen.findByTestId('attention-row')

    const side = screen.getByTestId('dashboard-side')
    expect(side.firstElementChild).toBe(row)
    expect(within(side).getByTestId('home-totals')).toBeTruthy()
    expect(within(side).getByTestId('home-feed')).toBeTruthy()
    expect(follows(row, screen.getByTestId('home-totals'))).toBe(true)
    expect(follows(screen.getByTestId('home-totals'), screen.getByTestId('home-feed'))).toBe(true)
    expect(screen.getAllByTestId('attention-row')).toHaveLength(1)
  })

  it('phone: the attention row sits right below the card', async () => {
    vi.mocked(getAppSettings).mockResolvedValue({ ...SETTINGS, recoveryKeyConfirmed: false })
    await renderHome({ wide: false, expenses: [expenseOf({ id: 'a' })] })
    const row = await screen.findByTestId('attention-row')

    expect(follows(screen.getByTestId('add-card'), row)).toBe(true)
    expect(follows(row, screen.getByTestId('home-totals'))).toBe(true)
  })

  it.each([false, true])('has no bottom padding for a bar, whatever is measured (wide = %s)', async (wide) => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const height = this.getAttribute('data-testid') === 'add-bar' ? 88 : 0
      return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: height, width: 0, height, toJSON: () => ({}) }
    })

    await renderHome({ wide })
    await settle()

    expect(screen.getByTestId('dashboard-page').style.paddingBottom).toBe('')
  })
})

describe('index route: totals and feed', () => {
  it('shows today and this month in the main currency, never income, never last month', async () => {
    await renderHome({
      expenses: [
        expenseOf({ id: 'a', amount: 30 }),
        expenseOf({ id: 'old', amount: 500, createdAt: dayjs().subtract(1, 'month').toISOString() }),
      ],
      income: [incomeOf({ id: 'i', amount: 1000 })],
    })

    expect(screen.getByTestId('home-totals-today').textContent).toBe(money(30))
    expect(screen.getByTestId('home-totals-month').textContent).toBe(money(30))
  })

  it('follows the data: another amount gives another figure', async () => {
    await renderHome({ expenses: [expenseOf({ id: 'a', amount: 45 })] })

    expect(screen.getByTestId('home-totals-today').textContent).toBe(money(45))
    expect(screen.getByTestId('home-totals-today').textContent).not.toBe(money(30))
  })

  it('shows 0.00 with no entries', async () => {
    await renderHome()

    expect(screen.getByTestId('home-totals-today').textContent).toBe(money(0))
    expect(screen.getByTestId('home-totals-month').textContent).toBe(money(0))
  })

  it('leaves an entry pending an exchange rate out of the totals and says so in the attention row', async () => {
    await renderHome({
      expenses: [
        expenseOf({ id: 'a', amount: 30 }),
        expenseOf({ id: 'usd', amount: 100, currency: 'USD' }),
      ],
    })

    expect(screen.getByTestId('home-totals-today').textContent).toBe(money(30))
    await screen.findByTestId('attention-row')
    fireEvent.click(screen.getByTestId('attention-toggle'))
    expect(screen.getByTestId('conversion-pending-note')).toBeTruthy()
  })

  it('phone: day-grouped feed of at most 10 entries, totals as Today / This month', async () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      expenseOf({ id: `x${i}`, amount: i + 1, createdAt: dayjs().subtract(i, 'minute').toISOString() }),
    )

    await renderHome({ wide: false, expenses: many })

    expect(screen.getAllByTestId('home-feed-row')).toHaveLength(10)
    expect(screen.getAllByTestId('home-feed-day').length).toBeGreaterThan(0)
    expect(screen.getByTestId('home-totals').textContent).toContain(translate('en', 'dashboard.thisMonth'))
    expect(screen.getByTestId('home-feed-all').getAttribute('href')).toBe('/transactions')
  })

  it('desktop: ungrouped list of at most 6 entries, totals as Spent this month', async () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      expenseOf({ id: `x${i}`, amount: i + 1, createdAt: dayjs().subtract(i, 'minute').toISOString() }),
    )

    await renderHome({ wide: true, expenses: many })

    expect(screen.getAllByTestId('home-feed-row')).toHaveLength(6)
    expect(screen.queryAllByTestId('home-feed-day')).toHaveLength(0)
    expect(screen.getByTestId('home-feed').textContent).toContain(translate('en', 'dashboard.recentActivity'))
    expect(screen.getByTestId('home-totals').textContent).toContain(translate('en', 'dashboard.spentThisMonth'))
  })

  it('mixes expenses and income in the feed, newest first', async () => {
    await renderHome({
      expenses: [expenseOf({ id: 'e', createdAt: dayjs().subtract(10, 'minute').toISOString() })],
      income: [incomeOf({ id: 'i', createdAt: dayjs().subtract(1, 'minute').toISOString() })],
    })

    expect(screen.getAllByTestId('home-feed-row').map((r) => r.getAttribute('data-kind'))).toEqual([
      'income',
      'expense',
    ])
  })

  it.each([false, true])('shows the empty card with no entries (wide = %s)', async (wide) => {
    await renderHome({ wide })

    expect(screen.getByTestId('home-feed-empty').textContent).toContain(
      translate('en', 'dashboard.noRecentActivity'),
    )
    expect(screen.queryAllByTestId('home-feed-row')).toHaveLength(0)
  })
})

describe('index route: the attention row', () => {
  it('is absent when there is no message', async () => {
    await renderHome()
    await settle()

    expect(screen.queryByTestId('attention-row')).toBeNull()
  })

  it('folds the recovery key, backup reminder and install hint into one collapsed row', async () => {
    vi.mocked(shouldShowInstallHint).mockReturnValue(true)
    vi.mocked(getAppSettings).mockResolvedValue({ ...SETTINGS, recoveryKeyConfirmed: false })
    vi.mocked(getBackupReminderStatus).mockResolvedValue({ show: true, daysSinceBackup: 20 })
    await renderHome()

    await waitFor(() =>
      expect(screen.getByTestId('attention-count').textContent).toBe('3 things need your attention'),
    )
    expect(screen.getByTestId('attention-toggle').getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByTestId('install-hint')).toBeNull()
    expect(screen.queryByTestId('backup-reminder-banner')).toBeNull()

    fireEvent.click(screen.getByTestId('attention-toggle'))

    expect(
      screen.getAllByTestId('attention-item').map((i) => i.getAttribute('data-kind')),
    ).toEqual(['install-hint', 'recovery-key', 'backup-reminder'])
    expect(screen.getAllByTestId('install-hint')).toHaveLength(1)
    expect(screen.getAllByTestId('recovery-key-unconfirmed-banner')).toHaveLength(1)
    expect(screen.getAllByTestId('backup-reminder-banner')).toHaveLength(1)
  })

  it('has one item for a due ask-mode occurrence, with Add and Skip', async () => {
    await renderHome({
      recurring: [recurringItem({ id: 'ask', mode: 'ask', description: 'Rent' })],
    })

    await screen.findByTestId('attention-row')
    expect(screen.getByTestId('attention-count').textContent).toBe('1 thing needs your attention')
    fireEvent.click(screen.getByTestId('attention-toggle'))
    expect(screen.getAllByTestId('recurring-due-row')).toHaveLength(1)
    expect(screen.getByTestId('recurring-due-row').textContent).toContain('Rent')
    expect(screen.getByTestId('recurring-due-add')).toBeTruthy()
    expect(screen.getByTestId('recurring-due-skip')).toBeTruthy()
  })

  it('has no due item for an auto-mode recurring item', async () => {
    await renderHome({ recurring: [recurringItem({ id: 'auto', mode: 'auto' })] })
    await settle()

    expect(screen.queryByTestId('attention-row')).toBeNull()
  })

  it('has an item for a warning budget, not for an ok one', async () => {
    await renderHome({
      expenses: [expenseOf({ id: 'a', amount: 90 })],
      budgets: [{ id: 'b1', categoryId: 'c1', monthlyLimit: 100, currency: 'UAH' }],
    })

    await screen.findByTestId('attention-row')
    fireEvent.click(screen.getByTestId('attention-toggle'))
    expect(screen.getByTestId('budget-watch-item').getAttribute('data-status')).toBe('warning')
    expect(screen.getByTestId('budget-watch-item').getAttribute('data-category-id')).toBe('c1')
    cleanup()

    await renderHome({
      expenses: [expenseOf({ id: 'a', amount: 10 })],
      budgets: [{ id: 'b1', categoryId: 'c1', monthlyLimit: 100, currency: 'UAH' }],
    })
    await settle()
    expect(screen.queryByTestId('attention-row')).toBeNull()
  })
})

describe('index route: adding on the phone', () => {
  it('the card holds the tabs, the chips, Amount with the pill inside, Category, the description row, the Date row and Save, in that order', async () => {
    await renderHome({ wide: false, expenses: [expenseOf({ id: 'a' })] })

    const card = screen.getByTestId('add-card')
    const order = [
      within(card).getByTestId('add-card-tab-expense'),
      within(card).getByTestId('repeat-last-row'),
      within(card).getByTestId('add-entry-amount'),
      within(card).getByTestId('add-entry-currency-pill'),
      within(card).getByTestId('add-entry-category'),
      within(card).getByTestId('add-entry-description-toggle'),
      within(card).getByTestId('add-entry-date-toggle'),
      within(card).getByTestId('add-entry-save'),
    ]
    for (let i = 0; i < order.length - 1; i++) {
      expect(follows(order[i], order[i + 1]), `field ${i}`).toBe(true)
    }
    expect(within(card).getByTestId('add-card-tab-income')).toBeTruthy()
    expect(within(card).queryByTestId('add-entry-currency')).toBeNull()
    expect(amountInput().parentElement?.contains(screen.getByTestId('add-entry-currency-pill'))).toBe(
      true,
    )
    expect(within(card).getByTestId('add-entry-save').textContent).toContain(
      translate('en', 'dashboard.quickAdd.save'),
    )
  })

  it('Amount is a number input with a decimal keyboard and is not focused on load', async () => {
    await renderHome({ wide: false })

    expect(amountInput().type).toBe('number')
    expect(amountInput().getAttribute('inputmode')).toBe('decimal')
    expect(document.activeElement).not.toBe(amountInput())
  })

  it('the pill names the main currency', async () => {
    await renderHome({ wide: false })

    expect(screen.getByTestId('add-entry-currency-pill').getAttribute('aria-label')).toBe(
      'Currency: UAH',
    )
  })

  it('a chip tap adds the expense with the drawer-free flow and a toast', async () => {
    vi.mocked(addExpense).mockImplementation((input) =>
      Promise.resolve({ ...input, id: 'new1', createdAt: new Date().toISOString() }),
    )
    await renderHome({ wide: false, expenses: [expenseOf({ id: 'a' })] })

    fireEvent.click(screen.getByTestId('repeat-last-chip'))

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addExpense).mock.calls[0][0]).toEqual({
      amount: 30,
      currency: 'UAH',
      categoryId: 'c1',
      description: 'Lunch',
    })
    await waitFor(() => expect(toast.success).toHaveBeenCalled())
    expect(screen.queryByTestId('expense-drawer')).toBeNull()
  })

  it('"…" fills the card, focuses Amount inside the click and adds nothing', async () => {
    await renderHome({
      wide: false,
      expenses: [expenseOf({ id: 'a', amount: 45, description: 'Dinner' })],
    })
    const card = screen.getByTestId('add-card')

    const seen = activeElementDuringDispatch('click', () =>
      fireEvent.click(screen.getByTestId('repeat-last-more')),
    )

    expect(seen).toBe(amountInput())
    expect(within(card).getByTestId<HTMLInputElement>('add-entry-amount').value).toBe('45')
    expect(within(card).getByTestId<HTMLInputElement>('add-entry-description').value).toBe('Dinner')
    expect(within(card).getByTestId('add-entry-category').textContent).toContain('Food')
    expect(screen.queryByTestId('expense-drawer')).toBeNull()
    expect(addExpense).not.toHaveBeenCalled()
  })

  it('Save adds the expense, clears Amount, closes the keyboard and refreshes the totals', async () => {
    const store: Array<Expense> = []
    vi.mocked(addExpense).mockImplementation((input) => {
      const saved = expenseOf({
        id: 'new1',
        amount: input.amount,
        categoryId: input.categoryId,
        description: input.description ?? null,
      })
      store.push(saved)
      return Promise.resolve(saved)
    })
    await renderHome({ wide: false })
    // renderHome resets the implementation, so install the store-backed one afterwards
    vi.mocked(getExpensesForRange).mockImplementation(() => Promise.resolve([...store]))
    expect(screen.getByTestId('home-totals-today').textContent).toBe(money(0))
    const card = screen.getByTestId('add-card')

    fireEvent.change(within(card).getByTestId('add-entry-amount'), { target: { value: '12' } })
    act(() => amountInput().focus())
    fireEvent.click(within(card).getByTestId('add-entry-save'))

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addExpense).mock.calls[0][0]).toMatchObject({
      amount: 12,
      currency: 'UAH',
      categoryId: 'c1',
    })
    await waitFor(() => {
      expect(screen.getByTestId('home-totals-today').textContent).toBe(money(12))
    })
    expect(screen.getAllByTestId('home-feed-row')).toHaveLength(1)
    expect(vi.mocked(toast.success).mock.calls[0][0]).toBe(translate('en', 'toasts.expenseSaved'))
    expect(amountInput().value).toBe('')
    expect(screen.getByTestId('add-card')).toBe(card)
    expect(document.activeElement).not.toBe(amountInput())
  })

  it('the Income tab saves through addIncome', async () => {
    vi.mocked(addIncome).mockResolvedValue(incomeOf({ id: 'new-i' }))
    await renderHome({ wide: false })

    fireEvent.click(screen.getByTestId('add-card-tab-income'))
    fireEvent.change(amountInput(), { target: { value: '5000' } })
    fireEvent.click(screen.getByTestId('add-entry-save'))

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addIncome).mock.calls[0][0]).toMatchObject({ amount: 5000, categoryId: 'ic1' })
    expect(addExpense).not.toHaveBeenCalled()
  })

  it('a currency picked in the pill is the one that is saved', async () => {
    await renderHome({ wide: false })
    fireEvent.click(screen.getByTestId('add-entry-currency-pill'))
    const usd = screen
      .getAllByTestId('add-entry-currency-option')
      .find((o) => o.getAttribute('data-value') === 'USD')
    if (!usd) throw new Error('no USD option')
    fireEvent.click(usd)
    expect(screen.getByTestId('add-entry-currency-pill').getAttribute('aria-label')).toBe(
      'Currency: USD',
    )
    fireEvent.change(amountInput(), { target: { value: '9' } })

    fireEvent.click(screen.getByTestId('add-entry-save'))

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addExpense).mock.calls[0][0]).toMatchObject({ amount: 9, currency: 'USD' })
  })

  it('opens no sheet and changes no URL', async () => {
    const before = window.location.href
    await renderHome({ wide: false })

    fireEvent.click(screen.getByTestId('add-card-tab-income'))
    fireEvent.click(screen.getByTestId('add-entry-description-toggle'))

    expect(window.location.href).toBe(before)
    for (const id of REMOVED_IDS) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
  })

  it('Save is disabled until Amount is positive', async () => {
    await renderHome({ wide: false })

    expect(screen.getByTestId<HTMLButtonElement>('add-entry-save').disabled).toBe(true)
    fireEvent.change(amountInput(), { target: { value: '5' } })
    expect(screen.getByTestId<HTMLButtonElement>('add-entry-save').disabled).toBe(false)
  })
})

describe('index route: repeat-last row', () => {
  it('shows one chip per distinct recent expense, at most 3', async () => {
    await renderHome({
      expenses: [
        expenseOf({ id: 'a', description: 'A', amount: 1 }),
        expenseOf({ id: 'b', description: 'B', amount: 2 }),
        expenseOf({ id: 'c', description: 'C', amount: 3 }),
        expenseOf({ id: 'd', description: 'D', amount: 4 }),
        expenseOf({ id: 'e', description: 'A', amount: 1 }),
      ],
    })

    expect(screen.getAllByTestId('repeat-last-chip')).toHaveLength(3)
  })

  it('labels a chip with the icon, the description and the amount', async () => {
    await renderHome({ expenses: [expenseOf({ id: 'a' })] })

    expect(screen.getByTestId('repeat-last-chip').textContent).toBe('🍔 Lunch · 30 UAH')
  })

  it('shows no row without expenses', async () => {
    await renderHome({ expenses: [] })

    expect(screen.queryByTestId('repeat-last-row')).toBeNull()
  })

  it('shows no row when the only recent expense came from a recurring item', async () => {
    await renderHome({ expenses: [expenseOf({ id: 'a', recurringId: 'r1' })] })

    expect(screen.queryByTestId('repeat-last-row')).toBeNull()
  })

  it('shows no row when there are no categories', async () => {
    await renderHome({ expenses: [expenseOf({ id: 'a' })], categories: [] })

    expect(screen.queryByTestId('repeat-last-row')).toBeNull()
  })

  it.each([false, true])('the chips sit in the add card, not in a bar (wide = %s)', async (wide) => {
    await renderHome({ wide, expenses: [expenseOf({ id: 'a' })] })

    expect(within(screen.getByTestId('add-card')).getByTestId('repeat-last-row')).toBeTruthy()
    expect(screen.queryByTestId('add-bar')).toBeNull()
  })
})

describe('index route: no categories', () => {
  it.each([false, true])('shows the no-categories text in the card, with the tabs (wide = %s)', async (wide) => {
    await renderHome({ wide, categories: [] })

    const card = screen.getByTestId('add-card')
    expect(within(card).getByTestId('add-entry-no-categories')).toBeTruthy()
    expect(within(card).getByTestId('add-card-tab-expense')).toBeTruthy()
    expect(within(card).getByTestId('add-card-tab-income')).toBeTruthy()
    expect(screen.queryByTestId('add-entry-amount')).toBeNull()
  })
})

describe('index route: adding on the desktop', () => {
  it('does not focus Amount on load and shows no pill', async () => {
    await renderHome({ wide: true })

    expect(document.activeElement).not.toBe(amountInput())
    expect(screen.queryByTestId('add-entry-currency-pill')).toBeNull()
    expect(screen.getByTestId('add-entry-currency')).toBeTruthy()
  })

  it('saves from the card, clears Amount and keeps the card open', async () => {
    vi.mocked(addExpense).mockImplementation((input) =>
      Promise.resolve({ ...input, id: 'new1', createdAt: new Date().toISOString() }),
    )
    await renderHome({ wide: true })
    const card = screen.getByTestId('add-card')

    fireEvent.change(within(card).getByTestId('add-entry-amount'), { target: { value: '12' } })
    fireEvent.click(within(card).getByTestId('add-entry-save'))

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addExpense).mock.calls[0][0].createdAt).toBeUndefined()
    await waitFor(() => {
      expect(within(card).getByTestId<HTMLInputElement>('add-entry-amount').value).toBe('')
    })
    expect(screen.getByTestId('add-card')).toBeTruthy()
    expect(screen.queryByTestId('add-sheet')).toBeNull()
  })

  it('a chip "…" fills the card form and moves no focus', async () => {
    await renderHome({
      wide: true,
      expenses: [expenseOf({ id: 'a', amount: 45, description: 'Dinner' })],
    })

    fireEvent.click(screen.getByTestId('repeat-last-more'))

    expect(amountInput().value).toBe('45')
    expect(screen.getByTestId<HTMLInputElement>('add-entry-description').value).toBe('Dinner')
    expect(document.activeElement).not.toBe(amountInput())
    expect(screen.queryByTestId('add-sheet')).toBeNull()
    expect(addExpense).not.toHaveBeenCalled()
  })

  it('the Income tab saves through addIncome', async () => {
    vi.mocked(addIncome).mockResolvedValue(incomeOf({ id: 'new-i' }))
    await renderHome({ wide: true })

    fireEvent.click(screen.getByTestId('add-card-tab-income'))
    fireEvent.change(screen.getByTestId('add-entry-amount'), { target: { value: '800' } })
    fireEvent.click(screen.getByTestId('add-entry-save'))

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    expect(addExpense).not.toHaveBeenCalled()
  })
})
