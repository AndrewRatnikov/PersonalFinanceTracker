// CONTRACT_GAP: the exact error text of the save-failed toasts is built from
//   errorMessage(err), which the contract does not pin down; failures assert
//   that toast.error was called and that nothing else happened.
// CONTRACT_GAP: whether `add-entry-form` is still rendered in the no-categories
//   state is not specified; it is not asserted.
//
// AddEntryForm writes through useSpaceDb() at call time, so '@/lib/localDb' is
// mocked (personal = the module's own addExpense / addIncome, Family =
// spaceDb(id)). The category listbox may sit on a Radix Popover, so jsdom's
// missing ResizeObserver and scrollIntoView are stubbed. The Link of the income
// no-categories state is a plain anchor. The date tests fake only Date, so
// React Query and Radix timers keep working.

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
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

import type { Category, Currency } from '@/lib/domain'
import type { ExpenseDrawerInitial } from '@/lib/expenseDraft'
import type { SuggestionEntry } from '@/lib/suggestions'
import type { ActiveSpaceState } from '@/lib/spaces/switcher'
import { setLang, translate } from '@/i18n/core'
import { formatNumericDate } from '@/i18n/format'
import { addExpense, addIncome } from '@/lib/localDb'
import { SpaceSwitchProvider } from '@/lib/spaces/switcher'
import { AddEntryForm } from '@/components/index/AddEntryForm'

const fam = vi.hoisted(() => ({ addExpense: vi.fn(), addIncome: vi.fn() }))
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
  addExpense: vi.fn(),
  addIncome: vi.fn(),
  spaceDb: vi.fn(() => fam),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const EXPENSE_CATEGORIES: Array<Category> = [
  { id: 'c1', name: 'Food', icon: '🍔' },
  { id: 'c2', name: 'Coffee', icon: '☕' },
  { id: 'c3', name: 'Server Costs', icon: '🖥️', defaultCurrency: 'USD' },
]
const INCOME_CATEGORIES: Array<Category> = [
  { id: 'ic1', name: 'Salary', icon: '💼' },
  { id: 'ic2', name: 'Gifts', icon: '🎁' },
]
const ENTRIES: Array<SuggestionEntry> = [
  {
    description: 'Coffee',
    categoryId: 'c2',
    amount: 65,
    currency: 'EUR',
    createdAt: new Date().toISOString(),
  },
]
const FAMILY = { id: 'fam-1', name: 'Our home', role: 'owner' as const, readOnly: false }

const CURRENCY_BUTTONS = {
  UAH: 'add-entry-currency-UAH',
  USD: 'add-entry-currency-USD',
  EUR: 'add-entry-currency-EUR',
} as const

type FormProps = React.ComponentProps<typeof AddEntryForm>

function baseProps(overrides: Partial<FormProps> = {}): FormProps {
  const kind = overrides.kind ?? 'expense'
  return {
    kind,
    variant: 'sheet',
    categories: kind === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES,
    mainCurrency: 'UAH',
    entries: [],
    ...overrides,
  }
}

function renderForm(
  overrides: Partial<FormProps> = {},
  space?: Partial<ActiveSpaceState>,
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const onSaved = vi.fn()
  const tree = (props: FormProps) => {
    const form = <AddEntryForm onSaved={onSaved} {...props} />
    return (
      <QueryClientProvider client={client}>
        {space ? (
          <SpaceSwitchProvider value={{ switchTo, ...space }}>{form}</SpaceSwitchProvider>
        ) : (
          form
        )}
      </QueryClientProvider>
    )
  }
  const view = render(tree(baseProps(overrides)))
  return {
    client,
    invalidate,
    onSaved,
    rerenderWith: (next: Partial<FormProps>) => view.rerender(tree(baseProps(next))),
  }
}

const amountInput = () => screen.getByTestId<HTMLInputElement>('add-entry-amount')
const descriptionInput = () => screen.getByTestId<HTMLInputElement>('add-entry-description')
const dateInput = () => screen.getByTestId<HTMLInputElement>('add-entry-date')
const saveButton = () => screen.getByTestId<HTMLButtonElement>('add-entry-save')
const categoryTrigger = () => screen.getByTestId('add-entry-category')
const isPressed = (code: Currency) =>
  screen.getByTestId(CURRENCY_BUTTONS[code]).getAttribute('aria-pressed') === 'true'

function typeAmount(value: string) {
  fireEvent.change(amountInput(), { target: { value } })
}

function pickCategory(id: string) {
  fireEvent.click(categoryTrigger())
  const option = screen
    .getAllByTestId('add-entry-category-option')
    .find((o) => o.getAttribute('data-value') === id)
  if (!option) throw new Error(`no option ${id}`)
  fireEvent.click(option)
}

const flush = () => act(async () => {})

function follows(a: HTMLElement, b: HTMLElement) {
  return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
}

class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.clearAllMocks()
  setLang('en', { persist: false })
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  Element.prototype.scrollIntoView = vi.fn()
  const saved = {
    id: 'new',
    amount: 1,
    currency: 'UAH' as const,
    categoryId: 'c1',
    createdAt: '2026-12-04T10:00:00.000Z',
  }
  vi.mocked(addExpense).mockResolvedValue(saved)
  vi.mocked(addIncome).mockResolvedValue({ ...saved, categoryId: 'ic1' })
  fam.addExpense.mockResolvedValue(saved)
  fam.addIncome.mockResolvedValue({ ...saved, categoryId: 'ic1' })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('AddEntryForm: sheet fields', () => {
  it('starts with an empty number Amount, the first category, the main currency and Save disabled', () => {
    renderForm()

    expect(amountInput().type).toBe('number')
    expect(amountInput().value).toBe('')
    expect(categoryTrigger().textContent).toContain('Food')
    expect(isPressed('UAH')).toBe(true)
    expect(isPressed('USD')).toBe(false)
    expect(saveButton().disabled).toBe(true)
    expect(screen.getByTestId('add-entry-form').tagName).toBe('FORM')
  })

  it('focuses Amount in the sheet', () => {
    renderForm()

    expect(document.activeElement).toBe(amountInput())
  })

  it('has the fields in order: Amount, currency, category, description row, date row, Save', () => {
    renderForm()

    const order = [
      amountInput(),
      screen.getByTestId('add-entry-currency'),
      categoryTrigger(),
      screen.getByTestId('add-entry-description-toggle'),
      screen.getByTestId('add-entry-date-toggle'),
      saveButton(),
    ]
    for (let i = 0; i < order.length - 1; i++) {
      expect(follows(order[i], order[i + 1]), `field ${i}`).toBe(true)
    }
  })

  it('names the Save button after the kind', () => {
    renderForm()
    expect(saveButton().textContent).toContain(translate('en', 'dashboard.quickAdd.save'))
    cleanup()

    renderForm({ kind: 'income' })
    expect(saveButton().textContent).toContain(translate('en', 'income.save'))
    expect(saveButton().textContent).not.toContain(translate('en', 'dashboard.quickAdd.save'))
  })

  it('starts the description and the date collapsed', () => {
    renderForm()

    expect(screen.queryByTestId('add-entry-description')).toBeNull()
    expect(screen.queryByTestId('add-entry-date')).toBeNull()
    expect(screen.getByTestId('add-entry-description-toggle').textContent).toContain(
      translate('en', 'dashboard.addDescription'),
    )
    expect(screen.getByTestId('add-entry-date-toggle').textContent).toContain(
      translate('en', 'common.date'),
    )
  })

  it('shows today as numbers in the collapsed Date row', () => {
    renderForm()

    expect(screen.getByTestId('add-entry-date-value').textContent).toBe(
      formatNumericDate(dayjs().format('YYYY-MM-DD'), 'en'),
    )
  })

  it('writes the collapsed Date row in the UI language', () => {
    setLang('uk', { persist: false })

    renderForm()

    const today = dayjs().format('YYYY-MM-DD')
    expect(screen.getByTestId('add-entry-date-value').textContent).toBe(
      formatNumericDate(today, 'uk'),
    )
    expect(formatNumericDate(today, 'uk')).not.toBe(formatNumericDate(today, 'en'))
  })

  it('tapping the description row reveals a focused description input for good', () => {
    renderForm()

    fireEvent.click(screen.getByTestId('add-entry-description-toggle'))

    expect(screen.queryByTestId('add-entry-description-toggle')).toBeNull()
    expect(document.activeElement).toBe(descriptionInput())
    fireEvent.change(descriptionInput(), { target: { value: 'Lunch' } })
    expect(descriptionInput().value).toBe('Lunch')
    expect(descriptionInput().maxLength).toBe(120)
  })

  it('tapping the date row reveals a date input capped at today', () => {
    renderForm()

    fireEvent.click(screen.getByTestId('add-entry-date-toggle'))

    const today = dayjs().format('YYYY-MM-DD')
    expect(dateInput().type).toBe('date')
    expect(dateInput().max).toBe(today)
    expect(dateInput().value).toBe(today)
  })

  it('the description and date rows start collapsed again for a new instance', () => {
    renderForm()
    fireEvent.click(screen.getByTestId('add-entry-description-toggle'))
    fireEvent.click(screen.getByTestId('add-entry-date-toggle'))
    expect(screen.getByTestId('add-entry-description')).toBeTruthy()
    cleanup()

    renderForm()

    expect(screen.queryByTestId('add-entry-description')).toBeNull()
    expect(screen.queryByTestId('add-entry-date')).toBeNull()
  })
})

describe('AddEntryForm: card fields', () => {
  it('shows the description always and has no date row', () => {
    renderForm({ variant: 'card' })

    expect(descriptionInput()).toBeTruthy()
    expect(screen.queryByTestId('add-entry-description-toggle')).toBeNull()
    expect(screen.queryByTestId('add-entry-date-toggle')).toBeNull()
    expect(screen.queryByTestId('add-entry-date-value')).toBeNull()
    expect(screen.queryByTestId('add-entry-date')).toBeNull()
  })

  it('still has the amount, currency, category and Save', () => {
    renderForm({ variant: 'card' })

    expect(amountInput()).toBeTruthy()
    expect(screen.getByTestId('add-entry-currency')).toBeTruthy()
    expect(categoryTrigger().textContent).toContain('Food')
    expect(saveButton().disabled).toBe(true)
  })

  it('hands the Amount input to amountRef', () => {
    const ref = { current: null as HTMLInputElement | null }

    renderForm({ variant: 'card', amountRef: ref })

    expect(ref.current).toBe(amountInput())
  })
})

describe('AddEntryForm: Save rules', () => {
  it('is disabled for an empty, zero or negative amount and enabled for a positive one', () => {
    renderForm()

    typeAmount('0')
    expect(saveButton().disabled).toBe(true)
    typeAmount('-5')
    expect(saveButton().disabled).toBe(true)
    typeAmount('')
    expect(saveButton().disabled).toBe(true)
    typeAmount('0.01')
    expect(saveButton().disabled).toBe(false)
    typeAmount('250')
    expect(saveButton().disabled).toBe(false)
  })

  it('is disabled in a read-only space even with a valid amount', () => {
    renderForm({}, { readOnly: true })

    typeAmount('12')

    expect(saveButton().disabled).toBe(true)
  })

  it('is enabled in a space that is not read-only', () => {
    renderForm({}, { readOnly: false })

    typeAmount('12')

    expect(saveButton().disabled).toBe(false)
  })

  it('is disabled while the save is running', async () => {
    let finish: () => void = () => {}
    vi.mocked(addExpense).mockReturnValue(
      new Promise((resolve) => {
        finish = () =>
          resolve({
            id: 'x',
            amount: 12,
            currency: 'UAH',
            categoryId: 'c1',
            createdAt: '2026-12-04T10:00:00.000Z',
          })
      }),
    )
    renderForm()
    typeAmount('12')

    fireEvent.click(saveButton())

    await waitFor(() => expect(saveButton().disabled).toBe(true))
    expect(addExpense).toHaveBeenCalledTimes(1)
    await act(async () => {
      finish()
    })
  })

  it('is disabled for a date after today', () => {
    renderForm()
    typeAmount('12')
    fireEvent.click(screen.getByTestId('add-entry-date-toggle'))
    expect(saveButton().disabled).toBe(false)

    fireEvent.change(dateInput(), {
      target: { value: dayjs().add(2, 'day').format('YYYY-MM-DD') },
    })

    expect(saveButton().disabled).toBe(true)
  })

  it('does not save when submitted with an invalid amount', async () => {
    renderForm()
    typeAmount('0')

    fireEvent.submit(screen.getByTestId('add-entry-form'))
    await flush()

    expect(addExpense).not.toHaveBeenCalled()
  })
})

describe('AddEntryForm: saving an expense', () => {
  it('sends amount, currency and category, with no createdAt and no paidBy', async () => {
    renderForm()
    typeAmount('12.5')

    fireEvent.click(saveButton())

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    const data = vi.mocked(addExpense).mock.calls[0][0]
    expect(data).toMatchObject({ amount: 12.5, currency: 'UAH', categoryId: 'c1' })
    expect(data.createdAt).toBeUndefined()
    expect('paidBy' in data).toBe(false)
    expect(addIncome).not.toHaveBeenCalled()
  })

  it('sends what was chosen: category, currency and description', async () => {
    renderForm()
    typeAmount('40')
    pickCategory('c2')
    fireEvent.click(screen.getByTestId(CURRENCY_BUTTONS.USD))
    fireEvent.click(screen.getByTestId('add-entry-description-toggle'))
    fireEvent.change(descriptionInput(), { target: { value: 'Latte' } })

    fireEvent.click(saveButton())

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addExpense).mock.calls[0][0]).toMatchObject({
      amount: 40,
      currency: 'USD',
      categoryId: 'c2',
      description: 'Latte',
    })
  })

  it('a second entry with other values sends other values', async () => {
    renderForm()
    typeAmount('7')
    fireEvent.click(saveButton())
    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(saveButton().disabled).toBe(false))

    typeAmount('9')
    pickCategory('c2')
    fireEvent.click(saveButton())

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(2))
    expect(vi.mocked(addExpense).mock.calls[0][0]).toMatchObject({ amount: 7, categoryId: 'c1' })
    expect(vi.mocked(addExpense).mock.calls[1][0]).toMatchObject({ amount: 9, categoryId: 'c2' })
  })

  it('on success: toast, refresh of expenses and analytics, and onSaved', async () => {
    const { invalidate, onSaved } = renderForm()
    typeAmount('12')

    fireEvent.click(saveButton())

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(vi.mocked(toast.success).mock.calls[0][0]).toBe(
      translate('en', 'toasts.expenseSaved'),
    )
    const keys = invalidate.mock.calls.map((c) => c[0]?.queryKey)
    expect(keys).toContainEqual(['expenses'])
    expect(keys).toContainEqual(['analytics'])
    expect(keys).not.toContainEqual(['income'])
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('on failure: keeps every value, shows the error toast and does not call onSaved', async () => {
    vi.mocked(addExpense).mockRejectedValue(new Error('disk full'))
    const { invalidate, onSaved } = renderForm()
    typeAmount('33')
    pickCategory('c2')
    fireEvent.click(screen.getByTestId('add-entry-description-toggle'))
    fireEvent.change(descriptionInput(), { target: { value: 'Latte' } })

    fireEvent.click(saveButton())

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    await flush()
    expect(amountInput().value).toBe('33')
    expect(descriptionInput().value).toBe('Latte')
    expect(categoryTrigger().textContent).toContain('Coffee')
    expect(onSaved).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
    expect(invalidate).not.toHaveBeenCalled()
  })
})

describe('AddEntryForm: the picked date (sheet)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 4, 15, 42, 10))
  })

  it('an earlier day is saved with that day and the current local time of day', async () => {
    renderForm()
    typeAmount('12')
    fireEvent.click(screen.getByTestId('add-entry-date-toggle'))
    fireEvent.change(dateInput(), { target: { value: '2026-12-03' } })

    fireEvent.click(saveButton())

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    const createdAt = vi.mocked(addExpense).mock.calls[0][0].createdAt
    expect(createdAt).toBe(new Date(2026, 11, 3, 15, 42, 10).toISOString())
  })

  it('another day gives another createdAt', async () => {
    renderForm()
    typeAmount('12')
    fireEvent.click(screen.getByTestId('add-entry-date-toggle'))
    fireEvent.change(dateInput(), { target: { value: '2026-11-20' } })

    fireEvent.click(saveButton())

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addExpense).mock.calls[0][0].createdAt).toBe(
      new Date(2026, 10, 20, 15, 42, 10).toISOString(),
    )
  })

  it('today, also when picked back, sends no createdAt', async () => {
    renderForm()
    typeAmount('12')
    fireEvent.click(screen.getByTestId('add-entry-date-toggle'))
    fireEvent.change(dateInput(), { target: { value: '2026-12-03' } })
    fireEvent.change(dateInput(), { target: { value: '2026-12-04' } })

    fireEvent.click(saveButton())

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addExpense).mock.calls[0][0].createdAt).toBeUndefined()
  })

  it('the collapsed row shows the picked day as numbers', () => {
    renderForm()

    fireEvent.click(screen.getByTestId('add-entry-date-toggle'))
    fireEvent.change(dateInput(), { target: { value: '2026-12-03' } })

    expect(screen.getByTestId('add-entry-date-value').textContent).toBe(
      formatNumericDate('2026-12-03', 'en'),
    )
  })

  it('a card entry never sends createdAt: it is dated at save time', async () => {
    renderForm({ variant: 'card' })
    typeAmount('12')

    fireEvent.click(saveButton())

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addExpense).mock.calls[0][0].createdAt).toBeUndefined()
  })
})

describe('AddEntryForm: saving income', () => {
  it('sends category, amount and currency through addIncome only', async () => {
    renderForm({ kind: 'income' })
    typeAmount('5000')
    pickCategory('ic2')

    fireEvent.click(saveButton())

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    const data = vi.mocked(addIncome).mock.calls[0][0]
    expect(data).toMatchObject({ amount: 5000, currency: 'UAH', categoryId: 'ic2' })
    expect(data.createdAt).toBeUndefined()
    expect('paidBy' in data).toBe(false)
    expect(addExpense).not.toHaveBeenCalled()
  })

  it('lists the income categories, not the expense ones', () => {
    renderForm({ kind: 'income' })

    expect(categoryTrigger().textContent).toContain('Salary')
    fireEvent.click(categoryTrigger())
    expect(
      screen.getAllByTestId('add-entry-category-option').map((o) => o.getAttribute('data-value')),
    ).toEqual(['ic1', 'ic2'])
  })

  it('on success: income toast, refresh of income and analytics, onSaved', async () => {
    const { invalidate, onSaved } = renderForm({ kind: 'income' })
    typeAmount('100')

    fireEvent.click(saveButton())

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(vi.mocked(toast.success).mock.calls[0][0]).toBe(translate('en', 'toasts.incomeSaved'))
    const keys = invalidate.mock.calls.map((c) => c[0]?.queryKey)
    expect(keys).toContainEqual(['income'])
    expect(keys).toContainEqual(['analytics'])
    expect(keys).not.toContainEqual(['expenses'])
  })

  it('on failure: keeps the values and shows the error toast', async () => {
    vi.mocked(addIncome).mockRejectedValue(new Error('disk full'))
    const { onSaved } = renderForm({ kind: 'income' })
    typeAmount('100')

    fireEvent.click(saveButton())

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    await flush()
    expect(amountInput().value).toBe('100')
    expect(onSaved).not.toHaveBeenCalled()
  })
})

describe('AddEntryForm: the card after a save', () => {
  it('clears Amount and Description and keeps the category', async () => {
    renderForm({ variant: 'card' })
    typeAmount('12')
    pickCategory('c2')
    fireEvent.change(descriptionInput(), { target: { value: 'Latte' } })

    fireEvent.click(saveButton())

    await waitFor(() => expect(amountInput().value).toBe(''))
    expect(descriptionInput().value).toBe('')
    expect(categoryTrigger().textContent).toContain('Coffee')
    expect(saveButton().disabled).toBe(true)
  })

  it('can save a second entry straight away', async () => {
    renderForm({ variant: 'card' })
    typeAmount('12')
    fireEvent.click(saveButton())
    await waitFor(() => expect(amountInput().value).toBe(''))

    typeAmount('13')
    fireEvent.click(saveButton())

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(2))
    expect(vi.mocked(addExpense).mock.calls[1][0]).toMatchObject({ amount: 13 })
  })

  it('keeps the values when the save fails', async () => {
    vi.mocked(addExpense).mockRejectedValue(new Error('nope'))
    renderForm({ variant: 'card' })
    typeAmount('12')
    fireEvent.change(descriptionInput(), { target: { value: 'Latte' } })

    fireEvent.click(saveButton())

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    await flush()
    expect(amountInput().value).toBe('12')
    expect(descriptionInput().value).toBe('Latte')
  })
})

describe('AddEntryForm: category default currency', () => {
  it('starts with the default currency of the first category', () => {
    renderForm({ categories: [EXPENSE_CATEGORIES[2], EXPENSE_CATEGORIES[0]] })

    expect(isPressed('USD')).toBe(true)
    expect(isPressed('UAH')).toBe(false)
  })

  it('follows the picked category until a currency is chosen', () => {
    renderForm()

    pickCategory('c3')
    expect(isPressed('USD')).toBe(true)

    pickCategory('c1')
    expect(isPressed('UAH')).toBe(true)
    expect(isPressed('USD')).toBe(false)
  })

  it('keeps a currency the user tapped when the category changes', () => {
    renderForm()
    fireEvent.click(screen.getByTestId(CURRENCY_BUTTONS.EUR))

    pickCategory('c3')

    expect(isPressed('EUR')).toBe(true)
    expect(isPressed('USD')).toBe(false)
  })

  it('submits the category default currency', async () => {
    renderForm()
    pickCategory('c3')
    typeAmount('100')

    fireEvent.click(saveButton())

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addExpense).mock.calls[0][0]).toMatchObject({
      categoryId: 'c3',
      currency: 'USD',
    })
  })

  it('uses the main currency passed in', () => {
    renderForm({ mainCurrency: 'EUR' })

    expect(isPressed('EUR')).toBe(true)
    expect(isPressed('UAH')).toBe(false)
  })
})

describe('AddEntryForm: description suggestions', () => {
  it('a pick fills description, category and currency, but never the amount', () => {
    renderForm({ variant: 'card', entries: ENTRIES })
    fireEvent.focus(descriptionInput())

    fireEvent.click(screen.getByTestId('add-entry-suggestion'))

    expect(descriptionInput().value).toBe('Coffee')
    expect(categoryTrigger().textContent).toContain('Coffee')
    expect(isPressed('EUR')).toBe(true)
    expect(amountInput().value).toBe('')
  })

  it('the hint chip also fills the amount', () => {
    renderForm({ variant: 'card', entries: ENTRIES })
    fireEvent.focus(descriptionInput())

    fireEvent.click(screen.getByTestId('add-entry-suggestion-amount'))

    expect(amountInput().value).toBe('65')
    expect(descriptionInput().value).toBe('Coffee')
  })

  it('keeps a category the user changed, but still sets the untouched currency', () => {
    renderForm({ variant: 'card', entries: ENTRIES })
    pickCategory('c3')
    pickCategory('c1')
    fireEvent.focus(descriptionInput())

    fireEvent.click(screen.getByTestId('add-entry-suggestion'))

    expect(categoryTrigger().textContent).toContain('Food')
    expect(isPressed('EUR')).toBe(true)
  })

  it('keeps a currency the user tapped, but still sets the untouched category', () => {
    renderForm({ variant: 'card', entries: ENTRIES })
    fireEvent.click(screen.getByTestId(CURRENCY_BUTTONS.USD))
    fireEvent.focus(descriptionInput())

    fireEvent.click(screen.getByTestId('add-entry-suggestion'))

    expect(isPressed('USD')).toBe(true)
    expect(isPressed('EUR')).toBe(false)
    expect(categoryTrigger().textContent).toContain('Coffee')
  })

  it('works in the sheet once the description row is open, and saves what the pick filled in', async () => {
    renderForm({ entries: ENTRIES })
    fireEvent.click(screen.getByTestId('add-entry-description-toggle'))
    fireEvent.focus(descriptionInput())
    fireEvent.click(screen.getByTestId('add-entry-suggestion'))
    typeAmount('30')

    fireEvent.click(saveButton())

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addExpense).mock.calls[0][0]).toMatchObject({
      amount: 30,
      currency: 'EUR',
      categoryId: 'c2',
      description: 'Coffee',
    })
  })
})

describe('AddEntryForm: initial prefill (Repeat last chip)', () => {
  const initial: ExpenseDrawerInitial = {
    categoryId: 'c2',
    amount: '45',
    currency: 'USD',
    description: 'Dinner',
  }

  it('fills category, amount and currency, and opens the description row', () => {
    renderForm({ initial })

    expect(amountInput().value).toBe('45')
    expect(categoryTrigger().textContent).toContain('Coffee')
    expect(isPressed('USD')).toBe(true)
    expect(screen.queryByTestId('add-entry-description-toggle')).toBeNull()
    expect(descriptionInput().value).toBe('Dinner')
    expect(saveButton().disabled).toBe(false)
  })

  it('leaves the description row collapsed when there is no description', () => {
    renderForm({ initial: { categoryId: 'c2', amount: '45', currency: 'USD' } })

    expect(screen.getByTestId('add-entry-description-toggle')).toBeTruthy()
    expect(screen.queryByTestId('add-entry-description')).toBeNull()
  })

  it('treats the prefilled currency as chosen: a later category does not change it', () => {
    renderForm({ initial: { ...initial, currency: 'EUR' } })

    pickCategory('c3')
    expect(isPressed('EUR')).toBe(true)
    expect(isPressed('USD')).toBe(false)

    pickCategory('c1')
    expect(isPressed('EUR')).toBe(true)
    expect(isPressed('UAH')).toBe(false)
  })

  it('saves the prefilled values', async () => {
    renderForm({ initial })

    fireEvent.click(saveButton())

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addExpense).mock.calls[0][0]).toMatchObject({
      amount: 45,
      currency: 'USD',
      categoryId: 'c2',
      description: 'Dinner',
    })
  })
})

describe('AddEntryForm: changing the kind on the same instance', () => {
  it('keeps the amount, resets the category to the first of the new list', () => {
    const { rerenderWith } = renderForm({ variant: 'card' })
    typeAmount('30')
    pickCategory('c2')
    expect(categoryTrigger().textContent).toContain('Coffee')

    rerenderWith({ variant: 'card', kind: 'income' })

    expect(amountInput().value).toBe('30')
    expect(categoryTrigger().textContent).toContain('Salary')
    expect(saveButton().textContent).toContain(translate('en', 'income.save'))

    rerenderWith({ variant: 'card', kind: 'expense' })
    expect(amountInput().value).toBe('30')
    expect(categoryTrigger().textContent).toContain('Food')
  })

  it('clears a suggested currency', () => {
    const { rerenderWith } = renderForm({ variant: 'card', entries: ENTRIES })
    fireEvent.focus(descriptionInput())
    fireEvent.click(screen.getByTestId('add-entry-suggestion'))
    expect(isPressed('EUR')).toBe(true)

    rerenderWith({ variant: 'card', kind: 'income', entries: [] })

    expect(isPressed('UAH')).toBe(true)
    expect(isPressed('EUR')).toBe(false)
  })

  it('saves to the store of the new kind', async () => {
    const { rerenderWith } = renderForm({ variant: 'card' })
    typeAmount('30')
    rerenderWith({ variant: 'card', kind: 'income' })

    fireEvent.click(saveButton())

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addIncome).mock.calls[0][0]).toMatchObject({
      amount: 30,
      categoryId: 'ic1',
    })
    expect(addExpense).not.toHaveBeenCalled()
  })
})

describe('AddEntryForm: no categories', () => {
  it('expense: shows the existing text instead of the fields', () => {
    renderForm({ categories: [] })

    expect(screen.getByTestId('add-entry-no-categories').textContent).toContain(
      translate('en', 'dashboard.quickAdd.noCategories'),
    )
    expect(screen.queryByTestId('add-entry-amount')).toBeNull()
    expect(screen.queryByTestId('add-entry-category')).toBeNull()
    expect(screen.queryByTestId('add-entry-save')).toBeNull()
    expect(screen.queryByTestId('add-entry-no-income-categories')).toBeNull()
  })

  it('income: shows a link to the categories settings instead of the fields', () => {
    renderForm({ kind: 'income', categories: [] })

    const link = screen.getByTestId('add-entry-no-income-categories')
    expect(link.getAttribute('href')).toBe('/settings?tab=categories')
    expect(link.textContent).toContain(translate('en', 'income.noCategoriesLink'))
    expect(screen.queryByTestId('add-entry-amount')).toBeNull()
    expect(screen.queryByTestId('add-entry-category')).toBeNull()
    expect(screen.queryByTestId('add-entry-save')).toBeNull()
    expect(screen.queryByTestId('add-entry-no-categories')).toBeNull()
  })

  it('shows the Family cue above the text', () => {
    renderForm(
      { categories: [] },
      { spaceId: 'fam-1', family: FAMILY, memberId: 'u-me' },
    )

    expect(screen.getByTestId('add-entry-space-cue')).toBeTruthy()
    expect(screen.getByTestId('add-entry-no-categories')).toBeTruthy()
  })

  it('shows the fields again once a category exists', () => {
    const { rerenderWith } = renderForm({ categories: [] })
    expect(screen.queryByTestId('add-entry-save')).toBeNull()

    rerenderWith({ categories: EXPENSE_CATEGORIES })

    expect(saveButton()).toBeTruthy()
    expect(screen.queryByTestId('add-entry-no-categories')).toBeNull()
  })
})

describe('AddEntryForm: Family', () => {
  const family = { spaceId: 'fam-1', family: FAMILY, memberId: 'u-me' }

  it('shows "Adding to <name>" above the Amount', () => {
    renderForm({}, family)

    const cue = screen.getByTestId('add-entry-space-cue')
    expect(cue.textContent).toBe(translate('en', 'space.adding', { name: 'Our home' }))
    expect(follows(cue, amountInput())).toBe(true)
  })

  it('shows no cue in Personal', () => {
    renderForm({}, { spaceId: 'personal', family: null })

    expect(screen.queryByTestId('add-entry-space-cue')).toBeNull()
  })

  it('saves into the Family store without paidBy', async () => {
    renderForm({}, family)
    typeAmount('42')

    fireEvent.click(saveButton())

    await waitFor(() => expect(fam.addExpense).toHaveBeenCalledTimes(1))
    const data = fam.addExpense.mock.calls[0][0] as Record<string, unknown>
    expect(data).toMatchObject({ amount: 42, categoryId: 'c1' })
    expect('paidBy' in data).toBe(false)
    expect(addExpense).not.toHaveBeenCalled()
  })
})
