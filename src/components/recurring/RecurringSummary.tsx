import type {
  Category,
  Currency,
  RecurringKind,
} from '@/lib/domain'
import type { NextPayment } from '@/lib/recurringList'
import { useT } from '@/i18n'
import { formatMoney } from '@/lib/money'
import { formatRecurringAmount } from '@/lib/recurrence'
import {
  daysUntil,
  formatNextDate,
  recurringDisplayName,
} from '@/lib/recurringList'
import { cn } from '@/lib/utils'
import { Card } from '@/components/ui/card'

export interface RecurringSummaryProps {
  isLoading: boolean
  /** YYYY-MM-DD, local */
  today: string
  next: NextPayment | null
  /** The next item's category (by kind); undefined when gone. */
  nextCategory: Category | undefined
  mainCurrency: Currency
  /** monthlyTotalsInMain(...) result; null = fall back to `totals`. */
  mainTotals: Array<{
    kind: RecurringKind
    total: number
    approximate: boolean
  }> | null
  /** monthlyTotals(...) result. */
  totals: Array<{ kind: RecurringKind; currency: Currency; total: number }>
  /** Show "Exchange rates unavailable". */
  ratesUnavailable: boolean
  /** Items per kind in the Active tab. */
  activeCounts: { expense: number; income: number }
}

const DASH = '—'

// Literal ids, one per kind.
const CELL_TESTIDS: Record<RecurringKind, string> = {
  expense: 'recurring-summary-expense',
  income: 'recurring-summary-income',
}
const TOTAL_TESTIDS: Record<RecurringKind, string> = {
  expense: 'recurring-summary-expense-total',
  income: 'recurring-summary-income-total',
}
const COUNT_TESTIDS: Record<RecurringKind, string> = {
  expense: 'recurring-summary-expense-count',
  income: 'recurring-summary-income-count',
}

const LABEL_CLASS =
  'text-xs font-medium uppercase tracking-wider text-muted-foreground'

/**
 * The summary card of /recurring: the next expense payment and the monthly
 * expense and income totals. Phones: Next on its own row, the two monthly
 * cells side by side below a rule. From `sm`: three cells in one row.
 */
export function RecurringSummary({
  isLoading,
  today,
  next,
  nextCategory,
  mainCurrency,
  mainTotals,
  totals,
  ratesUnavailable,
  activeCounts,
}: RecurringSummaryProps) {
  const { t, plural, lang } = useT()

  let nextMain = DASH
  let nextSub = ''
  if (!isLoading) {
    if (next === null) {
      nextSub = t('recurring.summary.noUpcoming')
    } else {
      nextMain = `${formatNextDate(next.date, today, lang)} · ${formatRecurringAmount(next.item.amount, next.item.currency)}`
      const days = daysUntil(today, next.date)
      const distance =
        days === 0
          ? t('recurring.summary.today')
          : days === 1
            ? t('recurring.summary.tomorrow')
            : plural('recurring.summary.inDays', days)
      const name = recurringDisplayName(
        next.item,
        nextCategory,
        t('recurring.unknownCategory'),
      )
      nextSub = `${name} · ${distance}`
    }
  }

  const totalText = (kind: RecurringKind): string => {
    if (isLoading) return DASH
    if (mainTotals !== null) {
      const entry = mainTotals.find((m) => m.kind === kind)
      if (!entry) return DASH
      return `${entry.approximate ? '≈ ' : ''}${formatMoney(entry.total, mainCurrency)}`
    }
    const rows = totals.filter((row) => row.kind === kind)
    if (rows.length === 0) return DASH
    return rows
      .map((row) => formatRecurringAmount(row.total, row.currency))
      .join(' + ')
  }

  const monthlyCell = (kind: RecurringKind) => (
    <div
      data-testid={CELL_TESTIDS[kind]}
      className={cn(
        'flex min-w-0 flex-col gap-1 px-4 py-4 sm:px-6',
        kind === 'income' && 'border-l border-border',
      )}
    >
      <div className={LABEL_CLASS}>
        <span className="sm:hidden">
          {kind === 'expense'
            ? t('recurring.summary.expensesPerMonthShort')
            : t('recurring.summary.incomePerMonthShort')}
        </span>
        <span className="hidden sm:inline">
          {kind === 'expense'
            ? t('recurring.summary.expensesPerMonth')
            : t('recurring.summary.incomePerMonth')}
        </span>
      </div>
      <div
        data-testid={TOTAL_TESTIDS[kind]}
        className={cn(
          'text-lg font-semibold tabular-nums break-words',
          kind === 'income'
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-foreground',
        )}
      >
        {totalText(kind)}
      </div>
      <div
        data-testid={COUNT_TESTIDS[kind]}
        className="text-xs text-muted-foreground"
      >
        {isLoading ? '' : plural('recurring.summary.active', activeCounts[kind])}
      </div>
    </div>
  )

  return (
    <Card
      data-testid="recurring-summary"
      role="region"
      aria-label={t('recurring.summary.label')}
      className="gap-0 border py-0 shadow-sm"
    >
      <div className="flex flex-col sm:grid sm:grid-cols-3">
        <div
          data-testid="recurring-summary-next"
          className="flex min-w-0 flex-col gap-1 px-4 py-4 sm:px-6"
        >
          <div className={LABEL_CLASS}>{t('recurring.summary.next')}</div>
          <div
            data-testid="recurring-summary-next-main"
            className="text-lg font-semibold tabular-nums text-foreground break-words"
          >
            {nextMain}
          </div>
          <div
            data-testid="recurring-summary-next-sub"
            className="text-xs text-muted-foreground break-words"
          >
            {nextSub}
          </div>
        </div>
        <div className="grid grid-cols-2 border-t border-border sm:col-span-2 sm:border-t-0 sm:border-l">
          {monthlyCell('expense')}
          {monthlyCell('income')}
        </div>
      </div>
      {ratesUnavailable && (
        <p
          data-testid="recurring-rates-unavailable"
          className="border-t border-border px-4 py-2 text-xs text-muted-foreground sm:px-6"
        >
          {t('recurring.ratesUnavailable')}
        </p>
      )}
    </Card>
  )
}
