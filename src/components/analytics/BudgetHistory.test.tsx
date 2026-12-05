// CONTRACT_GAP: the bold label of the current month in the header row and the
//   two-line wrapping of long category names have no test id, so they are not
//   asserted.
// CONTRACT_GAP: the month header labels have no test id; they are asserted as
//   text inside the root (formatMonthShort of each month).
//
// State styling is asserted through the class tokens the Interface Contract
// lists for each state (over: bg-chart-negative/12, dark:bg-chart-negative/16,
// border-chart-negative; under: bg-muted; progress and before: dashed). The
// grid is plain HTML, so there is no chart library to stub.

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { BudgetCell, BudgetHistoryData, BudgetRow } from '@/lib/analyticsModel'
import { setLang } from '@/i18n/core'
import { formatMonthShort, formatShortMoney } from '@/i18n/format'
import BudgetHistory from '@/components/analytics/BudgetHistory'

const MONTHS = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']
const short = (n: number) => formatShortMoney(n, 'UAH', 'en')

function cell(month: string, spent: number, limit: number, state: BudgetCell['state']): BudgetCell {
  return {
    month,
    spent,
    limit,
    percent: state === 'before' ? null : Math.round((spent / limit) * 100),
    state,
  }
}

const FOOD: BudgetRow = {
  categoryId: 'c-food',
  name: 'Food',
  icon: '🍔',
  limit: 1000,
  cells: [
    cell('2026-07', 0, 1000, 'before'),
    cell('2026-08', 0, 1000, 'before'),
    cell('2026-09', 500, 1000, 'under'),
    cell('2026-10', 700, 1000, 'under'),
    cell('2026-11', 1250, 1000, 'over'),
    cell('2026-12', 150, 1000, 'progress'),
  ],
}

const TAXI: BudgetRow = {
  categoryId: 'c-taxi',
  name: 'Taxi',
  icon: '🚕',
  limit: 2000,
  cells: [
    cell('2026-07', 0, 2000, 'before'),
    cell('2026-08', 0, 2000, 'before'),
    cell('2026-09', 0, 2000, 'under'),
    cell('2026-10', 0, 2000, 'under'),
    cell('2026-11', 400, 2000, 'under'),
    cell('2026-12', 300, 2000, 'progress'),
  ],
}

const DATA: BudgetHistoryData = { months: MONTHS, rows: [TAXI, FOOD] }

function renderGrid(data: BudgetHistoryData = DATA, className?: string) {
  return render(
    <BudgetHistory
      data={data}
      today="2026-12-04"
      mainCurrency="UAH"
      {...(className === undefined ? {} : { className })}
    />,
  )
}

const rowOf = (categoryId: string) => {
  const found = screen
    .getAllByTestId('analytics-budget-row')
    .find((r) => r.getAttribute('data-category-id') === categoryId)
  if (!found) throw new Error(`no row ${categoryId}`)
  return found
}
const cellOf = (categoryId: string, month: string) => {
  const found = within(rowOf(categoryId))
    .getAllByTestId('analytics-budget-cell')
    .find((c) => c.getAttribute('data-month') === month)
  if (!found) throw new Error(`no cell ${categoryId} ${month}`)
  return found
}
const classesOf = (el: Element) => el.className.split(/\s+/)

beforeEach(() => {
  setLang('en', { persist: false })
})

afterEach(() => {
  cleanup()
})

describe('BudgetHistory structure', () => {
  it('has the title, a row per budget in the given order and a cell per month', () => {
    renderGrid()

    expect(screen.getByTestId('analytics-budget').textContent).toContain('Budget history')
    const rows = screen.getAllByTestId('analytics-budget-row')
    expect(rows.map((r) => r.getAttribute('data-category-id'))).toEqual(['c-taxi', 'c-food'])
    for (const r of rows) {
      const cells = within(r).getAllByTestId('analytics-budget-cell')
      expect(cells.map((c) => c.getAttribute('data-month'))).toEqual(MONTHS)
    }
  })

  it('shows the icon and name of each budget', () => {
    renderGrid()

    expect(rowOf('c-food').textContent).toContain('Food')
    expect(rowOf('c-food').textContent).toContain('🍔')
    expect(rowOf('c-taxi').textContent).toContain('Taxi')
    expect(rowOf('c-taxi').textContent).not.toContain('Food')
  })

  it('the header has the short month names', () => {
    renderGrid()

    const text = screen.getByTestId('analytics-budget').textContent
    for (const m of MONTHS) {
      expect(text).toContain(formatMonthShort(`${m}-01`, 'en'))
    }
  })

  it('merges className onto the root', () => {
    renderGrid(DATA, 'lg:col-start-1 lg:row-start-3')

    expect(classesOf(screen.getByTestId('analytics-budget'))).toContain('lg:row-start-3')
  })

  it('has the legend and the note about today’s limits', () => {
    renderGrid()

    const legend = screen.getByTestId('analytics-budget-legend').textContent
    expect(legend).toContain('Under limit')
    expect(legend).toContain('Over limit')
    expect(legend).toContain('In progress')
    expect(screen.getByTestId('analytics-budget-note').textContent).toBe(
      'Past months are compared with today’s limits.',
    )
  })
})

describe('BudgetHistory cells', () => {
  it('shows the rounded percent, or a dash before the first entry', () => {
    renderGrid()

    expect(cellOf('c-food', '2026-09').textContent).toContain('50%')
    expect(cellOf('c-food', '2026-11').textContent).toContain('125%')
    expect(cellOf('c-food', '2026-12').textContent).toContain('15%')
    expect(cellOf('c-taxi', '2026-09').textContent).toContain('0%')
    expect(cellOf('c-food', '2026-07').textContent).toContain('–')
    expect(cellOf('c-food', '2026-07').textContent).not.toContain('%')
  })

  it('carries its state in data-state', () => {
    renderGrid()

    expect(cellOf('c-food', '2026-07').getAttribute('data-state')).toBe('before')
    expect(cellOf('c-food', '2026-09').getAttribute('data-state')).toBe('under')
    expect(cellOf('c-food', '2026-11').getAttribute('data-state')).toBe('over')
    expect(cellOf('c-food', '2026-12').getAttribute('data-state')).toBe('progress')
  })

  it('every cell is a button', () => {
    renderGrid()

    for (const c of screen.getAllByTestId('analytics-budget-cell')) {
      expect(c.tagName).toBe('BUTTON')
    }
  })

  it('under uses the muted fill', () => {
    renderGrid()

    expect(classesOf(cellOf('c-food', '2026-09'))).toContain('bg-muted')
  })

  it('over uses the negative tint (12 % light, 16 % dark) and a negative border, with no icon', () => {
    renderGrid()

    const over = cellOf('c-food', '2026-11')
    const classes = classesOf(over)
    expect(classes).toContain('bg-chart-negative/12')
    expect(classes).toContain('dark:bg-chart-negative/16')
    expect(classes).toContain('border-chart-negative')
    expect(over.querySelector('svg')).toBeNull()
    expect(classesOf(cellOf('c-food', '2026-09'))).not.toContain('border-chart-negative')
  })

  it('in progress is transparent with a dashed muted-foreground border', () => {
    renderGrid()

    const progress = classesOf(cellOf('c-food', '2026-12'))
    expect(progress).toContain('border-dashed')
    expect(progress).toContain('border-muted-foreground')
    expect(progress).not.toContain('bg-muted')
  })

  it('before the first entry is dashed too', () => {
    renderGrid()

    expect(classesOf(cellOf('c-food', '2026-07'))).toContain('border-dashed')
  })
})

describe('BudgetHistory tooltip', () => {
  it('has no tooltip until a cell is tapped', () => {
    renderGrid()

    expect(screen.queryByTestId('analytics-budget-tooltip')).toBeNull()
  })

  it('an over cell shows name, month, spent of limit and how much over', () => {
    renderGrid()

    fireEvent.click(cellOf('c-food', '2026-11'))

    const tooltip = screen.getByTestId('analytics-budget-tooltip').textContent
    expect(tooltip).toContain(`Food · ${formatMonthShort('2026-11-01', 'en')}`)
    expect(tooltip).toContain(`${short(1250)} of ${short(1000)}`)
    expect(tooltip).toContain(`${short(250)} over`)
    expect(tooltip).not.toContain('left')
  })

  it('an under cell shows how much is left', () => {
    renderGrid()

    fireEvent.click(cellOf('c-food', '2026-10'))

    const tooltip = screen.getByTestId('analytics-budget-tooltip').textContent
    expect(tooltip).toContain(`${short(700)} of ${short(1000)}`)
    expect(tooltip).toContain(`${short(300)} left`)
    expect(tooltip).not.toContain('over')
  })

  it('a cell in progress also shows what is left', () => {
    renderGrid()

    fireEvent.click(cellOf('c-taxi', '2026-12'))

    const tooltip = screen.getByTestId('analytics-budget-tooltip').textContent
    expect(tooltip).toContain('Taxi')
    expect(tooltip).toContain(`${short(1700)} left`)
  })

  it('a cell before the first entry has no tooltip', () => {
    renderGrid()

    fireEvent.click(cellOf('c-food', '2026-07'))

    expect(screen.queryByTestId('analytics-budget-tooltip')).toBeNull()
  })

  it('only one tooltip is open at a time', () => {
    renderGrid()

    fireEvent.click(cellOf('c-food', '2026-11'))
    fireEvent.click(cellOf('c-taxi', '2026-10'))

    expect(screen.getAllByTestId('analytics-budget-tooltip')).toHaveLength(1)
    expect(screen.getByTestId('analytics-budget-tooltip').textContent).toContain('Taxi')
    expect(screen.getByTestId('analytics-budget-tooltip').textContent).not.toContain('Food')
  })

  it('tapping the same cell again closes it', () => {
    renderGrid()

    fireEvent.click(cellOf('c-food', '2026-11'))
    fireEvent.click(cellOf('c-food', '2026-11'))

    expect(screen.queryByTestId('analytics-budget-tooltip')).toBeNull()
  })

  it('a pointer press outside closes it', () => {
    renderGrid()
    fireEvent.click(cellOf('c-food', '2026-11'))
    expect(screen.getByTestId('analytics-budget-tooltip')).toBeTruthy()

    fireEvent.pointerDown(document.body)

    expect(screen.queryByTestId('analytics-budget-tooltip')).toBeNull()
  })

  it('hovering a cell opens its tooltip', () => {
    renderGrid()

    fireEvent.mouseEnter(cellOf('c-food', '2026-10'))

    expect(screen.getByTestId('analytics-budget-tooltip').textContent).toContain('Food')
  })
})

describe('BudgetHistory in Ukrainian', () => {
  it('the title, legend and note are Ukrainian', () => {
    setLang('uk', { persist: false })
    renderGrid()

    expect(screen.getByTestId('analytics-budget').textContent).toContain('Історія бюджетів')
    expect(screen.getByTestId('analytics-budget-legend').textContent).toContain('Понад ліміт')
    expect(screen.getByTestId('analytics-budget-note').textContent).toBe(
      'Минулі місяці порівнюються з поточними лімітами.',
    )
  })

  it('the over line uses the Ukrainian wording', () => {
    setLang('uk', { persist: false })
    renderGrid()

    fireEvent.click(cellOf('c-food', '2026-11'))

    expect(screen.getByTestId('analytics-budget-tooltip').textContent).toContain(
      `на ${formatShortMoney(250, 'UAH', 'uk')} більше`,
    )
  })
})
