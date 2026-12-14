// No CONTRACT_GAPs: edit mode of IncomeDrawer (props mode="edit" and entry,
// prefill, add-only fields, updateIncome patch, toasts) is specified in the
// Interface Contract (component: IncomeDrawer) and plan section 3.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

import type { Category, IncomeEntry } from '@/lib/domain'
import type { IncomeDrawerProps } from '@/components/income/IncomeDrawer'
import type { ActiveSpaceState } from '@/lib/spaces/switcher'
import { setLang, translate } from '@/i18n/core'
import { buildMemberDirectory } from '@/lib/memberStats'
import { SpaceSwitchProvider } from '@/lib/spaces/switcher'
import { IncomeDrawer } from '@/components/income/IncomeDrawer'
import { addIncome, addRepeatingIncome, spaceDb, updateIncome } from '@/lib/localDb'

vi.mock('@/lib/localDb', () => ({
  addIncome: vi.fn(),
  addRepeatingIncome: vi.fn(),
  updateIncome: vi.fn(),
  spaceDb: vi.fn(),
}))
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children }: { to: string; children?: ReactNode }) => <a href={to}>{children}</a>,
}))

const SALARY: Category = { id: 'ic1', name: 'Salary', icon: '💼' }
const GIFTS: Category = { id: 'ic2', name: 'Gifts', icon: '🎁', defaultCurrency: 'EUR' }

const ENTRY: IncomeEntry = {
  id: 'inc-7',
  categoryId: 'ic2',
  amount: 1234.5,
  currency: 'USD',
  description: 'Birthday',
  createdAt: '2026-03-10T12:00:00.000Z',
}

const DIR = buildMemberDirectory(
  [
    { id: 'u-me', displayName: 'Andrii', color: 'var(--chart-1)' },
    { id: 'u-olena', displayName: 'Olena', color: 'var(--chart-2)' },
  ],
  ['u-me', 'u-olena'],
  'u-me',
)

let client: QueryClient

function renderEdit(
  props: Partial<IncomeDrawerProps> = {},
  space: Partial<ActiveSpaceState> | null = null,
) {
  const { onOpenChange = vi.fn<(open: boolean) => void>(), ...rest } = props
  const ui = (
    <IncomeDrawer
      mode="edit"
      entry={ENTRY}
      open
      onOpenChange={onOpenChange}
      categories={[SALARY, GIFTS]}
      mainCurrency="UAH"
      entries={[ENTRY]}
      {...rest}
    />
  )
  render(
    <QueryClientProvider client={client}>
      {space === null ? (
        ui
      ) : (
        <SpaceSwitchProvider value={{ switchTo: vi.fn(), ...space }}>{ui}</SpaceSwitchProvider>
      )}
    </QueryClientProvider>,
  )
  return { onOpenChange }
}

const amountInput = () => screen.getByTestId<HTMLInputElement>('income-drawer-amount')
const descriptionInput = () => screen.getByTestId<HTMLInputElement>('income-drawer-description')
const chip = (id: string) => screen.getByTestId(`income-drawer-category-${id}`)
const isChecked = (id: string) => chip(id).getAttribute('aria-checked') === 'true'
const isPressed = (code: string) =>
  screen.getByTestId(`income-drawer-currency-${code}`).getAttribute('aria-pressed') === 'true'
const save = () => screen.getByTestId<HTMLButtonElement>('income-drawer-save')

function invalidatedKeys(spy: { mock: { calls: Array<Array<unknown>> } }) {
  return spy.mock.calls.map((c) => (c[0] as { queryKey?: unknown } | undefined)?.queryKey)
}

beforeEach(() => {
  vi.resetAllMocks()
  setLang('en', { persist: false })
  vi.mocked(updateIncome).mockResolvedValue(ENTRY)
  vi.mocked(spaceDb).mockReturnValue({
    addIncome: vi.mocked(addIncome),
    addRepeatingIncome: vi.mocked(addRepeatingIncome),
    updateIncome: vi.mocked(updateIncome),
  } as never)
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
})

describe('IncomeDrawer edit mode: shell and prefill', () => {
  it('opens in edit mode with the edit title', () => {
    renderEdit()

    expect(screen.getByTestId('income-drawer').getAttribute('data-mode')).toBe('edit')
    expect(screen.getByTestId('income-drawer-title').textContent).toBe(
      translate('en', 'income.editTitle'),
    )
    expect(screen.getByTestId('income-drawer-title').textContent).not.toBe(
      translate('en', 'income.addTitle'),
    )
  })

  it('prefills amount, currency, category and description from the entry', () => {
    renderEdit()

    expect(amountInput().value).toBe('1234.5')
    expect(isPressed('USD')).toBe(true)
    expect(isPressed('UAH')).toBe(false)
    expect(isChecked('ic2')).toBe(true)
    expect(isChecked('ic1')).toBe(false)
    expect(descriptionInput().value).toBe('Birthday')
  })

  it('prefills a different entry with its own values', () => {
    renderEdit({
      entry: {
        ...ENTRY,
        id: 'inc-8',
        categoryId: 'ic1',
        amount: 80,
        currency: 'UAH',
        description: undefined,
      },
    })

    expect(amountInput().value).toBe('80')
    expect(isPressed('UAH')).toBe(true)
    expect(isChecked('ic1')).toBe(true)
    expect(descriptionInput().value).toBe('')
  })

  it('shows neither Repeat nor Received by, even in a Family', () => {
    renderEdit(
      {},
      {
        spaceId: 'fam-1',
        family: { id: 'fam-1', name: 'Our home', role: 'owner', readOnly: false },
        directory: DIR,
        memberId: 'u-me',
      },
    )

    expect(screen.queryByTestId('income-drawer-repeat')).toBeNull()
    expect(screen.queryByTestId('paid-by-select')).toBeNull()
  })

  it('has a date field and still has Save and Cancel', () => {
    renderEdit()

    expect(screen.getByTestId<HTMLInputElement>('income-drawer-date').type).toBe('date')
    expect(screen.getByTestId('income-drawer-save')).toBeTruthy()
    expect(screen.getByTestId('income-drawer-cancel')).toBeTruthy()
  })

  it('an edited category keeps the entry currency (an explicit choice)', () => {
    renderEdit()

    fireEvent.click(chip('ic1'))

    expect(isChecked('ic1')).toBe(true)
    expect(isPressed('USD')).toBe(true)
  })

  it('Cancel closes the drawer without saving', () => {
    const { onOpenChange } = renderEdit()

    fireEvent.click(screen.getByTestId('income-drawer-cancel'))

    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(updateIncome).not.toHaveBeenCalled()
  })
})

describe('IncomeDrawer edit mode: saving', () => {
  it('calls updateIncome(id, patch) with the edited values and closes', async () => {
    const { onOpenChange } = renderEdit()
    fireEvent.change(amountInput(), { target: { value: '99,5' } })
    fireEvent.click(chip('ic1'))
    fireEvent.click(screen.getByTestId('income-drawer-currency-EUR'))
    fireEvent.change(descriptionInput(), { target: { value: '  Bonus  ' } })

    fireEvent.click(save())

    await waitFor(() => expect(updateIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateIncome).mock.calls[0][0]).toBe('inc-7')
    expect(vi.mocked(updateIncome).mock.calls[0][1]).toEqual({
      amount: 99.5,
      currency: 'EUR',
      categoryId: 'ic1',
      description: 'Bonus',
    })
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(toast.success).toHaveBeenCalledWith(translate('en', 'toasts.incomeUpdated'))
    expect(addIncome).not.toHaveBeenCalled()
    expect(addRepeatingIncome).not.toHaveBeenCalled()
  })

  it('sends an empty string to clear the description', async () => {
    renderEdit()
    fireEvent.change(descriptionInput(), { target: { value: '   ' } })

    fireEvent.click(save())

    await waitFor(() => expect(updateIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateIncome).mock.calls[0][1].description).toBe('')
  })

  it('a different entry updates under its own id', async () => {
    renderEdit({ entry: { ...ENTRY, id: 'inc-9' } })

    fireEvent.click(save())

    await waitFor(() => expect(updateIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateIncome).mock.calls[0][0]).toBe('inc-9')
  })

  it('invalidates the income and analytics queries', async () => {
    const spy = vi.spyOn(client, 'invalidateQueries')
    renderEdit()

    fireEvent.click(save())

    await waitFor(() => expect(toast.success).toHaveBeenCalled())
    expect(invalidatedKeys(spy)).toContainEqual(['income'])
    expect(invalidatedKeys(spy)).toContainEqual(['analytics'])
  })

  it('does not save an invalid amount', async () => {
    renderEdit()
    fireEvent.change(amountInput(), { target: { value: '-3' } })

    fireEvent.click(save())

    expect(await screen.findByTestId('income-drawer-error-amount')).toBeTruthy()
    expect(updateIncome).not.toHaveBeenCalled()
  })

  it('a failed update toasts the update-failed text and keeps the drawer open', async () => {
    vi.mocked(updateIncome).mockRejectedValue(new Error('disk full'))
    const { onOpenChange } = renderEdit()

    fireEvent.click(save())

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(vi.mocked(toast.error).mock.calls[0][0]).toBe(
      translate('en', 'toasts.updateFailedWith', { error: 'disk full' }),
    )
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('a read-only space disables Save and updates nothing', () => {
    renderEdit(
      {},
      {
        spaceId: 'fam-1',
        family: { id: 'fam-1', name: 'Our home', role: 'owner', readOnly: false },
        directory: DIR,
        memberId: 'u-me',
        readOnly: true,
      },
    )

    expect(save().disabled).toBe(true)
    fireEvent.click(save())

    expect(updateIncome).not.toHaveBeenCalled()
  })
})
