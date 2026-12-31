import {
  ArrowRightLeft,
  Edit2,
  Loader2,
  Repeat,
  Search,
  Trash2,
  WifiOff,
} from 'lucide-react'
import type { Currency, Expense, IncomeEntry } from '@/lib/domain'
import type { MemberDirectory } from '@/lib/memberStats'
import type { EntryKind, ListEntry } from '@/lib/transactionsList'
import { useT } from '@/i18n'
import { formatFullDate } from '@/i18n/format'
import { DEFAULT_MAIN_CURRENCY } from '@/lib/domain'
import { incomeSourceLabel } from '@/lib/incomeCategories'
import { useSpaceAccess } from '@/lib/spaces/switcher'
import { selectionKey } from '@/lib/transactionsList'
import { useOnlineStatus } from '@/lib/useOnlineStatus'
import { cn } from '@/lib/utils'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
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
import EntryAmount from '@/components/EntryAmount'
import { MemberChip } from '@/components/members/MemberChip'

interface EntriesTableProps {
  /** Expenses and income, already merged, filtered and paginated. */
  entries: Array<ListEntry>
  isLoading?: boolean
  isError?: boolean
  isDeleting?: boolean
  /** Amounts in other currencies show their main-currency value or "rate pending". */
  mainCurrency?: Currency
  /** The list's type filter; 'income' uses the income empty-state texts. */
  type?: EntryKind
  /** The row edit button: the page opens that kind's drawer in edit mode. */
  onEdit: (item: ListEntry) => void
  onDelete: (item: ListEntry) => void
  /** Family only: a member chip per row with a payer. */
  members?: MemberDirectory
  /** Row selection for a bulk move (only while a Family is held); keys `${kind}:${id}`. */
  selection?: {
    selected: ReadonlySet<string>
    onToggle: (key: string) => void
    onToggleAll: () => void
  }
  /** Per-row "Move to Family / Personal" action. */
  onMove?: (item: ListEntry) => void
  moveLabel?: string
  moveDisabled?: boolean
  /** A read-only Family copy: edit, delete, select and move are disabled. */
  readOnly?: boolean
}

// Per-kind texts and test ids; the testids keep the names the two old tables had.
const KIND_IDS = {
  expense: {
    row: 'transaction-row',
    select: 'transaction-select',
    recurring: 'transaction-recurring-icon',
    edit: 'transaction-edit-button',
    move: 'transaction-move-button',
    remove: 'transaction-delete-button',
  },
  income: {
    row: 'income-row',
    select: 'income-select',
    recurring: 'income-recurring-icon',
    edit: 'income-edit-button',
    move: 'income-move-button',
    remove: 'income-delete-button',
  },
} as const

/**
 * The merged money-in / money-out list: a table from `md` up and a list on
 * phones, built from the same rows (one DOM copy of every cell). Below `md`
 * each row is a CSS grid: the category and the amount, then the description
 * (at most two lines, no line at all without one), then the date; the actions
 * sit beside the last two, and the checkbox, when present, spans every line.
 */
export function EntriesTable({
  entries,
  isLoading = false,
  isError = false,
  isDeleting = false,
  mainCurrency = DEFAULT_MAIN_CURRENCY,
  type,
  onEdit,
  onDelete,
  members,
  selection,
  onMove,
  moveLabel,
  moveDisabled = false,
  readOnly: readOnlyProp = false,
}: EntriesTableProps) {
  const online = useOnlineStatus()
  const { t } = useT()
  const access = useSpaceAccess()
  const readOnly = readOnlyProp || access.readOnly
  const columns = selection ? 6 : 5
  const allSelected =
    selection !== undefined &&
    entries.length > 0 &&
    entries.every((item) => selection.selected.has(selectionKey(item)))
  const moveText = moveLabel ?? t('move.toFamily')
  const emptyTitle =
    type === 'income' ? t('income.emptyTitle') : t('transactions.emptyTitle')
  const emptyHint =
    type === 'income' ? t('income.emptyHint') : t('transactions.emptyHint')

  const expenseCategory = (tx: Expense) =>
    tx.category ? (
      <Badge variant="secondary" className="gap-1.5 font-medium">
        {tx.category.icon && <span>{tx.category.icon}</span>}
        {tx.category.name}
      </Badge>
    ) : (
      <span className="text-muted-foreground italic text-xs">
        {t('common.uncategorized')}
      </span>
    )

  const incomeCategory = (entry: IncomeEntry) => (
    <>
      {entry.category?.icon && <span className="mr-1.5">{entry.category.icon}</span>}
      {members && entry.paidBy !== undefined && (
        <span className="mr-1.5 inline-flex align-middle">
          <MemberChip memberId={entry.paidBy} directory={members} />
        </span>
      )}
      <span>{incomeSourceLabel(entry)}</span>
    </>
  )

  return (
    <Table data-testid="entries-table" className="max-md:block">
      <TableHeader className="hidden md:table-header-group">
        <TableRow className="bg-muted/50 hover:bg-muted/50 border-b">
          {selection && (
            <TableHead className="w-12 pl-3 pr-0">
              <label className="inline-flex size-11 items-center justify-center sm:size-auto">
                <input
                  type="checkbox"
                  data-testid="transactions-select-all"
                  aria-label={t('move.selectAll')}
                  checked={allSelected}
                  disabled={readOnly || entries.length === 0}
                  onChange={() => selection.onToggleAll()}
                  className="h-4 w-4"
                />
              </label>
            </TableHead>
          )}
          <TableHead className="pl-6 font-semibold">{t('common.date')}</TableHead>
          <TableHead className="font-semibold">{t('common.category')}</TableHead>
          <TableHead className="hidden md:table-cell font-semibold">
            {t('common.description')}
          </TableHead>
          <TableHead className="text-right font-semibold">{t('common.amount')}</TableHead>
          <TableHead className="pr-6 text-right font-semibold">
            {t('common.actions')}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className="max-md:block">
        {isLoading ? (
          <TableRow className="max-md:flex">
            <TableCell
              colSpan={columns}
              className="p-12 text-center text-muted-foreground max-md:w-full"
            >
              <Loader2 className="w-8 h-8 animate-spin mx-auto text-primary" />
            </TableCell>
          </TableRow>
        ) : isError ? (
          <TableRow className="max-md:flex">
            <TableCell
              colSpan={columns}
              className="p-12 text-center text-muted-foreground whitespace-normal max-md:w-full"
            >
              {online ? (
                <span className="text-destructive">
                  {t('transactions.loadFailed')}
                </span>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <WifiOff className="h-5 w-5" />
                  {t('transactions.offline')}
                </div>
              )}
            </TableCell>
          </TableRow>
        ) : entries.length === 0 ? (
          <TableRow className="max-md:flex hover:bg-transparent">
            <TableCell
              colSpan={columns}
              className="p-16 text-center text-muted-foreground whitespace-normal max-md:w-full"
            >
              <div className="flex flex-col items-center justify-center space-y-4">
                <div className="p-4 bg-muted rounded-full">
                  <Search className="w-8 h-8 text-muted-foreground opacity-50" />
                </div>
                <div className="space-y-1">
                  <p className="font-medium text-foreground">{emptyTitle}</p>
                  <p className="text-sm">{emptyHint}</p>
                </div>
              </div>
            </TableCell>
          </TableRow>
        ) : (
          entries.map((item) => {
            const { kind, entry } = item
            const ids = KIND_IDS[kind]
            const rowKey = `${kind}-${entry.id}`
            const key = selectionKey(item)
            const isIncome = item.kind === 'income'
            const editText = isIncome ? t('income.editTitle') : t('transactions.edit')
            const deleteText = isIncome ? t('income.delete') : t('transactions.delete')
            return (
              <TableRow
                key={rowKey}
                data-testid={ids.row}
                data-entry-key={rowKey}
                data-kind={kind}
                className={cn(
                  'group transition-colors hover:bg-muted/30',
                  'grid items-center gap-x-2 px-2 py-2 md:table-row md:p-0',
                  selection
                    ? 'grid-cols-[auto_minmax(0,1fr)_auto]'
                    : 'grid-cols-[minmax(0,1fr)_auto]',
                )}
              >
                {selection && (
                  <TableCell className="w-12 pl-3 pr-0 max-md:col-start-1 max-md:row-span-3 max-md:row-start-1 max-md:p-0">
                    <label className="inline-flex size-11 items-center justify-center sm:size-auto">
                      <input
                        type="checkbox"
                        data-testid={ids.select}
                        aria-label={t('move.selectRow')}
                        checked={selection.selected.has(key)}
                        disabled={readOnly}
                        onChange={() => selection.onToggle(key)}
                        className="h-4 w-4"
                      />
                    </label>
                  </TableCell>
                )}
                <TableCell
                  className={cn(
                    'text-sm text-muted-foreground max-md:row-start-3 max-md:p-1 max-md:text-xs md:pl-6',
                    selection ? 'max-md:col-start-2' : 'max-md:col-start-1',
                  )}
                >
                  {formatFullDate(entry.createdAt)}
                </TableCell>
                <TableCell
                  {...(isIncome ? { 'data-testid': 'income-row-category' } : {})}
                  className={cn(
                    'text-sm font-medium max-md:row-start-1 max-md:min-w-0 max-md:whitespace-normal max-md:p-1',
                    selection ? 'max-md:col-start-2' : 'max-md:col-start-1',
                  )}
                >
                  {item.kind === 'income' ? (
                    incomeCategory(item.entry)
                  ) : (
                    <>
                      {expenseCategory(item.entry)}
                      {members && item.entry.paidBy !== undefined && (
                        <span className="ml-1.5 inline-flex align-middle">
                          <MemberChip memberId={item.entry.paidBy} directory={members} />
                        </span>
                      )}
                    </>
                  )}
                  {entry.recurringId && (
                    <span
                      title={t('transactions.fromRecurring')}
                      data-testid={ids.recurring}
                      className="ml-1.5 inline-flex align-middle text-muted-foreground"
                    >
                      <Repeat size={12} />
                    </span>
                  )}
                </TableCell>
                <TableCell
                  data-testid="entry-description"
                  className={cn(
                    'text-sm text-muted-foreground md:truncate md:max-w-[240px]',
                    'max-md:row-start-2 max-md:min-w-0 max-md:whitespace-normal max-md:px-1 max-md:py-0',
                    selection ? 'max-md:col-start-2' : 'max-md:col-start-1',
                    !entry.description && 'max-md:hidden',
                  )}
                >
                  {entry.description ? (
                    <span className="max-md:line-clamp-2 max-md:wrap-anywhere">
                      {entry.description}
                    </span>
                  ) : (
                    <span className="opacity-30">-</span>
                  )}
                </TableCell>
                <TableCell
                  className={cn(
                    'text-sm font-bold text-right tabular-nums whitespace-normal break-words max-md:row-start-1 max-md:p-1',
                    selection ? 'max-md:col-start-3' : 'max-md:col-start-2',
                  )}
                >
                  {isIncome ? (
                    <EntryAmount
                      entry={entry}
                      mainCurrency={mainCurrency}
                      sign="+"
                      className="text-chart-positive"
                    />
                  ) : (
                    <EntryAmount entry={entry} mainCurrency={mainCurrency} />
                  )}
                </TableCell>
                <TableCell
                  className={cn(
                    'text-right max-md:self-end max-md:p-0 md:pr-6',
                    entry.description
                      ? 'max-md:row-span-2 max-md:row-start-2'
                      : 'max-md:row-start-3',
                    selection ? 'max-md:col-start-3' : 'max-md:col-start-2',
                  )}
                >
                  <div className="flex items-center justify-end gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-opacity">
                    <Button
                      variant="ghost"
                      size="icon"
                      data-testid={ids.edit}
                      onClick={() => onEdit(item)}
                      disabled={readOnly}
                      aria-label={editText}
                      title={editText}
                      className="h-8 w-8 text-muted-foreground hover:text-primary hover:bg-primary/10"
                    >
                      <Edit2 className="w-4 h-4" />
                    </Button>

                    {onMove && (
                      <Button
                        variant="ghost"
                        size="icon"
                        data-testid={ids.move}
                        disabled={readOnly || moveDisabled}
                        onClick={() => onMove(item)}
                        className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-muted"
                        aria-label={moveText}
                        title={moveText}
                      >
                        <ArrowRightLeft className="w-4 h-4" />
                      </Button>
                    )}

                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          data-testid={ids.remove}
                          disabled={isDeleting || readOnly}
                          className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          aria-label={deleteText}
                          title={deleteText}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>{t('transactions.deleteTitle')}</AlertDialogTitle>
                          <AlertDialogDescription>
                            {isIncome
                              ? t('income.deleteDescription')
                              : t('drawer.deleteDescription')}
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                          <AlertDialogAction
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
