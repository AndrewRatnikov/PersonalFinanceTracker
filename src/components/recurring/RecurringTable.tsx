import {
  ArrowRightLeft,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  Trash2,
} from 'lucide-react'

import type { Category, RecurringItem } from '@/lib/domain'
import type { RecurringStatus } from '@/lib/recurringList'
import { useT } from '@/i18n'
import { describeFrequency, formatRecurringAmount, nextUnhandledOccurrence } from '@/lib/recurrence'
import {
  formatNextDate,
  isOverdue,
  recurringDisplayName,
} from '@/lib/recurringList'
import { useSpaceAccess } from '@/lib/spaces/switcher'
import { cn } from '@/lib/utils'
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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

export interface RecurringTableProps {
  /** This page's rows, already sorted for the tab. */
  rows: Array<RecurringItem>
  tab: RecurringStatus
  today: string
  isLoading: boolean
  /** False when the space has no recurring items at all. */
  hasAnyItems: boolean
  /** Id of the next payment (Active tab badge); null when none. */
  nextPaymentId: string | null
  categoryOf: (item: RecurringItem) => Category | undefined
  isBusy: boolean
  readOnly?: boolean
  onAdd: () => void
  onEdit: (item: RecurringItem) => void
  onTogglePaused: (item: RecurringItem) => void
  onDelete: (item: RecurringItem) => void
  /** Only while a Family is held. */
  onMove?: (item: RecurringItem) => void
  moveLabel?: string
  moveDisabled?: boolean
}

const COLUMNS = 6

// 44 × 40 px touch targets on phones, 32 px icons from `md`.
const ICON_BUTTON_CLASS =
  'h-10 w-11 text-muted-foreground hover:bg-transparent md:h-8 md:w-8'

/**
 * The recurring list: a table from `md` up and a two-line list on phones,
 * built from the same rows (one DOM copy of every cell and button). Below `md`
 * each row is a CSS grid: line 1 holds the name and the amount, line 2 the
 * next date, the schedule and the actions.
 */
export function RecurringTable({
  rows,
  tab,
  today,
  isLoading,
  hasAnyItems,
  nextPaymentId,
  categoryOf,
  isBusy,
  readOnly: readOnlyProp = false,
  onAdd,
  onEdit,
  onTogglePaused,
  onDelete,
  onMove,
  moveLabel,
  moveDisabled = false,
}: RecurringTableProps) {
  const { t, lang } = useT()
  const access = useSpaceAccess()
  const readOnly = readOnlyProp || access.readOnly
  const locked = readOnly || isBusy
  const moveText = moveLabel ?? t('move.toFamily')

  const emptyText = !hasAnyItems
    ? t('recurring.empty')
    : tab === 'paused'
      ? t('recurring.emptyPaused')
      : tab === 'ended'
        ? t('recurring.emptyEnded')
        : t('recurring.empty')

  return (
    <Table className="max-md:block">
      <TableHeader className="hidden md:table-header-group">
        <TableRow className="bg-muted/50 hover:bg-muted/50 border-b">
          <TableHead className="pl-6 font-semibold">{t('recurring.table.next')}</TableHead>
          <TableHead className="font-semibold">{t('recurring.table.name')}</TableHead>
          <TableHead className="font-semibold">{t('recurring.table.kind')}</TableHead>
          <TableHead className="font-semibold">{t('recurring.table.repeats')}</TableHead>
          <TableHead className="text-right font-semibold">{t('common.amount')}</TableHead>
          <TableHead className="pr-6 text-right font-semibold">
            {t('common.actions')}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className="max-md:block">
        {isLoading ? (
          <TableRow data-testid="recurring-loading" className="max-md:flex">
            <TableCell
              colSpan={COLUMNS}
              className="p-12 text-center text-muted-foreground max-md:w-full"
            >
              <Loader2 className="w-8 h-8 animate-spin mx-auto text-primary" />
            </TableCell>
          </TableRow>
        ) : rows.length === 0 ? (
          <TableRow className="max-md:flex hover:bg-transparent">
            <TableCell
              colSpan={COLUMNS}
              data-testid="recurring-empty"
              className="p-12 text-center text-muted-foreground whitespace-normal max-md:w-full"
            >
              <div className="flex flex-col items-center gap-4">
                <p className="font-medium text-foreground">{emptyText}</p>
                {!hasAnyItems && (
                  <Button
                    type="button"
                    data-testid="recurring-empty-add"
                    onClick={onAdd}
                    disabled={readOnly}
                    className="min-h-11 sm:min-h-9"
                  >
                    <Plus />
                    {t('recurring.addTitle')}
                  </Button>
                )}
              </div>
            </TableCell>
          </TableRow>
        ) : (
          rows.map((item) => {
            const category = categoryOf(item)
            const name = recurringDisplayName(
              item,
              category,
              t('recurring.unknownCategory'),
            )
            const next = nextUnhandledOccurrence(item)
            const overdue = tab === 'active' && isOverdue(item, today)
            const isIncome = item.kind === 'income'
            const pauseLabel = item.paused
              ? t('recurring.row.resume')
              : t('recurring.row.pause')
            return (
              <TableRow
                key={item.id}
                data-testid="recurring-row"
                className={cn(
                  'group transition-colors hover:bg-muted/30',
                  'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 px-2 py-2 md:table-row md:p-0',
                  tab !== 'active' && 'opacity-60',
                )}
              >
                {/* Next */}
                <TableCell className="text-sm max-md:col-start-1 max-md:row-start-2 max-md:p-1 md:pl-6">
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    <span
                      data-testid="recurring-row-next"
                      className={cn(
                        'tabular-nums',
                        overdue ? 'text-destructive' : 'text-muted-foreground',
                      )}
                    >
                      {tab === 'ended' || next === null
                        ? t('recurring.row.ended')
                        : formatNextDate(next, today, lang)}
                    </span>
                    {overdue && item.mode === 'ask' && (
                      <Badge data-testid="recurring-row-due" variant="destructive">
                        {t('recurring.due')}
                      </Badge>
                    )}
                    {tab === 'active' && nextPaymentId === item.id && (
                      <Badge
                        data-testid="recurring-row-next-badge"
                        className="text-white"
                        style={{ background: 'var(--chart-accent)' }}
                      >
                        {t('recurring.nextBadge')}
                      </Badge>
                    )}
                  </span>
                </TableCell>

                {/* Name */}
                <TableCell className="text-sm font-medium max-md:col-span-2 max-md:col-start-1 max-md:row-start-1 max-md:whitespace-normal max-md:p-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-1.5">
                    <span aria-hidden="true">{category?.icon ?? '🔁'}</span>
                    <span data-testid="recurring-row-name" className="truncate">
                      {name}
                    </span>
                    {isIncome && (
                      <span className="text-xs font-normal text-muted-foreground md:hidden">
                        {`· ${t('recurring.incomeSuffix')}`}
                      </span>
                    )}
                  </div>
                  {category === undefined && (
                    <p
                      data-testid="recurring-row-category-missing"
                      className="text-xs font-normal whitespace-normal text-destructive"
                    >
                      {t('recurring.row.categoryMissing')}
                    </p>
                  )}
                </TableCell>

                {/* Kind */}
                <TableCell className="hidden md:table-cell">
                  <Badge
                    data-testid="recurring-row-kind"
                    variant="secondary"
                    className={cn(
                      isIncome &&
                        'bg-emerald-600/10 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-400',
                    )}
                  >
                    {isIncome
                      ? t('recurring.form.kindIncome')
                      : t('recurring.form.kindExpense')}
                  </Badge>
                </TableCell>

                {/* Repeats */}
                <TableCell className="text-sm text-muted-foreground max-md:col-start-2 max-md:row-start-2 max-md:min-w-0 max-md:whitespace-normal max-md:p-1 max-md:text-xs">
                  <span aria-hidden="true" className="mr-1 md:hidden">
                    ·
                  </span>
                  <span data-testid="recurring-row-frequency">
                    {describeFrequency(item)}
                  </span>
                  <span aria-hidden="true">{' · '}</span>
                  <span data-testid="recurring-row-mode">
                    {item.mode === 'auto'
                      ? t('recurring.row.auto')
                      : t('recurring.row.ask')}
                  </span>
                </TableCell>

                {/* Amount */}
                <TableCell className="text-right max-md:col-start-3 max-md:row-start-1 max-md:p-1">
                  <span
                    data-testid="recurring-row-amount"
                    className={cn(
                      'text-sm font-bold tabular-nums',
                      isIncome
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-foreground',
                    )}
                  >
                    {formatRecurringAmount(item.amount, item.currency)}
                  </span>
                </TableCell>

                {/* Actions */}
                <TableCell className="text-right max-md:col-start-3 max-md:row-start-2 max-md:p-0 md:pr-6">
                  <div
                    data-testid="recurring-row-actions"
                    className="flex items-center justify-end gap-0.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-opacity"
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      data-testid="recurring-edit-btn"
                      aria-label={t('recurring.row.edit')}
                      title={t('recurring.row.edit')}
                      onClick={() => onEdit(item)}
                      disabled={locked}
                      className={cn(ICON_BUTTON_CLASS, 'hover:text-primary')}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    {tab !== 'ended' && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        data-testid="recurring-pause-btn"
                        aria-label={pauseLabel}
                        title={pauseLabel}
                        onClick={() => onTogglePaused(item)}
                        disabled={locked}
                        className={cn(ICON_BUTTON_CLASS, 'hover:text-foreground')}
                      >
                        {item.paused ? (
                          <Play className="size-4" />
                        ) : (
                          <Pause className="size-4" />
                        )}
                      </Button>
                    )}
                    {onMove && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        data-testid="recurring-move-btn"
                        aria-label={moveText}
                        title={moveText}
                        onClick={() => onMove(item)}
                        disabled={locked || moveDisabled}
                        className={cn(ICON_BUTTON_CLASS, 'hover:text-primary')}
                      >
                        <ArrowRightLeft className="size-4" />
                      </Button>
                    )}
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          data-testid="recurring-delete-btn"
                          aria-label={t('recurring.row.delete')}
                          title={t('recurring.row.delete')}
                          disabled={locked}
                          className={cn(ICON_BUTTON_CLASS, 'hover:text-destructive')}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>{t('recurring.row.delete')}</AlertDialogTitle>
                          <AlertDialogDescription data-testid="recurring-delete-description">
                            {t('recurring.row.deleteQuestion', { name })}
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                          <AlertDialogAction
                            data-testid="recurring-delete-confirm"
                            onClick={() => onDelete(item)}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                          >
                            {t('common.delete')}
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </TableCell>
              </TableRow>
            )
          })
        )}
      </TableBody>
    </Table>
  )
}
