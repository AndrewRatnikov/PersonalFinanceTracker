import { useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown } from 'lucide-react'

import type { AttentionItem, AttentionKind } from '@/lib/attention'
import type { BudgetStatus, BudgetWatchItem } from '@/lib/dashboardSummary'
import type {
  Category,
  Currency,
  RecurringItem,
  RecurringOccurrence,
} from '@/lib/domain'
import { useT } from '@/i18n'
import { formatAmount, formatMoney } from '@/i18n/format'
import { APP_SETTINGS_QUERY_KEY, getAppSettings } from '@/lib/appSettings'
import { buildAttentionItems } from '@/lib/attention'
import {
  BACKUP_REMINDER_QUERY_KEY,
  getBackupReminderStatus,
} from '@/lib/backupReminder'
import { shouldShowInstallHint } from '@/lib/installHint'
import { cn } from '@/lib/utils'
import { Card } from '@/components/ui/card'
import ConversionPendingNote from '@/components/ConversionPendingNote'
import { InstallHintCard } from '@/components/InstallHintCard'
import { BackupReminderBanner } from '@/components/index/BackupReminderBanner'
import { DueRecurringItem } from '@/components/index/DueRecurringItem'
import { RecoveryKeyBanner } from '@/components/index/RecoveryKeyBanner'

interface AttentionRowProps {
  due: ReadonlyArray<RecurringOccurrence>
  expenseCategories: Array<Category>
  incomeCategories: Array<Category>
  budgetWatch: ReadonlyArray<BudgetWatchItem>
  pendingCount: number
  fetchExchangeRates: boolean
  mainCurrency: Currency
}

const BAR_COLOR: Record<BudgetStatus, string> = {
  ok: 'bg-chart-accent',
  warning: 'bg-amber-500',
  over: 'bg-destructive',
}

/** Messages hidden by the user before their query refetches. */
type HideableKind = Extract<AttentionKind, 'install-hint' | 'backup-reminder'>

// Every Home message folds into this one row: a full-width toggle with the
// count, collapsed on every mount, that expands into the list in place. The
// row decides visibility itself (the banners only report onHide), so the
// count is right before it is expanded. Nothing renders with 0 items.
export function AttentionRow({
  due,
  expenseCategories,
  incomeCategories,
  budgetWatch,
  pendingCount,
  fetchExchangeRates,
  mainCurrency,
}: AttentionRowProps) {
  const { t, plural } = useT()
  const listId = useId()
  const [expanded, setExpanded] = useState(false)
  const [installHintAllowed] = useState(() => shouldShowInstallHint())
  const [hidden, setHidden] = useState<ReadonlySet<HideableKind>>(
    () => new Set(),
  )
  const hide = (kind: HideableKind) =>
    setHidden((prev) => new Set(prev).add(kind))

  // Same keys as the banners, so React Query shares the requests.
  const { data: settings } = useQuery({
    queryKey: APP_SETTINGS_QUERY_KEY,
    queryFn: getAppSettings,
  })
  const { data: backup } = useQuery({
    queryKey: BACKUP_REMINDER_QUERY_KEY,
    queryFn: () => getBackupReminderStatus(),
  })

  const items = buildAttentionItems({
    installHint:
      installHintAllowed &&
      settings !== undefined &&
      settings.installHintDismissed !== true &&
      !hidden.has('install-hint'),
    recoveryKey: settings?.recoveryKeyConfirmed === false,
    backupReminder: backup?.show === true && !hidden.has('backup-reminder'),
    due,
    budgetWatch,
    pendingCount,
  })

  if (items.length === 0) return null

  const categoryMaps: Record<RecurringItem['kind'], Map<string, Category>> = {
    expense: new Map(expenseCategories.map((c) => [c.id, c])),
    income: new Map(incomeCategories.map((c) => [c.id, c])),
  }
  const nameOf = (item: RecurringItem) =>
    item.description ||
    categoryMaps[item.kind].get(item.categoryId)?.name ||
    t('recurring.unknownCategory')

  const renderItem = (item: AttentionItem) => {
    switch (item.kind) {
      case 'install-hint':
        return <InstallHintCard onHide={() => hide('install-hint')} />
      case 'recovery-key':
        return <RecoveryKeyBanner />
      case 'backup-reminder':
        return <BackupReminderBanner onHide={() => hide('backup-reminder')} />
      case 'recurring-due':
        return (
          <DueRecurringItem
            occurrence={item.occurrence}
            name={nameOf(item.occurrence.item)}
          />
        )
      case 'budget': {
        const budget = item.budget
        return (
          <div
            className="flex flex-col gap-1.5"
            data-testid="budget-watch-item"
            data-status={budget.status}
            data-category-id={budget.categoryId}
          >
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0 font-medium break-words">
                {budget.name}
              </span>
              <span className="shrink-0 text-muted-foreground tabular-nums">
                {`${formatAmount(budget.spent)} / ${formatMoney(budget.limit, mainCurrency)}`}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={cn('h-full rounded-full', BAR_COLOR[budget.status])}
                style={{ width: `${Math.min(budget.ratio, 1) * 100}%` }}
                data-testid="budget-watch-bar"
              />
            </div>
          </div>
        )
      }
      case 'conversion-pending':
        return (
          <ConversionPendingNote
            count={item.count}
            fetchExchangeRates={fetchExchangeRates}
          />
        )
    }
  }

  return (
    <Card data-testid="attention-row" className="gap-0 overflow-hidden py-0">
      <button
        type="button"
        data-testid="attention-toggle"
        aria-expanded={expanded}
        aria-controls={listId}
        onClick={() => setExpanded((open) => !open)}
        className="flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium hover:bg-accent/50"
      >
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full bg-amber-500"
        />
        <span data-testid="attention-count" className="min-w-0 flex-1 break-words">
          {plural('dashboard.attention', items.length)}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'h-4 w-4 shrink-0 text-muted-foreground transition-transform',
            expanded && 'rotate-180',
          )}
        />
      </button>
      {expanded && (
        <ul
          id={listId}
          data-testid="attention-list"
          className="flex flex-col gap-3 border-t px-4 py-3 [&_[data-slot=card]]:shadow-none"
        >
          {items.map((item) => (
            <li key={item.key} data-testid="attention-item" data-kind={item.kind}>
              {renderItem(item)}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
