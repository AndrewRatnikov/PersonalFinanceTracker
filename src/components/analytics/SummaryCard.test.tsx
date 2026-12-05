// No CONTRACT_GAPs: SummaryCard and ChangeIndicator props, selectors and
// behaviour are in the Interface Contract. ChangeIndicator has no test file of
// its own in the plan, so it is covered here, both directly and through the
// summary. The arrow colour is asserted through its data-tone attribute (the
// token mapping good / bad / neutral is the contract's), not through CSS.

import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { PeriodTotals } from '@/lib/analyticsModel'
import type { Comparison } from '@/components/analytics/ChangeIndicator'
import { setLang } from '@/i18n/core'
import { formatMoney } from '@/i18n/format'
import ChangeIndicator from '@/components/analytics/ChangeIndicator'
import SummaryCard from '@/components/analytics/SummaryCard'

const MINUS = '−'
const money = (n: number) => formatMoney(n, 'UAH', 'en')

const COMPARISON: Comparison = {
  hasPrevious: true,
  vsText: 'vs 1–4 Nov',
  noDataText: 'No data for 1–4 Nov',
}
const NO_PREVIOUS: Comparison = { ...COMPARISON, hasPrevious: false }

function totals(over: Partial<PeriodTotals> = {}): PeriodTotals {
  return {
    spent: 490,
    income: 5000,
    net: 4510,
    savingsRate: 90,
    avgPerDay: 122.5,
    days: 4,
    expenseCount: 4,
    incomeCount: 1,
    hasEntries: true,
    ...over,
  }
}

// Previous period: spent 650 (-25% to 490 rounds to -25), income 4000 (+25%),
// net 3350 (+35%), avg 162.5 (-25%).
const PREVIOUS = totals({
  spent: 650,
  income: 4000,
  net: 3350,
  savingsRate: 84,
  avgPerDay: 162.5,
})

function renderSummary(
  current: PeriodTotals,
  previous: PeriodTotals = PREVIOUS,
  comparison: Comparison = COMPARISON,
  className?: string,
) {
  return render(
    <SummaryCard
      current={current}
      previous={previous}
      comparison={comparison}
      mainCurrency="UAH"
      {...(className === undefined ? {} : { className })}
    />,
  )
}

const text = (id: string) => screen.getByTestId(id).textContent
const arrowOf = (id: string) => within(screen.getByTestId(id)).getByTestId('analytics-change-arrow')

beforeEach(() => {
  setLang('en', { persist: false })
})

afterEach(() => {
  cleanup()
})

describe('SummaryCard figures', () => {
  it('shows spent, income, net and the daily average in the main currency', () => {
    renderSummary(totals())

    expect(screen.getByTestId('analytics-summary')).toBeTruthy()
    expect(text('analytics-spent')).toContain(money(490))
    expect(text('analytics-income')).toContain(money(5000))
    expect(text('analytics-net')).toContain(`+${money(4510)}`)
    expect(text('analytics-avg-day')).toContain(money(122.5))
  })

  it('other numbers give other text (not hard-coded)', () => {
    renderSummary(totals({ spent: 1234.5, income: 99, net: -1135.5, avgPerDay: 10, savingsRate: -1147 }))

    expect(text('analytics-spent')).toContain(money(1234.5))
    expect(text('analytics-income')).toContain(money(99))
    expect(text('analytics-avg-day')).toContain(money(10))
    expect(text('analytics-spent')).not.toContain(money(490))
  })

  it('a negative net has a real minus sign and the absolute amount', () => {
    renderSummary(totals({ spent: 1500, income: 1000, net: -500, savingsRate: -50 }))

    expect(text('analytics-net')).toContain(`${MINUS}${money(500)}`)
    expect(text('analytics-net')).not.toContain('+')
  })

  it('a zero net has no sign of its own', () => {
    renderSummary(totals({ spent: 1000, income: 1000, net: 0, savingsRate: 0 }))

    expect(text('analytics-net')).toContain(money(0))
    expect(text('analytics-net')).not.toContain(MINUS)
  })

  it('Spent 0 is shown as zero money', () => {
    renderSummary(totals({ spent: 0, expenseCount: 0, avgPerDay: 0, net: 5000, savingsRate: 100 }))

    expect(text('analytics-spent')).toContain(money(0))
  })

  it('merges className onto the root', () => {
    renderSummary(totals(), PREVIOUS, COMPARISON, 'lg:col-span-2')

    expect(screen.getByTestId('analytics-summary').className.split(/\s+/)).toContain('lg:col-span-2')
  })
})

describe('SummaryCard savings line', () => {
  it('says "Saved N%" for a non-negative net', () => {
    renderSummary(totals())

    expect(text('analytics-savings')).toContain('Saved 90%')
  })

  it('says how much more was spent than earned for a negative net', () => {
    renderSummary(totals({ spent: 1500, income: 1000, net: -500, savingsRate: -50 }))

    expect(text('analytics-savings')).toContain('Spent 50% more than earned')
    expect(text('analytics-savings')).not.toContain('Saved')
  })

  it('is hidden without income', () => {
    renderSummary(totals({ income: 0, net: -490, savingsRate: null, incomeCount: 0 }))

    expect(screen.queryByTestId('analytics-savings')).toBeNull()
  })
})

describe('SummaryCard changes', () => {
  it('shows each change as a signed percent with the "vs" text', () => {
    renderSummary(totals())

    expect(text('analytics-spent-change')).toContain(`${MINUS}25%`)
    expect(text('analytics-spent-change')).toContain('vs 1–4 Nov')
    expect(text('analytics-income-change')).toContain('+25%')
    expect(text('analytics-net-change')).toContain('+35%')
    expect(text('analytics-avg-day-change')).toContain(`${MINUS}25%`)
  })

  it('down is good for Spent and Avg per day, up is good for Income and Net', () => {
    renderSummary(totals())

    expect(arrowOf('analytics-spent-change').getAttribute('data-direction')).toBe('down')
    expect(arrowOf('analytics-spent-change').getAttribute('data-tone')).toBe('good')
    expect(arrowOf('analytics-avg-day-change').getAttribute('data-direction')).toBe('down')
    expect(arrowOf('analytics-avg-day-change').getAttribute('data-tone')).toBe('good')
    expect(arrowOf('analytics-income-change').getAttribute('data-direction')).toBe('up')
    expect(arrowOf('analytics-income-change').getAttribute('data-tone')).toBe('good')
    expect(arrowOf('analytics-net-change').getAttribute('data-direction')).toBe('up')
    expect(arrowOf('analytics-net-change').getAttribute('data-tone')).toBe('good')
  })

  it('the opposite moves are bad', () => {
    renderSummary(
      totals({ spent: 800, income: 3000, net: 2200, avgPerDay: 200 }),
      PREVIOUS,
    )

    expect(arrowOf('analytics-spent-change').getAttribute('data-direction')).toBe('up')
    expect(arrowOf('analytics-spent-change').getAttribute('data-tone')).toBe('bad')
    expect(arrowOf('analytics-avg-day-change').getAttribute('data-tone')).toBe('bad')
    expect(arrowOf('analytics-income-change').getAttribute('data-direction')).toBe('down')
    expect(arrowOf('analytics-income-change').getAttribute('data-tone')).toBe('bad')
    expect(arrowOf('analytics-net-change').getAttribute('data-tone')).toBe('bad')
  })

  it('no change is "0%" with a flat neutral arrow', () => {
    renderSummary(totals({ spent: 650 }), PREVIOUS)

    expect(text('analytics-spent-change')).toContain('0%')
    expect(text('analytics-spent-change')).not.toContain('+0')
    expect(arrowOf('analytics-spent-change').getAttribute('data-direction')).toBe('flat')
    expect(arrowOf('analytics-spent-change').getAttribute('data-tone')).toBe('neutral')
  })

  it('a previous value of 0 shows a dash instead of a percent, with no arrow', () => {
    renderSummary(totals(), totals({ income: 0, net: -650, spent: 650, savingsRate: null }))

    expect(text('analytics-income-change')).toContain('—')
    expect(text('analytics-income-change')).not.toContain('%')
    expect(
      within(screen.getByTestId('analytics-income-change')).queryByTestId('analytics-change-arrow'),
    ).toBeNull()
  })

  it('without previous data every change reads "No data for …" and has no arrow', () => {
    renderSummary(totals(), totals({ spent: 0, income: 0, net: 0, avgPerDay: 0 }), NO_PREVIOUS)

    for (const id of [
      'analytics-spent-change',
      'analytics-income-change',
      'analytics-net-change',
      'analytics-avg-day-change',
    ]) {
      expect(text(id), id).toContain('No data for 1–4 Nov')
      expect(text(id), id).not.toContain('vs 1–4 Nov')
      expect(within(screen.getByTestId(id)).queryByTestId('analytics-change-arrow'), id).toBeNull()
    }
  })
})

// A test id the contract declares for a ChangeIndicator root.
const INDICATOR_ID = 'analytics-spent-change'

describe('ChangeIndicator', () => {
  function renderIndicator(
    props: { current: number; previous: number; good?: 'up' | 'down'; compact?: boolean },
    comparison: Comparison = COMPARISON,
  ) {
    return render(
      <ChangeIndicator
        current={props.current}
        previous={props.previous}
        comparison={comparison}
        good={props.good ?? 'down'}
        {...(props.compact === undefined ? {} : { compact: props.compact })}
        data-testid={INDICATOR_ID}
      />,
    )
  }

  it('passes the test id to its root', () => {
    renderIndicator({ current: 50, previous: 100 })

    expect(screen.getByTestId(INDICATOR_ID)).toBeTruthy()
  })

  it('arrow, percent and "vs" text for a normal change', () => {
    renderIndicator({ current: 50, previous: 100 })

    expect(text(INDICATOR_ID)).toContain(`${MINUS}50%`)
    expect(text(INDICATOR_ID)).toContain('vs 1–4 Nov')
  })

  it('compact drops the "vs" text but keeps the percent', () => {
    renderIndicator({ current: 150, previous: 100, compact: true, good: 'up' })

    expect(text(INDICATOR_ID)).toContain('+50%')
    expect(text(INDICATOR_ID)).not.toContain('vs')
    expect(arrowOf(INDICATOR_ID).getAttribute('data-tone')).toBe('good')
  })

  it('compact shows just a dash when the previous value is 0', () => {
    renderIndicator({ current: 150, previous: 0, compact: true })

    expect(text(INDICATOR_ID).trim()).toBe('—')
  })

  it('compact shows just a dash when there is no previous data', () => {
    renderIndicator({ current: 150, previous: 100, compact: true }, NO_PREVIOUS)

    expect(text(INDICATOR_ID).trim()).toBe('—')
    expect(text(INDICATOR_ID)).not.toContain('No data')
  })

  it('a dash without compact keeps the "vs" text', () => {
    renderIndicator({ current: 150, previous: 0 })

    expect(text(INDICATOR_ID)).toContain('—')
    expect(text(INDICATOR_ID)).toContain('vs 1–4 Nov')
  })

  it('only the arrow carries a tone, the same percent is good or bad by the good prop', () => {
    const { unmount } = renderIndicator({ current: 150, previous: 100, good: 'up' })
    expect(arrowOf(INDICATOR_ID).getAttribute('data-tone')).toBe('good')
    unmount()

    renderIndicator({ current: 150, previous: 100, good: 'down' })
    expect(arrowOf(INDICATOR_ID).getAttribute('data-tone')).toBe('bad')
    expect(arrowOf(INDICATOR_ID).getAttribute('data-direction')).toBe('up')
  })
})
