// No CONTRACT_GAPs: the date input, its error, the Repeat hint and the save
// payload rules are specified in the Interface Contract (component: IncomeDrawer)
// and plan section 3.
//
// "Now" is pinned with fake timers that only fake Date, so createdAtForDate
// (which reads new Date() on save) is reproducible. All local dates are built
// with dayjs in local time.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import dayjs from 'dayjs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

import type { Category, IncomeEntry } from '@/lib/domain'
import type { IncomeDrawerProps } from '@/components/income/IncomeDrawer'
import { setLang, translate } from '@/i18n/core'
import { buildCreatedAt, createdAtForDate } from '@/lib/expenseDraft'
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

const FMT = 'YYYY-MM-DD'
// 2026-09-15 14:30:45.123 local time.
const NOW = new Date(2026, 8, 15, 14, 30, 45, 123)

const SALARY: Category = { id: 'ic1', name: 'Salary', icon: '💼' }
const GIFTS: Category = { id: 'ic2', name: 'Gifts', icon: '🎁' }

// 2026-03-10 12:30:15.250 local time.
const ENTRY: IncomeEntry = {
  id: 'inc-7',
  categoryId: 'ic2',
  amount: 100,
  currency: 'UAH',
  description: 'Birthday',
  createdAt: new Date(2026, 2, 10, 12, 30, 15, 250).toISOString(),
}
const ENTRY_DATE = '2026-03-10'

const SAVED: IncomeEntry = {
  id: 'i1',
  categoryId: 'ic1',
  amount: 1,
  currency: 'UAH',
  createdAt: '2026-01-01T00:00:00.000Z',
}

let client: QueryClient

function renderDrawer(props: Partial<IncomeDrawerProps> = {}) {
  const { onOpenChange = vi.fn<(open: boolean) => void>(), ...rest } = props
  render(
    <QueryClientProvider client={client}>
      <IncomeDrawer
        mode="add"
        open
        onOpenChange={onOpenChange}
        categories={[SALARY, GIFTS]}
        mainCurrency="UAH"
        entries={[]}
        {...rest}
      />
    </QueryClientProvider>,
  )
  return { onOpenChange }
}

function renderEdit(entry: IncomeEntry = ENTRY) {
  return renderDrawer({ mode: 'edit', entry, entries: [entry] })
}

const today = () => dayjs().format(FMT)
const dateInput = () => screen.getByTestId<HTMLInputElement>('income-drawer-date')
const amountInput = () => screen.getByTestId<HTMLInputElement>('income-drawer-amount')
const repeatSelect = () => screen.getByTestId<HTMLSelectElement>('income-drawer-repeat')
const save = () => screen.getByTestId<HTMLButtonElement>('income-drawer-save')
const dateError = () => screen.queryByTestId('income-drawer-error-createdAt')

function setDate(value: string) {
  fireEvent.change(dateInput(), { target: { value } })
}

function setAmount(value: string) {
  fireEvent.change(amountInput(), { target: { value } })
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  setLang('en', { persist: false })
  vi.mocked(addIncome).mockResolvedValue(SAVED)
  vi.mocked(addRepeatingIncome).mockResolvedValue({ ...SAVED, recurringId: 'r1' })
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

afterEach(() => {
  vi.useRealTimers()
  setLang('en', { persist: false })
})

describe('IncomeDrawer date: the field in add mode', () => {
  it('shows a native date input prefilled with today, capped at today, enabled', () => {
    renderDrawer()

    expect(dateInput().type).toBe('date')
    expect(dateInput().value).toBe('2026-09-15')
    expect(dateInput().value).toBe(today())
    expect(dateInput().max).toBe(today())
    expect(dateInput().disabled).toBe(false)
  })

  it('is labelled with the common.date text', () => {
    renderDrawer()

    expect(screen.getByLabelText(translate('en', 'common.date'))).toBe(dateInput())
  })

  it('starts on a different day when today is a different day', () => {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 10, 0, 0))

    renderDrawer()

    expect(dateInput().value).toBe('2026-12-31')
    expect(dateInput().value).not.toBe('2026-09-15')
  })

  it('shows no error and no hint at first', () => {
    renderDrawer()

    expect(dateError()).toBeNull()
    expect(screen.queryByTestId('income-drawer-repeat-hint')).toBeNull()
  })

  it('can be changed by the user', () => {
    renderDrawer()

    setDate('2026-09-01')

    expect(dateInput().value).toBe('2026-09-01')
  })
})

describe('IncomeDrawer date: saving a new entry', () => {
  it('today sends no createdAt key', async () => {
    renderDrawer()
    setAmount('100')

    fireEvent.click(save())

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addIncome).mock.calls[0][0]).not.toHaveProperty('createdAt')
  })

  it('an earlier day sends createdAtForDate(date, today)', async () => {
    renderDrawer()
    setAmount('100')
    const picked = dayjs().subtract(5, 'day').format(FMT)
    setDate(picked)

    fireEvent.click(save())

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    const input = vi.mocked(addIncome).mock.calls[0][0]
    expect(input.createdAt).toBe(createdAtForDate(picked, today()))
    expect(input.createdAt).toBeTruthy()
    expect(dayjs(input.createdAt).format(FMT)).toBe('2026-09-10')
    expect(dayjs(input.createdAt).format('HH:mm:ss')).toBe('14:30:45')
    expect(input).toMatchObject({ categoryId: 'ic1', amount: 100, currency: 'UAH' })
  })

  it('a different earlier day gives a different createdAt', async () => {
    renderDrawer()
    setAmount('100')
    setDate('2026-08-01')

    fireEvent.click(save())

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    const createdAt = vi.mocked(addIncome).mock.calls[0][0].createdAt
    expect(dayjs(createdAt).format(FMT)).toBe('2026-08-01')
    expect(dayjs(createdAt).format(FMT)).not.toBe('2026-09-10')
  })

  it('an earlier date set back to today sends no createdAt again', async () => {
    renderDrawer()
    setAmount('100')
    setDate('2026-09-01')
    setDate(today())

    fireEvent.click(save())

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addIncome).mock.calls[0][0]).not.toHaveProperty('createdAt')
  })
})

describe('IncomeDrawer date: validation in add mode', () => {
  it('an empty date blocks the save and shows the dateRequired error', async () => {
    renderDrawer()
    setAmount('100')
    setDate('')

    fireEvent.click(save())

    expect((await screen.findByTestId('income-drawer-error-createdAt')).textContent).toBe(
      translate('en', 'errors.validation.dateRequired'),
    )
    expect(addIncome).not.toHaveBeenCalled()
    expect(addRepeatingIncome).not.toHaveBeenCalled()
  })

  it('a future date blocks the save and shows the futureDate error', async () => {
    renderDrawer()
    setAmount('100')
    setDate(dayjs().add(3, 'day').format(FMT))

    fireEvent.click(save())

    const message = (await screen.findByTestId('income-drawer-error-createdAt')).textContent
    expect(message).toBe(translate('en', 'errors.validation.futureDate'))
    expect(message).not.toBe(translate('en', 'errors.validation.dateRequired'))
    expect(addIncome).not.toHaveBeenCalled()
  })

  it('tomorrow is rejected, today is accepted', async () => {
    renderDrawer()
    setAmount('100')
    setDate(dayjs().add(1, 'day').format(FMT))
    fireEvent.click(save())
    await screen.findByTestId('income-drawer-error-createdAt')
    expect(addIncome).not.toHaveBeenCalled()

    setDate(today())
    fireEvent.click(save())

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
  })

  it('fixing the date after an error lets the save through', async () => {
    renderDrawer()
    setAmount('100')
    setDate('')
    fireEvent.click(save())
    await screen.findByTestId('income-drawer-error-createdAt')

    setDate('2026-09-02')
    fireEvent.click(save())

    await waitFor(() => expect(addIncome).toHaveBeenCalledTimes(1))
    expect(dayjs(vi.mocked(addIncome).mock.calls[0][0].createdAt).format(FMT)).toBe('2026-09-02')
  })

  it('a bad date does not hide the amount error', async () => {
    renderDrawer()
    setDate('')

    fireEvent.click(save())

    expect(await screen.findByTestId('income-drawer-error-amount')).toBeTruthy()
    expect(addIncome).not.toHaveBeenCalled()
  })
})

describe('IncomeDrawer date: Repeat locks the date to today', () => {
  it('Repeat on resets the date to today, disables it and shows the hint', () => {
    renderDrawer()
    setDate('2026-09-01')
    expect(dateInput().value).toBe('2026-09-01')

    fireEvent.change(repeatSelect(), { target: { value: 'week' } })

    expect(dateInput().value).toBe(today())
    expect(dateInput().disabled).toBe(true)
    expect(screen.getByTestId('income-drawer-repeat-hint').textContent).toBe(
      translate('en', 'drawer.repeatStartsToday'),
    )
  })

  it.each(['week', 'month', 'year'] as const)('"%s" disables the date', (unit) => {
    renderDrawer()

    fireEvent.change(repeatSelect(), { target: { value: unit } })

    expect(dateInput().disabled).toBe(true)
  })

  it('Repeat back to none enables the date again, at today, and hides the hint', () => {
    renderDrawer()
    setDate('2026-09-01')
    fireEvent.change(repeatSelect(), { target: { value: 'month' } })

    fireEvent.change(repeatSelect(), { target: { value: 'none' } })

    expect(dateInput().disabled).toBe(false)
    expect(dateInput().value).toBe(today())
    expect(screen.queryByTestId('income-drawer-repeat-hint')).toBeNull()
  })

  it('a repeating save sends no createdAt, even if the date was changed before', async () => {
    renderDrawer()
    setAmount('250')
    setDate('2026-09-01')
    fireEvent.change(repeatSelect(), { target: { value: 'week' } })

    fireEvent.click(save())

    await waitFor(() => expect(addRepeatingIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(addRepeatingIncome).mock.calls[0][0]).not.toHaveProperty('createdAt')
    expect(vi.mocked(addRepeatingIncome).mock.calls[0][1]).toBe('week')
    expect(addIncome).not.toHaveBeenCalled()
  })

  it('a repeating save is not blocked by a date error', async () => {
    renderDrawer()
    setAmount('250')
    setDate('')
    fireEvent.change(repeatSelect(), { target: { value: 'month' } })

    fireEvent.click(save())

    await waitFor(() => expect(addRepeatingIncome).toHaveBeenCalledTimes(1))
    expect(dateError()).toBeNull()
  })
})

describe('IncomeDrawer date: edit mode prefill', () => {
  it('shows the local date of the entry createdAt, not today', () => {
    renderEdit()

    expect(dateInput().value).toBe(ENTRY_DATE)
    expect(dateInput().value).not.toBe(today())
    expect(dateInput().max).toBe(today())
    expect(dateInput().disabled).toBe(false)
  })

  it('a different entry shows its own date', () => {
    renderEdit({ ...ENTRY, createdAt: new Date(2025, 11, 24, 23, 59, 0, 0).toISOString() })

    expect(dateInput().value).toBe('2025-12-24')
  })

  it('shows neither an error nor the Repeat hint', () => {
    renderEdit()

    expect(dateError()).toBeNull()
    expect(screen.queryByTestId('income-drawer-repeat-hint')).toBeNull()
  })
})

describe('IncomeDrawer date: saving an edit', () => {
  it('an untouched date sends no createdAt key', async () => {
    renderEdit()

    fireEvent.click(save())

    await waitFor(() => expect(updateIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateIncome).mock.calls[0][1]).not.toHaveProperty('createdAt')
  })

  it('a changed date sends buildCreatedAt(newDate, initialDate, entry.createdAt)', async () => {
    renderEdit()
    setDate('2026-03-05')

    fireEvent.click(save())

    await waitFor(() => expect(updateIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateIncome).mock.calls[0][0]).toBe('inc-7')
    const patch = vi.mocked(updateIncome).mock.calls[0][1]
    expect(patch.createdAt).toBe(buildCreatedAt('2026-03-05', ENTRY_DATE, ENTRY.createdAt))
    expect(dayjs(patch.createdAt).format(FMT)).toBe('2026-03-05')
    expect(dayjs(patch.createdAt).format('HH:mm:ss.SSS')).toBe('12:30:15.250')
    expect(patch).toMatchObject({ amount: 100, currency: 'UAH', categoryId: 'ic2' })
  })

  it('another new date gives another day with the same time of day', async () => {
    renderEdit()
    setDate('2026-02-28')

    fireEvent.click(save())

    await waitFor(() => expect(updateIncome).toHaveBeenCalledTimes(1))
    const createdAt = vi.mocked(updateIncome).mock.calls[0][1].createdAt
    expect(dayjs(createdAt).format(FMT)).toBe('2026-02-28')
    expect(dayjs(createdAt).format(FMT)).not.toBe('2026-03-05')
    expect(dayjs(createdAt).format('HH:mm:ss.SSS')).toBe('12:30:15.250')
  })

  it('moving the date to today still sends createdAt, with the original time of day', async () => {
    renderEdit()
    setDate(today())

    fireEvent.click(save())

    await waitFor(() => expect(updateIncome).toHaveBeenCalledTimes(1))
    const patch = vi.mocked(updateIncome).mock.calls[0][1]
    expect(patch).toHaveProperty('createdAt')
    expect(patch.createdAt).toBe(buildCreatedAt(today(), ENTRY_DATE, ENTRY.createdAt))
    expect(dayjs(patch.createdAt).format(FMT)).toBe('2026-09-15')
    expect(dayjs(patch.createdAt).format('HH:mm:ss.SSS')).toBe('12:30:15.250')
  })

  it('changing the date and back to the original sends no createdAt', async () => {
    renderEdit()
    setDate('2026-03-01')
    setDate(ENTRY_DATE)

    fireEvent.click(save())

    await waitFor(() => expect(updateIncome).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateIncome).mock.calls[0][1]).not.toHaveProperty('createdAt')
  })

  it('a changed date is sent together with other edits', async () => {
    renderEdit()
    setDate('2026-03-01')
    setAmount('55')

    fireEvent.click(save())

    await waitFor(() => expect(updateIncome).toHaveBeenCalledTimes(1))
    const patch = vi.mocked(updateIncome).mock.calls[0][1]
    expect(patch.amount).toBe(55)
    expect(dayjs(patch.createdAt).format(FMT)).toBe('2026-03-01')
  })
})

describe('IncomeDrawer date: validation in edit mode', () => {
  it('clearing the date shows dateRequired and does not save', async () => {
    renderEdit()
    setDate('')

    fireEvent.click(save())

    expect((await screen.findByTestId('income-drawer-error-createdAt')).textContent).toBe(
      translate('en', 'errors.validation.dateRequired'),
    )
    expect(updateIncome).not.toHaveBeenCalled()
  })

  it('a changed date in the future shows futureDate and does not save', async () => {
    renderEdit()
    setDate(dayjs().add(2, 'day').format(FMT))

    fireEvent.click(save())

    expect((await screen.findByTestId('income-drawer-error-createdAt')).textContent).toBe(
      translate('en', 'errors.validation.futureDate'),
    )
    expect(updateIncome).not.toHaveBeenCalled()
  })

  describe('an entry already dated in the future', () => {
    const FUTURE = dayjs(NOW).add(10, 'day').hour(9).minute(15).second(5).millisecond(0)
    const FUTURE_ENTRY: IncomeEntry = { ...ENTRY, createdAt: FUTURE.toDate().toISOString() }

    it('opens with its future date', () => {
      renderEdit(FUTURE_ENTRY)

      expect(dateInput().value).toBe(FUTURE.format(FMT))
      expect(dateInput().value).toBe('2026-09-25')
    })

    it('saves with the date untouched and sends no createdAt', async () => {
      renderEdit(FUTURE_ENTRY)
      setAmount('77')

      fireEvent.click(save())

      await waitFor(() => expect(updateIncome).toHaveBeenCalledTimes(1))
      const patch = vi.mocked(updateIncome).mock.calls[0][1]
      expect(patch.amount).toBe(77)
      expect(patch).not.toHaveProperty('createdAt')
      expect(dateError()).toBeNull()
    })

    it('moving it to another future date is rejected', async () => {
      renderEdit(FUTURE_ENTRY)
      setDate(dayjs(NOW).add(20, 'day').format(FMT))

      fireEvent.click(save())

      expect((await screen.findByTestId('income-drawer-error-createdAt')).textContent).toBe(
        translate('en', 'errors.validation.futureDate'),
      )
      expect(updateIncome).not.toHaveBeenCalled()
    })

    it('moving it to a past date is accepted', async () => {
      renderEdit(FUTURE_ENTRY)
      setDate('2026-09-01')

      fireEvent.click(save())

      await waitFor(() => expect(updateIncome).toHaveBeenCalledTimes(1))
      const patch = vi.mocked(updateIncome).mock.calls[0][1]
      expect(patch.createdAt).toBe(
        buildCreatedAt('2026-09-01', FUTURE.format(FMT), FUTURE_ENTRY.createdAt),
      )
      expect(dayjs(patch.createdAt).format(FMT)).toBe('2026-09-01')
    })
  })
})
