// CONTRACT_GAP: the 50 % opacity of months outside the period and the bold
//   label of months inside it have no test id or data attribute (the hit
//   buttons expose data-in-period only), so they are not asserted.
// CONTRACT_GAP: the exact money format of the tooltip rows is not specified
//   (formatMoney vs formatShortMoney); the tooltip is asserted for the month
//   name, the three labels and the digits of each amount.
//
// Recharts draws nothing at width 0 in jsdom, so it is replaced by stubs that
// record the props of every Bar / Line / ReferenceLine / ReferenceArea (token
// colours, dash, the average value). The legend, footer, tooltip and the 12
// transparent hit buttons are plain HTML read through the contract test ids.

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type * as Recharts from 'recharts'

import type { MonthPoint, MonthlySeries } from '@/lib/analyticsModel'
import { setLang } from '@/i18n/core'
import { formatMonth } from '@/i18n/format'
import MonthlyChart from '@/components/analytics/MonthlyChart'

const drawn = vi.hoisted(() => ({
  bars: [] as Array<Record<string, unknown>>,
  lines: [] as Array<Record<string, unknown>>,
  refLines: [] as Array<Record<string, unknown>>,
  refAreas: [] as Array<Record<string, unknown>>,
}))

vi.mock('recharts', async (importOriginal) => ({
  ...(await importOriginal<typeof Recharts>()),
  ResponsiveContainer: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  ComposedChart: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Bar: (props: Record<string, unknown>) => {
    drawn.bars.push(props)
    return null
  },
  Line: (props: Record<string, unknown>) => {
    drawn.lines.push(props)
    return null
  },
  ReferenceLine: (props: Record<string, unknown>) => {
    drawn.refLines.push(props)
    return null
  },
  ReferenceArea: (props: Record<string, unknown>) => {
    drawn.refAreas.push(props)
    return null
  },
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  CartesianGrid: () => null,
}))

const MONTHS = [
  '2026-01',
  '2026-02',
  '2026-03',
  '2026-04',
  '2026-05',
  '2026-06',
  '2026-07',
  '2026-08',
  '2026-09',
  '2026-10',
  '2026-11',
  '2026-12',
]

function month(m: string, over: Partial<MonthPoint> = {}): MonthPoint {
  return {
    month: m,
    income: 0,
    spent: 0,
    net: 0,
    hasEntries: false,
    inPeriod: false,
    full: false,
    ...over,
  }
}

function series(over: Partial<MonthlySeries> = {}): MonthlySeries {
  return {
    months: MONTHS.map((m) => {
      if (m === '2026-09') return month(m, { income: 3000, spent: 500, net: 2500, hasEntries: true, full: true })
      if (m === '2026-10') return month(m, { income: 0, spent: 700, net: -700, hasEntries: true, full: true })
      if (m === '2026-11') return month(m, { income: 4000, spent: 1650, net: 2350, hasEntries: true, full: true })
      if (m === '2026-12') return month(m, { income: 5000, spent: 490, net: 4510, hasEntries: true, inPeriod: true })
      return month(m)
    }),
    fullMonths: 3,
    overMonths: 1,
    avgSpending: 950,
    ...over,
  }
}

function renderChart(s: MonthlySeries, className?: string) {
  return render(
    <MonthlyChart
      series={s}
      mainCurrency="UAH"
      {...(className === undefined ? {} : { className })}
    />,
  )
}

const hits = () => screen.getAllByTestId('analytics-monthly-month')
const hit = (m: string) => {
  const found = hits().find((h) => h.getAttribute('data-month') === m)
  if (!found) throw new Error(`no hit button for ${m}`)
  return found
}

beforeEach(() => {
  setLang('en', { persist: false })
  drawn.bars.length = 0
  drawn.lines.length = 0
  drawn.refLines.length = 0
  drawn.refAreas.length = 0
})

afterEach(() => {
  cleanup()
})

describe('MonthlyChart header and legend', () => {
  it('has the title, the "Last 12 months" note and the chart wrapper', () => {
    renderChart(series())

    const root = screen.getByTestId('analytics-monthly')
    expect(root.textContent).toContain('Income vs spending')
    expect(root.textContent).toContain('Last 12 months')
    expect(screen.getByTestId('analytics-monthly-chart')).toBeTruthy()
  })

  it('the legend names Income, Spent and Net', () => {
    renderChart(series())

    const text = screen.getByTestId('analytics-monthly').textContent
    expect(text).toContain('Income')
    expect(text).toContain('Spent')
    expect(text).toContain('Net')
  })

  it('shows the average in the legend when there is one', () => {
    renderChart(series({ avgSpending: 950 }))

    const legend = screen.getByTestId('analytics-monthly-avg-legend').textContent
    expect(legend).toContain('Avg spending')
    expect(legend).toContain('950 UAH')
  })

  it('another average gives another legend value', () => {
    renderChart(series({ avgSpending: 1234.5 }))

    expect(screen.getByTestId('analytics-monthly-avg-legend').textContent).toContain('1,234.50 UAH')
  })

  it('has no average legend without an average', () => {
    renderChart(series({ avgSpending: null, fullMonths: 2 }))

    expect(screen.queryByTestId('analytics-monthly-avg-legend')).toBeNull()
  })

  it('merges className onto the root', () => {
    renderChart(series(), 'lg:col-span-2 lg:row-start-2')

    expect(screen.getByTestId('analytics-monthly').className.split(/\s+/)).toContain('lg:row-start-2')
  })
})

describe('MonthlyChart drawing', () => {
  it('draws an income bar in --chart-1 and a spending bar in --chart-accent', () => {
    renderChart(series())

    expect(drawn.bars.some((b) => b.fill === 'var(--chart-1)')).toBe(true)
    expect(drawn.bars.some((b) => b.fill === 'var(--chart-accent)')).toBe(true)
  })

  it('draws the net line in --foreground, 1.5 px wide', () => {
    renderChart(series())

    const net = drawn.lines.find((l) => l.stroke === 'var(--foreground)')
    expect(net).toBeTruthy()
    expect(net?.strokeWidth).toBe(1.5)
  })

  it('draws a dashed --chart-accent reference line at the average', () => {
    renderChart(series({ avgSpending: 950 }))

    const avg = drawn.refLines.find((l) => l.stroke === 'var(--chart-accent)')
    expect(avg).toBeTruthy()
    expect(avg?.strokeDasharray).toBeTruthy()
    expect(avg?.y).toBe(950)
  })

  it('the reference line sits at the value it is given', () => {
    renderChart(series({ avgSpending: 321 }))

    expect(drawn.refLines.find((l) => l.stroke === 'var(--chart-accent)')?.y).toBe(321)
  })

  it('draws no average line without an average', () => {
    renderChart(series({ avgSpending: null, fullMonths: 1 }))

    expect(drawn.refLines.some((l) => l.stroke === 'var(--chart-accent)')).toBe(false)
  })

  it('draws a --muted band for the months in the period', () => {
    renderChart(series())

    expect(drawn.refAreas.length).toBeGreaterThan(0)
    for (const area of drawn.refAreas) {
      expect(area.fill).toBe('var(--muted)')
    }
  })

  it('draws no band when no month is in the period', () => {
    renderChart(
      series({ months: series().months.map((m) => ({ ...m, inPeriod: false })) }),
    )

    expect(drawn.refAreas).toHaveLength(0)
  })

  it('every colour is a var(--token)', () => {
    renderChart(series())

    const colours = [
      ...drawn.bars.map((b) => b.fill),
      ...drawn.lines.map((l) => l.stroke),
      ...drawn.refLines.map((l) => l.stroke),
      ...drawn.refAreas.map((a) => a.fill),
    ].filter((c) => c !== undefined)
    expect(colours.length).toBeGreaterThan(0)
    for (const c of colours) {
      expect(String(c)).toMatch(/^var\(--[a-z0-9-]+\)$/)
    }
  })
})

describe('MonthlyChart hit buttons and tooltip', () => {
  it('has 12 hit buttons in month order with the in-period flag', () => {
    renderChart(series())

    expect(hits().map((h) => h.getAttribute('data-month'))).toEqual(MONTHS)
    expect(
      hits()
        .filter((h) => h.getAttribute('data-in-period') === 'true')
        .map((h) => h.getAttribute('data-month')),
    ).toEqual(['2026-12'])
    expect(hit('2026-11').getAttribute('data-in-period')).toBe('false')
  })

  it('a different period flags different months', () => {
    renderChart(
      series({
        months: series().months.map((m) => ({
          ...m,
          inPeriod: m.month === '2026-10' || m.month === '2026-11',
        })),
      }),
    )

    expect(
      hits()
        .filter((h) => h.getAttribute('data-in-period') === 'true')
        .map((h) => h.getAttribute('data-month')),
    ).toEqual(['2026-10', '2026-11'])
  })

  it('has no tooltip until a month is tapped', () => {
    renderChart(series())

    expect(screen.queryByTestId('analytics-monthly-tooltip')).toBeNull()
  })

  it('tapping a month shows its name, the three figures and labels', () => {
    renderChart(series())

    fireEvent.click(hit('2026-11'))

    const tooltip = screen.getByTestId('analytics-monthly-tooltip').textContent
    expect(tooltip).toContain(formatMonth('2026-11-01', 'en'))
    expect(tooltip).toContain('Income')
    expect(tooltip).toContain('Spent')
    expect(tooltip).toContain('Net')
    expect(tooltip).toContain('4,000')
    expect(tooltip).toContain('1,650')
    expect(tooltip).toContain('2,350')
  })

  it('only one tooltip is open: tapping another month replaces it', () => {
    renderChart(series())

    fireEvent.click(hit('2026-11'))
    fireEvent.click(hit('2026-10'))

    expect(screen.getAllByTestId('analytics-monthly-tooltip')).toHaveLength(1)
    const tooltip = screen.getByTestId('analytics-monthly-tooltip').textContent
    expect(tooltip).toContain(formatMonth('2026-10-01', 'en'))
    expect(tooltip).not.toContain(formatMonth('2026-11-01', 'en'))
    expect(tooltip).toContain('700')
  })
})

describe('MonthlyChart footer', () => {
  it('3 or more full months: how many were overspent', () => {
    renderChart(series({ fullMonths: 3, overMonths: 1 }))

    expect(screen.getByTestId('analytics-monthly-footer').textContent).toBe(
      'Spent more than earned in 1 of 3 full months',
    )
  })

  it('the numbers follow the series', () => {
    renderChart(series({ fullMonths: 11, overMonths: 4 }))

    expect(screen.getByTestId('analytics-monthly-footer').textContent).toBe(
      'Spent more than earned in 4 of 11 full months',
    )
  })

  it('zero months overspent still reads as a sentence', () => {
    renderChart(series({ fullMonths: 5, overMonths: 0 }))

    expect(screen.getByTestId('analytics-monthly-footer').textContent).toBe(
      'Spent more than earned in 0 of 5 full months',
    )
  })

  it('1 or 2 full months: only the "average line appears later" note', () => {
    for (const fullMonths of [1, 2]) {
      renderChart(series({ fullMonths, overMonths: 0, avgSpending: null }))
      expect(screen.getByTestId('analytics-monthly-footer').textContent).toBe(
        'The average line appears after 3 full months',
      )
      cleanup()
    }
  })

  it('no full month: no footer at all', () => {
    renderChart(series({ fullMonths: 0, overMonths: 0, avgSpending: null }))

    expect(screen.queryByTestId('analytics-monthly-footer')).toBeNull()
  })
})

describe('MonthlyChart in Ukrainian', () => {
  it('the title and the footer use Ukrainian wording and plurals', () => {
    setLang('uk', { persist: false })
    renderChart(series({ fullMonths: 5, overMonths: 3 }))

    expect(screen.getByTestId('analytics-monthly').textContent).toContain('Доходи й витрати')
    expect(screen.getByTestId('analytics-monthly-footer').textContent).toBe(
      'Витрати перевищили доходи у 3 з 5 повних місяців',
    )
  })
})
