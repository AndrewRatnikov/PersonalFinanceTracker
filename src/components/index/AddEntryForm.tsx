import { useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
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
import { useScrollAboveKeyboard } from '@/lib/keyboardScroll'
import { createExpenseSchema, createIncomeSchema } from '@/lib/schemas'
import { useSpaceDb } from '@/lib/spaces/react'
import { useSpaceSwitch } from '@/lib/spaces/switcher'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { CurrencyPicker } from '@/components/CurrencyPicker'
import { DescriptionSuggestInput } from '@/components/DescriptionSuggestInput'
import { CategoryListbox } from '@/components/index/CategoryListbox'
import { CurrencyPill } from '@/components/index/CurrencyPill'

export type EntryKind = 'expense' | 'income'

/** Which fields the Home add card shows: below 1024 px or from 1024 px. */
export type AddEntryLayout = 'phone' | 'desktop'

interface AddEntryFormProps {
  kind: EntryKind
  variant: AddEntryLayout
  /** Expense or income categories, matching `kind`. */
  categories: Array<Category>
  mainCurrency: Currency
  /** Expenses (expense) or income (income) for the description suggestions. */
  entries: ReadonlyArray<SuggestionEntry>
  /** Prefill from a Repeat last chip. */
  initial?: ExpenseDrawerInitial
  /** After a successful save. */
  onSaved?: () => void
  /** The card focuses Amount inside a user gesture. */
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

// The Home add form inside AddEntryCard, for both kinds and both layouts: the
// phone (currency pill inside Amount, collapsed description and date rows,
// dated by the picked day) and the desktop (CurrencyPicker row, description
// always shown, dated at save time). Nothing is focused on mount: a focus that
// must raise the phone keyboard runs inside the user's own event handler. On
// the phone the focused Amount or Description is kept above the keyboard
// together with Save (useScrollAboveKeyboard).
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
  const isPhone = variant === 'phone'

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
    !isPhone || Boolean(initial?.description),
  )
  const today = dayjs().format('YYYY-MM-DD')
  const [date, setDate] = useState(today)
  const [dateOpen, setDateOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const descriptionRef = useRef<HTMLInputElement>(null)
  const amountInputRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const saveRef = useRef<HTMLButtonElement>(null)
  // The Amount or Description input while it has focus (phone keyboard scroll).
  const [focusedField, setFocusedField] = useState<HTMLElement | null>(null)
  useScrollAboveKeyboard(isPhone ? focusedField : null, saveRef)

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

  const [submitting, setSubmitting] = useState(false)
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
      // Kind, category, a tapped currency and the date stay for the next
      // entry; a currency that only came from a suggestion goes with the
      // cleared description. Rendered at once so the fields are enabled
      // again before the blur below (a disabled field can't be blurred).
      flushSync(() => {
        setSubmitting(false)
        setErrors({})
        setAmount('')
        setDescription('')
        setSuggestedCurrency(null)
        if (isPhone) setDescriptionOpen(false)
      })
      if (isPhone) {
        // Close the on-screen keyboard: blur the focused field of this form.
        const active = document.activeElement
        if (active instanceof HTMLElement && formRef.current?.contains(active)) {
          active.blur()
        }
      }
      onSaved?.()
    },
    onError: (error: unknown, { kind: k }) => {
      setSubmitting(false)
      if (k === 'expense') toast.error(t('toasts.expenseSaveFailed'))
      else
        toast.error(t('toasts.incomeSaveFailed', { error: errorMessage(error) }))
    },
  })

  const dateInvalid = isPhone && (date === '' || date > today)
  const canSave =
    !submitting &&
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
    // The phone dates an earlier day at the current time of day; today (and
    // every desktop entry) is stamped by the store at save time.
    const createdAt = isPhone ? createdAtForDate(date, today) : undefined
    if (createdAt !== undefined) data.createdAt = createdAt
    setSubmitting(true)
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
  // Our own flag, not mutation.isPending: it clears in the same render as
  // the reset after a save, so the fields are enabled before the blur.
  const busy = submitting
  const locked = busy || readOnly

  const handleFocus = (e: React.FocusEvent<HTMLFormElement>) => {
    // The focused element inside the form (React types it as the form).
    const target: EventTarget = e.target
    const fields = [amountInputRef.current, descriptionRef.current]
    setFocusedField(fields.find((el) => el !== null && el === target) ?? null)
  }

  const handleBlur = (e: React.FocusEvent<HTMLFormElement>) => {
    const next = e.relatedTarget
    if (!(next instanceof Node) || !formRef.current?.contains(next)) {
      setFocusedField(null)
    }
  }

  return (
    <form
      ref={formRef}
      data-testid="add-entry-form"
      onSubmit={handleSubmit}
      onFocus={handleFocus}
      onBlur={handleBlur}
      className="flex flex-col gap-4"
    >
      {cue}

      <div className="space-y-2">
        <Label htmlFor={amountId} className={LABEL_CLASS}>
          {t('common.amount')}
        </Label>
        <div
          className={cn(
            'flex h-12 items-center rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring',
            // The phone's currency list opens below the pill and must not be
            // clipped by the frame.
            isPhone ? 'relative' : 'overflow-hidden',
            errors.amount ? 'border-destructive' : 'border-input',
          )}
        >
          <input
            id={amountId}
            ref={(el) => {
              amountInputRef.current = el
              assignRef(amountRef, el)
            }}
            data-testid="add-entry-amount"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={formatAmount(0)}
            disabled={locked}
            className="h-full min-w-0 flex-1 bg-transparent px-3 text-2xl font-bold outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          {isPhone && (
            <CurrencyPill
              testIdPrefix="add-entry"
              value={currency}
              onChange={setChosenCurrency}
              disabled={locked}
            />
          )}
        </div>
        {errors.amount && (
          <p className="text-xs text-destructive">
            {validationMessage(errors.amount)}
          </p>
        )}
        {!isPhone && (
          <CurrencyPicker
            testIdPrefix="add-entry"
            value={currency}
            onChange={setChosenCurrency}
            disabled={locked}
          />
        )}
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
          disabled={locked}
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
            disabled={locked}
            inputRef={descriptionRef}
          />
        </div>
      ) : (
        <button
          type="button"
          data-testid="add-entry-description-toggle"
          disabled={locked}
          onClick={() => {
            // Mount the input first, then focus it inside this tap: iOS only
            // raises the keyboard for a focus() during a user gesture.
            flushSync(() => setDescriptionOpen(true))
            descriptionRef.current?.focus()
          }}
          className="flex min-h-11 w-full items-center gap-2 rounded-md border border-dashed border-input px-3 text-left text-sm text-muted-foreground hover:bg-accent disabled:opacity-50"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('dashboard.addDescription')}</span>
        </button>
      )}

      {isPhone && (
        <div className="space-y-2">
          <button
            type="button"
            data-testid="add-entry-date-toggle"
            disabled={locked}
            aria-expanded={dateOpen}
            aria-controls={dateOpen ? dateId : undefined}
            onClick={() => setDateOpen((open) => !open)}
            className="flex min-h-11 w-full items-center gap-2 rounded-md border border-input px-3 text-left text-sm hover:bg-accent disabled:opacity-50"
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
              disabled={locked}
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
        ref={saveRef}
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
