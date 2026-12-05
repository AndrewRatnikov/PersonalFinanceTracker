import { Line, LineChart, ReferenceDot, ResponsiveContainer, XAxis, YAxis } from 'recharts'

import type { Currency } from '@/lib/domain'
import type { PaceSeries } from '@/lib/analyticsModel'
import type { Period } from '@/lib/analyticsPeriod'
import type { TrendDirection, TrendTone } from '@/components/analytics/ChangeIndicator'
import { useT } from '@/i18n'
import { formatShortMoney } from '@/i18n/format'
import { formatPeriodLabel, formatPeriodName, previousFullPeriod } from '@/lib/analyticsPeriod'
import { cn } from '@/lib/utils'
import { TrendArrow } from '@/components/analytics/ChangeIndicator'
import { Card } from '@/components/ui/card'

interface PaceChartProps {
  series: PaceSeries
  period: Period
  today: string
  hasPrevious: boolean
  mainCurrency: Currency
  className?: string
}

interface PaceEndLabelProps {
  text: string
  alignEnd: boolean
  // Injected by Recharts: the bounding box of the end-point dot.
  viewBox?: { x: number; y: number; width: number; height: number }
}

// The amount at the last point of the current line, drawn above the dot. The
// cumulative current line only climbs towards the dot, so nothing of it lies
// above the dot; a halo in the card colour hides the dashed previous line
// wherever it crosses the text. It renders in the dot's layer, above the lines.
function PaceEndLabel({ text, alignEnd, viewBox }: PaceEndLabelProps) {
  if (!viewBox) return null
  return (
    <text
      x={viewBox.x + viewBox.width / 2}
      y={viewBox.y - 6}
      textAnchor={alignEnd ? 'end' : 'start'}
      fontSize={11}
      fill="var(--foreground)"
      stroke="var(--card)"
      strokeWidth={6}
      strokeLinejoin="round"
      paintOrder="stroke"
    >
      {text}
    </text>
  )
}

// Cumulative spending of the period (solid accent line) against the whole
// previous unit (dashed), with a caption comparing them at today's day.
function PaceChart({ series, period, today, hasPrevious, mainCurrency, className }: PaceChartProps) {
  const { t, lang } = useT()
  const previousFull = previousFullPeriod(period, today)
  // In the right part of the axis (always on a complete period, where the dot
  // sits on the last day) the amount ends at the dot, so it stays inside the
  // plot; elsewhere it starts at the dot.
  const labelOnLeft = series.todayIndex > series.points.length * 0.6

  let caption: { text: string; tone: TrendTone; direction: TrendDirection | null } | null = null
  if (series.hasSpending) {
    if (!hasPrevious || series.previousAtDay === null) {
      caption = {
        text: t('analytics.pace.noPrevious', {
          p: formatPeriodName(previousFull, 'accusative', lang),
        }),
        tone: 'neutral',
        direction: null,
      }
    } else {
      const diff = series.currentTotal - series.previousAtDay
      const p = formatPeriodName(previousFull, 'locative', lang)
      const a = formatShortMoney(Math.abs(diff), mainCurrency, lang)
      if (series.inProgress) {
        caption =
          diff < 0
            ? { text: t('analytics.pace.lessByDay', { a, p }), tone: 'good', direction: 'down' }
            : diff > 0
              ? { text: t('analytics.pace.moreByDay', { a, p }), tone: 'bad', direction: 'up' }
              : { text: t('analytics.pace.sameByDay', { p }), tone: 'neutral', direction: 'flat' }
      } else {
        caption =
          diff < 0
            ? { text: t('analytics.pace.less', { a, p }), tone: 'good', direction: 'down' }
            : diff > 0
              ? { text: t('analytics.pace.more', { a, p }), tone: 'bad', direction: 'up' }
              : { text: t('analytics.pace.same', { p }), tone: 'neutral', direction: 'flat' }
      }
    }
  }

  return (
    <Card data-testid="analytics-pace" className={cn('min-w-0 gap-4 p-4 md:p-6', className)}>
      <h2 className="text-base font-semibold">{t('analytics.pace.title')}</h2>
      {!series.hasSpending || caption === null ? (
        <p data-testid="analytics-pace-empty" className="text-sm text-muted-foreground">
          {t('analytics.noSpending')}
        </p>
      ) : (
        <>
          <p data-testid="analytics-pace-caption" className="flex items-center gap-1.5 text-sm">
            {caption.direction !== null && (
              <TrendArrow direction={caption.direction} tone={caption.tone} />
            )}
            <span>{caption.text}</span>
          </p>
          <div data-testid="analytics-pace-chart" className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series.points} margin={{ top: 24, right: 48, bottom: 0, left: 0 }}>
                <XAxis
                  dataKey="day"
                  tickLine={false}
                  axisLine={false}
                  interval="preserveStartEnd"
                  tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                />
                <YAxis hide />
                {hasPrevious && (
                  <Line
                    type="monotone"
                    dataKey="previous"
                    stroke="var(--chart-2)"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    dot={false}
                    isAnimationActive={false}
                    connectNulls={false}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="current"
                  stroke="var(--chart-accent)"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls={false}
                />
                <ReferenceDot
                  x={series.todayIndex}
                  y={series.currentTotal}
                  r={4}
                  fill="var(--chart-accent)"
                  stroke="var(--background)"
                  label={
                    <PaceEndLabel
                      text={formatShortMoney(series.currentTotal, mainCurrency, lang)}
                      alignEnd={labelOnLeft}
                    />
                  }
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-0.5 w-4 rounded"
                style={{ background: 'var(--chart-accent)' }}
              />
              <span>{formatPeriodLabel(period, today, lang)}</span>
            </span>
            {hasPrevious && (
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block w-4 border-t-2 border-dashed"
                  style={{ borderColor: 'var(--chart-2)' }}
                />
                <span data-testid="analytics-pace-legend-previous">
                  {formatPeriodName(previousFull, 'nominative', lang)}
                </span>
              </span>
            )}
          </div>
        </>
      )}
    </Card>
  )
}

export default PaceChart
