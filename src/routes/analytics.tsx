import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ChartColumn, Clock } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import type { AnalyticsBudget, CategoryRow, EntryKind } from '@/lib/analyticsModel'
import type { AnalyticsSearch } from '@/lib/analyticsPeriod'
import type { Expense, IncomeEntry } from '@/lib/domain'
import type { Comparison } from '@/components/analytics/ChangeIndicator'
import { useT } from '@/i18n'
import {
  budgetHistory,
  categoryDetail,
  categoryRows,
  countExcludedBudgets,
  countPending,
  defaultKind,
  largestExpenses,
  memberBreakdown,
  monthlySeries,
  paceSeries,
  periodTotals,
  prepareAnalytics,
} from '@/lib/analyticsModel'
import {
  formatPeriodLabelIn,
  formatPeriodName,
  hasDroppedParams,
  periodFromSearch,
  previousPeriod,
  todayIso,
  validateAnalyticsSearch,
} from '@/lib/analyticsPeriod'
import { DEFAULT_MAIN_CURRENCY } from '@/lib/domain'
import { memberFilterOptions } from '@/lib/memberStats'
import { spaceQueryKey, useActiveSpace, useSpaceDb } from '@/lib/spaces/react'
import { useSpaceSwitch } from '@/lib/spaces/switcher'
import { useCurrencySettings } from '@/lib/useCurrencySettings'
import BudgetHistory from '@/components/analytics/BudgetHistory'
import CategoryDetail from '@/components/analytics/CategoryDetail'
import CategoryList from '@/components/analytics/CategoryList'
import LargestExpenses from '@/components/analytics/LargestExpenses'
import MemberSegments from '@/components/analytics/MemberSegments'
import MembersCard from '@/components/analytics/MembersCard'
import MonthlyChart from '@/components/analytics/MonthlyChart'
import PaceChart from '@/components/analytics/PaceChart'
import PeriodBar from '@/components/analytics/PeriodBar'
import SummaryCard from '@/components/analytics/SummaryCard'
import ConversionPendingNote from '@/components/ConversionPendingNote'
import PageContainer from '@/components/PageContainer'
import PageShell from '@/components/PageShell'
import { QueryErrorState } from '@/components/QueryErrorState'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

// The period lives in `from` / `to` only; no params = This month (live).
export const Route = createFileRoute('/analytics')({
  validateSearch: (raw: Record<string, unknown>) => validateAnalyticsSearch(raw),
  component: AnalyticsPage,
})

const NO_EXPENSES: Array<Expense> = []
const NO_INCOME: Array<IncomeEntry> = []
const NO_BUDGETS: Array<AnalyticsBudget> = []
const PERIOD_KEYS = ['from', 'to'] as const

// Grid cells: phone DOM order, lg:-only placement (literal strings for Tailwind).
const CELL = {
  where: 'lg:col-start-1 lg:row-start-1',
  pace: 'lg:col-start-2 lg:row-start-1',
  monthly: 'lg:col-span-2 lg:row-start-2',
} as const

// The optional cards below the monthly chart (budget, largest, members) fill
// the two columns in phone order, two per row, so no card sits alone in a
// column while the slot beside it is empty.
const TAIL_SLOTS = [
  'lg:col-start-1 lg:row-start-3',
  'lg:col-start-2 lg:row-start-3',
  'lg:col-start-1 lg:row-start-4',
] as const

interface OpenDetail {
  kind: EntryKind
  key: string
}

function AnalyticsPage() {
  const rawSearch = Route.useSearch()
  const navigate = Route.useNavigate()
  const { t, lang } = useT()
  const today = todayIso()

  // Re-checked against today: a stale or partial search falls back to This month.
  const search: AnalyticsSearch = useMemo(
    () => validateAnalyticsSearch({ from: rawSearch.from, to: rawSearch.to }, today),
    [rawSearch.from, rawSearch.to, today],
  )
  const period = useMemo(() => periodFromSearch(search, today), [search, today])
  const previous = useMemo(() => previousPeriod(period, today), [period, today])

  // TanStack doesn't rewrite the URL after validateSearch: drop what it dropped.
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (hasDroppedParams(window.location.search, search, PERIOD_KEYS)) {
      void navigate({ search, replace: true })
    }
  }, [search, navigate])

  const settingsQuery = useCurrencySettings()
  // getCurrencySettings never throws, so this only waits for the first read.
  const settingsReady = !settingsQuery.isLoading
  const mainCurrency = settingsQuery.data?.mainCurrency ?? DEFAULT_MAIN_CURRENCY
  const fetchExchangeRates = settingsQuery.data?.fetchExchangeRates ?? true

  const spaceId = useActiveSpace()
  const db = useSpaceDb()
  // Family: a member filter on every figure, and the Members card with All.
  const { isFamily, directory } = useSpaceSwitch()
  const showMembers = isFamily && directory !== null
  const [memberFilter, setMemberFilter] = useState('all')
  const [detail, setDetail] = useState<OpenDetail | null>(null)
  const [shownSpaceId, setShownSpaceId] = useState(spaceId)
  if (shownSpaceId !== spaceId) {
    setShownSpaceId(spaceId)
    setMemberFilter('all')
    setDetail(null)
  }
  const memberId = showMembers && memberFilter !== 'all' ? memberFilter : undefined

  // The same shared queries as Transactions, Income, Home and Settings: a
  // period or member change only recomputes, it never refetches.
  const expensesQuery = useQuery({
    queryKey: spaceQueryKey(spaceId, 'expenses'),
    queryFn: () => db.getAllExpenses(),
  })
  const incomeQuery = useQuery({
    queryKey: spaceQueryKey(spaceId, 'income'),
    queryFn: () => db.getAllIncome(),
  })
  const budgetsQuery = useQuery({
    queryKey: spaceQueryKey(spaceId, 'budgets'),
    queryFn: () => db.getAllBudgets(),
  })
  const expenses = expensesQuery.data ?? NO_EXPENSES
  const income = incomeQuery.data ?? NO_INCOME
  const budgets: ReadonlyArray<AnalyticsBudget> = budgetsQuery.data ?? NO_BUDGETS

  const base = useMemo(
    () =>
      prepareAnalytics({
        expenses,
        income,
        budgets,
        mainCurrency,
        ...(memberId !== undefined ? { memberId } : {}),
      }),
    [expenses, income, budgets, mainCurrency, memberId],
  )

  const figures = useMemo(() => {
    const current = periodTotals(base, period, today)
    const before = periodTotals(base, previous, today)
    const hasPrevious = before.hasEntries
    return {
      current,
      before,
      hasPrevious,
      expenseRows: categoryRows(base, period, previous, 'expense', hasPrevious, lang),
      incomeRows: categoryRows(base, period, previous, 'income', hasPrevious, lang),
      pace: paceSeries(base, period, today, hasPrevious),
      monthly: monthlySeries(base, period, today),
      budget: budgetHistory(base, budgets, mainCurrency, period, today, lang),
      largest: largestExpenses(base, period),
    }
  }, [base, period, previous, today, budgets, mainCurrency, lang])

  const pending = useMemo(
    () => countPending({ expenses, income, mainCurrency }, period),
    [expenses, income, mainCurrency, period],
  )
  const budgetsExcluded = useMemo(
    () => countExcludedBudgets(budgets, mainCurrency),
    [budgets, mainCurrency],
  )

  const memberOptions = useMemo(
    () => (showMembers ? memberFilterOptions(directory, [...expenses, ...income]) : []),
    [showMembers, directory, expenses, income],
  )
  const members = useMemo(
    () =>
      showMembers && memberId === undefined
        ? memberBreakdown({ expenses, income, budgets, mainCurrency }, period)
        : null,
    [showMembers, memberId, expenses, income, budgets, mainCurrency, period],
  )

  const detailRows = detail?.kind === 'income' ? figures.incomeRows : figures.expenseRows
  const detailRow: CategoryRow | null =
    detail === null ? null : (detailRows.find((r) => r.key === detail.key) ?? null)
  const detailData = useMemo(
    () =>
      detail === null || detailRow === null
        ? null
        : categoryDetail(base, period, today, detail.kind, detail.key),
    [detail, detailRow, base, period, today],
  )

  const failedQueries = [expensesQuery, incomeQuery, budgetsQuery].filter((q) => q.isError)
  const loading =
    !settingsReady || expensesQuery.isLoading || incomeQuery.isLoading || budgetsQuery.isLoading
  const ready = failedQueries.length === 0 && !loading

  // The open detail closes when its row is gone (another period or member).
  if (ready && detail !== null && detailRow === null) setDetail(null)

  const comparison: Comparison = {
    hasPrevious: figures.hasPrevious,
    vsText: t('analytics.vs', { p: formatPeriodName(previous, 'genitive', lang) }),
    noDataText: t('analytics.noDataFor', { p: formatPeriodName(previous, 'accusative', lang) }),
  }

  const openDetail = (kind: EntryKind, row: CategoryRow) => setDetail({ kind, key: row.key })

  let body
  if (failedQueries.length > 0) {
    body = <QueryErrorState onRetry={() => failedQueries.forEach((q) => void q.refetch())} />
  } else if (loading) {
    body = (
      <div data-testid="analytics-loading" className="flex flex-col gap-6 lg:grid lg:grid-cols-2">
        <div className="h-40 animate-pulse rounded-xl bg-muted lg:col-span-2" />
        <div className="h-64 animate-pulse rounded-xl bg-muted" />
        <div className="h-64 animate-pulse rounded-xl bg-muted" />
        <p data-testid="analytics-loading-status" role="status" className="sr-only">
          {t('analytics.loading')}
        </p>
      </div>
    )
  } else if (!figures.current.hasEntries) {
    body = (
      <>
        <Card
          data-testid="analytics-empty"
          className="items-center gap-3 border border-dashed bg-transparent px-4 py-10 text-center shadow-none ring-0"
        >
          <ChartColumn className="size-8 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-base font-semibold">
            {t('analytics.empty.title', { p: formatPeriodLabelIn(period, today, 'locative', lang) })}
          </h2>
          <p className="max-w-sm text-sm text-muted-foreground">{t('analytics.empty.body')}</p>
          <Button
            type="button"
            variant="outline"
            data-testid="analytics-empty-go-now"
            onClick={() => void navigate({ search: {} })}
          >
            {t('analytics.empty.goNow')}
          </Button>
        </Card>
        <MonthlyChart series={figures.monthly} mainCurrency={mainCurrency} />
      </>
    )
  } else {
    const showBudget = figures.budget.rows.length > 0
    const showLargest = figures.largest.length > 0
    const largestSlot = showBudget ? 1 : 0
    const membersSlot = largestSlot + (showLargest ? 1 : 0)
    body = (
      <>
        <SummaryCard
          current={figures.current}
          previous={figures.before}
          comparison={comparison}
          mainCurrency={mainCurrency}
        />
        {(pending > 0 || budgetsExcluded > 0) && (
          <div data-testid="analytics-pending" className="flex items-start gap-2">
            <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <ConversionPendingNote
              count={pending}
              budgetsExcluded={budgetsExcluded}
              fetchExchangeRates={fetchExchangeRates}
            />
          </div>
        )}
        <div
          data-testid="analytics-grid"
          className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start"
        >
          <CategoryList
            key={`${period.from}:${period.to}`}
            expenseRows={figures.expenseRows}
            incomeRows={figures.incomeRows}
            expenseTotal={figures.current.spent}
            incomeTotal={figures.current.income}
            defaultKind={defaultKind(figures.current)}
            comparison={comparison}
            mainCurrency={mainCurrency}
            onOpen={openDetail}
            className={CELL.where}
          />
          <PaceChart
            series={figures.pace}
            period={period}
            today={today}
            hasPrevious={figures.hasPrevious}
            mainCurrency={mainCurrency}
            className={CELL.pace}
          />
          <MonthlyChart series={figures.monthly} mainCurrency={mainCurrency} className={CELL.monthly} />
          {showBudget && (
            <BudgetHistory
              data={figures.budget}
              today={today}
              mainCurrency={mainCurrency}
              className={TAIL_SLOTS[0]}
            />
          )}
          {showLargest && (
            <LargestExpenses
              rows={figures.largest}
              mainCurrency={mainCurrency}
              className={TAIL_SLOTS[largestSlot]}
            />
          )}
          {showMembers && members !== null && (
            <MembersCard
              expense={members.expense}
              income={members.income}
              directory={directory}
              mainCurrency={mainCurrency}
              className={TAIL_SLOTS[membersSlot]}
            />
          )}
        </div>
        <CategoryDetail
          open={detailRow !== null && detailData !== null}
          onOpenChange={(open) => {
            if (!open) setDetail(null)
          }}
          kind={detail?.kind ?? 'expense'}
          row={detailRow}
          data={detailData}
          period={period}
          today={today}
          mainCurrency={mainCurrency}
        />
      </>
    )
  }

  return (
    <PageShell>
      <PageContainer data-testid="analytics-page" className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <h1 data-testid="analytics-title" className="text-2xl font-bold tracking-tight">
            {t('analytics.title')}
          </h1>
          <PeriodBar period={period} today={today} onChange={(next) => void navigate({ search: next })} />
        </div>
        {/* The options come from the entries' payers, so they wait for the data. */}
        {showMembers && ready && (
          <MemberSegments value={memberFilter} onChange={setMemberFilter} options={memberOptions} />
        )}
        {body}
      </PageContainer>
    </PageShell>
  )
}
