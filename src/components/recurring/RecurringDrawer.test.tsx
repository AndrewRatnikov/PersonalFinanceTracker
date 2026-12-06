// CONTRACT_GAP: the element type of data-testid="recurring-drawer-backfill" is
//   not specified (native checkbox or Radix Checkbox). The tests read its state
//   through a helper that accepts both (checked property, or aria-checked) and
//   toggle it with a click.
// CONTRACT_GAP: the numeric input types of recurring-drawer-amount,
//   -interval and -end-count are not specified; the tests only set their string
//   value (the amount with a "." decimal, as Number() parses it).
//
// Ports the cases of the deleted RecurringForm.test.tsx to the drawer: the
// category select becomes chips (aria-checked), the currency select becomes the
// CurrencyPicker (aria-pressed), and the form submit becomes the Save button.
// Category ids are c1, c2 (expense) and ic1, ic2 (income) only. Native selects
// are driven with fireEvent.change. The drawer saves through the space db
// (useSpaceDb), so '@/lib/localDb' is mocked (personal) and spaceDb returns a
// Family handle for the Family cases.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Category, RecurringItem } from '@/lib/domain'
import type { RecurringDrawerProps } from '@/components/recurring/RecurringDrawer'
import type { ActiveSpaceState } from '@/lib/spaces/switcher'
import { setLang, translate } from '@/i18n/core'
import { buildMemberDirectory } from '@/lib/memberStats'
import { SpaceSwitchProvider } from '@/lib/spaces/switcher'
import { RecurringDrawer } from '@/components/recurring/RecurringDrawer'
import {
  addRecurring,
  deleteRecurring,
  spaceDb,
  updateRecurring,
} from '@/lib/localDb'

const fam = vi.hoisted(() => ({
  addRecurring: vi.fn(),
  updateRecurring: vi.fn(),
  deleteRecurring: vi.fn(),
}))

vi.mock('@/lib/localDb', () => ({
  addRecurring: vi.fn(),
  updateRecurring: vi.fn(),
  deleteRecurring: vi.fn(),
  spaceDb: vi.fn(() => fam),
}))
vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

const TODAY = '2026-05-15'

const FOOD: Category = { id: 'c1', name: 'Food', icon: '🍔' }
const RENT: Category = { id: 'c2', name: 'Rent', icon: '🏠' }
const SALARY: Category = { id: 'ic1', name: 'Salary', icon: '💼' }
const GIFTS: Category = { id: 'ic2', name: 'Gifts', icon: '🎁' }
const EXPENSE_CATEGORIES = [FOOD, RENT]
const INCOME_CATEGORIES = [SALARY, GIFTS]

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

function item(overrides: Partial<RecurringItem> = {}): RecurringItem {
  return {
    id: 'r1',
    kind: 'income',
    amount: 1200,
    currency: 'EUR',
    categoryId: 'ic2',
    description: 'Pay',
    frequency: { unit: 'week', interval: 2 },
    startDate: '2026-02-01',
    end: { type: 'onDate', date: '2026-12-31' },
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

let client: QueryClient

function renderDrawer(
  props: Partial<RecurringDrawerProps> = {},
  space: Partial<ActiveSpaceState> | null = null,
) {
  const { onOpenChange = vi.fn<(open: boolean) => void>(), ...rest } = props
  const ui = (
    <RecurringDrawer
      mode="add"
      open
      onOpenChange={onOpenChange}
      expenseCategories={EXPENSE_CATEGORIES}
      incomeCategories={INCOME_CATEGORIES}
      mainCurrency="UAH"
      today={TODAY}
      {...rest}
    />
  )
  render(
    <QueryClientProvider client={client}>
      {space === null ? (
        ui
      ) : (
        <SpaceSwitchProvider value={{ switchTo, ...space }}>{ui}</SpaceSwitchProvider>
      )}
    </QueryClientProvider>,
  )
  return { onOpenChange }
}

function renderEdit(
  overrides: Partial<RecurringItem> = {},
  props: Partial<RecurringDrawerProps> = {},
  space: Partial<ActiveSpaceState> | null = null,
) {
  return renderDrawer({ mode: 'edit', item: item(overrides), ...props }, space)
}

const input = (id: string) => screen.getByTestId<HTMLInputElement>(id)
const select = (id: string) => screen.getByTestId<HTMLSelectElement>(id)
const button = (id: string) => screen.getByTestId<HTMLButtonElement>(id)
const save = () => button('recurring-drawer-save')
const CHIP_IDS = {
  c1: 'recurring-drawer-category-c1',
  c2: 'recurring-drawer-category-c2',
  ic1: 'recurring-drawer-category-ic1',
  ic2: 'recurring-drawer-category-ic2',
} as const
const CURRENCY_IDS = {
  UAH: 'recurring-drawer-currency-UAH',
  USD: 'recurring-drawer-currency-USD',
  EUR: 'recurring-drawer-currency-EUR',
} as const
const KIND_IDS = {
  expense: 'recurring-drawer-kind-expense',
  income: 'recurring-drawer-kind-income',
} as const
const chip = (id: keyof typeof CHIP_IDS) => screen.getByTestId(CHIP_IDS[id])
const isChecked = (id: keyof typeof CHIP_IDS) =>
  chip(id).getAttribute('aria-checked') === 'true'
const isPressed = (code: keyof typeof CURRENCY_IDS) =>
  screen.getByTestId(CURRENCY_IDS[code]).getAttribute('aria-pressed') === 'true'
const isKind = (kind: keyof typeof KIND_IDS) =>
  screen.getByTestId(KIND_IDS[kind]).getAttribute('aria-pressed') === 'true'

function setValue(id: string, value: string) {
  fireEvent.change(screen.getByTestId<HTMLInputElement | HTMLSelectElement>(id), {
    target: { value },
  })
}

function optionValues(id: string): Array<string> {
  return Array.from(select(id).options).map((o) => o.value)
}

function backfillChecked(): boolean {
  const el = screen.getByTestId('recurring-drawer-backfill')
  if (el instanceof HTMLInputElement) return el.checked
  return el.getAttribute('aria-checked') === 'true'
}

function invalidatedKeys(spy: { mock: { calls: Array<Array<unknown>> } }) {
  return spy.mock.calls.map((c) => (c[0] as { queryKey?: unknown } | undefined)?.queryKey)
}

beforeEach(() => {
  vi.resetAllMocks()
  setLang('en', { persist: false })
  vi.mocked(spaceDb).mockReturnValue(fam as never)
  vi.mocked(addRecurring).mockResolvedValue(item({ id: 'new' }))
  vi.mocked(updateRecurring).mockResolvedValue(item())
  vi.mocked(deleteRecurring).mockResolvedValue(undefined)
  fam.addRecurring.mockResolvedValue(item({ id: 'new' }))
  fam.updateRecurring.mockResolvedValue(item())
  fam.deleteRecurring.mockResolvedValue(undefined)
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
})

afterEach(() => {
  cleanup()
  setLang('en', { persist: false })
})

describe('RecurringDrawer: shell', () => {
  it('renders nothing when closed', () => {
    renderDrawer({ open: false })

    expect(screen.queryByTestId('recurring-drawer')).toBeNull()
  })

  it('opens in add mode with the add title, Save and Cancel, and no Delete or edit note', () => {
    renderDrawer()

    expect(screen.getByTestId('recurring-drawer').getAttribute('data-mode')).toBe('add')
    expect(screen.getByTestId('recurring-drawer-title').textContent).toBe(
      translate('en', 'recurring.addTitle'),
    )
    expect(screen.getByTestId('recurring-drawer-save')).toBeTruthy()
    expect(screen.getByTestId('recurring-drawer-cancel')).toBeTruthy()
    expect(screen.queryByTestId('recurring-drawer-delete')).toBeNull()
    expect(screen.queryByTestId('recurring-drawer-edit-note')).toBeNull()
  })

  it('opens in edit mode with the edit title, the note, Save, Delete and Cancel', () => {
    renderEdit()

    expect(screen.getByTestId('recurring-drawer').getAttribute('data-mode')).toBe('edit')
    expect(screen.getByTestId('recurring-drawer-title').textContent).toBe(
      translate('en', 'recurring.editTitle'),
    )
    expect(screen.getByTestId('recurring-drawer-edit-note').textContent).toBe(
      translate('en', 'recurring.editNote'),
    )
    for (const id of [
      'recurring-drawer-save',
      'recurring-drawer-delete',
      'recurring-drawer-cancel',
    ]) {
      expect(screen.getByTestId(id), id).toBeTruthy()
    }
  })

  it('has all the form fields', () => {
    renderDrawer()

    for (const id of [
      'recurring-drawer-kind-expense',
      'recurring-drawer-kind-income',
      'recurring-drawer-amount',
      'recurring-drawer-currency',
      'recurring-drawer-category-group',
      'recurring-drawer-description',
      'recurring-drawer-interval',
      'recurring-drawer-unit',
      'recurring-drawer-start',
      'recurring-drawer-end-type',
      'recurring-drawer-mode',
    ]) {
      expect(screen.getByTestId(id), id).toBeTruthy()
    }
  })

  it('the old inline form ids are gone', () => {
    renderDrawer()

    for (const id of ['recurring-form', 'recurring-form-amount', 'recurring-form-submit']) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
  })

  it('Cancel closes the drawer without saving', () => {
    const { onOpenChange } = renderDrawer()

    fireEvent.click(button('recurring-drawer-cancel'))

    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(addRecurring).not.toHaveBeenCalled()
  })

  it('Escape closes the drawer', () => {
    const { onOpenChange } = renderDrawer()

    fireEvent.keyDown(screen.getByTestId('recurring-drawer'), { key: 'Escape' })

    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})

describe('RecurringDrawer: defaults (add)', () => {
  it('starts as an expense, UAH, first expense category, every 1 month from today, never ending, automatic', () => {
    renderDrawer()

    expect(isKind('expense')).toBe(true)
    expect(isKind('income')).toBe(false)
    expect(isPressed('UAH')).toBe(true)
    expect(isChecked('c1')).toBe(true)
    expect(isChecked('c2')).toBe(false)
    expect(input('recurring-drawer-interval').value).toBe('1')
    expect(select('recurring-drawer-unit').value).toBe('month')
    expect(input('recurring-drawer-start').value).toBe(TODAY)
    expect(select('recurring-drawer-end-type').value).toBe('never')
    expect(select('recurring-drawer-mode').value).toBe('auto')
    expect(input('recurring-drawer-description').value).toBe('')
    expect(input('recurring-drawer-amount').value).toBe('')
  })

  it('the start date follows the today prop', () => {
    renderDrawer({ today: '2026-08-01' })

    expect(input('recurring-drawer-start').value).toBe('2026-08-01')
  })

  it('offers the expected options in the native selects', () => {
    renderDrawer()

    expect(optionValues('recurring-drawer-unit')).toEqual(['day', 'week', 'month', 'year'])
    expect(optionValues('recurring-drawer-end-type')).toEqual([
      'never',
      'onDate',
      'afterCount',
    ])
    expect(optionValues('recurring-drawer-mode')).toEqual(['auto', 'ask'])
  })

  it('labels the mode options "Add automatically" and "Ask me first"', () => {
    renderDrawer()

    expect(
      Array.from(select('recurring-drawer-mode').options).map((o) => o.textContent),
    ).toEqual(['Add automatically', 'Ask me first'])
  })

  it('the category chips are a radiogroup of the expense categories only', () => {
    renderDrawer()

    expect(
      screen.getByTestId('recurring-drawer-category-group').getAttribute('role'),
    ).toBe('radiogroup')
    expect(chip('c1').getAttribute('role')).toBe('radio')
    expect(chip('c2')).toBeTruthy()
    expect(screen.queryByTestId('recurring-drawer-category-ic1')).toBeNull()
  })

  it('shows neither the end date nor the end count for "never"', () => {
    renderDrawer()

    expect(screen.queryByTestId('recurring-drawer-end-date')).toBeNull()
    expect(screen.queryByTestId('recurring-drawer-end-count')).toBeNull()
  })

  it('shows no validation errors before the first save', () => {
    renderDrawer()

    for (const id of [
      'recurring-drawer-error-amount',
      'recurring-drawer-error-categoryId',
      'recurring-drawer-error-interval',
      'recurring-drawer-error-startDate',
      'recurring-drawer-error-end',
    ]) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
  })

  it('shows no Paid by select without a Family', () => {
    renderDrawer()

    expect(screen.queryByTestId('paid-by-select')).toBeNull()
  })
})

describe('RecurringDrawer: category chips', () => {
  it('clicking a chip moves the check', () => {
    renderDrawer()

    fireEvent.click(chip('c2'))

    expect(isChecked('c2')).toBe(true)
    expect(isChecked('c1')).toBe(false)
  })

  it('the first category of a different list is the default', () => {
    renderDrawer({ expenseCategories: [RENT, FOOD] })

    expect(isChecked('c2')).toBe(true)
    expect(isChecked('c1')).toBe(false)
  })
})

describe('RecurringDrawer: kind switch', () => {
  it('switching to income swaps the chips and picks the first income category', () => {
    renderDrawer()
    fireEvent.click(chip('c2'))

    fireEvent.click(screen.getByTestId('recurring-drawer-kind-income'))

    expect(isKind('income')).toBe(true)
    expect(isKind('expense')).toBe(false)
    expect(screen.queryByTestId('recurring-drawer-category-c1')).toBeNull()
    expect(isChecked('ic1')).toBe(true)
    expect(isChecked('ic2')).toBe(false)
  })

  it('switching back restores the expense chips with the first one checked', () => {
    renderDrawer()
    fireEvent.click(screen.getByTestId('recurring-drawer-kind-income'))
    fireEvent.click(chip('ic2'))

    fireEvent.click(screen.getByTestId('recurring-drawer-kind-expense'))

    expect(screen.queryByTestId('recurring-drawer-category-ic1')).toBeNull()
    expect(isChecked('c1')).toBe(true)
  })

  it('saves kind income with the income category id', async () => {
    renderDrawer()
    fireEvent.click(screen.getByTestId('recurring-drawer-kind-income'))
    setValue('recurring-drawer-amount', '2500')

    fireEvent.click(save())

    await waitFor(() => expect(addRecurring).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addRecurring).mock.calls[0][0]).toMatchObject({
      kind: 'income',
      categoryId: 'ic1',
      amount: 2500,
    })
  })

  it('stays active in edit mode and picks the first category of the new kind', () => {
    renderEdit()
    expect(isKind('income')).toBe(true)
    expect(isChecked('ic2')).toBe(true)

    fireEvent.click(screen.getByTestId('recurring-drawer-kind-expense'))

    expect(isKind('expense')).toBe(true)
    expect(isChecked('c1')).toBe(true)
    expect(screen.queryByTestId('recurring-drawer-category-ic2')).toBeNull()
  })
})

describe('RecurringDrawer: saving a new item', () => {
  it('saves the defaults plus the amount, with description null and createThroughToday true when starting today', async () => {
    renderDrawer()
    setValue('recurring-drawer-amount', '50')

    fireEvent.click(save())

    await waitFor(() => expect(addRecurring).toHaveBeenCalledTimes(1))
    const [input, options] = vi.mocked(addRecurring).mock.calls[0]
    expect(input).toEqual({
      kind: 'expense',
      amount: 50,
      currency: 'UAH',
      categoryId: 'c1',
      description: null,
      frequency: { unit: 'month', interval: 1 },
      startDate: TODAY,
      end: { type: 'never' },
      mode: 'auto',
    })
    expect(options).toEqual({ createThroughToday: true })
    expect(updateRecurring).not.toHaveBeenCalled()
  })

  it('saves every edited field', async () => {
    renderDrawer()
    setValue('recurring-drawer-amount', '12.5')
    fireEvent.click(screen.getByTestId('recurring-drawer-currency-USD'))
    fireEvent.click(chip('c2'))
    setValue('recurring-drawer-description', 'Rent for the flat')
    setValue('recurring-drawer-interval', '3')
    setValue('recurring-drawer-unit', 'week')
    setValue('recurring-drawer-start', '2026-06-01')
    setValue('recurring-drawer-mode', 'ask')

    fireEvent.click(save())

    await waitFor(() => expect(addRecurring).toHaveBeenCalledTimes(1))
    const [input, options] = vi.mocked(addRecurring).mock.calls[0]
    expect(input).toEqual({
      kind: 'expense',
      amount: 12.5,
      currency: 'USD',
      categoryId: 'c2',
      description: 'Rent for the flat',
      frequency: { unit: 'week', interval: 3 },
      startDate: '2026-06-01',
      end: { type: 'never' },
      mode: 'ask',
    })
    // A start date in the future hides the checkbox, so nothing is created.
    expect(options).toEqual({ createThroughToday: false })
  })

  it('an empty description is saved as null', async () => {
    renderDrawer()
    setValue('recurring-drawer-amount', '5')
    setValue('recurring-drawer-description', '')

    fireEvent.click(save())

    await waitFor(() => expect(addRecurring).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addRecurring).mock.calls[0][0].description).toBeNull()
  })

  it('a typed description is saved as typed', async () => {
    renderDrawer()
    setValue('recurring-drawer-amount', '5')
    setValue('recurring-drawer-description', 'Gym')

    fireEvent.click(save())

    await waitFor(() => expect(addRecurring).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addRecurring).mock.calls[0][0].description).toBe('Gym')
  })

  it('end "On date" shows the date field and saves it', async () => {
    renderDrawer()
    setValue('recurring-drawer-amount', '5')

    setValue('recurring-drawer-end-type', 'onDate')

    expect(screen.getByTestId('recurring-drawer-end-date')).toBeTruthy()
    expect(screen.queryByTestId('recurring-drawer-end-count')).toBeNull()
    setValue('recurring-drawer-end-date', '2026-12-31')
    fireEvent.click(save())
    await waitFor(() => expect(addRecurring).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addRecurring).mock.calls[0][0].end).toEqual({
      type: 'onDate',
      date: '2026-12-31',
    })
  })

  it('end "After N times" shows the count field and saves it', async () => {
    renderDrawer()
    setValue('recurring-drawer-amount', '5')

    setValue('recurring-drawer-end-type', 'afterCount')

    expect(screen.getByTestId('recurring-drawer-end-count')).toBeTruthy()
    expect(screen.queryByTestId('recurring-drawer-end-date')).toBeNull()
    setValue('recurring-drawer-end-count', '6')
    fireEvent.click(save())
    await waitFor(() => expect(addRecurring).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addRecurring).mock.calls[0][0].end).toEqual({
      type: 'afterCount',
      count: 6,
    })
  })

  it('switching the end back to "never" hides both fields and saves never', async () => {
    renderDrawer()
    setValue('recurring-drawer-amount', '5')
    setValue('recurring-drawer-end-type', 'afterCount')

    setValue('recurring-drawer-end-type', 'never')

    expect(screen.queryByTestId('recurring-drawer-end-count')).toBeNull()
    fireEvent.click(save())
    await waitFor(() => expect(addRecurring).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addRecurring).mock.calls[0][0].end).toEqual({ type: 'never' })
  })

  it('on success invalidates the four data queries, toasts and closes', async () => {
    const spy = vi.spyOn(client, 'invalidateQueries')
    const { onOpenChange } = renderDrawer()
    setValue('recurring-drawer-amount', '50')

    fireEvent.click(save())

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(toast.success).toHaveBeenCalledWith(translate('en', 'toasts.recurringSaved'))
    const keys = invalidatedKeys(spy)
    for (const key of [['recurring'], ['expenses'], ['income'], ['analytics']]) {
      expect(keys).toContainEqual(key)
    }
  })

  it('a failed save toasts the error, keeps the drawer open with the typed values and does not invalidate', async () => {
    vi.mocked(addRecurring).mockRejectedValue(new Error('Category not found'))
    const spy = vi.spyOn(client, 'invalidateQueries')
    const { onOpenChange } = renderDrawer()
    setValue('recurring-drawer-amount', '40')
    setValue('recurring-drawer-description', 'Newspaper')

    fireEvent.click(save())

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(String(vi.mocked(toast.error).mock.calls[0][0])).toContain('Category not found')
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(toast.success).not.toHaveBeenCalled()
    expect(invalidatedKeys(spy)).not.toContainEqual(['recurring'])
    expect(input('recurring-drawer-amount').value).toBe('40')
    expect(input('recurring-drawer-description').value).toBe('Newspaper')
  })

  it('disables Save and the fields while saving, and keeps Cancel enabled', async () => {
    vi.mocked(addRecurring).mockReturnValue(new Promise(() => {}))
    renderDrawer()
    setValue('recurring-drawer-amount', '40')

    fireEvent.click(save())

    await waitFor(() => expect(save().disabled).toBe(true))
    expect(input('recurring-drawer-amount').disabled).toBe(true)
    expect(button('recurring-drawer-cancel').disabled).toBe(false)
    fireEvent.click(save())
    expect(addRecurring).toHaveBeenCalledTimes(1)
  })

  it('Save is enabled when nothing is pending', () => {
    renderDrawer()

    expect(save().disabled).toBe(false)
    expect(button('recurring-drawer-cancel').disabled).toBe(false)
  })
})

describe('RecurringDrawer: validation', () => {
  it.each(['', '0', '-3'])('amount "%s" shows the amount error and does not save', async (amount) => {
    renderDrawer()
    setValue('recurring-drawer-amount', amount)

    fireEvent.click(save())

    await screen.findByTestId('recurring-drawer-error-amount')
    expect(addRecurring).not.toHaveBeenCalled()
  })

  it('a valid amount shows no amount error and saves', async () => {
    renderDrawer()
    setValue('recurring-drawer-amount', '0')
    fireEvent.click(save())
    await screen.findByTestId('recurring-drawer-error-amount')

    setValue('recurring-drawer-amount', '10')
    fireEvent.click(save())

    await waitFor(() => expect(addRecurring).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('recurring-drawer-error-amount')).toBeNull()
  })

  it.each(['0', '366', '1.5'])('interval "%s" shows the interval error and does not save', async (interval) => {
    renderDrawer()
    setValue('recurring-drawer-amount', '5')
    setValue('recurring-drawer-interval', interval)

    fireEvent.click(save())

    const error = await screen.findByTestId('recurring-drawer-error-interval')
    expect(error.textContent).toContain('1 to 365')
    expect(addRecurring).not.toHaveBeenCalled()
  })

  it('an end date before the start date shows the end error', async () => {
    renderDrawer()
    setValue('recurring-drawer-amount', '5')
    setValue('recurring-drawer-end-type', 'onDate')
    setValue('recurring-drawer-end-date', '2026-05-01')

    fireEvent.click(save())

    const error = await screen.findByTestId('recurring-drawer-error-end')
    expect(error.textContent).toContain("can't be before the start date")
    expect(addRecurring).not.toHaveBeenCalled()
  })

  it('an after-count of 0 shows the end error', async () => {
    renderDrawer()
    setValue('recurring-drawer-amount', '5')
    setValue('recurring-drawer-end-type', 'afterCount')
    setValue('recurring-drawer-end-count', '0')

    fireEvent.click(save())

    await screen.findByTestId('recurring-drawer-error-end')
    expect(addRecurring).not.toHaveBeenCalled()
  })

  it('a cleared start date shows the start date error', async () => {
    renderDrawer()
    setValue('recurring-drawer-amount', '5')
    setValue('recurring-drawer-start', '')

    fireEvent.click(save())

    await screen.findByTestId('recurring-drawer-error-startDate')
    expect(addRecurring).not.toHaveBeenCalled()
  })

  it('shows the category error when the kind has no categories', async () => {
    renderDrawer({ expenseCategories: [] })
    setValue('recurring-drawer-amount', '5')

    fireEvent.click(save())

    await screen.findByTestId('recurring-drawer-error-categoryId')
    expect(addRecurring).not.toHaveBeenCalled()
  })

  it('shows several errors at once', async () => {
    renderDrawer()
    setValue('recurring-drawer-amount', '0')
    setValue('recurring-drawer-interval', '0')

    fireEvent.click(save())

    await screen.findByTestId('recurring-drawer-error-amount')
    expect(screen.getByTestId('recurring-drawer-error-interval')).toBeTruthy()
  })

  it('shows the amount error in Ukrainian', async () => {
    setLang('uk', { persist: false })
    renderDrawer()
    setValue('recurring-drawer-amount', '0')

    fireEvent.click(save())

    const error = await screen.findByTestId('recurring-drawer-error-amount')
    expect(error.textContent).toBe('Сума має бути більшою за 0')
  })
})

describe('RecurringDrawer: backfill checkbox', () => {
  it('is shown and checked by default when the start date is today', () => {
    renderDrawer()

    expect(screen.getByTestId('recurring-drawer-backfill')).toBeTruthy()
    expect(backfillChecked()).toBe(true)
  })

  it('is unchecked when the start date is earlier than today', () => {
    renderDrawer()

    setValue('recurring-drawer-start', '2026-02-15')

    expect(screen.getByTestId('recurring-drawer-backfill')).toBeTruthy()
    expect(backfillChecked()).toBe(false)
  })

  it('is hidden when the start date is after today', () => {
    renderDrawer()

    setValue('recurring-drawer-start', '2026-06-01')

    expect(screen.queryByTestId('recurring-drawer-backfill')).toBeNull()
  })

  it('its default follows the start date until the user toggles it', () => {
    renderDrawer()

    setValue('recurring-drawer-start', '2026-02-15')
    expect(backfillChecked()).toBe(false)
    setValue('recurring-drawer-start', TODAY)
    expect(backfillChecked()).toBe(true)
    setValue('recurring-drawer-start', '2026-01-01')
    expect(backfillChecked()).toBe(false)
  })

  it('keeps the user choice when the start date changes afterwards', () => {
    renderDrawer()
    setValue('recurring-drawer-start', '2026-02-15')
    fireEvent.click(screen.getByTestId('recurring-drawer-backfill'))
    expect(backfillChecked()).toBe(true)

    setValue('recurring-drawer-start', '2026-03-15')

    expect(backfillChecked()).toBe(true)
  })

  it('is labelled "Also add occurrences up to today"', () => {
    renderDrawer()

    expect(screen.getByTestId('recurring-drawer').textContent).toContain(
      translate('en', 'recurring.form.backfill'),
    )
    expect(screen.getByTestId('recurring-drawer').textContent).toContain(
      'Also add occurrences up to today',
    )
  })

  it('saves createThroughToday from the checkbox', async () => {
    renderDrawer()
    setValue('recurring-drawer-amount', '5')
    setValue('recurring-drawer-start', '2026-02-15')

    fireEvent.click(save())
    await waitFor(() => expect(addRecurring).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addRecurring).mock.calls[0][1]).toEqual({ createThroughToday: false })
  })

  it('saves createThroughToday true after the user checks it', async () => {
    renderDrawer()
    setValue('recurring-drawer-amount', '5')
    setValue('recurring-drawer-start', '2026-02-15')
    fireEvent.click(screen.getByTestId('recurring-drawer-backfill'))

    fireEvent.click(save())

    await waitFor(() => expect(addRecurring).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addRecurring).mock.calls[0][1]).toEqual({ createThroughToday: true })
  })
})

describe('RecurringDrawer: edit mode', () => {
  it('is prefilled from the item', () => {
    renderEdit()

    expect(isKind('income')).toBe(true)
    expect(input('recurring-drawer-amount').value).toBe('1200')
    expect(isPressed('EUR')).toBe(true)
    expect(isPressed('UAH')).toBe(false)
    expect(isChecked('ic2')).toBe(true)
    expect(isChecked('ic1')).toBe(false)
    expect(input('recurring-drawer-description').value).toBe('Pay')
    expect(input('recurring-drawer-interval').value).toBe('2')
    expect(select('recurring-drawer-unit').value).toBe('week')
    expect(input('recurring-drawer-start').value).toBe('2026-02-01')
    expect(select('recurring-drawer-end-type').value).toBe('onDate')
    expect(input('recurring-drawer-end-date').value).toBe('2026-12-31')
    expect(select('recurring-drawer-mode').value).toBe('ask')
  })

  it('prefills a different item with its own values', () => {
    renderEdit({
      kind: 'expense',
      categoryId: 'c2',
      amount: 80,
      currency: 'USD',
      description: null,
      frequency: { unit: 'year', interval: 1 },
      end: { type: 'afterCount', count: 4 },
      mode: 'auto',
    })

    expect(isKind('expense')).toBe(true)
    expect(input('recurring-drawer-amount').value).toBe('80')
    expect(isPressed('USD')).toBe(true)
    expect(isChecked('c2')).toBe(true)
    expect(input('recurring-drawer-description').value).toBe('')
    expect(select('recurring-drawer-unit').value).toBe('year')
    expect(select('recurring-drawer-end-type').value).toBe('afterCount')
    expect(input('recurring-drawer-end-count').value).toBe('4')
    expect(select('recurring-drawer-mode').value).toBe('auto')
  })

  it('does not show the backfill checkbox', () => {
    renderEdit({ startDate: '2026-02-01' })

    expect(screen.queryByTestId('recurring-drawer-backfill')).toBeNull()
  })

  it('saves the unchanged values through updateRecurring(id, input)', async () => {
    const { onOpenChange } = renderEdit()

    fireEvent.click(save())

    await waitFor(() => expect(updateRecurring).toHaveBeenCalledTimes(1))
    const [id, patch] = vi.mocked(updateRecurring).mock.calls[0]
    expect(id).toBe('r1')
    expect(patch).toEqual({
      kind: 'income',
      amount: 1200,
      currency: 'EUR',
      categoryId: 'ic2',
      description: 'Pay',
      frequency: { unit: 'week', interval: 2 },
      startDate: '2026-02-01',
      end: { type: 'onDate', date: '2026-12-31' },
      mode: 'ask',
    })
    expect(addRecurring).not.toHaveBeenCalled()
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(toast.success).toHaveBeenCalledWith(translate('en', 'toasts.recurringSaved'))
  })

  it('saves an edited amount', async () => {
    renderEdit()
    setValue('recurring-drawer-amount', '1500')

    fireEvent.click(save())

    await waitFor(() => expect(updateRecurring).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateRecurring).mock.calls[0][1]).toMatchObject({ amount: 1500 })
  })

  it('invalidates the four data queries after an edit', async () => {
    const spy = vi.spyOn(client, 'invalidateQueries')
    renderEdit()

    fireEvent.click(save())

    await waitFor(() => expect(toast.success).toHaveBeenCalled())
    const keys = invalidatedKeys(spy)
    for (const key of [['recurring'], ['expenses'], ['income'], ['analytics']]) {
      expect(keys).toContainEqual(key)
    }
  })

  it('a failed edit toasts the error and keeps the drawer open', async () => {
    vi.mocked(updateRecurring).mockRejectedValue(new Error('write failed'))
    const { onOpenChange } = renderEdit()
    setValue('recurring-drawer-amount', '999')

    fireEvent.click(save())

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(String(vi.mocked(toast.error).mock.calls[0][0])).toContain('write failed')
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(input('recurring-drawer-amount').value).toBe('999')
  })

  it('with a category that is gone, checks no chip and Save shows the category error', async () => {
    renderEdit({ categoryId: 'gone' })

    expect(isChecked('ic1')).toBe(false)
    expect(isChecked('ic2')).toBe(false)
    fireEvent.click(save())

    await screen.findByTestId('recurring-drawer-error-categoryId')
    expect(updateRecurring).not.toHaveBeenCalled()
  })
})

describe('RecurringDrawer: delete (edit mode)', () => {
  it('asks first, then deletes the item, invalidates, toasts and closes', async () => {
    const spy = vi.spyOn(client, 'invalidateQueries')
    const { onOpenChange } = renderEdit()

    fireEvent.click(button('recurring-drawer-delete'))

    expect(screen.getByTestId('recurring-drawer-delete-description').textContent).toBe(
      translate('en', 'recurring.row.deleteQuestion', { name: 'Pay' }),
    )
    expect(deleteRecurring).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('recurring-drawer-delete-confirm'))

    await waitFor(() => expect(deleteRecurring).toHaveBeenCalledTimes(1))
    expect(vi.mocked(deleteRecurring).mock.calls[0][0]).toBe('r1')
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(toast.success).toHaveBeenCalledWith(translate('en', 'toasts.recurringDeleted'))
    expect(invalidatedKeys(spy)).toContainEqual(['recurring'])
  })

  it('the question names the item being edited', () => {
    renderEdit({ description: 'Salary March' })

    fireEvent.click(button('recurring-drawer-delete'))

    expect(screen.getByTestId('recurring-drawer-delete-description').textContent).toContain(
      'Salary March',
    )
  })

  it('a failed delete toasts the error and keeps the drawer open', async () => {
    vi.mocked(deleteRecurring).mockRejectedValue(new Error('cannot delete'))
    const { onOpenChange } = renderEdit()
    fireEvent.click(button('recurring-drawer-delete'))

    fireEvent.click(screen.getByTestId('recurring-drawer-delete-confirm'))

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(String(vi.mocked(toast.error).mock.calls[0][0])).toContain('cannot delete')
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(toast.success).not.toHaveBeenCalled()
  })
})

describe('RecurringDrawer: category default currency', () => {
  const SERVER: Category = { id: 'c2', name: 'Server Costs', icon: '🖥️', defaultCurrency: 'USD' }
  const BONUS: Category = { id: 'ic1', name: 'Bonus', icon: '🎉', defaultCurrency: 'EUR' }

  it('starts with the default currency of the first category', () => {
    renderDrawer({ expenseCategories: [{ ...SERVER, id: 'c1' }, RENT] })

    expect(isPressed('USD')).toBe(true)
    expect(isPressed('UAH')).toBe(false)
  })

  it('switching to a category with a default currency changes the currency', () => {
    renderDrawer({ expenseCategories: [FOOD, SERVER] })
    expect(isPressed('UAH')).toBe(true)

    fireEvent.click(chip('c2'))

    expect(isPressed('USD')).toBe(true)
    expect(isPressed('UAH')).toBe(false)
  })

  it('switching back to a category without one returns to the main currency', () => {
    renderDrawer({ expenseCategories: [FOOD, SERVER] })
    fireEvent.click(chip('c2'))

    fireEvent.click(chip('c1'))

    expect(isPressed('UAH')).toBe(true)
  })

  it('keeps a currency the user tapped first', () => {
    renderDrawer({ expenseCategories: [FOOD, SERVER] })
    fireEvent.click(screen.getByTestId('recurring-drawer-currency-EUR'))

    fireEvent.click(chip('c2'))

    expect(isPressed('EUR')).toBe(true)
    expect(isPressed('USD')).toBe(false)
  })

  it('saves the currency that followed the category', async () => {
    renderDrawer({ expenseCategories: [FOOD, SERVER] })
    setValue('recurring-drawer-amount', '20')
    fireEvent.click(chip('c2'))

    fireEvent.click(save())

    await waitFor(() => expect(addRecurring).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addRecurring).mock.calls[0][0]).toMatchObject({
      categoryId: 'c2',
      currency: 'USD',
      amount: 20,
    })
  })

  it('also follows the first category of the other kind after the kind switch', () => {
    renderDrawer({
      expenseCategories: [FOOD, SERVER],
      incomeCategories: [BONUS, GIFTS],
    })
    expect(isPressed('UAH')).toBe(true)

    fireEvent.click(screen.getByTestId('recurring-drawer-kind-income'))
    expect(isPressed('EUR')).toBe(true)

    fireEvent.click(screen.getByTestId('recurring-drawer-kind-expense'))
    expect(isPressed('UAH')).toBe(true)
  })

  it('keeps a tapped currency across the kind switch', () => {
    renderDrawer({
      expenseCategories: [FOOD, SERVER],
      incomeCategories: [BONUS, GIFTS],
    })
    fireEvent.click(screen.getByTestId('recurring-drawer-currency-USD'))

    fireEvent.click(screen.getByTestId('recurring-drawer-kind-income'))

    expect(isPressed('USD')).toBe(true)
    expect(isPressed('EUR')).toBe(false)
  })

  it('a new item falls back to the main currency prop', () => {
    renderDrawer({ mainCurrency: 'EUR' })

    expect(isPressed('EUR')).toBe(true)
    expect(isPressed('UAH')).toBe(false)
  })

  it('editing keeps the stored currency when the category changes', () => {
    renderEdit(
      { kind: 'expense', categoryId: 'c1', currency: 'EUR' },
      { expenseCategories: [FOOD, SERVER] },
    )
    expect(isPressed('EUR')).toBe(true)

    fireEvent.click(chip('c2'))

    expect(isPressed('EUR')).toBe(true)
  })
})

describe('RecurringDrawer: Paid by (Family)', () => {
  const familyValue = (extra: Partial<ActiveSpaceState> = {}): Partial<ActiveSpaceState> => ({
    spaceId: 'fam-1',
    family: FAMILY,
    directory: DIR,
    memberId: 'u-me',
    ...extra,
  })

  it('shows the select in add mode, defaulting to me, and saves the chosen payer through the Family db', async () => {
    renderDrawer({}, familyValue())

    const paidBy = select('paid-by-select')
    expect(paidBy.value).toBe('u-me')
    setValue('recurring-drawer-amount', '250')
    fireEvent.change(paidBy, { target: { value: 'u-olena' } })
    fireEvent.click(save())

    await waitFor(() => expect(fam.addRecurring).toHaveBeenCalledTimes(1))
    expect(fam.addRecurring.mock.calls[0][0]).toMatchObject({
      paidBy: 'u-olena',
      amount: 250,
    })
    expect(addRecurring).not.toHaveBeenCalled()
  })

  it('shows the select in edit mode with the stored payer and saves a change', async () => {
    renderEdit({ paidBy: 'u-olena' }, {}, familyValue())

    expect(select('paid-by-select').value).toBe('u-olena')
    fireEvent.change(select('paid-by-select'), { target: { value: 'u-me' } })
    fireEvent.click(save())

    await waitFor(() => expect(fam.updateRecurring).toHaveBeenCalledTimes(1))
    expect(fam.updateRecurring.mock.calls[0][0]).toBe('r1')
    expect(fam.updateRecurring.mock.calls[0][1]).toMatchObject({ paidBy: 'u-me' })
  })

  it('Personal has no select and the saved input has no paidBy key', async () => {
    renderDrawer({}, { spaceId: 'personal', family: FAMILY })

    expect(screen.queryByTestId('paid-by-select')).toBeNull()
    setValue('recurring-drawer-amount', '50')
    fireEvent.click(save())

    await waitFor(() => expect(addRecurring).toHaveBeenCalledTimes(1))
    expect('paidBy' in vi.mocked(addRecurring).mock.calls[0][0]).toBe(false)
  })
})

describe('RecurringDrawer: read-only space', () => {
  const READ_ONLY: Partial<ActiveSpaceState> = {
    spaceId: 'fam-1',
    family: { ...FAMILY, readOnly: true },
    directory: DIR,
    memberId: 'u-me',
    readOnly: true,
  }

  it('disables every field, the chips, the kind switch, the picker, Paid by, Save and Delete, but not Cancel', () => {
    renderEdit({}, {}, READ_ONLY)

    for (const id of [
      'recurring-drawer-kind-expense',
      'recurring-drawer-kind-income',
      'recurring-drawer-amount',
      'recurring-drawer-currency-UAH',
      'recurring-drawer-currency-USD',
      'recurring-drawer-currency-EUR',
      'recurring-drawer-category-ic1',
      'recurring-drawer-category-ic2',
      'recurring-drawer-description',
      'recurring-drawer-interval',
      'recurring-drawer-unit',
      'recurring-drawer-start',
      'recurring-drawer-end-type',
      'recurring-drawer-end-date',
      'recurring-drawer-mode',
      'paid-by-select',
      'recurring-drawer-save',
      'recurring-drawer-delete',
    ]) {
      const el = screen.getByTestId<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>(id)
      expect(el.disabled, id).toBe(true)
    }
    expect(button('recurring-drawer-cancel').disabled).toBe(false)
  })

  it('add mode is disabled too, and clicking Save saves nothing', async () => {
    renderDrawer({}, READ_ONLY)

    expect(save().disabled).toBe(true)
    expect(input('recurring-drawer-amount').disabled).toBe(true)
    expect(button('recurring-drawer-cancel').disabled).toBe(false)
    fireEvent.click(save())
    await Promise.resolve()
    expect(fam.addRecurring).not.toHaveBeenCalled()
    expect(addRecurring).not.toHaveBeenCalled()
  })

  it('a writable Family leaves them enabled', () => {
    renderEdit({}, {}, {
      spaceId: 'fam-1',
      family: FAMILY,
      directory: DIR,
      memberId: 'u-me',
    })

    expect(save().disabled).toBe(false)
    expect(button('recurring-drawer-delete').disabled).toBe(false)
    expect(input('recurring-drawer-amount').disabled).toBe(false)
  })
})
