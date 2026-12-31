// No CONTRACT_GAPs: EntriesTable props and testids (entries-table,
// transactions-select-all, transaction-* and income-* rows, entry-amount,
// data-entry-key / data-kind) are specified in the Interface Contract.
//
// This file moves every case of TransactionsTable.test.tsx and
// IncomeTable.test.tsx (amount / date / category cells, edit / delete, empty
// states, Ukrainian) against EntriesTable with the matching kind, and adds the
// merged-list cases: mixed rows in the given order, the income "+" and the
// positive chart token, kind-specific testids, row keys, selection keys,
// read-only on both kinds, the income empty texts with type=income and the
// below-md layout. `transaction-edit-row` stays asserted absent.
//
// i18n: the UI language is pinned in beforeEach; amounts and dates are built
// with the @/i18n/format helpers and an explicit language. The Ukrainian
// wording of headers and buttons is the Coder's, so those cases assert
// "Ukrainian, not the English text".

import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Category, EntryConversion, Expense, IncomeEntry } from '@/lib/domain'
import type { ListEntry } from '@/lib/transactionsList'
import { setLang, translate } from '@/i18n/core'
import { formatAmount, formatFullDate } from '@/i18n/format'
import { I18nProvider } from '@/i18n/react'
import { buildMemberDirectory } from '@/lib/memberStats'
import { EntriesTable } from '@/components/transactions/EntriesTable'

const fmt2 = (n: number) => formatAmount(n, 'en')

const categories: Array<Category> = [
  { id: 'cat-food', name: 'Food', icon: '🍔' },
  { id: 'cat-transport', name: 'Transport', icon: '🚌' },
]

const txFood: Expense = {
  id: 'tx-1',
  amount: 12.5,
  currency: 'UAH',
  categoryId: 'cat-food',
  description: 'Lunch',
  createdAt: '2026-03-15T12:00:00.000Z',
  category: categories[0],
}

const txTransport: Expense = {
  id: 'tx-2',
  amount: 40,
  currency: 'USD',
  categoryId: 'cat-transport',
  description: 'Taxi',
  createdAt: '2026-04-02T09:30:00.000Z',
  category: categories[1],
}

function entry(overrides: Partial<IncomeEntry> = {}): IncomeEntry {
  return {
    id: 'i1',
    categoryId: 'ic1',
    category: { id: 'ic1', name: 'Salary', icon: '💼' },
    amount: 1000,
    currency: 'UAH',
    createdAt: '2026-03-10T12:00:00.000Z',
    ...overrides,
  }
}

const ex = (e: Expense): ListEntry => ({ kind: 'expense', entry: e })
const inItem = (e: IncomeEntry): ListEntry => ({ kind: 'income', entry: e })

function conversion(overrides: Partial<EntryConversion> = {}): EntryConversion {
  return {
    mainCurrency: 'UAH',
    rate: 41.52,
    mainAmount: 1660.8,
    rateDate: '2026-04-02',
    source: 'nbu',
    ...overrides,
  }
}

function renderTable(
  entries: Array<ListEntry>,
  overrides: Partial<{
    onEdit: (item: ListEntry) => void
    onDelete: (item: ListEntry) => void
    mainCurrency: 'UAH' | 'EUR' | 'USD'
    type: 'expense' | 'income'
  }> = {},
) {
  const onEdit = overrides.onEdit ?? vi.fn<(item: ListEntry) => void>()
  const onDelete = overrides.onDelete ?? vi.fn<(item: ListEntry) => void>()
  const utils = render(
    <EntriesTable
      entries={entries}
      isLoading={false}
      isError={false}
      isDeleting={false}
      mainCurrency={overrides.mainCurrency ?? 'UAH'}
      {...(overrides.type === undefined ? {} : { type: overrides.type })}
      onEdit={onEdit}
      onDelete={onDelete}
    />,
  )
  return { ...utils, onEdit, onDelete }
}

beforeEach(() => {
  setLang('en', { persist: false })
})

afterEach(() => {
  setLang('en', { persist: false })
})

describe('EntriesTable expense amount cell', () => {
  it('shows a main-currency expense as the plain amount with 2 decimals', () => {
    renderTable([ex(txFood)])

    const amount = within(screen.getByTestId('transaction-row')).getByTestId('entry-amount')
    expect(amount.getAttribute('data-state')).toBe('main')
    expect(amount.textContent).toBe(`${fmt2(12.5)} UAH`)
  })

  it('shows a converted expense as "typed ≈ main"', () => {
    renderTable([ex({ ...txTransport, conversion: conversion() })])

    const amount = screen.getByTestId('entry-amount')
    expect(amount.getAttribute('data-state')).toBe('converted')
    expect(amount.textContent).toBe(`${fmt2(40)} USD ≈ ${fmt2(1660.8)} UAH`)
  })

  it('shows an expense without a conversion as "rate pending"', () => {
    renderTable([ex(txTransport)])

    const amount = screen.getByTestId('entry-amount')
    expect(amount.getAttribute('data-state')).toBe('pending')
    expect(amount.textContent).toBe(`${fmt2(40)} USD · rate pending`)
  })

  it('renders one amount per row, each judged on its own conversion', () => {
    renderTable([
      ex(txFood),
      ex({ ...txTransport, conversion: conversion() }),
      ex({ ...txTransport, id: 'tx-3' }),
    ])

    const states = screen
      .getAllByTestId('entry-amount')
      .map((el) => el.getAttribute('data-state'))
    expect(states).toEqual(['main', 'converted', 'pending'])
  })

  it('follows the mainCurrency prop', () => {
    renderTable([ex(txFood)], { mainCurrency: 'EUR' })

    expect(screen.getByTestId('entry-amount').getAttribute('data-state')).toBe('pending')
  })

  it('no longer prefixes a currency symbol', () => {
    renderTable([ex(txFood), ex(txTransport)])

    const text = screen.getAllByTestId('transaction-row')[0].textContent
    expect(text).not.toContain('₴')
    expect(screen.getAllByTestId('transaction-row')[1].textContent).not.toContain('$')
  })
})

describe('EntriesTable date cell', () => {
  it('shows the full date with the English month on expense rows', () => {
    renderTable([ex(txFood), ex(txTransport)])

    const rows = screen.getAllByTestId('transaction-row')
    expect(rows[0].textContent).toContain(formatFullDate(txFood.createdAt, 'en'))
    expect(rows[1].textContent).toContain(formatFullDate(txTransport.createdAt, 'en'))
    expect(formatFullDate(txFood.createdAt, 'en')).not.toBe(
      formatFullDate(txTransport.createdAt, 'en'),
    )
  })

  it('shows the full date with the English month on income rows', () => {
    const first = entry()
    const second = entry({ id: 'i2', createdAt: '2026-05-20T12:00:00.000Z' })
    renderTable([inItem(first), inItem(second)])

    const rows = screen.getAllByTestId('income-row')
    expect(rows[0].textContent).toContain(formatFullDate(first.createdAt, 'en'))
    expect(rows[1].textContent).toContain(formatFullDate(second.createdAt, 'en'))
    expect(rows[0].textContent).not.toContain(formatFullDate(second.createdAt, 'en'))
  })
})

describe('EntriesTable header', () => {
  it('has a Category column and no Source column', () => {
    renderTable([inItem(entry())])

    expect(screen.getByText('Category')).toBeTruthy()
    expect(screen.queryByText('Source')).toBeNull()
  })
})

describe('EntriesTable expense edit button', () => {
  it('calls onEdit with the expense item of the clicked row', () => {
    const { onEdit } = renderTable([ex(txFood), ex(txTransport)])

    fireEvent.click(screen.getAllByTestId('transaction-edit-button')[0])

    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(onEdit).toHaveBeenCalledWith({ kind: 'expense', entry: txFood })
  })

  it('calls onEdit with the expense of another row', () => {
    const { onEdit } = renderTable([ex(txFood), ex(txTransport)])

    fireEvent.click(screen.getAllByTestId('transaction-edit-button')[1])

    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(onEdit).toHaveBeenCalledWith({ kind: 'expense', entry: txTransport })
  })

  it('has an accessible name', () => {
    renderTable([ex(txFood)])

    expect(screen.getByTestId('transaction-edit-button').getAttribute('aria-label')).toBe(
      'Edit transaction',
    )
  })

  it('never turns the row into an inline editor', () => {
    renderTable([ex(txFood), ex(txTransport)])

    fireEvent.click(screen.getAllByTestId('transaction-edit-button')[0])

    expect(screen.queryByTestId('transaction-edit-row')).toBeNull()
    for (const id of [
      'edit-date-input',
      'edit-amount-input',
      'edit-currency-select',
      'edit-category-select',
      'edit-description-input',
      'edit-save-button',
      'edit-cancel-button',
      'edit-error-amount',
    ]) {
      expect(screen.queryByTestId(id)).toBeNull()
    }
    expect(screen.getAllByTestId('transaction-row')).toHaveLength(2)
  })

  it('keeps the delete buttons enabled after an edit click', () => {
    renderTable([ex(txFood), ex(txTransport)])

    fireEvent.click(screen.getAllByTestId('transaction-edit-button')[0])

    const deleteButtons = screen.getAllByTestId<HTMLButtonElement>('transaction-delete-button')
    expect(deleteButtons).toHaveLength(2)
    expect(deleteButtons[0].disabled).toBe(false)
    expect(deleteButtons[1].disabled).toBe(false)
  })

  it('does not call onDelete when editing', () => {
    const { onDelete } = renderTable([ex(txFood)])

    fireEvent.click(screen.getByTestId('transaction-edit-button'))

    expect(onDelete).not.toHaveBeenCalled()
  })

  it('disables the delete buttons while a delete runs, but not the edit buttons', () => {
    render(
      <EntriesTable
        entries={[ex(txFood), inItem(entry())]}
        isLoading={false}
        isError={false}
        isDeleting
        mainCurrency="UAH"
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />,
    )

    expect(screen.getByTestId<HTMLButtonElement>('transaction-delete-button').disabled).toBe(true)
    expect(screen.getByTestId<HTMLButtonElement>('income-delete-button').disabled).toBe(true)
    expect(screen.getByTestId<HTMLButtonElement>('transaction-edit-button').disabled).toBe(false)
    expect(screen.getByTestId<HTMLButtonElement>('income-edit-button').disabled).toBe(false)
  })
})

describe('EntriesTable delete confirm', () => {
  it('an expense row asks first, then calls onDelete with its item', () => {
    const { onDelete } = renderTable([ex(txFood), ex(txTransport)])

    fireEvent.click(screen.getAllByTestId('transaction-delete-button')[1])
    expect(onDelete).not.toHaveBeenCalled()
    expect(screen.getByText(translate('en', 'drawer.deleteDescription'))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: translate('en', 'common.delete') }))

    expect(onDelete).toHaveBeenCalledTimes(1)
    expect(onDelete).toHaveBeenCalledWith({ kind: 'expense', entry: txTransport })
  })

  it('an income row asks with the income text, then calls onDelete with its item', () => {
    const { onDelete } = renderTable([inItem(entry({ id: 'a' })), inItem(entry({ id: 'b' }))])

    fireEvent.click(screen.getAllByTestId('income-delete-button')[0])
    expect(onDelete).not.toHaveBeenCalled()
    expect(screen.getByText(translate('en', 'income.deleteDescription'))).toBeTruthy()
    expect(screen.queryByText(translate('en', 'drawer.deleteDescription'))).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: translate('en', 'common.delete') }))

    expect(onDelete).toHaveBeenCalledTimes(1)
    expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ kind: 'income' }))
    expect(vi.mocked(onDelete).mock.calls[0][0].entry.id).toBe('a')
  })

  it('cancel does not delete', () => {
    const { onDelete } = renderTable([ex(txFood)])

    fireEvent.click(screen.getByTestId('transaction-delete-button'))
    fireEvent.click(screen.getByRole('button', { name: translate('en', 'common.cancel') }))

    expect(onDelete).not.toHaveBeenCalled()
  })

  it('the delete buttons are named per kind', () => {
    renderTable([ex(txFood), inItem(entry())])

    expect(screen.getByTestId('transaction-delete-button').getAttribute('aria-label')).toBe(
      translate('en', 'transactions.delete'),
    )
    expect(screen.getByTestId('income-delete-button').getAttribute('aria-label')).toBe(
      translate('en', 'income.delete'),
    )
  })
})

describe('EntriesTable income category cell', () => {
  it('shows the category icon and name', () => {
    renderTable([inItem(entry())])

    const cell = screen.getByTestId('income-row-category')
    expect(cell.textContent).toContain('💼')
    expect(cell.textContent).toContain('Salary')
  })

  it('shows a different category name for a different entry', () => {
    renderTable([
      inItem(
        entry({
          id: 'i2',
          categoryId: 'ic2',
          category: { id: 'ic2', name: 'Gifts', icon: '🎁' },
        }),
      ),
    ])

    const cell = screen.getByTestId('income-row-category')
    expect(cell.textContent).toContain('Gifts')
    expect(cell.textContent).toContain('🎁')
    expect(cell.textContent).not.toContain('Salary')
  })

  it('shows only the name for a category without an icon', () => {
    renderTable([inItem(entry({ category: { id: 'ic1', name: 'Salary', icon: null } }))])

    expect(screen.getByTestId('income-row-category').textContent.trim()).toBe('Salary')
  })

  it('prefers the category name over a leftover legacy source', () => {
    renderTable([inItem(entry({ source: 'Old text' }))])

    const cell = screen.getByTestId('income-row-category')
    expect(cell.textContent).toContain('Salary')
    expect(cell.textContent).not.toContain('Old text')
  })

  it('falls back to the legacy source for an unconverted record', () => {
    renderTable([
      inItem(entry({ categoryId: '', category: undefined, source: '  Freelance gig ' })),
    ])

    const cell = screen.getByTestId('income-row-category')
    expect(cell.textContent).toContain('Freelance gig')
    expect(cell.textContent).not.toContain('Uncategorized')
  })

  it('falls back to Uncategorized when there is no category and no source', () => {
    renderTable([inItem(entry({ categoryId: '', category: undefined }))])

    expect(screen.getByTestId('income-row-category').textContent).toContain('Uncategorized')
  })

  it('treats a blank legacy source as missing', () => {
    renderTable([inItem(entry({ categoryId: '', category: undefined, source: '   ' }))])

    expect(screen.getByTestId('income-row-category').textContent).toContain('Uncategorized')
  })
})

describe('EntriesTable income amount cell', () => {
  it('shows a main-currency entry as "+" and the plain amount with 2 decimals', () => {
    renderTable([inItem(entry())])

    const amount = within(screen.getByTestId('income-row')).getByTestId('entry-amount')
    expect(amount.getAttribute('data-state')).toBe('main')
    expect(amount.textContent).toBe(`+${fmt2(1000)} UAH`)
  })

  it('shows a converted entry as "+typed ≈ main"', () => {
    renderTable([
      inItem(
        entry({
          amount: 500,
          currency: 'EUR',
          conversion: conversion({ rate: 45.1, mainAmount: 22550, rateDate: '2026-03-10' }),
        }),
      ),
    ])

    const amount = screen.getByTestId('entry-amount')
    expect(amount.getAttribute('data-state')).toBe('converted')
    expect(amount.textContent).toBe(`+${fmt2(500)} EUR ≈ ${fmt2(22550)} UAH`)
  })

  it('shows an entry without a conversion as "rate pending"', () => {
    renderTable([inItem(entry({ amount: 500, currency: 'EUR' }))])

    const amount = screen.getByTestId('entry-amount')
    expect(amount.getAttribute('data-state')).toBe('pending')
    expect(amount.textContent).toContain(`${fmt2(500)} EUR`)
    expect(amount.textContent).toContain('rate pending')
  })

  it('no longer prefixes a currency symbol', () => {
    renderTable([inItem(entry({ currency: 'EUR', amount: 5 }))])

    expect(screen.getByTestId('income-row').textContent).not.toContain('€')
  })

  it('uses the positive chart token on income and nothing of it on expenses', () => {
    renderTable([inItem(entry()), ex(txFood)])

    const incomeAmount = within(screen.getByTestId('income-row')).getByTestId('entry-amount')
    const expenseAmount = within(screen.getByTestId('transaction-row')).getByTestId('entry-amount')
    expect(incomeAmount.className.split(/\s+/)).toContain('text-chart-positive')
    expect(expenseAmount.className.split(/\s+/)).not.toContain('text-chart-positive')
    expect(expenseAmount.textContent.startsWith('+')).toBe(false)
    expect(incomeAmount.textContent.startsWith('+')).toBe(true)
  })

  it('every income row has the "+", every expense row has none', () => {
    renderTable([
      inItem(entry({ id: 'a', amount: 1 })),
      ex(txFood),
      inItem(entry({ id: 'b', amount: 2 })),
      ex({ ...txFood, id: 'tx-9' }),
    ])

    const signs = screen
      .getAllByTestId('entry-amount')
      .map((el) => (el.textContent.startsWith('+') ? '+' : ''))
    expect(signs).toEqual(['+', '', '+', ''])
  })
})

describe('EntriesTable rows', () => {
  it('renders one income-row per entry, in the given order', () => {
    renderTable([
      inItem(entry({ id: 'a', amount: 10 })),
      inItem(
        entry({
          id: 'b',
          amount: 20,
          categoryId: 'ic2',
          category: { id: 'ic2', name: 'Gifts', icon: null },
        }),
      ),
      inItem(entry({ id: 'c', amount: 30, categoryId: '', category: undefined })),
    ])

    const rows = screen.getAllByTestId('income-row')
    expect(rows).toHaveLength(3)
    const label = (i: number) => within(rows[i]).getByTestId('income-row-category').textContent
    expect(label(0)).toContain('Salary')
    expect(label(1)).toContain('Gifts')
    expect(label(2)).toContain('Uncategorized')
    expect(rows[0].textContent).toContain(fmt2(10))
    expect(rows[1].textContent).toContain(fmt2(20))
  })

  it('renders both kinds in the given order, each with its own testids', () => {
    renderTable([
      inItem(entry({ id: 'i-new', createdAt: '2026-05-01T12:00:00.000Z' })),
      ex(txTransport),
      inItem(entry({ id: 'i-old' })),
      ex(txFood),
    ])

    const keys = Array.from(
      screen.getByTestId('entries-table').querySelectorAll('[data-entry-key]'),
    ).map((el) => el.getAttribute('data-entry-key'))
    expect(keys).toEqual(['income-i-new', 'expense-tx-2', 'income-i-old', 'expense-tx-1'])
    expect(screen.getAllByTestId('income-row')).toHaveLength(2)
    expect(screen.getAllByTestId('transaction-row')).toHaveLength(2)
  })

  it('rows carry the kind and the kind-prefixed key', () => {
    renderTable([ex(txFood), inItem(entry({ id: 'i9' }))])

    const expenseRow = screen.getByTestId('transaction-row')
    const incomeRow = screen.getByTestId('income-row')
    expect(expenseRow.getAttribute('data-kind')).toBe('expense')
    expect(expenseRow.getAttribute('data-entry-key')).toBe('expense-tx-1')
    expect(incomeRow.getAttribute('data-kind')).toBe('income')
    expect(incomeRow.getAttribute('data-entry-key')).toBe('income-i9')
  })

  it('an expense and an income entry with the same id are two distinct rows', () => {
    renderTable([ex({ ...txFood, id: 'same' }), inItem(entry({ id: 'same' }))])

    expect(screen.getAllByTestId('transaction-row')).toHaveLength(1)
    expect(screen.getAllByTestId('income-row')).toHaveLength(1)
    expect(screen.getByTestId('transaction-row').getAttribute('data-entry-key')).toBe('expense-same')
    expect(screen.getByTestId('income-row').getAttribute('data-entry-key')).toBe('income-same')
  })

  it('an income row has no expense-only testids and the other way round', () => {
    renderTable([ex(txFood), inItem(entry())])

    expect(within(screen.getByTestId('income-row')).queryByTestId('transaction-edit-button')).toBeNull()
    expect(within(screen.getByTestId('transaction-row')).queryByTestId('income-edit-button')).toBeNull()
    expect(within(screen.getByTestId('transaction-row')).queryByTestId('income-row-category')).toBeNull()
  })

  it('renders no row while loading, on error or when empty', () => {
    const { rerender } = render(
      <EntriesTable
        entries={[]}
        isLoading
        isError={false}
        isDeleting={false}
        mainCurrency="UAH"
        onDelete={vi.fn()}
        onEdit={vi.fn()}
      />,
    )
    expect(screen.queryAllByTestId('income-row')).toHaveLength(0)
    expect(screen.queryAllByTestId('transaction-row')).toHaveLength(0)

    rerender(
      <EntriesTable
        entries={[]}
        isLoading={false}
        isError
        isDeleting={false}
        mainCurrency="UAH"
        onDelete={vi.fn()}
        onEdit={vi.fn()}
      />,
    )
    expect(screen.queryAllByTestId('income-row')).toHaveLength(0)
    expect(screen.getByText(translate('en', 'transactions.loadFailed'))).toBeTruthy()

    rerender(
      <EntriesTable
        entries={[]}
        isLoading={false}
        isError={false}
        isDeleting={false}
        mainCurrency="UAH"
        type="income"
        onDelete={vi.fn()}
        onEdit={vi.fn()}
      />,
    )
    expect(screen.queryAllByTestId('income-row')).toHaveLength(0)
    expect(screen.getByText('No income recorded yet')).toBeTruthy()
  })
})

describe('EntriesTable empty state', () => {
  function renderEmpty(type?: 'expense' | 'income') {
    return renderTable([], type === undefined ? {} : { type })
  }

  it('with All it shows the transactions empty texts', () => {
    renderEmpty()

    expect(screen.getByText(translate('en', 'transactions.emptyTitle'))).toBeTruthy()
    expect(screen.getByText(translate('en', 'transactions.emptyHint'))).toBeTruthy()
    expect(screen.queryByText(translate('en', 'income.emptyTitle'))).toBeNull()
  })

  it('with type=expense it shows the transactions empty texts', () => {
    renderEmpty('expense')

    expect(screen.getByText(translate('en', 'transactions.emptyTitle'))).toBeTruthy()
    expect(screen.queryByText(translate('en', 'income.emptyTitle'))).toBeNull()
  })

  it('with type=income it shows the income empty texts', () => {
    renderEmpty('income')

    expect(screen.getByText(translate('en', 'income.emptyTitle'))).toBeTruthy()
    expect(screen.getByText(translate('en', 'income.emptyHint'))).toBeTruthy()
    expect(screen.queryByText(translate('en', 'transactions.emptyTitle'))).toBeNull()
  })
})

describe('EntriesTable income edit action', () => {
  it('renders one edit button per row', () => {
    renderTable([inItem(entry({ id: 'a' })), inItem(entry({ id: 'b' })), inItem(entry({ id: 'c' }))])

    expect(screen.getAllByTestId('income-edit-button')).toHaveLength(3)
  })

  it('renders no edit button without rows', () => {
    renderTable([])

    expect(screen.queryAllByTestId('income-edit-button')).toHaveLength(0)
  })

  it('calls onEdit with the income item of the clicked row only', () => {
    const onEdit = vi.fn<(item: ListEntry) => void>()
    renderTable(
      [inItem(entry({ id: 'a', amount: 10 })), inItem(entry({ id: 'b', amount: 20 }))],
      { onEdit },
    )

    fireEvent.click(screen.getAllByTestId('income-edit-button')[1])

    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(onEdit).toHaveBeenCalledWith({
      kind: 'income',
      entry: expect.objectContaining({ id: 'b', amount: 20 }),
    })
    fireEvent.click(screen.getAllByTestId('income-edit-button')[0])
    expect(onEdit).toHaveBeenLastCalledWith({
      kind: 'income',
      entry: expect.objectContaining({ id: 'a' }),
    })
  })

  it('labels the button with the edit title', () => {
    renderTable([inItem(entry())])

    const button = screen.getByTestId('income-edit-button')
    expect(button.getAttribute('aria-label')).toBe(translate('en', 'income.editTitle'))
    expect(button.getAttribute('title')).toBe(translate('en', 'income.editTitle'))
  })

  it('is enabled by default and does not delete', () => {
    const { onDelete } = renderTable([inItem(entry())])

    const button = screen.getByTestId<HTMLButtonElement>('income-edit-button')
    expect(button.disabled).toBe(false)
    fireEvent.click(button)
    expect(onDelete).not.toHaveBeenCalled()
  })
})

describe('EntriesTable read-only', () => {
  function renderReadOnly(onEdit = vi.fn<(item: ListEntry) => void>()) {
    render(
      <EntriesTable
        entries={[ex(txFood), inItem(entry())]}
        isLoading={false}
        isError={false}
        isDeleting={false}
        mainCurrency="UAH"
        onDelete={vi.fn()}
        onEdit={onEdit}
        readOnly
        selection={{ selected: new Set(), onToggle: vi.fn(), onToggleAll: vi.fn() }}
        onMove={vi.fn()}
        moveLabel="Move"
      />,
    )
    return onEdit
  }

  it('disables edit, delete, move and select on both kinds', () => {
    renderReadOnly()

    for (const id of [
      'transaction-edit-button',
      'income-edit-button',
      'transaction-delete-button',
      'income-delete-button',
      'transaction-move-button',
      'income-move-button',
    ]) {
      expect(screen.getByTestId<HTMLButtonElement>(id).disabled, id).toBe(true)
    }
    expect(screen.getByTestId<HTMLInputElement>('transaction-select').disabled).toBe(true)
    expect(screen.getByTestId<HTMLInputElement>('income-select').disabled).toBe(true)
    expect(screen.getByTestId<HTMLInputElement>('transactions-select-all').disabled).toBe(true)
  })

  it('does not call onEdit from a disabled income edit button', () => {
    const onEdit = renderReadOnly()

    fireEvent.click(screen.getByTestId('income-edit-button'))
    fireEvent.click(screen.getByTestId('transaction-edit-button'))

    expect(onEdit).not.toHaveBeenCalled()
  })

  it('without readOnly the same controls are enabled', () => {
    render(
      <EntriesTable
        entries={[ex(txFood), inItem(entry())]}
        isLoading={false}
        isError={false}
        isDeleting={false}
        mainCurrency="UAH"
        onDelete={vi.fn()}
        onEdit={vi.fn()}
        selection={{ selected: new Set(), onToggle: vi.fn(), onToggleAll: vi.fn() }}
        onMove={vi.fn()}
      />,
    )

    for (const id of [
      'transaction-edit-button',
      'income-edit-button',
      'transaction-delete-button',
      'income-delete-button',
      'transaction-move-button',
      'income-move-button',
    ]) {
      expect(screen.getByTestId<HTMLButtonElement>(id).disabled, id).toBe(false)
    }
  })
})

describe('EntriesTable selection and move', () => {
  const memberDirectory = buildMemberDirectory(
    [
      { id: 'u-me', displayName: 'Andrii', color: 'var(--chart-1)' },
      { id: 'u-olena', displayName: 'Olena', color: 'var(--chart-2)' },
    ],
    ['u-me', 'u-olena'],
    'u-me',
  )
  const eMe: Expense = { ...txFood, id: 'f1', paidBy: 'u-me' }
  const iOlena: IncomeEntry = entry({ id: 'f2', paidBy: 'u-olena' })

  function renderSelectable(extra: Partial<Parameters<typeof EntriesTable>[0]> = {}) {
    const onToggle = vi.fn<(key: string) => void>()
    const onToggleAll = vi.fn()
    const onMove = vi.fn<(item: ListEntry) => void>()
    render(
      <EntriesTable
        entries={[ex(eMe), inItem(iOlena)]}
        onDelete={() => undefined}
        onEdit={() => undefined}
        members={memberDirectory}
        selection={{ selected: new Set(['income:f2']), onToggle, onToggleAll }}
        onMove={onMove}
        moveLabel="Move to Personal"
        {...extra}
      />,
    )
    return { onToggle, onToggleAll, onMove }
  }

  it('reflects the selected keys per kind and reports `${kind}:${id}` keys on toggle', () => {
    const { onToggle, onToggleAll } = renderSelectable()

    const expenseBox = screen.getByTestId<HTMLInputElement>('transaction-select')
    const incomeBox = screen.getByTestId<HTMLInputElement>('income-select')
    expect(expenseBox.checked).toBe(false)
    expect(incomeBox.checked).toBe(true)
    fireEvent.click(expenseBox)
    expect(onToggle).toHaveBeenLastCalledWith('expense:f1')
    fireEvent.click(incomeBox)
    expect(onToggle).toHaveBeenLastCalledWith('income:f2')
    fireEvent.click(screen.getByTestId('transactions-select-all'))
    expect(onToggleAll).toHaveBeenCalledTimes(1)
  })

  it('the same id of the other kind is not selected', () => {
    render(
      <EntriesTable
        entries={[ex({ ...txFood, id: 'same' }), inItem(entry({ id: 'same' }))]}
        onDelete={() => undefined}
        onEdit={() => undefined}
        selection={{
          selected: new Set(['expense:same']),
          onToggle: vi.fn(),
          onToggleAll: vi.fn(),
        }}
      />,
    )

    expect(screen.getByTestId<HTMLInputElement>('transaction-select').checked).toBe(true)
    expect(screen.getByTestId<HTMLInputElement>('income-select').checked).toBe(false)
  })

  it('select-all is checked only when every row of both kinds is selected', () => {
    render(
      <EntriesTable
        entries={[ex(eMe), inItem(iOlena)]}
        onDelete={() => undefined}
        onEdit={() => undefined}
        selection={{
          selected: new Set(['expense:f1', 'income:f2']),
          onToggle: vi.fn(),
          onToggleAll: vi.fn(),
        }}
      />,
    )

    expect(screen.getByTestId<HTMLInputElement>('transactions-select-all').checked).toBe(true)
  })

  it('select-all is not checked while one kind is missing from the selection', () => {
    renderSelectable()

    expect(screen.getByTestId<HTMLInputElement>('transactions-select-all').checked).toBe(false)
  })

  it('calls onMove with the item of the row and uses the label, for both kinds', () => {
    const { onMove } = renderSelectable()

    const expenseButton = screen.getByTestId('transaction-move-button')
    const incomeButton = screen.getByTestId('income-move-button')
    fireEvent.click(incomeButton)
    expect(onMove).toHaveBeenLastCalledWith({ kind: 'income', entry: iOlena })
    fireEvent.click(expenseButton)
    expect(onMove).toHaveBeenLastCalledWith({ kind: 'expense', entry: eMe })
    expect(expenseButton.getAttribute('aria-label') ?? expenseButton.textContent).toContain(
      'Move to Personal',
    )
    expect(incomeButton.getAttribute('aria-label') ?? incomeButton.textContent).toContain(
      'Move to Personal',
    )
  })

  it('moveDisabled disables the move buttons only', () => {
    renderSelectable({ moveDisabled: true })

    expect(screen.getByTestId<HTMLButtonElement>('transaction-move-button').disabled).toBe(true)
    expect(screen.getByTestId<HTMLButtonElement>('income-move-button').disabled).toBe(true)
    expect(screen.getByTestId<HTMLButtonElement>('transaction-edit-button').disabled).toBe(false)
    expect(screen.getByTestId<HTMLButtonElement>('income-edit-button').disabled).toBe(false)
  })

  it('shows a member chip per row that has a payer, for both kinds', () => {
    renderSelectable()

    const chips = screen.getAllByTestId('member-chip')
    expect(chips.map((c) => c.getAttribute('data-member-id')).sort()).toEqual(['u-me', 'u-olena'])
    expect(within(screen.getByTestId('income-row')).getAllByTestId('member-chip')).toHaveLength(1)
  })

  it('without the optional props nothing extra renders', () => {
    render(
      <EntriesTable
        entries={[ex(eMe), inItem(iOlena)]}
        onDelete={() => undefined}
        onEdit={() => undefined}
      />,
    )

    expect(screen.queryByTestId('member-chip')).toBeNull()
    expect(screen.queryByTestId('transaction-select')).toBeNull()
    expect(screen.queryByTestId('income-select')).toBeNull()
    expect(screen.queryByTestId('transactions-select-all')).toBeNull()
    expect(screen.queryByTestId('transaction-move-button')).toBeNull()
    expect(screen.queryByTestId('income-move-button')).toBeNull()
    expect(screen.queryByTestId('income-select-all')).toBeNull()
  })
})

describe('EntriesTable layout below md', () => {
  it('uses one table that turns into a block layout below md (no second copy)', () => {
    renderTable([ex(txFood), inItem(entry())])

    const table = screen.getByTestId('entries-table')
    expect(table.tagName).toBe('TABLE')
    expect(table.className.split(/\s+/)).toContain('max-md:block')
    expect(screen.getAllByTestId('entries-table')).toHaveLength(1)
    const header = table.querySelector('thead')
    expect(header?.className.split(/\s+/)).toEqual(
      expect.arrayContaining(['hidden', 'md:table-header-group']),
    )
    expect(table.querySelector('tbody')?.className.split(/\s+/)).toContain('max-md:block')
    for (const row of screen.getAllByTestId(/^(transaction|income)-row$/)) {
      expect(row.className.split(/\s+/)).toContain('md:table-row')
      expect(row.className.split(/\s+/)).toContain('grid')
    }
  })

  it('mounts each entry exactly once, with no hidden / lg:hidden duplicate', () => {
    renderTable([ex(txFood), ex(txTransport), inItem(entry())])

    expect(screen.getAllByTestId('transaction-row')).toHaveLength(2)
    expect(screen.getAllByTestId('income-row')).toHaveLength(1)
    expect(screen.getAllByTestId('transaction-edit-button')).toHaveLength(2)
    const table = screen.getByTestId('entries-table')
    for (const el of Array.from(table.querySelectorAll('[data-entry-key]'))) {
      const classes = (el.getAttribute('class') ?? '').split(/\s+/)
      expect(classes).not.toContain('lg:hidden')
    }
  })

  const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/)

  it('shows the description on phones too, once, in expense and income rows', () => {
    renderTable([ex(txFood), inItem(entry({ description: 'March salary' }))])

    for (const [rowId, text] of [
      ['transaction-row', 'Lunch'],
      ['income-row', 'March salary'],
    ]) {
      const row = within(screen.getByTestId(rowId))
      expect(row.getAllByText(text)).toHaveLength(1)
      const classes = classesOf(row.getByTestId('entry-description'))
      expect(classes).not.toContain('hidden')
      expect(classes).not.toContain('max-md:hidden')
      expect(classes).toContain('max-md:row-start-2')
    }
  })

  it('a long description wraps to at most two lines on phones and is kept whole in the DOM', () => {
    const description = 'Lunch with Anna and the whole team after the quarterly review, '.repeat(4)
    renderTable([ex({ ...txFood, description })])

    const cell = screen.getByTestId('entry-description')
    expect(cell.textContent).toBe(description)
    expect(classesOf(cell)).toContain('max-md:whitespace-normal')
    expect(classesOf(cell.querySelector('span') as Element)).toEqual(
      expect.arrayContaining(['max-md:line-clamp-2', 'max-md:wrap-anywhere']),
    )
  })

  it('an entry without a description takes no extra line on phones, and shows "-" from md', () => {
    renderTable([ex({ ...txFood, description: undefined }), inItem(entry({ description: '' }))])

    const cells = screen.getAllByTestId('entry-description')
    expect(cells).toHaveLength(2)
    for (const cell of cells) {
      expect(cell.textContent).toBe('-')
      expect(classesOf(cell)).toContain('max-md:hidden')
      expect(classesOf(cell)).not.toContain('hidden')
    }
  })

  it('with selection the description stays in the column of the category', () => {
    render(
      <EntriesTable
        entries={[ex(txFood)]}
        onEdit={() => undefined}
        onDelete={() => undefined}
        selection={{ selected: new Set(), onToggle: vi.fn(), onToggleAll: vi.fn() }}
      />,
    )

    expect(classesOf(screen.getByTestId('entry-description'))).toContain('max-md:col-start-2')
  })
})

describe('EntriesTable in Ukrainian', () => {
  function renderUk(entries: Array<ListEntry>) {
    return render(
      <I18nProvider initialLang="uk">
        <EntriesTable
          entries={entries}
          isLoading={false}
          isError={false}
          isDeleting={false}
          mainCurrency="UAH"
          onEdit={vi.fn()}
          onDelete={vi.fn()}
        />
      </I18nProvider>,
    )
  }

  it('shows amounts with грн and Ukrainian separators', () => {
    renderUk([ex(txFood), ex({ ...txTransport, conversion: conversion() })])

    const amounts = screen.getAllByTestId('entry-amount').map((el) => el.textContent)
    expect(amounts[0]).toBe('12,50 грн')
    expect(amounts[1]).toMatch(/^40,00 USD ≈ 1\s660,80 грн$/u)
  })

  it('shows an income amount with "+" and грн', () => {
    renderUk([inItem(entry({ amount: 1234.5 }))])

    expect(screen.getByTestId('entry-amount').textContent).toMatch(/^\+1\s234,50 грн$/u)
  })

  it('shows the date with the Ukrainian month', () => {
    renderUk([ex(txFood), ex(txTransport)])

    const rows = screen.getAllByTestId('transaction-row')
    expect(rows[0].textContent).toContain(formatFullDate(txFood.createdAt, 'uk'))
    expect(rows[0].textContent).toContain('бер.')
    expect(rows[0].textContent).not.toContain(formatFullDate(txFood.createdAt, 'en'))
    expect(rows[1].textContent).toContain('квіт.')
  })

  it('shows the income date with the Ukrainian month', () => {
    const row = entry()
    renderUk([inItem(row)])

    const text = screen.getByTestId('income-row').textContent
    expect(text).toContain(formatFullDate(row.createdAt, 'uk'))
    expect(text).toContain('бер.')
    expect(text).not.toContain(formatFullDate(row.createdAt, 'en'))
  })

  it('translates the edit and delete buttons', () => {
    renderUk([ex(txFood)])

    const edit = screen.getByTestId('transaction-edit-button').getAttribute('aria-label') ?? ''
    const remove = screen.getByTestId('transaction-delete-button').getAttribute('aria-label') ?? ''
    expect(edit).toMatch(/[Ѐ-ӿ]/)
    expect(edit).not.toBe('Edit transaction')
    expect(remove).toMatch(/[Ѐ-ӿ]/)
    expect(remove).not.toBe(edit)
  })

  it('keeps the user data as typed', () => {
    renderUk([ex(txFood)])

    const row = screen.getByTestId('transaction-row').textContent
    expect(row).toContain('Food')
    expect(row).toContain('Lunch')
  })

  it('translates the header and the Uncategorized fallback, and keeps category names as typed', () => {
    renderUk([inItem(entry()), inItem(entry({ id: 'i2', categoryId: '', category: undefined }))])

    expect(screen.queryByText('Category')).toBeNull()
    const cells = screen.getAllByTestId('income-row-category').map((c) => c.textContent)
    expect(cells[0]).toContain('Salary')
    expect(cells[1]).toMatch(/[Ѐ-ӿ]/)
    expect(cells[1]).not.toContain('Uncategorized')
  })

  it('translates the income edit button label', () => {
    renderUk([inItem(entry())])

    const label = screen.getByTestId('income-edit-button').getAttribute('aria-label')
    expect(label).toMatch(/[Ѐ-ӿ]/)
    expect(label).not.toBe(translate('en', 'income.editTitle'))
  })

  it('translates the empty state', () => {
    render(
      <I18nProvider initialLang="uk">
        <EntriesTable
          entries={[]}
          type="income"
          onEdit={vi.fn()}
          onDelete={vi.fn()}
          mainCurrency="UAH"
        />
      </I18nProvider>,
    )

    expect(screen.getByText(translate('uk', 'income.emptyTitle'))).toBeTruthy()
    expect(screen.getByText(translate('uk', 'income.emptyHint'))).toBeTruthy()
    expect(screen.queryByText(translate('en', 'income.emptyTitle'))).toBeNull()
    expect(screen.queryAllByTestId('income-row')).toHaveLength(0)
  })
})
