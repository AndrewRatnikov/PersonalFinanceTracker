// No CONTRACT_GAPs: transaction-recurring-icon and income-recurring-icon, their
// title and the optional recurringId / occurrenceDate fields are specified in
// the Interface Contract (component: EntriesTable). Every case of
// TransactionsTable.recurring.test.tsx and IncomeTable.recurring.test.tsx is
// kept, against EntriesTable with the matching kind.

import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { Category, Expense, IncomeEntry } from '@/lib/domain'
import type { ListEntry } from '@/lib/transactionsList'
import { EntriesTable } from '@/components/transactions/EntriesTable'

const categories: Array<Category> = [
  { id: 'cat-food', name: 'Food', icon: '🍔' },
  { id: 'cat-transport', name: 'Transport', icon: '🚌' },
]

function expense(overrides: Partial<Expense> = {}): Expense {
  return {
    id: 'tx-1',
    amount: 12.5,
    currency: 'UAH',
    categoryId: 'cat-food',
    description: 'Lunch',
    createdAt: '2026-03-15T12:00:00.000Z',
    category: categories[0],
    ...overrides,
  }
}

function entry(overrides: Partial<IncomeEntry> = {}): IncomeEntry {
  return {
    id: 'i1',
    categoryId: 'ic1',
    category: { id: 'ic1', name: 'Salary', icon: '💼' },
    amount: 1000,
    currency: 'UAH',
    description: 'Paycheck',
    createdAt: '2026-03-10T12:00:00.000Z',
    ...overrides,
  }
}

const ex = (e: Expense): ListEntry => ({ kind: 'expense', entry: e })
const inItem = (e: IncomeEntry): ListEntry => ({ kind: 'income', entry: e })

function renderTable(entries: Array<ListEntry>) {
  return render(
    <EntriesTable
      entries={entries}
      isLoading={false}
      isError={false}
      isDeleting={false}
      mainCurrency="UAH"
      onEdit={vi.fn()}
      onDelete={vi.fn()}
    />,
  )
}

function rowFor(testId: 'transaction-row' | 'income-row', description: string) {
  const row = screen.getAllByTestId(testId).find((r) => r.textContent.includes(description))
  if (!row) throw new Error(`no row with ${description}`)
  return row
}

describe('EntriesTable expense recurring icon', () => {
  it('shows the Repeat icon with the title on a record that has recurringId', () => {
    renderTable([ex(expense({ recurringId: 'r1', occurrenceDate: '2026-03-15' }))])

    const icon = screen.getByTestId('transaction-recurring-icon')
    expect(icon.getAttribute('title')).toBe('From a recurring item')
    expect(icon.querySelector('svg')).not.toBeNull()
  })

  it('shows no icon on an ordinary record', () => {
    renderTable([ex(expense())])

    expect(screen.queryByTestId('transaction-recurring-icon')).toBeNull()
  })

  it('shows the icon only on the generated rows of a mixed list', () => {
    renderTable([
      ex(expense({ id: 'a', description: 'Generated', recurringId: 'r1' })),
      ex(expense({ id: 'b', description: 'Manual' })),
      ex(
        expense({
          id: 'c',
          description: 'Also generated',
          categoryId: 'cat-transport',
          category: categories[1],
          recurringId: 'r2',
        }),
      ),
    ])

    expect(screen.getAllByTestId('transaction-recurring-icon')).toHaveLength(2)
    expect(
      within(rowFor('transaction-row', 'Generated')).queryByTestId('transaction-recurring-icon'),
    ).not.toBeNull()
    expect(
      within(rowFor('transaction-row', 'Manual')).queryByTestId('transaction-recurring-icon'),
    ).toBeNull()
    expect(
      within(rowFor('transaction-row', 'Also generated')).queryByTestId(
        'transaction-recurring-icon',
      ),
    ).not.toBeNull()
  })

  it('keeps the category and description of a generated row intact', () => {
    renderTable([ex(expense({ recurringId: 'r1' }))])

    const row = screen.getByTestId('transaction-row')
    expect(row.textContent).toContain('Food')
    expect(row.textContent).toContain('🍔')
    expect(row.textContent).toContain('Lunch')
  })

  it('a record without a category still shows the icon next to "Uncategorized"', () => {
    renderTable([ex(expense({ category: undefined, recurringId: 'r1' }))])

    const row = screen.getByTestId('transaction-row')
    expect(row.textContent).toContain('Uncategorized')
    expect(within(row).queryByTestId('transaction-recurring-icon')).not.toBeNull()
  })

  it('a generated foreign-currency row shows its amount state next to the icon', () => {
    renderTable([ex(expense({ currency: 'USD', recurringId: 'r1' }))])

    const row = screen.getByTestId('transaction-row')
    expect(within(row).getByTestId('entry-amount').getAttribute('data-state')).toBe('pending')
    expect(within(row).queryByTestId('transaction-recurring-icon')).not.toBeNull()
  })
})

describe('EntriesTable income recurring icon', () => {
  it('shows the Repeat icon with the title on an entry that has recurringId', () => {
    renderTable([inItem(entry({ recurringId: 'r1', occurrenceDate: '2026-03-10' }))])

    const icon = screen.getByTestId('income-recurring-icon')
    expect(icon.getAttribute('title')).toBe('From a recurring item')
    expect(icon.querySelector('svg')).not.toBeNull()
  })

  it('shows no icon on an ordinary entry', () => {
    renderTable([inItem(entry())])

    expect(screen.queryByTestId('income-recurring-icon')).toBeNull()
  })

  it('shows the icon only on the generated rows of a mixed list', () => {
    renderTable([
      inItem(entry({ id: 'a', description: 'Generated', recurringId: 'r1' })),
      inItem(entry({ id: 'b', description: 'Manual' })),
    ])

    expect(screen.getAllByTestId('income-recurring-icon')).toHaveLength(1)
    expect(
      within(rowFor('income-row', 'Generated')).queryByTestId('income-recurring-icon'),
    ).not.toBeNull()
    expect(
      within(rowFor('income-row', 'Manual')).queryByTestId('income-recurring-icon'),
    ).toBeNull()
  })

  it('keeps the category cell of a generated row intact', () => {
    renderTable([inItem(entry({ recurringId: 'r1' }))])

    const cell = screen.getByTestId('income-row-category')
    expect(cell.textContent).toContain('💼')
    expect(cell.textContent).toContain('Salary')
  })

  it('a generated foreign-currency row shows its amount state next to the icon', () => {
    renderTable([inItem(entry({ currency: 'EUR', recurringId: 'r1' }))])

    const row = screen.getByTestId('income-row')
    expect(within(row).getByTestId('entry-amount').getAttribute('data-state')).toBe('pending')
    expect(within(row).queryByTestId('income-recurring-icon')).not.toBeNull()
  })

  it('a generated row can still be edited', () => {
    renderTable([inItem(entry({ recurringId: 'r1', occurrenceDate: '2026-03-10' }))])

    expect(
      within(screen.getByTestId('income-row')).getByTestId('income-edit-button'),
    ).toBeTruthy()
  })
})

describe('EntriesTable recurring icon in a mixed list', () => {
  it('each kind uses its own icon testid and never the other kind\'s', () => {
    renderTable([
      ex(expense({ recurringId: 'r1' })),
      inItem(entry({ recurringId: 'r2' })),
    ])

    expect(
      within(screen.getByTestId('transaction-row')).queryByTestId('transaction-recurring-icon'),
    ).not.toBeNull()
    expect(
      within(screen.getByTestId('transaction-row')).queryByTestId('income-recurring-icon'),
    ).toBeNull()
    expect(
      within(screen.getByTestId('income-row')).queryByTestId('income-recurring-icon'),
    ).not.toBeNull()
    expect(
      within(screen.getByTestId('income-row')).queryByTestId('transaction-recurring-icon'),
    ).toBeNull()
  })
})
