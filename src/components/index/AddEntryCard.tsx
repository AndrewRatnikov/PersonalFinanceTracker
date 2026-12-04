import { useEffect, useRef, useState } from 'react'

import type { Category, Currency, Expense, IncomeEntry } from '@/lib/domain'
import type { ExpenseDrawerInitial } from '@/lib/expenseDraft'
import type { EntryKind } from '@/components/index/AddEntryForm'
import { useT } from '@/i18n'
import { cn } from '@/lib/utils'
import { Card, CardContent } from '@/components/ui/card'
import { AddEntryForm } from '@/components/index/AddEntryForm'
import { RepeatLastChips } from '@/components/index/RepeatLastChips'

interface AddEntryCardProps {
  expenseCategories: Array<Category>
  incomeCategories: Array<Category>
  expenses: Array<Expense>
  income: Array<IncomeEntry>
  mainCurrency: Currency
  /** A changing nonce: switch to Expense and focus Amount. */
  focusRequest?: number
  /** lg: placement from the route. */
  className?: string
}

// Home on desktop: the add form in an always-open card with Expense / Income
// tabs. The kind is local state and always starts on Expense.
export function AddEntryCard({
  expenseCategories,
  incomeCategories,
  expenses,
  income,
  mainCurrency,
  focusRequest,
  className,
}: AddEntryCardProps) {
  const { t } = useT()
  const [kind, setKind] = useState<EntryKind>('expense')
  // A Repeat last "…" remounts the form with that prefill.
  const [prefill, setPrefill] = useState<{
    initial?: ExpenseDrawerInitial
    nonce: number
  }>({ nonce: 0 })
  const [focusPending, setFocusPending] = useState(false)
  const amountRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (focusRequest === undefined) return
    setKind('expense')
    setFocusPending(true)
  }, [focusRequest])

  useEffect(() => {
    if (!focusPending) return
    amountRef.current?.focus()
    setFocusPending(false)
  }, [focusPending, kind])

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
    <Card data-testid="add-card" className={cn('min-w-0', className)}>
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
            onCustomize={(initial) => {
              setKind('expense')
              setPrefill((p) => ({ initial, nonce: p.nonce + 1 }))
            }}
          />
        )}

        <AddEntryForm
          key={prefill.nonce}
          kind={kind}
          variant="card"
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
