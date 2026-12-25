// No CONTRACT_GAPs: the port's exports, option objects, error mapping and support
// fallback order are specified in the Interface Contract (module: WebAuthn port).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  PasskeyPortError,
  buildCreateOptions,
  buildGetOptions,
  createCredential,
  getAssertion,
  isPasskeySupported,
  mapWebAuthnError,
  signalUnknownCredential,
} from '@/lib/passkey/webauthn'

const create = vi.fn<(o: CredentialCreationOptions) => Promise<unknown>>()
const getCredential = vi.fn<(o: CredentialRequestOptions) => Promise<unknown>>()

const saved: Array<[object, string, PropertyDescriptor | undefined]> = []

function stub(target: object, name: string, value: unknown) {
  saved.push([target, name, Object.getOwnPropertyDescriptor(target, name)])
  Object.defineProperty(target, name, { value, configurable: true, writable: true })
}

function bytesOf(src: BufferSource): Array<number> {
  return Array.from(
    ArrayBuffer.isView(src)
      ? new Uint8Array(src.buffer, src.byteOffset, src.byteLength)
      : new Uint8Array(src),
  )
}

async function errorOf(promise: Promise<unknown>): Promise<PasskeyPortError> {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  )
  expect(err).toBeInstanceOf(PasskeyPortError)
  return err as PasskeyPortError
}

const RAW_ID = [9, 8, 7, 6, 5]

function credential(prf: unknown) {
  return {
    rawId: new Uint8Array(RAW_ID).buffer,
    getClientExtensionResults: () => (prf === undefined ? {} : { prf }),
  }
}

const SALT = new Uint8Array(32).fill(3)

beforeEach(() => {
  create.mockReset()
  getCredential.mockReset()
  stub(navigator, 'credentials', { create, get: getCredential })
  stub(window, 'isSecureContext', true)
})

afterEach(() => {
  for (const [target, name, descriptor] of saved.splice(0).reverse()) {
    if (descriptor) Object.defineProperty(target, name, descriptor)
    else Reflect.deleteProperty(target, name)
  }
  vi.restoreAllMocks()
})

describe('buildCreateOptions', () => {
  it('returns exactly the specified options', () => {
    const userId = new Uint8Array(16).fill(1)
    const challenge = new Uint8Array(32).fill(2)

    const options = buildCreateOptions({
      rpId: 'money.example',
      userId,
      challenge,
      prfSalt: SALT,
    })

    expect(options).toEqual({
      rp: { id: 'money.example', name: 'MinimaSpend' },
      user: { id: userId, name: 'MinimaSpend', displayName: 'MinimaSpend' },
      challenge,
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'required',
      },
      hints: ['client-device'],
      attestation: 'none',
      timeout: 60000,
      extensions: { prf: { eval: { first: SALT } } },
    })
  })
})

describe('buildGetOptions', () => {
  it('returns exactly the specified options, without rpId', () => {
    const credentialId = new Uint8Array(RAW_ID)
    const challenge = new Uint8Array(32).fill(4)

    const options = buildGetOptions({ credentialId, challenge, prfSalt: SALT })

    expect(options).toEqual({
      challenge,
      allowCredentials: [{ type: 'public-key', id: credentialId }],
      userVerification: 'required',
      timeout: 60000,
      extensions: { prf: { eval: { first: SALT } } },
    })
    expect('rpId' in options).toBe(false)
  })
})

describe('mapWebAuthnError', () => {
  it.each([
    ['NotAllowedError', 'cancelled'],
    ['AbortError', 'cancelled'],
    ['InvalidStateError', 'failed'],
    ['NotSupportedError', 'failed'],
    ['SecurityError', 'failed'],
    ['TypeError', 'failed'],
  ])('maps %s to %s and keeps only the name as message', (name, code) => {
    const source = new Error('private detail')
    source.name = name

    const mapped = mapWebAuthnError(source)

    expect(mapped).toBeInstanceOf(PasskeyPortError)
    expect(mapped.name).toBe('PasskeyPortError')
    expect(mapped.code).toBe(code)
    expect(mapped.message).toBe(name)
  })

  it('maps a non-error value to failed', () => {
    expect(mapWebAuthnError('boom').code).toBe('failed')
    expect(mapWebAuthnError(undefined).code).toBe('failed')
  })
})

describe('isPasskeySupported', () => {
  function stubPkc(value: unknown) {
    stub(window, 'PublicKeyCredential', value)
  }

  it('is false outside a secure context', async () => {
    stub(window, 'isSecureContext', false)
    stubPkc({ getClientCapabilities: () => Promise.resolve({ 'extension:prf': true }) })
    expect(await isPasskeySupported()).toBe(false)
  })

  it('is false without window.PublicKeyCredential', async () => {
    stubPkc(undefined)
    expect(await isPasskeySupported()).toBe(false)
  })

  it.each([
    [{ 'extension:prf': true }, true],
    [{ 'extension:prf': false }, false],
    [{}, true],
  ])('answers from getClientCapabilities %o -> %s', async (caps, expected) => {
    const uvpa = vi.fn(() => Promise.resolve(!expected))
    stubPkc({
      getClientCapabilities: () => Promise.resolve(caps),
      isUserVerifyingPlatformAuthenticatorAvailable: uvpa,
    })

    expect(await isPasskeySupported()).toBe(expected)
    expect(uvpa).not.toHaveBeenCalled()
  })

  it.each([true, false])(
    'falls back to the platform authenticator check (%s) without getClientCapabilities',
    async (available) => {
      stubPkc({
        isUserVerifyingPlatformAuthenticatorAvailable: () => Promise.resolve(available),
      })
      expect(await isPasskeySupported()).toBe(available)
    },
  )

  it.each([true, false])(
    'falls back (%s) when getClientCapabilities rejects',
    async (available) => {
      stubPkc({
        getClientCapabilities: () => Promise.reject(new Error('nope')),
        isUserVerifyingPlatformAuthenticatorAvailable: () => Promise.resolve(available),
      })
      expect(await isPasskeySupported()).toBe(available)
    },
  )

  it('is false when neither check exists', async () => {
    stubPkc({})
    expect(await isPasskeySupported()).toBe(false)
  })

  it('resolves false, never rejects, when the fallback fails', async () => {
    stubPkc({
      isUserVerifyingPlatformAuthenticatorAvailable: () =>
        Promise.reject(new Error('nope')),
    })
    expect(await isPasskeySupported()).toBe(false)
  })
})

describe('createCredential', () => {
  it('passes the built options with fresh random ids and returns the PRF result', async () => {
    const first = new Uint8Array(32).fill(5).buffer
    create.mockResolvedValue(credential({ enabled: true, results: { first } }))

    const result = await createCredential({ prfSalt: SALT })
    await createCredential({ prfSalt: SALT })

    expect(Array.from(result.credentialId)).toEqual(RAW_ID)
    expect(result.prfEnabled).toBe(true)
    expect(Array.from(result.prfFirst ?? [])).toEqual(Array(32).fill(5))
    // A copy: changing the browser's buffer afterwards changes nothing.
    new Uint8Array(first).fill(0)
    expect(Array.from(result.prfFirst ?? [])).toEqual(Array(32).fill(5))

    const options = create.mock.calls[0][0].publicKey
    const again = create.mock.calls[1][0].publicKey
    if (!options || !again) throw new Error('no publicKey options')
    expect(options.rp.id).toBe('localhost')
    expect(options.user.id.byteLength).toBe(16)
    expect(options.challenge.byteLength).toBe(32)
    expect(bytesOf(options.user.id)).not.toEqual(bytesOf(again.user.id))
    expect(bytesOf(options.challenge)).not.toEqual(bytesOf(again.challenge))
    expect(options.authenticatorSelection?.userVerification).toBe('required')
    expect(options.extensions).toEqual({ prf: { eval: { first: SALT } } })
  })

  it('reports enabled without results', async () => {
    create.mockResolvedValue(credential({ enabled: true }))
    const result = await createCredential({ prfSalt: SALT })
    expect(result.prfFirst).toBeNull()
    expect(result.prfEnabled).toBe(true)
  })

  it('reports no PRF extension at all', async () => {
    create.mockResolvedValue(credential(undefined))
    const result = await createCredential({ prfSalt: SALT })
    expect(result.prfFirst).toBeNull()
    expect(result.prfEnabled).toBeUndefined()
  })

  it('turns a null credential into failed', async () => {
    create.mockResolvedValue(null)
    const err = await errorOf(createCredential({ prfSalt: SALT }))
    expect(err.code).toBe('failed')
    expect(err.message).toBe('no credential')
  })

  it.each([
    ['NotAllowedError', 'cancelled'],
    ['SecurityError', 'failed'],
  ])('maps a %s rejection to %s', async (name, code) => {
    create.mockRejectedValue(new DOMException('detail', name))
    expect((await errorOf(createCredential({ prfSalt: SALT }))).code).toBe(code)
  })
})

describe('getAssertion', () => {
  const credentialId = new Uint8Array(RAW_ID)

  it('passes the built options with a fresh challenge and returns the PRF result', async () => {
    getCredential.mockResolvedValue(
      credential({ results: { first: new Uint8Array(32).fill(6).buffer } }),
    )

    const result = await getAssertion({ credentialId, prfSalt: SALT })
    await getAssertion({ credentialId, prfSalt: SALT })

    expect(Array.from(result.credentialId)).toEqual(RAW_ID)
    expect(Array.from(result.prfFirst ?? [])).toEqual(Array(32).fill(6))
    expect(result.prfEnabled).toBeUndefined()
    const options = getCredential.mock.calls[0][0].publicKey
    const again = getCredential.mock.calls[1][0].publicKey
    if (!options || !again) throw new Error('no publicKey options')
    expect(options.challenge.byteLength).toBe(32)
    expect(bytesOf(options.challenge)).not.toEqual(bytesOf(again.challenge))
    expect(options.allowCredentials).toEqual([
      { type: 'public-key', id: credentialId },
    ])
    expect(options.userVerification).toBe('required')
  })

  it('returns prfFirst null without a PRF result', async () => {
    getCredential.mockResolvedValue(credential(undefined))
    const result = await getAssertion({ credentialId, prfSalt: SALT })
    expect(result.prfFirst).toBeNull()
  })

  it('turns a null credential into failed', async () => {
    getCredential.mockResolvedValue(null)
    expect((await errorOf(getAssertion({ credentialId, prfSalt: SALT }))).code).toBe(
      'failed',
    )
  })

  it.each([
    ['AbortError', 'cancelled'],
    ['InvalidStateError', 'failed'],
  ])('maps a %s rejection to %s', async (name, code) => {
    getCredential.mockRejectedValue(new DOMException('detail', name))
    expect((await errorOf(getAssertion({ credentialId, prfSalt: SALT }))).code).toBe(
      code,
    )
  })
})

describe('signalUnknownCredential', () => {
  it('passes the hostname as rpId and the stored credential id', async () => {
    const signal = vi.fn(() => Promise.resolve())
    stub(window, 'PublicKeyCredential', { signalUnknownCredential: signal })

    await signalUnknownCredential('abc-_123')

    expect(signal).toHaveBeenCalledTimes(1)
    expect(signal).toHaveBeenCalledWith({ rpId: 'localhost', credentialId: 'abc-_123' })
  })

  it('resolves when the browser lacks it', async () => {
    stub(window, 'PublicKeyCredential', {})
    await expect(signalUnknownCredential('abc')).resolves.toBeUndefined()
  })

  it('ignores a rejection', async () => {
    const signal = vi.fn(() => Promise.reject(new Error('no')))
    stub(window, 'PublicKeyCredential', { signalUnknownCredential: signal })
    await expect(signalUnknownCredential('abc')).resolves.toBeUndefined()
    expect(signal).toHaveBeenCalledTimes(1)
  })

  it('ignores a synchronous throw', async () => {
    const signal = vi.fn(() => {
      throw new Error('no')
    })
    stub(window, 'PublicKeyCredential', { signalUnknownCredential: signal })
    await expect(signalUnknownCredential('abc')).resolves.toBeUndefined()
    expect(signal).toHaveBeenCalledTimes(1)
  })
})
