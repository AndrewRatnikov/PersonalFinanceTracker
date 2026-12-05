import type { Currency } from '@/lib/domain'
import { useT } from '@/i18n'
import { formatMoney } from '@/i18n/format'
import { Card, CardContent } from '@/components/ui/card'

// Home's compact totals: what was spent today and this month, in the main
// currency. Phone: Today large, This month on the right. Desktop: a card with
// Spent this month large, then Today.
export function HomeTotals({
  variant,
  today,
  month,
  mainCurrency,
}: {
  variant: 'phone' | 'desktop'
  today: number
  month: number
  mainCurrency: Currency
}) {
  const { t } = useT()

  if (variant === 'desktop') {
    return (
      <Card data-testid="home-totals">
        <CardContent className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">
              {t('dashboard.spentThisMonth')}
            </p>
            <p
              data-testid="home-totals-month"
              className="text-3xl font-bold tabular-nums tracking-tight"
            >
              {formatMoney(month, mainCurrency)}
            </p>
          </div>
          <div className="min-w-0 text-right">
            <p className="text-sm text-muted-foreground">{t('dashboard.today')}</p>
            <p
              data-testid="home-totals-today"
              className="text-lg font-semibold tabular-nums"
            >
              {formatMoney(today, mainCurrency)}
            </p>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <section
      data-testid="home-totals"
      className="flex flex-wrap items-end justify-between gap-4"
    >
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">{t('dashboard.today')}</p>
        <p
          data-testid="home-totals-today"
          className="text-3xl font-bold tabular-nums tracking-tight"
        >
          {formatMoney(today, mainCurrency)}
        </p>
      </div>
      <div className="min-w-0 text-right">
        <p className="text-sm text-muted-foreground">{t('dashboard.thisMonth')}</p>
        <p
          data-testid="home-totals-month"
          className="text-lg font-semibold tabular-nums"
        >
          {formatMoney(month, mainCurrency)}
        </p>
      </div>
    </section>
  )
}
