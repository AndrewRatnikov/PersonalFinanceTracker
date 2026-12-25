// No CONTRACT_GAPs: states, testids, texts and the query key are specified in the
// Interface Contract (component: PasskeyCard) and the catalog keys (plan
// section 7).

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { PasskeyStatus } from '@/lib/vaultPasskey'
import { isPasskeySupported } from '@/lib/passkey/webauthn'
import { disablePasskey, enablePasskey, getPasskeyStatus } from '@/lib/vaultPasskey'
import { PasskeyCard } from '@/components/settings/PasskeyCard'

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
vi.mock('@/lib/vault', () => ({ VaultError: MockVaultError }))

const HINT =
  "Your browser or password manager created a passkey but can't use it for unlocking. You can delete the 'MinimaSpend' passkey from your password manager."

let status: PasskeyStatus = 'none'
let client = new QueryClient()

function renderCard() {
  render(
    <QueryClientProvider client={client}>
      <PasskeyCard />
    </QueryClientProvider>,
  )
}

async function flush() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
}

function input() {
  return screen.getByTestId<HTMLInputElement>('security-passkey-password-input')
}

function submit() {
  return screen.getByTestId<HTMLButtonElement>('security-passkey-enable-submit')
}

function type(value: string) {
  fireEvent.change(input(), { target: { value } })
}

async function openEnable() {
  renderCard()
  fireEvent.click(await screen.findByTestId('security-passkey-enable'))
  await screen.findByTestId('security-passkey-enable-dialog')
}

async function openDisable() {
  status = 'enrolled'
  renderCard()
  fireEvent.click(await screen.findByTestId('security-passkey-disable'))
  await screen.findByTestId('security-passkey-disable-dialog')
}

function expectNoButtons() {
  expect(screen.queryByTestId('security-passkey-enable')).toBeNull()
  expect(screen.queryByTestId('security-passkey-disable')).toBeNull()
}

beforeEach(() => {
  vi.resetAllMocks()
  status = 'none'
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  vi.mocked(getPasskeyStatus).mockImplementation(() => Promise.resolve(status))
  vi.mocked(isPasskeySupported).mockResolvedValue(true)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('card states', () => {
  it('shows only the title while the status loads', async () => {
    vi.mocked(getPasskeyStatus).mockReturnValue(new Promise(() => undefined))
    renderCard()
    await flush()

    expect(screen.getByTestId('security-passkey-card').textContent).toContain(
      'Unlock with a passkey',
    )
    expectNoButtons()
    expect(screen.queryByTestId('security-passkey-unavailable')).toBeNull()
  })

  it('shows no button while support is still unknown', async () => {
    vi.mocked(isPasskeySupported).mockReturnValue(new Promise(() => undefined))
    renderCard()
    await waitFor(() => {
      expect(client.getQueryData(['passkey-status'])).toBe('none')
    })
    await flush()

    expectNoButtons()
    expect(screen.queryByTestId('security-passkey-unavailable')).toBeNull()
  })

  it.each([
    ['unsupported', () => vi.mocked(isPasskeySupported).mockResolvedValue(false)],
    [
      'failing the support check',
      () => vi.mocked(isPasskeySupported).mockRejectedValue(new Error('no')),
    ],
  ])('says it is not available when the browser is %s', async (_name, arrange) => {
    arrange()
    renderCard()

    const line = await screen.findByTestId('security-passkey-unavailable')

    expect(line.textContent).toBe('Not available in this browser')
    expectNoButtons()
  })

  it('offers Turn on with a description when supported and not enrolled', async () => {
    renderCard()

    const button = await screen.findByTestId('security-passkey-enable')

    expect(button.textContent.trim()).toBe('Turn on')
    expect(screen.getByTestId('security-passkey-description').textContent).toBe(
      'Unlock this device with Face ID, Touch ID, fingerprint or Windows Hello instead of typing your password. Your password and recovery key keep working.',
    )
    expect(screen.queryByTestId('security-passkey-on')).toBeNull()
  })

  it.each([true, false])(
    'shows On and Turn off when enrolled (supported: %s)',
    async (supported) => {
      status = 'enrolled'
      vi.mocked(isPasskeySupported).mockResolvedValue(supported)
      renderCard()

      const button = await screen.findByTestId('security-passkey-disable')
      await flush()

      expect(button.textContent.trim()).toBe('Turn off')
      expect(screen.getByTestId('security-passkey-on').textContent).toBe(
        'On for this device',
      )
      expect(screen.queryByTestId('security-passkey-enable')).toBeNull()
      expect(screen.queryByTestId('security-passkey-unavailable')).toBeNull()
    },
  )

  it('shows an error and no button when the status read fails', async () => {
    vi.mocked(getPasskeyStatus).mockRejectedValue(new Error('idb'))
    renderCard()

    const line = await screen.findByTestId('security-passkey-status-error')

    expect(line.textContent).toBe('Something went wrong. Please try again.')
    expectNoButtons()
  })
})

describe('enable dialog', () => {
  it('asks for the password and disables submit while it is empty', async () => {
    await openEnable()

    const dialog = screen.getByTestId('security-passkey-enable-dialog')
    expect(dialog.textContent).toContain('Turn on passkey unlock')
    expect(dialog.textContent).toContain('Enter your password to confirm.')
    expect(input().type).toBe('password')
    expect(input().getAttribute('autocomplete')).toBe('current-password')
    expect(submit().type).toBe('submit')
    expect(submit().disabled).toBe(true)

    type('pw')
    expect(submit().disabled).toBe(false)
    expect(enablePasskey).not.toHaveBeenCalled()
  })

  it('turns the passkey on, toasts, closes and refetches the status', async () => {
    vi.mocked(enablePasskey).mockImplementation(() => {
      status = 'enrolled'
      return Promise.resolve()
    })
    await openEnable()
    type('my password')

    fireEvent.click(submit())

    await screen.findByTestId('security-passkey-on')
    expect(enablePasskey).toHaveBeenCalledWith('my password')
    expect(toast.success).toHaveBeenCalledWith('Passkey turned on')
    expect(screen.queryByTestId('security-passkey-enable-dialog')).toBeNull()
    expect(client.getQueryData(['passkey-status'])).toBe('enrolled')
  })

  it.each([
    ['incorrect-password', 'Incorrect password', 'Incorrect password'],
    [
      'passkey-cancelled',
      'Passkey cancelled',
      'The passkey request was cancelled or timed out.',
    ],
    [
      'passkey-failed',
      'Passkey failed',
      "The passkey didn't work. Try again, or unlock with your password.",
    ],
    ['invalid-state', 'Vault is locked', 'Unlock the app first.'],
  ])('stays open and shows the %s message', async (code, message, text) => {
    vi.mocked(enablePasskey).mockRejectedValue(new MockVaultError(code, message))
    await openEnable()
    const reads = vi.mocked(getPasskeyStatus).mock.calls.length
    type('some password')

    fireEvent.click(submit())

    const error = await screen.findByTestId('security-passkey-enable-error')
    expect(error.textContent).toBe(text)
    expect(screen.getByTestId('security-passkey-enable-dialog')).toBeTruthy()
    expect(screen.queryByTestId('security-passkey-unsupported-hint')).toBeNull()
    expect(toast.success).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(vi.mocked(getPasskeyStatus).mock.calls.length).toBeGreaterThan(reads)
    })
  })

  it('explains the leftover passkey for passkey-unsupported', async () => {
    vi.mocked(enablePasskey).mockRejectedValue(
      new MockVaultError('passkey-unsupported', 'Passkey has no PRF'),
    )
    await openEnable()
    type('some password')

    fireEvent.click(submit())

    const hint = await screen.findByTestId('security-passkey-unsupported-hint')
    expect(hint.textContent).toBe(HINT)
    expect(screen.getByTestId('security-passkey-enable-error').textContent).toBe(
      "This browser or password manager can't use a passkey to unlock MinimaSpend.",
    )
  })

  it('shows the generic message for another error without logging the error object', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.mocked(enablePasskey).mockRejectedValue(new TypeError('private detail 987'))
    await openEnable()
    type('some password')

    fireEvent.click(submit())

    const error = await screen.findByTestId('security-passkey-enable-error')
    expect(error.textContent).toBe('Something went wrong. Please try again.')
    const logged = log.mock.calls.flat()
    expect(logged.some((a) => a instanceof Error)).toBe(false)
    expect(logged.map(String).join(' ')).not.toContain('private detail')
  })

  it('cannot be dismissed while pending', async () => {
    vi.mocked(enablePasskey).mockReturnValue(new Promise(() => undefined))
    await openEnable()
    type('some password')

    fireEvent.click(submit())

    await waitFor(() => {
      expect(submit().disabled).toBe(true)
    })
    const cancel = screen.getByTestId<HTMLButtonElement>('security-passkey-enable-cancel')
    expect(cancel.disabled).toBe(true)
    fireEvent.keyDown(screen.getByTestId('security-passkey-enable-dialog'), {
      key: 'Escape',
    })
    await flush()
    expect(screen.getByTestId('security-passkey-enable-dialog')).toBeTruthy()
  })

  it('clears the password and errors when closed', async () => {
    vi.mocked(enablePasskey).mockRejectedValue(
      new MockVaultError('passkey-unsupported', 'Passkey has no PRF'),
    )
    await openEnable()
    type('some password')
    fireEvent.click(submit())
    await screen.findByTestId('security-passkey-unsupported-hint')

    fireEvent.click(screen.getByTestId('security-passkey-enable-cancel'))
    await waitFor(() => {
      expect(screen.queryByTestId('security-passkey-enable-dialog')).toBeNull()
    })
    fireEvent.click(screen.getByTestId('security-passkey-enable'))
    await screen.findByTestId('security-passkey-enable-dialog')

    expect(input().value).toBe('')
    expect(screen.queryByTestId('security-passkey-enable-error')).toBeNull()
    expect(screen.queryByTestId('security-passkey-unsupported-hint')).toBeNull()
  })
})

describe('disable dialog', () => {
  it('confirms first, and Cancel changes nothing', async () => {
    await openDisable()
    const dialog = screen.getByTestId('security-passkey-disable-dialog')
    expect(dialog.textContent).toContain('Turn off passkey unlock?')
    expect(dialog.textContent).toContain('may still be listed in your password manager')

    fireEvent.click(screen.getByTestId('security-passkey-disable-cancel'))

    await waitFor(() => {
      expect(screen.queryByTestId('security-passkey-disable-dialog')).toBeNull()
    })
    expect(disablePasskey).not.toHaveBeenCalled()
    expect(screen.getByTestId('security-passkey-on')).toBeTruthy()
  })

  it('turns the passkey off, toasts and shows Turn on again', async () => {
    vi.mocked(disablePasskey).mockImplementation(() => {
      status = 'none'
      return Promise.resolve()
    })
    await openDisable()

    fireEvent.click(screen.getByTestId('security-passkey-disable-confirm'))

    await screen.findByTestId('security-passkey-enable')
    expect(disablePasskey).toHaveBeenCalledTimes(1)
    expect(toast.success).toHaveBeenCalledWith(
      'Passkey turned off. It may still be listed in your password manager.',
    )
    expect(screen.queryByTestId('security-passkey-disable-dialog')).toBeNull()
    expect(client.getQueryData(['passkey-status'])).toBe('none')
  })

  it('stays open with an error when disabling fails', async () => {
    vi.mocked(disablePasskey).mockRejectedValue(
      new MockVaultError('invalid-state', 'Vault is locked'),
    )
    await openDisable()
    const reads = vi.mocked(getPasskeyStatus).mock.calls.length

    fireEvent.click(screen.getByTestId('security-passkey-disable-confirm'))

    const error = await screen.findByTestId('security-passkey-disable-error')
    expect(error.textContent).toBe('Unlock the app first.')
    expect(screen.getByTestId('security-passkey-disable-dialog')).toBeTruthy()
    expect(toast.success).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(vi.mocked(getPasskeyStatus).mock.calls.length).toBeGreaterThan(reads)
    })
  })

  it('disables both buttons and stays while pending', async () => {
    vi.mocked(disablePasskey).mockReturnValue(new Promise(() => undefined))
    await openDisable()

    fireEvent.click(screen.getByTestId('security-passkey-disable-confirm'))

    await waitFor(() => {
      expect(
        screen.getByTestId<HTMLButtonElement>('security-passkey-disable-confirm').disabled,
      ).toBe(true)
    })
    expect(
      screen.getByTestId<HTMLButtonElement>('security-passkey-disable-cancel').disabled,
    ).toBe(true)
    fireEvent.keyDown(screen.getByTestId('security-passkey-disable-dialog'), {
      key: 'Escape',
    })
    await flush()
    expect(screen.getByTestId('security-passkey-disable-dialog')).toBeTruthy()
  })
})
