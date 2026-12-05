import type { MemberFilterOption } from '@/lib/memberStats'
import { useT } from '@/i18n'

interface MemberSegmentsProps {
  value: string
  onChange: (value: string) => void
  options: ReadonlyArray<MemberFilterOption>
}

// Family member filter for Analytics: a sideways-scrolling segmented group.
function MemberSegments({ value, onChange, options }: MemberSegmentsProps) {
  const { t } = useT()
  return (
    <div data-testid="analytics-member-filter" className="flex min-w-0 flex-col gap-1.5">
      <span className="text-sm text-muted-foreground">{t('members.member')}</span>
      <div className="overflow-x-auto">
        <div role="group" aria-label={t('members.member')} className="inline-flex gap-1 rounded-lg bg-muted p-1">
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              data-testid="analytics-member-segment"
              data-value={option.value}
              aria-pressed={option.value === value}
              onClick={() => onChange(option.value)}
              className="min-h-9 shrink-0 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

export default MemberSegments
