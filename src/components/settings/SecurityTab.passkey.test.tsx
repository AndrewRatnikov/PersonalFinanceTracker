// No CONTRACT_GAPs: placement (after Auto-lock, before Lock now) and the query key
// are specified in the Interface Contract (component: SecurityTab).

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getAppSettings } from '@/lib/appSettings'
import { isPasskeySupported } from '@/lib/passkey/webauthn'
import { getPasskeyStatus } from '@/lib/vaultPasskey'
import { SecurityTab } from '@/components/settings/SecurityTab'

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

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getPasskeyStatus).mockResolvedValue('none')
  vi.mocked(isPasskeySupported).mockResolvedValue(true)
  vi.mocked(getAppSettings).mockResolvedValue({
    autoLockMinutes: 15,
    installHintDismissed: false,
    persistRequestedAt: null,
    recoveryKeyConfirmed: true,
  })
})

afterEach(() => {
  cleanup()
})

function follows(first: HTMLElement, second: HTMLElement) {
  return Boolean(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
  )
}

describe('SecurityTab with passkey unlock on', () => {
  it('mounts the passkey card after Auto-lock and before Lock now', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <SecurityTab />
      </QueryClientProvider>,
    )

    const card = screen.getByTestId('security-passkey-card')

    expect(screen.getByTestId('security-tab').contains(card)).toBe(true)
    expect(follows(screen.getByTestId('auto-lock-select'), card)).toBe(true)
    expect(follows(card, screen.getByTestId('lock-now-btn'))).toBe(true)
    await screen.findByTestId('security-passkey-enable')
    await waitFor(() => {
      expect(client.getQueryData(['passkey-status'])).toBe('none')
    })
  })
})
