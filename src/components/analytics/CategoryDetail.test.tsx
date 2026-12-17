// CONTRACT_GAP: the drag handle of the bottom sheet, the 40 px category icon and
//   the 40 % opacity of the bars outside the period have no test id, so they
//   are not asserted.
// CONTRACT_GAP: how the amount in "avg {a}" is rounded is not specified; the
//   label is asserted by its "avg " prefix and the leading digits.
//
// The Radix Sheet renders in a portal, so everything is queried through
// `screen`. The layout switch (useWideLayout) and the back-gesture hook
// (useCloseOnBack) are mocked; the router Link is a plain anchor that also
// prints its `search` so link targets can be read. Recharts is replaced by
// stubs that record the props of Bar and ReferenceLine (token colours, dash,
// the average value).
//
// "See all transactions": both kinds now link to /transactions with a `type`
// (an income category used to go to /income without a filter).

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type * as ReactRouter from '@tanstack/react-router'
import type * as Recharts from 'recharts'

import type { CategoryDetailData, CategoryRow, EntryKind } from '@/lib/analyticsModel'
import type { Period } from '@/lib/analyticsPeriod'
import { setLang } from '@/i18n/core'
import { formatMoney, formatMonthRange } from '@/i18n/format'
import { OTHER_CATEGORY_KEY } from '@/lib/analyticsModel'
import { useCloseOnBack } from '@/lib/useCloseOnBack'
import { useWideLayout } from '@/lib/useWideLayout'
import CategoryDetail from '@/components/analytics/CategoryDetail'

const drawn = vi.hoisted(() => ({
  bars: [] as Array<Record<string, unknown>>,
  refLines: [] as Array<Record<string, unknown>>,
}))

vi.mock('@/lib/useWideLayout', () => ({ useWideLayout: vi.fn() }))
vi.mock('@/lib/useCloseOnBack', () => ({ useCloseOnBack: vi.fn() }))

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactRouter>()),
  Link: ({
    to,
    search,
    children,
    ...rest
  }: {
    to: string
    search?: Record<string, string>
    children?: ReactNode
  } & Record<string, unknown>) => (
    <a
      href={search === undefined ? to : `${to}?${new URLSearchParams(search).toString()}`}
      {...rest}
    >
      {children}
    </a>
  ),
}))

vi.mock('recharts', async (importOriginal) => ({
  ...(await importOriginal<typeof Recharts>()),
  ResponsiveContainer: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  BarChart: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Bar: (props: Record<string, unknown>) => {
    drawn.bars.push(props)
    return null
  },
  ReferenceLine: (props: Record<string, unknown>) => {
    drawn.refLines.push(props)
    return null
  },
  Cell: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  CartesianGrid: () => null,
}))

const TODAY = '2026-12-04'
const DEC: Period = { from: '2026-12-01', to: TODAY }
const NOV: Period = { from: '2026-11-01', to: '2026-11-30' }
const money = (n: number) => formatMoney(n, 'UAH', 'en')

const FOOD_ROW: CategoryRow = {
  key: 'c-food',
  categoryId: 'c-food',
  name: 'Food',
  icon: '🍔',
  isOther: false,
  amount: 150,
  previousAmount: 250,
  change: -40,
  isNew: false,
  share: 30,
  barRatio: 0.5,
}
const OTHER_ROW: CategoryRow = {
  ...FOOD_ROW,
  key: OTHER_CATEGORY_KEY,
  categoryId: null,
  name: 'Other',
  icon: null,
  isOther: true,
}
const SALARY_ROW: CategoryRow = {
  ...FOOD_ROW,
  key: 'ic-salary',
  categoryId: 'ic-salary',
  name: 'Salary',
  icon: '💼',
  amount: 5000,
}

function data(over: Partial<CategoryDetailData> = {}): CategoryDetailData {
  return {
    months: [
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
    ].map((month) => ({
      month,
      amount: month === '2026-11' ? 1250 : month === '2026-12' ? 150 : 0,
      inPeriod: month === '2026-12',
    })),
    average: 816.6667,
    averageRange: { from: '2026-09', to: '2026-11' },
    periodAmount: 150,
    showVsAverage: true,
    ofAverage: 18,
    daysSoFar: { day: 4, days: 31 },
    topDescriptions: [
      { label: 'lunch', count: 2, total: 150 },
      { label: null, count: 1, total: 40 },
    ],
    largest: [
      { id: 'e1', kind: 'expense', description: 'Lunch', date: '2026-12-02', amount: 100 },
      { id: 'e3', kind: 'expense', description: null, date: '2026-12-04', amount: 50 },
    ],
    ...over,
  }
}

function renderDetail(
  over: Partial<{
    open: boolean
    kind: EntryKind
    row: CategoryRow | null
    data: CategoryDetailData | null
    period: Period
  }> = {},
) {
  const onOpenChange = vi.fn<(open: boolean) => void>()
  render(
    <CategoryDetail
      open={over.open ?? true}
      onOpenChange={onOpenChange}
      kind={over.kind ?? 'expense'}
      row={over.row === undefined ? FOOD_ROW : over.row}
      data={over.data === undefined ? data() : over.data}
      period={over.period ?? DEC}
      today={TODAY}
      mainCurrency="UAH"
    />,
  )
  return onOpenChange
}

const text = (id: string) => screen.getByTestId(id).textContent
const hrefOf = (id: string) => screen.getByTestId(id).getAttribute('href') ?? ''
const paramsOf = (href: string) => new URL(href, 'http://localhost').searchParams

beforeEach(() => {
  setLang('en', { persist: false })
  vi.mocked(useWideLayout).mockReturnValue(false)
  drawn.bars.length = 0
  drawn.refLines.length = 0
})

afterEach(() => {
  cleanup()
  vi.mocked(useCloseOnBack).mockClear()
  setLang('en', { persist: false })
})

describe('CategoryDetail open and layout', () => {
  it('renders nothing while closed, even without a row', () => {
    renderDetail({ open: false, row: null, data: null })

    expect(screen.queryByTestId('analytics-detail')).toBeNull()
  })

  it('is a bottom sheet on a narrow screen', () => {
    vi.mocked(useWideLayout).mockReturnValue(false)
    renderDetail()

    const panel = screen.getByTestId('analytics-detail')
    expect(panel.getAttribute('data-side')).toBe('bottom')
    expect(panel.className.split(/\s+/)).not.toContain('w-[440px]')
  })

  it('is a bottom sheet while the layout is not known yet', () => {
    vi.mocked(useWideLayout).mockReturnValue(null)
    renderDetail()

    expect(screen.getByTestId('analytics-detail').getAttribute('data-side')).toBe('bottom')
  })

  it('is a 440 px right panel on a wide screen', () => {
    vi.mocked(useWideLayout).mockReturnValue(true)
    renderDetail()

    const panel = screen.getByTestId('analytics-detail')
    expect(panel.getAttribute('data-side')).toBe('right')
    expect(panel.className.split(/\s+/)).toContain('w-[440px]')
  })

  it('shows the category name as the title and its icon', () => {
    renderDetail()

    expect(text('analytics-detail-title')).toBe('Food')
    expect(screen.getByTestId('analytics-detail').textContent).toContain('🍔')
  })

  it('another row gives another title', () => {
    renderDetail({ row: OTHER_ROW })

    expect(text('analytics-detail-title')).toBe('Other')
  })

  it('the subtitle is the period label plus the "so far" range while in progress', () => {
    renderDetail()

    expect(text('analytics-detail-subtitle')).toContain('December 2026')
    expect(text('analytics-detail-subtitle')).toContain('1–4 Dec · so far')
  })

  it('the subtitle is just the label for a complete period', () => {
    renderDetail({ period: NOV })

    expect(text('analytics-detail-subtitle')).toBe('November 2026')
  })
})

describe('CategoryDetail closing', () => {
  it('the close button asks to close and is named in the UI language', () => {
    const onOpenChange = renderDetail()

    const close = screen.getByTestId('analytics-detail-close')
    expect(close.getAttribute('aria-label') ?? close.textContent).toBe('Close')
    fireEvent.click(close)

    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('Escape closes it', () => {
    const onOpenChange = renderDetail()

    fireEvent.keyDown(screen.getByTestId('analytics-detail'), { key: 'Escape' })

    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('has just one close button (the sheet’s own is off)', () => {
    renderDetail()

    const buttons = within(screen.getByTestId('analytics-detail'))
      .getAllByRole('button')
      .filter((b) => /close/i.test(`${b.getAttribute('aria-label') ?? ''}${b.textContent}`))
    expect(buttons).toHaveLength(1)
  })

  it('hooks into the back gesture while open', () => {
    const onOpenChange = renderDetail()

    const calls = vi.mocked(useCloseOnBack).mock.calls
    const last = calls[calls.length - 1]
    expect(last[0]).toBe(true)
    last[1]()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('tells the hook it is closed when closed', () => {
    renderDetail({ open: false })

    const calls = vi.mocked(useCloseOnBack).mock.calls
    expect(calls[calls.length - 1][0]).toBe(false)
  })
})

describe('CategoryDetail tiles', () => {
  it('the average tile shows the average and the months it covers', () => {
    renderDetail()

    const tile = text('analytics-detail-avg')
    expect(tile).toContain('Average per month')
    expect(tile).toContain(money(816.6667))
    expect(tile).toContain(formatMonthRange('2026-09-01', '2026-11-30', 'en'))
  })

  it('without an average the tile shows a dash and there is no average line or label', () => {
    renderDetail({ data: data({ average: null, averageRange: null, ofAverage: null }) })

    expect(text('analytics-detail-avg')).toContain('—')
    expect(screen.queryByTestId('analytics-detail-avg-label')).toBeNull()
    expect(drawn.refLines).toHaveLength(0)
  })

  it('a single month has the "vs average" tile with amount, percent and days so far', () => {
    renderDetail()

    const tile = text('analytics-detail-vs-avg')
    expect(tile).toContain('This period vs average')
    expect(tile).toContain(money(150))
    expect(tile).toContain('18% of your monthly average')
    expect(tile).toContain('4 of 31 days so far')
  })

  it('a complete month has no days so far', () => {
    renderDetail({
      period: NOV,
      data: data({ periodAmount: 1250, ofAverage: 153, daysSoFar: null }),
    })

    const tile = text('analytics-detail-vs-avg')
    expect(tile).toContain(money(1250))
    expect(tile).toContain('153% of your monthly average')
    expect(tile).not.toContain('days so far')
  })

  it('has no "vs average" tile for a longer period', () => {
    renderDetail({
      data: data({ showVsAverage: false, ofAverage: null, daysSoFar: null }),
    })

    expect(screen.queryByTestId('analytics-detail-vs-avg')).toBeNull()
    expect(screen.getByTestId('analytics-detail-avg')).toBeTruthy()
  })

  it('has no percent in the tile when there is no average to compare with', () => {
    renderDetail({ data: data({ average: null, averageRange: null, ofAverage: null }) })

    expect(text('analytics-detail-vs-avg')).not.toContain('of your monthly average')
  })
})

describe('CategoryDetail chart', () => {
  it('has the chart with accent bars and a dashed --foreground line at the average', () => {
    renderDetail()

    expect(screen.getByTestId('analytics-detail-chart')).toBeTruthy()
    expect(drawn.bars.some((b) => b.fill === 'var(--chart-accent)')).toBe(true)
    const line = drawn.refLines.find((l) => l.stroke === 'var(--foreground)')
    expect(line).toBeTruthy()
    expect(line?.strokeDasharray).toBeTruthy()
    expect(line?.y).toBeCloseTo(816.6667, 3)
  })

  it('the average label reads "avg …"', () => {
    renderDetail({ data: data({ average: 816.2 }) })

    expect(text('analytics-detail-avg-label')).toMatch(/^avg 816/)
  })

  it('the line follows the average', () => {
    renderDetail({ data: data({ average: 100 }) })

    expect(drawn.refLines.find((l) => l.stroke === 'var(--foreground)')?.y).toBe(100)
    expect(text('analytics-detail-avg-label')).toMatch(/^avg 100/)
  })
})

describe('CategoryDetail lists', () => {
  it('top descriptions show label, count and total, a missing one is "No description"', () => {
    renderDetail()

    expect(text('analytics-detail-descriptions')).toContain('Top descriptions')
    const rows = screen.getAllByTestId('analytics-detail-description-row')
    expect(rows).toHaveLength(2)
    expect(rows[0].textContent).toContain('lunch')
    expect(rows[0].textContent).toContain('2×')
    expect(rows[0].textContent).toContain(money(150))
    expect(rows[1].textContent).toContain('No description')
    expect(rows[1].textContent).toContain('1×')
    expect(rows[1].textContent).toContain(money(40))
  })

  it('largest entries show description, date and amount', () => {
    renderDetail()

    expect(text('analytics-detail-largest')).toContain('Largest entries')
    const rows = screen.getAllByTestId('analytics-detail-largest-row')
    expect(rows.map((r) => r.getAttribute('data-entry-id'))).toEqual(['e1', 'e3'])
    expect(rows[0].textContent).toContain('Lunch')
    expect(rows[0].textContent).toContain(money(100))
    expect(rows[1].textContent).toContain(money(50))
  })

  it('expense entries link to the edit drawer', () => {
    renderDetail()

    const rows = screen.getAllByTestId('analytics-detail-largest-row')
    expect(rows[0].tagName).toBe('A')
    expect(rows[0].getAttribute('href')).toBe('/transactions?edit=e1')
    expect(rows[1].getAttribute('href')).toBe('/transactions?edit=e3')
  })

  it('income entries are not links', () => {
    renderDetail({
      kind: 'income',
      row: SALARY_ROW,
      data: data({
        largest: [{ id: 'i1', kind: 'income', description: 'Pay', date: '2026-12-01', amount: 5000 }],
      }),
    })

    const row = screen.getByTestId('analytics-detail-largest-row')
    expect(row.tagName).toBe('DIV')
    expect(row.getAttribute('href')).toBeNull()
    expect(within(row).queryByRole('link')).toBeNull()
    expect(row.getAttribute('data-entry-id')).toBe('i1')
  })

  it('empty lists render no rows', () => {
    renderDetail({ data: data({ topDescriptions: [], largest: [] }) })

    expect(screen.queryAllByTestId('analytics-detail-description-row')).toHaveLength(0)
    expect(screen.queryAllByTestId('analytics-detail-largest-row')).toHaveLength(0)
  })
})

describe('CategoryDetail See all transactions', () => {
  it('an expense category links to its filtered transactions', () => {
    renderDetail()

    const href = hrefOf('analytics-detail-see-all')
    expect(text('analytics-detail-see-all')).toContain('See all transactions')
    expect(new URL(href, 'http://localhost').pathname).toBe('/transactions')
    expect(paramsOf(href).get('category')).toBe('c-food')
    expect(paramsOf(href).get('from')).toBe('2026-12-01')
    expect(paramsOf(href).get('to')).toBe(TODAY)
    expect(paramsOf(href).get('type')).toBe('expense')
  })

  it('the link follows the period', () => {
    renderDetail({ period: NOV })

    const params = paramsOf(hrefOf('analytics-detail-see-all'))
    expect(params.get('from')).toBe('2026-11-01')
    expect(params.get('to')).toBe('2026-11-30')
  })

  it('the Other row has no category param', () => {
    renderDetail({ row: OTHER_ROW })

    const params = paramsOf(hrefOf('analytics-detail-see-all'))
    expect(params.has('category')).toBe(false)
    expect(params.get('from')).toBe('2026-12-01')
    expect(params.get('to')).toBe(TODAY)
    expect(params.get('type')).toBe('expense')
  })

  it('an income category goes to /transactions with type=income and the period filter', () => {
    renderDetail({ kind: 'income', row: SALARY_ROW })

    const href = hrefOf('analytics-detail-see-all')
    expect(new URL(href, 'http://localhost').pathname).toBe('/transactions')
    expect(paramsOf(href).get('type')).toBe('income')
    expect(paramsOf(href).get('category')).toBe('ic-salary')
    expect(paramsOf(href).get('from')).toBe('2026-12-01')
    expect(paramsOf(href).get('to')).toBe(TODAY)
  })

  it('an income link follows the period too', () => {
    renderDetail({ kind: 'income', row: SALARY_ROW, period: NOV })

    const params = paramsOf(hrefOf('analytics-detail-see-all'))
    expect(params.get('from')).toBe('2026-11-01')
    expect(params.get('to')).toBe('2026-11-30')
    expect(params.get('type')).toBe('income')
  })

  it('the income Other row has type and range but no category param', () => {
    renderDetail({ kind: 'income', row: OTHER_ROW })

    const href = hrefOf('analytics-detail-see-all')
    expect(new URL(href, 'http://localhost').pathname).toBe('/transactions')
    const params = paramsOf(href)
    expect(params.has('category')).toBe(false)
    expect(params.get('type')).toBe('income')
    expect(params.get('from')).toBe('2026-12-01')
  })

  it('never links to the removed /income page', () => {
    renderDetail({ kind: 'income', row: SALARY_ROW })

    expect(new URL(hrefOf('analytics-detail-see-all'), 'http://localhost').pathname).not.toBe(
      '/income',
    )
  })
})

describe('CategoryDetail in Ukrainian', () => {
  it('has Ukrainian labels and no English "Close"', () => {
    setLang('uk', { persist: false })
    renderDetail()

    const close = screen.getByTestId('analytics-detail-close')
    expect(close.getAttribute('aria-label') ?? close.textContent).toBe('Закрити')
    expect(text('analytics-detail-avg')).toContain('У середньому за місяць')
    expect(text('analytics-detail-see-all')).toContain('Переглянути всі транзакції')
    expect(text('analytics-detail-vs-avg')).toContain('Минуло 4 з 31 дня')
    expect(screen.getByTestId('analytics-detail').textContent).not.toMatch(/\bClose\b/)
    expect(screen.getByTestId('analytics-detail').innerHTML).not.toMatch(/>Close</)
  })
})
