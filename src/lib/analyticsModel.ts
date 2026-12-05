// Figures of the Analytics page, computed in memory from the space's expenses,
// income and budgets. Pure: no IndexedDB, no React. "today" is passed in.
//
// A counted entry is live, has a finite main-currency amount > 0 (mainAmountOf)
// and, with a member filter, was paid by that member. Pending entries (no
// main amount yet) are only counted for the pending note, for the whole space.
// Entry dates are local calendar dates (YYYY-MM-DD).

import dayjs from 'dayjs'

import { getLang, localeOf, translate } from '../i18n/core'
import {
  elapsedDays,
  fullPeriod,
  isInProgress,
  isSingleMonth,
  periodDays,
  previousFullPeriod,
} from './analyticsPeriod'
import { memberTotals } from './memberStats'
import { mainAmountOf } from './money'
import { isLive } from './syncRecords'
import type { Period } from './analyticsPeriod'
import type { BudgetEntry, Currency, Expense, IncomeEntry } from './domain'
import type { MemberTotal } from './memberStats'
import type { Lang } from '../i18n/lang'

export const OTHER_CATEGORY_KEY = '__other'

export type EntryKind = 'expense' | 'income'

export type AnalyticsBudget = BudgetEntry & {
  categoryName: string
  categoryIcon: string | null
}

export interface AnalyticsInput {
  expenses: ReadonlyArray<Expense>
  income: ReadonlyArray<IncomeEntry>
  budgets: ReadonlyArray<AnalyticsBudget>
  mainCurrency: Currency
  /** Family member filter; undefined = everyone. */
  memberId?: string
}

export interface CountedEntry {
  id: string
  kind: EntryKind
  /** Local YYYY-MM-DD. */
  date: string
  createdAt: string
  /** Main currency, > 0. */
  amount: number
  /** categoryId, or OTHER_CATEGORY_KEY when the category join is missing. */
  categoryKey: string
  categoryName: string | null
  icon: string | null
  /** Trimmed, '' when none. */
  description: string
  paidBy?: string
}

export interface AnalyticsBase {
  counted: Array<CountedEntry>
  /** YYYY-MM of the space's first live entry (pending included, member filter ignored); null when none. */
  firstMonth: string | null
}

export interface PeriodTotals {
  spent: number
  income: number
  net: number
  /** round(net / income * 100); null when income === 0. */
  savingsRate: number | null
  /** spent / elapsedDays(period, today). */
  avgPerDay: number
  /** elapsedDays. */
  days: number
  expenseCount: number
  incomeCount: number
  /** expenseCount + incomeCount > 0. */
  hasEntries: boolean
}

export interface CategoryRow {
  key: string
  categoryId: string | null
  name: string
  icon: string | null
  isOther: boolean
  amount: number
  previousAmount: number
  change: number | null
  isNew: boolean
  /** 0..100, unrounded, of the list total. */
  share: number
  /** amount / top amount, 0..1. */
  barRatio: number
}

export interface PacePoint {
  day: number
  current: number | null
  previous: number | null
}

export interface PaceSeries {
  points: Array<PacePoint>
  todayIndex: number
  inProgress: boolean
  currentTotal: number
  previousAtDay: number | null
  hasSpending: boolean
}

export interface MonthPoint {
  /** YYYY-MM. */
  month: string
  income: number
  spent: number
  net: number
  hasEntries: boolean
  inPeriod: boolean
  full: boolean
}

export interface MonthlySeries {
  /** 12, oldest first, last = month of period.to. */
  months: Array<MonthPoint>
  fullMonths: number
  overMonths: number
  /** Mean spent of the full months when there are at least 3. */
  avgSpending: number | null
}

export type BudgetCellState = 'under' | 'over' | 'progress' | 'before'

export interface BudgetCell {
  month: string
  spent: number
  limit: number
  percent: number | null
  state: BudgetCellState
}

export interface BudgetRow {
  categoryId: string
  name: string
  icon: string | null
  limit: number
  cells: Array<BudgetCell>
}

/** 6 months, oldest first. */
export interface BudgetHistoryData {
  months: Array<string>
  rows: Array<BudgetRow>
}

export interface LargestExpense {
  id: string
  description: string | null
  categoryName: string | null
  icon: string | null
  date: string
  createdAt: string
  amount: number
}

export interface DescriptionGroup {
  label: string | null
  count: number
  total: number
}

export interface DetailEntry {
  id: string
  kind: EntryKind
  description: string | null
  date: string
  amount: number
}

export interface CategoryDetailData {
  /** 12, same window as MonthlySeries. */
  months: Array<{ month: string; amount: number; inPeriod: boolean }>
  average: number | null
  /** YYYY-MM of the first and last full month. */
  averageRange: { from: string; to: string } | null
  periodAmount: number
  showVsAverage: boolean
  ofAverage: number | null
  daysSoFar: { day: number; days: number } | null
  topDescriptions: Array<DescriptionGroup>
  largest: Array<DetailEntry>
}

export type SeeAllLink =
  | { to: '/transactions'; search: { category?: string; from: string; to: string } }
  | { to: '/income' }

// ── helpers ─────────────────────────────────────────────────────────────────

function localDate(createdAt: string): string {
  return dayjs(createdAt).format('YYYY-MM-DD')
}

function inPeriod(date: string, period: Period): boolean {
  return date >= period.from && date <= period.to
}

function monthOverlaps(month: string, period: Period): boolean {
  return month >= period.from.slice(0, 7) && month <= period.to.slice(0, 7)
}

// `count` months ending with the month of `date`, oldest first, as YYYY-MM.
function monthWindow(date: string, count: number): Array<string> {
  const end = dayjs(`${date.slice(0, 7)}-01`)
  const months: Array<string> = []
  for (let i = count - 1; i >= 0; i -= 1) {
    months.push(end.subtract(i, 'month').format('YYYY-MM'))
  }
  return months
}

function isFullMonth(month: string, firstMonth: string | null, currentMonth: string): boolean {
  return firstMonth !== null && firstMonth <= month && month < currentMonth
}

// Rounds and turns -0 into 0.
function roundPercent(value: number): number {
  const rounded = Math.round(value)
  return rounded === 0 ? 0 : rounded
}

function byAmountThenNewest<T extends { amount: number; createdAt: string }>(a: T, b: T): number {
  if (b.amount !== a.amount) return b.amount - a.amount
  return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0
}

function nullIfEmpty(text: string): string | null {
  return text === '' ? null : text
}

// ── base ────────────────────────────────────────────────────────────────────

export function prepareAnalytics(input: AnalyticsInput): AnalyticsBase {
  const { mainCurrency, memberId } = input
  const counted: Array<CountedEntry> = []
  let firstDate: string | null = null

  const all: Array<[Expense | IncomeEntry, EntryKind]> = [
    ...input.expenses.map((e): [Expense, EntryKind] => [e, 'expense']),
    ...input.income.map((i): [IncomeEntry, EntryKind] => [i, 'income']),
  ]
  for (const [entry, kind] of all) {
    if (!isLive(entry)) continue
    const date = localDate(entry.createdAt)
    if (firstDate === null || date < firstDate) firstDate = date
    const amount = mainAmountOf(entry, mainCurrency)
    if (amount === null || !Number.isFinite(amount) || !(amount > 0)) continue
    if (memberId !== undefined && entry.paidBy !== memberId) continue
    const category = entry.category
    counted.push({
      id: entry.id,
      kind,
      date,
      createdAt: entry.createdAt,
      amount,
      categoryKey: category ? entry.categoryId : OTHER_CATEGORY_KEY,
      categoryName: category ? category.name : null,
      icon: category ? (category.icon ?? null) : null,
      description: (entry.description ?? '').trim(),
      ...(entry.paidBy !== undefined ? { paidBy: entry.paidBy } : {}),
    })
  }

  return { counted, firstMonth: firstDate === null ? null : firstDate.slice(0, 7) }
}

/** Live entries dated in the period still waiting for a rate (whole space). */
export function countPending(
  input: Pick<AnalyticsInput, 'expenses' | 'income' | 'mainCurrency'>,
  period: Period,
): number {
  let count = 0
  const entries: ReadonlyArray<Expense | IncomeEntry> = [...input.expenses, ...input.income]
  for (const e of entries) {
    if (!isLive(e)) continue
    if (!inPeriod(localDate(e.createdAt), period)) continue
    if (mainAmountOf(e, input.mainCurrency) === null) count += 1
  }
  return count
}

/** Live budgets in another currency than the main one. */
export function countExcludedBudgets(
  budgets: ReadonlyArray<AnalyticsBudget>,
  mainCurrency: Currency,
): number {
  return budgets.filter((b) => isLive(b) && b.currency !== mainCurrency).length
}

// ── totals ──────────────────────────────────────────────────────────────────

export function periodTotals(base: AnalyticsBase, period: Period, today: string): PeriodTotals {
  let spent = 0
  let income = 0
  let expenseCount = 0
  let incomeCount = 0
  for (const e of base.counted) {
    if (!inPeriod(e.date, period)) continue
    if (e.kind === 'expense') {
      spent += e.amount
      expenseCount += 1
    } else {
      income += e.amount
      incomeCount += 1
    }
  }
  const net = income - spent
  const days = elapsedDays(period, today)
  return {
    spent,
    income,
    net,
    savingsRate: income === 0 ? null : roundPercent((net / income) * 100),
    avgPerDay: spent / days,
    days,
    expenseCount,
    incomeCount,
    hasEntries: expenseCount + incomeCount > 0,
  }
}

/** round((current - previous) / |previous| * 100); null when previous is 0. */
export function changePercent(current: number, previous: number): number | null {
  if (previous === 0) return null
  const value = ((current - previous) / Math.abs(previous)) * 100
  if (!Number.isFinite(value)) return null
  return roundPercent(value)
}

export function defaultKind(totals: PeriodTotals): EntryKind {
  return totals.incomeCount > 0 && totals.expenseCount === 0 ? 'income' : 'expense'
}

// ── categories ──────────────────────────────────────────────────────────────

function sumByCategory(
  base: AnalyticsBase,
  period: Period,
  kind: EntryKind,
): Map<string, { amount: number; name: string | null; icon: string | null }> {
  const sums = new Map<string, { amount: number; name: string | null; icon: string | null }>()
  for (const e of base.counted) {
    if (e.kind !== kind || !inPeriod(e.date, period)) continue
    const entry = sums.get(e.categoryKey)
    if (entry) entry.amount += e.amount
    else sums.set(e.categoryKey, { amount: e.amount, name: e.categoryName, icon: e.icon })
  }
  return sums
}

export function categoryRows(
  base: AnalyticsBase,
  period: Period,
  previous: Period,
  kind: EntryKind,
  hasPrevious: boolean,
  lang: Lang = getLang(),
): Array<CategoryRow> {
  const current = sumByCategory(base, period, kind)
  const before = sumByCategory(base, previous, kind)
  const otherName = translate(lang, 'analytics.other')
  const locale = localeOf(lang)

  const rows: Array<CategoryRow> = []
  for (const [key, { amount, name, icon }] of current) {
    if (!(amount > 0)) continue
    const isOther = key === OTHER_CATEGORY_KEY
    const previousAmount = before.get(key)?.amount ?? 0
    rows.push({
      key,
      categoryId: isOther ? null : key,
      name: isOther ? otherName : (name ?? otherName),
      icon: isOther ? null : icon,
      isOther,
      amount,
      previousAmount,
      change: hasPrevious && previousAmount > 0 ? changePercent(amount, previousAmount) : null,
      isNew: hasPrevious && previousAmount === 0,
      share: 0,
      barRatio: 0,
    })
  }
  rows.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, locale))

  const total = rows.reduce((sum, r) => sum + r.amount, 0)
  const top = rows.length > 0 ? rows[0].amount : 0
  for (const row of rows) {
    row.share = total > 0 ? (row.amount / total) * 100 : 0
    row.barRatio = top > 0 ? row.amount / top : 0
  }
  return rows
}

// ── pace ────────────────────────────────────────────────────────────────────

// Cumulative expense totals of the period by day index (1-based), `length` long.
function cumulativeByDay(base: AnalyticsBase, period: Period, length: number): Array<number> {
  const daily = new Array<number>(length + 1).fill(0)
  const startDay = dayjs(period.from)
  for (const e of base.counted) {
    if (e.kind !== 'expense' || !inPeriod(e.date, period)) continue
    const index = Math.round(dayjs(e.date).diff(startDay, 'day', true)) + 1
    if (index >= 1 && index <= length) daily[index] += e.amount
  }
  const cumulative = new Array<number>(length + 1).fill(0)
  for (let i = 1; i <= length; i += 1) cumulative[i] = cumulative[i - 1] + daily[i]
  return cumulative
}

export function paceSeries(
  base: AnalyticsBase,
  period: Period,
  today: string,
  hasPrevious: boolean,
): PaceSeries {
  const full = fullPeriod(period, today)
  const previousFull = previousFullPeriod(period, today)
  const currentDays = periodDays(full)
  const previousDays = periodDays(previousFull)
  const length = Math.max(currentDays, previousDays)
  const todayIndex = elapsedDays(period, today)
  const inProgress = isInProgress(period, today)

  const current = cumulativeByDay(base, period, currentDays)
  const previous = cumulativeByDay(base, previousFull, previousDays)

  const points: Array<PacePoint> = []
  for (let day = 1; day <= length; day += 1) {
    points.push({
      day,
      current: day <= todayIndex && day <= currentDays ? current[day] : null,
      previous: hasPrevious && day <= previousDays ? previous[day] : null,
    })
  }

  const currentTotal = current[Math.min(todayIndex, currentDays)]
  let previousAtDay: number | null = null
  if (hasPrevious) {
    previousAtDay = inProgress
      ? previous[Math.min(todayIndex, previousDays)]
      : previous[previousDays]
  }

  return {
    points,
    todayIndex,
    inProgress,
    currentTotal,
    previousAtDay,
    hasSpending: currentTotal > 0,
  }
}

// ── monthly ─────────────────────────────────────────────────────────────────

export function monthlySeries(base: AnalyticsBase, period: Period, today: string): MonthlySeries {
  const currentMonth = today.slice(0, 7)
  const months: Array<MonthPoint> = monthWindow(period.to, 12).map((month) => ({
    month,
    income: 0,
    spent: 0,
    net: 0,
    hasEntries: false,
    inPeriod: monthOverlaps(month, period),
    full: isFullMonth(month, base.firstMonth, currentMonth),
  }))
  const byMonth = new Map(months.map((m) => [m.month, m]))
  for (const e of base.counted) {
    const point = byMonth.get(e.date.slice(0, 7))
    if (!point) continue
    point.hasEntries = true
    if (e.kind === 'expense') point.spent += e.amount
    else point.income += e.amount
  }
  for (const m of months) m.net = m.income - m.spent

  const full = months.filter((m) => m.full)
  const fullMonths = full.length
  return {
    months,
    fullMonths,
    overMonths: full.filter((m) => m.spent > m.income).length,
    avgSpending:
      fullMonths >= 3 ? full.reduce((sum, m) => sum + m.spent, 0) / fullMonths : null,
  }
}

// ── budgets ─────────────────────────────────────────────────────────────────

export function budgetHistory(
  base: AnalyticsBase,
  budgets: ReadonlyArray<AnalyticsBudget>,
  mainCurrency: Currency,
  period: Period,
  today: string,
  lang: Lang = getLang(),
): BudgetHistoryData {
  const months = monthWindow(period.to, 6)
  const currentMonth = today.slice(0, 7)
  const locale = localeOf(lang)

  const spent = new Map<string, number>()
  for (const e of base.counted) {
    if (e.kind !== 'expense') continue
    const key = `${e.categoryKey}|${e.date.slice(0, 7)}`
    spent.set(key, (spent.get(key) ?? 0) + e.amount)
  }

  const usable = budgets.filter(
    (b) => isLive(b) && b.currency === mainCurrency && b.categoryName !== '',
  )
  usable.sort(
    (a, b) =>
      b.monthlyLimit - a.monthlyLimit || a.categoryName.localeCompare(b.categoryName, locale),
  )

  const rows: Array<BudgetRow> = usable.map((b) => ({
    categoryId: b.categoryId,
    name: b.categoryName,
    icon: b.categoryIcon,
    limit: b.monthlyLimit,
    cells: months.map((month): BudgetCell => {
      const amount = spent.get(`${b.categoryId}|${month}`) ?? 0
      const limit = b.monthlyLimit
      if (base.firstMonth === null || month < base.firstMonth) {
        return { month, spent: amount, limit, percent: null, state: 'before' }
      }
      const percent = limit > 0 ? roundPercent((amount / limit) * 100) : 0
      const state: BudgetCellState =
        amount > limit ? 'over' : month === currentMonth ? 'progress' : 'under'
      return { month, spent: amount, limit, percent, state }
    }),
  }))

  return { months, rows }
}

// ── largest expenses ────────────────────────────────────────────────────────

export function largestExpenses(
  base: AnalyticsBase,
  period: Period,
  limit = 5,
): Array<LargestExpense> {
  return base.counted
    .filter((e) => e.kind === 'expense' && inPeriod(e.date, period))
    .sort(byAmountThenNewest)
    .slice(0, Math.max(0, limit))
    .map((e) => ({
      id: e.id,
      description: nullIfEmpty(e.description),
      categoryName: e.categoryName,
      icon: e.icon,
      date: e.date,
      createdAt: e.createdAt,
      amount: e.amount,
    }))
}

// ── members ─────────────────────────────────────────────────────────────────

/** Totals by member for the period, whole space (the member filter is ignored). */
export function memberBreakdown(
  input: AnalyticsInput,
  period: Period,
): { expense: Array<MemberTotal>; income: Array<MemberTotal> } {
  const inRange = <T extends Expense | IncomeEntry>(list: ReadonlyArray<T>) =>
    list.filter((e) => isLive(e) && inPeriod(localDate(e.createdAt), period))
  return {
    expense: memberTotals(inRange(input.expenses), input.mainCurrency).rows,
    income: memberTotals(inRange(input.income), input.mainCurrency).rows,
  }
}

// ── category detail ─────────────────────────────────────────────────────────

export function categoryDetail(
  base: AnalyticsBase,
  period: Period,
  today: string,
  kind: EntryKind,
  key: string,
): CategoryDetailData {
  const currentMonth = today.slice(0, 7)
  const entries = base.counted.filter((e) => e.kind === kind && e.categoryKey === key)

  const months = monthWindow(period.to, 12).map((month) => ({
    month,
    amount: 0,
    inPeriod: monthOverlaps(month, period),
  }))
  const byMonth = new Map(months.map((m) => [m.month, m]))
  for (const e of entries) {
    const point = byMonth.get(e.date.slice(0, 7))
    if (point) point.amount += e.amount
  }

  const full = months.filter((m) => isFullMonth(m.month, base.firstMonth, currentMonth))
  const average =
    full.length > 0 ? full.reduce((sum, m) => sum + m.amount, 0) / full.length : null
  const averageRange =
    full.length > 0 ? { from: full[0].month, to: full[full.length - 1].month } : null

  const inRange = entries.filter((e) => inPeriod(e.date, period))
  const periodAmount = inRange.reduce((sum, e) => sum + e.amount, 0)
  const showVsAverage = isSingleMonth(period, today)
  const ofAverage =
    showVsAverage && average !== null && average > 0
      ? roundPercent((periodAmount / average) * 100)
      : null
  const daysSoFar =
    showVsAverage && isInProgress(period, today)
      ? { day: elapsedDays(period, today), days: periodDays(fullPeriod(period, today)) }
      : null

  // Descriptions grouped ignoring case (accents kept); the label is the most
  // recent spelling, an empty description is the null group.
  const groups = new Map<string, DescriptionGroup & { latest: string }>()
  for (const e of inRange) {
    const groupKey = e.description.toLocaleLowerCase()
    const group = groups.get(groupKey)
    if (!group) {
      groups.set(groupKey, {
        label: nullIfEmpty(e.description),
        count: 1,
        total: e.amount,
        latest: e.createdAt,
      })
      continue
    }
    group.count += 1
    group.total += e.amount
    if (e.createdAt > group.latest) {
      group.latest = e.createdAt
      group.label = nullIfEmpty(e.description)
    }
  }
  const topDescriptions: Array<DescriptionGroup> = Array.from(groups.values())
    .sort(
      (a, b) =>
        b.total - a.total ||
        b.count - a.count ||
        (a.label ?? '').localeCompare(b.label ?? ''),
    )
    .slice(0, 5)
    .map(({ label, count, total }) => ({ label, count, total }))

  const largest: Array<DetailEntry> = inRange
    .slice()
    .sort(byAmountThenNewest)
    .slice(0, 5)
    .map((e) => ({
      id: e.id,
      kind: e.kind,
      description: nullIfEmpty(e.description),
      date: e.date,
      amount: e.amount,
    }))

  return {
    months,
    average,
    averageRange,
    periodAmount,
    showVsAverage,
    ofAverage,
    daysSoFar,
    topDescriptions,
    largest,
  }
}

/** "See all transactions": expenses go to the filtered list, income to /income. */
export function categorySeeAll(kind: EntryKind, key: string, period: Period): SeeAllLink {
  if (kind === 'income') return { to: '/income' }
  const search: { category?: string; from: string; to: string } = {
    from: period.from,
    to: period.to,
  }
  if (key !== OTHER_CATEGORY_KEY) search.category = key
  return { to: '/transactions', search }
}
