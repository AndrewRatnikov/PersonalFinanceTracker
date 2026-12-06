import { useImperativeHandle, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type * as React from 'react'

import type { Category, Currency, Expense, IncomeEntry } from '@/lib/domain'
import type { ExpenseDrawerInitial } from '@/lib/expenseDraft'
import type {
  AddEntryLayout,
  EntryKind,
} from '@/components/index/AddEntryForm'
import type { CustomizeSource } from '@/components/index/RepeatLastChips'
import { useT } from '@/i18n'
import { cn } from '@/lib/utils'
import { Card, CardContent } from '@/components/ui/card'
import { AddEntryForm } from '@/components/index/AddEntryForm'
import { RepeatLastChips } from '@/components/index/RepeatLastChips'

export interface AddEntryCardHandle {
  /** Switch to Expense, (phone) scroll the card into view, focus Amount. Synchronous. */
  startExpense: () => void
}

interface AddEntryCardProps {
  layout: AddEntryLayout
  expenseCategories: Array<Category>
  incomeCategories: Array<Category>
  expenses: Array<Expense>
  income: Array<IncomeEntry>
  mainCurrency: Currency
  /** lg: placement from the route. */
  className?: string
  ref?: React.Ref<AddEntryCardHandle>
}

// Home's add host on both layouts: the add form in an always-open card with
// Expense / Income tabs and the Repeat last chips; `layout` only switches the
// form's fields. The kind is local state and always starts on Expense. Every
// focus that must raise the phone keyboard runs synchronously inside the
// user's own event (flushSync first when the form must re-render), never in
// an effect or a timer; the desktop moves no focus after a fill.
export function AddEntryCard({
  layout,
  expenseCategories,
  incomeCategories,
  expenses,
  income,
  mainCurrency,
  className,
  ref,
}: AddEntryCardProps) {
  const { t } = useT()
  const [kind, setKind] = useState<EntryKind>('expense')
  // A Repeat last "…" remounts the form with that prefill.
  const [prefill, setPrefill] = useState<{
    initial?: ExpenseDrawerInitial
    nonce: number
  }>({ nonce: 0 })
  const amountRef = useRef<HTMLInputElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const isPhone = layout === 'phone'

  useImperativeHandle(
    ref,
    () => ({
      startExpense: () => {
        flushSync(() => setKind('expense'))
        if (isPhone) {
          cardRef.current?.scrollIntoView({ block: 'start' })
          amountRef.current?.focus({ preventScroll: true })
        } else {
          amountRef.current?.focus()
        }
      },
    }),
    [isPhone],
  )

  const handleCustomize = (
    initial: ExpenseDrawerInitial,
    source: CustomizeSource,
  ) => {
    const fill = () => {
      setKind('expense')
      setPrefill((p) => ({ initial, nonce: p.nonce + 1 }))
    }
    if (source === 'longPress') {
      // The timer is no user gesture: focus waits for the pointerup.
      fill()
      return
    }
    flushSync(fill)
    if (isPhone) amountRef.current?.focus()
  }

  const handleLongPressEnd = () => {
    if (isPhone) amountRef.current?.focus()
  }

  const tabs: Array<{ id: EntryKind; label: string; testId: string }> = [
    {
      id: 'expense',
      label: t('dashboard.expenseTab'),
      testId: 'add-card-tab-expense',
    },
    {
      id: 'income',
      label: t('dashboard.incomeTab'),
      testId: 'add-card-tab-income',
    },
  ]

  return (
    <Card
      ref={cardRef}
      data-testid="add-card"
      // overflow-visible: the phone currency list must not be clipped.
      className={cn('min-w-0 overflow-visible', className)}
    >
      <CardContent className="flex flex-col gap-4">
        <div
          role="tablist"
          className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
        >
          {tabs.map((tab) => {
            const selected = kind === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                data-testid={tab.testId}
                aria-selected={selected}
                onClick={() => setKind(tab.id)}
                className={cn(
                  'min-h-10 rounded-md px-3 text-sm font-semibold transition-colors',
                  selected
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        {kind === 'expense' && (
          <RepeatLastChips
            expenses={expenses}
            categories={expenseCategories}
            onCustomize={handleCustomize}
            onLongPressEnd={handleLongPressEnd}
          />
        )}

        <AddEntryForm
          key={prefill.nonce}
          kind={kind}
          variant={layout}
          categories={kind === 'expense' ? expenseCategories : incomeCategories}
          mainCurrency={mainCurrency}
          entries={kind === 'expense' ? expenses : income}
          initial={prefill.initial}
          amountRef={amountRef}
        />
      </CardContent>
    </Card>
  )
}
