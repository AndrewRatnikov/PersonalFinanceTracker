import { useState } from 'react'

import type { MessageKey } from '@/i18n/core'
import type { AnalyticsSearch, Period, PresetId } from '@/lib/analyticsPeriod'
import { useT } from '@/i18n'
import {
  PRESETS,
  canGoForward,
  formatPeriodLabel,
  highlightedPreset,
  periodSubLabel,
  presetSearch,
  shiftPeriod,
  validateCustomRange,
} from '@/lib/analyticsPeriod'
import { Button } from '@/components/ui/button'

interface PeriodBarProps {
  period: Period
  today: string
  onChange: (next: AnalyticsSearch) => void
}

const PRESET_LABEL: Record<PresetId, MessageKey> = {
  'this-month': 'analytics.period.thisMonth',
  'last-month': 'analytics.period.lastMonth',
  'three-months': 'analytics.period.threeMonths',
  'year-to-date': 'analytics.period.yearToDate',
  'twelve-months': 'analytics.period.twelveMonths',
}

const CHIP_CLASS =
  'min-h-9 shrink-0 rounded-md px-3 py-1.5 text-sm font-medium whitespace-normal text-muted-foreground transition-colors aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm'

// Period bar: ‹ label › arrows, preset chips and the Custom From/To inputs.
function PeriodBar({ period, today, onChange }: PeriodBarProps) {
  const { t, lang } = useT()
  const [custom, setCustom] = useState<{ from: string; to: string } | null>(null)
  const [error, setError] = useState<MessageKey | null>(null)

  const highlighted = custom === null ? highlightedPreset(period, today) : null
  const subLabel = periodSubLabel(period, today, lang)
  const forward = canGoForward(period, today)

  const shift = (direction: -1 | 1) => {
    const next = shiftPeriod(period, direction, today)
    onChange({ from: next.from, to: next.to })
  }

  const pickPreset = (preset: PresetId) => {
    setCustom(null)
    setError(null)
    onChange(presetSearch(preset, today))
  }

  const openCustom = () => {
    setCustom({ from: period.from, to: period.to })
    setError(null)
  }

  const changeCustom = (next: { from: string; to: string }) => {
    setCustom(next)
    const problem = validateCustomRange(next.from, next.to, today)
    setError(problem)
    if (problem === null) onChange({ from: next.from, to: next.to })
  }

  return (
    <div data-testid="analytics-period-bar" className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-col gap-3 lg:flex-row-reverse lg:items-center lg:gap-4">
        <div className="flex items-center justify-between gap-2 lg:justify-start">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            data-testid="analytics-period-prev"
            aria-label={t('analytics.period.previous')}
            className="size-11"
            onClick={() => shift(-1)}
          >
            <span aria-hidden="true" className="text-2xl leading-none">
              ‹
            </span>
          </Button>
          <div className="flex min-w-[150px] flex-col items-center text-center">
            <span data-testid="analytics-period-label" className="text-base font-semibold">
              {formatPeriodLabel(period, today, lang)}
            </span>
            {subLabel !== null && (
              <span data-testid="analytics-period-sublabel" className="text-xs text-muted-foreground">
                {t('analytics.period.soFar', { range: subLabel })}
              </span>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            data-testid="analytics-period-next"
            aria-label={t('analytics.period.next')}
            className="size-11"
            disabled={!forward}
            onClick={() => {
              if (forward) shift(1)
            }}
          >
            <span aria-hidden="true" className="text-2xl leading-none">
              ›
            </span>
          </Button>
        </div>

        <div className="min-w-0">
          <div
            role="group"
            data-testid="analytics-preset-group"
            className="flex w-fit max-w-full flex-wrap gap-1 rounded-lg bg-muted p-1"
          >
            {PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                data-testid={`analytics-preset-${preset}`}
                aria-pressed={highlighted === preset}
                className={CHIP_CLASS}
                onClick={() => pickPreset(preset)}
              >
                {t(PRESET_LABEL[preset])}
              </button>
            ))}
            <button
              type="button"
              data-testid="analytics-preset-custom"
              aria-pressed={custom !== null}
              className={CHIP_CLASS}
              onClick={openCustom}
            >
              {t('analytics.period.custom')}
            </button>
          </div>
        </div>
      </div>

      {custom !== null && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted-foreground">{t('analytics.filters.from')}</span>
              <input
                type="date"
                data-testid="analytics-custom-from"
                value={custom.from}
                max={today}
                onChange={(e) => changeCustom({ from: e.target.value, to: custom.to })}
                className="h-9 rounded-md border bg-background px-2 text-base sm:text-sm"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted-foreground">{t('analytics.filters.to')}</span>
              <input
                type="date"
                data-testid="analytics-custom-to"
                value={custom.to}
                max={today}
                onChange={(e) => changeCustom({ from: custom.from, to: e.target.value })}
                className="h-9 rounded-md border bg-background px-2 text-base sm:text-sm"
              />
            </label>
          </div>
          {error !== null && (
            <p data-testid="analytics-custom-error" role="alert" className="text-sm text-destructive">
              {t(error)}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export default PeriodBar
