import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRightLeft, Plus } from 'lucide-react'
import { toast } from 'sonner'

import type { IncomeEntry } from '@/lib/domain'
import type { IncomeSearch } from '@/lib/incomeDraft'
import { useT } from '@/i18n'
import { errorMessage } from '@/i18n/errors'
import { DEFAULT_MAIN_CURRENCY } from '@/lib/domain'
import { validateIncomeSearch } from '@/lib/incomeDraft'
import { filterByMember, memberFilterOptions } from '@/lib/memberStats'
import { spaceQueryKey, useActiveSpace, useSpaceDb } from '@/lib/spaces/react'
import { dbFor } from '@/lib/spaces/spaceDb'
import { useSpaceSwitch } from '@/lib/spaces/switcher'
import { PERSONAL_SPACE_ID } from '@/lib/spaces/types'
import { useMoveRecords } from '@/lib/spaces/useMoveRecords'
import { useCurrencySettings } from '@/lib/useCurrencySettings'
import { MemberFilter } from '@/components/members/MemberFilter'
import PageShell from '@/components/PageShell'
import PageContainer from '@/components/PageContainer'
import { QueryErrorState } from '@/components/QueryErrorState'
import { MoveConfirmDialog } from '@/components/space/MoveConfirmDialog'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { IncomeDrawer } from '@/components/income/IncomeDrawer'
import { IncomeTable } from '@/components/income/IncomeTable'
import { CategoryFilter } from '@/components/transactions/CategoryFilter'
import { TransactionsPagination } from '@/components/transactions/TransactionsPagination'

// Laid out like /transactions. The income drawer lives in the URL:
// `?add=income` and `?edit=<id>`, so the back button closes it, links open it,
// and it opens after unlock (data routes stay unmounted while locked). With a
// Family held, `?add=income&space=personal|family` first switches to that
// space (then the param is dropped), and an `?edit=<id>` of the other space
// switches to it.
export const Route = createFileRoute('/income')({
  validateSearch: validateIncomeSearch,
  component: IncomePage,
})

function IncomePage() {
  const search: IncomeSearch = Route.useSearch()
  const navigate = Route.useNavigate()
  const [pageIndex, setPageIndex] = useState(0)
  const pageSize = 15
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const { t, plural } = useT()
  // No loading gate: amounts fall back to the default main currency.
  const mainCurrency =
    useCurrencySettings().data?.mainCurrency ?? DEFAULT_MAIN_CURRENCY

  const spaceId = useActiveSpace()
  const db = useSpaceDb()
  const { isFamily, family, directory, readOnly, switchTo } = useSpaceSwitch()
  const mover = useMoveRecords()
  const [memberFilter, setMemberFilter] = useState('all')
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set())
  // Ids waiting for the move confirm (bulk or one row).
  const [moveIds, setMoveIds] = useState<Array<string> | null>(null)

  // Filters, selection and page reset when the space changes.
  const [shownSpaceId, setShownSpaceId] = useState(spaceId)
  if (shownSpaceId !== spaceId) {
    setShownSpaceId(spaceId)
    setCategoryId(null)
    setMemberFilter('all')
    setSelected(new Set())
    setMoveIds(null)
    setPageIndex(0)
  }

  const incomeQuery = useQuery({
    queryKey: spaceQueryKey(spaceId, 'income'),
    queryFn: () => db.getAllIncome(),
  })
  const { data: allIncome, isLoading } = incomeQuery

  const incomeCategoriesQuery = useQuery({
    queryKey: spaceQueryKey(spaceId, 'incomeCategories'),
    queryFn: () => db.getAllIncomeCategories(),
  })
  const categories = useMemo(
    () => incomeCategoriesQuery.data ?? [],
    [incomeCategoriesQuery.data],
  )

  // Never show an empty list for data that failed to load.
  const failedQueries = [incomeCategoriesQuery, incomeQuery].filter(
    (q) => q.isError,
  )

  const sorted = useMemo(
    () =>
      [...(allIncome ?? [])].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
    [allIncome],
  )
  const showMembers = isFamily && directory !== null
  const memberOptions = useMemo(
    () => (showMembers ? memberFilterOptions(directory, sorted) : []),
    [showMembers, directory, sorted],
  )
  // The category dropdown, then the member filter.
  const filtered = useMemo(() => {
    const byCategory = categoryId
      ? sorted.filter((entry) => entry.categoryId === categoryId)
      : sorted
    return showMembers ? filterByMember(byCategory, memberFilter) : byCategory
  }, [sorted, categoryId, showMembers, memberFilter])
  const totalCount = filtered.length
  const totalPages = Math.ceil(totalCount / pageSize)
  const currentPageIndex = Math.min(pageIndex, Math.max(totalPages - 1, 0))
  const income = useMemo(
    () =>
      filtered.slice(
        currentPageIndex * pageSize,
        (currentPageIndex + 1) * pageSize,
      ),
    [filtered, currentPageIndex, pageSize],
  )

  const deleteMutation = useMutation({
    mutationFn: (id: string) => db.deleteIncome(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['income'] })
      toast.success(t('toasts.incomeDeleted'))
    },
    onError: (error: unknown) => {
      toast.error(t('toasts.deleteFailedWith', { error: errorMessage(error) }))
    },
  })

  // ── Drawer state from the URL ─────────────────────────────────────────────
  // Every navigate call passes a plain search object (no updater function).
  // A `space` param (Family held) keeps the drawer closed until it's handled.
  const spaceParam = family !== null ? search.space : undefined
  const drawerMode: 'add' | 'edit' | null =
    search.edit !== undefined
      ? 'edit'
      : search.add === 'income' && spaceParam === undefined
        ? 'add'
        : null
  const editEntry =
    drawerMode === 'edit'
      ? sorted.find((entry) => entry.id === search.edit)
      : undefined
  const drawerOpen = drawerMode === 'add' || editEntry !== undefined

  // An unknown ?edit id: judged only once the list has loaded (so the param
  // survives an unlock), toasted once per id, then dropped. With a Family
  // held the other space is searched too: found there, the tab switches to it
  // (keeping ?edit, so the drawer opens there).
  const judgedEditRef = useRef<string | null>(null)
  const editId = search.edit
  const editFound = editEntry !== undefined
  const incomeLoaded = incomeQuery.isSuccess
  const familyId = family?.id ?? null
  const familyName = family?.name ?? null
  useEffect(() => {
    if (editId === undefined || !incomeLoaded || editFound) return
    if (judgedEditRef.current === editId) return
    judgedEditRef.current = editId
    const notFound = () => {
      toast.error(t('toasts.incomeNotFound'))
      void navigate({ search: {}, replace: true })
    }
    if (familyId === null || familyName === null) {
      notFound()
      return
    }
    const other = spaceId === familyId ? PERSONAL_SPACE_ID : familyId
    queryClient
      .fetchQuery({
        queryKey: spaceQueryKey(other, 'income'),
        queryFn: () => dbFor(other).getAllIncome(),
      })
      .then((list) => {
        if (judgedEditRef.current !== editId) return
        if (!list.some((entry) => entry.id === editId)) {
          notFound()
          return
        }
        switchTo(other)
        toast(
          t('space.switchedTo', {
            name: other === PERSONAL_SPACE_ID ? t('space.personal') : familyName,
          }),
        )
      })
      .catch((err: unknown) => {
        console.error('Looking up the entry in the other space failed:', err)
        notFound()
      })
  }, [
    editId,
    editFound,
    incomeLoaded,
    navigate,
    t,
    familyId,
    familyName,
    spaceId,
    queryClient,
    switchTo,
  ])

  // `?space=` (Family held): switch to that space first, then drop the param;
  // the add drawer then opens in the target space.
  const handledSearchRef = useRef<IncomeSearch | null>(null)
  useEffect(() => {
    if (spaceParam === undefined || familyId === null) return
    if (handledSearchRef.current === search) return
    handledSearchRef.current = search
    const target = spaceParam === 'family' ? familyId : PERSONAL_SPACE_ID
    if (target !== spaceId) switchTo(target)
    const rest: IncomeSearch = { ...search }
    delete rest.space
    void navigate({ search: rest, replace: true })
  }, [spaceParam, familyId, spaceId, search, switchTo, navigate])

  const addDisabled = readOnly || failedQueries.length > 0

  const openAdd = () => {
    if (addDisabled) return
    void navigate({ search: { add: 'income' } })
  }

  const openEdit = (id: string) => {
    void navigate({ search: { edit: id } })
  }

  const handleDrawerOpenChange = (open: boolean) => {
    if (open) return
    if (search.edit !== undefined) judgedEditRef.current = search.edit
    void navigate({ search: {}, replace: true })
  }

  const handleCategoryFilterChange = (value: string) => {
    setCategoryId(value === 'all' ? null : value)
    setPageIndex(0)
    setSelected(new Set())
  }

  const handleMemberFilterChange = (value: string) => {
    setMemberFilter(value)
    setPageIndex(0)
    setSelected(new Set())
  }

  const handlePageChange = (next: number) => {
    setPageIndex(next)
    setSelected(new Set())
  }

  // ── Move between spaces (a Family is held) ────────────────────────────────
  const canMove = mover.direction !== null
  const moveLabel =
    mover.direction === 'to-personal' ? t('move.toPersonal') : t('move.toFamily')

  const toggleSelected = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // Select all on this page, or clear the page when it's all selected.
  const toggleAllOnPage = () => {
    setSelected((prev) => {
      const pageIds = income.map((entry) => entry.id)
      const next = new Set(prev)
      if (pageIds.every((id) => next.has(id))) pageIds.forEach((id) => next.delete(id))
      else pageIds.forEach((id) => next.add(id))
      return next
    })
  }

  const confirmMove = async () => {
    if (moveIds === null) return
    const moved = await mover.move('income', moveIds)
    if (moved) {
      setMoveIds(null)
      setSelected(new Set())
    }
  }

  return (
    <PageShell>
      <PageContainer
        data-testid="income-page"
        className="py-4 md:py-8 min-h-screen animate-in fade-in duration-500"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8">
          <div className="space-y-1">
            <h2 className="text-3xl font-bold tracking-tight text-foreground">
              {t('income.title')}
            </h2>
            <p className="text-muted-foreground">{t('income.subtitle')}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {failedQueries.length === 0 && (
              <CategoryFilter
                categories={categories}
                value={categoryId}
                onChange={handleCategoryFilterChange}
              />
            )}
            {failedQueries.length === 0 && showMembers && (
              <MemberFilter
                value={memberFilter}
                onChange={handleMemberFilterChange}
                options={memberOptions}
              />
            )}
            <Button
              type="button"
              data-testid="income-add-btn"
              onClick={openAdd}
              disabled={addDisabled}
              className="min-h-11 sm:min-h-9"
            >
              <Plus />
              {t('income.addTitle')}
            </Button>
          </div>
        </div>

        {failedQueries.length > 0 ? (
          <QueryErrorState
            onRetry={() => failedQueries.forEach((q) => void q.refetch())}
          />
        ) : (
          <Card className="overflow-hidden border shadow-sm">
            {canMove && selected.size > 0 && (
              <div
                data-testid="income-bulk-bar"
                className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/40 px-4 py-2"
              >
                <span className="text-sm font-medium">
                  {plural('move.selected', selected.size)}
                </span>
                <Button
                  type="button"
                  size="sm"
                  data-testid="income-bulk-move"
                  disabled={mover.disabled || mover.isPending}
                  onClick={() => setMoveIds(Array.from(selected))}
                  className="min-h-11 sm:min-h-8"
                >
                  <ArrowRightLeft />
                  {moveLabel}
                </Button>
              </div>
            )}
            <IncomeTable
              income={income}
              isLoading={isLoading}
              isError={false}
              isDeleting={deleteMutation.isPending}
              mainCurrency={mainCurrency}
              onDelete={(id) => deleteMutation.mutate(id)}
              onEdit={(entry) => openEdit(entry.id)}
              readOnly={readOnly}
              {...(showMembers ? { members: directory } : {})}
              {...(canMove
                ? {
                    selection: {
                      selected,
                      onToggle: toggleSelected,
                      onToggleAll: toggleAllOnPage,
                    },
                    onMove: (entry: IncomeEntry) => setMoveIds([entry.id]),
                    moveLabel,
                    moveDisabled: mover.disabled || mover.isPending,
                  }
                : {})}
            />

            {!isLoading && income.length > 0 && (
              <TransactionsPagination
                pageIndex={currentPageIndex}
                pageSize={pageSize}
                totalCount={totalCount}
                totalPages={totalPages}
                onPageChange={handlePageChange}
              />
            )}
          </Card>
        )}
      </PageContainer>

      <Button
        type="button"
        size="icon"
        data-testid="income-add-fab"
        aria-label={t('income.addTitle')}
        onClick={openAdd}
        disabled={addDisabled}
        className="fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 h-14 w-14 rounded-full shadow-lg sm:hidden"
      >
        <Plus className="size-6" />
      </Button>

      {drawerMode !== null &&
        incomeCategoriesQuery.isSuccess &&
        failedQueries.length === 0 && (
          <IncomeDrawer
            key={drawerMode === 'edit' ? `edit-${search.edit ?? ''}` : 'add'}
            mode={drawerMode}
            entry={editEntry}
            open={drawerOpen}
            onOpenChange={handleDrawerOpenChange}
            categories={categories}
            mainCurrency={mainCurrency}
            entries={sorted}
          />
        )}

      {mover.direction !== null && family !== null && (
        <MoveConfirmDialog
          open={moveIds !== null}
          onOpenChange={(open) => {
            if (!open && !mover.isPending) setMoveIds(null)
          }}
          count={moveIds?.length ?? 0}
          direction={mover.direction}
          familyName={family.name}
          pending={mover.isPending}
          onConfirm={() => void confirmMove()}
        />
      )}
    </PageShell>
  )
}
