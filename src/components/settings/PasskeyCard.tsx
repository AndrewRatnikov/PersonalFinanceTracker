import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FingerprintPattern, Loader2 } from 'lucide-react'
import { toast } from 'sonner'

import { t as translateNow, useT } from '@/i18n'
import { errorMessage } from '@/i18n/errors'
import { isPasskeySupported } from '@/lib/passkey/webauthn'
import { VaultError } from '@/lib/vault'
import { disablePasskey, enablePasskey, getPasskeyStatus } from '@/lib/vaultPasskey'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const PASSKEY_STATUS_QUERY_KEY = ['passkey-status'] as const

// Logs only the error's name: passkey code never logs the error object.
function messageOf(err: unknown): string {
  if (err instanceof VaultError) return errorMessage(err)
  console.error('Passkey setting failed:', err instanceof Error ? err.name : typeof err)
  return translateNow('errors.unexpected')
}

function isUnsupported(err: unknown): boolean {
  return err instanceof VaultError && err.code === 'passkey-unsupported'
}

interface EnableDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

function EnablePasskeyDialog({ open, onOpenChange }: EnableDialogProps) {
  const queryClient = useQueryClient()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [unsupported, setUnsupported] = useState(false)
  const [pending, setPending] = useState(false)
  const { t } = useT()

  useEffect(() => {
    if (!open) {
      setPassword('')
      setError(null)
      setUnsupported(false)
    }
  }, [open])

  const handleOpenChange = (next: boolean) => {
    if (pending) return
    onOpenChange(next)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length === 0 || pending) return
    setError(null)
    setUnsupported(false)
    setPending(true)
    try {
      await enablePasskey(password)
      onOpenChange(false)
      toast.success(t('toasts.passkeyOn'))
    } catch (err) {
      setError(messageOf(err))
      setUnsupported(isUnsupported(err))
    } finally {
      setPending(false)
      void queryClient.invalidateQueries({ queryKey: PASSKEY_STATUS_QUERY_KEY })
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent data-testid="security-passkey-enable-dialog">
        <form className="flex flex-col gap-6" onSubmit={(e) => void handleSubmit(e)}>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('settings.security.passkey.enableTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('settings.security.passkey.enableDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="passkey-enable-password">{t('vault.password')}</Label>
              <Input
                id="passkey-enable-password"
                data-testid="security-passkey-password-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                disabled={pending}
              />
            </div>
            {error && (
              <p
                data-testid="security-passkey-enable-error"
                className="text-sm text-destructive"
              >
                {error}
              </p>
            )}
            {unsupported && (
              <p
                data-testid="security-passkey-unsupported-hint"
                className="text-sm text-muted-foreground"
              >
                {t('settings.security.passkey.unsupportedHint')}
              </p>
            )}
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel
              type="button"
              data-testid="security-passkey-enable-cancel"
              disabled={pending}
            >
              {t('common.cancel')}
            </AlertDialogCancel>
            {/* A plain submit Button, so the dialog stays open while it runs. */}
            <Button
              type="submit"
              data-testid="security-passkey-enable-submit"
              disabled={password.length === 0 || pending}
            >
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('settings.security.passkey.enableSubmit')}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function DisablePasskeyDialog({ open, onOpenChange }: EnableDialogProps) {
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const { t } = useT()

  useEffect(() => {
    if (!open) setError(null)
  }, [open])

  const handleOpenChange = (next: boolean) => {
    if (pending) return
    onOpenChange(next)
  }

  const handleConfirm = async () => {
    if (pending) return
    setError(null)
    setPending(true)
    try {
      await disablePasskey()
      onOpenChange(false)
      toast.success(t('toasts.passkeyOff'))
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setPending(false)
      void queryClient.invalidateQueries({ queryKey: PASSKEY_STATUS_QUERY_KEY })
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent data-testid="security-passkey-disable-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('settings.security.passkey.disableTitle')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('settings.security.passkey.disableDescription')}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {error && (
          <p
            data-testid="security-passkey-disable-error"
            className="text-sm text-destructive"
          >
            {error}
          </p>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel data-testid="security-passkey-disable-cancel" disabled={pending}>
            {t('common.cancel')}
          </AlertDialogCancel>
          {/* A plain Button, so the dialog stays open while it runs. */}
          <Button
            type="button"
            variant="destructive"
            data-testid="security-passkey-disable-confirm"
            disabled={pending}
            onClick={() => void handleConfirm()}
          >
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {t('settings.security.passkey.turnOff')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

// Settings → Security: per-device passkey unlock (spec §4.6). SecurityTab
// renders it only behind ENABLE_PASSKEY_UNLOCK.
export function PasskeyCard() {
  const { data: status, isError } = useQuery({
    queryKey: PASSKEY_STATUS_QUERY_KEY,
    queryFn: getPasskeyStatus,
  })
  const [supported, setSupported] = useState<boolean | null>(null)
  const [enableOpen, setEnableOpen] = useState(false)
  const [disableOpen, setDisableOpen] = useState(false)
  const { t } = useT()

  useEffect(() => {
    let cancelled = false
    isPasskeySupported()
      .then((value) => {
        if (!cancelled) setSupported(value)
      })
      .catch(() => {
        if (!cancelled) setSupported(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  let content: React.ReactNode = null
  if (isError) {
    content = (
      <p data-testid="security-passkey-status-error" className="text-sm text-destructive">
        {t('errors.unexpected')}
      </p>
    )
  } else if (status === 'enrolled') {
    content = (
      <>
        <p data-testid="security-passkey-on" className="text-sm text-muted-foreground">
          {t('settings.security.passkey.on')}
        </p>
        <Button
          type="button"
          variant="outline"
          data-testid="security-passkey-disable"
          onClick={() => setDisableOpen(true)}
        >
          {t('settings.security.passkey.turnOff')}
        </Button>
      </>
    )
  } else if (status === 'none' && supported === false) {
    content = (
      <p data-testid="security-passkey-unavailable" className="text-sm text-muted-foreground">
        {t('settings.security.passkey.unavailable')}
      </p>
    )
  } else if (status === 'none' && supported === true) {
    content = (
      <>
        <CardDescription data-testid="security-passkey-description">
          {t('settings.security.passkey.description')}
        </CardDescription>
        <Button
          type="button"
          data-testid="security-passkey-enable"
          onClick={() => setEnableOpen(true)}
        >
          {t('settings.security.passkey.turnOn')}
        </Button>
      </>
    )
  }

  return (
    <Card data-testid="security-passkey-card">
      <CardHeader>
        <div className="flex items-center gap-2">
          <FingerprintPattern className="h-4 w-4 text-muted-foreground" />
          <CardTitle>{t('settings.security.passkey.title')}</CardTitle>
        </div>
      </CardHeader>
      {content !== null && (
        <CardContent className="flex flex-col items-start gap-4">{content}</CardContent>
      )}
      <EnablePasskeyDialog open={enableOpen} onOpenChange={setEnableOpen} />
      <DisablePasskeyDialog open={disableOpen} onOpenChange={setDisableOpen} />
    </Card>
  )
}
