import { Link } from '@tanstack/react-router'
import { ChevronRight, X } from 'lucide-react'
import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from 'recharts'

import type { Currency } from '@/lib/domain'
import type { CategoryDetailData, CategoryRow, DetailEntry, EntryKind } from '@/lib/analyticsModel'
import type { Period } from '@/lib/analyticsPeriod'
import { useT } from '@/i18n'
import {
  formatDay,
  formatMoney,
  formatMonthRange,
  formatMonthShort,
  formatShortMoney,
} from '@/i18n/format'
import { categorySeeAll } from '@/lib/analyticsModel'
import { formatPeriodLabel, periodSubLabel } from '@/lib/analyticsPeriod'
import { useCloseOnBack } from '@/lib/useCloseOnBack'
import { useWideLayout } from '@/lib/useWideLayout'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'

interface CategoryDetailProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  kind: EntryKind
  row: CategoryRow | null
  data: CategoryDetailData | null
  period: Period
  today: string
  mainCurrency: Currency
}

const DASH = '—'

function EntryRowContent({ entry, mainCurrency }: { entry: DetailEntry; mainCurrency: Currency }) {
  const { t, lang } = useT()
  return (
    <>
      <span className="flex min-w-0 flex-1 flex-col">
        <span
          className={cn(
            'text-sm break-words',
            entry.description === null && 'italic text-muted-foreground',
          )}
        >
          {entry.description ?? t('analytics.detail.noDescription')}
        </span>
        <span className="text-xs text-muted-foreground">{formatDay(entry.date, lang)}</span>
      </span>
      <span className="shrink-0 text-sm font-semibold tabular-nums">
        {formatMoney(entry.amount, mainCurrency, lang)}
      </span>
    </>
  )
}

// Category detail: a bottom sheet on phones, a 440 px right panel from 1024 px.
function CategoryDetail({
  open,
  onOpenChange,
  kind,
  row,
  data,
  period,
  today,
  mainCurrency,
}: CategoryDetailProps) {
  const { t, plural, lang } = useT()
  const wide = useWideLayout() === true
  useCloseOnBack(open, () => onOpenChange(false))

  const label = formatPeriodLabel(period, today, lang)
  const sub = periodSubLabel(period, today, lang)
  const subtitle = sub === null ? label : `${label} · ${t('analytics.period.soFar', { range: sub })}`

  const content = (() => {
    if (row === null || data === null) return null
    const link = categorySeeAll(kind, row.key, period)
    const rowClass = 'flex items-center gap-3 rounded-lg px-2 py-2'
    return (
      <>
        <div className="grid grid-cols-2 gap-3">
          <div
            data-testid="analytics-detail-avg"
            className={cn('flex flex-col gap-1 rounded-lg bg-muted p-3', !data.showVsAverage && 'col-span-2')}
          >
            <span className="text-xs text-muted-foreground">{t('analytics.detail.avgPerMonth')}</span>
            <span className="text-base font-semibold tabular-nums">
              {data.average === null ? DASH : formatMoney(data.average, mainCurrency, lang)}
            </span>
            {data.averageRange !== null && (
              <span className="text-xs text-muted-foreground">
                {formatMonthRange(`${data.averageRange.from}-01`, `${data.averageRange.to}-01`, lang)}
              </span>
            )}
          </div>
          {data.showVsAverage && (
            <div data-testid="analytics-detail-vs-avg" className="flex flex-col gap-1 rounded-lg bg-muted p-3">
              <span className="text-xs text-muted-foreground">{t('analytics.detail.thisVsAvg')}</span>
              <span className="text-base font-semibold tabular-nums">
                {formatMoney(data.periodAmount, mainCurrency, lang)}
              </span>
              {(data.ofAverage !== null || data.daysSoFar !== null) && (
                <span className="text-xs text-muted-foreground">
                  {[
                    data.ofAverage !== null ? t('analytics.detail.ofAvg', { p: data.ofAverage }) : null,
                    data.daysSoFar !== null
                      ? plural('analytics.detail.daysSoFar', data.daysSoFar.days, {
                          d: data.daysSoFar.day,
                          n: data.daysSoFar.days,
                        })
                      : null,
                  ]
                    .filter((part): part is string => part !== null)
                    .join(' · ')}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1">
          {data.average !== null && (
            <span data-testid="analytics-detail-avg-label" className="self-end text-xs text-muted-foreground">
              {t('analytics.detail.avgLabel', { a: formatShortMoney(data.average, mainCurrency, lang) })}
            </span>
          )}
          <div data-testid="analytics-detail-chart" className="h-36 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.months} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
                <XAxis
                  dataKey="month"
                  tickLine={false}
                  axisLine={false}
                  interval={0}
                  tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
                  tickFormatter={(month: string) => formatMonthShort(`${month}-01`, lang)}
                />
                <YAxis hide />
                <Bar dataKey="amount" fill="var(--chart-accent)" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                  {data.months.map((m) => (
                    <Cell key={m.month} fillOpacity={m.inPeriod ? 1 : 0.4} />
                  ))}
                </Bar>
                {data.average !== null && (
                  <ReferenceLine
                    y={data.average}
                    stroke="var(--foreground)"
                    strokeDasharray="4 4"
                    strokeWidth={1}
                  />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <section data-testid="analytics-detail-descriptions" className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{t('analytics.detail.topDescriptions')}</h3>
          <ul className="flex flex-col">
            {data.topDescriptions.map((group, index) => (
              <li
                key={`${group.label ?? ''}-${index}`}
                data-testid="analytics-detail-description-row"
                className="flex items-center gap-3 py-1.5 text-sm"
              >
                <span
                  className={cn(
                    'min-w-0 flex-1 break-words',
                    group.label === null && 'italic text-muted-foreground',
                  )}
                >
                  {group.label ?? t('analytics.detail.noDescription')}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {t('analytics.detail.times', { n: group.count })}
                </span>
                <span className="shrink-0 font-semibold tabular-nums">
                  {formatMoney(group.total, mainCurrency, lang)}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section data-testid="analytics-detail-largest" className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{t('analytics.detail.largestEntries')}</h3>
          <ul className="flex flex-col">
            {data.largest.map((entry) => (
              <li key={entry.id}>
                {entry.kind === 'expense' ? (
                  <Link
                    to="/transactions"
                    search={{ edit: entry.id }}
                    data-testid="analytics-detail-largest-row"
                    data-entry-id={entry.id}
                    className={cn(rowClass, 'transition-colors hover:bg-muted/60')}
                  >
                    <EntryRowContent entry={entry} mainCurrency={mainCurrency} />
                  </Link>
                ) : (
                  <div data-testid="analytics-detail-largest-row" data-entry-id={entry.id} className={rowClass}>
                    <EntryRowContent entry={entry} mainCurrency={mainCurrency} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>

        <Button asChild variant="outline" className="w-full">
          {link.to === '/transactions' ? (
            <Link to="/transactions" search={link.search} data-testid="analytics-detail-see-all">
              {t('analytics.detail.seeAll')}
              <ChevronRight aria-hidden="true" />
            </Link>
          ) : (
            <Link to="/income" data-testid="analytics-detail-see-all">
              {t('analytics.detail.seeAll')}
              <ChevronRight aria-hidden="true" />
            </Link>
          )}
        </Button>
      </>
    )
  })()

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {open && row !== null && data !== null && (
        <SheetContent
          side={wide ? 'right' : 'bottom'}
          showCloseButton={false}
          data-testid="analytics-detail"
          className={cn(
            'gap-0 overflow-y-auto overscroll-contain',
            wide
              ? 'w-[440px] data-[side=right]:w-[440px] data-[side=right]:sm:max-w-[440px]'
              : 'max-h-[90dvh] rounded-t-xl pb-[env(safe-area-inset-bottom)]',
          )}
        >
          {!wide && (
            <div aria-hidden="true" className="flex justify-center pt-2">
              <span className="h-1 w-10 rounded-full bg-muted-foreground/30" />
            </div>
          )}
          <div className="flex items-start gap-3 px-4 pt-4 pb-2">
            {row.icon !== null && (
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-lg"
              >
                {row.icon}
              </span>
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <SheetTitle data-testid="analytics-detail-title" className="text-lg font-bold break-words">
                {row.name}
              </SheetTitle>
              <SheetDescription data-testid="analytics-detail-subtitle">{subtitle}</SheetDescription>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              data-testid="analytics-detail-close"
              aria-label={t('analytics.detail.close')}
              onClick={() => onOpenChange(false)}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
          <div className="flex flex-col gap-5 px-4 pt-2 pb-6">{content}</div>
        </SheetContent>
      )}
    </Sheet>
  )
}

export default CategoryDetail
