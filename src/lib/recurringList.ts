// Rules of the /recurring list: status tabs, order, the next payment and the
// date labels. Pure, no React.

import type { Category, RecurringItem } from '@/lib/domain'
import type { Lang } from '@/i18n/lang'
import { getLang } from '@/i18n/core'
import { formatDateRange } from '@/i18n/format'
import { nextUnhandledOccurrence } from '@/lib/recurrence'

export type RecurringStatus = 'active' | 'paused' | 'ended'

export const RECURRING_STATUSES: ReadonlyArray<RecurringStatus> = [
  'active',
  'paused',
  'ended',
] as const

export const RECURRING_PAGE_SIZE = 15

export interface NextPayment {
  item: RecurringItem
  date: string
}

/** Ended when no occurrence is left (paused or not), else paused or active. */
export function recurringStatus(item: RecurringItem): RecurringStatus {
  if (nextUnhandledOccurrence(item) === null) return 'ended'
  return item.paused ? 'paused' : 'active'
}

/** One list per status, keeping the input order inside each list. */
export function splitByStatus(
  items: ReadonlyArray<RecurringItem>,
): Record<RecurringStatus, Array<RecurringItem>> {
  const result: Record<RecurringStatus, Array<RecurringItem>> = {
    active: [],
    paused: [],
    ended: [],
  }
  for (const item of items) result[recurringStatus(item)].push(item)
  return result
}

/** The description, else the category name, else `unknownLabel`. */
export function recurringDisplayName(
  item: RecurringItem,
  category: Category | undefined,
  unknownLabel: string,
): string {
  return item.description || category?.name || unknownLabel
}

/**
 * Active and Paused: next date ascending, ties by name. Ended: by name only.
 * Names compare ignoring case in `locale`. Returns a new array.
 */
export function sortForTab(
  items: ReadonlyArray<RecurringItem>,
  status: RecurringStatus,
  nameOf: (item: RecurringItem) => string,
  locale: string,
): Array<RecurringItem> {
  const rows = items.map((item) => ({
    item,
    name: nameOf(item),
    next: status === 'ended' ? '' : (nextUnhandledOccurrence(item) ?? ''),
  }))
  rows.sort((a, b) => {
    if (a.next !== b.next) return a.next < b.next ? -1 : 1
    return a.name.localeCompare(b.name, locale, { sensitivity: 'base' })
  })
  return rows.map((r) => r.item)
}

/** The next unhandled occurrence lies before today. */
export function isOverdue(item: RecurringItem, today: string): boolean {
  const next = nextUnhandledOccurrence(item)
  return next !== null && next < today
}

/**
 * The earliest upcoming (today or later) occurrence of an unpaused expense.
 * A tie goes to the item that comes first in `items`.
 */
export function pickNextPayment(
  items: ReadonlyArray<RecurringItem>,
  today: string,
): NextPayment | null {
  let best: NextPayment | null = null
  for (const item of items) {
    if (item.kind !== 'expense' || item.paused) continue
    const next = nextUnhandledOccurrence(item)
    if (next === null || next < today) continue
    if (best === null || next < best.date) best = { item, date: next }
  }
  return best
}

function utcDay(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

/** Whole calendar days from `today` to `date` (both YYYY-MM-DD). */
export function daysUntil(today: string, date: string): number {
  return Math.round((utcDay(date) - utcDay(today)) / 86_400_000)
}

/** "10 Dec" in the current year, "3 Mar 2027" otherwise, in `lang`. */
export function formatNextDate(
  date: string,
  today: string,
  lang: Lang = getLang(),
): string {
  const withYear = date.slice(0, 4) !== today.slice(0, 4)
  return formatDateRange(date, date, withYear, lang)
}

/** Counts of the given (Active tab) items per kind. */
export function activeCountByKind(items: ReadonlyArray<RecurringItem>): {
  expense: number
  income: number
} {
  let expense = 0
  let income = 0
  for (const item of items) {
    if (item.kind === 'income') income++
    else expense++
  }
  return { expense, income }
}
