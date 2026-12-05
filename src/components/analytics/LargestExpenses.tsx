import { Link } from '@tanstack/react-router'

import type { Currency } from '@/lib/domain'
import type { LargestExpense } from '@/lib/analyticsModel'
import { useT } from '@/i18n'
import { formatDay, formatMoney } from '@/i18n/format'
import { cn } from '@/lib/utils'
import { Card } from '@/components/ui/card'

interface LargestExpensesProps {
  rows: Array<LargestExpense>
  mainCurrency: Currency
  className?: string
}

// The period's biggest expenses; each opens the edit drawer on /transactions.
function LargestExpenses({ rows, mainCurrency, className }: LargestExpensesProps) {
  const { t, lang } = useT()
  return (
    <Card data-testid="analytics-largest" className={cn('min-w-0 gap-4 p-4 md:p-6', className)}>
      <h2 className="text-base font-semibold">{t('analytics.largest')}</h2>
      <ul className="flex flex-col gap-1">
        {rows.map((row) => {
          const category = row.categoryName ?? t('analytics.other')
          return (
            <li key={row.id}>
              <Link
                to="/transactions"
                search={{ edit: row.id }}
                data-testid="analytics-largest-row"
                data-expense-id={row.id}
                className="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted/60"
              >
                <span
                  aria-hidden="true"
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-base"
                >
                  {row.icon}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-medium break-words">
                    {row.description ?? category}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {`${formatDay(row.date, lang)} · ${category}`}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums">
                  {formatMoney(row.amount, mainCurrency, lang)}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

export default LargestExpenses
