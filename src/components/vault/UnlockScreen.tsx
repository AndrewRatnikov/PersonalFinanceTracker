import { useEffect, useState } from 'react'
import { FingerprintPattern, Loader2, Lock } from 'lucide-react'

import type { UnlockResult } from '@/lib/vault'
import { useT } from '@/i18n'
import { errorMessage } from '@/i18n/errors'
import { ENABLE_PASSKEY_UNLOCK } from '@/lib/featureFlags'
import { isPasskeySupported } from '@/lib/passkey/webauthn'
import { VaultError, unlockWithPassword } from '@/lib/vault'
import { getPasskeyStatus, unlockWithPasskey } from '@/lib/vaultPasskey'
import { LanguageToggle } from '@/components/LanguageToggle'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface UnlockScreenProps {
  // True for a v1 store: it has no recovery key, so no "Forgot password?".
  legacy: boolean
  onUnlocked: (result: UnlockResult) => void
  onForgotPassword: () => void
}

export function UnlockScreen({
  legacy,
  onUnlocked,
  onForgotPassword,
}: UnlockScreenProps) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [passkeyShown, setPasskeyShown] = useState(false)
  const [passkeyPending, setPasskeyPending] = useState(false)
  const { t } = useT()
  const busy = pending || passkeyPending

  // Only reads whether to offer the button. WebAuthn itself runs from the
  // click handler: Safari allows it only in a user gesture.
  useEffect(() => {
    if (!ENABLE_PASSKEY_UNLOCK || legacy) return
    let cancelled = false
    Promise.all([getPasskeyStatus(), isPasskeySupported()])
      .then(([status, supported]) => {
        if (!cancelled) setPasskeyShown(status === 'enrolled' && supported)
      })
      .catch(() => {
        if (!cancelled) setPasskeyShown(false)
      })
    return () => {
      cancelled = true
    }
  }, [legacy])

  const handlePasskey = async () => {
    setError(null)
    setPasskeyPending(true)
    try {
      const result = await unlockWithPasskey()
      onUnlocked(result)
    } catch (err) {
      if (err instanceof VaultError) {
        if (err.code === 'passkey-cancelled') return
        if (err.code === 'passkey-stale') setPasskeyShown(false)
        setError(errorMessage(err))
      } else {
        console.error('Passkey unlock failed:', err instanceof Error ? err.name : typeof err)
        setError(t('errors.unexpected'))
      }
    } finally {
      setPasskeyPending(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setPending(true)
    try {
      const result = await unlockWithPassword(password)
      onUnlocked(result)
    } catch (err) {
      if (err instanceof VaultError) {
        setError(errorMessage(err))
      } else {
        console.error(err)
        setError(t('errors.unexpected'))
      }
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm">
      <Card className="w-full max-w-sm mx-4" data-testid="unlock-screen">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-muted-foreground" />
            <CardTitle>{t('vault.unlock.title')}</CardTitle>
            <LanguageToggle testId="unlock-language" className="ml-auto" />
          </div>
          <CardDescription>
            {legacy ? t('vault.unlock.descriptionLegacy') : t('vault.unlock.description')}
          </CardDescription>
        </CardHeader>

        {passkeyShown && (
          <CardContent className="flex flex-col gap-1.5 mb-4">
            <Button
              type="button"
              className="w-full"
              data-testid="unlock-passkey-btn"
              onClick={() => void handlePasskey()}
              disabled={busy}
            >
              {passkeyPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {t('vault.unlock.passkeyWaiting')}
                </>
              ) : (
                <>
                  <FingerprintPattern className="mr-2 h-4 w-4" />
                  {t('vault.unlock.passkey')}
                </>
              )}
            </Button>
            <p
              data-testid="unlock-passkey-hint"
              className="text-xs text-muted-foreground text-center"
            >
              {t('vault.unlock.passkeyHint')}
            </p>
          </CardContent>
        )}

        <form onSubmit={(e) => void handleSubmit(e)}>
          <CardContent className="flex flex-col gap-4 mb-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="password">{t('vault.password')}</Label>
              <Input
                id="password"
                data-testid="unlock-password-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
                autoComplete="current-password"
                disabled={busy}
              />
            </div>

            {error && (
              <p data-testid="unlock-error" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </CardContent>

          <CardFooter className="flex flex-col gap-2">
            <Button
              type="submit"
              className="w-full"
              data-testid="unlock-submit"
              disabled={busy}
            >
              {pending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {legacy ? t('vault.unlock.upgrading') : t('vault.unlock.unlocking')}
                </>
              ) : (
                t('vault.unlock.submit')
              )}
            </Button>
            {!legacy && (
              <Button
                type="button"
                variant="link"
                size="sm"
                data-testid="unlock-forgot-password"
                onClick={onForgotPassword}
                disabled={busy}
              >
                {t('vault.unlock.forgotPassword')}
              </Button>
            )}
          </CardFooter>
        </form>
      </Card>
    </div>
  )
}
