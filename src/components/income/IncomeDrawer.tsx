import { useRef, useState, useSyncExternalStore } from 'react'
import dayjs from 'dayjs'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { toast } from 'sonner'
import type * as React from 'react'

import type {
  Category,
  CreateIncomeInput,
  Currency,
  IncomeEntry,
  QuickRepeat,
  UpdateIncomeInput,
} from '@/lib/domain'
import type { DescriptionSuggestion } from '@/lib/suggestions'
import type { MessageKey } from '@/i18n'
import { useT } from '@/i18n'
import { errorMessage, validationMessage } from '@/i18n/errors'
import { formatAmount } from '@/i18n/format'
import { currencyForCategory } from '@/lib/categoryCurrency'
import {
  buildCreatedAt,
  createdAtForDate,
  parseDraftAmount,
} from '@/lib/expenseDraft'
import { createIncomeSchema } from '@/lib/schemas'
import { useSpaceDb } from '@/lib/spaces/react'
import { useSpaceSwitch } from '@/lib/spaces/switcher'
import { cn } from '@/lib/utils'
import { CurrencyPicker } from '@/components/CurrencyPicker'
import { DescriptionSuggestInput } from '@/components/DescriptionSuggestInput'
import { PaidBySelect } from '@/components/members/PaidBySelect'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'

export interface IncomeDrawerProps {
  mode: 'add' | 'edit'
  /** The entry being edited (edit mode). */
  entry?: IncomeEntry
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Income categories. */
  categories: Array<Category>
  mainCurrency: Currency
  /** Income entries the description suggestions are computed from. */
  entries: ReadonlyArray<IncomeEntry>
}

// ── Layout: bottom sheet below `sm`, right sheet from `sm` up ────────────────

const SM_QUERY = '(min-width: 640px)'

function hasMatchMedia(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
}

function subscribeSm(onChange: () => void): () => void {
  if (!hasMatchMedia()) return () => {}
  const mql = window.matchMedia(SM_QUERY)
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }
  // Safari < 14.
  mql.addListener(onChange)
  return () => mql.removeListener(onChange)
}

function getSmSnapshot(): boolean {
  return hasMatchMedia() && window.matchMedia(SM_QUERY).matches
}

function getSmServerSnapshot(): boolean {
  return false
}

function useIsSm(): boolean {
  return useSyncExternalStore(subscribeSm, getSmSnapshot, getSmServerSnapshot)
}

// An open suggestion list owns Escape: it closes the list, not the drawer.
function isOpenCombobox(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    target.getAttribute('role') === 'combobox' &&
    target.getAttribute('aria-expanded') === 'true'
  )
}

/**
 * One drawer for adding and editing an income entry. It looks like the
 * expense drawer: amount, currency, category, date and description (no
 * expense-only extras). The form state lives in an inner component inside
 * SheetContent, so it starts fresh each time the drawer opens.
 */
export function IncomeDrawer(props: IncomeDrawerProps) {
  const { mode, open, onOpenChange } = props
  const isSm = useIsSm()
  const amountRef = useRef<HTMLInputElement>(null)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isSm ? 'right' : 'bottom'}
        data-testid="income-drawer"
        data-mode={mode}
        className={cn(
          'gap-0 p-0',
          'data-[side=bottom]:max-h-[90dvh] data-[side=bottom]:rounded-t-xl',
          'data-[side=right]:w-full data-[side=right]:sm:max-w-md',
        )}
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          amountRef.current?.focus()
        }}
        onEscapeKeyDown={(e) => {
          if (isOpenCombobox(e.target) || isOpenCombobox(document.activeElement)) {
            e.preventDefault()
          }
        }}
      >
        <IncomeDrawerForm {...props} amountRef={amountRef} />
      </SheetContent>
    </Sheet>
  )
}

// ── The form ─────────────────────────────────────────────────────────────────

type ErrorField = 'amount' | 'categoryId' | 'createdAt'

function todayString(): string {
  return dayjs().format('YYYY-MM-DD')
}

const LABEL_CLASS =
  'text-xs font-medium text-muted-foreground uppercase tracking-wider'

const SELECT_CLASS =
  'h-11 w-full rounded-md border border-input bg-background px-3 text-base sm:text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:h-10'

const REPEAT_OPTIONS: ReadonlyArray<{ value: QuickRepeat; label: MessageKey }> = [
  { value: 'none', label: 'common.repeat.none' },
  { value: 'week', label: 'common.repeat.week' },
  { value: 'month', label: 'common.repeat.month' },
  { value: 'year', label: 'common.repeat.year' },
]

function collectErrors(
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>,
): Partial<Record<ErrorField, string>> {
  const found: Partial<Record<ErrorField, string>> = {}
  for (const issue of issues) {
    const key = issue.path[0]
    if (key === 'amount' || key === 'categoryId') {
      if (!found[key]) found[key] = issue.message
    }
  }
  return found
}

const ERROR_TESTIDS: Record<ErrorField, string> = {
  amount: 'income-drawer-error-amount',
  categoryId: 'income-drawer-error-categoryId',
  createdAt: 'income-drawer-error-createdAt',
}

function FieldError({
  field,
  errors,
}: {
  field: ErrorField
  errors: Partial<Record<ErrorField, string>>
}) {
  const message = errors[field]
  if (!message) return null
  return (
    <p data-testid={ERROR_TESTIDS[field]} className="text-xs text-destructive">
      {validationMessage(message)}
    </p>
  )
}

interface FormProps extends IncomeDrawerProps {
  amountRef: React.RefObject<HTMLInputElement | null>
}

type AddVariables = {
  input: CreateIncomeInput
  repeat: QuickRepeat
}

function IncomeDrawerForm({
  mode,
  entry,
  onOpenChange,
  categories,
  mainCurrency,
  entries,
  amountRef,
}: FormProps) {
  const queryClient = useQueryClient()
  const db = useSpaceDb()
  const { t } = useT()
  const record = mode === 'edit' ? entry : undefined
  const isEdit = record !== undefined
  // Family (add mode): who received it; read-only blocks saving.
  const { isFamily, directory, memberId, readOnly } = useSpaceSwitch()
  const showPaidBy = !isEdit && isFamily && directory !== null
  const [paidBy, setPaidBy] = useState<string | null>(null)
  const payer = paidBy ?? memberId ?? ''

  const [amount, setAmount] = useState(() => (record ? String(record.amount) : ''))
  const [description, setDescription] = useState(() => record?.description ?? '')
  const [repeat, setRepeat] = useState<QuickRepeat>('none')
  // Date: today in add mode, the entry's local date in edit mode. Repeat on
  // locks it to today (repeating entries start today).
  const [today] = useState(todayString)
  const initialDate = record ? dayjs(record.createdAt).format('YYYY-MM-DD') : today
  const [date, setDate] = useState(initialDate)
  const repeating = !isEdit && repeat !== 'none'
  const [errors, setErrors] = useState<Partial<Record<ErrorField, string>>>({})

  // Category: a chosen id, else the first category. Derived, so categories
  // that arrive after the drawer opened still end up selected.
  const [chosenCategoryId, setChosenCategoryId] = useState<string | null>(
    record ? record.categoryId : null,
  )
  const [categoryTouched, setCategoryTouched] = useState(isEdit)
  const categoryId =
    chosenCategoryId !== null &&
    (isEdit || categories.some((c) => c.id === chosenCategoryId))
      ? chosenCategoryId
      : (categories.at(0)?.id ?? '')
  const category = categories.find((c) => c.id === categoryId)

  // Currency: a tapped one, else a suggestion's (until the category changes),
  // else the category default. Edit mode starts at the entry's currency.
  const [chosenCurrency, setChosenCurrency] = useState<Currency | null>(
    record ? record.currency : null,
  )
  const [currencyTapped, setCurrencyTapped] = useState(isEdit)
  const currency = chosenCurrency ?? currencyForCategory(category, mainCurrency)

  // Roving tab index of the category chips.
  const chipRefs = useRef<Array<HTMLButtonElement | null>>([])
  const [focusIndex, setFocusIndex] = useState<number | null>(null)
  const checkedIndex = categories.findIndex((c) => c.id === categoryId)
  const tabIndexOwner =
    focusIndex !== null && focusIndex < categories.length
      ? focusIndex
      : Math.max(checkedIndex, 0)

  const busyRef = useRef(false)
  const noCategories = categories.length === 0

  const invalidateData = (withRecurring: boolean) => {
    void queryClient.invalidateQueries({ queryKey: ['income'] })
    void queryClient.invalidateQueries({ queryKey: ['analytics'] })
    if (withRecurring) {
      void queryClient.invalidateQueries({ queryKey: ['recurring'] })
    }
  }

  const addMutation = useMutation({
    mutationFn: ({ input, repeat: unit }: AddVariables) =>
      unit === 'none' ? db.addIncome(input) : db.addRepeatingIncome(input, unit),
    onSuccess: (_saved, { repeat: unit }) => {
      invalidateData(unit !== 'none')
      toast.success(t('toasts.incomeSaved'))
      onOpenChange(false)
    },
    onError: (error: unknown) => {
      toast.error(t('toasts.incomeSaveFailed', { error: errorMessage(error) }))
    },
    onSettled: () => {
      busyRef.current = false
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: UpdateIncomeInput }) =>
      db.updateIncome(id, patch),
    onSuccess: () => {
      invalidateData(false)
      toast.success(t('toasts.incomeUpdated'))
      onOpenChange(false)
    },
    onError: (error: unknown) => {
      toast.error(t('toasts.updateFailedWith', { error: errorMessage(error) }))
    },
    onSettled: () => {
      busyRef.current = false
    },
  })

  const busy = addMutation.isPending || updateMutation.isPending

  // ── Field handlers ─────────────────────────────────────────────────────────

  const pickCategory = (id: string) => {
    setChosenCategoryId(id)
    setCategoryTouched(true)
    // Follow the new category's default unless the user tapped a currency.
    if (!currencyTapped) setChosenCurrency(null)
  }

  const changeRepeat = (next: QuickRepeat) => {
    setRepeat(next)
    if (next !== 'none') setDate(today)
  }

  const tapCurrency = (code: Currency) => {
    setChosenCurrency(code)
    setCurrencyTapped(true)
  }

  const pickSuggestion = (
    s: DescriptionSuggestion,
    { withAmount }: { withAmount: boolean },
  ) => {
    setDescription(s.description)
    if (!categoryTouched && categories.some((c) => c.id === s.categoryId)) {
      setChosenCategoryId(s.categoryId)
    }
    if (!currencyTapped) setChosenCurrency(s.currency)
    if (withAmount) setAmount(String(s.amount))
  }

  const handleChipKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    const n = categories.length
    if (n === 0) return
    let next: number | null = null
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (index + 1) % n
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      next = (index - 1 + n) % n
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      pickCategory(categories[index].id)
      setFocusIndex(index)
      return
    }
    if (next === null) return
    e.preventDefault()
    setFocusIndex(next)
    chipRefs.current[next]?.focus()
  }

  // ── Save ───────────────────────────────────────────────────────────────────

  const save = () => {
    if (busyRef.current || busy || readOnly || noCategories) return
    const trimmed = description.trim()
    const result = createIncomeSchema.safeParse({
      categoryId,
      amount: parseDraftAmount(amount),
      currency,
      description: trimmed || undefined,
    })
    const found: Partial<Record<ErrorField, string>> = result.success
      ? {}
      : collectErrors(result.error.issues)
    // The date is checked when it matters: a changed date in edit mode (an
    // untouched one may be in the future, e.g. from sync), any non-repeating
    // date in add mode.
    const dateChanged = date !== initialDate
    if (isEdit ? dateChanged : !repeating) {
      if (date === '') found.createdAt = 'errors.validation.dateRequired'
      else if (!dayjs(date).isValid()) found.createdAt = 'errors.validation.invalidDate'
      else if (date > today) found.createdAt = 'errors.validation.futureDate'
    }
    if (!result.success || found.createdAt) {
      setErrors(found)
      return
    }
    setErrors({})

    if (record) {
      const patch: UpdateIncomeInput = {
        amount: result.data.amount,
        currency: result.data.currency,
        categoryId: result.data.categoryId,
        // An empty string clears the stored description.
        description: trimmed,
      }
      // Only a changed date moves the entry; the original time of day stays.
      if (dateChanged) {
        patch.createdAt = buildCreatedAt(date, initialDate, record.createdAt)
      }
      busyRef.current = true
      updateMutation.mutate({ id: record.id, patch })
      return
    }

    const input: CreateIncomeInput = { ...result.data }
    // Today sends no createdAt (stamped now); repeating entries start today.
    if (!repeating) {
      const createdAt = createdAtForDate(date, todayString())
      if (createdAt !== undefined) input.createdAt = createdAt
    }
    // Family only; Personal input never gets a paidBy key.
    if (showPaidBy && payer !== '') input.paidBy = payer
    busyRef.current = true
    addMutation.mutate({ input, repeat })
  }

  return (
    <>
      <SheetHeader className="border-b border-border pr-12">
        <SheetTitle data-testid="income-drawer-title" className="text-lg">
          {isEdit ? t('income.editTitle') : t('income.addTitle')}
        </SheetTitle>
        <SheetDescription className="sr-only">
          {isEdit ? t('income.editDescription') : t('income.addDescription')}
        </SheetDescription>
      </SheetHeader>

      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {/* Amount */}
        <div className="space-y-2">
          <Label htmlFor="income-drawer-amount" className={LABEL_CLASS}>
            {t('common.amount')}
          </Label>
          <Input
            ref={amountRef}
            id="income-drawer-amount"
            data-testid="income-drawer-amount"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder={formatAmount(0)}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                save()
              }
            }}
            aria-invalid={errors.amount ? true : undefined}
            className="h-14 text-3xl font-bold tabular-nums md:text-3xl"
          />
          <FieldError field="amount" errors={errors} />
        </div>

        {/* Currency */}
        <div className="space-y-2">
          <div className={LABEL_CLASS} aria-hidden="true">
            {t('common.currency')}
          </div>
          <CurrencyPicker
            testIdPrefix="income-drawer"
            value={currency}
            onChange={tapCurrency}
          />
        </div>

        {/* Category */}
        <div className="space-y-2">
          <div className={LABEL_CLASS} aria-hidden="true">
            {t('common.category')}
          </div>
          {noCategories ? (
            <Link
              to="/settings"
              search={{ tab: 'categories' }}
              data-testid="income-form-no-categories"
              className="block text-sm text-primary underline underline-offset-4"
            >
              {t('income.noCategoriesLink')}
            </Link>
          ) : (
            <div
              role="radiogroup"
              aria-label={t('common.category')}
              data-testid="income-drawer-category-group"
              className="flex flex-wrap gap-2"
            >
              {categories.map((c, i) => {
                const checked = c.id === categoryId
                return (
                  <button
                    key={c.id}
                    ref={(el) => {
                      chipRefs.current[i] = el
                    }}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    tabIndex={i === tabIndexOwner ? 0 : -1}
                    data-testid={`income-drawer-category-${c.id}`}
                    onClick={() => {
                      pickCategory(c.id)
                      setFocusIndex(i)
                    }}
                    onKeyDown={(e) => handleChipKeyDown(e, i)}
                    className={cn(
                      'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-9',
                      checked
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-background text-foreground hover:bg-muted',
                    )}
                  >
                    {c.icon && <span aria-hidden="true">{c.icon}</span>}
                    <span>{c.name}</span>
                  </button>
                )
              })}
            </div>
          )}
          <FieldError field="categoryId" errors={errors} />
        </div>

        {/* Date */}
        <div className="space-y-2">
          <Label htmlFor="income-drawer-date" className={LABEL_CLASS}>
            {t('common.date')}
          </Label>
          <Input
            id="income-drawer-date"
            data-testid="income-drawer-date"
            type="date"
            value={date}
            max={today}
            onChange={(e) => setDate(e.target.value)}
            disabled={repeating}
            aria-invalid={errors.createdAt ? true : undefined}
            className="h-11 sm:h-10"
          />
          {repeating && (
            <p
              data-testid="income-drawer-repeat-hint"
              className="text-xs text-muted-foreground"
            >
              {t('drawer.repeatStartsToday')}
            </p>
          )}
          <FieldError field="createdAt" errors={errors} />
        </div>

        {/* Description */}
        <div className="space-y-2">
          <Label htmlFor="income-drawer-description" className={LABEL_CLASS}>
            {t('common.description')}{' '}
            <span className="normal-case font-normal opacity-50">
              {t('common.optional')}
            </span>
          </Label>
          <DescriptionSuggestInput
            id="income-drawer-description"
            testIdPrefix="income-drawer"
            value={description}
            onChange={setDescription}
            entries={entries}
            categoryId={categoryId || undefined}
            onPick={pickSuggestion}
            onEnter={save}
            placeholder={t('income.descriptionPlaceholder')}
            maxLength={120}
            className="h-11 sm:h-10"
          />
        </div>

        {/* Received by (add mode, Family only) */}
        {showPaidBy && (
          <PaidBySelect
            value={payer}
            onChange={setPaidBy}
            label={t('members.receivedBy')}
            directory={directory}
            memberId={memberId}
            disabled={busy || readOnly}
          />
        )}

        {/* Repeat (add mode only) */}
        {!isEdit && (
          <div className="space-y-2">
            <Label htmlFor="income-drawer-repeat" className={LABEL_CLASS}>
              {t('common.repeat.label')}
            </Label>
            <select
              id="income-drawer-repeat"
              data-testid="income-drawer-repeat"
              value={repeat}
              onChange={(e) => changeRepeat(e.target.value as QuickRepeat)}
              className={SELECT_CLASS}
            >
              {REPEAT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {t(o.label)}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="sticky bottom-0 flex flex-wrap gap-2 border-t border-border bg-popover p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Button
          type="button"
          data-testid="income-drawer-save"
          onClick={save}
          disabled={busy || readOnly || noCategories}
          className="min-h-11 flex-1 sm:min-h-9"
        >
          {t('common.save')}
        </Button>
        <Button
          type="button"
          variant="outline"
          data-testid="income-drawer-cancel"
          onClick={() => onOpenChange(false)}
          disabled={busy}
          className="min-h-11 sm:min-h-9"
        >
          {t('common.cancel')}
        </Button>
      </div>
    </>
  )
}
