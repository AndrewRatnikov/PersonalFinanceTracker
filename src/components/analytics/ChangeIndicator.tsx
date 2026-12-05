import { useT } from '@/i18n'
import { formatChangePercent } from '@/i18n/format'
import { changePercent } from '@/lib/analyticsModel'
import { cn } from '@/lib/utils'

/** How the shown period compares with its previous period (built by the page). */
export interface Comparison {
  hasPrevious: boolean
  /** t('analytics.vs', { p }) */
  vsText: string
  /** t('analytics.noDataFor', { p }) */
  noDataText: string
}

interface ChangeIndicatorProps {
  current: number
  previous: number
  comparison: Comparison
  good: 'up' | 'down'
  /** Category rows: no vs/no-data text, "—" when there is no change. */
  compact?: boolean
  className?: string
  'data-testid'?: string
}

const DASH = '—'

export type TrendDirection = 'up' | 'down' | 'flat'
export type TrendTone = 'good' | 'bad' | 'neutral'

const TONE_COLOUR: Record<TrendTone, string> = {
  good: 'var(--chart-positive)',
  bad: 'var(--chart-negative)',
  neutral: 'var(--muted-foreground)',
}

/**
 * A CSS-drawn arrow (no text, no svg): a triangle up or down, a short bar for
 * flat. Only it carries the tone colour.
 */
export function TrendArrow({ direction, tone }: { direction: TrendDirection; tone: TrendTone }) {
  const colour = TONE_COLOUR[tone]
  if (direction === 'flat') {
    return (
      <span
        aria-hidden="true"
        className="inline-block h-0.5 w-2.5 rounded-full"
        style={{ background: colour }}
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block size-0 border-x-[5px] border-x-transparent',
        direction === 'up' ? 'border-b-[7px]' : 'border-t-[7px]',
      )}
      style={direction === 'up' ? { borderBottomColor: colour } : { borderTopColor: colour }}
    />
  )
}

// Arrow + signed percent + "vs {p}". Only the arrow is coloured.
function ChangeIndicator({
  current,
  previous,
  comparison,
  good,
  compact = false,
  className,
  'data-testid': testId,
}: ChangeIndicatorProps) {
  const { lang } = useT()
  const rootClass = cn(
    'inline-flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground tabular-nums',
    className,
  )

  if (!comparison.hasPrevious) {
    return (
      <span data-testid={testId} className={rootClass}>
        {compact ? DASH : comparison.noDataText}
      </span>
    )
  }

  const change = changePercent(current, previous)
  if (change === null) {
    return (
      <span data-testid={testId} className={rootClass}>
        {compact ? DASH : `${DASH} ${comparison.vsText}`}
      </span>
    )
  }

  const direction: TrendDirection = change > 0 ? 'up' : change < 0 ? 'down' : 'flat'
  const tone: TrendTone = direction === 'flat' ? 'neutral' : direction === good ? 'good' : 'bad'

  return (
    <span data-testid={testId} className={rootClass}>
      <span
        data-testid="analytics-change-arrow"
        data-direction={direction}
        data-tone={tone}
        className="inline-flex items-center"
      >
        <TrendArrow direction={direction} tone={tone} />
      </span>
      <span className="font-medium text-foreground">{formatChangePercent(change, lang)}</span>
      {!compact && <span>{comparison.vsText}</span>}
    </span>
  )
}

export default ChangeIndicator
