import type { Currency } from '@/lib/domain'
import type { EntriesTotals, EntryKind } from '@/lib/transactionsList'
import { useT } from '@/i18n'
import { formatMoney, formatSignedMoney } from '@/i18n/format'
import ConversionPendingNote from '@/components/ConversionPendingNote'

export interface TransactionsSummaryProps {
  /** The list type; undefined = All (In · Out · Net). */
  type: EntryKind | undefined
  /** Totals of the whole filtered list, in the main currency. */
  totals: EntriesTotals
  mainCurrency: Currency
  fetchExchangeRates: boolean
}

// "In … · Out … · Net …" for the filtered list; a single type shows only its
// own figure. Entries without a main-currency amount are counted below.
export function TransactionsSummary({
  type,
  totals,
  mainCurrency,
  fetchExchangeRates,
}: TransactionsSummaryProps) {
  const { t, lang } = useT()

  const parts: Array<{ id: string; text: string }> = []
  if (type !== 'expense') {
    parts.push({
      id: 'transactions-summary-in',
      text: t('transactions.summary.in', {
        amount: formatMoney(totals.income, mainCurrency, lang),
      }),
    })
  }
  if (type !== 'income') {
    parts.push({
      id: 'transactions-summary-out',
      text: t('transactions.summary.out', {
        amount: formatMoney(totals.expenses, mainCurrency, lang),
      }),
    })
  }
  if (type === undefined) {
    parts.push({
      id: 'transactions-summary-net',
      text: t('transactions.summary.net', {
        amount: formatSignedMoney(totals.net, mainCurrency, lang),
      }),
    })
  }

  return (
    <div
      data-testid="transactions-summary"
      aria-label={t('transactions.summary.label')}
      className="mb-4 space-y-1"
    >
      <p className="text-sm font-medium text-foreground tabular-nums">
        {parts.map((part, index) => (
          <span key={part.id}>
            {index > 0 && (
              <span aria-hidden="true" className="text-muted-foreground">
                {' · '}
              </span>
            )}
            <span data-testid={part.id}>{part.text}</span>
          </span>
        ))}
      </p>
      <ConversionPendingNote
        count={totals.pending}
        fetchExchangeRates={fetchExchangeRates}
      />
    </div>
  )
}
