import type { BudgetWatchItem } from '@/lib/dashboardSummary'
import type { RecurringOccurrence } from '@/lib/domain'

export type AttentionKind =
  | 'install-hint'
  | 'recovery-key'
  | 'backup-reminder'
  | 'recurring-due'
  | 'budget'
  | 'conversion-pending'

export type AttentionItem =
  | { kind: 'install-hint'; key: string }
  | { kind: 'recovery-key'; key: string }
  | { kind: 'backup-reminder'; key: string }
  | { kind: 'recurring-due'; key: string; occurrence: RecurringOccurrence }
  | { kind: 'budget'; key: string; budget: BudgetWatchItem }
  | { kind: 'conversion-pending'; key: string; count: number }

export interface AttentionInput {
  installHint: boolean
  recoveryKey: boolean
  backupReminder: boolean
  due: ReadonlyArray<RecurringOccurrence>
  /** All statuses; ok ones are dropped. */
  budgetWatch: ReadonlyArray<BudgetWatchItem>
  pendingCount: number
}

/**
 * Every Home message as one ordered list: install hint, recovery key, backup,
 * due recurring occurrences, budgets at warning or over, conversion note.
 * The attention row's count is the list's length.
 */
export function buildAttentionItems(input: AttentionInput): Array<AttentionItem> {
  const items: Array<AttentionItem> = []
  if (input.installHint) items.push({ kind: 'install-hint', key: 'install-hint' })
  if (input.recoveryKey) items.push({ kind: 'recovery-key', key: 'recovery-key' })
  if (input.backupReminder) {
    items.push({ kind: 'backup-reminder', key: 'backup-reminder' })
  }
  for (const occurrence of input.due) {
    items.push({
      kind: 'recurring-due',
      key: `recurring-due:${occurrence.item.id}:${occurrence.occurrenceDate}`,
      occurrence,
    })
  }
  for (const budget of input.budgetWatch) {
    if (budget.status === 'ok') continue
    items.push({ kind: 'budget', key: `budget:${budget.categoryId}`, budget })
  }
  if (input.pendingCount > 0) {
    items.push({
      kind: 'conversion-pending',
      key: 'conversion-pending',
      count: input.pendingCount,
    })
  }
  return items
}
