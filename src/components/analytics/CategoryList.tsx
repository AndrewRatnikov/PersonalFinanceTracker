import { useState } from 'react'

import type { Currency } from '@/lib/domain'
import type { CategoryRow, EntryKind } from '@/lib/analyticsModel'
import type { Comparison } from '@/components/analytics/ChangeIndicator'
import { useT } from '@/i18n'
import { formatMoney, formatShare } from '@/i18n/format'
import { cn } from '@/lib/utils'
import ChangeIndicator from '@/components/analytics/ChangeIndicator'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

interface CategoryListProps {
  expenseRows: Array<CategoryRow>
  incomeRows: Array<CategoryRow>
  expenseTotal: number
  incomeTotal: number
  defaultKind: EntryKind
  comparison: Comparison
  mainCurrency: Currency
  onOpen: (kind: EntryKind, row: CategoryRow) => void
  className?: string
}

const VISIBLE_ROWS = 8

const SEGMENT_CLASS =
  'min-h-9 flex-1 rounded-md px-3 py-1.5 text-sm font-medium whitespace-normal transition-colors aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm text-muted-foreground'

// "Where it went": Spending | Income toggle and the ranked category rows.
// The page keys it by period, so the toggle and Show all reset on a change.
function CategoryList({
  expenseRows,
  incomeRows,
  expenseTotal,
  incomeTotal,
  defaultKind,
  comparison,
  mainCurrency,
  onOpen,
  className,
}: CategoryListProps) {
  const { t, lang } = useT()
  const [kind, setKind] = useState<EntryKind>(defaultKind)
  const [showAll, setShowAll] = useState(false)

  const rows = kind === 'expense' ? expenseRows : incomeRows
  const total = kind === 'expense' ? expenseTotal : incomeTotal
  const shown = showAll ? rows : rows.slice(0, VISIBLE_ROWS)

  const select = (next: EntryKind) => {
    setKind(next)
    setShowAll(false)
  }

  return (
    <Card data-testid="analytics-where" className={cn('min-w-0 gap-4 p-4 md:p-6', className)}>
      <div className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">{t('analytics.whereItWent')}</h2>
        <div className="flex gap-1 rounded-lg bg-muted p-1">
          <button
            type="button"
            data-testid="analytics-toggle-spending"
            aria-pressed={kind === 'expense'}
            className={SEGMENT_CLASS}
            onClick={() => select('expense')}
          >
            {t('analytics.spending')}
          </button>
          <button
            type="button"
            data-testid="analytics-toggle-income"
            aria-pressed={kind === 'income'}
            className={SEGMENT_CLASS}
            onClick={() => select('income')}
          >
            {t('analytics.income')}
          </button>
        </div>
        <p data-testid="analytics-where-total" className="text-sm text-muted-foreground">
          {formatMoney(total, mainCurrency, lang)}
          {' · '}
          {comparison.hasPrevious ? comparison.vsText : comparison.noDataText}
        </p>
      </div>

      <ul className="flex flex-col gap-1">
        {shown.map((row) => {
          const isNew = comparison.hasPrevious && row.isNew
          return (
            <li key={row.key}>
              <button
                type="button"
                data-testid="analytics-category-row"
                data-category-key={row.key}
                onClick={() => onOpen(kind, row)}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-muted/60"
              >
                <span
                  aria-hidden="true"
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-base"
                >
                  {row.isOther ? null : row.icon}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span
                      data-testid="analytics-category-name"
                      className="min-w-0 text-sm font-medium break-words"
                    >
                      {row.name}
                    </span>
                    <span
                      data-testid="analytics-category-amount"
                      className="shrink-0 text-sm font-semibold tabular-nums"
                    >
                      {formatMoney(row.amount, mainCurrency, lang)}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                      <span
                        className="block h-full rounded-full"
                        style={{
                          width: `${Math.max(0, Math.min(1, row.barRatio)) * 100}%`,
                          background: 'var(--chart-accent)',
                        }}
                      />
                    </span>
                    <span
                      data-testid="analytics-category-share"
                      className="w-10 shrink-0 text-right text-xs text-muted-foreground tabular-nums"
                    >
                      {formatShare(row.share, lang)}
                    </span>
                    {isNew ? (
                      <Badge data-testid="analytics-category-new" variant="secondary">
                        {t('analytics.new')}
                      </Badge>
                    ) : (
                      <ChangeIndicator
                        current={row.amount}
                        previous={row.previousAmount}
                        comparison={comparison}
                        good={kind === 'expense' ? 'down' : 'up'}
                        compact
                        className="shrink-0"
                        data-testid="analytics-category-change"
                      />
                    )}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      {rows.length > VISIBLE_ROWS && (
        <Button
          type="button"
          variant="outline"
          data-testid="analytics-show-all"
          className="w-full"
          onClick={() => setShowAll((v) => !v)}
        >
          {showAll ? t('analytics.showLess') : t('analytics.showAll', { n: rows.length })}
        </Button>
      )}
    </Card>
  )
}

export default CategoryList
