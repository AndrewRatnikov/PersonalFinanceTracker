// Draft and URL helpers for the expense drawer. Pure: no IndexedDB, no React.

import dayjs from 'dayjs'

import { isIsoDate } from './analyticsPeriod'
import { isCurrency } from './domain'
import type { Currency, Expense } from './domain'

/** Prefill values for the add drawer; `amount` is draft text. */
export interface ExpenseDrawerInitial {
  categoryId?: string
  amount?: string
  currency?: Currency
  description?: string
}

/** The sanitised search params of /transactions. */
export type TransactionsSearch = {
  add?: 'expense' | 'income'
  edit?: string
  /** Only with a valid `edit`: the entry is an income entry. Absent = expense. */
  kind?: 'income'
  /** List type filter; absent = All. Never with add/edit. */
  type?: 'expense' | 'income'
  /** Expense prefill with `add: 'expense'`, or the list filter's category (with from/to). */
  category?: string
  amount?: string
  currency?: Currency
  description?: string
  /** Which space the add drawer opens in; kept only with an `add` value. */
  space?: 'personal' | 'family'
  /** List filter (local dates, inclusive); valid only as a pair, never with add/edit. */
  from?: string
  to?: string
}

/** The /transactions list filter from the URL. */
export interface TransactionsFilter {
  from: string
  to: string
  category?: string
}

const ID_RE = /^[A-Za-z0-9_-]{1,100}$/
const AMOUNT_RE = /^\d{1,9}(\.\d{1,2})?$/
const DESCRIPTION_MAX = 120

/**
 * The typed amount as a number, accepting "," or "." as the decimal separator.
 * More than one separator, an empty text or anything else unparsable is NaN.
 */
export function parseDraftAmount(text: string): number {
  const trimmed = text.trim()
  if (trimmed === '') return NaN
  const separators = trimmed.match(/[.,]/g)?.length ?? 0
  if (separators > 1) return NaN
  return Number(trimmed.replace(',', '.'))
}

/**
 * Builds the ISO createdAt for the chosen calendar date. An unchanged date
 * passes the original timestamp through untouched; a changed date keeps the
 * original local time of day.
 */
export function buildCreatedAt(
  date: string,
  initialDate: string,
  original: string,
): string {
  if (date === initialDate) return original
  if (date === '') return ''
  const picked = dayjs(date)
  if (!picked.isValid()) return date
  const orig = dayjs(original)
  return picked
    .hour(orig.hour())
    .minute(orig.minute())
    .second(orig.second())
    .millisecond(orig.millisecond())
    .toISOString()
}

/**
 * createdAt for a new expense: undefined for today (addExpense stamps "now"),
 * otherwise the picked local date with the local time of day of `now`. An
 * invalid date comes back unchanged, so validation fails on it.
 */
export function createdAtForDate(
  date: string,
  today: string,
  now: Date = new Date(),
): string | undefined {
  if (date === today) return undefined
  const picked = dayjs(date)
  if (!picked.isValid()) return date
  const at = dayjs(now)
  return picked
    .hour(at.hour())
    .minute(at.minute())
    .second(at.second())
    .millisecond(at.millisecond())
    .toISOString()
}

function validId(value: unknown): string | undefined {
  return typeof value === 'string' && ID_RE.test(value) ? value : undefined
}

function validAmount(value: unknown): string | undefined {
  let text: string
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return undefined
    text = String(value)
  } else if (typeof value === 'string') {
    text = value.trim()
  } else {
    return undefined
  }
  text = text.replace(',', '.')
  if (!AMOUNT_RE.test(text)) return undefined
  return Number(text) > 0 ? text : undefined
}

function validCurrency(value: unknown): Currency | undefined {
  if (typeof value !== 'string') return undefined
  const upper = value.toUpperCase()
  return isCurrency(upper) ? upper : undefined
}

function validDescription(value: unknown): string | undefined {
  let text: string
  if (typeof value === 'string') text = value
  else if (typeof value === 'number' && Number.isFinite(value)) {
    text = String(value)
  } else return undefined
  const trimmed = text.trim().slice(0, DESCRIPTION_MAX).trim()
  return trimmed === '' ? undefined : trimmed
}

/**
 * validateSearch for /transactions: types and sanitises the drawer params.
 * A valid `edit` id wins and is returned alone (plus `kind: 'income'` for an
 * income entry). `add=expense` keeps the prefill params and `space`;
 * `add=income` keeps only `space`. Without either, `type` ('expense' |
 * 'income') and `from` + `to` (real dates, `from <= to`, with an optional
 * `category` id) form the list filter. Anything invalid or unknown is dropped.
 * Category kinds are not checked here (the page does it once categories load).
 */
export function validateTransactionsSearch(
  search: Record<string, unknown>,
): TransactionsSearch {
  const edit = validId(search.edit)
  if (edit !== undefined) {
    return search.kind === 'income' ? { edit, kind: 'income' } : { edit }
  }
  const space =
    search.space === 'personal' || search.space === 'family' ? search.space : undefined
  if (search.add === 'income') {
    return space === undefined ? { add: 'income' } : { add: 'income', space }
  }
  if (search.add !== 'expense') {
    const filter: TransactionsSearch = {}
    if (search.type === 'expense' || search.type === 'income') filter.type = search.type
    const { from, to } = search
    if (!isIsoDate(from) || !isIsoDate(to) || from > to) return filter
    filter.from = from
    filter.to = to
    const category = validId(search.category)
    if (category !== undefined) filter.category = category
    return filter
  }

  const result: TransactionsSearch = { add: 'expense' }
  const category = validId(search.category)
  if (category !== undefined) result.category = category
  const amount = validAmount(search.amount)
  if (amount !== undefined) result.amount = amount
  const currency = validCurrency(search.currency)
  if (currency !== undefined) result.currency = currency
  const description = validDescription(search.description)
  if (description !== undefined) result.description = description
  if (space !== undefined) result.space = space
  return result
}

/** The list range/category filter of the search (not `type`); null without dates or while add/edit is present. */
export function transactionsFilter(search: TransactionsSearch): TransactionsFilter | null {
  if (search.add !== undefined || search.edit !== undefined) return null
  if (search.from === undefined || search.to === undefined) return null
  const filter: TransactionsFilter = { from: search.from, to: search.to }
  if (search.category !== undefined) filter.category = search.category
  return filter
}

/** Expenses whose local date is in the range and, with a category, of that category. */
export function applyTransactionsFilter<T extends Pick<Expense, 'createdAt' | 'categoryId'>>(
  expenses: ReadonlyArray<T>,
  filter: TransactionsFilter,
): Array<T> {
  return expenses.filter((e) => {
    const date = dayjs(e.createdAt).format('YYYY-MM-DD')
    if (date < filter.from || date > filter.to) return false
    return filter.category === undefined || e.categoryId === filter.category
  })
}

export function drawerInitialFromSearch(
  search: TransactionsSearch,
): ExpenseDrawerInitial {
  const initial: ExpenseDrawerInitial = {}
  if (search.category !== undefined) initial.categoryId = search.category
  if (search.amount !== undefined) initial.amount = search.amount
  if (search.currency !== undefined) initial.currency = search.currency
  if (search.description !== undefined) {
    initial.description = search.description
  }
  return initial
}
