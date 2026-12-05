// CONTRACT_GAP: the arrow colour in the caption (--chart-positive for less,
//   --chart-negative for more) has no test id or data attribute in the
//   Interface Contract, so only the caption text is asserted.
// CONTRACT_GAP: the dot and amount label at the last point of the current
//   line have no test id; they are not asserted.
//
// Recharts draws nothing at width 0 in jsdom, so it is replaced by stubs that
// record the props of every <Line> (stroke token, dash). Captions, legend and
// the empty text are plain HTML and are read through the contract test ids.

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type * as Recharts from 'recharts'

import type { PaceSeries } from '@/lib/analyticsModel'
import type { Period } from '@/lib/analyticsPeriod'
import { setLang } from '@/i18n/core'
import PaceChart from '@/components/analytics/PaceChart'

const lines = vi.hoisted(() => ({ props: [] as Array<Record<string, unknown>> }))

vi.mock('recharts', async (importOriginal) => ({
  ...(await importOriginal<typeof Recharts>()),
  ResponsiveContainer: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  LineChart: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Line: (props: Record<string, unknown>) => {
    lines.props.push(props)
    return null
  },
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  CartesianGrid: () => null,
  ReferenceDot: () => null,
}))

const TODAY = '2026-12-04'
const DEC: Period = { from: '2026-12-01', to: TODAY }
const NOV: Period = { from: '2026-11-01', to: '2026-11-30' }

function series(over: Partial<PaceSeries> = {}): PaceSeries {
  return {
    points: Array.from({ length: 31 }, (_, i) => ({
      day: i + 1,
      current: i < 4 ? i * 100 : null,
      previous: i * 50,
    })),
    todayIndex: 4,
    inProgress: true,
    currentTotal: 490,
    previousAtDay: 650,
    hasSpending: true,
    ...over,
  }
}

function renderPace(props: {
  series: PaceSeries
  period?: Period
  hasPrevious?: boolean
  className?: string
}) {
  return render(
    <PaceChart
      series={props.series}
      period={props.period ?? DEC}
      today={TODAY}
      hasPrevious={props.hasPrevious ?? true}
      mainCurrency="UAH"
      {...(props.className === undefined ? {} : { className: props.className })}
    />,
  )
}

// The arrow is an icon or a text glyph; the sentence is what is asserted.
const caption = () =>
  screen
    .getByTestId('analytics-pace-caption')
    .textContent.replace(/[↑↓→]/g, '')
    .trim()

beforeEach(() => {
  setLang('en', { persist: false })
  lines.props.length = 0
})

afterEach(() => {
  cleanup()
  setLang('en', { persist: false })
})

describe('PaceChart without spending', () => {
  it('shows only the title and "No spending in this period"', () => {
    renderPace({ series: series({ hasSpending: false, currentTotal: 0 }) })

    const root = screen.getByTestId('analytics-pace')
    expect(root.textContent).toContain('Spending pace')
    expect(screen.getByTestId('analytics-pace-empty').textContent).toBe('No spending in this period')
    expect(screen.queryByTestId('analytics-pace-caption')).toBeNull()
    expect(screen.queryByTestId('analytics-pace-chart')).toBeNull()
    expect(screen.queryByTestId('analytics-pace-legend-previous')).toBeNull()
  })

  it('with spending there is a chart and no empty text', () => {
    renderPace({ series: series() })

    expect(screen.getByTestId('analytics-pace-chart')).toBeTruthy()
    expect(screen.queryByTestId('analytics-pace-empty')).toBeNull()
  })

  it('merges className onto the root', () => {
    renderPace({ series: series(), className: 'lg:col-start-2 lg:row-start-1' })

    expect(screen.getByTestId('analytics-pace').className.split(/\s+/)).toContain('lg:col-start-2')
  })
})

describe('PaceChart caption for a period in progress', () => {
  it('less than by this day last month', () => {
    renderPace({ series: series({ currentTotal: 490, previousAtDay: 650 }) })

    expect(caption()).toBe('160 UAH less than by this day in November')
  })

  it('more than by this day last month', () => {
    renderPace({ series: series({ currentTotal: 800, previousAtDay: 650 }) })

    expect(caption()).toBe('150 UAH more than by this day in November')
  })

  it('same as by this day last month', () => {
    renderPace({ series: series({ currentTotal: 650, previousAtDay: 650 }) })

    expect(caption()).toBe('Same as by this day in November')
  })

  it('the amount follows the difference', () => {
    renderPace({ series: series({ currentTotal: 100, previousAtDay: 130 }) })

    expect(caption()).toBe('30 UAH less than by this day in November')
  })
})

describe('PaceChart caption for a complete period', () => {
  const complete = (over: Partial<PaceSeries>) =>
    series({ inProgress: false, todayIndex: 30, ...over })

  it('compares totals with the previous month', () => {
    renderPace({ period: NOV, series: complete({ currentTotal: 1650, previousAtDay: 700 }) })

    expect(caption()).toBe('950 UAH more than in October')
  })

  it('less and same', () => {
    renderPace({ period: NOV, series: complete({ currentTotal: 500, previousAtDay: 700 }) })
    expect(caption()).toBe('200 UAH less than in October')
    cleanup()

    renderPace({ period: NOV, series: complete({ currentTotal: 700, previousAtDay: 700 }) })
    expect(caption()).toBe('Same as in October')
  })
})

describe('PaceChart without a previous period', () => {
  it('says there is nothing to compare with yet, with the accusative month name', () => {
    renderPace({ series: series({ previousAtDay: null }), hasPrevious: false })

    expect(caption()).toBe('No November data to compare with yet')
  })

  it('has no previous legend item and no dashed line', () => {
    renderPace({ series: series({ previousAtDay: null }), hasPrevious: false })

    expect(screen.queryByTestId('analytics-pace-legend-previous')).toBeNull()
    expect(lines.props.some((p) => p.stroke === 'var(--chart-2)')).toBe(false)
  })
})

describe('PaceChart lines and legend', () => {
  it('draws the current line solid in --chart-accent and the previous one dashed in --chart-2', () => {
    renderPace({ series: series() })

    const current = lines.props.find((p) => p.stroke === 'var(--chart-accent)')
    const previous = lines.props.find((p) => p.stroke === 'var(--chart-2)')
    expect(current).toBeTruthy()
    expect(previous).toBeTruthy()
    expect(current?.strokeDasharray).toBeFalsy()
    expect(previous?.strokeDasharray).toBeTruthy()
  })

  it('uses only var(--token) strokes', () => {
    renderPace({ series: series() })

    expect(lines.props.length).toBeGreaterThanOrEqual(2)
    for (const p of lines.props) {
      expect(String(p.stroke)).toMatch(/^var\(--[a-z0-9-]+\)$/)
    }
  })

  it('the legend names the current period and the previous month', () => {
    renderPace({ series: series() })

    expect(screen.getByTestId('analytics-pace').textContent).toContain('December 2026')
    expect(screen.getByTestId('analytics-pace-legend-previous').textContent).toBe('November')
  })

  it('the legend follows the period', () => {
    renderPace({ period: NOV, series: series({ inProgress: false, todayIndex: 30 }) })

    expect(screen.getByTestId('analytics-pace').textContent).toContain('November 2026')
    expect(screen.getByTestId('analytics-pace-legend-previous').textContent).toBe('October')
  })
})

describe('PaceChart in Ukrainian', () => {
  beforeEach(() => {
    setLang('uk', { persist: false })
  })

  it('uses the locative month in the in-progress caption', () => {
    renderPace({ series: series({ currentTotal: 490, previousAtDay: 650 }) })

    expect(caption()).toBe('На 160 грн менше, ніж на цей день у листопаді')
  })

  it('uses the accusative month when there is nothing to compare with', () => {
    renderPace({ series: series({ previousAtDay: null }), hasPrevious: false })

    expect(caption()).toBe('Ще немає даних за листопад для порівняння')
  })

  it('uses the locative month for a complete period', () => {
    renderPace({ period: NOV, series: series({ inProgress: false, currentTotal: 1650, previousAtDay: 700 }) })

    expect(caption()).toBe('На 950 грн більше, ніж у жовтні')
  })

  it('the empty text is Ukrainian', () => {
    renderPace({ series: series({ hasSpending: false, currentTotal: 0 }) })

    expect(screen.getByTestId('analytics-pace-empty').textContent).toBe('У цьому періоді витрат немає')
  })
})
