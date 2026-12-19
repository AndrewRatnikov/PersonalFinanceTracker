import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import type { RecurringOccurrence } from '@/lib/domain'
import { useT } from '@/i18n'
import { errorMessage } from '@/i18n/errors'
import { currencyLabel, formatFullDate } from '@/i18n/format'
import { useSpaceDb } from '@/lib/spaces/react'
import { useSpaceAccess } from '@/lib/spaces/switcher'
import { Button } from '@/components/ui/button'

const RECURRING_QUERY_KEYS = [
  ['recurring'],
  ['expenses'],
  ['income'],
  ['analytics'],
]

// One due ask-mode recurring occurrence in the attention row: the amount may
// be changed, then Add creates the record and Skip passes it by. The refetch
// of ['recurring'] drops the occurrence from the row.
export function DueRecurringItem({
  occurrence,
  name,
}: {
  occurrence: RecurringOccurrence
  name: string
}) {
  const { item, occurrenceDate } = occurrence
  const queryClient = useQueryClient()
  const db = useSpaceDb()
  const { t } = useT()
  // A read-only Family copy shows its due items but can't add or skip them.
  const { readOnly } = useSpaceAccess()
  const [amountText, setAmountText] = useState<string | null>(null)

  const onDone = () => {
    for (const queryKey of RECURRING_QUERY_KEYS) {
      void queryClient.invalidateQueries({ queryKey })
    }
  }
  const onFailed = (error: Error) => {
    toast.error(errorMessage(error))
  }

  const confirmMutation = useMutation({
    mutationFn: (amount: number) =>
      db.confirmRecurringOccurrence(
        item.id,
        occurrenceDate,
        amount === item.amount ? undefined : { amount },
      ),
    onSuccess: onDone,
    onError: onFailed,
  })
  const skipMutation = useMutation({
    mutationFn: () => db.skipRecurringOccurrence(item.id, occurrenceDate),
    onSuccess: onDone,
    onError: onFailed,
  })

  const busy = confirmMutation.isPending || skipMutation.isPending || readOnly

  const handleAdd = () => {
    const amount = amountText === null ? item.amount : Number(amountText)
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error(t('errors.validation.amountPositive'))
      return
    }
    confirmMutation.mutate(amount)
  }

  return (
    <div
      data-testid="recurring-due-row"
      className="flex flex-wrap items-center gap-2"
    >
      <div className="min-w-[8rem] flex-1">
        <p className="text-sm font-medium break-words">{name}</p>
        <p className="text-xs text-muted-foreground">
          {formatFullDate(occurrenceDate)}
        </p>
      </div>
      <div className="flex items-center gap-1">
        <input
          aria-label={t('common.amount')}
          data-testid="recurring-due-amount"
          type="number"
          step="0.01"
          min="0.01"
          value={amountText ?? String(item.amount)}
          onChange={(e) => setAmountText(e.target.value)}
          disabled={busy}
          className="h-9 w-24 rounded-md border border-input bg-background px-2 text-base sm:text-sm"
        />
        <span className="text-xs text-muted-foreground">
          {currencyLabel(item.currency)}
        </span>
      </div>
      <div className="flex gap-1">
        <Button
          type="button"
          size="sm"
          data-testid="recurring-due-add"
          onClick={handleAdd}
          disabled={busy}
        >
          {t('common.add')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid="recurring-due-skip"
          onClick={() => skipMutation.mutate()}
          disabled={busy}
        >
          {t('recurring.skip')}
        </Button>
      </div>
    </div>
  )
}
