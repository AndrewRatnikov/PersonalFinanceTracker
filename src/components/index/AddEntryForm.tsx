import { useEffect, useId, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import dayjs from 'dayjs'
import { CalendarDays, Plus } from 'lucide-react'
import { toast } from 'sonner'
import type * as React from 'react'

import type { Category, Currency } from '@/lib/domain'
import type { ExpenseDrawerInitial } from '@/lib/expenseDraft'
import type { DescriptionSuggestion, SuggestionEntry } from '@/lib/suggestions'
import { useT } from '@/i18n'
import { errorMessage, validationMessage } from '@/i18n/errors'
import { formatAmount, formatNumericDate } from '@/i18n/format'
import { currencyForCategory } from '@/lib/categoryCurrency'
import { createdAtForDate } from '@/lib/expenseDraft'
import { createExpenseSchema, createIncomeSchema } from '@/lib/schemas'
import { useSpaceDb } from '@/lib/spaces/react'
import { useSpaceSwitch } from '@/lib/spaces/switcher'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { CurrencyPicker } from '@/components/CurrencyPicker'
import { DescriptionSuggestInput } from '@/components/DescriptionSuggestInput'
import { CategoryListbox } from '@/components/index/CategoryListbox'

export type EntryKind = 'expense' | 'income'

interface AddEntryFormProps {
  kind: EntryKind
  variant: 'sheet' | 'card'
  /** Expense or income categories, matching `kind`. */
  categories: Array<Category>
  mainCurrency: Currency
  /** Expenses (expense) or income (income) for the description suggestions. */
  entries: ReadonlyArray<SuggestionEntry>
  /** Prefill from a Repeat last chip. */
  initial?: ExpenseDrawerInitial
  /** After a successful save. */
  onSaved?: () => void
  /** The card focuses Amount on request. */
  amountRef?: React.Ref<HTMLInputElement>
}

interface SaveInput {
  kind: EntryKind
  data: {
    amount: number
    currency: Currency
    categoryId: string
    description?: string
    createdAt?: string
  }
}

const LABEL_CLASS =
  'text-xs font-medium text-muted-foreground uppercase tracking-wider'

function assignRef<T>(ref: React.Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value)
  else if (ref) ref.current = value
}

// The Home add form, for both kinds and both hosts: the phone bottom sheet
// (collapsed description and date rows, dated by the picked day) and the
// desktop card (description always shown, dated at save time).
export function AddEntryForm({
  kind,
  variant,
  categories,
  mainCurrency,
  entries,
  initial,
  onSaved,
  amountRef,
}: AddEntryFormProps) {
  const { t } = useT()
  const queryClient = useQueryClient()
  const db = useSpaceDb()
  const { isFamily, family, readOnly } = useSpaceSwitch()
  const ids = useId()
  const isSheet = variant === 'sheet'

  const [amount, setAmount] = useState(initial?.amount ?? '')
  const [categoryState, setCategoryId] = useState(
    initial?.categoryId &&
      categories.some((c) => c.id === initial.categoryId)
      ? initial.categoryId
      : (categories[0]?.id ?? ''),
  )
  // Set by any category pick, even the same one: a suggestion pick then keeps
  // the user's category.
  const [categoryTouched, setCategoryTouched] = useState(false)
  // A tapped (or prefilled) currency wins; else a suggestion's currency
  // (until the category changes); else the category default.
  const [chosenCurrency, setChosenCurrency] = useState<Currency | null>(
    initial?.currency ?? null,
  )
  const [suggestedCurrency, setSuggestedCurrency] = useState<Currency | null>(
    null,
  )
  const [description, setDescription] = useState(initial?.description ?? '')
  const [descriptionOpen, setDescriptionOpen] = useState(
    !isSheet || Boolean(initial?.description),
  )
  const [focusDescription, setFocusDescription] = useState(false)
  const today = dayjs().format('YYYY-MM-DD')
  const [date, setDate] = useState(today)
  const [dateOpen, setDateOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const descriptionRef = useRef<HTMLInputElement>(null)

  // Kind change on the same instance (card tabs): the amount stays, the
  // category starts over from the new list, a suggested currency goes.
  const [shownKind, setShownKind] = useState(kind)
  if (shownKind !== kind) {
    setShownKind(kind)
    setCategoryId(categories[0]?.id ?? '')
    setCategoryTouched(false)
    setSuggestedCurrency(null)
  }

  // A category that is no longer in the list falls back to the first one.
  const categoryId = categories.some((c) => c.id === categoryState)
    ? categoryState
    : (categories[0]?.id ?? '')
  const selectedCategory = categories.find((c) => c.id === categoryId)
  const currency =
    chosenCurrency ??
    suggestedCurrency ??
    currencyForCategory(selectedCategory, mainCurrency)

  useEffect(() => {
    if (focusDescription) {
      descriptionRef.current?.focus()
      setFocusDescription(false)
    }
  }, [focusDescription])

  const mutation = useMutation({
    mutationFn: ({ kind: k, data }: SaveInput) =>
      k === 'expense' ? db.addExpense(data) : db.addIncome(data),
    onSuccess: (_saved, { kind: k }) => {
      if (k === 'expense') {
        void queryClient.invalidateQueries({ queryKey: ['expenses'] })
        toast.success(t('toasts.expenseSaved'))
      } else {
        void queryClient.invalidateQueries({ queryKey: ['income'] })
        toast.success(t('toasts.incomeSaved'))
      }
      void queryClient.invalidateQueries({ queryKey: ['analytics'] })
      setErrors({})
      if (!isSheet) {
        setAmount('')
        setDescription('')
      }
      onSaved?.()
    },
    onError: (error: unknown, { kind: k }) => {
      if (k === 'expense') toast.error(t('toasts.expenseSaveFailed'))
      else
        toast.error(t('toasts.incomeSaveFailed', { error: errorMessage(error) }))
    },
  })

  const dateInvalid = isSheet && (date === '' || date > today)
  const canSave =
    !mutation.isPending &&
    Number(amount) > 0 &&
    categoryId !== '' &&
    !readOnly &&
    !dateInvalid

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSave) return
    setErrors({})
    const fields = {
      amount: Number(amount),
      currency,
      categoryId,
      description: description.trim() || undefined,
    }
    const result =
      kind === 'expense'
        ? createExpenseSchema.safeParse(fields)
        : createIncomeSchema.safeParse(fields)
    if (!result.success) {
      const fieldErrors: Record<string, string> = {}
      for (const issue of result.error.issues) {
        const key = issue.path[0] as string
        if (!fieldErrors[key]) fieldErrors[key] = issue.message
      }
      setErrors(fieldErrors)
      return
    }
    const data: SaveInput['data'] = { ...result.data }
    if (data.description === undefined) delete data.description
    // The sheet dates an earlier day at the current time of day; today (and
    // every card entry) is stamped by the store at save time.
    const createdAt = isSheet ? createdAtForDate(date, today) : undefined
    if (createdAt !== undefined) data.createdAt = createdAt
    mutation.mutate({ kind, data })
  }

  const handleCategoryChange = (id: string) => {
    setCategoryId(id)
    setCategoryTouched(true)
    setSuggestedCurrency(null)
  }

  const handlePick = (
    s: DescriptionSuggestion,
    { withAmount }: { withAmount: boolean },
  ) => {
    if (!categoryTouched && categories.some((c) => c.id === s.categoryId)) {
      setCategoryId(s.categoryId)
    }
    if (chosenCurrency === null) setSuggestedCurrency(s.currency)
    if (withAmount) setAmount(String(s.amount))
  }

  const cue =
    isFamily && family !== null ? (
      <p
        data-testid="add-entry-space-cue"
        className="text-sm font-medium text-primary"
      >
        {t('space.adding', { name: family.name })}
      </p>
    ) : null

  if (categories.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        {cue}
        {kind === 'expense' ? (
          <p
            data-testid="add-entry-no-categories"
            className="rounded-md border border-dashed px-4 py-6 text-center text-sm text-muted-foreground"
          >
            {t('dashboard.quickAdd.noCategories')}
          </p>
        ) : (
          <Link
            to="/settings"
            search={{ tab: 'categories' }}
            data-testid="add-entry-no-income-categories"
            className="block text-sm text-primary underline underline-offset-4"
          >
            {t('income.noCategoriesLink')}
          </Link>
        )}
      </div>
    )
  }

  const amountId = `${ids}-amount`
  const categoryLabelId = `${ids}-category-label`
  const descriptionId = `${ids}-description`
  const dateId = `${ids}-date`
  const busy = mutation.isPending

  return (
    <form
      data-testid="add-entry-form"
      onSubmit={handleSubmit}
      className="flex flex-col gap-4"
    >
      {cue}

      <div className="space-y-2">
        <Label htmlFor={amountId} className={LABEL_CLASS}>
          {t('common.amount')}
        </Label>
        <div
          className={cn(
            'flex h-12 items-center overflow-hidden rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring',
            errors.amount ? 'border-destructive' : 'border-input',
          )}
        >
          <input
            id={amountId}
            ref={(el) => assignRef(amountRef, el)}
            data-testid="add-entry-amount"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={formatAmount(0)}
            autoFocus={isSheet}
            disabled={busy}
            className="h-full flex-1 bg-transparent px-3 text-2xl font-bold outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
        </div>
        {errors.amount && (
          <p className="text-xs text-destructive">
            {validationMessage(errors.amount)}
          </p>
        )}
        <CurrencyPicker
          testIdPrefix="add-entry"
          value={currency}
          onChange={setChosenCurrency}
          disabled={busy}
        />
      </div>

      <div className="space-y-2">
        <Label id={categoryLabelId} className={LABEL_CLASS}>
          {t('common.category')}
        </Label>
        <CategoryListbox
          testIdPrefix="add-entry"
          categories={categories}
          value={categoryId}
          onChange={handleCategoryChange}
          aria-labelledby={categoryLabelId}
          disabled={busy}
        />
        {errors.categoryId && (
          <p className="text-xs text-destructive">
            {validationMessage(errors.categoryId)}
          </p>
        )}
      </div>

      {descriptionOpen ? (
        <div className="space-y-2">
          <Label htmlFor={descriptionId} className={LABEL_CLASS}>
            {t('common.description')}{' '}
            <span className="font-normal normal-case opacity-50">
              {t('common.optional')}
            </span>
          </Label>
          <DescriptionSuggestInput
            id={descriptionId}
            testIdPrefix="add-entry"
            value={description}
            onChange={setDescription}
            entries={entries}
            categoryId={categoryId || undefined}
            onPick={handlePick}
            placeholder={t('dashboard.quickAdd.descriptionPlaceholder')}
            maxLength={120}
            disabled={busy}
            inputRef={descriptionRef}
          />
        </div>
      ) : (
        <button
          type="button"
          data-testid="add-entry-description-toggle"
          onClick={() => {
            setDescriptionOpen(true)
            setFocusDescription(true)
          }}
          className="flex min-h-11 w-full items-center gap-2 rounded-md border border-dashed border-input px-3 text-left text-sm text-muted-foreground hover:bg-accent"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('dashboard.addDescription')}</span>
        </button>
      )}

      {isSheet && (
        <div className="space-y-2">
          <button
            type="button"
            data-testid="add-entry-date-toggle"
            aria-expanded={dateOpen}
            aria-controls={dateOpen ? dateId : undefined}
            onClick={() => setDateOpen((open) => !open)}
            className="flex min-h-11 w-full items-center gap-2 rounded-md border border-input px-3 text-left text-sm hover:bg-accent"
          >
            <CalendarDays
              className="h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="text-muted-foreground">{t('common.date')}</span>
            <span
              data-testid="add-entry-date-value"
              className="ml-auto font-medium tabular-nums"
            >
              {date ? formatNumericDate(date) : ''}
            </span>
          </button>
          {dateOpen && (
            <input
              id={dateId}
              data-testid="add-entry-date"
              type="date"
              max={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              aria-label={t('common.date')}
              aria-invalid={dateInvalid || undefined}
              disabled={busy}
              className={cn(
                // 16 px on phones: iOS zooms the page into a smaller field.
                'h-11 w-full rounded-md border bg-background px-3 text-base sm:text-sm',
                dateInvalid ? 'border-destructive' : 'border-input',
              )}
            />
          )}
        </div>
      )}

      <Button
        type="submit"
        data-testid="add-entry-save"
        disabled={!canSave}
        className="mt-1 h-12 w-full text-base font-bold"
      >
        {busy
          ? t('common.saving')
          : kind === 'expense'
            ? t('dashboard.quickAdd.save')
            : t('income.save')}
      </Button>
    </form>
  )
}
