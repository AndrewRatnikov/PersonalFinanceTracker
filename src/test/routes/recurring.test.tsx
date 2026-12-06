// No CONTRACT_GAPs: the /recurring route, RecurringSummary, RecurringTable and
// the tab and add testids are specified in the Interface Contract (route:
// /recurring). The real RecurringSummary, RecurringTable, RecurringDrawer and
// TransactionsPagination are rendered; only @/lib/localDb, sonner, the
// vault/wipe modules, the currency settings and the rate provider
// ('@/lib/rates') are mocked. No router is mounted, so Route.useSearch and
// Route.useNavigate are spied (the drawer URL flow is in
// recurring.drawer.test.tsx). "Today" is pinned with a fake Date to local
// 2026-12-06 so dates, distances and totals are exact.
//
// Replaces the old list-layout and "Committed per month" cases: the totals now
// live in the summary card (recurring-summary-*), the list is a table with
// status tabs, and add/edit open the drawer through navigate.
//
// i18n: the UI language is pinned to English in beforeEach; texts are built with
// translate/plural and the @/i18n/format helpers. The Ukrainian block asserts
// the recurrence texts exactly ("Щомісяця, 15-го") and the rest as "Cyrillic and
// not the English text".

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type * as ReactRouter from '@tanstack/react-router'
import type * as AppSettings from '@/lib/appSettings'
import type * as Rates from '@/lib/rates'

import type { CurrencySettings } from '@/lib/appSettings'
import type { Category, RecurringItem } from '@/lib/domain'
import type { Lang } from '@/i18n/lang'
import type { RateTable } from '@/lib/rates/types'
import type { ActiveSpaceState } from '@/lib/spaces/switcher'
import { plural, setLang, translate } from '@/i18n/core'
import { formatAmount } from '@/i18n/format'
import { I18nProvider } from '@/i18n/react'
import { getCurrencySettings } from '@/lib/appSettings'
import {
  deleteRecurring,
  getAllCategories,
  getAllIncomeCategories,
  getAllRecurring,
  setRecurringPaused,
  spaceDb,
} from '@/lib/localDb'
import { formatMoney } from '@/lib/money'
import { rateProvider } from '@/lib/rates'
import { describeFrequency, formatRecurringAmount } from '@/lib/recurrence'
import { formatNextDate } from '@/lib/recurringList'
import { SpaceSwitchProvider } from '@/lib/spaces/switcher'
import { DATA_ROUTES, isDataRoute } from '@/lib/vaultSession'
import { Route } from '@/routes/recurring'

const h = vi.hoisted(() => ({ fam: {} as Record<string, unknown> }))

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
  spaceDb: vi.fn(() => h.fam),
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

const fmt2 = (n: number) => formatAmount(n, 'en')

const EXPENSE_CATEGORIES: Array<Category> = [{ id: 'c1', name: 'Food', icon: '🍔' }]
const INCOME_CATEGORIES: Array<Category> = [{ id: 'ic1', name: 'Salary', icon: '💼' }]

const TODAY = '2026-12-06'
const RATES: RateTable = {
  base: 'UAH',
  effectiveDate: TODAY,
  perBase: { UAH: 1, USD: 41.52, EUR: 45.1 },
}

const DASH = '—'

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

// An item whose next unhandled occurrence is `next`.
function at(
  id: string,
  next: string,
  extra: Partial<RecurringItem> = {},
): RecurringItem {
  return make({ id, startDate: next, ...extra })
}

// Next dates: Netflix 2026-12-10, Gym 2026-12-15, Paycheck 2026-12-20,
// Domain 2027-01-05 (all Active); Paused sub 2026-12-08 (paused, earlier than
// every Active item); Old plan has no next date (Ended).
const GYM = at('e1', '2026-12-15', { description: 'Gym', amount: 100 })
const NETFLIX = at('e2', '2026-12-10', { description: 'Netflix', amount: 419 })
const DOMAIN = at('e3', '2027-01-05', {
  description: 'Domain',
  amount: 1200,
  currency: 'USD',
  frequency: { unit: 'year', interval: 1 },
})
const PAYCHECK = at('i1', '2026-12-20', {
  kind: 'income',
  categoryId: 'ic1',
  description: 'Paycheck',
  amount: 2000,
  currency: 'EUR',
  mode: 'ask',
})
const PAUSED = at('p1', '2026-12-08', {
  description: 'Paused sub',
  amount: 500,
  currency: 'USD',
  paused: true,
})
const OLD = make({
  id: 'old',
  description: 'Old plan',
  amount: 5,
  end: { type: 'afterCount', count: 1 },
  startDate: '2026-01-01',
  handledThrough: '2026-01-01',
  occurrenceCount: 1,
})

const ITEMS: Array<RecurringItem> = [GYM, NETFLIX, DOMAIN, PAYCHECK, PAUSED, OLD]

const FAMILY = { id: 'fam-1', name: 'Our home', role: 'owner' as const, readOnly: false }

let navigate: ReturnType<typeof vi.fn>

function setSettings(settings: Partial<CurrencySettings> = {}) {
  vi.mocked(getCurrencySettings).mockResolvedValue({
    mainCurrency: 'UAH',
    fetchExchangeRates: true,
    ...settings,
  })
}

function pageTree(
  lang: Lang | null = null,
  space: Partial<ActiveSpaceState> | null = null,
) {
  const Page = Route.options.component as React.ComponentType | undefined
  if (!Page) throw new Error('recurring route has no component')
  const page = space === null ? <Page /> : (
    <SpaceSwitchProvider value={space}>
      <Page />
    </SpaceSwitchProvider>
  )
  return lang === null ? page : <I18nProvider initialLang={lang}>{page}</I18nProvider>
}

function renderPage(
  lang: Lang | null = null,
  space: Partial<ActiveSpaceState> | null = null,
) {
  if (lang !== null) setLang(lang, { persist: false })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const view = render(
    <QueryClientProvider client={client}>{pageTree(lang, space)}</QueryClientProvider>,
  )
  return {
    ...view,
    rerenderWith(next: Partial<ActiveSpaceState> | null) {
      view.rerender(
        <QueryClientProvider client={client}>{pageTree(lang, next)}</QueryClientProvider>,
      )
    },
  }
}

function rowNames() {
  return screen
    .queryAllByTestId('recurring-row')
    .map((r) => within(r).getByTestId('recurring-row-name').textContent)
}

function rowFor(name: string) {
  const row = screen
    .getAllByTestId('recurring-row')
    .find((r) => within(r).getByTestId('recurring-row-name').textContent === name)
  if (!row) throw new Error(`no row named ${name}`)
  return row
}

const text = (id: string) => screen.getByTestId(id).textContent
const TAB_IDS = {
  active: 'recurring-tab-active',
  paused: 'recurring-tab-paused',
  ended: 'recurring-tab-ended',
} as const
const tab = (status: 'active' | 'paused' | 'ended') =>
  screen.getByTestId(TAB_IDS[status])
const tabLabel = (status: 'active' | 'paused' | 'ended', count: number) =>
  translate('en', `recurring.tabs.${status}`, { count })
const selected = (el: HTMLElement) => el.getAttribute('aria-selected') === 'true'
const classesOf = (el: Element) => el.className.split(/\s+/)

async function ready() {
  await screen.findAllByTestId('recurring-row')
}

beforeEach(() => {
  vi.resetAllMocks()
  setLang('en', { persist: false })
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 6, 10, 0, 0))
  navigate = vi.fn()
  vi.spyOn(Route, 'useSearch').mockReturnValue({})
  vi.spyOn(Route, 'useNavigate').mockReturnValue(navigate as never)
  vi.mocked(getAllRecurring).mockResolvedValue(ITEMS)
  vi.mocked(getAllCategories).mockResolvedValue(EXPENSE_CATEGORIES)
  vi.mocked(getAllIncomeCategories).mockResolvedValue(INCOME_CATEGORIES)
  vi.mocked(setRecurringPaused).mockResolvedValue(make({ id: 'e1' }))
  vi.mocked(deleteRecurring).mockResolvedValue(undefined)
  h.fam = {
    getAllRecurring: vi.fn(() => Promise.resolve([])),
    getAllCategories: vi.fn(() => Promise.resolve(EXPENSE_CATEGORIES)),
    getAllIncomeCategories: vi.fn(() => Promise.resolve(INCOME_CATEGORIES)),
  }
  vi.mocked(spaceDb).mockImplementation(() => h.fam as never)
  setSettings()
  // The rates never arrive unless a test says so, so the per-currency
  // fallback is what most tests below see.
  vi.mocked(rateProvider.getRates).mockReturnValue(new Promise<RateTable>(() => {}))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  setLang('en', { persist: false })
})

describe('recurring route is a data route', () => {
  it('/recurring is listed in DATA_ROUTES and isDataRoute is true for it and its children', () => {
    expect(DATA_ROUTES).toContain('/recurring')
    expect(isDataRoute('/recurring')).toBe(true)
    expect(isDataRoute('/recurring/abc')).toBe(true)
    expect(isDataRoute('/recurringx')).toBe(false)
  })
})

describe('recurring page: layout', () => {
  it('renders in a full-width PageContainer that keeps the old classes', async () => {
    renderPage()
    await ready()

    const page = screen.getByTestId('recurring-page')
    expect(page.getAttribute('data-page-container')).toBe('full')
    for (const token of ['max-w-6xl', 'mx-auto', 'px-4', 'md:px-8', 'py-4', 'md:py-8', 'min-h-screen']) {
      expect(classesOf(page), token).toContain(token)
    }
  })

  it('shows, top to bottom, the header button, the summary, the tabs and the table card', async () => {
    renderPage()
    await ready()

    const order = [
      'recurring-add-btn',
      'recurring-summary',
      'recurring-tabs',
      'recurring-table-card',
    ].map((id) => screen.getByTestId(id))
    for (let i = 0; i < order.length - 1; i++) {
      expect(
        order[i].compareDocumentPosition(order[i + 1]) & Node.DOCUMENT_POSITION_FOLLOWING,
        `${i}`,
      ).toBeTruthy()
    }
    const page = screen.getByTestId('recurring-page')
    for (const el of order) expect(page.contains(el)).toBe(true)
  })

  it('shows the title, the subtitle and no inline form', async () => {
    renderPage()
    await ready()

    const page = screen.getByTestId('recurring-page')
    expect(page.textContent).toContain(translate('en', 'recurring.title'))
    expect(page.textContent).toContain(translate('en', 'recurring.subtitle'))
    for (const id of ['recurring-form', 'recurring-form-wrap', 'recurring-list']) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
  })

  it('the header Add button is the standard button for sm and up, without the old indigo colour', async () => {
    renderPage()
    await ready()

    const add = screen.getByTestId('recurring-add-btn')
    expect(add.textContent).toContain(translate('en', 'recurring.addTitle'))
    expect(classesOf(add)).toContain('hidden')
    expect(classesOf(add)).toContain('sm:inline-flex')
    expect(add.className).not.toContain('#6366f1')
  })

  it('the FAB is for phones only and sits outside the page container', async () => {
    renderPage()
    await ready()

    const fab = screen.getByTestId('recurring-add-fab')
    expect(classesOf(fab)).toContain('sm:hidden')
    expect(fab.getAttribute('aria-label')).toBe(translate('en', 'recurring.addTitle'))
    expect(screen.getByTestId('recurring-page').contains(fab)).toBe(false)
  })

  it('the tabs and the table sit in one card with the rows', async () => {
    renderPage()
    await ready()

    const card = screen.getByTestId('recurring-table-card')
    expect(card.contains(screen.getAllByTestId('recurring-row')[0])).toBe(true)
    expect(card.contains(screen.getByTestId('recurring-summary'))).toBe(false)
  })
})

describe('recurring page: add buttons', () => {
  it('the header Add button opens the drawer through the URL', async () => {
    renderPage()
    await ready()

    fireEvent.click(screen.getByTestId('recurring-add-btn'))

    expect(navigate).toHaveBeenCalledWith({ search: { add: 'recurring' } })
  })

  it('the FAB opens the drawer through the URL', async () => {
    renderPage()
    await ready()

    fireEvent.click(screen.getByTestId('recurring-add-fab'))

    expect(navigate).toHaveBeenCalledWith({ search: { add: 'recurring' } })
  })

  it('the empty state Add button opens the drawer through the URL', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([])
    renderPage()

    fireEvent.click(await screen.findByTestId('recurring-empty-add'))

    expect(navigate).toHaveBeenCalledWith({ search: { add: 'recurring' } })
  })

  it('a row Edit opens the drawer through the URL with that id', async () => {
    renderPage()
    await ready()

    fireEvent.click(within(rowFor('Gym')).getByTestId('recurring-edit-btn'))

    expect(navigate).toHaveBeenCalledWith({ search: { edit: 'e1' } })
    fireEvent.click(within(rowFor('Netflix')).getByTestId('recurring-edit-btn'))
    expect(navigate).toHaveBeenLastCalledWith({ search: { edit: 'e2' } })
  })

  it('clicking elsewhere on a row navigates nowhere', async () => {
    renderPage()
    await ready()

    fireEvent.click(rowFor('Gym'))

    expect(navigate).not.toHaveBeenCalled()
  })

  it('a read-only Family disables Add and the FAB and navigates nowhere', async () => {
    renderPage(null, {
      spaceId: 'personal',
      family: { ...FAMILY, readOnly: true },
      readOnly: true,
    })
    await ready()

    const add = screen.getByTestId<HTMLButtonElement>('recurring-add-btn')
    const fab = screen.getByTestId<HTMLButtonElement>('recurring-add-fab')
    expect(add.disabled).toBe(true)
    expect(fab.disabled).toBe(true)
    fireEvent.click(add)
    fireEvent.click(fab)
    expect(navigate).not.toHaveBeenCalled()
  })

  it('a healthy space keeps them enabled', async () => {
    renderPage()
    await ready()

    expect(screen.getByTestId<HTMLButtonElement>('recurring-add-btn').disabled).toBe(false)
    expect(screen.getByTestId<HTMLButtonElement>('recurring-add-fab').disabled).toBe(false)
  })
})

describe('recurring page: summary next payment', () => {
  it('names the earliest upcoming expense, not the paused item, income or the far one', async () => {
    renderPage()
    await ready()

    expect(text('recurring-summary-next-main')).toBe(
      `${formatNextDate('2026-12-10', TODAY, 'en')} · ${formatRecurringAmount(419, 'UAH')}`,
    )
    expect(text('recurring-summary-next-main')).toContain('10 Dec')
    expect(text('recurring-summary-next-sub')).toBe(
      `Netflix · ${plural('recurring.summary.inDays', 4)}`,
    )
  })

  it('the earliest of expense dates 2027-01-05, 2026-12-10 and 2026-12-15 wins', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([DOMAIN, NETFLIX, GYM])
    renderPage()
    await ready()

    expect(text('recurring-summary-next-main')).toContain('10 Dec')
    expect(text('recurring-summary-next-sub')).toContain('Netflix')
  })

  it('a different set of items gives a different next payment', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([DOMAIN, GYM])
    renderPage()
    await ready()

    expect(text('recurring-summary-next-main')).toBe(
      `${formatNextDate('2026-12-15', TODAY, 'en')} · ${formatRecurringAmount(100, 'UAH')}`,
    )
    expect(text('recurring-summary-next-sub')).toContain('Gym')
  })

  it('a tie goes to the item first in the table, which sorts equal dates by name', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([
      at('b', '2026-12-10', { description: 'Beta', amount: 20 }),
      at('a', '2026-12-10', { description: 'Alpha', amount: 10 }),
    ])
    renderPage()
    await ready()

    expect(rowNames()).toEqual(['Alpha', 'Beta'])
    expect(text('recurring-summary-next-sub')).toContain('Alpha')
    expect(text('recurring-summary-next-main')).toContain(formatRecurringAmount(10, 'UAH'))
  })

  it('names a payment due today and one due tomorrow', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([at('t', TODAY, { description: 'Today thing' })])
    renderPage()
    await ready()
    expect(text('recurring-summary-next-sub')).toBe(
      `Today thing · ${translate('en', 'recurring.summary.today')}`,
    )
    cleanup()

    vi.mocked(getAllRecurring).mockResolvedValue([
      at('t', '2026-12-07', { description: 'Tomorrow thing' }),
    ])
    renderPage()
    await ready()
    expect(text('recurring-summary-next-sub')).toBe(
      `Tomorrow thing · ${translate('en', 'recurring.summary.tomorrow')}`,
    )
  })

  it('names the item by its category when it has no description', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([at('t', '2026-12-10')])
    renderPage()
    await ready()

    expect(text('recurring-summary-next-sub')).toContain('Food')
  })

  it('shows a dash and "No upcoming payments" when only income, paused and ended items exist', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([PAYCHECK, PAUSED, OLD])
    renderPage()
    await ready()

    expect(text('recurring-summary-next-main')).toBe(DASH)
    expect(text('recurring-summary-next-sub')).toBe(
      translate('en', 'recurring.summary.noUpcoming'),
    )
  })

  it('never names an overdue item, and marks its row in the Active tab', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([
      at('o1', '2026-12-01', { description: 'Overdue ask', mode: 'ask' }),
      at('o2', '2026-12-02', { description: 'Overdue auto', mode: 'auto' }),
      NETFLIX,
    ])
    renderPage()
    await ready()

    expect(rowNames()).toEqual(['Overdue ask', 'Overdue auto', 'Netflix'])
    expect(text('recurring-summary-next-sub')).toContain('Netflix')
    const ask = within(rowFor('Overdue ask'))
    expect(classesOf(ask.getByTestId('recurring-row-next'))).toContain('text-destructive')
    expect(ask.getByTestId('recurring-row-due')).toBeTruthy()
    const auto = within(rowFor('Overdue auto'))
    expect(classesOf(auto.getByTestId('recurring-row-next'))).toContain('text-destructive')
    expect(auto.queryByTestId('recurring-row-due')).toBeNull()
    expect(within(rowFor('Netflix')).getByTestId('recurring-row-next-badge')).toBeTruthy()
    expect(screen.getAllByTestId('recurring-row-next-badge')).toHaveLength(1)
  })
})

describe('recurring page: summary totals while there are no rates (per-currency fallback)', () => {
  it('shows per-currency monthly totals per kind, never mixed, ignoring paused and ended items', async () => {
    renderPage()
    await ready()

    // Expenses: 100 + 419 UAH, and 1200 / 12 = 100 USD; the paused 500 USD and
    // the ended 5 UAH items are not part of it.
    expect(text('recurring-summary-expense-total')).toBe(
      `${formatRecurringAmount(519, 'UAH')} + ${formatRecurringAmount(100, 'USD')}`,
    )
    expect(text('recurring-summary-income-total')).toBe(formatRecurringAmount(2000, 'EUR'))
  })

  it('the totals follow the data: different items give different totals', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([
      at('x', '2026-12-10', {
        amount: 300,
        frequency: { unit: 'month', interval: 2 },
      }),
    ])
    renderPage()
    await ready()

    expect(text('recurring-summary-expense-total')).toBe(formatMoney(150, 'UAH'))
    expect(text('recurring-summary-expense-total')).not.toContain(formatRecurringAmount(300, 'UAH'))
    expect(text('recurring-summary-income-total')).toBe(DASH)
  })

  it('shows the counts of the Active tab per kind', async () => {
    renderPage()
    await ready()

    // Active: Netflix, Gym, Domain (expense) and Paycheck (income).
    expect(text('recurring-summary-expense-count')).toBe(plural('recurring.summary.active', 3))
    expect(text('recurring-summary-income-count')).toBe(plural('recurring.summary.active', 1))
  })

  it('counts overdue items in the Active tab, and not paused or ended ones', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([
      at('o1', '2026-12-01', { mode: 'ask' }),
      PAUSED,
      OLD,
    ])
    renderPage()
    await ready()

    expect(text('recurring-summary-expense-count')).toBe(plural('recurring.summary.active', 1))
    expect(text('recurring-summary-income-count')).toBe(plural('recurring.summary.active', 0))
  })

  it('shows dashes and "0 active" for an empty space', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([])
    renderPage()
    await screen.findByTestId('recurring-empty')

    expect(text('recurring-summary-next-main')).toBe(DASH)
    expect(text('recurring-summary-next-sub')).toContain('No upcoming payments')
    expect(text('recurring-summary-expense-total')).toBe(DASH)
    expect(text('recurring-summary-income-total')).toBe(DASH)
    expect(text('recurring-summary-expense-count')).toBe(plural('recurring.summary.active', 0))
    expect(text('recurring-summary-income-count')).toBe(plural('recurring.summary.active', 0))
    expect(screen.getByTestId('recurring-page')).toBeTruthy()
  })

  it('shows the per-currency totals without any note while the rates are still loading', async () => {
    renderPage()
    await ready()

    expect(text('recurring-summary-expense-total')).toContain(' + ')
    expect(screen.queryByTestId('recurring-rates-unavailable')).toBeNull()
  })
})

describe('recurring page: summary totals in the main currency', () => {
  it("converts every active item at today's rate and shows one ≈ total per kind", async () => {
    vi.mocked(rateProvider.getRates).mockResolvedValue(RATES)
    renderPage()
    await ready()

    await waitFor(() => {
      expect(text('recurring-summary-expense-total')).toBe(
        `≈ ${formatMoney(519 + 100 * 41.52, 'UAH')}`,
      )
    })
    expect(text('recurring-summary-income-total')).toBe(`≈ ${formatMoney(2000 * 45.1, 'UAH')}`)
    expect(rateProvider.getRates).toHaveBeenCalledWith(TODAY)
    expect(screen.queryByTestId('recurring-rates-unavailable')).toBeNull()
  })

  it('a different rate gives a different total', async () => {
    vi.mocked(rateProvider.getRates).mockResolvedValue({
      ...RATES,
      perBase: { UAH: 1, USD: 40, EUR: 45.1 },
    })
    renderPage()
    await ready()

    await waitFor(() => {
      expect(text('recurring-summary-expense-total')).toContain(
        fmt2(519 + 100 * 40),
      )
    })
  })

  it('shows a kind that is entirely in the main currency exactly, without ≈', async () => {
    vi.mocked(rateProvider.getRates).mockResolvedValue(RATES)
    vi.mocked(getAllRecurring).mockResolvedValue([GYM, NETFLIX, PAYCHECK])
    renderPage()
    await ready()

    await waitFor(() => {
      expect(text('recurring-summary-income-total')).toContain('≈')
    })
    expect(text('recurring-summary-expense-total')).toBe(formatMoney(519, 'UAH'))
    expect(text('recurring-summary-expense-total')).not.toContain('≈')
  })

  it('does not ask for rates when every active item is in the main currency', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([GYM, NETFLIX])
    renderPage()
    await ready()

    expect(text('recurring-summary-expense-total')).toBe(formatMoney(519, 'UAH'))
    expect(rateProvider.getRates).not.toHaveBeenCalled()
    expect(screen.queryByTestId('recurring-rates-unavailable')).toBeNull()
  })

  it('totals in the main currency from the settings (EUR)', async () => {
    setSettings({ mainCurrency: 'EUR' })
    vi.mocked(rateProvider.getRates).mockResolvedValue(RATES)
    renderPage()
    await ready()

    await waitFor(() => {
      expect(text('recurring-summary-expense-total')).toContain('≈')
    })
    // The only income item is already in EUR.
    expect(text('recurring-summary-income-total')).toBe(formatMoney(2000, 'EUR'))
    expect(text('recurring-summary-expense-total')).toBe(
      `≈ ${formatMoney(519 / 45.1 + (100 * 41.52) / 45.1, 'EUR')}`,
    )
  })
})

describe('recurring page: rates unavailable', () => {
  it('falls back to the per-currency totals and says so when the rates fail', async () => {
    vi.mocked(rateProvider.getRates).mockRejectedValue(new Error('NBU down'))
    renderPage()
    await ready()

    const note = await screen.findByTestId('recurring-rates-unavailable')
    expect(note.textContent).toContain('Exchange rates unavailable')
    expect(text('recurring-summary-expense-total')).toBe(
      `${formatRecurringAmount(519, 'UAH')} + ${formatRecurringAmount(100, 'USD')}`,
    )
    expect(text('recurring-summary-income-total')).toBe(formatRecurringAmount(2000, 'EUR'))
  })

  it('does not fetch rates when exchange rates are off, and says rates are unavailable', async () => {
    setSettings({ fetchExchangeRates: false })
    renderPage()
    await ready()

    const note = await screen.findByTestId('recurring-rates-unavailable')

    expect(note.textContent).toContain('Exchange rates unavailable')
    expect(rateProvider.getRates).not.toHaveBeenCalled()
    expect(text('recurring-summary-expense-total')).toContain(' + ')
  })

  it('with rates off but only main-currency items, still shows the exact total and no note', async () => {
    setSettings({ fetchExchangeRates: false })
    vi.mocked(getAllRecurring).mockResolvedValue([GYM, NETFLIX])
    renderPage()
    await ready()

    expect(text('recurring-summary-expense-total')).toBe(formatMoney(519, 'UAH'))
    expect(screen.queryByTestId('recurring-rates-unavailable')).toBeNull()
    expect(rateProvider.getRates).not.toHaveBeenCalled()
  })

  it('shows no note when there is nothing committed, even with rates off', async () => {
    setSettings({ fetchExchangeRates: false })
    vi.mocked(getAllRecurring).mockResolvedValue([])
    renderPage()
    await screen.findByTestId('recurring-empty')

    expect(screen.queryByTestId('recurring-rates-unavailable')).toBeNull()
  })
})

describe('recurring page: tabs', () => {
  it('is a labelled tablist with three tabs, Active selected', async () => {
    renderPage()
    await ready()

    const list = screen.getByTestId('recurring-tabs')
    expect(list.getAttribute('role')).toBe('tablist')
    expect(list.getAttribute('aria-label')).toBe(translate('en', 'recurring.tabs.label'))
    for (const status of ['active', 'paused', 'ended'] as const) {
      expect(tab(status).getAttribute('role')).toBe('tab')
      expect(list.contains(tab(status))).toBe(true)
    }
    expect(selected(tab('active'))).toBe(true)
    expect(selected(tab('paused'))).toBe(false)
    expect(selected(tab('ended'))).toBe(false)
  })

  it('shows the counts: Ended is no next date, Paused is paused and not ended, Active is the rest', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([
      ...ITEMS,
      at('p2', '2026-12-09', { paused: true, description: 'Paused two' }),
      make({
        id: 'pe',
        description: 'Paused and ended',
        paused: true,
        end: { type: 'afterCount', count: 1 },
        startDate: '2026-01-01',
        handledThrough: '2026-01-01',
      }),
    ])
    renderPage()
    await ready()

    expect(tab('active').textContent).toBe(tabLabel('active', 4))
    expect(tab('paused').textContent).toBe(tabLabel('paused', 2))
    expect(tab('ended').textContent).toBe(tabLabel('ended', 2))
    expect(tabLabel('active', 4)).not.toBe(tabLabel('active', 5))
  })

  it('Active lists items by next date, Domain (2027) last', async () => {
    renderPage()
    await ready()

    expect(rowNames()).toEqual(['Netflix', 'Gym', 'Paycheck', 'Domain'])
  })

  it('Paused and Ended list their own items', async () => {
    renderPage()
    await ready()

    fireEvent.click(tab('paused'))
    expect(rowNames()).toEqual(['Paused sub'])
    expect(selected(tab('paused'))).toBe(true)
    expect(selected(tab('active'))).toBe(false)

    fireEvent.click(tab('ended'))
    expect(rowNames()).toEqual(['Old plan'])
    expect(selected(tab('ended'))).toBe(true)
  })

  it('Paused rows show the raw date in the normal colour with no Next badge; Ended rows say "Ended"', async () => {
    renderPage()
    await ready()

    fireEvent.click(tab('paused'))
    const paused = within(rowFor('Paused sub'))
    expect(paused.getByTestId('recurring-row-next').textContent).toBe(
      formatNextDate('2026-12-08', TODAY, 'en'),
    )
    expect(classesOf(paused.getByTestId('recurring-row-next'))).not.toContain('text-destructive')
    expect(screen.queryByTestId('recurring-row-next-badge')).toBeNull()
    expect(paused.getByTestId('recurring-pause-btn').getAttribute('aria-label')).toBe(
      translate('en', 'recurring.row.resume'),
    )

    fireEvent.click(tab('ended'))
    const old = within(rowFor('Old plan'))
    expect(old.getByTestId('recurring-row-next').textContent).toBe(
      translate('en', 'recurring.row.ended'),
    )
    expect(old.queryByTestId('recurring-pause-btn')).toBeNull()
  })

  it('puts the Next badge on the next payment in the Active tab only', async () => {
    renderPage()
    await ready()

    expect(screen.getAllByTestId('recurring-row-next-badge')).toHaveLength(1)
    expect(within(rowFor('Netflix')).getByTestId('recurring-row-next-badge').textContent).toBe(
      translate('en', 'recurring.nextBadge'),
    )
  })

  it('sorts Active and Paused by date then name, and Ended by name', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([
      at('a1', '2026-12-10', { description: 'zeta' }),
      at('a2', '2026-12-10', { description: 'Alpha' }),
      at('a3', '2026-12-09', { description: 'Omega' }),
      at('p1', '2026-12-20', { description: 'Pb', paused: true }),
      at('p2', '2026-11-01', { description: 'Pz', paused: true }),
      make({
        id: 'e1',
        description: 'Yoyo',
        end: { type: 'afterCount', count: 1 },
        startDate: '2026-01-01',
        handledThrough: '2026-01-01',
      }),
      make({
        id: 'e2',
        description: 'banana',
        end: { type: 'afterCount', count: 1 },
        startDate: '2026-06-01',
        handledThrough: '2026-06-01',
      }),
    ])
    renderPage()
    await ready()

    expect(rowNames()).toEqual(['Omega', 'Alpha', 'zeta'])
    fireEvent.click(tab('paused'))
    expect(rowNames()).toEqual(['Pz', 'Pb'])
    fireEvent.click(tab('ended'))
    expect(rowNames()).toEqual(['banana', 'Yoyo'])
  })

  it('a zero-count tab is selectable and shows its empty message without an Add button', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([GYM])
    renderPage()
    await ready()

    fireEvent.click(tab('paused'))
    expect(selected(tab('paused'))).toBe(true)
    expect(screen.getByTestId('recurring-empty').textContent).toContain(
      translate('en', 'recurring.emptyPaused'),
    )
    expect(screen.queryByTestId('recurring-empty-add')).toBeNull()

    fireEvent.click(tab('ended'))
    expect(screen.getByTestId('recurring-empty').textContent).toContain(
      translate('en', 'recurring.emptyEnded'),
    )
    expect(screen.queryByTestId('recurring-empty-add')).toBeNull()
  })

  it('with no items at all every tab shows "No recurring items yet" and an Add button', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([])
    renderPage()
    await screen.findByTestId('recurring-empty')

    expect(tab('active').textContent).toBe(tabLabel('active', 0))
    expect(tab('paused').textContent).toBe(tabLabel('paused', 0))
    expect(tab('ended').textContent).toBe(tabLabel('ended', 0))
    for (const status of ['active', 'paused', 'ended'] as const) {
      fireEvent.click(tab(status))
      expect(screen.getByTestId('recurring-empty').textContent).toContain(
        'No recurring items yet',
      )
      expect(screen.getByTestId('recurring-empty-add')).toBeTruthy()
    }
  })

  it('the selected tab is not in the URL', async () => {
    renderPage()
    await ready()

    fireEvent.click(tab('paused'))

    expect(navigate).not.toHaveBeenCalled()
  })

  it('every visit starts on Active', async () => {
    renderPage()
    await ready()
    fireEvent.click(tab('ended'))
    cleanup()

    renderPage()
    await ready()

    expect(selected(tab('active'))).toBe(true)
  })

  it('returns to Active and page 1 when the space changes', async () => {
    h.fam = {
      getAllRecurring: vi.fn(() => Promise.resolve([at('f1', '2026-12-12', { description: 'Rent' })])),
      getAllCategories: vi.fn(() => Promise.resolve(EXPENSE_CATEGORIES)),
      getAllIncomeCategories: vi.fn(() => Promise.resolve(INCOME_CATEGORIES)),
    }
    const view = renderPage(null, { spaceId: 'personal', family: FAMILY })
    await ready()
    fireEvent.click(tab('paused'))
    expect(selected(tab('paused'))).toBe(true)

    view.rerenderWith({ spaceId: 'fam-1', family: FAMILY })

    await waitFor(() => expect(rowNames()).toEqual(['Rent']))
    expect(selected(tab('active'))).toBe(true)
    expect(selected(tab('paused'))).toBe(false)
  })
})

describe('recurring page: columns and rows', () => {
  it('each row shows amount, frequency, next date and mode', async () => {
    renderPage()
    await ready()

    const gym = within(rowFor('Gym'))
    expect(gym.getByTestId('recurring-row-amount').textContent).toBe(
      formatRecurringAmount(100, 'UAH'),
    )
    expect(gym.getByTestId('recurring-row-frequency').textContent).toBe(
      describeFrequency(GYM),
    )
    expect(gym.getByTestId('recurring-row-frequency').textContent).toBe(
      'Every month on the 15th',
    )
    expect(gym.getByTestId('recurring-row-next').textContent).toBe(
      formatNextDate('2026-12-15', TODAY, 'en'),
    )
    expect(gym.getByTestId('recurring-row-mode').textContent).toContain('Auto')
    expect(gym.getByTestId('recurring-row-kind').textContent).toBe(
      translate('en', 'recurring.form.kindExpense'),
    )

    const paycheck = within(rowFor('Paycheck'))
    expect(paycheck.getByTestId('recurring-row-amount').textContent).toBe(
      formatRecurringAmount(2000, 'EUR'),
    )
    expect(paycheck.getByTestId('recurring-row-mode').textContent).toContain('Ask')
    expect(paycheck.getByTestId('recurring-row-kind').textContent).toBe(
      translate('en', 'recurring.form.kindIncome'),
    )
    expect(rowFor('Paycheck').textContent).not.toContain('≈')
  })

  it('falls back to the category name, then to "Unknown category", and flags a missing category', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([
      at('a', '2026-12-10'),
      at('b', '2026-12-11', { categoryId: 'gone' }),
    ])
    renderPage()
    await ready()

    expect(rowNames()).toEqual(['Food', 'Unknown category'])
    const orphan = within(rowFor('Unknown category'))
    expect(orphan.getByTestId('recurring-row-category-missing').textContent).toContain(
      'Category missing',
    )
    expect(within(rowFor('Food')).queryByTestId('recurring-row-category-missing')).toBeNull()
  })
})

describe('recurring page: row actions', () => {
  it('Pause calls setRecurringPaused(id, true), refetches, and the item moves to Paused while Active stays selected', async () => {
    renderPage()
    await ready()
    const callsBefore = vi.mocked(getAllRecurring).mock.calls.length
    vi.mocked(getAllRecurring).mockResolvedValue(
      ITEMS.map((i) => (i.id === 'e1' ? { ...i, paused: true } : i)),
    )

    fireEvent.click(within(rowFor('Gym')).getByTestId('recurring-pause-btn'))

    await waitFor(() => expect(setRecurringPaused).toHaveBeenCalledTimes(1))
    expect(vi.mocked(setRecurringPaused).mock.calls[0].slice(0, 2)).toEqual(['e1', true])
    await waitFor(() => {
      expect(vi.mocked(getAllRecurring).mock.calls.length).toBeGreaterThan(callsBefore)
    })
    await waitFor(() => expect(rowNames()).toEqual(['Netflix', 'Paycheck', 'Domain']))
    expect(selected(tab('active'))).toBe(true)
    expect(tab('paused').textContent).toBe(tabLabel('paused', 2))
    expect(tab('active').textContent).toBe(tabLabel('active', 3))
  })

  it('Resume calls setRecurringPaused(id, false) and the selected tab stays Paused', async () => {
    renderPage()
    await ready()
    fireEvent.click(tab('paused'))

    fireEvent.click(within(rowFor('Paused sub')).getByTestId('recurring-pause-btn'))

    await waitFor(() => expect(setRecurringPaused).toHaveBeenCalledTimes(1))
    expect(vi.mocked(setRecurringPaused).mock.calls[0].slice(0, 2)).toEqual(['p1', false])
    expect(selected(tab('paused'))).toBe(true)
  })

  it('Delete asks first ("Past transactions are kept."), then deletes on confirm and toasts', async () => {
    renderPage()
    await ready()

    fireEvent.click(within(rowFor('Gym')).getByTestId('recurring-delete-btn'))

    const description = await screen.findByTestId('recurring-delete-description')
    expect(description.textContent).toContain('Past transactions are kept.')
    expect(deleteRecurring).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('recurring-delete-confirm'))
    await waitFor(() => expect(deleteRecurring).toHaveBeenCalledTimes(1))
    expect(vi.mocked(deleteRecurring).mock.calls[0][0]).toBe('e1')
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(translate('en', 'toasts.recurringDeleted')),
    )
  })

  it('a failed pause toasts the error', async () => {
    vi.mocked(setRecurringPaused).mockRejectedValue(new Error('locked'))
    renderPage()
    await ready()

    fireEvent.click(within(rowFor('Gym')).getByTestId('recurring-pause-btn'))

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(String(vi.mocked(toast.error).mock.calls[0][0])).toContain('locked')
  })

  it('there is no Move button without a Family', async () => {
    renderPage()
    await ready()

    expect(screen.queryByTestId('recurring-move-btn')).toBeNull()
  })
})

describe('recurring page: pagination', () => {
  const MANY = Array.from({ length: 16 }, (_, i) =>
    at(`m${i + 1}`, `2026-12-${String(10 + i).padStart(2, '0')}`, {
      description: `Item ${String(i + 1).padStart(2, '0')}`,
    }),
  )
  const NEXT = 'Go to next page'

  it('shows 15 rows per page and the pagination only when a tab has more than 15', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue(MANY)
    renderPage()
    await ready()

    expect(rowNames()).toHaveLength(15)
    expect(rowNames()[0]).toBe('Item 01')
    expect(rowNames()[14]).toBe('Item 15')
    expect(screen.getByText('1 / 2')).toBeTruthy()
    expect(screen.getByTestId('recurring-table-card').contains(screen.getByText('1 / 2'))).toBe(true)
  })

  it('has no pagination for 15 rows', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue(MANY.slice(0, 15))
    renderPage()
    await ready()

    expect(rowNames()).toHaveLength(15)
    expect(screen.queryByLabelText(NEXT)).toBeNull()
  })

  it('Next shows the second page with the last row', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue(MANY)
    renderPage()
    await ready()

    fireEvent.click(screen.getByLabelText(NEXT))

    expect(rowNames()).toEqual(['Item 16'])
    expect(screen.getByText('2 / 2')).toBeTruthy()
  })

  it('changing the tab returns to page 1', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue(MANY)
    renderPage()
    await ready()
    fireEvent.click(screen.getByLabelText(NEXT))
    expect(rowNames()).toEqual(['Item 16'])

    fireEvent.click(tab('paused'))
    fireEvent.click(tab('active'))

    expect(rowNames()).toHaveLength(15)
    expect(screen.getByText('1 / 2')).toBeTruthy()
  })

  it('clamps to the last page that has rows when the page would be empty', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue(MANY)
    renderPage()
    await ready()
    fireEvent.click(screen.getByLabelText(NEXT))
    expect(rowNames()).toEqual(['Item 16'])
    vi.mocked(getAllRecurring).mockResolvedValue(
      MANY.map((i) => (i.id === 'm16' ? { ...i, paused: true } : i)),
    )

    fireEvent.click(within(rowFor('Item 16')).getByTestId('recurring-pause-btn'))

    await waitFor(() => expect(rowNames()).toHaveLength(15))
    expect(rowNames()[0]).toBe('Item 01')
    expect(screen.queryByLabelText(NEXT)).toBeNull()
    expect(tab('paused').textContent).toBe(tabLabel('paused', 1))
  })

  it('returns to page 1 when the space changes', async () => {
    h.fam = {
      getAllRecurring: vi.fn(() =>
        Promise.resolve(
          Array.from({ length: 16 }, (_, i) =>
            at(`f${i + 1}`, `2026-12-${String(10 + i).padStart(2, '0')}`, {
              description: `Fam ${String(i + 1).padStart(2, '0')}`,
            }),
          ),
        ),
      ),
      getAllCategories: vi.fn(() => Promise.resolve(EXPENSE_CATEGORIES)),
      getAllIncomeCategories: vi.fn(() => Promise.resolve(INCOME_CATEGORIES)),
    }
    vi.mocked(getAllRecurring).mockResolvedValue(MANY)
    const view = renderPage(null, { spaceId: 'personal', family: FAMILY })
    await ready()
    fireEvent.click(screen.getByLabelText(NEXT))
    expect(rowNames()).toEqual(['Item 16'])

    view.rerenderWith({ spaceId: 'fam-1', family: FAMILY })

    await waitFor(() => expect(rowNames()[0]).toBe('Fam 01'))
    expect(rowNames()).toHaveLength(15)
  })
})

describe('recurring page: loading', () => {
  it('shows the header, the summary with dashes, the tab names without counts and the spinner row', async () => {
    vi.mocked(getAllRecurring).mockReturnValue(new Promise(() => {}))
    renderPage()

    await screen.findByTestId('recurring-loading')
    expect(screen.getByTestId('recurring-add-btn')).toBeTruthy()
    expect(text('recurring-summary-next-main')).toBe(DASH)
    expect(text('recurring-summary-expense-total')).toBe(DASH)
    expect(text('recurring-summary-income-total')).toBe(DASH)
    expect(tab('active').textContent).toBe(translate('en', 'recurring.tabs.activeLoading'))
    expect(tab('paused').textContent).toBe(translate('en', 'recurring.tabs.pausedLoading'))
    expect(tab('ended').textContent).toBe(translate('en', 'recurring.tabs.endedLoading'))
    expect(screen.queryByTestId('recurring-row')).toBeNull()
    expect(screen.queryByTestId('recurring-empty')).toBeNull()
  })
})

describe('recurring page: query errors', () => {
  it.each([
    ['recurring items', () => vi.mocked(getAllRecurring).mockRejectedValue(new Error('boom'))],
    ['expense categories', () => vi.mocked(getAllCategories).mockRejectedValue(new Error('boom'))],
    ['income categories', () => vi.mocked(getAllIncomeCategories).mockRejectedValue(new Error('boom'))],
  ])('shows query-error instead of the summary, tabs and table when the %s fail to load', async (_name, fail) => {
    fail()
    renderPage()

    await screen.findByTestId('query-error')

    for (const id of [
      'recurring-row',
      'recurring-summary',
      'recurring-tabs',
      'recurring-table-card',
    ]) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
    expect(screen.getByTestId('recurring-page')).toBeTruthy()
    expect(screen.getByTestId<HTMLButtonElement>('recurring-add-btn').disabled).toBe(true)
  })

  it('Retry refetches the failed query and then shows the rows', async () => {
    vi.mocked(getAllRecurring)
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue(ITEMS)
    renderPage()
    await screen.findByTestId('query-error')
    expect(getAllRecurring).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByTestId('query-error-retry'))

    await waitFor(() => expect(getAllRecurring).toHaveBeenCalledTimes(2))
    await ready()
    expect(screen.queryByTestId('query-error')).toBeNull()
    expect(screen.getByTestId('recurring-summary')).toBeTruthy()
  })
})

describe('recurring page in Ukrainian', () => {
  const CYRILLIC = /[Ѐ-ӿ]/

  it('describes the frequency in Ukrainian', async () => {
    renderPage('uk')
    await ready()

    expect(
      within(rowFor('Gym')).getByTestId('recurring-row-frequency').textContent,
    ).toBe('Щомісяця, 15-го')
    expect(
      within(rowFor('Domain')).getByTestId('recurring-row-frequency').textContent,
    ).toBe('Щороку, 5 січня')
  })

  it('shows the next date with the Ukrainian month, and the mode, badge and tab names in Ukrainian', async () => {
    renderPage('uk')
    await ready()

    const gym = within(rowFor('Gym'))
    expect(gym.getByTestId('recurring-row-next').textContent).toBe(
      formatNextDate('2026-12-15', TODAY, 'uk'),
    )
    expect(gym.getByTestId('recurring-row-next').textContent).toContain('груд.')
    expect(gym.getByTestId('recurring-row-mode').textContent).toMatch(CYRILLIC)
    expect(gym.getByTestId('recurring-row-mode').textContent).not.toContain('Auto')
    expect(within(rowFor('Netflix')).getByTestId('recurring-row-next-badge').textContent).toMatch(
      CYRILLIC,
    )
    expect(tab('active').textContent).toBe(translate('uk', 'recurring.tabs.active', { count: 4 }))
    expect(tab('paused').textContent).toMatch(CYRILLIC)
    expect(tab('paused').textContent).not.toContain('Paused')
  })

  it('shows the amounts with грн and Ukrainian separators', async () => {
    renderPage('uk')
    await ready()

    expect(within(rowFor('Gym')).getByTestId('recurring-row-amount').textContent).toContain(
      '100,00 грн',
    )
    expect(within(rowFor('Paycheck')).getByTestId('recurring-row-amount').textContent).toMatch(
      /2\s000,00 EUR/u,
    )
  })

  it('writes the summary in Ukrainian: date, amount, plural distance, грн and ≈ totals', async () => {
    vi.mocked(rateProvider.getRates).mockResolvedValue(RATES)
    renderPage('uk')
    await ready()

    expect(text('recurring-summary-next-main')).toBe(
      `${formatNextDate('2026-12-10', TODAY, 'uk')} · ${formatRecurringAmount(419, 'UAH')}`,
    )
    expect(text('recurring-summary-next-sub')).toBe(
      `Netflix · ${plural('recurring.summary.inDays', 4)}`,
    )
    expect(text('recurring-summary-next-sub')).toMatch(CYRILLIC)
    await waitFor(() => {
      expect(text('recurring-summary-expense-total')).toContain('≈')
    })
    expect(text('recurring-summary-expense-total')).toContain(
      formatAmount(519 + 100 * 41.52, 'uk'),
    )
    expect(text('recurring-summary-expense-total')).toContain('грн')
    expect(text('recurring-summary-expense-total')).not.toContain('UAH')
    expect(screen.getByTestId('recurring-summary').textContent).not.toContain('Expenses')
  })

  it('translates the empty state and the delete question', async () => {
    renderPage('uk')
    await ready()

    fireEvent.click(within(rowFor('Gym')).getByTestId('recurring-delete-btn'))
    const description = await screen.findByTestId('recurring-delete-description')

    expect(description.textContent).toMatch(CYRILLIC)
    expect(description.textContent).not.toContain('Past transactions are kept.')
  })

  it('translates the add buttons and the empty state', async () => {
    vi.mocked(getAllRecurring).mockResolvedValue([])
    renderPage('uk')

    const empty = await screen.findByTestId('recurring-empty')

    expect(empty.textContent).toMatch(CYRILLIC)
    expect(empty.textContent).not.toContain('No recurring items yet')
    expect(screen.getByTestId('recurring-add-btn').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('recurring-add-fab').getAttribute('aria-label')).toMatch(CYRILLIC)
  })
})
