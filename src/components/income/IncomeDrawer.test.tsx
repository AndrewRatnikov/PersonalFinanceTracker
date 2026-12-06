// No CONTRACT_GAPs: IncomeDrawer props, testids and save behaviour are specified
// in the Interface Contract (component: IncomeDrawer) and plan section 3. The
// behaviours of the removed AddIncomeForm (currency default, suggestions,
// repeat, received by, no-categories link) are tested here for the drawer.
//
// The category chips and the currency buttons are plain buttons, so fireEvent
// works. The Received by select is a native select. The Link to Settings is a
// plain anchor (no router mounted).

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

import type { Category, IncomeEntry } from '@/lib/domain'
import type { IncomeDrawerProps } from '@/components/income/IncomeDrawer'
import type { ActiveSpaceState } from '@/lib/spaces/switcher'
import { setLang, translate } from '@/i18n/core'
import { buildMemberDirectory } from '@/lib/memberStats'
import { SpaceSwitchProvider } from '@/lib/spaces/switcher'
import { IncomeDrawer } from '@/components/income/IncomeDrawer'
import { addIncome, addRepeatingIncome, spaceDb } from '@/lib/localDb'

const fam = vi.hoisted(() => ({
  addIncome: vi.fn(),
  addRepeatingIncome: vi.fn(),
  updateIncome: vi.fn(),
}))

vi.mock('@/lib/localDb', () => ({
  addIncome: vi.fn(),
  addRepeatingIncome: vi.fn(),
  updateIncome: vi.fn(),
  spaceDb: vi.fn(() => fam),
}))
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    search,
    children,
    ...rest
  }: {
    to: string
    search?: { tab?: string }
    children?: ReactNode
  }) => (
    <a href={`${to}?tab=${search?.tab}`} {...rest}>
      {children}
    </a>
  ),
}))

const SALARY_USD: Category = { id: 'ic1', name: 'Salary', icon: '💼', defaultCurrency: 'USD' }
const GIFTS: Category = { id: 'ic2', name: 'Gifts', icon: '🎁' }
const BONUS_EUR: Category = { id: 'ic3', name: 'Bonus', icon: '🎉', defaultCurrency: 'EUR' }
const PLAIN: Category = { id: 'ic1', name: 'Salary', icon: '💼' }

const ENTRIES: Array<IncomeEntry> = [
  {
    id: 'old1',
    categoryId: 'ic2',
    amount: 500,
    currency: 'EUR',
    description: 'Birthday',
    createdAt: new Date().toISOString(),
  },
]

const SAVED: IncomeEntry = {
  id: 'i1',
  categoryId: 'ic1',
  amount: 1,
  currency: 'UAH',
  createdAt: '2026-01-01T00:00:00.000Z',
}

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

let client: QueryClient

function renderDrawer(
  props: Partial<IncomeDrawerProps> = {},
  space: Partial<ActiveSpaceState> | null = null,
) {
  const { onOpenChange = vi.fn<(open: boolean) => void>(), ...rest } = props
  const ui = (
    <IncomeDrawer
      mode="add"
      open
      onOpenChange={onOpenChange}
      categories={[PLAIN, GIFTS]}
      mainCurrency="UAH"
      entries={[]}
      {...rest}
    />
  )
  render(
    <QueryClientProvider client={client}>
      {space === null ? ui : <SpaceSwitchProvider value={{ switchTo, ...space }}>{ui}</SpaceSwitchProvider>}
    </QueryClientProvider>,
  )
  return { onOpenChange }
}

const amountInput = () => screen.getByTestId<HTMLInputElement>('income-drawer-amount')
const descriptionInput = () => screen.getByTestId<HTMLInputElement>('income-drawer-description')
const repeatSelect = () => screen.getByTestId<HTMLSelectElement>('income-drawer-repeat')
const chip = (id: string) => screen.getByTestId(`income-drawer-category-${id}`)
const isChecked = (id: string) => chip(id).getAttribute('aria-checked') === 'true'
const isPressed = (code: string) =>
  screen.getByTestId(`income-drawer-currency-${code}`).getAttribute('aria-pressed') === 'true'
const save = () => screen.getByTestId<HTMLButtonElement>('income-drawer-save')

function setAmount(value: string) {
  fireEvent.change(amountInput(), { target: { value } })
}

function invalidatedKeys(spy: { mock: { calls: Array<Array<unknown>> } }) {
  return spy.mock.calls.map((c) => (c[0] as { queryKey?: unknown } | undefined)?.queryKey)
}

beforeEach(() => {
  vi.resetAllMocks()
  setLang('en', { persist: false })
  vi.mocked(spaceDb).mockReturnValue(fam as never)
  vi.mocked(addIncome).mockResolvedValue(SAVED)
  vi.mocked(addRepeatingIncome).mockResolvedValue({ ...SAVED, recurringId: 'r1' })
  fam.addIncome.mockResolvedValue(SAVED)
  fam.addRepeatingIncome.mockResolvedValue(SAVED)
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
})

afterEach(() => {
  setLang('en', { persist: false })
})

describe('IncomeDrawer: shell (add mode)', () => {
  it('renders nothing when closed', () => {
    renderDrawer({ open: false })

    expect(screen.queryByTestId('income-drawer')).toBeNull()
  })

  it('opens in add mode with the add title', () => {
    renderDrawer()

    expect(screen.getByTestId('income-drawer').getAttribute('data-mode')).toBe('add')
    expect(screen.getByTestId('income-drawer-title').textContent).toBe(
      translate('en', 'income.addTitle'),
    )
  })

  it('has the income fields, Repeat, Save and Cancel, and no date field', () => {
    renderDrawer()

    for (const id of [
      'income-drawer-amount',
      'income-drawer-currency',
      'income-drawer-category-group',
      'income-drawer-description',
      'income-drawer-repeat',
      'income-drawer-save',
      'income-drawer-cancel',
    ]) {
      expect(screen.getByTestId(id), id).toBeTruthy()
    }
    expect(document.querySelector('input[type="date"]')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull()
  })

  it('the old inline form ids are gone', () => {
    renderDrawer()

    for (const id of [
      'add-income-form',
      'income-form-amount',
      'income-form-submit',
      'income-repeat',
    ]) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
  })

  it('Cancel closes the drawer', () => {
    const { onOpenChange } = renderDrawer()

    fireEvent.click(screen.getByTestId('income-drawer-cancel'))

    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})

describe('IncomeDrawer: category chips', () => {
  it('renders one radio chip per category and checks the first by default', () => {
    renderDrawer({ categories: [PLAIN, GIFTS] })

    expect(screen.getByTestId('income-drawer-category-group').getAttribute('role')).toBe(
      'radiogroup',
    )
    expect(chip('ic1').getAttribute('role')).toBe('radio')
    expect(isChecked('ic1')).toBe(true)
    expect(isChecked('ic2')).toBe(false)
  })

  it('the first category of a different list is the default', () => {
    renderDrawer({ categories: [GIFTS, PLAIN] })

    expect(isChecked('ic2')).toBe(true)
    expect(isChecked('ic1')).toBe(false)
  })

  it('clicking a chip moves the check', () => {
    renderDrawer({ categories: [PLAIN, GIFTS] })

    fireEvent.click(chip('ic2'))

    expect(isChecked('ic2')).toBe(true)
    expect(isChecked('ic1')).toBe(false)
  })

  it('picks the first category when the list arrives after the first render', () => {
    const onOpenChange = vi.fn()
    const view = render(
      <QueryClientProvider client={client}>
        <IncomeDrawer
          mode="add"
          open
          onOpenChange={onOpenChange}
          categories={[]}
          mainCurrency="UAH"
          entries={[]}
        />
      </QueryClientProvider>,
    )
    view.rerender(
      <QueryClientProvider client={client}>
        <IncomeDrawer
          mode="add"
          open
          onOpenChange={onOpenChange}
          categories={[GIFTS, PLAIN]}
          mainCurrency="UAH"
          entries={[]}
        />
      </QueryClientProvider>,
    )

    expect(isChecked('ic2')).toBe(true)
  })
})

describe('IncomeDrawer: category default currency', () => {
  it('starts with the default currency of the first category', () => {
    renderDrawer({ categories: [SALARY_USD, GIFTS] })

    expect(isPressed('USD')).toBe(true)
    expect(isPressed('UAH')).toBe(false)
  })

  it('a different first category gives a different currency', () => {
    renderDrawer({ categories: [BONUS_EUR, GIFTS] })

    expect(isPressed('EUR')).toBe(true)
    expect(isPressed('USD')).toBe(false)
  })

  it('falls back to the main currency when the category has none', () => {
    renderDrawer({ categories: [GIFTS, SALARY_USD] })

    expect(isPressed('UAH')).toBe(true)
  })

  it('follows a category change until the user taps a currency', () => {
    renderDrawer({ categories: [SALARY_USD, GIFTS, BONUS_EUR] })
    expect(isPressed('USD')).toBe(true)

    fireEvent.click(chip('ic3'))
    expect(isPressed('EUR')).toBe(true)

    fireEvent.click(screen.getByTestId('income-drawer-currency-UAH'))
    fireEvent.click(chip('ic1'))
    expect(isPressed('UAH')).toBe(true)
    expect(isPressed('USD')).toBe(false)
  })
})

describe('IncomeDrawer: saving a new entry', () => {
  it('submits { categoryId, amount, currency, description } without a createdAt', async () => {
    const { onOpenChange } = renderDrawer()
    setAmount('100')
    fireEvent.change(descriptionInput(), { target: { value: 'March' } })

    fireEvent.click(save())

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    const input = vi.mocked(addIncome).mock.calls[0][0]
    expect(input).toEqual({ categoryId: 'ic1', amount: 100, currency: 'UAH', description: 'March' })
    expect(input).not.toHaveProperty('createdAt')
    expect(input).not.toHaveProperty('source')
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(toast.success).toHaveBeenCalledWith(translate('en', 'toasts.incomeSaved'))
    expect(addRepeatingIncome).not.toHaveBeenCalled()
  })

  it('parses a comma amount and uses the chosen category and currency', async () => {
    renderDrawer({ categories: [PLAIN, GIFTS] })
    setAmount('42,5')
    fireEvent.click(chip('ic2'))
    fireEvent.click(screen.getByTestId('income-drawer-currency-EUR'))

    fireEvent.click(save())

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addIncome).mock.calls[0][0]).toEqual({
      categoryId: 'ic2',
      amount: 42.5,
      currency: 'EUR',
    })
  })

  it('submits the category default currency', async () => {
    renderDrawer({ categories: [SALARY_USD, GIFTS] })
    setAmount('1000')

    fireEvent.click(save())

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addIncome).mock.calls[0][0]).toMatchObject({
      categoryId: 'ic1',
      amount: 1000,
      currency: 'USD',
    })
  })

  it('trims the description and leaves it out when blank', async () => {
    renderDrawer()
    setAmount('5')
    fireEvent.change(descriptionInput(), { target: { value: '   ' } })

    fireEvent.click(save())

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addIncome).mock.calls[0][0].description).toBeUndefined()
  })

  it('invalidates the income and analytics queries, not recurring', async () => {
    const spy = vi.spyOn(client, 'invalidateQueries')
    renderDrawer()
    setAmount('100')

    fireEvent.click(save())

    await waitFor(() => expect(addIncome).toHaveBeenCalled())
    await waitFor(() => expect(toast.success).toHaveBeenCalled())
    expect(invalidatedKeys(spy)).toContainEqual(['income'])
    expect(invalidatedKeys(spy)).toContainEqual(['analytics'])
    expect(invalidatedKeys(spy)).not.toContainEqual(['recurring'])
  })

  it('does not save an invalid amount and shows the amount error', async () => {
    renderDrawer()
    setAmount('0')

    fireEvent.click(save())

    expect((await screen.findByTestId('income-drawer-error-amount')).textContent).not.toBe('')
    expect(addIncome).not.toHaveBeenCalled()
  })

  it('does not save an empty amount', () => {
    renderDrawer()

    fireEvent.click(save())

    expect(addIncome).not.toHaveBeenCalled()
    expect(screen.getByTestId('income-drawer-error-amount')).toBeTruthy()
  })

  it('a failed save toasts the error, keeps the drawer open and the input', async () => {
    vi.mocked(addIncome).mockRejectedValue(new Error('disk full'))
    const { onOpenChange } = renderDrawer()
    setAmount('100')

    fireEvent.click(save())

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(String(vi.mocked(toast.error).mock.calls[0][0])).toContain('disk full')
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(amountInput().value).toBe('100')
  })

  it('a double click saves once', async () => {
    renderDrawer()
    setAmount('100')

    fireEvent.click(save())
    fireEvent.click(save())

    await waitFor(() => expect(addIncome).toHaveBeenCalled())
    expect(addIncome).toHaveBeenCalledTimes(1)
  })
})

describe('IncomeDrawer: Repeat', () => {
  it('defaults to "none" and offers none, week, month, year', () => {
    renderDrawer()

    expect(repeatSelect().value).toBe('none')
    expect(Array.from(repeatSelect().options).map((o) => o.value)).toEqual([
      'none',
      'week',
      'month',
      'year',
    ])
  })

  it.each(['week', 'month', 'year'] as const)(
    'with "%s" it calls addRepeatingIncome(data, unit) and not addIncome',
    async (unit) => {
      const { onOpenChange } = renderDrawer()
      fireEvent.change(repeatSelect(), { target: { value: unit } })
      setAmount('250.5')
      fireEvent.change(descriptionInput(), { target: { value: 'Paycheck' } })

      fireEvent.click(save())

      await waitFor(() => expect(addRepeatingIncome).toHaveBeenCalledTimes(1))
      expect(vi.mocked(addRepeatingIncome).mock.calls[0][0]).toEqual({
        categoryId: 'ic1',
        amount: 250.5,
        currency: 'UAH',
        description: 'Paycheck',
      })
      expect(vi.mocked(addRepeatingIncome).mock.calls[0][1]).toBe(unit)
      expect(addIncome).not.toHaveBeenCalled()
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    },
  )

  it('a repeat save also invalidates the recurring query', async () => {
    const spy = vi.spyOn(client, 'invalidateQueries')
    renderDrawer()
    fireEvent.change(repeatSelect(), { target: { value: 'month' } })
    setAmount('100')

    fireEvent.click(save())

    await waitFor(() => expect(addRepeatingIncome).toHaveBeenCalled())
    await waitFor(() => expect(invalidatedKeys(spy)).toContainEqual(['recurring']))
  })

  it('a failed repeat save keeps the drawer open and the chosen repeat', async () => {
    vi.mocked(addRepeatingIncome).mockRejectedValue(new Error('disk full'))
    const { onOpenChange } = renderDrawer()
    fireEvent.change(repeatSelect(), { target: { value: 'year' } })
    setAmount('100')

    fireEvent.click(save())

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(repeatSelect().value).toBe('year')
    expect(onOpenChange).not.toHaveBeenCalled()
  })
})

describe('IncomeDrawer: description suggestions', () => {
  const open = () => fireEvent.focus(descriptionInput())

  it('keeps the field as a combobox and shows no list without entries', () => {
    renderDrawer({ categories: [SALARY_USD, GIFTS] })

    open()

    expect(descriptionInput().getAttribute('role')).toBe('combobox')
    expect(screen.queryByTestId('income-drawer-suggestions')).toBeNull()
  })

  it('lists suggestions on focus with the amount hint', () => {
    renderDrawer({ categories: [SALARY_USD, GIFTS], entries: ENTRIES })

    open()

    expect(screen.getByTestId('income-drawer-suggestions').getAttribute('role')).toBe('listbox')
    expect(screen.getAllByTestId('income-drawer-suggestion')).toHaveLength(1)
    expect(screen.getByTestId('income-drawer-suggestion-amount').textContent).toBe(
      'last: 500 EUR',
    )
  })

  it('a pick fills the description, switches category and currency, and leaves the amount', () => {
    renderDrawer({ categories: [SALARY_USD, GIFTS], entries: ENTRIES })
    expect(isChecked('ic1')).toBe(true)
    open()

    fireEvent.click(screen.getByTestId('income-drawer-suggestion'))

    expect(descriptionInput().value).toBe('Birthday')
    expect(isChecked('ic2')).toBe(true)
    expect(isPressed('EUR')).toBe(true)
    expect(amountInput().value).toBe('')
  })

  it('the hint chip also fills the amount', () => {
    renderDrawer({ categories: [SALARY_USD, GIFTS], entries: ENTRIES })
    open()

    fireEvent.click(screen.getByTestId('income-drawer-suggestion-amount'))

    expect(descriptionInput().value).toBe('Birthday')
    expect(amountInput().value).toBe('500')
    expect(isChecked('ic2')).toBe(true)
  })

  it('a pick does not override a category the user already chose', () => {
    renderDrawer({ categories: [SALARY_USD, GIFTS, BONUS_EUR], entries: ENTRIES })
    fireEvent.click(chip('ic3'))
    open()

    fireEvent.click(screen.getByTestId('income-drawer-suggestion'))

    expect(descriptionInput().value).toBe('Birthday')
    expect(isChecked('ic3')).toBe(true)
    expect(isChecked('ic2')).toBe(false)
  })

  it('submits what the pick filled in', async () => {
    renderDrawer({ categories: [SALARY_USD, GIFTS], entries: ENTRIES })
    open()
    fireEvent.click(screen.getByTestId('income-drawer-suggestion-amount'))

    fireEvent.click(save())

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addIncome).mock.calls[0][0]).toEqual({
      categoryId: 'ic2',
      amount: 500,
      currency: 'EUR',
      description: 'Birthday',
    })
  })

  it('filters while typing', () => {
    renderDrawer({
      categories: [SALARY_USD, GIFTS],
      entries: [
        ...ENTRIES,
        {
          id: 'old2',
          categoryId: 'ic1',
          amount: 1000,
          currency: 'USD',
          description: 'March salary',
          createdAt: new Date().toISOString(),
        },
      ],
    })

    fireEvent.change(descriptionInput(), { target: { value: 'birth' } })

    expect(screen.getAllByTestId('income-drawer-suggestion')).toHaveLength(1)
    expect(screen.getByTestId('income-drawer-suggestion').textContent).toContain('Birthday')
  })
})

describe('IncomeDrawer: without categories', () => {
  it('shows the Settings link instead of the chips', () => {
    renderDrawer({ categories: [] })

    const link = screen.getByTestId('income-form-no-categories')
    expect(link.getAttribute('href')).toBe('/settings?tab=categories')
    expect(screen.queryByTestId('income-drawer-category-group')).toBeNull()
  })

  it('keeps Save disabled and saves nothing', () => {
    renderDrawer({ categories: [] })
    setAmount('100')

    expect(save().disabled).toBe(true)
    fireEvent.click(save())

    expect(addIncome).not.toHaveBeenCalled()
  })

  it('with categories the link is absent and Save is enabled', () => {
    renderDrawer({ categories: [PLAIN] })

    expect(screen.queryByTestId('income-form-no-categories')).toBeNull()
    expect(save().disabled).toBe(false)
  })
})

describe('IncomeDrawer: Received by in a Family', () => {
  const familyValue = (extra: Partial<ActiveSpaceState> = {}): Partial<ActiveSpaceState> => ({
    spaceId: 'fam-1',
    family: FAMILY,
    directory: DIR,
    memberId: 'u-me',
    ...extra,
  })

  it('shows a Received by select defaulting to me and saves the chosen member', async () => {
    renderDrawer({}, familyValue())
    const select = screen.getByTestId<HTMLSelectElement>('paid-by-select')
    expect(select.value).toBe('u-me')
    expect(screen.getByLabelText(translate('en', 'members.receivedBy'))).toBe(select)
    setAmount('500')
    fireEvent.change(select, { target: { value: 'u-olena' } })

    fireEvent.click(save())

    await waitFor(() => expect(fam.addIncome).toHaveBeenCalledTimes(1))
    expect(fam.addIncome.mock.calls[0][0]).toMatchObject({ paidBy: 'u-olena', amount: 500 })
  })

  it('stores me when Received by is left alone', async () => {
    renderDrawer({}, familyValue())
    setAmount('70')

    fireEvent.click(save())

    await waitFor(() => expect(fam.addIncome).toHaveBeenCalledTimes(1))
    expect(fam.addIncome.mock.calls[0][0].paidBy).toBe('u-me')
  })

  it('Personal has no select and sends no paidBy key', async () => {
    renderDrawer({}, { spaceId: 'personal', family: FAMILY })
    expect(screen.queryByTestId('paid-by-select')).toBeNull()
    setAmount('70')

    fireEvent.click(save())

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    expect('paidBy' in vi.mocked(addIncome).mock.calls[0][0]).toBe(false)
  })

  it('a read-only Family disables Save and saves nothing', () => {
    renderDrawer({}, familyValue({ readOnly: true }))
    setAmount('70')

    expect(save().disabled).toBe(true)
    fireEvent.click(save())

    expect(fam.addIncome).not.toHaveBeenCalled()
  })
})
