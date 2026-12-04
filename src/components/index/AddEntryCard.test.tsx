// No CONTRACT_GAPs: AddEntryCard props and test ids (add-card, the two tabs,
// the embedded add-entry-* ids and repeat-last-row) are specified in the
// Interface Contract (Component: AddEntryCard).
//
// The card writes through useSpaceDb() at call time, so '@/lib/localDb' is
// mocked. The category listbox may use a Radix Popover, so ResizeObserver and
// scrollIntoView are stubbed. Link is a plain anchor (income no-categories).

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

import type { Category, Expense } from '@/lib/domain'
import type { ActiveSpaceState } from '@/lib/spaces/switcher'
import { setLang, translate } from '@/i18n/core'
import { addExpense, addIncome } from '@/lib/localDb'
import { SpaceSwitchProvider } from '@/lib/spaces/switcher'
import { AddEntryCard } from '@/components/index/AddEntryCard'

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
  deleteExpense: vi.fn(),
  spaceDb: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const FOOD: Category = { id: 'c1', name: 'Food', icon: '🍔' }
const COFFEE: Category = { id: 'c2', name: 'Coffee', icon: '☕' }
const SALARY: Category = { id: 'ic1', name: 'Salary', icon: '💼' }
const GIFTS: Category = { id: 'ic2', name: 'Gifts', icon: '🎁' }

const LUNCH: Expense = {
  id: 'x1',
  amount: 30,
  currency: 'UAH',
  categoryId: 'c1',
  description: 'Lunch',
  createdAt: new Date().toISOString(),
}
const TAXI: Expense = {
  id: 'x2',
  amount: 99,
  currency: 'UAH',
  categoryId: 'c2',
  description: 'Taxi',
  createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
}

type CardProps = React.ComponentProps<typeof AddEntryCard>

function renderCard(
  overrides: Partial<CardProps> = {},
  space?: Partial<ActiveSpaceState>,
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const tree = (next: Partial<CardProps>) => {
    const card = (
      <AddEntryCard
        expenseCategories={[FOOD, COFFEE]}
        incomeCategories={[SALARY, GIFTS]}
        expenses={[]}
        income={[]}
        mainCurrency="UAH"
        {...next}
      />
    )
    return (
      <QueryClientProvider client={client}>
        {space ? (
          <SpaceSwitchProvider value={{ switchTo, ...space }}>{card}</SpaceSwitchProvider>
        ) : (
          card
        )}
      </QueryClientProvider>
    )
  }
  const view = render(tree(overrides))
  return { rerenderWith: (next: Partial<CardProps>) => view.rerender(tree(next)) }
}

const expenseTab = () => screen.getByTestId('add-card-tab-expense')
const incomeTab = () => screen.getByTestId('add-card-tab-income')
const amountInput = () => screen.getByTestId<HTMLInputElement>('add-entry-amount')
const descriptionInput = () => screen.getByTestId<HTMLInputElement>('add-entry-description')
const saveButton = () => screen.getByTestId<HTMLButtonElement>('add-entry-save')
const categoryTrigger = () => screen.getByTestId('add-entry-category')

function pickCategory(id: string) {
  fireEvent.click(categoryTrigger())
  const option = screen
    .getAllByTestId('add-entry-category-option')
    .find((o) => o.getAttribute('data-value') === id)
  if (!option) throw new Error(`no option ${id}`)
  fireEvent.click(option)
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
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('AddEntryCard: structure', () => {
  it('is a card with an Expense / Income tablist that starts on Expense', () => {
    renderCard()

    const card = screen.getByTestId('add-card')
    expect(within(card).getByRole('tablist')).toBeTruthy()
    expect(expenseTab().getAttribute('role')).toBe('tab')
    expect(incomeTab().getAttribute('role')).toBe('tab')
    expect(expenseTab().getAttribute('aria-selected')).toBe('true')
    expect(incomeTab().getAttribute('aria-selected')).toBe('false')
    expect(expenseTab().textContent).toContain(translate('en', 'dashboard.expenseTab'))
    expect(incomeTab().textContent).toContain(translate('en', 'dashboard.incomeTab'))
  })

  it('holds the card form: no date row, an always-visible description, expense categories', () => {
    renderCard()

    const card = screen.getByTestId('add-card')
    expect(within(card).getByTestId('add-entry-form')).toBeTruthy()
    expect(descriptionInput()).toBeTruthy()
    expect(screen.queryByTestId('add-entry-date-toggle')).toBeNull()
    expect(screen.queryByTestId('add-entry-description-toggle')).toBeNull()
    expect(categoryTrigger().textContent).toContain('Food')
    expect(saveButton().textContent).toContain(translate('en', 'dashboard.quickAdd.save'))
  })

  it('applies the className of the route placement', () => {
    renderCard({ className: 'lg:col-start-1 lg:row-start-1' })

    const classes = screen.getByTestId('add-card').className.split(/\s+/)
    expect(classes).toContain('lg:col-start-1')
    expect(classes).toContain('lg:row-start-1')
  })

  it('writes the tabs in Ukrainian', () => {
    setLang('uk', { persist: false })

    renderCard()

    expect(expenseTab().textContent).toContain('Витрата')
    expect(incomeTab().textContent).toContain('Дохід')
  })

  it('always starts on Expense for a new mount', () => {
    renderCard()
    fireEvent.click(incomeTab())
    expect(incomeTab().getAttribute('aria-selected')).toBe('true')
    cleanup()

    renderCard()

    expect(expenseTab().getAttribute('aria-selected')).toBe('true')
  })
})

describe('AddEntryCard: switching Expense and Income', () => {
  it('flips aria-selected and shows the income form', () => {
    renderCard()

    fireEvent.click(incomeTab())

    expect(incomeTab().getAttribute('aria-selected')).toBe('true')
    expect(expenseTab().getAttribute('aria-selected')).toBe('false')
    expect(categoryTrigger().textContent).toContain('Salary')
    expect(saveButton().textContent).toContain(translate('en', 'income.save'))
  })

  it('keeps the typed Amount and resets the category to the first of the new list', () => {
    renderCard()
    fireEvent.change(amountInput(), { target: { value: '30' } })
    pickCategory('c2')

    fireEvent.click(incomeTab())
    expect(amountInput().value).toBe('30')
    expect(categoryTrigger().textContent).toContain('Salary')
    pickCategory('ic2')
    expect(categoryTrigger().textContent).toContain('Gifts')

    fireEvent.click(expenseTab())
    expect(amountInput().value).toBe('30')
    expect(categoryTrigger().textContent).toContain('Food')
  })

  it('shows the Repeat last chips only while Expense is selected', () => {
    renderCard({ expenses: [LUNCH] })
    expect(within(screen.getByTestId('add-card')).getByTestId('repeat-last-row')).toBeTruthy()

    fireEvent.click(incomeTab())
    expect(screen.queryByTestId('repeat-last-row')).toBeNull()

    fireEvent.click(expenseTab())
    expect(screen.getByTestId('repeat-last-row')).toBeTruthy()
  })

  it('shows no chips row without candidates', () => {
    renderCard({ expenses: [] })

    expect(screen.queryByTestId('repeat-last-row')).toBeNull()
  })

  it('places the chips under the tabs and above the Amount', () => {
    renderCard({ expenses: [LUNCH] })

    const row = screen.getByTestId('repeat-last-row')
    const before = (a: HTMLElement, b: HTMLElement) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(before(expenseTab(), row)).toBe(true)
    expect(before(row, amountInput())).toBe(true)
  })
})

describe('AddEntryCard: saving', () => {
  it('saves an expense dated at save time (no createdAt), then clears Amount and Description', async () => {
    renderCard()
    fireEvent.change(amountInput(), { target: { value: '12' } })
    pickCategory('c2')
    fireEvent.change(descriptionInput(), { target: { value: 'Latte' } })

    fireEvent.click(saveButton())

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    const data = vi.mocked(addExpense).mock.calls[0][0]
    expect(data).toMatchObject({
      amount: 12,
      currency: 'UAH',
      categoryId: 'c2',
      description: 'Latte',
    })
    expect(data.createdAt).toBeUndefined()
    await waitFor(() => expect(amountInput().value).toBe(''))
    expect(descriptionInput().value).toBe('')
    expect(categoryTrigger().textContent).toContain('Coffee')
    expect(expenseTab().getAttribute('aria-selected')).toBe('true')
    expect(vi.mocked(toast.success).mock.calls[0][0]).toBe(
      translate('en', 'toasts.expenseSaved'),
    )
  })

  it('saves income through addIncome and keeps the Income tab', async () => {
    renderCard()
    fireEvent.click(incomeTab())
    fireEvent.change(amountInput(), { target: { value: '5000' } })

    fireEvent.click(saveButton())

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addIncome).mock.calls[0][0]).toMatchObject({
      amount: 5000,
      categoryId: 'ic1',
    })
    expect(addExpense).not.toHaveBeenCalled()
    await waitFor(() => expect(amountInput().value).toBe(''))
    expect(incomeTab().getAttribute('aria-selected')).toBe('true')
    expect(vi.mocked(toast.success).mock.calls[0][0]).toBe(
      translate('en', 'toasts.incomeSaved'),
    )
  })

  it('keeps the values and the error toast when the save fails', async () => {
    vi.mocked(addExpense).mockRejectedValue(new Error('nope'))
    renderCard()
    fireEvent.change(amountInput(), { target: { value: '12' } })

    fireEvent.click(saveButton())

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(amountInput().value).toBe('12')
  })

  it('has Save disabled until the Amount is positive, and in a read-only space', () => {
    renderCard()
    expect(saveButton().disabled).toBe(true)
    fireEvent.change(amountInput(), { target: { value: '5' } })
    expect(saveButton().disabled).toBe(false)
    cleanup()

    renderCard({}, { readOnly: true })
    fireEvent.change(amountInput(), { target: { value: '5' } })
    expect(saveButton().disabled).toBe(true)
  })

  it('shows the Family cue in a Family only', () => {
    renderCard(
      {},
      {
        spaceId: 'fam-1',
        family: { id: 'fam-1', name: 'Our home', role: 'owner', readOnly: false },
        memberId: 'u-me',
      },
    )

    expect(screen.getByTestId('add-entry-space-cue').textContent).toBe(
      translate('en', 'space.adding', { name: 'Our home' }),
    )
  })
})

describe('AddEntryCard: Repeat last chip "…"', () => {
  it('fills the form from the chip, and another chip replaces what was typed', () => {
    renderCard({ expenses: [LUNCH, TAXI] })
    fireEvent.change(amountInput(), { target: { value: '999' } })

    fireEvent.click(screen.getAllByTestId('repeat-last-more')[0])

    expect(amountInput().value).toBe('30')
    expect(descriptionInput().value).toBe('Lunch')
    expect(categoryTrigger().textContent).toContain('Food')
    expect(expenseTab().getAttribute('aria-selected')).toBe('true')

    fireEvent.change(amountInput(), { target: { value: '5' } })
    fireEvent.click(screen.getAllByTestId('repeat-last-more')[1])

    expect(amountInput().value).toBe('99')
    expect(descriptionInput().value).toBe('Taxi')
    expect(categoryTrigger().textContent).toContain('Coffee')
  })

  it('adds nothing', () => {
    renderCard({ expenses: [LUNCH] })

    fireEvent.click(screen.getByTestId('repeat-last-more'))

    expect(addExpense).not.toHaveBeenCalled()
  })

  it('a tap on a chip adds the expense at once', async () => {
    renderCard({ expenses: [LUNCH] })

    fireEvent.click(screen.getByTestId('repeat-last-chip'))

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addExpense).mock.calls[0][0]).toEqual({
      amount: 30,
      currency: 'UAH',
      categoryId: 'c1',
      description: 'Lunch',
    })
  })
})

describe('AddEntryCard: focusRequest', () => {
  it('switches to Expense and focuses the Amount when the request changes', async () => {
    const { rerenderWith } = renderCard()
    fireEvent.click(incomeTab())
    expect(incomeTab().getAttribute('aria-selected')).toBe('true')

    rerenderWith({ focusRequest: 1 })

    await waitFor(() => expect(expenseTab().getAttribute('aria-selected')).toBe('true'))
    await waitFor(() => expect(document.activeElement).toBe(amountInput()))
  })

  it('reacts again to the next nonce', async () => {
    const { rerenderWith } = renderCard({ focusRequest: 1 })
    await waitFor(() => expect(document.activeElement).toBe(amountInput()))
    fireEvent.click(incomeTab())

    rerenderWith({ focusRequest: 2 })

    await waitFor(() => expect(expenseTab().getAttribute('aria-selected')).toBe('true'))
  })

  it('does not steal focus without a request', () => {
    renderCard()

    expect(document.activeElement).not.toBe(amountInput())
  })
})

describe('AddEntryCard: no categories', () => {
  it('keeps the tabs and shows the text for Expense without categories', () => {
    renderCard({ expenseCategories: [] })

    expect(expenseTab()).toBeTruthy()
    expect(incomeTab()).toBeTruthy()
    expect(screen.getByTestId('add-entry-no-categories').textContent).toContain(
      translate('en', 'dashboard.quickAdd.noCategories'),
    )
    expect(screen.queryByTestId('add-entry-category')).toBeNull()
    expect(screen.queryByTestId('add-entry-save')).toBeNull()
  })

  it('the other tab still has its form', () => {
    renderCard({ expenseCategories: [] })

    fireEvent.click(incomeTab())

    expect(screen.queryByTestId('add-entry-no-categories')).toBeNull()
    expect(categoryTrigger().textContent).toContain('Salary')
    expect(saveButton()).toBeTruthy()
  })

  it('keeps the tabs and shows the Settings link for Income without categories', () => {
    renderCard({ incomeCategories: [] })
    expect(saveButton()).toBeTruthy()

    fireEvent.click(incomeTab())

    expect(expenseTab()).toBeTruthy()
    expect(incomeTab().getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('add-entry-no-income-categories').getAttribute('href')).toBe(
      '/settings?tab=categories',
    )
    expect(screen.queryByTestId('add-entry-save')).toBeNull()

    fireEvent.click(expenseTab())
    expect(screen.queryByTestId('add-entry-no-income-categories')).toBeNull()
    expect(saveButton()).toBeTruthy()
  })
})
