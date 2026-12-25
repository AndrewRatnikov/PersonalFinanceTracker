// No CONTRACT_GAPs: the new catalog keys and their English texts are listed in the
// plan (section 7). Ukrainian wording is taken from the uk catalog.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

import { setLang, translate } from '@/i18n/core'
import { errorMessage } from '@/i18n/errors'
import { I18nProvider } from '@/i18n/react'
import { isPasskeySupported } from '@/lib/passkey/webauthn'
import { enablePasskey, getPasskeyStatus } from '@/lib/vaultPasskey'
import { PasskeyCard } from '@/components/settings/PasskeyCard'
import { UnlockScreen } from '@/components/vault/UnlockScreen'

const { MockVaultError } = vi.hoisted(() => {
  class FakeVaultError extends Error {
    code: string
    retryAfterMs: number
    constructor(code: string, message: string, retryAfterMs = 0) {
      super(message)
      this.name = 'VaultError'
      this.code = code
      this.retryAfterMs = retryAfterMs
    }
  }
  return { MockVaultError: FakeVaultError }
})

vi.mock('@/lib/featureFlags', () => ({
  ENABLE_ACCOUNTS: false,
  ENABLE_SYNC: false,
  ENABLE_SPACES: false,
  ENABLE_PASSKEY_UNLOCK: true,
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/vaultPasskey', () => ({
  getPasskeyStatus: vi.fn(),
  enablePasskey: vi.fn(),
  unlockWithPasskey: vi.fn(),
  disablePasskey: vi.fn(),
}))
vi.mock('@/lib/passkey/webauthn', () => ({
  isPasskeySupported: vi.fn(),
  createCredential: vi.fn(),
  getAssertion: vi.fn(),
  signalUnknownCredential: vi.fn(),
}))
vi.mock('@/lib/vault', () => ({
  unlockWithPassword: vi.fn(),
  VaultError: MockVaultError,
}))

const CYRILLIC = /[Ѐ-ӿ]/
const FORBIDDEN = /\b(Unlock|Turn on|Turn off|Continue|Cancel|Password|Settings)\b/i

function renderIn(lang: 'en' | 'uk', ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <I18nProvider initialLang={lang}>{ui}</I18nProvider>
    </QueryClientProvider>,
  )
}

function textOf(testId: string): string {
  return screen.getByTestId(testId).textContent.trim()
}

function unlockScreen() {
  return (
    <UnlockScreen legacy={false} onUnlocked={vi.fn()} onForgotPassword={vi.fn()} />
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  setLang('en', { persist: false })
  vi.mocked(isPasskeySupported).mockResolvedValue(true)
  vi.mocked(getPasskeyStatus).mockResolvedValue('none')
})

afterEach(() => {
  cleanup()
  setLang('en', { persist: false })
  localStorage.clear()
})

describe('unlock screen', () => {
  it.each(['en', 'uk'] as const)('renders the passkey button and hint in %s', async (lang) => {
    vi.mocked(getPasskeyStatus).mockResolvedValue('enrolled')
    renderIn(lang, unlockScreen())
    await screen.findByTestId('unlock-passkey-btn')

    expect(textOf('unlock-passkey-btn')).toBe(translate(lang, 'vault.unlock.passkey'))
    expect(textOf('unlock-passkey-hint')).toBe(translate(lang, 'vault.unlock.passkeyHint'))
  })

  it('has real Ukrainian wording that keeps the brand names', () => {
    const button = translate('uk', 'vault.unlock.passkey')
    const hint = translate('uk', 'vault.unlock.passkeyHint')

    expect(button).toMatch(CYRILLIC)
    expect(button.toLowerCase()).toContain('ключ')
    expect(hint).toMatch(CYRILLIC)
    for (const brand of ['Face ID', 'Touch ID', 'Windows Hello']) {
      expect(hint).toContain(brand)
    }
  })
})

describe('settings card', () => {
  it('renders the card and the enable dialog in Ukrainian', async () => {
    vi.mocked(enablePasskey).mockRejectedValue(
      new MockVaultError('passkey-unsupported', 'Passkey has no PRF'),
    )
    renderIn('uk', <PasskeyCard />)
    const turnOn = await screen.findByTestId('security-passkey-enable')

    expect(turnOn.textContent.trim()).toBe(
      translate('uk', 'settings.security.passkey.turnOn'),
    )
    expect(textOf('security-passkey-card')).toContain(
      translate('uk', 'settings.security.passkey.title'),
    )
    expect(textOf('security-passkey-description')).toBe(
      translate('uk', 'settings.security.passkey.description'),
    )
    expect(textOf('security-passkey-card')).not.toMatch(FORBIDDEN)

    fireEvent.click(turnOn)
    fireEvent.change(await screen.findByTestId('security-passkey-password-input'), {
      target: { value: 'pw' },
    })
    fireEvent.click(screen.getByTestId('security-passkey-enable-submit'))

    await screen.findByTestId('security-passkey-unsupported-hint')
    expect(textOf('security-passkey-unsupported-hint')).toBe(
      translate('uk', 'settings.security.passkey.unsupportedHint'),
    )
    expect(textOf('security-passkey-enable-error')).toBe(
      translate('uk', 'errors.vault.passkeyUnsupported'),
    )
    expect(textOf('security-passkey-enable-dialog')).toContain(
      translate('uk', 'settings.security.passkey.enableTitle'),
    )
    expect(textOf('security-passkey-enable-dialog')).not.toMatch(FORBIDDEN)
  })

  it('renders the enrolled state and the disable dialog in Ukrainian', async () => {
    vi.mocked(getPasskeyStatus).mockResolvedValue('enrolled')
    renderIn('uk', <PasskeyCard />)
    fireEvent.click(await screen.findByTestId('security-passkey-disable'))
    await screen.findByTestId('security-passkey-disable-dialog')

    expect(textOf('security-passkey-on')).toBe(
      translate('uk', 'settings.security.passkey.on'),
    )
    expect(textOf('security-passkey-disable-confirm')).toBe(
      translate('uk', 'settings.security.passkey.turnOff'),
    )
    expect(textOf('security-passkey-disable-dialog')).toContain(
      translate('uk', 'settings.security.passkey.disableTitle'),
    )
    expect(textOf('security-passkey-disable-dialog')).not.toMatch(FORBIDDEN)
  })

  it('renders the unavailable line in Ukrainian', async () => {
    vi.mocked(isPasskeySupported).mockResolvedValue(false)
    renderIn('uk', <PasskeyCard />)
    await screen.findByTestId('security-passkey-unavailable')

    expect(textOf('security-passkey-unavailable')).toBe(
      translate('uk', 'settings.security.passkey.unavailable'),
    )
    expect(textOf('security-passkey-unavailable')).toMatch(CYRILLIC)
  })
})

describe('error messages', () => {
  const CASES = [
    [
      'passkey-unsupported',
      'Passkey has no PRF',
      'errors.vault.passkeyUnsupported',
      "This browser or password manager can't use a passkey to unlock MinimaSpend.",
    ],
    [
      'passkey-cancelled',
      'Passkey cancelled',
      'errors.vault.passkeyCancelled',
      'The passkey request was cancelled or timed out.',
    ],
    [
      'passkey-failed',
      'Passkey failed',
      'errors.vault.passkeyFailed',
      "The passkey didn't work. Try again, or unlock with your password.",
    ],
    [
      'passkey-stale',
      'Passkey no longer valid',
      'errors.vault.passkeyStale',
      'This passkey no longer works on this device. Unlock with your password, then turn the passkey on again in Settings → Security.',
    ],
    ['invalid-state', 'Vault is locked', 'errors.vault.locked', 'Unlock the app first.'],
  ] as const

  it.each(CASES)('%s (%s) reads correctly in both languages', (code, message, key, english) => {
    const err = new MockVaultError(code, message)

    expect(errorMessage(err)).toBe(english)
    setLang('uk', { persist: false })
    expect(errorMessage(err)).toBe(translate('uk', key))
    expect(errorMessage(err)).toMatch(CYRILLIC)
  })
})
