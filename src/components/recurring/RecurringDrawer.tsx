import { useRef, useState, useSyncExternalStore } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import type * as React from 'react'

import type {
  Category,
  CreateRecurringInput,
  Currency,
  RecurrenceUnit,
  RecurringItem,
  RecurringKind,
  RecurringMode,
} from '@/lib/domain'
import type { MessageKey } from '@/i18n'
import { useT } from '@/i18n'
import { errorMessage, validationMessage } from '@/i18n/errors'
import { formatAmount } from '@/i18n/format'
import { currencyForCategory } from '@/lib/categoryCurrency'
import { recurringDisplayName } from '@/lib/recurringList'
import { recurringInputSchemaFor } from '@/lib/schemas'
import { useSpaceDb } from '@/lib/spaces/react'
import { useSpaceSwitch } from '@/lib/spaces/switcher'
import { cn } from '@/lib/utils'
import { CurrencyPicker } from '@/components/CurrencyPicker'
import { PaidBySelect } from '@/components/members/PaidBySelect'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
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

export interface RecurringDrawerProps {
  mode: 'add' | 'edit'
  /** The item being edited (edit mode). */
  item?: RecurringItem
  open: boolean
  onOpenChange: (open: boolean) => void
  expenseCategories: Array<Category>
  incomeCategories: Array<Category>
  /** Default currency of a new item when its category has none. */
  mainCurrency: Currency
  /** YYYY-MM-DD, local; default start date and backfill rule. */
  today: string
}

// ── Layout: bottom sheet below `sm`, right sheet from `sm` up ────────────────
// A copy of IncomeDrawer's shell: the expense and income drawers stay
// untouched.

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

/**
 * One drawer for adding and editing a recurring item. The form state lives
 * in an inner component inside SheetContent, so it starts fresh each time the
 * drawer opens.
 */
export function RecurringDrawer(props: RecurringDrawerProps) {
  const { mode, open, onOpenChange } = props
  const isSm = useIsSm()
  const amountRef = useRef<HTMLInputElement>(null)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isSm ? 'right' : 'bottom'}
        data-testid="recurring-drawer"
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
      >
        <RecurringDrawerForm {...props} amountRef={amountRef} />
      </SheetContent>
    </Sheet>
  )
}

// ── The form ─────────────────────────────────────────────────────────────────

type EndType = 'never' | 'onDate' | 'afterCount'

// The fields that show an error, keyed by the top-level schema path.
type ErrorField = 'amount' | 'categoryId' | 'interval' | 'startDate' | 'end'

const ERROR_TESTIDS: Record<ErrorField, string> = {
  amount: 'recurring-drawer-error-amount',
  categoryId: 'recurring-drawer-error-categoryId',
  interval: 'recurring-drawer-error-interval',
  startDate: 'recurring-drawer-error-startDate',
  end: 'recurring-drawer-error-end',
}

const UNIT_OPTIONS: ReadonlyArray<{ value: RecurrenceUnit; label: MessageKey }> = [
  { value: 'day', label: 'recurring.form.units.day' },
  { value: 'week', label: 'recurring.form.units.week' },
  { value: 'month', label: 'recurring.form.units.month' },
  { value: 'year', label: 'recurring.form.units.year' },
]

const END_OPTIONS: ReadonlyArray<{ value: EndType; label: MessageKey }> = [
  { value: 'never', label: 'recurring.form.endNever' },
  { value: 'onDate', label: 'recurring.form.endOnDate' },
  { value: 'afterCount', label: 'recurring.form.endAfterCount' },
]

const MODE_OPTIONS: ReadonlyArray<{ value: RecurringMode; label: MessageKey }> = [
  { value: 'auto', label: 'recurring.form.modeAuto' },
  { value: 'ask', label: 'recurring.form.modeAsk' },
]

const LABEL_CLASS =
  'text-xs font-medium text-muted-foreground uppercase tracking-wider'

// Native selects (not Radix): they can be driven in jsdom and work well on
// mobile. 44 px on phones.
const SELECT_CLASS =
  'h-11 w-full rounded-md border border-input bg-background px-3 text-base sm:text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:h-10'

const INPUT_CLASS = 'h-11 sm:h-10'

function errorFieldFor(path: PropertyKey | undefined): ErrorField | null {
  switch (path) {
    case 'amount':
    case 'categoryId':
    case 'startDate':
    case 'end':
      return path
    case 'frequency':
      return 'interval'
    default:
      return null
  }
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

interface FormProps extends RecurringDrawerProps {
  amountRef: React.RefObject<HTMLInputElement | null>
}

type SaveVariables = {
  input: CreateRecurringInput
  createThroughToday: boolean
}

function RecurringDrawerForm({
  mode,
  item,
  onOpenChange,
  expenseCategories,
  incomeCategories,
  mainCurrency,
  today,
  amountRef,
}: FormProps) {
  const queryClient = useQueryClient()
  const db = useSpaceDb()
  const { t } = useT()
  const initial = mode === 'edit' ? item : undefined
  const isEdit = initial !== undefined

  const [kind, setKind] = useState<RecurringKind>(initial?.kind ?? 'expense')
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '')
  // A new item follows the chosen category's default currency (else the main
  // currency) until the user taps one; editing keeps the stored one.
  const [chosenCurrency, setChosenCurrency] = useState<Currency | null>(
    initial?.currency ?? null,
  )
  const [categoryId, setCategoryId] = useState(
    initial ? initial.categoryId : (expenseCategories[0]?.id ?? ''),
  )
  const [description, setDescription] = useState(initial?.description ?? '')
  const [intervalText, setIntervalText] = useState(
    String(initial?.frequency.interval ?? 1),
  )
  const [unit, setUnit] = useState<RecurrenceUnit>(
    initial?.frequency.unit ?? 'month',
  )
  const [startDate, setStartDate] = useState(initial?.startDate ?? today)
  const initialEnd = initial?.end
  const [endType, setEndType] = useState<EndType>(initialEnd?.type ?? 'never')
  const [endDate, setEndDate] = useState(
    initialEnd?.type === 'onDate' ? initialEnd.date : '',
  )
  const [endCount, setEndCount] = useState(
    initialEnd?.type === 'afterCount' ? String(initialEnd.count) : '',
  )
  const [recurringMode, setRecurringMode] = useState<RecurringMode>(
    initial?.mode ?? 'auto',
  )
  // null until the user toggles it: the default then follows the start date.
  const [backfillChoice, setBackfillChoice] = useState<boolean | null>(null)
  const [errors, setErrors] = useState<Partial<Record<ErrorField, string>>>({})

  // Family only: who pays (default the stored payer, else me). Personal adds
  // no paidBy key. Read-only blocks every change.
  const { isFamily, directory, memberId, readOnly } = useSpaceSwitch()
  const showPaidBy = isFamily && directory !== null
  const [paidBy, setPaidBy] = useState<string | null>(initial?.paidBy ?? null)
  const payer = paidBy ?? memberId ?? ''

  const categories = kind === 'income' ? incomeCategories : expenseCategories
  const category = categories.find((c) => c.id === categoryId)
  const currency = chosenCurrency ?? currencyForCategory(category, mainCurrency)
  const showBackfill = !isEdit && startDate !== '' && startDate <= today
  const backfill = backfillChoice ?? startDate === today

  // Roving tab index of the category chips.
  const chipRefs = useRef<Array<HTMLButtonElement | null>>([])
  const [focusIndex, setFocusIndex] = useState<number | null>(null)
  const checkedIndex = categories.findIndex((c) => c.id === categoryId)
  const tabIndexOwner =
    focusIndex !== null && focusIndex < categories.length
      ? focusIndex
      : Math.max(checkedIndex, 0)

  const busyRef = useRef(false)

  const saveMutation = useMutation({
    mutationFn: async ({ input, createThroughToday }: SaveVariables) => {
      if (initial) await db.updateRecurring(initial.id, input)
      else await db.addRecurring(input, { createThroughToday })
    },
    onSuccess: () => {
      // Generation can add expenses and income, so their views refresh too.
      for (const queryKey of [['recurring'], ['expenses'], ['income'], ['analytics']]) {
        void queryClient.invalidateQueries({ queryKey })
      }
      toast.success(t('toasts.recurringSaved'))
      onOpenChange(false)
    },
    onError: (error: unknown) => {
      toast.error(errorMessage(error))
    },
    onSettled: () => {
      busyRef.current = false
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => db.deleteRecurring(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['recurring'] })
      toast.success(t('toasts.recurringDeleted'))
      onOpenChange(false)
    },
    onError: (error: unknown) => {
      toast.error(errorMessage(error))
    },
    onSettled: () => {
      busyRef.current = false
    },
  })

  const busy = saveMutation.isPending || deleteMutation.isPending
  const locked = busy || readOnly

  // ── Field handlers ─────────────────────────────────────────────────────────

  const changeKind = (next: RecurringKind) => {
    if (next === kind) return
    setKind(next)
    const list = next === 'income' ? incomeCategories : expenseCategories
    setCategoryId(list[0]?.id ?? '')
    setFocusIndex(null)
  }

  const pickCategory = (id: string, index: number) => {
    setCategoryId(id)
    setFocusIndex(index)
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
      pickCategory(categories[index].id, index)
      return
    }
    if (next === null) return
    e.preventDefault()
    setFocusIndex(next)
    chipRefs.current[next]?.focus()
  }

  // ── Save ───────────────────────────────────────────────────────────────────

  const buildInput = (): CreateRecurringInput => {
    const end: CreateRecurringInput['end'] =
      endType === 'onDate'
        ? { type: 'onDate', date: endDate }
        : endType === 'afterCount'
          ? { type: 'afterCount', count: Number(endCount) }
          : { type: 'never' }
    const trimmed = description.trim()
    return {
      kind,
      amount: Number(amount),
      currency,
      categoryId,
      description: trimmed === '' ? null : trimmed,
      frequency: { unit, interval: Number(intervalText) },
      startDate,
      end,
      mode: recurringMode,
      ...(showPaidBy && payer !== '' ? { paidBy: payer } : {}),
    }
  }

  const save = () => {
    if (busyRef.current || locked) return
    const input = buildInput()
    const result = recurringInputSchemaFor(
      categories.map((c) => c.id),
    ).safeParse(input)
    if (!result.success) {
      const next: Partial<Record<ErrorField, string>> = {}
      for (const issue of result.error.issues) {
        const field = errorFieldFor(issue.path[0])
        if (field && !next[field]) next[field] = issue.message
      }
      setErrors(next)
      return
    }
    setErrors({})
    busyRef.current = true
    saveMutation.mutate({
      input,
      createThroughToday: showBackfill ? backfill : false,
    })
  }

  const confirmDelete = () => {
    if (!initial || busyRef.current || locked) return
    busyRef.current = true
    deleteMutation.mutate(initial.id)
  }

  const deleteName = initial
    ? recurringDisplayName(
        initial,
        (initial.kind === 'income' ? incomeCategories : expenseCategories).find(
          (c) => c.id === initial.categoryId,
        ),
        t('recurring.unknownCategory'),
      )
    : ''

  return (
    <>
      <SheetHeader className="border-b border-border pr-12">
        <SheetTitle data-testid="recurring-drawer-title" className="text-lg">
          {isEdit ? t('recurring.editTitle') : t('recurring.addTitle')}
        </SheetTitle>
        <SheetDescription className="sr-only">
          {isEdit ? t('recurring.editDescription') : t('recurring.addDescription')}
        </SheetDescription>
      </SheetHeader>

      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {/* Kind */}
        <div className="grid grid-cols-2 gap-2" role="group">
          <Button
            type="button"
            data-testid="recurring-drawer-kind-expense"
            aria-pressed={kind === 'expense'}
            variant={kind === 'expense' ? 'default' : 'outline'}
            onClick={() => changeKind('expense')}
            disabled={locked}
            className="min-h-11 sm:min-h-9"
          >
            {t('recurring.form.kindExpense')}
          </Button>
          <Button
            type="button"
            data-testid="recurring-drawer-kind-income"
            aria-pressed={kind === 'income'}
            variant={kind === 'income' ? 'default' : 'outline'}
            onClick={() => changeKind('income')}
            disabled={locked}
            className="min-h-11 sm:min-h-9"
          >
            {t('recurring.form.kindIncome')}
          </Button>
        </div>

        {/* Amount */}
        <div className="space-y-2">
          <Label htmlFor="recurring-drawer-amount" className={LABEL_CLASS}>
            {t('common.amount')}
          </Label>
          <Input
            ref={amountRef}
            id="recurring-drawer-amount"
            data-testid="recurring-drawer-amount"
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
            disabled={locked}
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
            testIdPrefix="recurring-drawer"
            value={currency}
            onChange={setChosenCurrency}
            disabled={locked}
          />
        </div>

        {/* Category */}
        <div className="space-y-2">
          <div className={LABEL_CLASS} aria-hidden="true">
            {t('common.category')}
          </div>
          <div
            role="radiogroup"
            aria-label={t('common.category')}
            data-testid="recurring-drawer-category-group"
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
                  data-testid={`recurring-drawer-category-${c.id}`}
                  onClick={() => pickCategory(c.id, i)}
                  onKeyDown={(e) => handleChipKeyDown(e, i)}
                  disabled={locked}
                  className={cn(
                    'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 sm:min-h-9',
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
          <FieldError field="categoryId" errors={errors} />
        </div>

        {/* Description */}
        <div className="space-y-2">
          <Label htmlFor="recurring-drawer-description" className={LABEL_CLASS}>
            {t('common.description')}{' '}
            <span className="normal-case font-normal opacity-50">
              {t('common.optional')}
            </span>
          </Label>
          <Input
            id="recurring-drawer-description"
            data-testid="recurring-drawer-description"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('recurring.form.descriptionPlaceholder')}
            maxLength={120}
            disabled={locked}
            className={INPUT_CLASS}
          />
        </div>

        {/* Schedule: two columns from `sm` */}
        <div className="space-y-5 sm:grid sm:grid-cols-2 sm:gap-x-4 sm:gap-y-5 sm:space-y-0">
          {/* Every */}
          <div className="space-y-2">
            <Label htmlFor="recurring-drawer-interval" className={LABEL_CLASS}>
              {t('recurring.form.every')}
            </Label>
            <div className="flex gap-2">
              <Input
                id="recurring-drawer-interval"
                data-testid="recurring-drawer-interval"
                type="number"
                min="1"
                max="365"
                step="1"
                inputMode="numeric"
                value={intervalText}
                onChange={(e) => setIntervalText(e.target.value)}
                disabled={locked}
                aria-invalid={errors.interval ? true : undefined}
                className={cn(INPUT_CLASS, 'w-20')}
              />
              <select
                aria-label={t('recurring.form.unit')}
                data-testid="recurring-drawer-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value as RecurrenceUnit)}
                disabled={locked}
                className={cn(SELECT_CLASS, 'min-w-0 flex-1')}
              >
                {UNIT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {t(o.label)}
                  </option>
                ))}
              </select>
            </div>
            <FieldError field="interval" errors={errors} />
          </div>

          {/* Starts on */}
          <div className="space-y-2">
            <Label htmlFor="recurring-drawer-start" className={LABEL_CLASS}>
              {t('recurring.form.startsOn')}
            </Label>
            <Input
              id="recurring-drawer-start"
              data-testid="recurring-drawer-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              disabled={locked}
              aria-invalid={errors.startDate ? true : undefined}
              className={INPUT_CLASS}
            />
            <FieldError field="startDate" errors={errors} />
          </div>

          {/* Ends */}
          <div className="space-y-2">
            <Label htmlFor="recurring-drawer-end-type" className={LABEL_CLASS}>
              {t('recurring.form.ends')}
            </Label>
            <select
              id="recurring-drawer-end-type"
              data-testid="recurring-drawer-end-type"
              value={endType}
              onChange={(e) => setEndType(e.target.value as EndType)}
              disabled={locked}
              className={SELECT_CLASS}
            >
              {END_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {t(o.label)}
                </option>
              ))}
            </select>
            {endType === 'onDate' && (
              <Input
                aria-label={t('recurring.form.endDate')}
                data-testid="recurring-drawer-end-date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                disabled={locked}
                className={INPUT_CLASS}
              />
            )}
            {endType === 'afterCount' && (
              <Input
                aria-label={t('recurring.form.endCount')}
                data-testid="recurring-drawer-end-count"
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                value={endCount}
                onChange={(e) => setEndCount(e.target.value)}
                disabled={locked}
                className={INPUT_CLASS}
              />
            )}
            <FieldError field="end" errors={errors} />
          </div>

          {/* When due */}
          <div className="space-y-2">
            <Label htmlFor="recurring-drawer-mode" className={LABEL_CLASS}>
              {t('recurring.form.whenDue')}
            </Label>
            <select
              id="recurring-drawer-mode"
              data-testid="recurring-drawer-mode"
              value={recurringMode}
              onChange={(e) => setRecurringMode(e.target.value as RecurringMode)}
              disabled={locked}
              className={SELECT_CLASS}
            >
              {MODE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {t(o.label)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Paid by (Family only) */}
        {showPaidBy && (
          <PaidBySelect
            value={payer}
            onChange={setPaidBy}
            label={t('members.paidBy')}
            directory={directory}
            memberId={memberId}
            disabled={locked}
          />
        )}

        {/* Backfill (add mode, start on or before today) */}
        {showBackfill && (
          <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-0">
            <input
              type="checkbox"
              data-testid="recurring-drawer-backfill"
              checked={backfill}
              onChange={(e) => setBackfillChoice(e.target.checked)}
              disabled={locked}
              className="h-4 w-4"
            />
            {t('recurring.form.backfill')}
          </label>
        )}

        {isEdit && (
          <p
            data-testid="recurring-drawer-edit-note"
            className="text-xs text-muted-foreground"
          >
            {t('recurring.editNote')}
          </p>
        )}
      </div>

      <div className="sticky bottom-0 flex flex-wrap gap-2 border-t border-border bg-popover p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Button
          type="button"
          data-testid="recurring-drawer-save"
          onClick={save}
          disabled={locked}
          className="min-h-11 flex-1 sm:min-h-9"
        >
          {saveMutation.isPending ? t('common.saving') : t('common.save')}
        </Button>
        {isEdit && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                type="button"
                variant="destructive"
                data-testid="recurring-drawer-delete"
                disabled={locked}
                className="min-h-11 sm:min-h-9"
              >
                {t('common.delete')}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t('recurring.row.delete')}</AlertDialogTitle>
                <AlertDialogDescription data-testid="recurring-drawer-delete-description">
                  {t('recurring.row.deleteQuestion', { name: deleteName })}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                <AlertDialogAction
                  data-testid="recurring-drawer-delete-confirm"
                  onClick={confirmDelete}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  {t('common.delete')}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
        <Button
          type="button"
          variant="outline"
          data-testid="recurring-drawer-cancel"
          onClick={() => onOpenChange(false)}
          className="min-h-11 sm:min-h-9"
        >
          {t('common.cancel')}
        </Button>
      </div>
    </>
  )
}
