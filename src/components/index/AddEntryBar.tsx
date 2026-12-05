import { useEffect, useLayoutEffect, useRef } from 'react'
import { Minus, Plus, X } from 'lucide-react'

import type { Category, Currency, Expense, IncomeEntry } from '@/lib/domain'
import type { ExpenseDrawerInitial } from '@/lib/expenseDraft'
import type { EntryKind } from '@/components/index/AddEntryForm'
import { useT } from '@/i18n'
import { useSpaceAccess } from '@/lib/spaces/switcher'
import { useCloseOnBack } from '@/lib/useCloseOnBack'
import { useKeyboardInset } from '@/lib/useKeyboardInset'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet'
import { AddEntryForm } from '@/components/index/AddEntryForm'
import { RepeatLastChips } from '@/components/index/RepeatLastChips'
import { PAGE_FRAME_CLASS } from '@/components/PageContainer'

/** The open add sheet: one at a time; a new nonce starts a fresh form. */
export interface AddSheetState {
  kind: EntryKind
  initial?: ExpenseDrawerInitial
  nonce: number
}

interface AddEntryBarProps {
  expenseCategories: Array<Category>
  incomeCategories: Array<Category>
  expenses: Array<Expense>
  income: Array<IncomeEntry>
  mainCurrency: Currency
  sheet: AddSheetState | null
  onSheetChange: (sheet: AddSheetState | null) => void
  /** The bar's height, so the page can pad its last row clear of it. */
  onHeightChange?: (px: number) => void
}

const useIsoLayoutEffect =
  typeof window === 'undefined' ? useEffect : useLayoutEffect

let nonceCounter = 0
const nextNonce = () => ++nonceCounter

// Home on phones: a fixed bottom bar (Repeat last chips, Add expense, Add
// income) that opens the add form in a bottom sheet. The sheet's state is
// held by the Dashboard; every close route ends in onSheetChange(null).
export function AddEntryBar({
  expenseCategories,
  incomeCategories,
  expenses,
  income,
  mainCurrency,
  sheet,
  onSheetChange,
  onHeightChange,
}: AddEntryBarProps) {
  const { t } = useT()
  const { readOnly } = useSpaceAccess()
  const barRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const heightRef = useRef(onHeightChange)
  useEffect(() => {
    heightRef.current = onHeightChange
  })

  useIsoLayoutEffect(() => {
    const bar = barRef.current
    if (!bar) return undefined
    const report = () => heightRef.current?.(bar.getBoundingClientRect().height)
    report()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(() => report())
    observer.observe(bar)
    return () => observer.disconnect()
  }, [])

  const close = () => onSheetChange(null)
  useCloseOnBack(sheet !== null, close)

  // iOS Safari keeps the layout viewport when the keyboard opens, so the
  // bottom sheet would sit behind it: lift it by the covered strip, cap it to
  // the visible area and keep the focused field in view.
  const keyboard = useKeyboardInset(sheet !== null)
  const keyboardOpen = keyboard.bottom > 0
  useEffect(() => {
    if (!keyboardOpen) return
    const focused = document.activeElement
    if (focused instanceof HTMLElement && contentRef.current?.contains(focused)) {
      focused.scrollIntoView({ block: 'nearest' })
    }
  }, [keyboardOpen, keyboard.bottom, keyboard.visibleHeight])

  const open = (kind: EntryKind, initial?: ExpenseDrawerInitial) => {
    const next: AddSheetState = { kind, nonce: nextNonce() }
    if (initial) next.initial = initial
    onSheetChange(next)
  }

  const kind = sheet?.kind ?? 'expense'
  const title =
    kind === 'expense' ? t('dashboard.addExpense') : t('dashboard.addIncome')

  return (
    <>
      <div
        ref={barRef}
        data-testid="add-bar"
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur supports-backdrop-filter:bg-background/80"
      >
        <div className={cn(PAGE_FRAME_CLASS, 'flex flex-col gap-3')}>
          <RepeatLastChips
            expenses={expenses}
            categories={expenseCategories}
            onCustomize={(initial) => open('expense', initial)}
          />
          <div className="grid grid-cols-2 gap-3">
            <Button
              type="button"
              data-testid="add-bar-expense"
              variant="default"
              disabled={readOnly}
              onClick={() => open('expense')}
              className="h-auto min-h-[52px] whitespace-normal leading-tight text-base font-semibold"
            >
              <Minus className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t('dashboard.addExpense')}</span>
            </Button>
            <Button
              type="button"
              data-testid="add-bar-income"
              variant="outline"
              disabled={readOnly}
              onClick={() => open('income')}
              className="h-auto min-h-[52px] whitespace-normal leading-tight text-base font-semibold"
            >
              <Plus className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t('dashboard.addIncome')}</span>
            </Button>
          </div>
        </div>
      </div>

      <Sheet
        open={sheet !== null}
        onOpenChange={(next) => {
          if (!next) close()
        }}
      >
        {sheet !== null && (
          <SheetContent
            ref={contentRef}
            side="bottom"
            showCloseButton={false}
            data-testid="add-sheet"
            onOpenAutoFocus={(e) => {
              // Amount first (the form autofocuses it); without categories,
              // the close button.
              e.preventDefault()
              const content = contentRef.current
              const target =
                content?.querySelector<HTMLElement>(
                  '[data-testid="add-entry-amount"]',
                ) ??
                content?.querySelector<HTMLElement>(
                  '[data-testid="add-sheet-close"]',
                )
              target?.focus()
            }}
            data-keyboard-open={keyboardOpen || undefined}
            style={
              keyboardOpen
                ? {
                    bottom: keyboard.bottom,
                    maxHeight:
                      keyboard.visibleHeight !== null
                        ? `calc(${keyboard.visibleHeight}px - 1rem)`
                        : undefined,
                    paddingBottom: 0,
                  }
                : undefined
            }
            className="max-h-[90dvh] gap-0 overflow-y-auto overscroll-contain rounded-t-xl pb-[env(safe-area-inset-bottom)]"
          >
            <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-2">
              <SheetTitle
                data-testid="add-sheet-title"
                className="text-lg font-bold"
              >
                {title}
              </SheetTitle>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                data-testid="add-sheet-close"
                aria-label={t('dashboard.closeSheet')}
                onClick={close}
              >
                <X aria-hidden="true" />
              </Button>
            </div>
            <SheetDescription className="sr-only">{title}</SheetDescription>
            <div className="px-4 pt-2 pb-6">
              <AddEntryForm
                key={sheet.nonce}
                kind={sheet.kind}
                variant="sheet"
                categories={
                  sheet.kind === 'expense' ? expenseCategories : incomeCategories
                }
                mainCurrency={mainCurrency}
                entries={sheet.kind === 'expense' ? expenses : income}
                initial={sheet.initial}
                onSaved={close}
              />
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  )
}
