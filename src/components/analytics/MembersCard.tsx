import type { Currency } from '@/lib/domain'
import type { MemberDirectory, MemberTotal } from '@/lib/memberStats'
import { useT } from '@/i18n'
import { formatMoney, formatShare } from '@/i18n/format'
import { memberInitials, memberLabel } from '@/lib/memberStats'
import { cn } from '@/lib/utils'
import { Card } from '@/components/ui/card'

interface MembersCardProps {
  expense: Array<MemberTotal>
  income: Array<MemberTotal>
  directory: MemberDirectory
  mainCurrency: Currency
  className?: string
}

function MemberBlock({
  testId,
  title,
  rows,
  directory,
  mainCurrency,
}: {
  testId: string
  title: string
  rows: Array<MemberTotal>
  directory: MemberDirectory
  mainCurrency: Currency
}) {
  const { lang } = useT()
  return (
    <section data-testid={testId} className="flex flex-col gap-2">
      <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
      <ul className="flex flex-col gap-1">
        {rows.map((row) => {
          const info = directory.byId.get(row.memberId)
          const label = memberLabel(directory, info ? row.memberId : undefined)
          return (
            <li
              key={row.memberId}
              data-testid="analytics-member-row"
              data-member-id={row.memberId}
              className="flex items-center gap-3 py-1.5"
            >
              <span
                aria-hidden="true"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-background"
                style={{ background: info ? info.color : 'var(--muted-foreground)' }}
              >
                {info ? memberInitials(info.displayName) : '?'}
              </span>
              <span className="min-w-0 flex-1 text-sm break-words">{label}</span>
              <span data-testid="analytics-member-amount" className="shrink-0 text-sm font-semibold tabular-nums">
                {formatMoney(row.total, mainCurrency, lang)}
              </span>
              <span
                data-testid="analytics-member-share"
                className="w-10 shrink-0 text-right text-xs text-muted-foreground tabular-nums"
              >
                {formatShare(row.share * 100, lang)}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// Family: who spent and who earned in the period (shown with the All filter).
function MembersCard({ expense, income, directory, mainCurrency, className }: MembersCardProps) {
  const { t } = useT()
  return (
    <Card data-testid="analytics-members" className={cn('min-w-0 gap-4 p-4 md:p-6', className)}>
      <h2 className="text-base font-semibold">{t('analytics.members.title')}</h2>
      {expense.length > 0 && (
        <MemberBlock
          testId="analytics-members-expense"
          title={t('analytics.members.expenses')}
          rows={expense}
          directory={directory}
          mainCurrency={mainCurrency}
        />
      )}
      {income.length > 0 && (
        <MemberBlock
          testId="analytics-members-income"
          title={t('analytics.members.income')}
          rows={income}
          directory={directory}
          mainCurrency={mainCurrency}
        />
      )}
    </Card>
  )
}

export default MembersCard
