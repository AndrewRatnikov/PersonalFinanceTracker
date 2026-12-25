// No CONTRACT_GAPs: testids, texts and outcomes are specified in the Interface
// Contract (component: UnlockScreen) and the catalog keys (plan section 7).

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { UnlockResult } from '@/lib/vault'
import { createCredential, getAssertion, isPasskeySupported } from '@/lib/passkey/webauthn'
import { unlockWithPassword } from '@/lib/vault'
import { getPasskeyStatus, unlockWithPasskey } from '@/lib/vaultPasskey'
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

const STALE =
  'This passkey no longer works on this device. Unlock with your password, then turn the passkey on again in Settings → Security.'

function renderScreen(legacy = false) {
  const onUnlocked = vi.fn()
  render(
    <UnlockScreen
      legacy={legacy}
      onUnlocked={onUnlocked}
      onForgotPassword={vi.fn()}
    />,
  )
  return { onUnlocked }
}

async function flush() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
}

function button() {
  return screen.getByTestId<HTMLButtonElement>('unlock-passkey-btn')
}

function submitPassword() {
  fireEvent.change(screen.getByTestId('unlock-password-input'), {
    target: { value: 'my password' },
  })
  const form = screen.getByTestId('unlock-submit').closest('form')
  if (!form) throw new Error('submit button is not inside a form')
  fireEvent.submit(form)
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getPasskeyStatus).mockResolvedValue('enrolled')
  vi.mocked(isPasskeySupported).mockResolvedValue(true)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('the passkey button', () => {
  it('shows above the password form with its hint', async () => {
    renderScreen()

    const passkey = await screen.findByTestId<HTMLButtonElement>('unlock-passkey-btn')

    expect(passkey.textContent.trim()).toBe('Unlock with passkey')
    expect(passkey.type).toBe('button')
    expect(screen.getByTestId('unlock-passkey-hint').textContent).toBe(
      'Face ID, Touch ID, fingerprint or Windows Hello',
    )
    expect(
      passkey.compareDocumentPosition(screen.getByTestId('unlock-password-input')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(screen.getByTestId('unlock-submit')).toBeTruthy()
  })

  it('makes no WebAuthn call on mount', async () => {
    renderScreen()
    await screen.findByTestId('unlock-passkey-btn')
    await flush()

    expect(unlockWithPasskey).not.toHaveBeenCalled()
    expect(getAssertion).not.toHaveBeenCalled()
    expect(createCredential).not.toHaveBeenCalled()
  })

  it.each([
    [
      'no passkey is enrolled',
      () => vi.mocked(getPasskeyStatus).mockResolvedValue('none'),
    ],
    [
      'the browser is unsupported',
      () => vi.mocked(isPasskeySupported).mockResolvedValue(false),
    ],
    [
      'the status read fails',
      () => vi.mocked(getPasskeyStatus).mockRejectedValue(new Error('idb')),
    ],
    [
      'the support check fails',
      () => vi.mocked(isPasskeySupported).mockRejectedValue(new Error('no')),
    ],
    [
      'the status is still loading',
      () =>
        vi.mocked(getPasskeyStatus).mockReturnValue(new Promise(() => undefined)),
    ],
  ])('is absent, without an error, when %s', async (_name, arrange) => {
    arrange()
    renderScreen()
    await waitFor(() => {
      expect(getPasskeyStatus).toHaveBeenCalled()
      expect(isPasskeySupported).toHaveBeenCalled()
    })
    await flush()

    expect(screen.queryByTestId('unlock-passkey-btn')).toBeNull()
    expect(screen.queryByTestId('unlock-passkey-hint')).toBeNull()
    expect(screen.queryByTestId('unlock-error')).toBeNull()
    expect(screen.getByTestId('unlock-password-input')).toBeTruthy()
  })

  it('is never shown on a legacy store', async () => {
    renderScreen(true)
    await flush()

    expect(screen.queryByTestId('unlock-passkey-btn')).toBeNull()
    expect(screen.getByTestId('unlock-password-input')).toBeTruthy()
  })
})

describe('using the passkey', () => {
  it('starts in the click itself and passes the result to onUnlocked', async () => {
    vi.mocked(unlockWithPasskey).mockResolvedValue({ recoveryKey: null })
    const { onUnlocked } = renderScreen()
    await screen.findByTestId('unlock-passkey-btn')

    fireEvent.click(button())

    expect(unlockWithPasskey).toHaveBeenCalledTimes(1)
    await waitFor(() => {
      expect(onUnlocked).toHaveBeenCalledWith({ recoveryKey: null })
    })
    expect(onUnlocked).toHaveBeenCalledTimes(1)
    expect(unlockWithPassword).not.toHaveBeenCalled()
  })

  it('shows no error on cancel and stays usable', async () => {
    vi.mocked(unlockWithPasskey).mockRejectedValue(
      new MockVaultError('passkey-cancelled', 'Passkey cancelled'),
    )
    const { onUnlocked } = renderScreen()
    await screen.findByTestId('unlock-passkey-btn')

    fireEvent.click(button())
    await waitFor(() => {
      expect(button().disabled).toBe(false)
    })
    await flush()

    expect(unlockWithPasskey).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('unlock-error')).toBeNull()
    expect(onUnlocked).not.toHaveBeenCalled()
  })

  it('shows the stale message and removes the button and hint', async () => {
    vi.mocked(unlockWithPasskey).mockRejectedValue(
      new MockVaultError('passkey-stale', 'Passkey no longer valid'),
    )
    const { onUnlocked } = renderScreen()
    await screen.findByTestId('unlock-passkey-btn')

    fireEvent.click(button())

    await waitFor(() => {
      expect(screen.getByTestId('unlock-error').textContent).toBe(STALE)
    })
    expect(screen.queryByTestId('unlock-passkey-btn')).toBeNull()
    expect(screen.queryByTestId('unlock-passkey-hint')).toBeNull()
    expect(screen.getByTestId('unlock-password-input')).toBeTruthy()
    expect(onUnlocked).not.toHaveBeenCalled()
  })

  it.each([
    [
      'passkey-failed',
      'Passkey failed',
      "The passkey didn't work. Try again, or unlock with your password.",
    ],
    [
      'passkey-unsupported',
      'Passkey has no PRF',
      "This browser or password manager can't use a passkey to unlock MinimaSpend.",
    ],
    ['damaged', 'Vault damaged', 'Vault damaged'],
    ['invalid-state', 'No vault on this device', 'No vault on this device'],
  ])('shows the %s message and keeps the button', async (code, message, text) => {
    vi.mocked(unlockWithPasskey).mockRejectedValue(new MockVaultError(code, message))
    renderScreen()
    await screen.findByTestId('unlock-passkey-btn')

    fireEvent.click(button())

    await waitFor(() => {
      expect(screen.getByTestId('unlock-error').textContent).toBe(text)
    })
    expect(button()).toBeTruthy()
  })

  it('shows the generic message for another error and logs only its name', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.mocked(unlockWithPasskey).mockRejectedValue(new TypeError('private detail 987'))
    renderScreen()
    await screen.findByTestId('unlock-passkey-btn')

    fireEvent.click(button())

    await waitFor(() => {
      expect(screen.getByTestId('unlock-error').textContent).toBe(
        'Something went wrong. Please try again.',
      )
    })
    const logged = log.mock.calls.flat()
    expect(logged.some((a) => a instanceof Error)).toBe(false)
    expect(logged.map(String).join(' ')).not.toContain('private detail')
  })

  it('disables the button, input and submit while the passkey attempt is pending', async () => {
    let finish: (result: UnlockResult) => void = () => undefined
    vi.mocked(unlockWithPasskey).mockReturnValue(
      new Promise<UnlockResult>((resolve) => {
        finish = resolve
      }),
    )
    const { onUnlocked } = renderScreen()
    await screen.findByTestId('unlock-passkey-btn')

    fireEvent.click(button())

    await waitFor(() => {
      expect(button().disabled).toBe(true)
    })
    expect(button().textContent).toContain('Waiting for your passkey…')
    expect(
      screen.getByTestId<HTMLInputElement>('unlock-password-input').disabled,
    ).toBe(true)
    expect(screen.getByTestId<HTMLButtonElement>('unlock-submit').disabled).toBe(true)
    expect(
      screen.getByTestId<HTMLButtonElement>('unlock-forgot-password').disabled,
    ).toBe(true)

    act(() => finish({ recoveryKey: null }))
    await waitFor(() => {
      expect(onUnlocked).toHaveBeenCalledTimes(1)
    })
  })

  it('disables the passkey button while a password attempt is pending', async () => {
    vi.mocked(unlockWithPassword).mockReturnValue(new Promise(() => undefined))
    renderScreen()
    await screen.findByTestId('unlock-passkey-btn')

    submitPassword()

    await waitFor(() => {
      expect(button().disabled).toBe(true)
    })
  })

  it('clears the previous error when either attempt starts', async () => {
    const failed = new MockVaultError('passkey-failed', 'Passkey failed')
    vi.mocked(unlockWithPasskey).mockRejectedValueOnce(failed)
    renderScreen()
    await screen.findByTestId('unlock-passkey-btn')
    fireEvent.click(button())
    await screen.findByTestId('unlock-error')

    vi.mocked(unlockWithPassword).mockRejectedValueOnce(
      new MockVaultError('incorrect-password', 'Incorrect password'),
    )
    submitPassword()
    await waitFor(() => {
      expect(screen.getByTestId('unlock-error').textContent).toBe('Incorrect password')
    })

    vi.mocked(unlockWithPasskey).mockReturnValue(new Promise(() => undefined))
    fireEvent.click(button())
    await waitFor(() => {
      expect(screen.queryByTestId('unlock-error')).toBeNull()
    })
  })
})
