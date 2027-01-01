import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'

import { useT } from '@/i18n'
import {
  ERROR_REPORTS_QUERY_KEY,
  getErrorReportsEnabled,
  updateAppSettings,
} from '@/lib/appSettings'
import { discardWaitingReports } from '@/lib/errorReport'
import { Card, CardContent } from '@/components/ui/card'

// The switch for anonymous error reports (src/lib/errorReport.ts). A setting of
// this device, so it also works in a read-only Family.
export function ErrorReportsCard() {
  const { t } = useT()
  const queryClient = useQueryClient()
  const [saving, setSaving] = useState(false)
  const { data, isLoading } = useQuery({
    queryKey: ERROR_REPORTS_QUERY_KEY,
    queryFn: getErrorReportsEnabled,
  })
  const checked = data ?? true

  const toggle = async (next: boolean) => {
    if (!next) discardWaitingReports()
    setSaving(true)
    queryClient.setQueryData(ERROR_REPORTS_QUERY_KEY, next)
    try {
      await updateAppSettings({ errorReports: next })
    } catch (err) {
      queryClient.setQueryData(ERROR_REPORTS_QUERY_KEY, checked)
      console.error('Could not save the error reports setting:', err)
    } finally {
      setSaving(false)
      void queryClient.invalidateQueries({ queryKey: ERROR_REPORTS_QUERY_KEY })
    }
  }

  return (
    <Card
      data-testid="settings-error-reports-card"
      className="bg-card/50 border-border backdrop-blur-sm"
    >
      <CardContent className="flex flex-col gap-2">
        <label className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium text-foreground">
            {t('settings.data.errorReports')}
          </span>
          <input
            type="checkbox"
            role="switch"
            data-testid="settings-error-reports-switch"
            checked={checked}
            aria-checked={checked}
            disabled={isLoading || saving}
            onChange={(e) => void toggle(e.target.checked)}
            className="h-5 w-5 shrink-0 accent-primary"
          />
        </label>
        <p
          data-testid="settings-error-reports-help"
          className="text-xs text-muted-foreground"
        >
          {t('settings.data.errorReportsDescription')}
        </p>
        {/* A router link: a full page load would lock the vault. */}
        <Link
          to="/privacy"
          hash="error-reports"
          data-testid="settings-error-reports-link"
          className="self-start text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          {t('settings.data.errorReportsLink')}
        </Link>
      </CardContent>
    </Card>
  )
}
