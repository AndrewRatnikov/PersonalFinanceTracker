// CONTRACT_GAP: family-empty-invite / family-empty-move navigate through
//   useNavigate from @tanstack/react-router (plan section 5); the mock asserts
//   the target path only (/settings, /transactions).
// CONTRACT_GAP: how "Add the first expense" is observed is not in the contract
//   beyond the add-card handle ("switch to Expense, (phone) scroll the card into
//   view, focus Amount, synchronous"); it is asserted as the Amount input being
//   the active element while the click is still being dispatched, and as
//   scrollIntoView having been called on the add-card (phone only).
//
// Home in a Family: cues, the add card, the empty state, read-only and paused,
// and the data following the switch. The card is the one add host on both
// layouts: window.matchMedia is a fake (wide = desktop fields, otherwise the
// phone fields; no bar, no sheet), ResizeObserver / scrollIntoView are stubbed
// for the Radix listbox, and the three banner data readers (installHint,
// appSettings, backupReminder) are mocked so the attention row is empty unless
// a test fills it.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ComponentType, ReactNode } from 'react'
import type * as ReactRouter from '@tanstack/react-router'
import type * as AppSettings from '@/lib/appSettings'

import type { Expense } from '@/lib/domain'
import type { ActiveSpaceState } from '@/lib/spaces/switcher'
import { setLang, translate } from '@/i18n/core'
import { formatMoney } from '@/i18n/format'
import { getAppSettings, getCurrencySettings } from '@/lib/appSettings'
import { getBackupReminderStatus } from '@/lib/backupReminder'
import { shouldShowInstallHint } from '@/lib/installHint'
import { buildMemberDirectory } from '@/lib/memberStats'
import { SpaceSwitchProvider } from '@/lib/spaces/switcher'
import {
  addExpense,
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

const h = vi.hoisted(() => ({
  personal: [] as Array<unknown>,
  family: [] as Array<unknown>,
  familyIncome: [] as Array<unknown>,
}))
const fam = vi.hoisted(() => ({
  getAllCategories: vi.fn(),
  getExpensesForRange: vi.fn(),
  getAllIncome: vi.fn(),
  getAllBudgets: vi.fn(),
  addExpense: vi.fn(),
  addIncome: vi.fn(),
  deleteExpense: vi.fn(),
  getAllRecurring: vi.fn(),
  getAllIncomeCategories: vi.fn(),
  confirmRecurringOccurrence: vi.fn(),
  skipRecurringOccurrence: vi.fn(),
}))
const navigate = vi.hoisted(() => vi.fn())

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>()
  return {
    ...actual,
    useNavigate: () => navigate,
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
  getExpensesForRange: vi.fn(),
  getAllIncome: vi.fn(),
  getAllBudgets: vi.fn(),
  addExpense: vi.fn(),
  addIncome: vi.fn(),
  deleteExpense: vi.fn(),
  getAllRecurring: vi.fn(),
  getAllIncomeCategories: vi.fn(),
  confirmRecurringOccurrence: vi.fn(),
  skipRecurringOccurrence: vi.fn(),
  spaceDb: vi.fn(() => fam),
}))
vi.mock('@/lib/vault', () => ({ lockVault: vi.fn() }))
vi.mock('@/lib/localWipe', () => ({ reloadToHome: vi.fn() }))
vi.mock('@/lib/backup', () => ({ formatRestoreSummary: vi.fn(), downloadBackup: vi.fn() }))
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
vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

const FAMILY = { id: 'fam-1', name: 'Our home', role: 'owner' as const, readOnly: false }
const DIR = buildMemberDirectory(
  [
    { id: 'u-me', displayName: 'Andrii', color: 'var(--chart-1)' },
    { id: 'u-olena', displayName: 'Olena', color: 'var(--chart-2)' },
    { id: 'u-taras', displayName: 'Taras', color: 'var(--chart-3)' },
    { id: 'u-ivan', displayName: 'Ivan', color: 'var(--chart-4)' },
  ],
  ['u-me', 'u-olena', 'u-taras', 'u-ivan'],
  'u-me',
)
const FOOD = { id: 'c1', name: 'Food', icon: '🍔' }
const switchTo = vi.fn()
const SETTINGS = {
  autoLockMinutes: 15,
  installHintDismissed: false,
  persistRequestedAt: null,
  recoveryKeyConfirmed: true,
}

const money = (n: number) => formatMoney(n, 'UAH', 'en')

function exp(id: string, amount: number, paidBy?: string): Expense {
  return {
    id,
    amount,
    currency: 'UAH',
    categoryId: 'c1',
    category: FOOD,
    createdAt: new Date().toISOString(),
    ...(paidBy === undefined ? {} : { paidBy }),
  }
}

function familyValue(extra: Partial<ActiveSpaceState> = {}): Partial<ActiveSpaceState> {
  return { spaceId: 'fam-1', family: FAMILY, directory: DIR, memberId: 'u-me', switchTo, ...extra }
}

function tree(value: Partial<ActiveSpaceState>, client: QueryClient) {
  const Page = Route.options.component as ComponentType | undefined
  if (!Page) throw new Error('no component')
  return (
    <QueryClientProvider client={client}>
      <SpaceSwitchProvider value={{ switchTo, ...value }}>
        <Page />
      </SpaceSwitchProvider>
    </QueryClientProvider>
  )
}

function renderPage(value: Partial<ActiveSpaceState>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(tree(value, client))
  return { ...view, rerenderWith: (next: Partial<ActiveSpaceState>) => view.rerender(tree(next, client)) }
}

const media = { wide: true }

function installMatchMedia(wide: boolean) {
  media.wide = wide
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
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })),
  })
}

class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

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

beforeEach(() => {
  vi.clearAllMocks()
  setLang('en', { persist: false })
  cancelCreateVault()
  setVaultPhase('unlocked')
  window.history.replaceState(null, '')
  vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  Element.prototype.scrollIntoView = vi.fn()
  installMatchMedia(true)
  h.personal = [exp('p1', 40)]
  h.family = [exp('f1', 12400, 'u-me'), exp('f2', 9800, 'u-olena'), exp('f3', 500, 'u-taras'), exp('f4', 300, 'u-ivan')]
  h.familyIncome = []

  vi.mocked(getAllCategories).mockResolvedValue([FOOD])
  vi.mocked(getExpensesForRange).mockImplementation(() => Promise.resolve([...(h.personal as Array<Expense>)]))
  vi.mocked(getAllIncome).mockResolvedValue([])
  vi.mocked(getAllBudgets).mockResolvedValue([])
  vi.mocked(getAllRecurring).mockResolvedValue([])
  vi.mocked(getAllIncomeCategories).mockResolvedValue([])
  vi.mocked(addExpense).mockResolvedValue(exp('new', 1))
  vi.mocked(getCurrencySettings).mockResolvedValue({ mainCurrency: 'UAH', fetchExchangeRates: true })
  vi.mocked(getAppSettings).mockResolvedValue(SETTINGS)
  vi.mocked(shouldShowInstallHint).mockReturnValue(false)
  vi.mocked(getBackupReminderStatus).mockResolvedValue({ show: false, daysSinceBackup: 1 })

  fam.getAllCategories.mockResolvedValue([FOOD])
  fam.getExpensesForRange.mockImplementation(() => Promise.resolve([...h.family]))
  fam.getAllIncome.mockImplementation(() => Promise.resolve([...h.familyIncome]))
  fam.getAllBudgets.mockResolvedValue([])
  fam.getAllRecurring.mockResolvedValue([])
  fam.getAllIncomeCategories.mockResolvedValue([])
  fam.addExpense.mockResolvedValue(exp('new', 1, 'u-me'))
})

afterEach(() => {
  cleanup()
  act(() => {
    setVaultPhase('checking')
  })
  Reflect.deleteProperty(window, 'matchMedia')
  vi.unstubAllGlobals()
  setLang('en', { persist: false })
})

describe('Family home cues', () => {
  it('desktop: shows the title cue and "Adding to <name>" in the add card, and no month card', async () => {
    renderPage(familyValue())

    await screen.findByTestId('home-totals')
    expect(screen.getByTestId('space-title-cue').textContent).toContain('Our home')
    const cue = within(screen.getByTestId('add-card')).getByTestId('add-entry-space-cue')
    expect(cue.textContent).toBe(translate('en', 'space.adding', { name: 'Our home' }))
    expect(screen.queryByTestId('family-month-card')).toBeNull()
  })

  it('phone: shows "Adding to <name>" in the add card at once, with no bar and no sheet', async () => {
    installMatchMedia(false)
    renderPage(familyValue())
    await screen.findByTestId('home-totals')

    const card = screen.getByTestId('add-card')
    expect(within(card).getByTestId('add-entry-space-cue').textContent).toBe(
      translate('en', 'space.adding', { name: 'Our home' }),
    )
    expect(screen.getAllByTestId('add-entry-space-cue')).toHaveLength(1)
    for (const id of ['add-bar', 'add-bar-expense', 'add-sheet']) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
  })

  it('phone: the cue sits below the Repeat last chips and above Amount', async () => {
    installMatchMedia(false)
    renderPage(familyValue())
    await screen.findByTestId('home-totals')

    const row = await screen.findByTestId('repeat-last-row')
    const cue = screen.getByTestId('add-entry-space-cue')
    const follows = (a: HTMLElement, b: HTMLElement) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(follows(row, cue)).toBe(true)
    expect(follows(cue, screen.getByTestId('add-entry-amount'))).toBe(true)
  })

  it('shows none of this in Personal, even with a Family held', async () => {
    renderPage({ spaceId: 'personal', family: FAMILY })

    await screen.findByTestId('home-totals')
    for (const id of ['space-title-cue', 'add-entry-space-cue', 'family-month-card', 'family-empty-state']) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
  })
})

describe('the data follows the active space', () => {
  it('Family numbers differ from Personal numbers and come back after switching back', async () => {
    const view = renderPage(familyValue())
    await screen.findByTestId('home-totals')
    expect(screen.getByTestId('home-totals-month').textContent).toBe(money(23000))
    const familyTotal = screen.getByTestId('home-totals-month').textContent

    view.rerenderWith({ spaceId: 'personal', family: FAMILY })
    await waitFor(() => expect(screen.getByTestId('home-totals-month').textContent).toBe(money(40)))
    const personalTotal = screen.getByTestId('home-totals-month').textContent

    view.rerenderWith(familyValue())
    await waitFor(() => expect(screen.getByTestId('home-totals-month').textContent).toBe(familyTotal))
    expect(personalTotal).not.toBe(familyTotal)
  })

  it('the budget items follow the active space budgets and return after switching back', async () => {
    const budget = (id: string, monthlyLimit: number) => ({
      id,
      categoryId: 'c1',
      monthlyLimit,
      currency: 'UAH',
    })
    fam.getAllBudgets.mockResolvedValue([budget('bf', 20000)])
    vi.mocked(getAllBudgets).mockResolvedValue([budget('bp', 1000)] as never)
    const view = renderPage(familyValue())
    await screen.findByTestId('attention-row')
    fireEvent.click(screen.getByTestId('attention-toggle'))
    expect(screen.getByTestId('budget-watch-item').getAttribute('data-status')).toBe('over')

    view.rerenderWith({ spaceId: 'personal', family: FAMILY })
    await waitFor(() => expect(screen.getByTestId('home-totals-month').textContent).toBe(money(40)))
    expect(screen.queryByTestId('attention-row')).toBeNull()

    view.rerenderWith(familyValue())
    await screen.findByTestId('attention-row')
    fireEvent.click(screen.getByTestId('attention-toggle'))
    expect(screen.getByTestId('budget-watch-item').getAttribute('data-status')).toBe('over')
  })

  it('an expense added in the card while in the Family is stored in the Family only, without paidBy', async () => {
    renderPage(familyValue())
    await screen.findByTestId('home-totals')

    const card = screen.getByTestId('add-card')
    fireEvent.change(within(card).getByTestId('add-entry-amount'), { target: { value: '42' } })
    fireEvent.click(within(card).getByTestId('add-entry-save'))

    await waitFor(() => expect(fam.addExpense).toHaveBeenCalledTimes(1))
    const data = fam.addExpense.mock.calls[0][0] as Record<string, unknown>
    expect(data).toMatchObject({ amount: 42, categoryId: 'c1' })
    expect('paidBy' in data).toBe(false)
    expect(addExpense).not.toHaveBeenCalled()
  })

  it('an expense added in the phone card in the Family is stored in the Family only', async () => {
    installMatchMedia(false)
    renderPage(familyValue())
    await screen.findByTestId('home-totals')

    const card = screen.getByTestId('add-card')
    fireEvent.change(within(card).getByTestId('add-entry-amount'), { target: { value: '15' } })
    fireEvent.click(within(card).getByTestId('add-entry-save'))

    await waitFor(() => expect(fam.addExpense).toHaveBeenCalledTimes(1))
    expect(fam.addExpense.mock.calls[0][0]).toMatchObject({ amount: 15 })
    expect(addExpense).not.toHaveBeenCalled()
  })

  it('an expense added in Personal goes to Personal with no paidBy key', async () => {
    renderPage({ spaceId: 'personal', family: FAMILY })
    await screen.findByTestId('home-totals')

    const card = screen.getByTestId('add-card')
    expect(within(card).queryByTestId('paid-by-select')).toBeNull()
    fireEvent.change(within(card).getByTestId('add-entry-amount'), { target: { value: '42' } })
    fireEvent.click(within(card).getByTestId('add-entry-save'))

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    expect('paidBy' in vi.mocked(addExpense).mock.calls[0][0]).toBe(false)
    expect(fam.addExpense).not.toHaveBeenCalled()
  })
})

describe('empty Family', () => {
  beforeEach(() => {
    h.family = []
    h.familyIncome = []
  })

  it('offers Invite (owner), Move entries from Personal and Add the first expense', async () => {
    renderPage(familyValue())

    await screen.findByTestId('family-empty-state')
    expect(screen.getByTestId('family-empty-invite').textContent).toContain(translate('en', 'space.emptyInvite'))
    expect(screen.getByTestId('family-empty-move').textContent).toContain(translate('en', 'space.emptyMove'))
    expect(screen.getByTestId('family-empty-add').textContent).toContain(translate('en', 'space.emptyAdd'))
    expect(screen.queryByTestId('family-month-card')).toBeNull()
  })

  it('takes the place of the feed, in the side column after the totals', async () => {
    renderPage(familyValue())

    const empty = await screen.findByTestId('family-empty-state')
    const side = screen.getByTestId('dashboard-side')
    expect(side.contains(empty)).toBe(true)
    expect(screen.queryByTestId('home-feed')).toBeNull()
    expect(
      screen.getByTestId('home-totals').compareDocumentPosition(empty) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('hides Invite for a member who is not the owner', async () => {
    renderPage(familyValue({ family: { ...FAMILY, role: 'member' } }))

    await screen.findByTestId('family-empty-state')
    expect(screen.queryByTestId('family-empty-invite')).toBeNull()
    expect(screen.getByTestId('family-empty-move')).toBeTruthy()
  })

  it('Invite goes to Settings → Family', async () => {
    renderPage(familyValue())
    await screen.findByTestId('family-empty-state')

    fireEvent.click(screen.getByTestId('family-empty-invite'))

    expect(JSON.stringify(navigate.mock.calls[0][0])).toContain('/settings')
    expect(JSON.stringify(navigate.mock.calls[0][0])).toContain('family')
  })

  it('Move entries switches to Personal and goes to the transactions page', async () => {
    renderPage(familyValue())
    await screen.findByTestId('family-empty-state')

    fireEvent.click(screen.getByTestId('family-empty-move'))

    expect(switchTo).toHaveBeenCalledWith('personal')
    expect(JSON.stringify(navigate.mock.calls.at(-1)?.[0])).toContain('/transactions')
  })

  it('desktop: Add the first expense focuses the Amount of the card inside the click, without scrolling', async () => {
    renderPage(familyValue())
    await screen.findByTestId('family-empty-state')
    const add = screen.getByTestId('family-empty-add')

    const seen = activeElementDuringDispatch('click', () => fireEvent.click(add))

    const amount = within(screen.getByTestId('add-card')).getByTestId('add-entry-amount')
    expect(seen).toBe(amount)
    expect(document.activeElement).toBe(amount)
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
    expect(screen.queryByTestId('expense-drawer')).toBeNull()
  })

  it('phone: Add the first expense scrolls the card into view and focuses Amount inside the click', async () => {
    installMatchMedia(false)
    const scrolled: Array<Element> = []
    Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
      scrolled.push(this)
    })
    renderPage(familyValue())
    await screen.findByTestId('family-empty-state')
    const add = screen.getByTestId('family-empty-add')

    const seen = activeElementDuringDispatch('click', () => fireEvent.click(add))

    const card = screen.getByTestId('add-card')
    expect(seen).toBe(within(card).getByTestId('add-entry-amount'))
    expect(scrolled).toEqual([card])
    expect(within(card).getByTestId('add-entry-space-cue').textContent).toBe(
      translate('en', 'space.adding', { name: 'Our home' }),
    )
    for (const id of ['add-bar', 'add-sheet', 'expense-drawer']) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
  })

  it.each([
    ['phone', false],
    ['desktop', true],
  ])('%s: Add the first expense switches the card back to Expense', async (_name, wide) => {
    installMatchMedia(wide)
    renderPage(familyValue())
    await screen.findByTestId('family-empty-state')
    fireEvent.click(screen.getByTestId('add-card-tab-income'))
    expect(screen.getByTestId('add-card-tab-income').getAttribute('aria-selected')).toBe('true')

    fireEvent.click(screen.getByTestId('family-empty-add'))

    expect(screen.getByTestId('add-card-tab-expense').getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('add-card-tab-income').getAttribute('aria-selected')).toBe('false')
  })

  it('is not shown when Personal is empty or when the Family has entries', async () => {
    h.personal = []
    const view = renderPage({ spaceId: 'personal', family: FAMILY })
    await screen.findByTestId('home-totals')
    expect(screen.queryByTestId('family-empty-state')).toBeNull()
    view.unmount()

    h.family = [exp('f1', 10, 'u-me')]
    renderPage(familyValue())
    await screen.findByTestId('home-totals')
    expect(screen.queryByTestId('family-empty-state')).toBeNull()
    expect(screen.getByTestId('home-feed')).toBeTruthy()
  })
})

describe('read-only and paused', () => {
  it('read-only: banner with link, card Save disabled even with an Amount', async () => {
    renderPage(familyValue({ readOnly: true }))

    await screen.findByTestId('space-readonly-banner')
    expect(screen.getByTestId('space-readonly-settings-link')).toBeTruthy()
    const amount = await screen.findByTestId('add-entry-amount')
    fireEvent.change(amount, { target: { value: '5' } })
    expect(screen.getByTestId<HTMLButtonElement>('add-entry-save').disabled).toBe(true)
  })

  it('read-only on the phone: Amount, the pill, Category, the description row, Date, Save and the chips are disabled', async () => {
    installMatchMedia(false)
    renderPage(familyValue({ readOnly: true }))

    await screen.findByTestId('space-readonly-banner')
    const card = await screen.findByTestId('add-card')
    expect(within(card).getByTestId<HTMLInputElement>('add-entry-amount').disabled).toBe(true)
    expect(within(card).getByTestId<HTMLButtonElement>('add-entry-currency-pill').disabled).toBe(true)
    expect(within(card).getByTestId<HTMLButtonElement>('add-entry-category').disabled).toBe(true)
    expect(within(card).getByTestId<HTMLButtonElement>('add-entry-description-toggle').disabled).toBe(true)
    expect(within(card).getByTestId<HTMLButtonElement>('add-entry-date-toggle').disabled).toBe(true)
    expect(within(card).getByTestId<HTMLButtonElement>('add-entry-save').disabled).toBe(true)
    const chips = await within(card).findAllByTestId<HTMLButtonElement>('repeat-last-chip')
    expect(chips.every((chip) => chip.disabled)).toBe(true)
    for (const id of ['add-bar', 'add-bar-expense', 'add-bar-income']) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
  })

  it('read-only on the phone: the tabs, the totals and the feed stay usable', async () => {
    installMatchMedia(false)
    renderPage(familyValue({ readOnly: true }))

    await screen.findByTestId('space-readonly-banner')
    await screen.findByTestId('home-totals')
    fireEvent.click(screen.getByTestId('add-card-tab-income'))

    expect(screen.getByTestId('add-card-tab-income').getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('home-totals-month').textContent).toBe(money(23000))
    expect(screen.getAllByTestId('home-feed-row').length).toBeGreaterThan(0)
  })

  it('a Family that is not read-only has the phone card enabled', async () => {
    installMatchMedia(false)
    renderPage(familyValue())

    const card = await screen.findByTestId('add-card')
    expect(within(card).getByTestId<HTMLInputElement>('add-entry-amount').disabled).toBe(false)
    expect(within(card).getByTestId<HTMLButtonElement>('add-entry-currency-pill').disabled).toBe(false)
    expect(within(card).getByTestId<HTMLButtonElement>('add-entry-date-toggle').disabled).toBe(false)
  })

  it('read-only: totals and the feed stay usable', async () => {
    renderPage(familyValue({ readOnly: true }))

    await screen.findByTestId('home-totals')
    expect(screen.getByTestId('home-totals-month').textContent).toBe(money(23000))
    expect(screen.getAllByTestId('home-feed-row').length).toBeGreaterThan(0)
  })

  it('paused: small banner and adding still works', async () => {
    renderPage(familyValue({ paused: true }))

    await screen.findByTestId('space-paused-banner')
    fireEvent.change(await screen.findByTestId('add-entry-amount'), { target: { value: '5' } })
    expect(screen.getByTestId<HTMLButtonElement>('add-entry-save').disabled).toBe(false)
  })
})

describe('Family home layout', () => {
  it('the "Adding to" cue is in the add card, not in the side column', async () => {
    renderPage(familyValue())

    const cue = await screen.findByTestId('add-entry-space-cue')
    expect(screen.getByTestId('add-card').contains(cue)).toBe(true)
    expect(screen.getByTestId('dashboard-side').contains(cue)).toBe(false)
    expect(screen.getByTestId('dashboard-grid').contains(cue)).toBe(true)
  })

  it('the side column has the totals and the feed, and no by-member card', async () => {
    renderPage(familyValue())

    await screen.findByTestId('home-totals')
    const side = screen.getByTestId('dashboard-side')
    expect(within(side).getByTestId('home-totals')).toBeTruthy()
    expect(within(side).getByTestId('home-feed')).toBeTruthy()
    expect(within(side).queryByTestId('family-month-card')).toBeNull()
  })

  it('the Family title cue and the read-only banner are in the page shell, above the home page', async () => {
    renderPage(familyValue({ readOnly: true }))

    const page = await screen.findByTestId('dashboard-page')
    const banner = screen.getByTestId('space-banner')
    expect(page.contains(banner)).toBe(false)
    expect(banner.contains(screen.getByTestId('space-readonly-banner'))).toBe(true)
    expect(banner.compareDocumentPosition(page) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
