// CONTRACT_GAP: the thin share bar of a row (width = barRatio * 100%) has no
//   test id in the Interface Contract, so its width is not asserted.
// CONTRACT_GAP: the emoji circle of a row has no test id; the icon is asserted
//   as text inside the row, and "Other has no emoji" as the row text holding
//   nothing but the name, amount, change and share.
//
// Rows are built by hand (the CategoryRow shape is in the contract), so the
// list is tested without the model.

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { CategoryRow, EntryKind } from '@/lib/analyticsModel'
import type { Comparison } from '@/components/analytics/ChangeIndicator'
import { setLang } from '@/i18n/core'
import { formatMoney } from '@/i18n/format'
import { OTHER_CATEGORY_KEY } from '@/lib/analyticsModel'
import CategoryList from '@/components/analytics/CategoryList'

const MINUS = '−'
const money = (n: number) => formatMoney(n, 'UAH', 'en')

const COMPARISON: Comparison = {
  hasPrevious: true,
  vsText: 'vs November',
  noDataText: 'No data for November',
}

function row(over: Partial<CategoryRow> & { key: string; amount: number }): CategoryRow {
  return {
    categoryId: over.key,
    name: over.key,
    icon: '🍔',
    isOther: false,
    previousAmount: 0,
    change: null,
    isNew: false,
    share: 10,
    barRatio: 0.5,
    ...over,
  }
}

const TAXI = row({
  key: 'c-taxi',
  name: 'Taxi',
  icon: '🚕',
  amount: 300,
  previousAmount: 400,
  change: -25,
  share: 61.2,
  barRatio: 1,
})
const FOOD = row({
  key: 'c-food',
  name: 'Food',
  icon: '🍔',
  amount: 150,
  previousAmount: 100,
  change: 50,
  share: 30.6,
  barRatio: 0.5,
})
const GYM = row({
  key: 'c-gym',
  name: 'Gym',
  icon: '🏋️',
  amount: 5,
  isNew: true,
  share: 0.4,
  barRatio: 0.02,
})
const OTHER = row({
  key: OTHER_CATEGORY_KEY,
  categoryId: null,
  name: 'Other',
  icon: null,
  isOther: true,
  amount: 40,
  share: 8.2,
  barRatio: 0.13,
})
const SALARY = row({
  key: 'ic-salary',
  name: 'Salary',
  icon: '💼',
  amount: 5000,
  previousAmount: 4000,
  change: 25,
  share: 100,
  barRatio: 1,
})

const EXPENSES = [TAXI, FOOD, GYM, OTHER]

function manyRows(count: number): Array<CategoryRow> {
  return Array.from({ length: count }, (_, i) =>
    row({
      key: `c-${i}`,
      name: `Category ${i}`,
      amount: 1000 - i,
      share: 5,
      barRatio: 1 - i / 100,
    }),
  )
}

function renderList(
  over: Partial<{
    expenseRows: Array<CategoryRow>
    incomeRows: Array<CategoryRow>
    defaultKind: EntryKind
    comparison: Comparison
    expenseTotal: number
    incomeTotal: number
    className: string
  }> = {},
) {
  const onOpen = vi.fn<(kind: EntryKind, row: CategoryRow) => void>()
  const view = render(
    <CategoryList
      expenseRows={over.expenseRows ?? EXPENSES}
      incomeRows={over.incomeRows ?? [SALARY]}
      expenseTotal={over.expenseTotal ?? 495}
      incomeTotal={over.incomeTotal ?? 5000}
      defaultKind={over.defaultKind ?? 'expense'}
      comparison={over.comparison ?? COMPARISON}
      mainCurrency="UAH"
      onOpen={onOpen}
      {...(over.className === undefined ? {} : { className: over.className })}
    />,
  )
  return { onOpen, ...view }
}

const rowsOf = () => screen.queryAllByTestId('analytics-category-row')
const namesOf = () =>
  rowsOf().map((r) => within(r).getByTestId('analytics-category-name').textContent)
const rowByKey = (key: string) => {
  const found = rowsOf().find((r) => r.getAttribute('data-category-key') === key)
  if (!found) throw new Error(`no row ${key}`)
  return found
}

beforeEach(() => {
  setLang('en', { persist: false })
})

afterEach(() => {
  cleanup()
})

describe('CategoryList header and toggle', () => {
  it('has the title and merges className onto the root', () => {
    renderList({ className: 'lg:col-start-1 lg:row-start-1' })

    const root = screen.getByTestId('analytics-where')
    expect(root.textContent).toContain('Where it went')
    expect(root.className.split(/\s+/)).toContain('lg:row-start-1')
  })

  it('starts on Spending by default and lists the expense rows', () => {
    renderList()

    expect(screen.getByTestId('analytics-toggle-spending').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('analytics-toggle-income').getAttribute('aria-pressed')).toBe('false')
    expect(namesOf()).toEqual(['Taxi', 'Food', 'Gym', 'Other'])
  })

  it('starts on Income when told to', () => {
    renderList({ defaultKind: 'income' })

    expect(screen.getByTestId('analytics-toggle-income').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('analytics-toggle-spending').getAttribute('aria-pressed')).toBe('false')
    expect(namesOf()).toEqual(['Salary'])
  })

  it('the toggle switches the list and back', () => {
    renderList()

    fireEvent.click(screen.getByTestId('analytics-toggle-income'))
    expect(namesOf()).toEqual(['Salary'])
    expect(screen.getByTestId('analytics-toggle-income').getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(screen.getByTestId('analytics-toggle-spending'))
    expect(namesOf()).toEqual(['Taxi', 'Food', 'Gym', 'Other'])
    expect(screen.getByTestId('analytics-toggle-spending').getAttribute('aria-pressed')).toBe('true')
  })

  it('the toggle labels are Spending and Income', () => {
    renderList()

    expect(screen.getByTestId('analytics-toggle-spending').textContent).toBe('Spending')
    expect(screen.getByTestId('analytics-toggle-income').textContent).toBe('Income')
  })
})

describe('CategoryList total line', () => {
  it('shows the total of the shown list with the "vs" text', () => {
    renderList()

    expect(screen.getByTestId('analytics-where-total').textContent).toContain(money(495))
    expect(screen.getByTestId('analytics-where-total').textContent).toContain('vs November')
  })

  it('follows the toggle', () => {
    renderList()

    fireEvent.click(screen.getByTestId('analytics-toggle-income'))

    expect(screen.getByTestId('analytics-where-total').textContent).toContain(money(5000))
    expect(screen.getByTestId('analytics-where-total').textContent).not.toContain(money(495))
  })

  it('says there is no data for the previous period when there is none', () => {
    renderList({ comparison: { ...COMPARISON, hasPrevious: false } })

    expect(screen.getByTestId('analytics-where-total').textContent).toContain('No data for November')
    expect(screen.getByTestId('analytics-where-total').textContent).not.toContain('vs November')
  })
})

describe('CategoryList rows', () => {
  it('shows name, amount, icon and share per row', () => {
    renderList()

    const taxi = rowByKey('c-taxi')
    expect(within(taxi).getByTestId('analytics-category-name').textContent).toBe('Taxi')
    expect(within(taxi).getByTestId('analytics-category-amount').textContent).toBe(money(300))
    expect(within(taxi).getByTestId('analytics-category-share').textContent).toBe('61%')
    expect(taxi.textContent).toContain('🚕')

    const food = rowByKey('c-food')
    expect(within(food).getByTestId('analytics-category-amount').textContent).toBe(money(150))
    expect(within(food).getByTestId('analytics-category-share').textContent).toBe('31%')
    expect(food.textContent).toContain('🍔')
    expect(food.textContent).not.toContain('🚕')
  })

  it('a share below 1 reads "<1%"', () => {
    renderList()

    expect(
      within(rowByKey('c-gym')).getByTestId('analytics-category-share').textContent,
    ).toBe('<1%')
  })

  it('shows a signed percent in compact form: no "vs" text', () => {
    renderList()

    const taxiChange = within(rowByKey('c-taxi')).getByTestId('analytics-category-change')
    expect(taxiChange.textContent).toContain(`${MINUS}25%`)
    expect(taxiChange.textContent).not.toContain('vs')
    const foodChange = within(rowByKey('c-food')).getByTestId('analytics-category-change')
    expect(foodChange.textContent).toContain('+50%')
  })

  it('for spending, down is good and up is bad', () => {
    renderList()

    const taxiArrow = within(
      within(rowByKey('c-taxi')).getByTestId('analytics-category-change'),
    ).getByTestId('analytics-change-arrow')
    expect(taxiArrow.getAttribute('data-direction')).toBe('down')
    expect(taxiArrow.getAttribute('data-tone')).toBe('good')

    const foodArrow = within(
      within(rowByKey('c-food')).getByTestId('analytics-category-change'),
    ).getByTestId('analytics-change-arrow')
    expect(foodArrow.getAttribute('data-direction')).toBe('up')
    expect(foodArrow.getAttribute('data-tone')).toBe('bad')
  })

  it('for income, up is good', () => {
    renderList({ defaultKind: 'income' })

    const arrow = within(
      within(rowByKey('ic-salary')).getByTestId('analytics-category-change'),
    ).getByTestId('analytics-change-arrow')
    expect(arrow.getAttribute('data-direction')).toBe('up')
    expect(arrow.getAttribute('data-tone')).toBe('good')
  })

  it('a new category shows the "New" pill and no change', () => {
    renderList()

    const gym = rowByKey('c-gym')
    expect(within(gym).getByTestId('analytics-category-new').textContent).toBe('New')
    expect(within(gym).queryByTestId('analytics-category-change')).toBeNull()
    expect(within(rowByKey('c-taxi')).queryByTestId('analytics-category-new')).toBeNull()
  })

  it('a row without a computable change shows a dash', () => {
    renderList({ expenseRows: [OTHER, TAXI] })

    expect(
      within(rowByKey(OTHER_CATEGORY_KEY)).getByTestId('analytics-category-change').textContent?.trim(),
    ).toBe('—')
  })

  it('without previous data every row shows a dash', () => {
    renderList({ comparison: { ...COMPARISON, hasPrevious: false } })

    for (const r of rowsOf()) {
      const change = within(r).queryByTestId('analytics-category-change')
      expect(change?.textContent?.trim()).toBe('—')
    }
  })

  it('the Other row is a normal row without an emoji', () => {
    renderList()

    const other = rowByKey(OTHER_CATEGORY_KEY)
    expect(within(other).getByTestId('analytics-category-name').textContent).toBe('Other')
    expect(other.textContent).not.toMatch(/\p{Extended_Pictographic}/u)
    expect(rowByKey('c-taxi').textContent).toMatch(/\p{Extended_Pictographic}/u)
  })

  it('each row is a button', () => {
    renderList()

    for (const r of rowsOf()) {
      expect(r.tagName).toBe('BUTTON')
    }
  })

  it('clicking a row opens it with its kind and row', () => {
    const { onOpen } = renderList()

    fireEvent.click(rowByKey('c-food'))
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onOpen).toHaveBeenLastCalledWith('expense', FOOD)

    fireEvent.click(screen.getByTestId('analytics-toggle-income'))
    fireEvent.click(rowByKey('ic-salary'))
    expect(onOpen).toHaveBeenLastCalledWith('income', SALARY)
  })
})

describe('CategoryList Show all', () => {
  it('shows 8 rows and no button for 8 or fewer', () => {
    renderList({ expenseRows: manyRows(8) })

    expect(rowsOf()).toHaveLength(8)
    expect(screen.queryByTestId('analytics-show-all')).toBeNull()
  })

  it('shows the first 8 of 10 with "Show all (10)", expands, then collapses', () => {
    renderList({ expenseRows: manyRows(10) })

    expect(rowsOf()).toHaveLength(8)
    expect(namesOf()[7]).toBe('Category 7')
    const button = screen.getByTestId('analytics-show-all')
    expect(button.textContent).toBe('Show all (10)')

    fireEvent.click(button)
    expect(rowsOf()).toHaveLength(10)
    expect(screen.getByTestId('analytics-show-all').textContent).toBe('Show less')

    fireEvent.click(screen.getByTestId('analytics-show-all'))
    expect(rowsOf()).toHaveLength(8)
    expect(screen.getByTestId('analytics-show-all').textContent).toBe('Show all (10)')
  })

  it('the count in the button is the number of rows', () => {
    renderList({ expenseRows: manyRows(13) })

    expect(screen.getByTestId('analytics-show-all').textContent).toBe('Show all (13)')
  })

  it('an empty list has no rows and no button', () => {
    renderList({ expenseRows: [] })

    expect(rowsOf()).toHaveLength(0)
    expect(screen.queryByTestId('analytics-show-all')).toBeNull()
  })
})

describe('CategoryList in Ukrainian', () => {
  it('the title, toggle and "New" are Ukrainian', () => {
    setLang('uk', { persist: false })
    renderList()

    expect(screen.getByTestId('analytics-where').textContent).toContain('Куди пішли гроші')
    expect(screen.getByTestId('analytics-toggle-spending').textContent).toBe('Витрати')
    expect(screen.getByTestId('analytics-toggle-income').textContent).toBe('Доходи')
    expect(within(rowByKey('c-gym')).getByTestId('analytics-category-new').textContent).toBe('Нова')
  })
})
