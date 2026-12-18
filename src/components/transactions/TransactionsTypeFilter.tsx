import type { MessageKey } from '@/i18n'
import type { EntryKind } from '@/lib/transactionsList'
import { useT } from '@/i18n'

// The same chip look as Analytics' segmented controls (PeriodBar).
const CHIP_CLASS =
  'min-h-9 shrink-0 rounded-md px-3 py-1.5 text-sm font-medium whitespace-normal text-muted-foreground transition-colors aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm'

const OPTIONS: ReadonlyArray<{ value: 'all' | EntryKind; label: MessageKey }> = [
  { value: 'all', label: 'transactions.type.all' },
  { value: 'expense', label: 'transactions.type.expense' },
  { value: 'income', label: 'transactions.type.income' },
]

export interface TransactionsTypeFilterProps {
  /** The list type; undefined = All. */
  value: EntryKind | undefined
  onChange: (next: EntryKind | undefined) => void
}

// All / Expenses / Income as an aria-pressed button group (not tabs: it
// filters one list, it doesn't switch panels).
export function TransactionsTypeFilter({ value, onChange }: TransactionsTypeFilterProps) {
  const { t } = useT()
  const current = value ?? 'all'
  return (
    <div
      role="group"
      data-testid="transactions-type-filter"
      aria-label={t('transactions.type.label')}
      className="inline-flex gap-1 rounded-lg bg-muted p-1"
    >
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          data-testid={`transactions-type-${option.value}`}
          aria-pressed={current === option.value}
          className={CHIP_CLASS}
          onClick={() => onChange(option.value === 'all' ? undefined : option.value)}
        >
          {t(option.label)}
        </button>
      ))}
    </div>
  )
}
