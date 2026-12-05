import type { ReactNode } from 'react'

import type { Currency } from '@/lib/domain'
import type { PeriodTotals } from '@/lib/analyticsModel'
import type { Comparison } from '@/components/analytics/ChangeIndicator'
import { useT } from '@/i18n'
import { formatMoney } from '@/i18n/format'
import { cn } from '@/lib/utils'
import ChangeIndicator from '@/components/analytics/ChangeIndicator'
import { Card } from '@/components/ui/card'

interface SummaryCardProps {
  current: PeriodTotals
  previous: PeriodTotals
  comparison: Comparison
  mainCurrency: Currency
  className?: string
}

const MINUS = '−'

function Figure({
  label,
  amountId,
  amount,
  large = false,
  children,
  className,
}: {
  label: string
  amountId: string
  amount: string
  large?: boolean
  children?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <span className="text-sm text-muted-foreground">{label}</span>
      <span
        data-testid={amountId}
        className={cn(
          'font-semibold tabular-nums break-words',
          large ? 'text-3xl' : 'text-lg',
        )}
      >
        {amount}
      </span>
      {children}
    </div>
  )
}

// Spent, Income, Net (+ savings line) and Avg per day, each with its change.
function SummaryCard({ current, previous, comparison, mainCurrency, className }: SummaryCardProps) {
  const { t, lang } = useT()
  const money = (n: number) => formatMoney(n, mainCurrency, lang)

  const sign = current.net > 0 ? '+' : current.net < 0 ? MINUS : ''
  const net = `${sign}${money(Math.abs(current.net))}`

  let savings: string | null = null
  if (current.income > 0) {
    savings =
      current.net >= 0
        ? t('analytics.saved', { p: Math.round((current.net / current.income) * 100) })
        : t('analytics.overspent', {
            p: Math.round((Math.abs(current.net) / current.income) * 100),
          })
  }

  const rowClass =
    'border-t pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6'

  return (
    <Card
      data-testid="analytics-summary"
      className={cn('flex flex-col gap-4 p-4 md:p-6 lg:grid lg:grid-cols-4 lg:gap-6', className)}
    >
      <Figure label={t('analytics.spent')} amountId="analytics-spent" amount={money(current.spent)} large>
        <ChangeIndicator
          current={current.spent}
          previous={previous.spent}
          comparison={comparison}
          good="down"
          data-testid="analytics-spent-change"
        />
      </Figure>
      <Figure
        label={t('analytics.income')}
        amountId="analytics-income"
        amount={money(current.income)}
        className={rowClass}
      >
        <ChangeIndicator
          current={current.income}
          previous={previous.income}
          comparison={comparison}
          good="up"
          data-testid="analytics-income-change"
        />
      </Figure>
      <Figure label={t('analytics.net')} amountId="analytics-net" amount={net} className={rowClass}>
        {savings !== null && (
          <span data-testid="analytics-savings" className="text-xs text-muted-foreground">
            {savings}
          </span>
        )}
        <ChangeIndicator
          current={current.net}
          previous={previous.net}
          comparison={comparison}
          good="up"
          data-testid="analytics-net-change"
        />
      </Figure>
      <Figure
        label={t('analytics.avgPerDay')}
        amountId="analytics-avg-day"
        amount={money(current.avgPerDay)}
        className={rowClass}
      >
        <ChangeIndicator
          current={current.avgPerDay}
          previous={previous.avgPerDay}
          comparison={comparison}
          good="down"
          data-testid="analytics-avg-day-change"
        />
      </Figure>
    </Card>
  )
}

export default SummaryCard
