import dayjs from 'dayjs'

import type { Currency, Expense, IncomeEntry } from '@/lib/domain'
import type { RecentItem } from '@/lib/dashboardSummary'
import { mainAmountOf } from '@/lib/money'
import { isLive } from '@/lib/syncRecords'

/** Recent entries shown in the phone feed. */
export const PHONE_FEED_LIMIT = 10
/** Recent entries shown in the desktop right column. */
export const DESKTOP_RECENT_LIMIT = 6

export interface FeedDayGroup {
  /** Local calendar day, YYYY-MM-DD. */
  day: string
  items: Array<RecentItem>
  /** Sum of the group's expenses in the main currency; null without expenses. */
  expenseTotal: number | null
}

function localDay(value: string | Date): string {
  return dayjs(value).format('YYYY-MM-DD')
}

/**
 * Today's spending in the main currency: live expenses on the local day of
 * `now`. Entries still waiting for a rate are left out; income never counts.
 */
export function spentToday(
  expenses: ReadonlyArray<Expense>,
  now: Date,
  mainCurrency: Currency,
): number {
  const today = localDay(now)
  let total = 0
  for (const e of expenses) {
    if (!isLive(e) || localDay(e.createdAt) !== today) continue
    total += mainAmountOf(e, mainCurrency) ?? 0
  }
  return total
}

/** Live expenses and income, newest first, cut to `limit`. */
export function recentEntries(
  expenses: ReadonlyArray<Expense>,
  income: ReadonlyArray<IncomeEntry>,
  limit: number,
): Array<RecentItem> {
  const all: Array<RecentItem> = [
    ...expenses.filter(isLive).map((e): RecentItem => ({ ...e, kind: 'expense' })),
    ...income.filter(isLive).map((i): RecentItem => ({ ...i, kind: 'income' })),
  ]
  return all
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, Math.max(0, limit))
}

/**
 * Groups items by the local day of `createdAt`, keeping the input order inside
 * and across groups. The group total sums only expenses (pending ones skipped).
 */
export function groupFeedByDay(
  items: ReadonlyArray<RecentItem>,
  mainCurrency: Currency,
): Array<FeedDayGroup> {
  const groups: Array<FeedDayGroup> = []
  const byDay = new Map<string, FeedDayGroup>()
  for (const item of items) {
    const day = localDay(item.createdAt)
    let group = byDay.get(day)
    if (!group) {
      group = { day, items: [], expenseTotal: null }
      byDay.set(day, group)
      groups.push(group)
    }
    group.items.push(item)
    if (item.kind === 'expense') {
      group.expenseTotal =
        (group.expenseTotal ?? 0) + (mainAmountOf(item, mainCurrency) ?? 0)
    }
  }
  return groups
}

/** Which header a feed day gets relative to `now`'s local day. */
export function feedDayLabel(
  day: string,
  now: Date,
): 'today' | 'yesterday' | 'date' {
  const today = dayjs(now).startOf('day')
  if (day === today.format('YYYY-MM-DD')) return 'today'
  if (day === today.subtract(1, 'day').format('YYYY-MM-DD')) return 'yesterday'
  return 'date'
}
