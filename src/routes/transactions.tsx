import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRightLeft, Plus, X } from 'lucide-react'
import { toast } from 'sonner'

import type { TransactionsSearch } from '@/lib/expenseDraft'
import type { EntryKind, ListEntry } from '@/lib/transactionsList'
import { useT } from '@/i18n'
import { errorMessage } from '@/i18n/errors'
import { formatPeriodLabel, hasDroppedParams, todayIso } from '@/lib/analyticsPeriod'
import { DEFAULT_MAIN_CURRENCY } from '@/lib/domain'
import {
  drawerInitialFromSearch,
  transactionsFilter,
  validateTransactionsSearch,
} from '@/lib/expenseDraft'
import { memberFilterOptions } from '@/lib/memberStats'
import { spaceQueryKey, useActiveSpace, useSpaceDb } from '@/lib/spaces/react'
import { dbFor } from '@/lib/spaces/spaceDb'
import { useSpaceSwitch } from '@/lib/spaces/switcher'
import { PERSONAL_SPACE_ID } from '@/lib/spaces/types'
import { useMoveRecords } from '@/lib/spaces/useMoveRecords'
import {
  categoryKindOf,
  filterEntries,
  mergeEntries,
  selectionKey,
  splitSelectionKeys,
  summarizeEntries,
} from '@/lib/transactionsList'
import { useCurrencySettings } from '@/lib/useCurrencySettings'
import { MemberFilter } from '@/components/members/MemberFilter'
import PageShell from '@/components/PageShell'
import PageContainer from '@/components/PageContainer'
import { QueryErrorState } from '@/components/QueryErrorState'
import { MoveConfirmDialog } from '@/components/space/MoveConfirmDialog'
import { IncomeDrawer } from '@/components/income/IncomeDrawer'
import { CategoryFilter } from '@/components/transactions/CategoryFilter'
import { EntriesTable } from '@/components/transactions/EntriesTable'
import { ExpenseDrawer } from '@/components/transactions/ExpenseDrawer'
import { TransactionsPagination } from '@/components/transactions/TransactionsPagination'
import { TransactionsSummary } from '@/components/transactions/TransactionsSummary'
import { TransactionsTypeFilter } from '@/components/transactions/TransactionsTypeFilter'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

// Money in and out in one list: expenses and income, newest first, filtered by
// `?type=expense|income` (absent = All), the URL range/category and the local
// dropdowns. The drawers live in the URL: `?add=expense` (optional `category`,
// `amount`, `currency`, `description` prefill it), `?add=income`, `?edit=<id>`
// (an expense) and `?edit=<id>&kind=income`. The back button closes them,
// links and the PWA shortcut open them, and because data routes stay unmounted
// while the vault is locked, they open after unlock. With a Family held,
// `?add=…&space=personal|family` first switches to that space (then the param
// is dropped), and an `?edit=<id>` of the other space switches to it.
export const Route = createFileRoute('/transactions')({
  validateSearch: validateTransactionsSearch,
  component: Transactions,
})

// The list filter params, removed from the URL when the validator dropped them.
const FILTER_KEYS = ['from', 'to', 'category', 'type', 'kind'] as const

// A list-filter search without undefined keys; the category needs the range.
function listSearch(parts: {
  type?: EntryKind
  from?: string
  to?: string
  category?: string
}): TransactionsSearch {
  const result: TransactionsSearch = {}
  if (parts.from !== undefined && parts.to !== undefined) {
    result.from = parts.from
    result.to = parts.to
    if (parts.category !== undefined) result.category = parts.category
  }
  if (parts.type !== undefined) result.type = parts.type
  return result
}

function Transactions() {
  const search: TransactionsSearch = Route.useSearch()
  const navigate = Route.useNavigate()
  const [pageIndex, setPageIndex] = useState(0)
  const pageSize = 15
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const { t, plural, lang } = useT()
  // No loading gate: amounts fall back to the default main currency.
  const currencySettings = useCurrencySettings().data
  const mainCurrency = currencySettings?.mainCurrency ?? DEFAULT_MAIN_CURRENCY
  const fetchExchangeRates = currencySettings?.fetchExchangeRates ?? true

  const spaceId = useActiveSpace()
  const db = useSpaceDb()
  const { family, isFamily, directory, readOnly, switchTo } = useSpaceSwitch()
  const mover = useMoveRecords()
  const [memberFilter, setMemberFilter] = useState('all')
  // Selection keys are `${kind}:${id}`.
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set())
  // Keys waiting for the move confirm (bulk or one row).
  const [moveKeys, setMoveKeys] = useState<Array<string> | null>(null)
  const [addMenuOpen, setAddMenuOpen] = useState(false)

  // Filters, member filter, selection, page and the add menu reset when the
  // space changes.
  const [shownSpaceId, setShownSpaceId] = useState(spaceId)
  if (shownSpaceId !== spaceId) {
    setShownSpaceId(spaceId)
    setCategoryId(null)
    setMemberFilter('all')
    setSelected(new Set())
    setMoveKeys(null)
    setPageIndex(0)
    setAddMenuOpen(false)
  }

  const categoriesQuery = useQuery({
    queryKey: spaceQueryKey(spaceId, 'categories'),
    queryFn: () => db.getAllCategories(),
  })
  const categories = useMemo(
    () => categoriesQuery.data ?? [],
    [categoriesQuery.data],
  )

  const expensesQuery = useQuery({
    queryKey: spaceQueryKey(spaceId, 'expenses'),
    queryFn: () => db.getAllExpenses(),
  })
  const allExpenses = useMemo(
    () => expensesQuery.data ?? [],
    [expensesQuery.data],
  )

  const incomeCategoriesQuery = useQuery({
    queryKey: spaceQueryKey(spaceId, 'incomeCategories'),
    queryFn: () => db.getAllIncomeCategories(),
  })
  const incomeCategories = useMemo(
    () => incomeCategoriesQuery.data ?? [],
    [incomeCategoriesQuery.data],
  )

  const incomeQuery = useQuery({
    queryKey: spaceQueryKey(spaceId, 'income'),
    queryFn: () => db.getAllIncome(),
  })
  const allIncome = useMemo(() => incomeQuery.data ?? [], [incomeQuery.data])
  // The income drawer gets the entries newest first (its suggestions).
  const sortedIncome = useMemo(
    () => [...allIncome].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [allIncome],
  )

  const isLoading = expensesQuery.isLoading || incomeQuery.isLoading
  const isError = expensesQuery.isError || incomeQuery.isError

  // Never show an empty list for data that failed to load.
  const failedQueries = [
    categoriesQuery,
    expensesQuery,
    incomeCategoriesQuery,
    incomeQuery,
  ].filter((q) => q.isError)
  // Income can't be added without its list and categories (the Income page's
  // rule); expense add stays available, as before.
  const incomeFailed = incomeQuery.isError || incomeCategoriesQuery.isError

  const showMembers = isFamily && directory !== null
  const memberOptions = useMemo(
    () =>
      showMembers
        ? memberFilterOptions(directory, [...allExpenses, ...allIncome])
        : [],
    [showMembers, directory, allExpenses, allIncome],
  )

  // URL filter (`from` + `to`, optional `category`), then the category
  // dropdown, then the member filter; the URL and the dropdown never change
  // each other, except that a dropdown pick sets the type. Ignored while the
  // drawer params are present.
  const urlFilter = useMemo(
    () => transactionsFilter(search),
    [search],
  )
  const searchType = search.type
  const urlCategory = urlFilter?.category
  const urlFrom = urlFilter?.from
  const urlTo = urlFilter?.to
  const urlCategoryKind =
    urlCategory === undefined
      ? null
      : categoryKindOf(urlCategory, categories, incomeCategories)
  // A URL category without a type narrows the list to its own kind; the
  // buttons, chip and summary still follow `type`.
  const effectiveType: EntryKind | undefined = searchType ?? urlCategoryKind ?? undefined

  const urlFilterKey =
    (urlFilter === null
      ? ''
      : `${urlFilter.from}|${urlFilter.to}|${urlFilter.category ?? ''}`) +
    `|${searchType ?? ''}|${effectiveType ?? ''}`
  const [shownFilterKey, setShownFilterKey] = useState(urlFilterKey)
  if (shownFilterKey !== urlFilterKey) {
    setShownFilterKey(urlFilterKey)
    setPageIndex(0)
    setSelected(new Set())
  }

  const merged = useMemo(
    () => mergeEntries(allExpenses, allIncome),
    [allExpenses, allIncome],
  )
  const filtered = useMemo(
    () =>
      filterEntries(merged, {
        type: effectiveType,
        url: urlFilter,
        categoryId,
        memberId: showMembers ? memberFilter : undefined,
      }),
    [merged, effectiveType, urlFilter, categoryId, showMembers, memberFilter],
  )
  const totals = useMemo(
    () => summarizeEntries(filtered, mainCurrency),
    [filtered, mainCurrency],
  )

  const totalCount = filtered.length
  const totalPages = Math.ceil(totalCount / pageSize)
  const currentPageIndex = Math.min(pageIndex, Math.max(totalPages - 1, 0))
  const pageEntries = useMemo(
    () =>
      filtered.slice(
        currentPageIndex * pageSize,
        (currentPageIndex + 1) * pageSize,
      ),
    [filtered, currentPageIndex, pageSize],
  )

  const deleteMutation = useMutation({
    mutationFn: ({ id, createdAt }: { id: string; createdAt: string }) =>
      db.deleteExpense(id, createdAt),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] })
      toast.success(t('toasts.transactionDeleted'))
    },
    onError: (error: unknown) => {
      toast.error(t('toasts.deleteFailedWith', { error: errorMessage(error) }))
    },
  })

  const deleteIncomeMutation = useMutation({
    mutationFn: (id: string) => db.deleteIncome(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['income'] })
      toast.success(t('toasts.incomeDeleted'))
    },
    onError: (error: unknown) => {
      toast.error(t('toasts.deleteFailedWith', { error: errorMessage(error) }))
    },
  })

  const handleDelete = (item: ListEntry) => {
    if (item.kind === 'income') deleteIncomeMutation.mutate(item.entry.id)
    else deleteMutation.mutate({ id: item.entry.id, createdAt: item.entry.createdAt })
  }

  // ── Drawer state from the URL ─────────────────────────────────────────────
  // Every navigate call passes a plain search object (no updater function).
  // A `space` param (Family held) keeps the drawer closed until it's handled.
  const spaceParam = family !== null ? search.space : undefined
  const editKind: EntryKind = search.kind === 'income' ? 'income' : 'expense'
  const drawerMode: 'add' | 'edit' | null =
    search.edit !== undefined
      ? 'edit'
      : search.add !== undefined && spaceParam === undefined
        ? 'add'
        : null
  const drawerKind: EntryKind =
    search.edit !== undefined ? editKind : search.add === 'income' ? 'income' : 'expense'
  const editExpense =
    drawerMode === 'edit' && editKind === 'expense'
      ? allExpenses.find((e) => e.id === search.edit)
      : undefined
  const editIncome =
    drawerMode === 'edit' && editKind === 'income'
      ? allIncome.find((entry) => entry.id === search.edit)
      : undefined
  const drawerInitial = drawerInitialFromSearch(search)
  const drawerOpen =
    drawerMode === 'add' ||
    (drawerKind === 'expense' ? editExpense !== undefined : editIncome !== undefined)

  // An unknown ?edit id: judged only once that kind's list has loaded (so the
  // param survives an unlock), toasted once per kind and id, then dropped.
  const judgedEditRef = useRef<string | null>(null)
  const editId = search.edit
  const editFound =
    editKind === 'expense' ? editExpense !== undefined : editIncome !== undefined
  const editListLoaded =
    editKind === 'expense' ? expensesQuery.isSuccess : incomeQuery.isSuccess
  // With a Family held the other space is searched too: found there, the tab
  // switches to it (keeping ?edit and kind, so the drawer opens there).
  const familyId = family?.id ?? null
  const familyName = family?.name ?? null
  useEffect(() => {
    if (editId === undefined || !editListLoaded || editFound) return
    const judgedKey = `${editKind}:${editId}`
    if (judgedEditRef.current === judgedKey) return
    judgedEditRef.current = judgedKey
    const notFound = () => {
      toast.error(
        t(editKind === 'income' ? 'toasts.incomeNotFound' : 'toasts.transactionNotFound'),
      )
      void navigate({ search: {}, replace: true })
    }
    if (familyId === null || familyName === null) {
      notFound()
      return
    }
    const other = spaceId === familyId ? PERSONAL_SPACE_ID : familyId
    const lookup: Promise<ReadonlyArray<{ id: string }>> =
      editKind === 'income'
        ? queryClient.fetchQuery({
            queryKey: spaceQueryKey(other, 'income'),
            queryFn: () => dbFor(other).getAllIncome(),
          })
        : queryClient.fetchQuery({
            queryKey: spaceQueryKey(other, 'expenses'),
            queryFn: () => dbFor(other).getAllExpenses(),
          })
    lookup
      .then((list) => {
        if (judgedEditRef.current !== judgedKey) return
        if (!list.some((e) => e.id === editId)) {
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
    editKind,
    editFound,
    editListLoaded,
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
  const handledSearchRef = useRef<TransactionsSearch | null>(null)
  useEffect(() => {
    if (spaceParam === undefined || familyId === null) return
    if (handledSearchRef.current === search) return
    handledSearchRef.current = search
    const target = spaceParam === 'family' ? familyId : PERSONAL_SPACE_ID
    if (target !== spaceId) switchTo(target)
    const rest: TransactionsSearch = { ...search }
    delete rest.space
    void navigate({ search: rest, replace: true })
  }, [spaceParam, familyId, spaceId, search, switchTo, navigate])

  // Once both category lists have loaded, a URL category is dropped (the range
  // and type stay) when neither list has it, or when it is of the other kind
  // than `type`.
  const categoriesReady =
    categoriesQuery.isSuccess && incomeCategoriesQuery.isSuccess
  const categoryConflict =
    urlCategory !== undefined &&
    searchType !== undefined &&
    !(searchType === 'expense' ? categories : incomeCategories).some(
      (c) => c.id === urlCategory,
    )
  const dropUrlCategory =
    categoriesReady &&
    urlCategory !== undefined &&
    (urlCategoryKind === null || categoryConflict)
  useEffect(() => {
    if (!dropUrlCategory || urlFrom === undefined || urlTo === undefined) return
    void navigate({
      search: listSearch({ from: urlFrom, to: urlTo, type: searchType }),
      replace: true,
    })
  }, [dropUrlCategory, urlFrom, urlTo, searchType, navigate])

  // TanStack doesn't rewrite the URL after validateSearch: lone or invalid
  // filter params leave the address bar (never while a drawer param is set).
  const drawerParam = search.add !== undefined || search.edit !== undefined
  useEffect(() => {
    if (drawerParam || typeof window === 'undefined') return
    if (hasDroppedParams(window.location.search, search, FILTER_KEYS)) {
      void navigate({ search, replace: true })
    }
  }, [drawerParam, search, navigate])

  const clearUrlFilter = () => {
    void navigate({ search: {}, replace: true })
  }

  const filterChipText = (() => {
    if (drawerParam || (urlFilter === null && searchType === undefined)) return null
    const parts: Array<string> = []
    if (searchType !== undefined) {
      parts.push(
        searchType === 'income'
          ? t('transactions.chipType.income')
          : t('transactions.chipType.expense'),
      )
    }
    if (urlFilter !== null) {
      const category =
        urlCategory === undefined
          ? undefined
          : (categories.find((c) => c.id === urlCategory) ??
            incomeCategories.find((c) => c.id === urlCategory))
      if (category !== undefined) parts.push(category.name)
      parts.push(
        formatPeriodLabel({ from: urlFilter.from, to: urlFilter.to }, todayIso(), lang),
      )
    }
    return parts.join(' · ')
  })()

  const resetListState = () => {
    setPageIndex(0)
    setSelected(new Set())
  }

  // ── Type filter ───────────────────────────────────────────────────────────
  // A type change keeps the range, and the URL category only when it is of
  // the new kind (All keeps it); a dropdown pick of the other kind is reset.
  const handleTypeChange = (next: EntryKind | undefined) => {
    if (next === searchType) return
    const keepCategory =
      urlCategory !== undefined && (next === undefined || urlCategoryKind === next)
    void navigate({
      search: listSearch({
        from: urlFrom,
        to: urlTo,
        category: keepCategory ? urlCategory : undefined,
        type: next,
      }),
      replace: true,
    })
    if (
      next !== undefined &&
      categoryId !== null &&
      categoryKindOf(categoryId, categories, incomeCategories) !== next
    ) {
      setCategoryId(null)
    }
    setAddMenuOpen(false)
    resetListState()
  }

  // ── Add ───────────────────────────────────────────────────────────────────
  // With a type the buttons open that drawer; with All they toggle a small
  // menu (Expense / Income), rendered once and shared by the button and FAB.
  const addMenuRef = useRef<HTMLDivElement | null>(null)
  const addButtonRef = useRef<HTMLButtonElement | null>(null)
  const addFabRef = useRef<HTMLButtonElement | null>(null)
  const incomeAddDisabled = readOnly || incomeFailed
  const addDisabled = searchType === 'income' ? incomeAddDisabled : readOnly
  const menuMode = searchType === undefined

  const openAddDrawer = (kind: EntryKind) => {
    setAddMenuOpen(false)
    void navigate({ search: { add: kind } })
  }

  const openAdd = () => {
    if (addDisabled) return
    if (searchType !== undefined) {
      openAddDrawer(searchType)
      return
    }
    setAddMenuOpen((open) => !open)
  }

  const addMenuVisible = addMenuOpen && menuMode && !readOnly
  useEffect(() => {
    if (!addMenuVisible) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAddMenuOpen(false)
    }
    const onPointerDown = (event: Event) => {
      const target = event.target
      if (!(target instanceof Node)) return
      for (const ref of [addMenuRef, addButtonRef, addFabRef]) {
        if (ref.current?.contains(target)) return
      }
      setAddMenuOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [addMenuVisible])

  const addTriggerProps = menuMode
    ? {
        'aria-expanded': addMenuVisible,
        'aria-controls': 'transactions-add-menu',
      }
    : {}

  const openEdit = (item: ListEntry) => {
    void navigate({
      search:
        item.kind === 'income'
          ? { edit: item.entry.id, kind: 'income' }
          : { edit: item.entry.id },
    })
  }

  const handleDrawerOpenChange = (open: boolean) => {
    if (open) return
    // A record deleted from its own drawer must not toast "not found".
    if (search.edit !== undefined) judgedEditRef.current = `${editKind}:${search.edit}`
    void navigate({ search: {}, replace: true })
  }

  // A pick also sets `type` to the category's kind when it differs (with the
  // same category rule as a type change); the dropdown keeps the pick.
  const handleCategoryFilterChange = (value: string) => {
    const nextId = value === 'all' ? null : value
    setCategoryId(nextId)
    resetListState()
    if (nextId === null) return
    const kind = categoryKindOf(nextId, categories, incomeCategories)
    if (kind === null || kind === searchType) return
    const keepCategory = urlCategory !== undefined && urlCategoryKind === kind
    void navigate({
      search: listSearch({
        from: urlFrom,
        to: urlTo,
        category: keepCategory ? urlCategory : undefined,
        type: kind,
      }),
      replace: true,
    })
  }

  const handleMemberFilterChange = (value: string) => {
    setMemberFilter(value)
    resetListState()
  }

  const handlePageChange = (next: number) => {
    setPageIndex(next)
    setSelected(new Set())
  }

  // ── Move between spaces (a Family is held) ────────────────────────────────
  const canMove = mover.direction !== null
  const moveLabel =
    mover.direction === 'to-personal' ? t('move.toPersonal') : t('move.toFamily')

  const toggleSelected = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  // Select all on this page, or clear the page when it's all selected.
  const toggleAllOnPage = () => {
    setSelected((prev) => {
      const pageKeys = pageEntries.map(selectionKey)
      const next = new Set(prev)
      if (pageKeys.every((key) => next.has(key))) pageKeys.forEach((key) => next.delete(key))
      else pageKeys.forEach((key) => next.add(key))
      return next
    })
  }

  // One confirm, then one moveRecords call per kind (expenses first). A first
  // failure keeps everything selected; a later one keeps the unmoved keys.
  const confirmMove = async () => {
    if (moveKeys === null) return
    const ids = splitSelectionKeys(moveKeys)
    const result = await mover.moveGroups([
      { type: 'expense', ids: ids.expense },
      { type: 'income', ids: ids.income },
    ])
    if (result === null) return
    if (result.failed === null) {
      setMoveKeys(null)
      setSelected(new Set())
      return
    }
    if (result.done.length === 0) return
    const doneKinds = new Set<string>(result.done)
    const moved = new Set(
      moveKeys.filter((key) => doneKinds.has(key.slice(0, key.indexOf(':')))),
    )
    setMoveKeys(null)
    setSelected((prev) => new Set([...prev].filter((key) => !moved.has(key))))
  }

  const showSummary = !isLoading && failedQueries.length === 0 && filtered.length > 0

  return (
    <PageShell>
      <PageContainer
        data-testid="transactions-page"
        className="py-4 md:py-8 min-h-screen animate-in fade-in duration-500"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8">
          <div className="space-y-1">
            <h2 className="text-3xl font-bold tracking-tight text-foreground">
              {t('transactions.title')}
            </h2>
            <p className="text-muted-foreground">{t('transactions.subtitle')}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <TransactionsTypeFilter value={searchType} onChange={handleTypeChange} />
            {failedQueries.length === 0 &&
              (searchType === undefined ? (
                <CategoryFilter
                  groups={[
                    {
                      kind: 'expense',
                      label: t('transactions.filterGroups.expense'),
                      categories,
                    },
                    {
                      kind: 'income',
                      label: t('transactions.filterGroups.income'),
                      categories: incomeCategories,
                    },
                  ]}
                  value={categoryId}
                  onChange={handleCategoryFilterChange}
                />
              ) : (
                <CategoryFilter
                  categories={searchType === 'income' ? incomeCategories : categories}
                  value={categoryId}
                  onChange={handleCategoryFilterChange}
                />
              ))}
            {failedQueries.length === 0 && showMembers && (
              <MemberFilter
                value={memberFilter}
                onChange={handleMemberFilterChange}
                options={memberOptions}
              />
            )}
            <div className="relative">
              <Button
                ref={addButtonRef}
                type="button"
                data-testid="transactions-add-btn"
                onClick={openAdd}
                disabled={addDisabled}
                className="min-h-11 sm:min-h-9"
                {...addTriggerProps}
              >
                <Plus />
                {t('drawer.addTitle')}
              </Button>
              {addMenuVisible && (
                <div
                  ref={addMenuRef}
                  id="transactions-add-menu"
                  data-testid="transactions-add-menu"
                  role="group"
                  aria-label={t('transactions.addMenu.label')}
                  className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 flex min-w-40 flex-col gap-1 rounded-md border bg-popover p-1 text-popover-foreground shadow-md sm:absolute sm:top-full sm:right-0 sm:bottom-auto sm:mt-2"
                >
                  <Button
                    type="button"
                    variant="ghost"
                    data-testid="transactions-add-expense"
                    disabled={readOnly}
                    onClick={() => openAddDrawer('expense')}
                    className="min-h-11 justify-start sm:min-h-9"
                  >
                    {t('transactions.addMenu.expense')}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    data-testid="transactions-add-income"
                    disabled={incomeAddDisabled}
                    onClick={() => openAddDrawer('income')}
                    className="min-h-11 justify-start sm:min-h-9"
                  >
                    {t('transactions.addMenu.income')}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>

        {filterChipText !== null && (
          <div className="mb-4 flex">
            <span
              data-testid="transactions-filter-chip"
              className="inline-flex max-w-full items-center gap-1 rounded-full border bg-muted py-1 pr-1 pl-3 text-sm"
            >
              <span className="min-w-0 break-words">{filterChipText}</span>
              <button
                type="button"
                data-testid="transactions-filter-clear"
                aria-label={t('transactions.clearFilter')}
                onClick={clearUrlFilter}
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-background hover:text-foreground"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </span>
          </div>
        )}

        {showSummary && (
          <TransactionsSummary
            type={searchType}
            totals={totals}
            mainCurrency={mainCurrency}
            fetchExchangeRates={fetchExchangeRates}
          />
        )}

        {failedQueries.length > 0 ? (
          <QueryErrorState
            onRetry={() => failedQueries.forEach((q) => void q.refetch())}
          />
        ) : (
          <Card className="overflow-hidden border shadow-sm">
            {canMove && selected.size > 0 && (
              <div
                data-testid="transactions-bulk-bar"
                className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/40 px-4 py-2"
              >
                <span className="text-sm font-medium">
                  {plural('move.selected', selected.size)}
                </span>
                <Button
                  type="button"
                  size="sm"
                  data-testid="transactions-bulk-move"
                  disabled={mover.disabled || mover.isPending}
                  onClick={() => setMoveKeys(Array.from(selected))}
                  className="min-h-11 sm:min-h-8"
                >
                  <ArrowRightLeft />
                  {moveLabel}
                </Button>
              </div>
            )}
            <EntriesTable
              entries={pageEntries}
              type={searchType}
              isLoading={isLoading}
              isError={isError}
              isDeleting={deleteMutation.isPending || deleteIncomeMutation.isPending}
              mainCurrency={mainCurrency}
              onEdit={openEdit}
              onDelete={handleDelete}
              readOnly={readOnly}
              {...(showMembers ? { members: directory } : {})}
              {...(canMove
                ? {
                    selection: {
                      selected,
                      onToggle: toggleSelected,
                      onToggleAll: toggleAllOnPage,
                    },
                    onMove: (item: ListEntry) => setMoveKeys([selectionKey(item)]),
                    moveLabel,
                    moveDisabled: mover.disabled || mover.isPending,
                  }
                : {})}
            />

            {!isLoading && !isError && pageEntries.length > 0 && (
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
        ref={addFabRef}
        type="button"
        size="icon"
        data-testid="transactions-add-fab"
        aria-label={t('drawer.addTitle')}
        onClick={openAdd}
        disabled={addDisabled}
        {...addTriggerProps}
        className="fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 h-14 w-14 rounded-full shadow-lg sm:hidden"
      >
        <Plus className="size-6" />
      </Button>

      {drawerMode !== null && drawerKind === 'expense' && (
        <ExpenseDrawer
          key={
            drawerMode === 'edit'
              ? `edit-${search.edit ?? ''}`
              : `add-${JSON.stringify(drawerInitial)}`
          }
          mode={drawerMode}
          expense={editExpense}
          open={drawerOpen}
          onOpenChange={handleDrawerOpenChange}
          initial={drawerMode === 'add' ? drawerInitial : undefined}
          categories={categories}
          mainCurrency={mainCurrency}
          entries={allExpenses}
        />
      )}

      {drawerMode !== null &&
        drawerKind === 'income' &&
        incomeCategoriesQuery.isSuccess &&
        failedQueries.length === 0 && (
          <IncomeDrawer
            key={drawerMode === 'edit' ? `edit-${search.edit ?? ''}` : 'add'}
            mode={drawerMode}
            entry={editIncome}
            open={drawerOpen}
            onOpenChange={handleDrawerOpenChange}
            categories={incomeCategories}
            mainCurrency={mainCurrency}
            entries={sortedIncome}
          />
        )}

      {mover.direction !== null && family !== null && (
        <MoveConfirmDialog
          open={moveKeys !== null}
          onOpenChange={(open) => {
            if (!open && !mover.isPending) setMoveKeys(null)
          }}
          count={moveKeys?.length ?? 0}
          direction={mover.direction}
          familyName={family.name}
          pending={mover.isPending}
          onConfirm={() => void confirmMove()}
        />
      )}
    </PageShell>
  )
}
