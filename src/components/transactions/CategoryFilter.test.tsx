// No CONTRACT_GAPs: CategoryFilter's flat props are unchanged, and the optional
// `groups` prop renders one headed SelectGroup per group with the testid
// category-filter-group-{kind} (visible only while the Select is open).
//
// Radix Select opens in jsdom with fireEvent.keyDown(trigger, { key: 'Enter' })
// after stubbing the pointer / scroll APIs jsdom lacks.

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Category } from '@/lib/domain'
import type { CategoryFilterGroup } from '@/components/transactions/CategoryFilter'
import { setLang, translate } from '@/i18n/core'
import { CategoryFilter } from '@/components/transactions/CategoryFilter'

const EXPENSE_CATEGORIES: Array<Category> = [
  { id: 'cat-food', name: 'Food', icon: '🍔' },
  { id: 'cat-home', name: 'Home', icon: '🏠' },
]
const INCOME_CATEGORIES: Array<Category> = [
  { id: 'ic-salary', name: 'Salary', icon: '💼' },
  { id: 'ic-gift', name: 'Gifts', icon: null },
]

const GROUPS: Array<CategoryFilterGroup> = [
  { kind: 'expense', label: 'Expenses', categories: EXPENSE_CATEGORIES },
  { kind: 'income', label: 'Income', categories: INCOME_CATEGORIES },
]

beforeEach(() => {
  setLang('en', { persist: false })
  Element.prototype.scrollIntoView = () => {}
  Element.prototype.hasPointerCapture = () => false
  Element.prototype.releasePointerCapture = () => {}
})

afterEach(() => {
  cleanup()
  setLang('en', { persist: false })
})

function open() {
  fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })
}

const optionNames = () => screen.getAllByRole('option').map((o) => o.textContent)

describe('CategoryFilter with flat categories (unchanged)', () => {
  it('shows "All Categories" in the closed trigger when nothing is picked', () => {
    render(<CategoryFilter categories={EXPENSE_CATEGORIES} value={null} onChange={vi.fn()} />)

    expect(screen.getByRole('combobox').textContent).toContain(
      translate('en', 'transactions.allCategories'),
    )
    expect(screen.getByText(translate('en', 'transactions.filterBy'))).toBeTruthy()
  })

  it('lists All first, then every category with its icon', () => {
    render(<CategoryFilter categories={EXPENSE_CATEGORIES} value={null} onChange={vi.fn()} />)

    open()

    expect(optionNames()).toEqual([
      translate('en', 'transactions.allCategories'),
      '🍔Food',
      '🏠Home',
    ])
    expect(screen.queryByTestId('category-filter-group-expense')).toBeNull()
    expect(screen.queryByTestId('category-filter-group-income')).toBeNull()
  })

  it('a different list gives different options', () => {
    render(<CategoryFilter categories={INCOME_CATEGORIES} value={null} onChange={vi.fn()} />)

    open()

    expect(optionNames()).toEqual([translate('en', 'transactions.allCategories'), '💼Salary', 'Gifts'])
  })

  it('picking a category reports its id', () => {
    const onChange = vi.fn<(value: string) => void>()
    render(<CategoryFilter categories={EXPENSE_CATEGORIES} value={null} onChange={onChange} />)
    open()

    fireEvent.click(screen.getByRole('option', { name: /Home/ }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('cat-home')
  })

  it('picking All reports "all"', () => {
    const onChange = vi.fn<(value: string) => void>()
    render(<CategoryFilter categories={EXPENSE_CATEGORIES} value="cat-food" onChange={onChange} />)
    open()

    fireEvent.click(screen.getByRole('option', { name: translate('en', 'transactions.allCategories') }))

    expect(onChange).toHaveBeenCalledWith('all')
  })

  it('shows the chosen category in the trigger', () => {
    render(<CategoryFilter categories={EXPENSE_CATEGORIES} value="cat-home" onChange={vi.fn()} />)

    expect(screen.getByRole('combobox').textContent).toContain('Home')
  })
})

describe('CategoryFilter with groups', () => {
  it('renders one headed group per kind, expenses first', () => {
    render(<CategoryFilter groups={GROUPS} value={null} onChange={vi.fn()} />)

    open()

    const expense = screen.getByTestId('category-filter-group-expense')
    const income = screen.getByTestId('category-filter-group-income')
    expect(expense.textContent).toContain('Expenses')
    expect(income.textContent).toContain('Income')
    expect(
      Boolean(expense.compareDocumentPosition(income) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true)
  })

  it('each group lists only its own categories', () => {
    render(<CategoryFilter groups={GROUPS} value={null} onChange={vi.fn()} />)

    open()

    const expense = within(screen.getByTestId('category-filter-group-expense'))
    const income = within(screen.getByTestId('category-filter-group-income'))
    expect(expense.getAllByRole('option').map((o) => o.textContent)).toEqual(['🍔Food', '🏠Home'])
    expect(income.getAllByRole('option').map((o) => o.textContent)).toEqual(['💼Salary', 'Gifts'])
  })

  it('keeps "All Categories" as the first item, outside the groups', () => {
    render(<CategoryFilter groups={GROUPS} value={null} onChange={vi.fn()} />)

    open()

    const options = screen.getAllByRole('option')
    expect(options[0].textContent).toBe(translate('en', 'transactions.allCategories'))
    expect(screen.getByTestId('category-filter-group-expense').contains(options[0])).toBe(false)
    expect(options).toHaveLength(5)
  })

  it('the groups win over the flat categories prop', () => {
    render(
      <CategoryFilter
        categories={[{ id: 'cat-flat', name: 'Flat only', icon: null }]}
        groups={GROUPS}
        value={null}
        onChange={vi.fn()}
      />,
    )

    open()

    expect(optionNames().some((n) => n?.includes('Flat only'))).toBe(false)
    expect(optionNames()).toContain('💼Salary')
  })

  it('picking an income category reports its id', () => {
    const onChange = vi.fn<(value: string) => void>()
    render(<CategoryFilter groups={GROUPS} value={null} onChange={onChange} />)
    open()

    fireEvent.click(screen.getByRole('option', { name: /Salary/ }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('ic-salary')
  })

  it('picking an expense category reports its id', () => {
    const onChange = vi.fn<(value: string) => void>()
    render(<CategoryFilter groups={GROUPS} value={null} onChange={onChange} />)
    open()

    fireEvent.click(screen.getByRole('option', { name: /Food/ }))

    expect(onChange).toHaveBeenCalledWith('cat-food')
  })

  it('picking All reports "all"', () => {
    const onChange = vi.fn<(value: string) => void>()
    render(<CategoryFilter groups={GROUPS} value="ic-gift" onChange={onChange} />)
    open()

    fireEvent.click(screen.getByRole('option', { name: translate('en', 'transactions.allCategories') }))

    expect(onChange).toHaveBeenCalledWith('all')
  })

  it('a group with the labels it is given (also in Ukrainian)', () => {
    setLang('uk', { persist: false })
    render(
      <CategoryFilter
        groups={[
          { kind: 'expense', label: 'Витрати', categories: EXPENSE_CATEGORIES },
          { kind: 'income', label: 'Доходи', categories: INCOME_CATEGORIES },
        ]}
        value={null}
        onChange={vi.fn()}
      />,
    )

    open()

    expect(screen.getByTestId('category-filter-group-expense').textContent).toContain('Витрати')
    expect(screen.getByTestId('category-filter-group-income').textContent).toContain('Доходи')
  })

  it('with only one group the other group is not rendered', () => {
    render(<CategoryFilter groups={[GROUPS[1]]} value={null} onChange={vi.fn()} />)

    open()

    expect(screen.queryByTestId('category-filter-group-expense')).toBeNull()
    expect(screen.getByTestId('category-filter-group-income')).toBeTruthy()
  })
})
