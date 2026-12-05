import { useEffect, useState } from 'react'
import {
  Bar,
  Cell,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts'

import type { Currency } from '@/lib/domain'
import type { MonthlySeries } from '@/lib/analyticsModel'
import { useT } from '@/i18n'
import { formatMoney, formatMonth, formatMonthShort, formatShortMoney } from '@/i18n/format'
import { cn } from '@/lib/utils'
import { TrendArrow } from '@/components/analytics/ChangeIndicator'
import { Card } from '@/components/ui/card'

interface MonthlyChartProps {
  series: MonthlySeries
  mainCurrency: Currency
  className?: string
}

const MINUS = '−'

function LegendItem({ colour, label, dashed = false }: { colour: string; label: string; dashed?: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className={cn('inline-block w-3', dashed ? 'border-t-2 border-dashed' : 'h-3 rounded-sm')}
        style={dashed ? { borderColor: colour } : { background: colour }}
      />
      <span>{label}</span>
    </span>
  )
}

// Income vs spending over the 12 months ending with the period's last month.
function MonthlyChart({ series, mainCurrency, className }: MonthlyChartProps) {
  const { t, plural, lang } = useT()
  const [openMonth, setOpenMonth] = useState<string | null>(null)

  // A press outside the hit buttons and the tooltip closes it.
  useEffect(() => {
    if (openMonth === null) return undefined
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (
        target instanceof Element &&
        target.closest('[data-testid="analytics-monthly-month"], [data-testid="analytics-monthly-tooltip"]')
      ) {
        return
      }
      setOpenMonth(null)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [openMonth])

  const inPeriod = series.months.filter((m) => m.inPeriod)
  const firstIn = inPeriod.length > 0 ? inPeriod[0].month : null
  const lastIn = inPeriod.length > 0 ? inPeriod[inPeriod.length - 1].month : null
  const open = series.months.find((m) => m.month === openMonth) ?? null

  const money = (n: number) => formatMoney(n, mainCurrency, lang)
  const signed = (n: number) =>
    `${n > 0 ? '+' : n < 0 ? MINUS : ''}${money(Math.abs(n))}`

  let footer: string | null = null
  if (series.fullMonths >= 3) {
    footer = plural('analytics.monthly.overMonths', series.fullMonths, {
      k: series.overMonths,
      n: series.fullMonths,
    })
  } else if (series.fullMonths > 0) {
    footer = t('analytics.monthly.avgLater')
  }

  const netDirection = open === null || open.net === 0 ? 'flat' : open.net > 0 ? 'up' : 'down'
  const netTone = netDirection === 'flat' ? 'neutral' : netDirection === 'up' ? 'good' : 'bad'

  return (
    <Card
      data-testid="analytics-monthly"
      className={cn('min-w-0 gap-4 p-4 md:p-6', className)}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">{t('analytics.monthly.title')}</h2>
        <span className="text-xs text-muted-foreground">{t('analytics.monthly.last12')}</span>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <LegendItem colour="var(--chart-1)" label={t('analytics.income')} />
        <LegendItem colour="var(--chart-accent)" label={t('analytics.spent')} />
        <LegendItem colour="var(--foreground)" label={t('analytics.net')} />
        {series.avgSpending !== null && (
          <span data-testid="analytics-monthly-avg-legend" className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block w-3 border-t-2 border-dashed"
              style={{ borderColor: 'var(--chart-accent)' }}
            />
            <span>
              {t('analytics.monthly.avgSpending')}{' '}
              {formatShortMoney(series.avgSpending, mainCurrency, lang)}
            </span>
          </span>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <div data-testid="analytics-monthly-chart" className="relative h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={series.months} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
              <XAxis dataKey="month" hide />
              <YAxis hide />
              {firstIn !== null && lastIn !== null && (
                <ReferenceArea x1={firstIn} x2={lastIn} fill="var(--muted)" fillOpacity={1} />
              )}
              <Bar dataKey="income" fill="var(--chart-1)" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                {series.months.map((m) => (
                  <Cell key={m.month} fillOpacity={m.inPeriod ? 1 : 0.5} />
                ))}
              </Bar>
              <Bar
                dataKey="spent"
                fill="var(--chart-accent)"
                radius={[3, 3, 0, 0]}
                isAnimationActive={false}
              >
                {series.months.map((m) => (
                  <Cell key={m.month} fillOpacity={m.inPeriod ? 1 : 0.5} />
                ))}
              </Bar>
              <Line
                type="monotone"
                dataKey="net"
                stroke="var(--foreground)"
                strokeWidth={1.5}
                isAnimationActive={false}
                dot={(props: { cx?: number; cy?: number; index?: number }) => {
                  const point = props.index === undefined ? undefined : series.months[props.index]
                  const key = `net-dot-${props.index ?? 'x'}`
                  if (!point?.hasEntries || props.cx === undefined || props.cy === undefined) {
                    return <g key={key} />
                  }
                  return (
                    <circle key={key} cx={props.cx} cy={props.cy} r={2.5} fill="var(--foreground)" />
                  )
                }}
              />
              {series.avgSpending !== null && (
                <ReferenceLine
                  y={series.avgSpending}
                  stroke="var(--chart-accent)"
                  strokeDasharray="4 4"
                  strokeWidth={1}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
          <div className="absolute inset-0 grid grid-cols-12">
            {series.months.map((m) => (
              <button
                key={m.month}
                type="button"
                data-testid="analytics-monthly-month"
                data-month={m.month}
                data-in-period={m.inPeriod ? 'true' : 'false'}
                aria-label={formatMonth(`${m.month}-01`, lang)}
                aria-pressed={openMonth === m.month}
                className="h-full w-full bg-transparent"
                onClick={() => setOpenMonth((current) => (current === m.month ? null : m.month))}
              />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-12 text-center text-[10px] text-muted-foreground">
          {series.months.map((m) => (
            <span key={m.month} className={cn(m.inPeriod && 'font-semibold text-foreground')}>
              {formatMonthShort(`${m.month}-01`, lang)}
            </span>
          ))}
        </div>
      </div>

      {open !== null && (
        <div
          data-testid="analytics-monthly-tooltip"
          role="status"
          className="flex flex-col gap-1 rounded-lg border bg-popover p-3 text-sm text-popover-foreground shadow-sm"
        >
          <span className="font-semibold">{formatMonth(`${open.month}-01`, lang)}</span>
          <span className="flex justify-between gap-4">
            <span className="text-muted-foreground">{t('analytics.income')}</span>
            <span className="tabular-nums">{money(open.income)}</span>
          </span>
          <span className="flex justify-between gap-4">
            <span className="text-muted-foreground">{t('analytics.spent')}</span>
            <span className="tabular-nums">{money(open.spent)}</span>
          </span>
          <span className="flex justify-between gap-4">
            <span className="text-muted-foreground">{t('analytics.net')}</span>
            <span className="flex items-center gap-1 tabular-nums">
              <TrendArrow direction={netDirection} tone={netTone} />
              {signed(open.net)}
            </span>
          </span>
        </div>
      )}

      {footer !== null && (
        <p data-testid="analytics-monthly-footer" className="text-xs text-muted-foreground">
          {footer}
        </p>
      )}
    </Card>
  )
}

export default MonthlyChart
