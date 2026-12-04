import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import dayjs from 'dayjs'
import { useEffect, useMemo, useState } from 'react'

import type { AddSheetState } from '@/components/index/AddEntryBar'
import { useT } from '@/i18n'

import { AddEntryBar } from '@/components/index/AddEntryBar'
import { AddEntryCard } from '@/components/index/AddEntryCard'
import { AttentionRow } from '@/components/index/AttentionRow'
import { FamilyEmptyState } from '@/components/index/FamilyEmptyState'
import { HomeFeed } from '@/components/index/HomeFeed'
import { HomeTotals } from '@/components/index/HomeTotals'
import LandingPage from '@/components/LandingPage'
import PageShell from '@/components/PageShell'
import PageContainer from '@/components/PageContainer'
import { QueryErrorState } from '@/components/QueryErrorState'
import { computeDashboardSummary } from '@/lib/dashboardSummary'
import { DEFAULT_MAIN_CURRENCY } from '@/lib/domain'
import { PHONE_FEED_LIMIT, recentEntries, spentToday } from '@/lib/homeFeed'
import { dueOccurrences } from '@/lib/recurrence'
import { spaceQueryKey, useActiveSpace, useSpaceDb } from '@/lib/spaces/react'
import { useSpaceSwitch } from '@/lib/spaces/switcher'
import { useCurrencySettings } from '@/lib/useCurrencySettings'
import { useWideLayout } from '@/lib/useWideLayout'
import { useVaultSession } from '@/lib/vaultSession'

export const Route = createFileRoute('/')({
  component: IndexRoute,
})

// The landing page until this device's vault is unlocked (spec §2.2).
function IndexRoute() {
  const { phase } = useVaultSession()
  return phase === 'unlocked' ? <Dashboard /> : <LandingPage />
}

// Home, add first: phones get a fixed bottom bar that opens the add sheet;
// from 1024 px the add form is an always-open card in the left column. The
// attention row, totals and feed are one tree in phone order, placed with
// lg:-only grid classes.
function Dashboard() {
  const { lang } = useT()
  // null until the 1024 px query is known (no matchMedia, SSR): no add host.
  const wide = useWideLayout()
  // The phone add sheet: local state, never in the URL.
  const [sheet, setSheet] = useState<AddSheetState | null>(null)
  const [barHeight, setBarHeight] = useState(0)
  // The Family empty state's "Add the first expense" on desktop.
  const [focusRequest, setFocusRequest] = useState<number | undefined>(
    undefined,
  )

  // Crossing to desktop discards an open sheet: the bar unmounts and the
  // card starts empty.
  useEffect(() => {
    if (wide === true) setSheet(null)
  }, [wide])

  const todayStr = dayjs().format('YYYY-MM-DD')
  const { from, to } = useMemo(
    () => ({
      from: dayjs(todayStr)
        .subtract(11, 'month')
        .startOf('month')
        .toISOString(),
      to: dayjs(todayStr).endOf('day').toISOString(),
    }),
    [todayStr],
  )

  const spaceId = useActiveSpace()
  const db = useSpaceDb()
  const { isFamily } = useSpaceSwitch()

  const categoriesQuery = useQuery({
    queryKey: spaceQueryKey(spaceId, 'categories'),
    queryFn: () => db.getAllCategories(),
  })
  const categories = categoriesQuery.data ?? []

  // The income add form and the due items' names need these.
  const incomeCategoriesQuery = useQuery({
    queryKey: spaceQueryKey(spaceId, 'incomeCategories'),
    queryFn: () => db.getAllIncomeCategories(),
  })
  const incomeCategories = incomeCategoriesQuery.data ?? []

  const expensesQuery = useQuery({
    queryKey: spaceQueryKey(spaceId, 'expenses', from, to),
    queryFn: () => db.getExpensesForRange(from, to),
  })
  const expenses = expensesQuery.data ?? []

  const incomeQuery = useQuery({
    queryKey: spaceQueryKey(spaceId, 'income'),
    queryFn: () => db.getAllIncome(),
  })
  const income = incomeQuery.data ?? []

  const budgetsQuery = useQuery({
    queryKey: spaceQueryKey(spaceId, 'budgets'),
    queryFn: () => db.getAllBudgets(),
  })
  const budgets = budgetsQuery.data ?? []

  // Due ask-mode occurrences go into the attention row.
  const recurringQuery = useQuery({
    queryKey: spaceQueryKey(spaceId, 'recurring'),
    queryFn: () => db.getAllRecurring(),
  })
  const recurring = recurringQuery.data

  const currencySettingsQuery = useCurrencySettings()
  const mainCurrency =
    currencySettingsQuery.data?.mainCurrency ?? DEFAULT_MAIN_CURRENCY
  const fetchExchangeRates =
    currencySettingsQuery.data?.fetchExchangeRates ?? true

  // Never show default zeros for data that failed to load.
  const failedQueries = [
    categoriesQuery,
    incomeCategoriesQuery,
    expensesQuery,
    incomeQuery,
    budgetsQuery,
    recurringQuery,
  ].filter((q) => q.isError)

  const summary = useMemo(
    () =>
      computeDashboardSummary({
        expenses,
        income,
        budgets,
        categories,
        now: new Date(),
        mainCurrency,
      }),
    // todayStr recomputes the summary when the day changes; lang re-labels
    // the "Uncategorized" fallback.
    [expenses, income, budgets, categories, mainCurrency, todayStr, lang],
  )

  const today = useMemo(
    () => spentToday(expenses, new Date(), mainCurrency),
    // todayStr moves "today" when the day changes.
    [expenses, mainCurrency, todayStr],
  )
  // The phone feed's 10; the desktop list shows the first 6 of them.
  const recent = useMemo(
    () => recentEntries(expenses, income, PHONE_FEED_LIMIT),
    [expenses, income],
  )
  const due = useMemo(
    () => dueOccurrences(recurring ?? [], todayStr),
    [recurring, todayStr],
  )

  if (failedQueries.length > 0) {
    return (
      <PageShell>
        <PageContainer className="flex flex-col gap-8">
          <QueryErrorState
            onRetry={() => failedQueries.forEach((q) => void q.refetch())}
          />
        </PageContainer>
      </PageShell>
    )
  }

  // Until every query has settled, render no data content: default zeros
  // would be misleading, and the summary's links must not mount before the
  // data they describe exists.
  const isLoading = [
    categoriesQuery,
    incomeCategoriesQuery,
    expensesQuery,
    incomeQuery,
    budgetsQuery,
    recurringQuery,
    currencySettingsQuery,
  ].some((q) => q.isPending)

  if (isLoading) {
    return (
      <PageShell>
        <PageContainer className="flex flex-col gap-6" aria-busy="true" />
      </PageShell>
    )
  }

  // Family: an empty space offers its first steps in the feed's place.
  const familyEmpty = isFamily && expenses.length === 0 && income.length === 0

  const handleAddFirst = () => {
    if (wide === true) setFocusRequest((n) => (n ?? 0) + 1)
    else if (wide === false) setSheet({ kind: 'expense', nonce: Date.now() })
  }

  return (
    <PageShell>
      <PageContainer
        data-testid="dashboard-page"
        className="flex flex-col gap-6"
        style={wide === false ? { paddingBottom: barHeight } : undefined}
      >
        <div
          data-testid="dashboard-grid"
          className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8"
        >
          {wide === true && (
            <AddEntryCard
              key={`add-card-${spaceId}`}
              className="lg:col-start-1 lg:row-start-1"
              expenseCategories={categories}
              incomeCategories={incomeCategories}
              expenses={expenses}
              income={income}
              mainCurrency={mainCurrency}
              focusRequest={focusRequest}
            />
          )}
          <div
            data-testid="dashboard-side"
            className="flex min-w-0 flex-col gap-6 lg:col-start-2 lg:row-start-1"
          >
            <AttentionRow
              due={due}
              expenseCategories={categories}
              incomeCategories={incomeCategories}
              budgetWatch={summary.budgetWatch}
              pendingCount={summary.pendingCount}
              fetchExchangeRates={fetchExchangeRates}
              mainCurrency={mainCurrency}
            />
            <HomeTotals
              variant={wide === true ? 'desktop' : 'phone'}
              today={today}
              month={summary.monthExpenses}
              mainCurrency={mainCurrency}
            />
            {familyEmpty ? (
              <FamilyEmptyState onAddFirst={handleAddFirst} />
            ) : (
              <HomeFeed
                variant={wide === true ? 'list' : 'grouped'}
                items={recent}
                mainCurrency={mainCurrency}
              />
            )}
          </div>
        </div>
      </PageContainer>

      {wide === false && (
        <AddEntryBar
          key={`add-bar-${spaceId}`}
          expenseCategories={categories}
          incomeCategories={incomeCategories}
          expenses={expenses}
          income={income}
          mainCurrency={mainCurrency}
          sheet={sheet}
          onSheetChange={setSheet}
          onHeightChange={setBarHeight}
        />
      )}
    </PageShell>
  )
}
