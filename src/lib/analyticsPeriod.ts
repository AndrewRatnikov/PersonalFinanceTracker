// The Analytics period: URL search, presets, kinds, arrows, previous periods,
// labels and names. Pure: no IndexedDB, no React. "today" is always passed in
// (the device's local date from todayIso()), so every rule is deterministic.
// Dates are local calendar dates as YYYY-MM-DD strings, compared as strings.

import dayjs from 'dayjs'

import { getLang } from '../i18n/core'
import { formatDateRange, formatMonth, formatMonthName } from '../i18n/format'
import type { MessageKey } from '../i18n/core'
import type { MonthForm } from '../i18n/format'
import type { Lang } from '../i18n/lang'

/** Inclusive local calendar dates, YYYY-MM-DD. */
export interface Period {
  from: string
  to: string
}

export type AnalyticsSearch = { from?: string; to?: string }

export type PresetId =
  | 'this-month'
  | 'last-month'
  | 'three-months'
  | 'year-to-date'
  | 'twelve-months'

/** Chip order; also the tie-break order of highlightedPreset. */
export const PRESETS: ReadonlyArray<PresetId> = [
  'this-month',
  'last-month',
  'three-months',
  'year-to-date',
  'twelve-months',
]

export type PeriodKind =
  | { type: 'months'; months: number }
  | { type: 'year' }
  | { type: 'custom'; days: number }

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const FORMAT = 'YYYY-MM-DD'

// ── date helpers (local calendar dates) ─────────────────────────────────────

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number)
  return [y, m, d]
}

// Days since the epoch of a calendar date, free of DST and time zones.
function dayNumber(date: string): number {
  const [y, m, d] = parts(date)
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000)
}

function addDays(date: string, days: number): string {
  return dayjs(date).add(days, 'day').format(FORMAT)
}

// dayjs clamps the day to the end of a shorter month (31 Mar - 1 month = 28 Feb).
function addMonths(date: string, months: number): string {
  return dayjs(date).add(months, 'month').format(FORMAT)
}

function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`
}

function monthEnd(date: string): string {
  return dayjs(date).endOf('month').format(FORMAT)
}

function minDate(a: string, b: string): string {
  return a <= b ? a : b
}

function yearOf(date: string): string {
  return date.slice(0, 4)
}

function monthCount(period: Period): number {
  const [fy, fm] = parts(period.from)
  const [ty, tm] = parts(period.to)
  return (ty - fy) * 12 + (tm - fm) + 1
}

// ── search ──────────────────────────────────────────────────────────────────

export function todayIso(now: Date = new Date()): string {
  return dayjs(now).format(FORMAT)
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) return false
  const parsed = dayjs(value)
  return parsed.isValid() && parsed.format(FORMAT) === value
}

/**
 * validateSearch for /analytics: `{ from, to }` only when both are real dates,
 * `from <= to` and `to <= today`; anything else is This month (`{}`).
 */
export function validateAnalyticsSearch(
  raw: Record<string, unknown>,
  today: string = todayIso(),
): AnalyticsSearch {
  const { from, to } = raw
  if (!isIsoDate(from) || !isIsoDate(to)) return {}
  if (from > to || to > today) return {}
  return { from, to }
}

/**
 * Whether the URL query carries one of `keys` that the sanitised search did
 * not keep (or kept with another value), so the page should replace the URL.
 */
export function hasDroppedParams(
  rawQuery: string,
  kept: Readonly<Record<string, unknown>>,
  keys: ReadonlyArray<string>,
): boolean {
  const params = new URLSearchParams(rawQuery)
  for (const key of keys) {
    if (!params.has(key)) continue
    const value = kept[key]
    if (value === undefined || value === null) return true
    if (String(value) !== params.get(key)) return true
  }
  return false
}

export function periodFromSearch(search: AnalyticsSearch, today: string): Period {
  if (search.from !== undefined && search.to !== undefined) {
    return { from: search.from, to: search.to }
  }
  return presetPeriod('this-month', today)
}

// ── presets ─────────────────────────────────────────────────────────────────

export function presetPeriod(preset: PresetId, today: string): Period {
  const start = monthStart(today)
  switch (preset) {
    case 'this-month':
      return { from: start, to: today }
    case 'last-month': {
      const from = addMonths(start, -1)
      return { from, to: monthEnd(from) }
    }
    case 'three-months':
      return { from: addMonths(start, -2), to: today }
    case 'year-to-date':
      return { from: `${yearOf(today)}-01-01`, to: today }
    case 'twelve-months':
      return { from: addMonths(start, -11), to: today }
  }
}

/** This month writes no params (it stays live); every other preset writes dates. */
export function presetSearch(preset: PresetId, today: string): AnalyticsSearch {
  if (preset === 'this-month') return {}
  const { from, to } = presetPeriod(preset, today)
  return { from, to }
}

export function highlightedPreset(period: Period, today: string): PresetId | null {
  for (const id of PRESETS) {
    const p = presetPeriod(id, today)
    if (p.from === period.from && p.to === period.to) return id
  }
  return null
}

// ── kinds and lengths ───────────────────────────────────────────────────────

export function periodKind(period: Period, today: string): PeriodKind {
  const { from, to } = period
  const startsOnFirst = from.endsWith('-01')
  const endsOnUnit = to === monthEnd(to) || to === today
  if (startsOnFirst && endsOnUnit && from <= to) {
    const months = monthCount(period)
    const isYear =
      from.slice(5) === '01-01' &&
      months > 1 &&
      yearOf(from) === yearOf(to) &&
      (to.slice(5) === '12-31' || to === today)
    if (isYear) return { type: 'year' }
    return { type: 'months', months }
  }
  return { type: 'custom', days: periodDays(period) }
}

/** Inclusive length in days. */
export function periodDays(period: Period): number {
  return dayNumber(period.to) - dayNumber(period.from) + 1
}

/** Days from `from` to min(to, today), inclusive, at least 1. */
export function elapsedDays(period: Period, today: string): number {
  const end = minDate(period.to, today)
  return Math.max(1, dayNumber(end) - dayNumber(period.from) + 1)
}

function unitEnd(period: Period, kind: PeriodKind): string {
  if (kind.type === 'year') return `${yearOf(period.to)}-12-31`
  return monthEnd(period.to)
}

export function isInProgress(period: Period, today: string): boolean {
  const kind = periodKind(period, today)
  if (kind.type === 'custom') return false
  return period.to === today && period.to !== unitEnd(period, kind)
}

export function canGoForward(period: Period, today: string): boolean {
  return period.to < today
}

export function shiftPeriod(period: Period, direction: -1 | 1, today: string): Period {
  const kind = periodKind(period, today)
  if (kind.type === 'months') {
    const from = addMonths(period.from, direction * kind.months)
    const to = monthEnd(addMonths(from, kind.months - 1))
    return { from, to: minDate(to, today) }
  }
  if (kind.type === 'year') {
    const year = Number(yearOf(period.from)) + direction
    return { from: `${year}-01-01`, to: minDate(`${year}-12-31`, today) }
  }
  const shift = direction * kind.days
  return {
    from: addDays(period.from, shift),
    to: minDate(addDays(period.to, shift), today),
  }
}

/** An in-progress period extended to the end of its unit; others unchanged. */
export function fullPeriod(period: Period, today: string): Period {
  if (!isInProgress(period, today)) return { from: period.from, to: period.to }
  return { from: period.from, to: unitEnd(period, periodKind(period, today)) }
}

/** The previous period, cut to the elapsed length when in progress. */
export function previousPeriod(period: Period, today: string): Period {
  const kind = periodKind(period, today)
  const inProgress = isInProgress(period, today)
  if (kind.type === 'months') {
    const from = addMonths(period.from, -kind.months)
    const to = inProgress
      ? addMonths(period.to, -kind.months)
      : addDays(period.from, -1)
    return { from, to }
  }
  if (kind.type === 'year') {
    const year = Number(yearOf(period.from)) - 1
    const to = inProgress
      ? dayjs(period.to).subtract(1, 'year').format(FORMAT)
      : `${year}-12-31`
    return { from: `${year}-01-01`, to }
  }
  return {
    from: addDays(period.from, -kind.days),
    to: addDays(period.from, -1),
  }
}

/** The whole previous unit (e.g. all of November); used by the pace chart. */
export function previousFullPeriod(period: Period, today: string): Period {
  return previousPeriod(fullPeriod(period, today), today)
}

export function isWholeMonth(period: Period): boolean {
  return period.from.endsWith('-01') && period.to === monthEnd(period.from)
}

export function isWholeYear(period: Period): boolean {
  return (
    period.from.slice(5) === '01-01' &&
    period.to.slice(5) === '12-31' &&
    yearOf(period.from) === yearOf(period.to)
  )
}

export function isSingleMonth(period: Period, today: string): boolean {
  const kind = periodKind(period, today)
  return kind.type === 'months' && kind.months === 1
}

export function validateCustomRange(
  from: string,
  to: string,
  today: string,
): MessageKey | null {
  if (from === '' || to === '') return 'analytics.filters.bothDates'
  if (!isIsoDate(from) || !isIsoDate(to)) return 'analytics.filters.invalidDates'
  if (from > to) return 'analytics.filters.startAfterEnd'
  if (to > today) return 'analytics.filters.endInFuture'
  return null
}

// ── labels and names ────────────────────────────────────────────────────────

/** "December 2026" | "2026" | "1 Sep – 4 Dec 2026" */
export function formatPeriodLabel(
  period: Period,
  today: string,
  lang: Lang = getLang(),
): string {
  const kind = periodKind(period, today)
  if (kind.type === 'months' && kind.months === 1) return formatMonth(period.from, lang)
  if (kind.type === 'year') return yearOf(period.from)
  return formatDateRange(period.from, period.to, true, lang)
}

/** The elapsed range ("1–4 Dec") while in progress, else null. */
export function periodSubLabel(
  period: Period,
  today: string,
  lang: Lang = getLang(),
): string | null {
  if (!isInProgress(period, today)) return null
  return formatDateRange(period.from, period.to, false, lang)
}

/** The period inside a sentence: "November" | "2025" | "1–4 Nov". */
export function formatPeriodName(
  period: Period,
  form: MonthForm,
  lang: Lang = getLang(),
): string {
  if (isWholeMonth(period)) return formatMonthName(period.from, form, false, lang)
  if (isWholeYear(period)) return yearOf(period.from)
  return formatDateRange(period.from, period.to, false, lang)
}

/** The period with its year in a sentence: "October 2026" / uk "жовтні 2026". */
export function formatPeriodLabelIn(
  period: Period,
  today: string,
  form: MonthForm,
  lang: Lang = getLang(),
): string {
  const kind = periodKind(period, today)
  if (kind.type === 'months' && kind.months === 1) {
    return formatMonthName(period.from, form, true, lang)
  }
  if (kind.type === 'year') return yearOf(period.from)
  return formatDateRange(period.from, period.to, true, lang)
}
