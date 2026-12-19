import { useEffect, useState } from 'react'

import type { Currency } from '@/lib/domain'
import type { BudgetCell, BudgetCellState, BudgetHistoryData, BudgetRow } from '@/lib/analyticsModel'
import { useT } from '@/i18n'
import { formatMonthShort, formatShortMoney } from '@/i18n/format'
import { cn } from '@/lib/utils'
import { Card } from '@/components/ui/card'

interface BudgetHistoryProps {
  data: BudgetHistoryData
  today: string
  mainCurrency: Currency
  className?: string
}

const CELL_STATE_CLASS: Record<BudgetCellState, string> = {
  under: 'bg-muted border border-transparent',
  over: 'bg-chart-negative/12 dark:bg-chart-negative/16 border border-chart-negative',
  progress: 'bg-transparent border border-dashed border-muted-foreground',
  before: 'bg-transparent border border-dashed border-muted-foreground/40 text-muted-foreground',
}

const LEGEND_CLASS: Record<'under' | 'over' | 'progress', string> = {
  under: 'bg-muted',
  over: 'bg-chart-negative/12 dark:bg-chart-negative/16 border border-chart-negative',
  progress: 'border border-dashed border-muted-foreground',
}

interface OpenCell {
  categoryId: string
  month: string
}

// Budget heat grid: one row per budget, one cell per month (percent of the
// limit), one tooltip at a time.
function BudgetHistory({ data, today, mainCurrency, className }: BudgetHistoryProps) {
  const { t, lang } = useT()
  const [open, setOpen] = useState<OpenCell | null>(null)
  const currentMonth = today.slice(0, 7)

  // A press outside the cells and the tooltip closes it.
  useEffect(() => {
    if (open === null) return undefined
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (
        target instanceof Element &&
        target.closest('[data-testid="analytics-budget-cell"], [data-testid="analytics-budget-tooltip"]')
      ) {
        return
      }
      setOpen(null)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  const isOpen = (row: BudgetRow, cell: BudgetCell) =>
    open !== null && open.categoryId === row.categoryId && open.month === cell.month

  const short = (n: number) => formatShortMoney(n, mainCurrency, lang)

  const openRow = open === null ? undefined : data.rows.find((r) => r.categoryId === open.categoryId)
  const openCell = openRow?.cells.find((c) => c.month === open?.month)

  // --budget-name-col is set on the rows' wrapper: narrower on phones.
  const columns = {
    gridTemplateColumns: `minmax(var(--budget-name-col), 1.4fr) repeat(${data.months.length}, minmax(0, 1fr))`,
  }

  return (
    <Card data-testid="analytics-budget" className={cn('min-w-0 gap-4 p-4 md:p-6', className)}>
      <h2 className="text-base font-semibold">{t('analytics.budget.title')}</h2>

      <div className="flex flex-col gap-1.5 [--budget-name-col:5rem] sm:[--budget-name-col:5.5rem]">
        <div
          className="grid items-center gap-0.5 text-center text-[10px] tracking-tighter text-muted-foreground sm:gap-1.5 sm:text-xs sm:tracking-normal"
          style={columns}
        >
          <span />
          {data.months.map((month) => (
            <span
              key={month}
              className={cn(month === currentMonth && 'font-semibold text-foreground')}
            >
              {formatMonthShort(`${month}-01`, lang)}
            </span>
          ))}
        </div>

        {data.rows.map((row) => (
          <div
            key={row.categoryId}
            data-testid="analytics-budget-row"
            data-category-id={row.categoryId}
            className="grid items-center gap-0.5 sm:gap-1.5"
            style={columns}
          >
            <span className="flex min-w-0 items-center gap-1.5 text-xs sm:text-sm">
              {row.icon !== null && (
                <span aria-hidden="true" className="shrink-0">
                  {row.icon}
                </span>
              )}
              <span className="min-w-0 line-clamp-2 break-words">{row.name}</span>
            </span>
            {row.cells.map((cell) => (
              <button
                key={cell.month}
                type="button"
                data-testid="analytics-budget-cell"
                data-month={cell.month}
                data-state={cell.state}
                aria-expanded={cell.state === 'before' ? undefined : isOpen(row, cell)}
                className={cn(
                  'flex h-9 min-w-0 items-center justify-center rounded-md text-[10px] font-medium tracking-tighter tabular-nums sm:text-xs sm:tracking-normal',
                  CELL_STATE_CLASS[cell.state],
                )}
                onMouseEnter={() => {
                  if (cell.state !== 'before') setOpen({ categoryId: row.categoryId, month: cell.month })
                }}
                onClick={() => {
                  if (cell.state === 'before') {
                    setOpen(null)
                    return
                  }
                  setOpen(isOpen(row, cell) ? null : { categoryId: row.categoryId, month: cell.month })
                }}
              >
                {cell.state === 'before' || cell.percent === null ? '–' : `${cell.percent}%`}
              </button>
            ))}
          </div>
        ))}
      </div>

      {openRow !== undefined && openCell !== undefined && openCell.state !== 'before' && (
        <div
          data-testid="analytics-budget-tooltip"
          role="status"
          className="flex flex-col gap-0.5 rounded-lg border bg-popover p-3 text-sm text-popover-foreground shadow-sm"
        >
          <span className="font-semibold">
            {`${openRow.name} · ${formatMonthShort(`${openCell.month}-01`, lang)}`}
          </span>
          <span className="tabular-nums">
            {t('analytics.budget.ofLimit', { spent: short(openCell.spent), limit: short(openCell.limit) })}
          </span>
          {openCell.spent > openCell.limit ? (
            <span className="tabular-nums" style={{ color: 'var(--chart-negative)' }}>
              {t('analytics.budget.overBy', { a: short(openCell.spent - openCell.limit) })}
            </span>
          ) : (
            <span className="tabular-nums text-muted-foreground">
              {t('analytics.budget.left', { a: short(openCell.limit - openCell.spent) })}
            </span>
          )}
        </div>
      )}

      <div
        data-testid="analytics-budget-legend"
        className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"
      >
        {(
          [
            ['under', t('analytics.budget.under')],
            ['over', t('analytics.budget.over')],
            ['progress', t('analytics.budget.inProgress')],
          ] as const
        ).map(([state, label]) => (
          <span key={state} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn('inline-block size-3 rounded-sm', LEGEND_CLASS[state])} />
            <span>{label}</span>
          </span>
        ))}
      </div>
      <p data-testid="analytics-budget-note" className="text-xs text-muted-foreground">
        {t('analytics.budget.note')}
      </p>
    </Card>
  )
}

export default BudgetHistory
