// No CONTRACT_GAPs: with ENABLE_PASSKEY_UNLOCK off there is no card, no button
// and no port call. Status and support are mocked as "enrolled and supported",
// so a missing flag check would show the UI.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getAppSettings } from '@/lib/appSettings'
import {
  createCredential,
  getAssertion,
  isPasskeySupported,
  signalUnknownCredential,
} from '@/lib/passkey/webauthn'
import {
  disablePasskey,
  enablePasskey,
  getPasskeyStatus,
  unlockWithPasskey,
} from '@/lib/vaultPasskey'
import { SecurityTab } from '@/components/settings/SecurityTab'
import { UnlockScreen } from '@/components/vault/UnlockScreen'

vi.mock('@/lib/featureFlags', () => ({
  ENABLE_ACCOUNTS: false,
  ENABLE_SYNC: false,
  ENABLE_SPACES: false,
  ENABLE_PASSKEY_UNLOCK: false,
}))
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
  changePassword: vi.fn(),
  regenerateRecoveryKey: vi.fn(),
  VaultError: class extends Error {},
}))
vi.mock('@/lib/appSettings', () => ({
  APP_SETTINGS_QUERY_KEY: ['settings'],
  AUTO_LOCK_OPTIONS: [0, 1, 5, 15, 60],
  DEFAULT_AUTO_LOCK_MINUTES: 15,
  getAppSettings: vi.fn(),
  updateAppSettings: vi.fn(),
}))
vi.mock('@/lib/vaultSession', () => ({ lockApp: vi.fn() }))

async function flush() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
}

function expectNothingCalled() {
  for (const fn of [
    isPasskeySupported,
    createCredential,
    getAssertion,
    signalUnknownCredential,
    getPasskeyStatus,
    enablePasskey,
    unlockWithPasskey,
    disablePasskey,
  ]) {
    expect(fn).not.toHaveBeenCalled()
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getPasskeyStatus).mockResolvedValue('enrolled')
  vi.mocked(isPasskeySupported).mockResolvedValue(true)
  vi.mocked(getAppSettings).mockResolvedValue({
    autoLockMinutes: 5,
    installHintDismissed: false,
    persistRequestedAt: null,
    recoveryKeyConfirmed: true,
  })
})

afterEach(() => {
  cleanup()
})

describe('passkey unlock with the flag off', () => {
  it('shows no button on the unlock screen and calls nothing', async () => {
    render(
      <UnlockScreen
        legacy={false}
        onUnlocked={vi.fn()}
        onForgotPassword={vi.fn()}
      />,
    )
    await flush()

    expect(screen.getByTestId('unlock-password-input')).toBeTruthy()
    expect(screen.queryByTestId('unlock-passkey-btn')).toBeNull()
    expect(screen.queryByTestId('unlock-passkey-hint')).toBeNull()
    expectNothingCalled()
  })

  it('shows no card in Settings and calls nothing', async () => {
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <SecurityTab />
      </QueryClientProvider>,
    )
    await waitFor(() => {
      expect(
        screen.getByTestId<HTMLSelectElement>('auto-lock-select').value,
      ).toBe('5')
    })
    await flush()

    expect(screen.getByTestId('security-tab')).toBeTruthy()
    expect(screen.queryByTestId('security-passkey-card')).toBeNull()
    expectNothingCalled()
  })
})
