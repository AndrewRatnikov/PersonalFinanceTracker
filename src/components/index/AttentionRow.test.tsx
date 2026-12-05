// CONTRACT_GAP: whether Add and Skip stay enabled while the attention row's own
//   toggle is collapsed is moot (they are not rendered); only the expanded
//   state is tested.
// CONTRACT_GAP: the exact toast text of a failed Add / Skip is built from
//   errorMessage(err), which the contract does not pin down; failures assert
//   that toast.error was called.
//
// AttentionRow reads shouldShowInstallHint, getAppSettings and
// getBackupReminderStatus (all mocked, as the contract says) and renders the
// real InstallHintCard, RecoveryKeyBanner, BackupReminderBanner,
// ConversionPendingNote and DueRecurringItem. '@/lib/localDb' is mocked for the
// due item's confirm / skip. Link is a plain anchor. DueRecurringItem is tested
// in the second half of this file.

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
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type * as AppSettings from '@/lib/appSettings'

import type { BudgetWatchItem } from '@/lib/dashboardSummary'
import type { Category, RecurringItem, RecurringOccurrence } from '@/lib/domain'
import type { ActiveSpaceState } from '@/lib/spaces/switcher'
import { plural, setLang, translate } from '@/i18n/core'
import { formatAmount, formatFullDate, formatMoney } from '@/i18n/format'
import { APP_SETTINGS_QUERY_KEY, getAppSettings, updateAppSettings } from '@/lib/appSettings'
import { downloadBackup } from '@/lib/backup'
import {
  getBackupReminderStatus,
  snoozeBackupReminder,
} from '@/lib/backupReminder'
import { shouldShowInstallHint } from '@/lib/installHint'
import { confirmRecurringOccurrence, skipRecurringOccurrence } from '@/lib/localDb'
import { SpaceSwitchProvider } from '@/lib/spaces/switcher'
import { AttentionRow } from '@/components/index/AttentionRow'
import { DueRecurringItem } from '@/components/index/DueRecurringItem'

const switchTo = vi.hoisted(() => vi.fn())

vi.mock('@tanstack/react-router', () => ({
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
}))
vi.mock('@/lib/localDb', () => ({
  confirmRecurringOccurrence: vi.fn(),
  skipRecurringOccurrence: vi.fn(),
  spaceDb: vi.fn(),
}))
vi.mock('@/lib/installHint', () => ({ shouldShowInstallHint: vi.fn() }))
vi.mock('@/lib/appSettings', async (importOriginal) => ({
  ...(await importOriginal<typeof AppSettings>()),
  getAppSettings: vi.fn(),
  updateAppSettings: vi.fn(),
}))
vi.mock('@/lib/backupReminder', () => ({
  BACKUP_REMINDER_QUERY_KEY: ['backup-reminder'],
  getBackupReminderStatus: vi.fn(),
  snoozeBackupReminder: vi.fn(),
  backupReminderText: (days: number | null) =>
    days === null ? 'No backup yet.' : `Last backup: ${days} days ago.`,
}))
vi.mock('@/lib/backup', () => ({ downloadBackup: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const FOOD: Category = { id: 'c1', name: 'Food', icon: '🍔' }
const SALARY: Category = { id: 'ic1', name: 'Salary', icon: '💼' }

const SETTINGS = {
  autoLockMinutes: 15,
  installHintDismissed: false,
  persistRequestedAt: null,
  recoveryKeyConfirmed: true,
}

function recurring(
  overrides: Partial<RecurringItem> & { id: string },
): RecurringItem {
  return {
    kind: 'expense',
    amount: 100,
    currency: 'UAH',
    categoryId: 'c1',
    description: null,
    frequency: { unit: 'month', interval: 1 },
    startDate: '2026-03-15',
    end: { type: 'never' },
    mode: 'ask',
    paused: false,
    handledThrough: null,
    handledAhead: [],
    occurrenceCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const occurrence = (
  overrides: Partial<RecurringItem> & { id: string },
  occurrenceDate = '2026-03-15',
): RecurringOccurrence => ({ item: recurring(overrides), occurrenceDate })

function watch(
  categoryId: string,
  name: string,
  status: BudgetWatchItem['status'],
  spent: number,
  limit: number,
): BudgetWatchItem {
  return { categoryId, name, spent, limit, ratio: spent / limit, status }
}

type RowProps = React.ComponentProps<typeof AttentionRow>

function renderRow(
  overrides: Partial<RowProps> = {},
  space?: Partial<ActiveSpaceState>,
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const tree = (next: Partial<RowProps>) => {
    const row = (
      <AttentionRow
        due={[]}
        expenseCategories={[FOOD]}
        incomeCategories={[SALARY]}
        budgetWatch={[]}
        pendingCount={0}
        fetchExchangeRates
        mainCurrency="UAH"
        {...next}
      />
    )
    return (
      <QueryClientProvider client={client}>
        {space ? (
          <SpaceSwitchProvider value={{ switchTo, ...space }}>{row}</SpaceSwitchProvider>
        ) : (
          row
        )}
      </QueryClientProvider>
    )
  }
  const view = render(tree(overrides))
  return {
    client,
    container: view.container,
    unmount: view.unmount,
    rerenderWith: (next: Partial<RowProps>) => view.rerender(tree(next)),
  }
}

const settled = async () => {
  await waitFor(() => {
    expect(getAppSettings).toHaveBeenCalled()
    expect(getBackupReminderStatus).toHaveBeenCalled()
  })
  // React Query notifies its observers on a timer: let it run.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30))
  })
}

const count = () => screen.getByTestId('attention-count').textContent
const toggle = () => screen.getByTestId('attention-toggle')
const kinds = () =>
  screen.getAllByTestId('attention-item').map((i) => i.getAttribute('data-kind'))

function expand() {
  fireEvent.click(toggle())
}

beforeEach(() => {
  vi.resetAllMocks()
  setLang('en', { persist: false })
  vi.mocked(shouldShowInstallHint).mockReturnValue(false)
  vi.mocked(getAppSettings).mockResolvedValue(SETTINGS)
  vi.mocked(updateAppSettings).mockResolvedValue(undefined)
  vi.mocked(getBackupReminderStatus).mockResolvedValue({
    show: false,
    daysSinceBackup: 3,
  })
  vi.mocked(snoozeBackupReminder).mockResolvedValue(undefined)
  vi.mocked(downloadBackup).mockResolvedValue({
    status: 'saved',
    filename: 'minima-backup.minima',
    skipped: [],
  })
  vi.mocked(confirmRecurringOccurrence).mockResolvedValue(undefined)
  vi.mocked(skipRecurringOccurrence).mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
})

describe('AttentionRow: when it shows', () => {
  it('renders nothing when there is nothing to say', async () => {
    const { container } = renderRow()

    await settled()

    expect(screen.queryByTestId('attention-row')).toBeNull()
    expect(container.innerHTML).toBe('')
  })

  it('renders nothing for budgets that are all ok', async () => {
    renderRow({ budgetWatch: [watch('c1', 'Food', 'ok', 10, 100)] })

    await settled()

    expect(screen.queryByTestId('attention-row')).toBeNull()
  })

  it('shows for entries waiting for a rate', async () => {
    renderRow({ pendingCount: 2 })

    await settled()

    expect(screen.getByTestId('attention-row')).toBeTruthy()
    expect(count()).toBe('1 thing needs your attention')
  })

  it('shows for a due recurring occurrence', async () => {
    renderRow({ due: [occurrence({ id: 'r1', description: 'Rent' })] })

    await settled()

    expect(count()).toBe('1 thing needs your attention')
  })

  it('shows for a warning or over budget', async () => {
    renderRow({ budgetWatch: [watch('c1', 'Food', 'warning', 90, 100)] })

    await settled()

    expect(count()).toBe('1 thing needs your attention')
  })

  it('shows for the install hint', async () => {
    vi.mocked(shouldShowInstallHint).mockReturnValue(true)
    renderRow()

    await waitFor(() => expect(screen.getByTestId('attention-row')).toBeTruthy())
    expect(count()).toBe('1 thing needs your attention')
  })

  it('does not show the install hint once it is dismissed in the settings', async () => {
    vi.mocked(shouldShowInstallHint).mockReturnValue(true)
    vi.mocked(getAppSettings).mockResolvedValue({ ...SETTINGS, installHintDismissed: true })
    renderRow()

    await settled()

    expect(screen.queryByTestId('attention-row')).toBeNull()
  })

  it('does not show the install hint when the browser says no', async () => {
    vi.mocked(shouldShowInstallHint).mockReturnValue(false)
    renderRow()

    await settled()

    expect(screen.queryByTestId('attention-row')).toBeNull()
  })

  it('shows for an unconfirmed recovery key only', async () => {
    vi.mocked(getAppSettings).mockResolvedValue({ ...SETTINGS, recoveryKeyConfirmed: false })
    renderRow()

    await waitFor(() => expect(screen.getByTestId('attention-row')).toBeTruthy())
    expect(count()).toBe('1 thing needs your attention')
  })

  it('shows for a backup reminder', async () => {
    vi.mocked(getBackupReminderStatus).mockResolvedValue({ show: true, daysSinceBackup: 19 })
    renderRow()

    await waitFor(() => expect(screen.getByTestId('attention-row')).toBeTruthy())
  })

  it('shows the plural count of every item', async () => {
    renderRow({
      pendingCount: 1,
      due: [occurrence({ id: 'r1' }), occurrence({ id: 'r2' })],
    })

    await settled()

    expect(count()).toBe('3 things need your attention')
    expect(count()).toBe(plural('dashboard.attention', 3))
  })

  it('writes the count in Ukrainian', async () => {
    setLang('uk', { persist: false })
    renderRow({ pendingCount: 1, due: [occurrence({ id: 'r1' })] })

    await settled()

    expect(count()).toBe('2 справи потребують уваги')
  })

  it('does not show the Settings link of the pending note while rates are on', async () => {
    renderRow({ pendingCount: 2, fetchExchangeRates: true })
    await settled()
    expand()

    expect(screen.queryByTestId('conversion-pending-settings-link')).toBeNull()
  })

  it('shows the Settings link of the pending note when rates are off', async () => {
    renderRow({ pendingCount: 2, fetchExchangeRates: false })
    await settled()
    expand()

    expect(
      screen.getByTestId('conversion-pending-settings-link').getAttribute('href'),
    ).toBe('/settings?tab=general')
  })
})

describe('AttentionRow: collapsing and expanding', () => {
  it('starts collapsed: aria-expanded false and no list', async () => {
    renderRow({ pendingCount: 2 })
    await settled()

    expect(toggle().tagName).toBe('BUTTON')
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByTestId('attention-list')).toBeNull()
    expect(screen.queryAllByTestId('attention-item')).toHaveLength(0)
  })

  it('a tap expands in place and a second tap collapses', async () => {
    renderRow({ pendingCount: 2 })
    await settled()

    expand()
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByTestId('attention-list')).toBeTruthy()
    expect(screen.getAllByTestId('attention-item')).toHaveLength(1)
    expect(toggle().getAttribute('aria-controls')).toBe(screen.getByTestId('attention-list').id)
    expect(screen.getByTestId('attention-row').contains(screen.getByTestId('attention-list'))).toBe(true)

    expand()
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByTestId('attention-list')).toBeNull()
  })

  it('is collapsed again on every mount: the state is not kept', async () => {
    const first = renderRow({ pendingCount: 2 })
    await settled()
    expand()
    expect(screen.getByTestId('attention-list')).toBeTruthy()
    first.unmount()

    renderRow({ pendingCount: 2 })
    await settled()

    expect(toggle().getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByTestId('attention-list')).toBeNull()
  })

  it('still toggles in a read-only space', async () => {
    renderRow({ pendingCount: 2 }, { readOnly: true })
    await settled()

    expect(screen.getByTestId<HTMLButtonElement>('attention-toggle').disabled).toBe(false)
    expand()
    expect(screen.getByTestId('attention-list')).toBeTruthy()
  })
})

describe('AttentionRow: the items', () => {
  async function renderEverything(overrides: Partial<RowProps> = {}) {
    vi.mocked(shouldShowInstallHint).mockReturnValue(true)
    vi.mocked(getAppSettings).mockResolvedValue({ ...SETTINGS, recoveryKeyConfirmed: false })
    vi.mocked(getBackupReminderStatus).mockResolvedValue({ show: true, daysSinceBackup: 19 })
    const view = renderRow({
      due: [
        occurrence({ id: 'r1', description: 'Rent', amount: 100 }),
        occurrence({ id: 'r2', description: 'Gym', amount: 400 }, '2026-03-20'),
      ],
      budgetWatch: [
        watch('c1', 'Food', 'ok', 10, 100),
        watch('c2', 'Coffee', 'warning', 90, 100),
        watch('c3', 'Transport', 'over', 1500.5, 1000),
      ],
      pendingCount: 3,
      ...overrides,
    })
    await waitFor(() => expect(count()).toBe('8 things need your attention'))
    expand()
    return view
  }

  it('lists install hint, recovery key, backup, due items, budgets, then the pending note', async () => {
    await renderEverything()

    expect(kinds()).toEqual([
      'install-hint',
      'recovery-key',
      'backup-reminder',
      'recurring-due',
      'recurring-due',
      'budget',
      'budget',
      'conversion-pending',
    ])
  })

  it('puts each message inside its own item, with its existing actions', async () => {
    await renderEverything()

    const items = screen.getAllByTestId('attention-item')
    expect(within(items[0]).getByTestId('install-hint-dismiss')).toBeTruthy()
    expect(within(items[1]).getByTestId('recovery-key-unconfirmed-text')).toBeTruthy()
    expect(
      within(items[1]).getByTestId('recovery-key-unconfirmed-action').getAttribute('href'),
    ).toBe('/settings?tab=security')
    expect(within(items[2]).getByTestId('backup-reminder-text').textContent).toBe(
      'Last backup: 19 days ago.',
    )
    expect(within(items[2]).getByTestId('backup-reminder-now')).toBeTruthy()
    expect(within(items[2]).getByTestId('backup-reminder-later')).toBeTruthy()
    expect(within(items[3]).getByTestId('recurring-due-row').textContent).toContain('Rent')
    expect(within(items[4]).getByTestId('recurring-due-row').textContent).toContain('Gym')
    expect(within(items[7]).getByTestId('conversion-pending-note').textContent).toBe(
      plural('common.pendingEntries', 3),
    )
  })

  it('a budget item shows the name, spent / limit and a bar coloured by status', async () => {
    await renderEverything()

    const budgets = screen.getAllByTestId('budget-watch-item')
    expect(budgets).toHaveLength(2)
    expect(budgets[0].getAttribute('data-status')).toBe('warning')
    expect(budgets[0].getAttribute('data-category-id')).toBe('c2')
    expect(budgets[0].textContent).toContain('Coffee')
    expect(budgets[0].textContent).toContain(`${formatAmount(90)} / ${formatMoney(100, 'UAH')}`)
    expect(budgets[1].getAttribute('data-status')).toBe('over')
    expect(budgets[1].getAttribute('data-category-id')).toBe('c3')
    expect(budgets[1].textContent).toContain('Transport')
    expect(budgets[1].textContent).toContain(
      `${formatAmount(1500.5)} / ${formatMoney(1000, 'UAH')}`,
    )
    const bars = screen.getAllByTestId('budget-watch-bar')
    expect(bars).toHaveLength(2)
    expect(bars[0].className).not.toBe(bars[1].className)
  })

  it('has no budget item for an ok budget and no action on budget or pending items', async () => {
    await renderEverything()

    expect(
      screen
        .getAllByTestId('budget-watch-item')
        .some((b) => b.getAttribute('data-category-id') === 'c1'),
    ).toBe(false)
    const items = screen.getAllByTestId('attention-item')
    for (const index of [5, 6, 7]) {
      expect(within(items[index]).queryAllByRole('button')).toHaveLength(0)
    }
  })

  it('names a due item by its description, else its category, else Unknown category', async () => {
    renderRow({
      due: [
        occurrence({ id: 'a', description: 'Rent', categoryId: 'c1' }),
        occurrence({ id: 'b', description: null, categoryId: 'c1' }),
        occurrence({ id: 'c', kind: 'income', description: null, categoryId: 'ic1' }),
        occurrence({ id: 'd', description: null, categoryId: 'gone' }),
      ],
    })
    await settled()
    expand()

    const rows = screen.getAllByTestId('recurring-due-row')
    expect(rows[0].textContent).toContain('Rent')
    expect(rows[1].textContent).toContain('Food')
    expect(rows[2].textContent).toContain('Salary')
    expect(rows[3].textContent).toContain(translate('en', 'recurring.unknownCategory'))
  })

  it('lists every due occurrence, also two of one item', async () => {
    renderRow({
      due: [
        occurrence({ id: 'r1', description: 'Rent' }, '2026-03-15'),
        occurrence({ id: 'r1', description: 'Rent' }, '2026-04-15'),
      ],
    })
    await settled()
    expand()

    expect(screen.getAllByTestId('recurring-due-row')).toHaveLength(2)
    expect(count()).toBe('2 things need your attention')
  })
})

describe('AttentionRow: acting on an item lowers the count', () => {
  it('a smaller due list lowers the count and removes that item', async () => {
    const { rerenderWith } = renderRow({
      due: [occurrence({ id: 'r1' }), occurrence({ id: 'r2' })],
      pendingCount: 1,
    })
    await settled()
    expand()
    expect(count()).toBe('3 things need your attention')
    expect(screen.getAllByTestId('recurring-due-row')).toHaveLength(2)

    rerenderWith({ due: [occurrence({ id: 'r2' })], pendingCount: 1 })

    expect(count()).toBe('2 things need your attention')
    expect(screen.getAllByTestId('recurring-due-row')).toHaveLength(1)
  })

  it('the row disappears when the last item is gone', async () => {
    const { rerenderWith } = renderRow({ due: [occurrence({ id: 'r1' })] })
    await settled()
    expect(screen.getByTestId('attention-row')).toBeTruthy()

    rerenderWith({ due: [] })

    expect(screen.queryByTestId('attention-row')).toBeNull()
  })

  it('Dismiss on the install hint removes it at once and it stays gone after the refetch', async () => {
    vi.mocked(shouldShowInstallHint).mockReturnValue(true)
    renderRow({ pendingCount: 1 })
    await waitFor(() => expect(count()).toBe('2 things need your attention'))
    expand()
    await settled()
    const callsBefore = vi.mocked(getAppSettings).mock.calls.length

    fireEvent.click(screen.getByTestId('install-hint-dismiss'))

    await waitFor(() => expect(count()).toBe('1 thing needs your attention'))
    await waitFor(() => {
      expect(vi.mocked(getAppSettings).mock.calls.length).toBeGreaterThan(callsBefore)
    })
    expect(count()).toBe('1 thing needs your attention')
    expect(screen.queryByTestId('install-hint')).toBeNull()
    expect(kinds()).toEqual(['conversion-pending'])
    expect(updateAppSettings).toHaveBeenCalledWith({ installHintDismissed: true })
  })

  it('Later on the backup reminder removes it, also when the refetch still says show', async () => {
    vi.mocked(getBackupReminderStatus).mockResolvedValue({ show: true, daysSinceBackup: 19 })
    renderRow({ pendingCount: 1 })
    await waitFor(() => expect(count()).toBe('2 things need your attention'))
    expand()
    await settled()
    const callsBefore = vi.mocked(getBackupReminderStatus).mock.calls.length

    fireEvent.click(screen.getByTestId('backup-reminder-later'))

    await waitFor(() => expect(count()).toBe('1 thing needs your attention'))
    await waitFor(() => {
      expect(vi.mocked(getBackupReminderStatus).mock.calls.length).toBeGreaterThan(callsBefore)
    })
    expect(count()).toBe('1 thing needs your attention')
    expect(kinds()).toEqual(['conversion-pending'])
    expect(snoozeBackupReminder).toHaveBeenCalledTimes(1)
  })

  it('Back up now removes the reminder once the backup is saved', async () => {
    vi.mocked(getBackupReminderStatus).mockResolvedValue({ show: true, daysSinceBackup: 19 })
    renderRow({ pendingCount: 1 })
    await waitFor(() => expect(count()).toBe('2 things need your attention'))
    expand()

    fireEvent.click(screen.getByTestId('backup-reminder-now'))

    await waitFor(() => expect(count()).toBe('1 thing needs your attention'))
    expect(downloadBackup).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('backup-reminder-banner')).toBeNull()
  })

  it('Back up now keeps the reminder when the share sheet is cancelled', async () => {
    vi.mocked(downloadBackup).mockResolvedValue({
      status: 'cancelled',
      filename: 'x.minima',
      skipped: [],
    })
    vi.mocked(getBackupReminderStatus).mockResolvedValue({ show: true, daysSinceBackup: 19 })
    renderRow({ pendingCount: 1 })
    await waitFor(() => expect(count()).toBe('2 things need your attention'))
    expand()

    fireEvent.click(screen.getByTestId('backup-reminder-now'))

    await waitFor(() => expect(downloadBackup).toHaveBeenCalledTimes(1))
    await act(async () => {})
    expect(count()).toBe('2 things need your attention')
    expect(screen.getByTestId('backup-reminder-banner')).toBeTruthy()
  })

  it('a confirmed recovery key (settings refetch) removes the recovery item', async () => {
    vi.mocked(getAppSettings)
      .mockResolvedValueOnce({ ...SETTINGS, recoveryKeyConfirmed: false })
      .mockResolvedValue({ ...SETTINGS, recoveryKeyConfirmed: true })
    const { client } = renderRow({ pendingCount: 1 })
    await waitFor(() => expect(count()).toBe('2 things need your attention'))

    await act(async () => {
      await client.invalidateQueries({ queryKey: APP_SETTINGS_QUERY_KEY })
    })

    await waitFor(() => expect(count()).toBe('1 thing needs your attention'))
  })

  it('the row goes away once the only item is acted on', async () => {
    vi.mocked(getBackupReminderStatus).mockResolvedValue({ show: true, daysSinceBackup: 19 })
    renderRow()
    await waitFor(() => expect(screen.getByTestId('attention-row')).toBeTruthy())
    expand()

    fireEvent.click(screen.getByTestId('backup-reminder-later'))

    await waitFor(() => expect(screen.queryByTestId('attention-row')).toBeNull())
  })
})

describe('DueRecurringItem', () => {
  const rent = occurrence({ id: 'r1', description: 'Rent', amount: 100 })

  function renderItem(
    value: RecurringOccurrence = rent,
    space?: Partial<ActiveSpaceState>,
  ) {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    })
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    const item = <DueRecurringItem occurrence={value} name="Rent" />
    render(
      <QueryClientProvider client={client}>
        {space ? (
          <SpaceSwitchProvider value={{ switchTo, ...space }}>{item}</SpaceSwitchProvider>
        ) : (
          item
        )}
      </QueryClientProvider>,
    )
    return { invalidate }
  }

  const amount = () => screen.getByTestId<HTMLInputElement>('recurring-due-amount')
  const add = () => screen.getByTestId<HTMLButtonElement>('recurring-due-add')
  const skip = () => screen.getByTestId<HTMLButtonElement>('recurring-due-skip')

  it('shows the name, the full date and an amount input with the item amount', () => {
    renderItem()

    const row = screen.getByTestId('recurring-due-row')
    expect(row.textContent).toContain('Rent')
    expect(row.textContent).toContain(formatFullDate('2026-03-15'))
    expect(amount().type).toBe('number')
    expect(amount().value).toBe('100')
  })

  it('shows another occurrence with its own date and amount', () => {
    renderItem(occurrence({ id: 'r9', amount: 42.5 }, '2026-04-02'))

    expect(screen.getByTestId('recurring-due-row').textContent).toContain(
      formatFullDate('2026-04-02'),
    )
    expect(amount().value).toBe('42.5')
  })

  it('Add confirms the occurrence with no overrides when the amount is unchanged', async () => {
    renderItem()

    fireEvent.click(add())

    await waitFor(() => expect(confirmRecurringOccurrence).toHaveBeenCalledTimes(1))
    const call = vi.mocked(confirmRecurringOccurrence).mock.calls[0]
    expect(call[0]).toBe('r1')
    expect(call[1]).toBe('2026-03-15')
    expect(call[2]).toBeUndefined()
    expect(skipRecurringOccurrence).not.toHaveBeenCalled()
  })

  it('Add passes a changed amount as an override', async () => {
    renderItem()
    fireEvent.change(amount(), { target: { value: '75' } })

    fireEvent.click(add())

    await waitFor(() => expect(confirmRecurringOccurrence).toHaveBeenCalledTimes(1))
    expect(vi.mocked(confirmRecurringOccurrence).mock.calls[0][2]).toEqual({ amount: 75 })
  })

  it('Skip skips the occurrence without creating anything', async () => {
    renderItem()

    fireEvent.click(skip())

    await waitFor(() => expect(skipRecurringOccurrence).toHaveBeenCalledTimes(1))
    expect(vi.mocked(skipRecurringOccurrence).mock.calls[0].slice(0, 2)).toEqual([
      'r1',
      '2026-03-15',
    ])
    expect(confirmRecurringOccurrence).not.toHaveBeenCalled()
  })

  it('refreshes recurring, expenses, income and analytics after Add and after Skip', async () => {
    const { invalidate } = renderItem()

    fireEvent.click(add())
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(4))
    const addKeys = invalidate.mock.calls.map((c) => c[0]?.queryKey)
    for (const key of [['recurring'], ['expenses'], ['income'], ['analytics']]) {
      expect(addKeys).toContainEqual(key)
    }
    cleanup()

    const second = renderItem()
    fireEvent.click(skip())
    await waitFor(() => expect(second.invalidate).toHaveBeenCalledTimes(4))
  })

  it('a failed Add shows an error toast and refreshes nothing', async () => {
    vi.mocked(confirmRecurringOccurrence).mockRejectedValue(new Error('Category not found'))
    const { invalidate } = renderItem()

    fireEvent.click(add())

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('a failed Skip shows an error toast', async () => {
    vi.mocked(skipRecurringOccurrence).mockRejectedValue(new Error('Occurrence is not due'))
    renderItem()

    fireEvent.click(skip())

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
  })

  it('an amount that is not positive shows the validation toast and does not confirm', async () => {
    renderItem()

    fireEvent.change(amount(), { target: { value: '0' } })
    fireEvent.click(add())

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(vi.mocked(toast.error).mock.calls[0][0]).toBe(
      translate('en', 'errors.validation.amountPositive'),
    )
    expect(confirmRecurringOccurrence).not.toHaveBeenCalled()
  })

  it('disables Add and Skip while a request is running', async () => {
    let finish: () => void = () => {}
    vi.mocked(confirmRecurringOccurrence).mockReturnValue(
      new Promise<undefined>((resolve) => {
        finish = () => resolve(undefined)
      }),
    )
    renderItem()

    fireEvent.click(add())

    await waitFor(() => expect(add().disabled).toBe(true))
    expect(skip().disabled).toBe(true)
    await act(async () => {
      finish()
    })
  })

  it('disables Add and Skip in a read-only space, and not otherwise', () => {
    renderItem(rent, { readOnly: true })
    expect(add().disabled).toBe(true)
    expect(skip().disabled).toBe(true)
    cleanup()

    renderItem(rent, { readOnly: false })
    expect(add().disabled).toBe(false)
    expect(skip().disabled).toBe(false)
  })
})
