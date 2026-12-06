import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'

import type { RecurringItem } from '@/lib/domain'
import type { MessageKey } from '@/i18n'
import type { RecurringSearch } from '@/lib/recurringDraft'
import type { RecurringStatus } from '@/lib/recurringList'
import { useT } from '@/i18n'
import { localeOf } from '@/i18n/core'
import { errorMessage } from '@/i18n/errors'
import { DEFAULT_MAIN_CURRENCY } from '@/lib/domain'
import { rateProvider } from '@/lib/rates'
import { validateRecurringSearch } from '@/lib/recurringDraft'
import {
  RECURRING_PAGE_SIZE,
  RECURRING_STATUSES,
  activeCountByKind,
  pickNextPayment,
  recurringDisplayName,
  sortForTab,
  splitByStatus,
} from '@/lib/recurringList'
import { spaceQueryKey, useActiveSpace, useSpaceDb } from '@/lib/spaces/react'
import { useSpaceSwitch } from '@/lib/spaces/switcher'
import { useMoveRecords } from '@/lib/spaces/useMoveRecords'
import {
  addDaysToDate,
  monthlyTotals,
  monthlyTotalsInMain,
  nextOccurrence,
  toLocalDateString,
} from '@/lib/recurrence'
import { useCurrencySettings } from '@/lib/useCurrencySettings'
import { cn } from '@/lib/utils'
import PageShell from '@/components/PageShell'
import PageContainer from '@/components/PageContainer'
import { QueryErrorState } from '@/components/QueryErrorState'
import { RecurringDrawer } from '@/components/recurring/RecurringDrawer'
import { RecurringSummary } from '@/components/recurring/RecurringSummary'
import { RecurringTable } from '@/components/recurring/RecurringTable'
import { MoveConfirmDialog } from '@/components/space/MoveConfirmDialog'
import { TransactionsPagination } from '@/components/transactions/TransactionsPagination'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

// Laid out like /transactions and /income. The drawer lives in the URL:
// `?add=recurring` and `?edit=<id>`, so the back button closes it, links open
// it, and it opens after unlock. No `space` param and no lookup in the other
// space. The status tab is local state, never in the URL.
export const Route = createFileRoute('/recurring')({
  validateSearch: validateRecurringSearch,
  component: RecurringPage,
})

// Literal ids and keys per status.
const TAB_TESTIDS: Record<RecurringStatus, string> = {
  active: 'recurring-tab-active',
  paused: 'recurring-tab-paused',
  ended: 'recurring-tab-ended',
}
const TAB_LABELS: Record<RecurringStatus, MessageKey> = {
  active: 'recurring.tabs.active',
  paused: 'recurring.tabs.paused',
  ended: 'recurring.tabs.ended',
}
const TAB_LOADING_LABELS: Record<RecurringStatus, MessageKey> = {
  active: 'recurring.tabs.activeLoading',
  paused: 'recurring.tabs.pausedLoading',
  ended: 'recurring.tabs.endedLoading',
}

function RecurringPage() {
  const search: RecurringSearch = Route.useSearch()
  const navigate = Route.useNavigate()
  const queryClient = useQueryClient()
  const { t, lang } = useT()
  const today = toLocalDateString()

  const spaceId = useActiveSpace()
  const db = useSpaceDb()
  const { family, readOnly } = useSpaceSwitch()
  const mover = useMoveRecords()
  const [moving, setMoving] = useState<RecurringItem | null>(null)
  const [tab, setTab] = useState<RecurringStatus>('active')
  const [pageIndex, setPageIndex] = useState(0)

  // The tab and the page reset when the space changes.
  const [shownSpaceId, setShownSpaceId] = useState(spaceId)
  if (shownSpaceId !== spaceId) {
    setShownSpaceId(spaceId)
    setTab('active')
    setPageIndex(0)
    setMoving(null)
  }

  const recurringQuery = useQuery({
    queryKey: spaceQueryKey(spaceId, 'recurring'),
    queryFn: () => db.getAllRecurring(),
  })
  const categoriesQuery = useQuery({
    queryKey: spaceQueryKey(spaceId, 'categories'),
    queryFn: () => db.getAllCategories(),
  })
  const incomeCategoriesQuery = useQuery({
    queryKey: spaceQueryKey(spaceId, 'incomeCategories'),
    queryFn: () => db.getAllIncomeCategories(),
  })
  const currencySettingsQuery = useCurrencySettings()
  const mainCurrency =
    currencySettingsQuery.data?.mainCurrency ?? DEFAULT_MAIN_CURRENCY
  const fetchExchangeRates =
    currencySettingsQuery.data?.fetchExchangeRates ?? true
  const queries = [
    recurringQuery,
    categoriesQuery,
    incomeCategoriesQuery,
    currencySettingsQuery,
  ]
  const failedQueries = queries.filter((q) => q.isError)
  const isPending = queries.some((q) => q.isPending)

  const items = recurringQuery.data
  const expenseCategories = categoriesQuery.data
  const incomeCategories = incomeCategoriesQuery.data

  const failed = failedQueries.length > 0
  // The table waits for the list and both category lists.
  const listLoading =
    recurringQuery.isPending ||
    categoriesQuery.isPending ||
    incomeCategoriesQuery.isPending

  const categoryOf = (item: RecurringItem) =>
    (item.kind === 'income' ? incomeCategories : expenseCategories)?.find(
      (c) => c.id === item.categoryId,
    )

  // Active / Paused / Ended, each in its tab order.
  const locale = localeOf(lang)
  const unknownLabel = t('recurring.unknownCategory')
  const statusLists = useMemo(() => {
    const nameOf = (item: RecurringItem) =>
      recurringDisplayName(
        item,
        (item.kind === 'income' ? incomeCategories : expenseCategories)?.find(
          (c) => c.id === item.categoryId,
        ),
        unknownLabel,
      )
    const split = splitByStatus(items ?? [])
    return {
      active: sortForTab(split.active, 'active', nameOf, locale),
      paused: sortForTab(split.paused, 'paused', nameOf, locale),
      ended: sortForTab(split.ended, 'ended', nameOf, locale),
    }
  }, [items, expenseCategories, incomeCategories, unknownLabel, locale])

  const next = pickNextPayment(statusLists.active, today)
  const activeCounts = activeCountByKind(statusLists.active)

  // Pagination of the selected tab. A page that lost its rows clamps to the
  // last page that has some, and stays there.
  const tabRows = statusLists[tab]
  const totalCount = tabRows.length
  const totalPages = Math.ceil(totalCount / RECURRING_PAGE_SIZE)
  const currentPageIndex = Math.min(pageIndex, Math.max(totalPages - 1, 0))
  if (recurringQuery.isSuccess && currentPageIndex !== pageIndex) {
    setPageIndex(currentPageIndex)
  }
  const pageRows = tabRows.slice(
    currentPageIndex * RECURRING_PAGE_SIZE,
    (currentPageIndex + 1) * RECURRING_PAGE_SIZE,
  )

  const totals = useMemo(
    () => monthlyTotals(items ?? [], today),
    [items, today],
  )

  // Today's rates, only when an active item is in another currency. Kept in
  // the in-memory query cache only; nothing is persisted.
  const needsRates = useMemo(() => {
    const yesterday = addDaysToDate(today, -1)
    return (items ?? []).some(
      (item) =>
        !item.paused &&
        item.currency !== mainCurrency &&
        nextOccurrence(item, yesterday) !== null,
    )
  }, [items, today, mainCurrency])
  const ratesQuery = useQuery({
    queryKey: ['rates', today],
    queryFn: () => rateProvider.getRates(today),
    enabled:
      currencySettingsQuery.data !== undefined &&
      fetchExchangeRates &&
      needsRates,
    retry: false,
    staleTime: Infinity,
  })
  const mainTotals = useMemo(
    () =>
      monthlyTotalsInMain(
        items ?? [],
        today,
        mainCurrency,
        ratesQuery.data ?? null,
      ),
    [items, today, mainCurrency, ratesQuery.data],
  )
  // Shown with the per-currency fallback once it's clear no rates will come.
  const ratesUnavailable =
    mainTotals === null && (ratesQuery.isError || !fetchExchangeRates)

  // Row mutations; saving and deleting from the drawer live in the drawer.
  // A pause only refreshes the list: the selected tab doesn't change.
  const pauseMutation = useMutation({
    mutationFn: (item: RecurringItem) =>
      db.setRecurringPaused(item.id, !item.paused),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['recurring'] })
    },
    onError: (error) => {
      toast.error(errorMessage(error))
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (item: RecurringItem) => db.deleteRecurring(item.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['recurring'] })
      toast.success(t('toasts.recurringDeleted'))
    },
    onError: (error) => {
      toast.error(errorMessage(error))
    },
  })

  // ── Drawer state from the URL ─────────────────────────────────────────────
  // Every navigate call passes a plain search object (no updater function).
  const drawerMode: 'add' | 'edit' | null =
    search.edit !== undefined
      ? 'edit'
      : search.add === 'recurring'
        ? 'add'
        : null
  const editItem =
    drawerMode === 'edit'
      ? items?.find((item) => item.id === search.edit)
      : undefined
  const drawerOpen = drawerMode === 'add' || editItem !== undefined

  // An unknown ?edit id: judged only once the list has loaded (so the param
  // survives an unlock), toasted once per id, then dropped. The other space
  // is never searched.
  const judgedEditRef = useRef<string | null>(null)
  const editId = search.edit
  const editFound = editItem !== undefined
  const listLoaded = recurringQuery.isSuccess
  useEffect(() => {
    if (editId === undefined || !listLoaded || editFound) return
    if (judgedEditRef.current === editId) return
    judgedEditRef.current = editId
    toast.error(t('recurring.notFound'))
    void navigate({ search: {}, replace: true })
  }, [editId, editFound, listLoaded, navigate, t])

  const addDisabled = readOnly || failed

  const openAdd = () => {
    if (addDisabled) return
    void navigate({ search: { add: 'recurring' } })
  }

  const openEdit = (item: RecurringItem) => {
    if (readOnly) return
    void navigate({ search: { edit: item.id } })
  }

  const handleDrawerOpenChange = (open: boolean) => {
    if (open) return
    if (search.edit !== undefined) judgedEditRef.current = search.edit
    void navigate({ search: {}, replace: true })
  }

  const selectTab = (status: RecurringStatus) => {
    setTab(status)
    setPageIndex(0)
  }

  const rowsBusy = pauseMutation.isPending || deleteMutation.isPending

  const confirmMove = async () => {
    const target = moving
    if (target === null) return
    const moved = await mover.move('recurring', [target.id])
    if (moved) setMoving(null)
  }

  const moveProps =
    mover.direction !== null
      ? {
          onMove: (item: RecurringItem) => setMoving(item),
          moveLabel:
            mover.direction === 'to-family'
              ? t('move.toFamily')
              : t('move.toPersonal'),
          moveDisabled: mover.disabled || mover.isPending,
        }
      : {}

  return (
    <PageShell>
      <PageContainer
        data-testid="recurring-page"
        className="py-4 md:py-8 min-h-screen animate-in fade-in duration-500"
      >
        <div className="flex items-start justify-between gap-4 mb-8">
          <div className="space-y-1">
            <h2 className="text-3xl font-bold tracking-tight text-foreground">
              {t('recurring.title')}
            </h2>
            <p className="text-muted-foreground">{t('recurring.subtitle')}</p>
          </div>
          <Button
            type="button"
            data-testid="recurring-add-btn"
            onClick={openAdd}
            disabled={addDisabled}
            className="hidden sm:inline-flex min-h-11 sm:min-h-9"
          >
            <Plus />
            {t('recurring.addTitle')}
          </Button>
        </div>

        {failed ? (
          <QueryErrorState
            onRetry={() => failedQueries.forEach((q) => void q.refetch())}
          />
        ) : (
          <div className="flex flex-col gap-6">
            <RecurringSummary
              isLoading={isPending}
              today={today}
              next={next}
              nextCategory={next === null ? undefined : categoryOf(next.item)}
              mainCurrency={mainCurrency}
              mainTotals={mainTotals}
              totals={totals}
              ratesUnavailable={ratesUnavailable && totals.length > 0}
              activeCounts={activeCounts}
            />

            <div className="flex flex-col">
              <div
                role="tablist"
                data-testid="recurring-tabs"
                aria-label={t('recurring.tabs.label')}
                className="flex rounded-t-xl border border-b-0 border-border bg-card"
              >
                {RECURRING_STATUSES.map((status) => {
                  const isSelected = tab === status
                  return (
                    <button
                      key={status}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      data-testid={TAB_TESTIDS[status]}
                      onClick={() => selectTab(status)}
                      className={cn(
                        'min-h-11 flex-1 border-b-2 px-3 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:flex-none sm:px-5',
                        isSelected
                          ? 'border-primary text-foreground'
                          : 'border-transparent text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {recurringQuery.isSuccess
                        ? t(TAB_LABELS[status], {
                            count: statusLists[status].length,
                          })
                        : t(TAB_LOADING_LABELS[status])}
                    </button>
                  )
                })}
              </div>
              <Card
                data-testid="recurring-table-card"
                className="gap-0 overflow-hidden rounded-t-none border py-0 shadow-sm"
              >
                <RecurringTable
                  rows={pageRows}
                  tab={tab}
                  today={today}
                  isLoading={listLoading}
                  hasAnyItems={(items?.length ?? 0) > 0}
                  nextPaymentId={next?.item.id ?? null}
                  categoryOf={categoryOf}
                  isBusy={rowsBusy}
                  readOnly={readOnly}
                  onAdd={openAdd}
                  onEdit={openEdit}
                  onTogglePaused={(item) => pauseMutation.mutate(item)}
                  onDelete={(item) => deleteMutation.mutate(item)}
                  {...moveProps}
                />
                {!listLoading && (
                  <TransactionsPagination
                    pageIndex={currentPageIndex}
                    pageSize={RECURRING_PAGE_SIZE}
                    totalCount={totalCount}
                    totalPages={totalPages}
                    onPageChange={setPageIndex}
                  />
                )}
              </Card>
            </div>
          </div>
        )}
      </PageContainer>

      <Button
        type="button"
        size="icon"
        data-testid="recurring-add-fab"
        aria-label={t('recurring.addTitle')}
        onClick={openAdd}
        disabled={addDisabled}
        className="fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 h-14 w-14 rounded-full shadow-lg sm:hidden"
      >
        <Plus className="size-6" />
      </Button>

      {drawerMode !== null &&
        expenseCategories !== undefined &&
        incomeCategories !== undefined &&
        !failed && (
          <RecurringDrawer
            key={drawerMode === 'edit' ? `edit-${search.edit ?? ''}` : 'add'}
            mode={drawerMode}
            item={editItem}
            open={drawerOpen}
            onOpenChange={handleDrawerOpenChange}
            expenseCategories={expenseCategories}
            incomeCategories={incomeCategories}
            mainCurrency={mainCurrency}
            today={today}
          />
        )}

      {mover.direction !== null && family !== null && (
        <MoveConfirmDialog
          open={moving !== null}
          onOpenChange={(open) => {
            if (!open && !mover.isPending) setMoving(null)
          }}
          count={1}
          direction={mover.direction}
          familyName={family.name}
          pending={mover.isPending}
          onConfirm={() => void confirmMove()}
        />
      )}
    </PageShell>
  )
}
