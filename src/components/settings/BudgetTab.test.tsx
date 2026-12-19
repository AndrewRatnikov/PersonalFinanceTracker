// CONTRACT_GAP: the Save button, the limit input and the remove controls of a
// budget row have no data-testid in the Interface Contract; they are queried
// by role/name ("Save", "Remove budget", "Remove") and placeholder ("Limit"),
// one per category in the order of the categories prop.
// (Mobile-layout run: the contract now has budget-row-limit, budget-row-save and
// budget-row-delete; the new layout cases use them, the older cases keep the
// role/placeholder queries unchanged.)
// CONTRACT_GAP: the exact wording of the "saved in another currency" line is
// not fixed ("e.g." in the plan), so only "Saved in <currency>" and
// "converted to <main>" are asserted.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type * as AppSettings from '@/lib/appSettings'
import type { CurrencySettings } from '@/lib/appSettings'
import type { BudgetEntry, Category } from '@/lib/domain'
import { BudgetTab } from '@/components/settings/BudgetTab'
import { getCurrencySettings } from '@/lib/appSettings'
import { deleteBudget, getAllBudgets, upsertBudget } from '@/lib/localDb'

vi.mock('@/lib/localDb', () => ({
  getAllBudgets: vi.fn(),
  upsertBudget: vi.fn(),
  deleteBudget: vi.fn(),
}))
vi.mock('@/lib/appSettings', async (importOriginal) => ({
  ...(await importOriginal<typeof AppSettings>()),
  getCurrencySettings: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const FOOD: Category = { id: 'c1', name: 'Food', icon: '🍔' }
const FUN: Category = { id: 'c2', name: 'Fun', icon: null }

type StoredBudget = BudgetEntry & {
  categoryName: string
  categoryIcon: string | null
}

function stored(overrides: Partial<StoredBudget> = {}): StoredBudget {
  return {
    id: 'b1',
    categoryId: 'c1',
    monthlyLimit: 500,
    currency: 'UAH',
    categoryName: 'Food',
    categoryIcon: '🍔',
    ...overrides,
  }
}

function setSettings(settings: Partial<CurrencySettings> = {}) {
  vi.mocked(getCurrencySettings).mockResolvedValue({
    mainCurrency: 'UAH',
    fetchExchangeRates: true,
    ...settings,
  })
}

function renderTab(categories: Array<Category> = [FOOD, FUN]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <BudgetTab categories={categories} />
    </QueryClientProvider>,
  )
}

const limitInput = (index: number) =>
  screen.getAllByPlaceholderText<HTMLInputElement>('Limit')[index]

const saveButton = (index: number) =>
  screen.getAllByRole<HTMLButtonElement>('button', { name: 'Save' })[index]

async function settled(rows = 2) {
  await waitFor(() => {
    expect(screen.getAllByTestId('budget-row-currency')).toHaveLength(rows)
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getAllBudgets).mockResolvedValue([])
  vi.mocked(upsertBudget).mockResolvedValue(stored())
  vi.mocked(deleteBudget).mockResolvedValue(undefined)
  setSettings()
})

describe('BudgetTab shows the main currency instead of a currency select', () => {
  it('has no currency select on any row', async () => {
    renderTab()

    await settled()
    expect(screen.queryAllByRole('combobox')).toHaveLength(0)
    expect(document.body.textContent).not.toContain('USD')
    expect(document.body.textContent).not.toContain('EUR')
  })

  it('shows the main currency code next to every limit', async () => {
    renderTab()

    await settled()
    for (const el of screen.getAllByTestId('budget-row-currency')) {
      expect(el.textContent).toBe('UAH')
    }
  })

  it('follows the main currency from the settings', async () => {
    setSettings({ mainCurrency: 'EUR' })
    renderTab()

    await waitFor(() => {
      expect(screen.getAllByTestId('budget-row-currency')[0].textContent).toBe('EUR')
    })
    expect(screen.getAllByTestId('budget-row-currency')[1].textContent).toBe('EUR')
  })
})

describe('BudgetTab saves in the main currency', () => {
  it('upserts the typed limit with currency = the main currency', async () => {
    setSettings({ mainCurrency: 'EUR' })
    renderTab()
    await waitFor(() => {
      expect(screen.getAllByTestId('budget-row-currency')[0].textContent).toBe('EUR')
    })

    fireEvent.change(limitInput(1), { target: { value: '150' } })
    fireEvent.click(saveButton(1))

    await waitFor(() => {
      expect(upsertBudget).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(upsertBudget).mock.calls[0][0]).toEqual({
      categoryId: 'c2',
      monthlyLimit: 150,
      currency: 'EUR',
    })
  })

  it('uses UAH when UAH is the main currency (a different value gives a different currency)', async () => {
    renderTab()
    await settled()

    fireEvent.change(limitInput(0), { target: { value: '70' } })
    fireEvent.click(saveButton(0))

    await waitFor(() => {
      expect(upsertBudget).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(upsertBudget).mock.calls[0][0]).toEqual({
      categoryId: 'c1',
      monthlyLimit: 70,
      currency: 'UAH',
    })
  })

  it('keeps Save disabled until the settings have loaded', async () => {
    let resolveSettings: ((value: CurrencySettings) => void) | undefined
    vi.mocked(getCurrencySettings).mockReturnValue(
      new Promise<CurrencySettings>((resolve) => {
        resolveSettings = resolve
      }),
    )
    renderTab()

    await waitFor(() => {
      expect(screen.getAllByPlaceholderText('Limit')).toHaveLength(2)
    })
    fireEvent.change(limitInput(0), { target: { value: '70' } })
    expect(saveButton(0).disabled).toBe(true)

    resolveSettings?.({ mainCurrency: 'UAH', fetchExchangeRates: true })

    await waitFor(() => {
      expect(saveButton(0).disabled).toBe(false)
    })
  })

  it('keeps Save disabled for an empty or non-positive limit', async () => {
    renderTab()
    await settled()

    expect(saveButton(0).disabled).toBe(true)
    fireEvent.change(limitInput(0), { target: { value: '0' } })
    expect(saveButton(0).disabled).toBe(true)
    fireEvent.change(limitInput(0), { target: { value: '5' } })
    expect(saveButton(0).disabled).toBe(false)
  })
})

describe('BudgetTab rows with a stored budget', () => {
  it('shows no extra line for a budget already in the main currency', async () => {
    vi.mocked(getAllBudgets).mockResolvedValue([stored()])
    renderTab([FOOD])

    await waitFor(() => {
      expect(limitInput(0).value).toBe('500')
    })
    await settled(1)
    expect(document.body.textContent).not.toContain('Saved in')
  })

  it('explains a budget stored in another currency, and still shows the main currency', async () => {
    vi.mocked(getAllBudgets).mockResolvedValue([
      stored({ currency: 'USD', monthlyLimit: 100 }),
    ])
    renderTab([FOOD])

    await waitFor(() => {
      expect(document.body.textContent).toContain('Saved in USD')
    })
    expect(document.body.textContent).toContain('converted to UAH')
    expect(screen.getByTestId('budget-row-currency').textContent).toBe('UAH')
  })

  it('names the stored currency of the row', async () => {
    vi.mocked(getAllBudgets).mockResolvedValue([
      stored({ currency: 'EUR', monthlyLimit: 100 }),
    ])
    renderTab([FOOD])

    await waitFor(() => {
      expect(document.body.textContent).toContain('Saved in EUR')
    })
    expect(document.body.textContent).not.toContain('Saved in USD')
  })

  it('saving such a row stores it in the main currency', async () => {
    vi.mocked(getAllBudgets).mockResolvedValue([
      stored({ currency: 'USD', monthlyLimit: 100 }),
    ])
    renderTab([FOOD])
    await waitFor(() => {
      expect(document.body.textContent).toContain('Saved in USD')
    })

    fireEvent.change(limitInput(0), { target: { value: '120' } })
    fireEvent.click(saveButton(0))

    await waitFor(() => {
      expect(upsertBudget).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(upsertBudget).mock.calls[0][0]).toEqual({
      categoryId: 'c1',
      monthlyLimit: 120,
      currency: 'UAH',
    })
  })

  it('removes the budget after confirmation', async () => {
    vi.mocked(getAllBudgets).mockResolvedValue([stored()])
    renderTab([FOOD])
    await waitFor(() => {
      expect(limitInput(0).value).toBe('500')
    })

    fireEvent.click(screen.getByRole('button', { name: 'Remove budget' }))
    expect(deleteBudget).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))

    await waitFor(() => {
      expect(deleteBudget).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(deleteBudget).mock.calls[0][0]).toBe('b1')
  })
})

describe('BudgetTab empty state', () => {
  it('asks for categories first when there are none', async () => {
    renderTab([])

    const tab = await screen.findByTestId('budget-tab')
    expect(tab.textContent).toContain('No categories yet')
    expect(screen.queryAllByTestId('budget-row-currency')).toHaveLength(0)
  })
})

describe('BudgetTab row layout on phones', () => {
  const tokens = (el: Element) =>
    (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

  it('wraps the row below sm and keeps one line from sm up', async () => {
    renderTab()
    await settled()

    const rows = screen.getAllByTestId('budget-row')
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      for (const token of [
        'flex',
        'flex-wrap',
        'items-center',
        'gap-x-3',
        'gap-y-2',
        'sm:flex-nowrap',
        'px-3',
        'py-2.5',
      ]) {
        expect(tokens(row), token).toContain(token)
      }
    }
  })

  it('shows the category name on its own, truncating, with room to shrink', async () => {
    renderTab()
    await settled()

    const names = screen.getAllByTestId('budget-row-name')
    expect(names.map((n) => n.textContent)).toEqual(['Food', 'Fun'])
    for (const name of names) expect(tokens(name)).toContain('truncate')
    const nameBlock = screen.getAllByTestId('budget-row')[0].querySelector('.min-w-0.flex-1')
    expect(nameBlock).not.toBeNull()
    expect(nameBlock?.contains(names[0])).toBe(true)
  })

  it('the controls take a full second line below sm and fit content from sm up', async () => {
    renderTab()
    await settled()

    for (const controls of screen.getAllByTestId('budget-row-controls')) {
      for (const token of ['flex', 'w-full', 'items-center', 'gap-2', 'sm:w-auto']) {
        expect(tokens(controls), token).toContain(token)
      }
    }
  })

  it('the controls hold the limit input, the currency and Save, in the row', async () => {
    renderTab()
    await settled()

    const row = screen.getAllByTestId('budget-row')[0]
    const controls = within(row).getByTestId('budget-row-controls')
    expect(row.contains(controls)).toBe(true)
    expect(controls.contains(within(row).getByTestId('budget-row-limit'))).toBe(true)
    expect(controls.contains(within(row).getByTestId('budget-row-currency'))).toBe(true)
    expect(controls.contains(within(row).getByTestId('budget-row-save'))).toBe(true)
    expect(controls.contains(within(row).getByTestId('budget-row-name'))).toBe(false)
  })

  it('the limit input is 16 px below sm, grows on phones and is w-28 from sm up', async () => {
    renderTab()
    await settled()

    const limit = screen.getAllByTestId('budget-row-limit')[0]
    expect(limit.tagName).toBe('INPUT')
    for (const token of [
      'h-8',
      'min-w-0',
      'flex-1',
      'text-base',
      'sm:w-28',
      'sm:flex-none',
      'sm:text-sm',
    ]) {
      expect(tokens(limit), token).toContain(token)
    }
    expect(tokens(limit)).not.toContain('text-sm')
    expect(tokens(limit)).not.toContain('w-28')
  })

  it('the currency code never shrinks', async () => {
    renderTab()
    await settled()

    for (const el of screen.getAllByTestId('budget-row-currency')) {
      expect(tokens(el)).toContain('shrink-0')
    }
  })

  it('the testids point at the right controls: one limit and Save per row', async () => {
    renderTab()
    await settled()

    const limits = screen.getAllByTestId<HTMLInputElement>('budget-row-limit')
    const saves = screen.getAllByTestId<HTMLButtonElement>('budget-row-save')
    expect(limits).toHaveLength(2)
    expect(saves).toHaveLength(2)
    expect(saves[0].tagName).toBe('BUTTON')
    expect(limits[0]).toBe(limitInput(0))
    expect(saves[1]).toBe(saveButton(1))
  })

  it('the Save testid saves the typed limit of its own row', async () => {
    renderTab()
    await settled()

    fireEvent.change(screen.getAllByTestId('budget-row-limit')[1], { target: { value: '33' } })
    fireEvent.click(screen.getAllByTestId('budget-row-save')[1])

    await waitFor(() => {
      expect(upsertBudget).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(upsertBudget).mock.calls[0][0]).toEqual({
      categoryId: 'c2',
      monthlyLimit: 33,
      currency: 'UAH',
    })
  })

  it('the delete button exists only for a saved budget and sits in the controls', async () => {
    vi.mocked(getAllBudgets).mockResolvedValue([stored()])
    renderTab()
    await settled()

    const rows = screen.getAllByTestId('budget-row')
    const withBudget = within(rows[0])
    const without = within(rows[1])
    expect(withBudget.getByTestId('budget-row-controls').contains(withBudget.getByTestId('budget-row-delete'))).toBe(true)
    expect(without.queryByTestId('budget-row-delete')).toBeNull()
    expect(screen.getAllByTestId('budget-row-delete')).toHaveLength(1)
  })

  it('the delete testid opens the same confirmation as before', async () => {
    vi.mocked(getAllBudgets).mockResolvedValue([stored()])
    renderTab([FOOD])
    await waitFor(() => {
      expect(limitInput(0).value).toBe('500')
    })

    fireEvent.click(screen.getByTestId('budget-row-delete'))
    expect(deleteBudget).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))

    await waitFor(() => {
      expect(deleteBudget).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(deleteBudget).mock.calls[0][0]).toBe('b1')
  })
})
