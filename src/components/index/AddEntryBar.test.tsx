// CONTRACT_GAP: the overlay of the Radix Dialog has no test id, so closing by a
//   tap on the dimmed page is not tested; the other close routes (button,
//   Escape, system back, save) are.
// CONTRACT_GAP: the fixed-bar class names beyond the plan's prose are not part
//   of the contract; only the classes the plan names (fixed, inset-x-0,
//   bottom-0, z-40, min-h-[52px], whitespace-normal, max-h-[90dvh],
//   overflow-y-auto) are asserted.
//
// The sheet is a Radix Dialog (portal): queries go through screen. System back
// is simulated as the plan's test notes describe (replaceState drops the
// marker, then popstate). The category listbox may use a Radix Popover, so
// ResizeObserver and scrollIntoView are stubbed; the height tests install a
// ResizeObserver whose callbacks the test fires.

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

import type { Category, Expense, IncomeEntry } from '@/lib/domain'
import type { ActiveSpaceState } from '@/lib/spaces/switcher'
import { setLang, translate } from '@/i18n/core'
import { addExpense, addIncome } from '@/lib/localDb'
import { SpaceSwitchProvider } from '@/lib/spaces/switcher'
import { SHEET_HISTORY_KEY } from '@/lib/useCloseOnBack'
import { AddEntryBar } from '@/components/index/AddEntryBar'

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

const LUNCH: Expense = {
  id: 'x1',
  amount: 30,
  currency: 'UAH',
  categoryId: 'c1',
  description: 'Lunch',
  createdAt: new Date().toISOString(),
}

type BarProps = React.ComponentProps<typeof AddEntryBar>
// AddSheetState, as the bar's own `sheet` prop declares it.
type AddSheetState = NonNullable<BarProps['sheet']>

function renderBar(
  overrides: Partial<BarProps> = {},
  space?: Partial<ActiveSpaceState>,
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const onSheetChange = vi.fn<(sheet: AddSheetState | null) => void>()
  const props = (next: Partial<BarProps>): BarProps => ({
    expenseCategories: [FOOD, COFFEE],
    incomeCategories: [SALARY],
    expenses: [] as Array<Expense>,
    income: [] as Array<IncomeEntry>,
    mainCurrency: 'UAH',
    sheet: null,
    onSheetChange,
    ...next,
  })
  const tree = (next: Partial<BarProps>) => {
    const bar = <AddEntryBar {...props(next)} />
    return (
      <QueryClientProvider client={client}>
        {space ? (
          <SpaceSwitchProvider value={{ switchTo, ...space }}>{bar}</SpaceSwitchProvider>
        ) : (
          bar
        )}
      </QueryClientProvider>
    )
  }
  const view = render(tree(overrides))
  return {
    client,
    onSheetChange,
    rerenderWith: (next: Partial<BarProps>) => view.rerender(tree(next)),
  }
}

const expenseSheet = (extra: Partial<AddSheetState> = {}): AddSheetState => ({
  kind: 'expense',
  nonce: 1,
  ...extra,
})
const incomeSheet = (extra: Partial<AddSheetState> = {}): AddSheetState => ({
  kind: 'income',
  nonce: 1,
  ...extra,
})

const amountInput = () => screen.getByTestId<HTMLInputElement>('add-entry-amount')

interface FakeObserver {
  callback: ResizeObserverCallback
}
const observers: Array<FakeObserver> = []

class FakeResizeObserver {
  constructor(callback: ResizeObserverCallback) {
    observers.push({ callback })
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

let barHeight = 0

function rect(height: number): DOMRect {
  return {
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: height,
    width: 0,
    height,
    toJSON: () => ({}),
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  observers.length = 0
  barHeight = 88
  setLang('en', { persist: false })
  window.history.replaceState(null, '')
  // A real history.back() fires popstate later, into whatever test runs then.
  vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  Element.prototype.scrollIntoView = vi.fn()
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: Element,
  ) {
    return this.getAttribute('data-testid') === 'add-bar' ? rect(barHeight) : rect(0)
  })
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
  vi.restoreAllMocks()
})

describe('AddEntryBar: the bar', () => {
  it('is fixed to the bottom of the viewport above the stacking of the page', () => {
    renderBar()

    const classes = screen.getByTestId('add-bar').className.split(/\s+/)
    for (const token of ['fixed', 'inset-x-0', 'bottom-0', 'z-40']) {
      expect(classes, token).toContain(token)
    }
  })

  it('has Add expense and Add income buttons that wrap, 52 px high', () => {
    renderBar()

    const expense = screen.getByTestId<HTMLButtonElement>('add-bar-expense')
    const income = screen.getByTestId<HTMLButtonElement>('add-bar-income')
    expect(expense.textContent).toContain(translate('en', 'dashboard.addExpense'))
    expect(income.textContent).toContain(translate('en', 'dashboard.addIncome'))
    for (const button of [expense, income]) {
      expect(button.className).toContain('min-h-[52px]')
      expect(button.className).toContain('whitespace-normal')
      expect(button.disabled).toBe(false)
    }
  })

  it('writes the labels in Ukrainian', () => {
    setLang('uk', { persist: false })

    renderBar()

    expect(screen.getByTestId('add-bar-expense').textContent).toContain('Додати витрату')
    expect(screen.getByTestId('add-bar-income').textContent).toContain('Додати дохід')
  })

  it('a click on a button asks the host for that sheet, with a nonce and no prefill', () => {
    const { onSheetChange } = renderBar()

    fireEvent.click(screen.getByTestId('add-bar-expense'))
    expect(onSheetChange).toHaveBeenCalledTimes(1)
    const expense = onSheetChange.mock.calls[0][0]
    expect(expense).toMatchObject({ kind: 'expense' })
    expect(typeof expense?.nonce).toBe('number')
    expect(expense?.initial).toBeUndefined()

    fireEvent.click(screen.getByTestId('add-bar-income'))
    expect(onSheetChange).toHaveBeenCalledTimes(2)
    expect(onSheetChange.mock.calls[1][0]).toMatchObject({ kind: 'income' })
  })

  it('disables both buttons in a read-only space', () => {
    const { onSheetChange } = renderBar({}, { readOnly: true })

    expect(screen.getByTestId<HTMLButtonElement>('add-bar-expense').disabled).toBe(true)
    expect(screen.getByTestId<HTMLButtonElement>('add-bar-income').disabled).toBe(true)
    fireEvent.click(screen.getByTestId('add-bar-expense'))
    expect(onSheetChange).not.toHaveBeenCalled()
  })

  it('keeps both buttons enabled when the space is not read-only', () => {
    renderBar({}, { readOnly: false })

    expect(screen.getByTestId<HTMLButtonElement>('add-bar-expense').disabled).toBe(false)
    expect(screen.getByTestId<HTMLButtonElement>('add-bar-income').disabled).toBe(false)
  })
})

describe('AddEntryBar: Repeat last chips', () => {
  it('shows the chips row inside the bar when there is a candidate', () => {
    renderBar({ expenses: [LUNCH] })

    const bar = screen.getByTestId('add-bar')
    expect(within(bar).getByTestId('repeat-last-row')).toBeTruthy()
    expect(within(bar).getAllByTestId('repeat-last-chip')).toHaveLength(1)
  })

  it('shows no chips row without candidates', () => {
    renderBar({ expenses: [] })

    expect(screen.queryByTestId('repeat-last-row')).toBeNull()
  })

  it('"…" asks for the expense sheet prefilled with the chip', () => {
    const { onSheetChange } = renderBar({ expenses: [LUNCH] })

    fireEvent.click(screen.getByTestId('repeat-last-more'))

    expect(onSheetChange).toHaveBeenCalledTimes(1)
    expect(onSheetChange.mock.calls[0][0]).toMatchObject({
      kind: 'expense',
      initial: {
        categoryId: 'c1',
        amount: '30',
        currency: 'UAH',
        description: 'Lunch',
      },
    })
  })

  it('a different chip prefills different values', () => {
    const { onSheetChange } = renderBar({
      expenses: [{ ...LUNCH, amount: 99, description: 'Taxi', categoryId: 'c2' }],
    })

    fireEvent.click(screen.getByTestId('repeat-last-more'))

    expect(onSheetChange.mock.calls[0][0]?.initial).toMatchObject({
      categoryId: 'c2',
      amount: '99',
      description: 'Taxi',
    })
  })

  it('disables the chips in a read-only space', () => {
    renderBar({ expenses: [LUNCH] }, { readOnly: true })

    expect(screen.getByTestId<HTMLButtonElement>('repeat-last-chip').disabled).toBe(true)
    expect(screen.getByTestId<HTMLButtonElement>('repeat-last-more').disabled).toBe(true)
  })
})

describe('AddEntryBar: the sheet', () => {
  it('is absent while the host has no sheet', () => {
    renderBar({ sheet: null })

    expect(screen.queryByTestId('add-sheet')).toBeNull()
    expect(screen.queryByTestId('add-entry-form')).toBeNull()
  })

  it('opens for an expense with its title and the expense form', async () => {
    renderBar({ sheet: expenseSheet() })

    const sheet = await screen.findByTestId('add-sheet')
    expect(screen.getByTestId('add-sheet-title').textContent).toBe(
      translate('en', 'dashboard.addExpense'),
    )
    expect(within(sheet).getByTestId('add-entry-form')).toBeTruthy()
    expect(within(sheet).getByTestId('add-entry-category').textContent).toContain('Food')
    expect(within(sheet).getByTestId('add-entry-save').textContent).toContain(
      translate('en', 'dashboard.quickAdd.save'),
    )
    expect(screen.getByTestId('add-bar')).toBeTruthy()
  })

  it('opens for income with its title and the income categories', async () => {
    renderBar({ sheet: incomeSheet() })

    const sheet = await screen.findByTestId('add-sheet')
    expect(screen.getByTestId('add-sheet-title').textContent).toBe(
      translate('en', 'dashboard.addIncome'),
    )
    expect(within(sheet).getByTestId('add-entry-category').textContent).toContain('Salary')
    expect(within(sheet).getByTestId('add-entry-save').textContent).toContain(
      translate('en', 'income.save'),
    )
  })

  it('is a bottom sheet that scrolls inside 90% of the viewport height', async () => {
    renderBar({ sheet: expenseSheet() })

    const classes = (await screen.findByTestId('add-sheet')).className
    expect(classes).toContain('max-h-[90dvh]')
    expect(classes).toContain('overflow-y-auto')
  })

  it('opens the form with the Amount focused, the description row collapsed and the date shown', async () => {
    renderBar({ sheet: expenseSheet() })

    await screen.findByTestId('add-sheet')
    await waitFor(() => expect(document.activeElement).toBe(amountInput()))
    expect(screen.getByTestId('add-entry-description-toggle')).toBeTruthy()
    expect(screen.getByTestId('add-entry-date-value')).toBeTruthy()
  })

  it('prefills the form from the chip', async () => {
    renderBar({
      sheet: expenseSheet({
        initial: { categoryId: 'c2', amount: '45', currency: 'USD', description: 'Dinner' },
      }),
    })

    await screen.findByTestId('add-sheet')
    expect(amountInput().value).toBe('45')
    expect(screen.getByTestId('add-entry-category').textContent).toContain('Coffee')
    expect(screen.getByTestId<HTMLInputElement>('add-entry-description').value).toBe('Dinner')
  })

  it('starts a fresh form when the nonce changes', async () => {
    const { rerenderWith } = renderBar({ sheet: expenseSheet({ nonce: 1 }) })
    await screen.findByTestId('add-sheet')
    fireEvent.change(amountInput(), { target: { value: '77' } })
    expect(amountInput().value).toBe('77')

    rerenderWith({ sheet: expenseSheet({ nonce: 2 }) })

    await waitFor(() => expect(amountInput().value).toBe(''))
  })

  it('keeps the typed values while the nonce stays the same', async () => {
    const { rerenderWith } = renderBar({ sheet: expenseSheet({ nonce: 1 }) })
    await screen.findByTestId('add-sheet')
    fireEvent.change(amountInput(), { target: { value: '77' } })

    rerenderWith({ sheet: expenseSheet({ nonce: 1 }) })

    expect(amountInput().value).toBe('77')
  })

  it('goes away when the host clears the sheet', async () => {
    const { rerenderWith } = renderBar({ sheet: expenseSheet() })
    await screen.findByTestId('add-sheet')

    rerenderWith({ sheet: null })

    await waitFor(() => expect(screen.queryByTestId('add-sheet')).toBeNull())
  })

  it('shows the existing no-categories text for an expense without categories', async () => {
    renderBar({ sheet: expenseSheet(), expenseCategories: [] })

    const sheet = await screen.findByTestId('add-sheet')
    expect(within(sheet).getByTestId('add-entry-no-categories').textContent).toContain(
      translate('en', 'dashboard.quickAdd.noCategories'),
    )
    expect(within(sheet).queryByTestId('add-entry-save')).toBeNull()
  })

  it('shows the Settings link for income without categories', async () => {
    renderBar({ sheet: incomeSheet(), incomeCategories: [] })

    const sheet = await screen.findByTestId('add-sheet')
    expect(
      within(sheet).getByTestId('add-entry-no-income-categories').getAttribute('href'),
    ).toBe('/settings?tab=categories')
  })
})

describe('AddEntryBar: closing the sheet', () => {
  it('the close button has the translated label and asks the host to close', async () => {
    const { onSheetChange } = renderBar({ sheet: expenseSheet() })
    const close = await screen.findByTestId('add-sheet-close')

    expect(close.getAttribute('aria-label')).toBe(translate('en', 'dashboard.closeSheet'))
    fireEvent.click(close)

    expect(onSheetChange).toHaveBeenCalledTimes(1)
    expect(onSheetChange).toHaveBeenCalledWith(null)
  })

  it('Escape asks the host to close', async () => {
    const { onSheetChange } = renderBar({ sheet: expenseSheet() })
    const sheet = await screen.findByTestId('add-sheet')

    fireEvent.keyDown(sheet, { key: 'Escape' })

    await waitFor(() => expect(onSheetChange).toHaveBeenCalledWith(null))
  })

  it('Escape with the category list open closes only the list', async () => {
    const { onSheetChange } = renderBar({ sheet: expenseSheet() })
    const sheet = await screen.findByTestId('add-sheet')
    fireEvent.click(within(sheet).getByTestId('add-entry-category'))
    const list = await screen.findByTestId('add-entry-category-list')

    fireEvent.keyDown(list, { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByTestId('add-entry-category-list')).toBeNull()
    })
    expect(onSheetChange).not.toHaveBeenCalled()
    expect(screen.getByTestId('add-sheet')).toBeTruthy()

    fireEvent.keyDown(screen.getByTestId('add-sheet'), { key: 'Escape' })
    await waitFor(() => expect(onSheetChange).toHaveBeenCalledWith(null))
  })

  it('opening the sheet adds one same-URL history entry carrying the marker', async () => {
    const push = vi.spyOn(window.history, 'pushState')
    const before = window.location.href
    renderBar({ sheet: expenseSheet() })
    await screen.findByTestId('add-sheet')

    expect(push).toHaveBeenCalledTimes(1)
    expect(window.history.state[SHEET_HISTORY_KEY]).toBe(true)
    expect(window.location.href).toBe(before)
  })

  it('the system back gesture asks the host to close', async () => {
    const { onSheetChange } = renderBar({ sheet: expenseSheet() })
    await screen.findByTestId('add-sheet')
    expect(onSheetChange).not.toHaveBeenCalled()

    window.history.replaceState({}, '')
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'))
    })

    expect(onSheetChange).toHaveBeenCalledWith(null)
  })

  it('closing another way removes the history entry again, once', async () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
    const { rerenderWith } = renderBar({ sheet: expenseSheet() })
    await screen.findByTestId('add-sheet')
    expect(back).not.toHaveBeenCalled()

    rerenderWith({ sheet: null })

    await waitFor(() => expect(back).toHaveBeenCalledTimes(1))
  })

  it('a successful save closes the sheet and shows the toast', async () => {
    const { onSheetChange } = renderBar({ sheet: expenseSheet() })
    await screen.findByTestId('add-sheet')
    fireEvent.change(amountInput(), { target: { value: '12' } })

    fireEvent.click(screen.getByTestId('add-entry-save'))

    await waitFor(() => expect(addExpense).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(onSheetChange).toHaveBeenCalledWith(null))
    expect(vi.mocked(addExpense).mock.calls[0][0]).toMatchObject({
      amount: 12,
      currency: 'UAH',
      categoryId: 'c1',
    })
    expect(vi.mocked(toast.success).mock.calls[0][0]).toBe(
      translate('en', 'toasts.expenseSaved'),
    )
  })

  it('a successful income save closes the sheet too', async () => {
    const { onSheetChange } = renderBar({ sheet: incomeSheet() })
    await screen.findByTestId('add-sheet')
    fireEvent.change(amountInput(), { target: { value: '5000' } })

    fireEvent.click(screen.getByTestId('add-entry-save'))

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(onSheetChange).toHaveBeenCalledWith(null))
    expect(addExpense).not.toHaveBeenCalled()
  })

  it('a failed save keeps the sheet open with the typed values', async () => {
    vi.mocked(addExpense).mockRejectedValue(new Error('nope'))
    const { onSheetChange } = renderBar({ sheet: expenseSheet() })
    await screen.findByTestId('add-sheet')
    fireEvent.change(amountInput(), { target: { value: '12' } })

    fireEvent.click(screen.getByTestId('add-entry-save'))

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(onSheetChange).not.toHaveBeenCalled()
    expect(amountInput().value).toBe('12')
    expect(screen.getByTestId('add-sheet')).toBeTruthy()
  })
})

describe('AddEntryBar: reporting its height', () => {
  it('reports the measured height on mount', () => {
    const onHeightChange = vi.fn<(px: number) => void>()

    renderBar({ onHeightChange })

    expect(onHeightChange).toHaveBeenCalledWith(88)
  })

  it('reports a new height when the bar is resized', () => {
    const onHeightChange = vi.fn<(px: number) => void>()
    renderBar({ onHeightChange })
    expect(observers.length).toBeGreaterThan(0)

    barHeight = 140
    act(() => {
      for (const { callback } of observers) {
        callback(
          [
            {
              contentRect: rect(140),
              target: screen.getByTestId('add-bar'),
            } as unknown as ResizeObserverEntry,
          ],
          {} as ResizeObserver,
        )
      }
    })

    expect(onHeightChange).toHaveBeenLastCalledWith(140)
    expect(onHeightChange).toHaveBeenCalledWith(88)
  })

  it('still renders and reports the initial height without ResizeObserver', () => {
    vi.stubGlobal('ResizeObserver', undefined)
    const onHeightChange = vi.fn<(px: number) => void>()

    renderBar({ onHeightChange })

    expect(screen.getByTestId('add-bar')).toBeTruthy()
    expect(onHeightChange).toHaveBeenCalledWith(88)
  })

  it('works without an onHeightChange callback', () => {
    renderBar()

    expect(screen.getByTestId('add-bar')).toBeTruthy()
  })
})

// A visualViewport stand-in: the keyboard shrinks it while window.innerHeight
// (the layout viewport) stays, as on iOS Safari.
class FakeVisualViewport extends EventTarget {
  height = window.innerHeight
  offsetTop = 0
  openKeyboard(px: number) {
    this.height = window.innerHeight - px
    this.dispatchEvent(new Event('resize'))
  }
}

describe('AddEntryBar: the on-screen keyboard', () => {
  let viewport: FakeVisualViewport

  beforeEach(() => {
    viewport = new FakeVisualViewport()
    vi.stubGlobal('visualViewport', viewport)
  })

  it('leaves the sheet at the bottom while no keyboard is open', async () => {
    renderBar({ sheet: expenseSheet() })

    const sheet = await screen.findByTestId('add-sheet')
    expect(sheet.style.bottom).toBe('')
    expect(sheet.hasAttribute('data-keyboard-open')).toBe(false)
  })

  it('lifts the sheet above the keyboard and caps it to the visible area', async () => {
    renderBar({ sheet: expenseSheet() })
    const sheet = await screen.findByTestId('add-sheet')

    act(() => viewport.openKeyboard(300))

    const visible = window.innerHeight - 300
    expect(sheet.style.bottom).toBe('300px')
    expect(sheet.style.maxHeight).toBe(`calc(${visible}px - 1rem)`)
    expect(sheet.getAttribute('data-keyboard-open')).toBe('true')
  })

  it('scrolls the focused field into view when the keyboard opens', async () => {
    renderBar({ sheet: expenseSheet() })
    await screen.findByTestId('add-sheet')
    const amount = amountInput()
    amount.focus()
    vi.mocked(Element.prototype.scrollIntoView).mockClear()

    act(() => viewport.openKeyboard(300))

    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
  })

  it('drops back to the bottom when the keyboard closes', async () => {
    renderBar({ sheet: expenseSheet() })
    const sheet = await screen.findByTestId('add-sheet')
    act(() => viewport.openKeyboard(300))

    act(() => viewport.openKeyboard(0))

    expect(sheet.style.bottom).toBe('')
  })
})
