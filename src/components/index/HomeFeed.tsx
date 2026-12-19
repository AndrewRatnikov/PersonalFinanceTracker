import { Link } from '@tanstack/react-router'

import type { RecentItem } from '@/lib/dashboardSummary'
import type { Currency } from '@/lib/domain'
import { useT } from '@/i18n'
import {
  formatDay,
  formatDayWithWeekday,
  formatMoney,
  formatTime,
} from '@/i18n/format'
import {
  DESKTOP_RECENT_LIMIT,
  PHONE_FEED_LIMIT,
  feedDayLabel,
  groupFeedByDay,
} from '@/lib/homeFeed'
import { incomeSourceLabel } from '@/lib/incomeCategories'
import { cn } from '@/lib/utils'
import EntryAmount from '@/components/EntryAmount'
import { Card, CardContent } from '@/components/ui/card'

interface HomeFeedProps {
  variant: 'grouped' | 'list'
  items: ReadonlyArray<RecentItem>
  mainCurrency: Currency
  /** "Today" / "Yesterday" are relative to this; defaults to the clock. */
  now?: Date
}

function FeedRow({
  item,
  mainCurrency,
  time,
}: {
  item: RecentItem
  mainCurrency: Currency
  time: string
}) {
  const { t } = useT()
  const isIncome = item.kind === 'income'
  const icon = isIncome
    ? item.category?.icon || '💰'
    : item.category?.icon || '🏷️'
  const label = isIncome
    ? incomeSourceLabel(item)
    : item.category?.name || t('common.uncategorized')
  return (
    <li
      data-testid="home-feed-row"
      data-kind={item.kind}
      className="flex items-center justify-between gap-3 py-2.5"
    >
      {/* 8rem = icon (36 px) + gap (12 px) + a 5rem name. The amount side gives
          way first (its huge shrink factor), wrapping before "≈ …". */}
      <div
        data-testid="home-feed-row-main"
        className="flex min-w-[8rem] shrink items-center gap-3"
      >
        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-secondary text-base"
        >
          {icon}
        </span>
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium">{label}</span>
          <span
            data-testid="home-feed-row-time"
            className="text-xs text-muted-foreground"
          >
            {time}
          </span>
        </div>
      </div>
      <div
        data-testid="home-feed-row-amount"
        className={cn(
          'shrink-[9999] text-right text-sm font-semibold tabular-nums break-words',
          isIncome && 'text-emerald-600 dark:text-emerald-400',
        )}
      >
        <EntryAmount
          entry={item}
          mainCurrency={mainCurrency}
          sign={isIncome ? '+' : '-'}
          wrapConverted
        />
      </div>
    </li>
  )
}

// Home's recent entries. Phone ('grouped'): the last 10, under day headers
// (Today / Yesterday / weekday date) with each day's expense total. Desktop
// ('list'): the last 6 under "Recent activity", each with its day and time.
export function HomeFeed({ variant, items, mainCurrency, now }: HomeFeedProps) {
  const { t } = useT()
  const grouped = variant === 'grouped'
  const shown = items.slice(0, grouped ? PHONE_FEED_LIMIT : DESKTOP_RECENT_LIMIT)
  const rowKey = (item: RecentItem) => `${item.kind}-${item.id}`

  const allLink = (
    <Link
      to="/transactions"
      data-testid="home-feed-all"
      className="self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
    >
      {t('dashboard.allTransactions')}
    </Link>
  )

  let body
  if (shown.length === 0) {
    body = (
      <Card data-testid="home-feed-empty" className="border-dashed bg-transparent">
        <CardContent className="flex items-center justify-center py-10 text-muted-foreground">
          {t('dashboard.noRecentActivity')}
        </CardContent>
      </Card>
    )
  } else if (grouped) {
    const reference = now ?? new Date()
    body = (
      <div className="flex flex-col gap-4">
        {groupFeedByDay(shown, mainCurrency).map((group) => {
          const which = feedDayLabel(group.day, reference)
          const label =
            which === 'today'
              ? t('dashboard.today')
              : which === 'yesterday'
                ? t('dashboard.yesterday')
                : formatDayWithWeekday(group.day)
          return (
            <section
              key={group.day}
              data-testid="home-feed-day"
              data-day={group.day}
            >
              <div className="flex items-baseline justify-between gap-3 border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                <span data-testid="home-feed-day-label">{label}</span>
                {group.expenseTotal !== null && (
                  <span
                    data-testid="home-feed-day-total"
                    className="tabular-nums"
                  >
                    {formatMoney(group.expenseTotal, mainCurrency)}
                  </span>
                )}
              </div>
              <ul className="divide-y">
                {group.items.map((item) => (
                  <FeedRow
                    key={rowKey(item)}
                    item={item}
                    mainCurrency={mainCurrency}
                    time={formatTime(item.createdAt)}
                  />
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    )
  } else {
    body = (
      <ul className="divide-y">
        {shown.map((item) => (
          <FeedRow
            key={rowKey(item)}
            item={item}
            mainCurrency={mainCurrency}
            time={`${formatDay(item.createdAt)} • ${formatTime(item.createdAt)}`}
          />
        ))}
      </ul>
    )
  }

  return (
    <section data-testid="home-feed" className="flex min-w-0 flex-col gap-3">
      {!grouped && (
        <h2 className="text-lg font-semibold tracking-tight">
          {t('dashboard.recentActivity')}
        </h2>
      )}
      {body}
      {allLink}
    </section>
  )
}
