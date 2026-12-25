// No CONTRACT_GAPs: the passkey API, record shape, KEK derivation, AAD and error
// codes are specified in the Interface Contract (module: passkey API).
//
// Real crypto, real vault and localDb, idb-keyval backed by a Map, and the fake
// WebAuthn port (PRF = HMAC-SHA256(credentialSecret, salt)).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { VaultHeaderV2 } from '@/lib/vault'
import type { PasskeyRecordV1 } from '@/lib/vaultPasskey'
import { base64ToBytes, bytesToBase64 } from '@/lib/crypto'
import { addIncome, getAllIncome, getLocalDbKey, unlockLocalDb } from '@/lib/localDb'
import { createCredential, getAssertion, signalUnknownCredential } from '@/lib/passkey/webauthn'
import {
  META_PASSKEY_KEY,
  META_SETTINGS_KEY,
  META_VAULT_KEY,
  createVault,
  lockVault,
  unlockWithPassword,
} from '@/lib/vault'
import {
  PASSKEY_HKDF_INFO,
  disablePasskey,
  enablePasskey,
  getPasskeyStatus,
  passkeyAdditionalData,
  unlockWithPasskey,
} from '@/lib/vaultPasskey'
import { withWriteLock } from '@/lib/writeLock'
import { fakeWebAuthn } from '@/test/passkey/fakeWebAuthn'

const { mockStore } = vi.hoisted(() => ({
  mockStore: new Map<string, unknown>(),
}))

vi.mock('idb-keyval', () => ({
  createStore: () => 'mock-store',
  get: (key: string) => Promise.resolve(mockStore.get(key)),
  set: (key: string, value: unknown) => {
    mockStore.set(key, value)
    return Promise.resolve()
  },
  setMany: (entries: Array<[string, unknown]>) => {
    for (const [key, value] of entries) mockStore.set(key, value)
    return Promise.resolve()
  },
  del: (key: string) => {
    mockStore.delete(key)
    return Promise.resolve()
  },
  clear: () => {
    mockStore.clear()
    return Promise.resolve()
  },
  keys: () => Promise.resolve(Array.from(mockStore.keys())),
}))
vi.mock('@/lib/passkey/webauthn', async () =>
  (await import('@/test/passkey/fakeWebAuthn')).fakeWebAuthnModule(),
)

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 })

const PW = 'correct horse battery'
const WRONG = 'wrong password 123'
const NOW = '2026-12-25T10:00:00.000Z'
const LATER = '2026-12-25T10:05:00.000Z'
const utf8 = new TextEncoder()

function header(): VaultHeaderV2 {
  return mockStore.get(META_VAULT_KEY) as VaultHeaderV2
}

function record(): PasskeyRecordV1 {
  return mockStore.get(META_PASSKEY_KEY) as PasskeyRecordV1
}

function stored(): unknown {
  return mockStore.get(META_PASSKEY_KEY)
}

function settings(): Record<string, unknown> {
  return mockStore.get(META_SETTINGS_KEY) as Record<string, unknown>
}

function seedCounter(attempts: number, blockedUntil: string | null = null) {
  mockStore.set(META_SETTINGS_KEY, {
    ...settings(),
    failedUnlockAttempts: attempts,
    unlockBlockedUntil: blockedUntil,
  })
}

function seededRecord(vaultId: string): PasskeyRecordV1 {
  return {
    v: 1,
    vaultId,
    credentialId: 'c2VlZGVkLWNyZWRlbnRpYWw',
    prfSalt: bytesToBase64(new Uint8Array(32).fill(1)),
    hkdfSalt: bytesToBase64(new Uint8Array(16).fill(2)),
    wrapped: {
      iv: bytesToBase64(new Uint8Array(12).fill(3)),
      ct: bytesToBase64(new Uint8Array(48).fill(4)),
    },
    createdAt: '2026-10-01T00:00:00.000Z',
  }
}

function base64url(bytes: Array<number>): string {
  return bytesToBase64(new Uint8Array(bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  )
  return (err as { code?: string } | null)?.code
}

// The raw DEK, derived here from the header and the known password.
async function rawDek(password: string): Promise<Uint8Array<ArrayBuffer>> {
  const h = header()
  const material = await crypto.subtle.importKey(
    'raw',
    utf8.encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  const kek = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: base64ToBytes(h.kdf.salt),
      iterations: h.kdf.iterations,
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  )
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(h.wrappedByPassword.iv) },
      kek,
      base64ToBytes(h.wrappedByPassword.ct),
    ),
  )
}

// Opens `wrapped` exactly as the plan specifies, independently of the code.
async function openWrapped(rec: PasskeyRecordV1): Promise<Array<number>> {
  const prf = await fakeWebAuthn.prfOf(
    fakeWebAuthn.credentialSecret,
    base64ToBytes(rec.prfSalt),
  )
  const material = await crypto.subtle.importKey('raw', prf, 'HKDF', false, [
    'deriveKey',
  ])
  const kek = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: base64ToBytes(rec.hkdfSalt),
      info: utf8.encode('minima-passkey-kek-v1'),
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  )
  const plain = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: base64ToBytes(rec.wrapped.iv),
      additionalData: utf8.encode(
        `minima-passkey-v1:${rec.vaultId}:${rec.credentialId}`,
      ),
    },
    kek,
    base64ToBytes(rec.wrapped.ct),
  )
  return Array.from(new Uint8Array(plain))
}

function hasAdditionalData(algorithm: unknown): boolean {
  return (
    typeof algorithm === 'object' &&
    algorithm !== null &&
    'additionalData' in algorithm
  )
}

function allZero(bytes: Uint8Array): boolean {
  return bytes.every((b) => b === 0)
}

async function enrolled(): Promise<void> {
  await createVault(PW)
  await enablePasskey(PW)
  lockVault()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(NOW))
  lockVault()
  mockStore.clear()
  localStorage.clear()
  fakeWebAuthn.reset()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('constants', () => {
  it('uses the specified HKDF info and additional data', () => {
    expect(PASSKEY_HKDF_INFO).toBe('minima-passkey-kek-v1')
    expect(new TextDecoder().decode(passkeyAdditionalData('v-1', 'abc'))).toBe(
      'minima-passkey-v1:v-1:abc',
    )
    expect(new TextDecoder().decode(passkeyAdditionalData('v-2', 'x_y'))).toBe(
      'minima-passkey-v1:v-2:x_y',
    )
  })
})

describe('round trip', () => {
  it('unlocks with the passkey and decrypts the data written before', async () => {
    await createVault(PW)
    await addIncome({ categoryId: 'ic-job', amount: 1234, currency: 'UAH' })
    await enablePasskey(PW)
    lockVault()
    expect(getLocalDbKey()).toBeNull()

    const result = await unlockWithPasskey()

    expect(result).toEqual({ recoveryKey: null })
    expect(getLocalDbKey()).not.toBeNull()
    expect((await getAllIncome()).map((i) => i.amount)).toEqual([1234])

    // The same DEK: data written now opens after a password unlock.
    await addIncome({ categoryId: 'ic-job', amount: 55, currency: 'UAH' })
    lockVault()
    await unlockWithPassword(PW)
    expect((await getAllIncome()).map((i) => i.amount).sort()).toEqual([1234, 55].sort())
  })

  it('stores the specified record, wraps the DEK as specified and keeps no plaintext', async () => {
    await createVault(PW)
    const headerBefore = JSON.stringify(header())

    await enablePasskey(PW)

    const rec = record()
    expect(Object.keys(rec).sort()).toEqual([
      'createdAt',
      'credentialId',
      'hkdfSalt',
      'prfSalt',
      'v',
      'vaultId',
      'wrapped',
    ])
    expect(Object.keys(rec.wrapped).sort()).toEqual(['ct', 'iv'])
    expect(rec.v).toBe(1)
    expect(rec.vaultId).toBe(header().vaultId)
    expect(rec.createdAt).toBe(NOW)
    expect(rec.credentialId).toBe(base64url(fakeWebAuthn.lastCredentialId))
    expect(rec.credentialId).not.toMatch(/[+/=]/)
    expect(Array.from(base64ToBytes(rec.prfSalt))).toEqual(fakeWebAuthn.createSalts[0])
    expect(base64ToBytes(rec.prfSalt)).toHaveLength(32)
    expect(base64ToBytes(rec.hkdfSalt)).toHaveLength(16)
    expect(base64ToBytes(rec.wrapped.iv)).toHaveLength(12)
    expect(JSON.stringify(header())).toBe(headerBefore)

    const dek = await rawDek(PW)
    expect(dek).toHaveLength(32)
    expect(await openWrapped(rec)).toEqual(Array.from(dek))

    for (const value of [rec.prfSalt, rec.hkdfSalt, rec.wrapped.iv, rec.wrapped.ct]) {
      expect(Array.from(base64ToBytes(value))).not.toEqual(Array.from(dek))
    }
    const prf = await fakeWebAuthn.prfOf(
      fakeWebAuthn.credentialSecret,
      base64ToBytes(rec.prfSalt),
    )
    const text = Array.from(mockStore.values())
      .map((v) => JSON.stringify(v))
      .join('\n')
    for (const secret of [dek, prf]) {
      expect(text).not.toContain(bytesToBase64(secret))
      expect(text).not.toContain(base64url(Array.from(secret)))
      expect(text).not.toContain(Array.from(secret).join(','))
    }
  })

  it('wraps with a non-extractable AES-GCM 256 key and zeroes the DEK and PRF bytes', async () => {
    await createVault(PW)
    const encrypt = vi.spyOn(crypto.subtle, 'encrypt')

    await enablePasskey(PW)

    const call = encrypt.mock.calls.find((c) => hasAdditionalData(c[0]))
    if (!call) throw new Error('nothing was encrypted with additional data')
    expect(call[1].extractable).toBe(false)
    expect(call[1].algorithm).toEqual({ name: 'AES-GCM', length: 256 })
    expect(call[2].byteLength).toBe(32)
    expect(allZero(call[2] as Uint8Array)).toBe(true)
    expect(fakeWebAuthn.handedOut).toHaveLength(1)
    expect(fakeWebAuthn.handedOut.every(allZero)).toBe(true)
  })

  it('zeroes the DEK and PRF bytes on unlock', async () => {
    await enrolled()
    fakeWebAuthn.handedOut = []
    const decrypt = vi.spyOn(crypto.subtle, 'decrypt')

    await unlockWithPasskey()

    const index = decrypt.mock.calls.findIndex((c) => hasAdditionalData(c[0]))
    expect(index).toBeGreaterThanOrEqual(0)
    const plain: ArrayBuffer = await decrypt.mock.results[index].value
    expect(plain.byteLength).toBe(32)
    expect(allZero(new Uint8Array(plain))).toBe(true)
    expect(fakeWebAuthn.handedOut).toHaveLength(1)
    expect(fakeWebAuthn.handedOut.every(allZero)).toBe(true)
  })

  it('logs nothing on success or failure paths', async () => {
    const spies = (['log', 'info', 'debug', 'warn'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => undefined),
    )
    await enrolled()
    await unlockWithPasskey()
    lockVault()
    fakeWebAuthn.credentialSecret = new Uint8Array(32).fill(9)
    expect(await codeOf(unlockWithPasskey())).toBe('passkey-stale')

    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
  })

  it('replaces an earlier record when turned on again', async () => {
    await createVault(PW)
    await enablePasskey(PW)
    const first = record()
    await enablePasskey(PW)
    const second = record()

    expect(second.credentialId).not.toBe(first.credentialId)
    expect(second.prfSalt).not.toBe(first.prfSalt)
    expect(second.hkdfSalt).not.toBe(first.hkdfSalt)
    lockVault()
    await unlockWithPasskey()
    expect(getLocalDbKey()).not.toBeNull()
  })
})

describe('enablePasskey refusals', () => {
  it('a wrong password counts, writes nothing and never reaches the port', async () => {
    await createVault(PW)

    expect(await codeOf(enablePasskey(WRONG))).toBe('incorrect-password')

    expect(settings().failedUnlockAttempts).toBe(1)
    expect(stored()).toBeUndefined()
    expect(createCredential).not.toHaveBeenCalled()
    expect(getAssertion).not.toHaveBeenCalled()
  })

  it('is invalid-state when locked, with no write and no port call', async () => {
    await createVault(PW)
    lockVault()
    const before = JSON.stringify(settings())

    const err = await enablePasskey(PW).then(
      () => null,
      (e: unknown) => e as { code: string; message: string },
    )

    expect(err?.code).toBe('invalid-state')
    expect(err?.message).toBe('Vault is locked')
    expect(stored()).toBeUndefined()
    expect(JSON.stringify(settings())).toBe(before)
    expect(createCredential).not.toHaveBeenCalled()
  })

  it('is invalid-state without a v2 vault', async () => {
    unlockLocalDb(
      await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt',
      ]),
    )

    expect(await codeOf(enablePasskey(PW))).toBe('invalid-state')
    expect(stored()).toBeUndefined()
    expect(createCredential).not.toHaveBeenCalled()
  })

  it('is throttled during a password delay, before any port call', async () => {
    await createVault(PW)
    seedCounter(7, LATER)

    expect(await codeOf(enablePasskey(PW))).toBe('throttled')

    expect(settings().failedUnlockAttempts).toBe(7)
    expect(stored()).toBeUndefined()
    expect(createCredential).not.toHaveBeenCalled()
  })

  it('is damaged when the DEK fails the verifier: no port call, counter and record unchanged', async () => {
    await createVault(PW)
    const h = header()
    const ct = base64ToBytes(h.verifier.ct)
    ct[0] ^= 1
    mockStore.set(META_VAULT_KEY, {
      ...h,
      verifier: { ...h.verifier, ct: bytesToBase64(ct) },
    })
    seedCounter(3)
    const old = seededRecord(h.vaultId)
    mockStore.set(META_PASSKEY_KEY, old)

    expect(await codeOf(enablePasskey(PW))).toBe('damaged')

    expect(settings().failedUnlockAttempts).toBe(3)
    expect(stored()).toEqual(old)
    expect(createCredential).not.toHaveBeenCalled()
  })

  it('resets the counter once the password passes, even if the passkey step is cancelled, and zeroes the DEK', async () => {
    await createVault(PW)
    seedCounter(3)
    fakeWebAuthn.createMode = 'cancel'
    const decrypt = vi.spyOn(crypto.subtle, 'decrypt')

    expect(await codeOf(enablePasskey(PW))).toBe('passkey-cancelled')

    expect(settings().failedUnlockAttempts).toBe(0)
    const dek: ArrayBuffer = await decrypt.mock.results[0].value
    expect(dek.byteLength).toBe(32)
    expect(allZero(new Uint8Array(dek))).toBe(true)
  })
})

describe('enrolment variants', () => {
  it('uses the PRF from create without an extra get', async () => {
    await createVault(PW)
    await enablePasskey(PW)

    expect(createCredential).toHaveBeenCalledTimes(1)
    expect(getAssertion).not.toHaveBeenCalled()
    expect(stored()).toBeDefined()
  })

  it('runs exactly one get with the new credential when create enables PRF without a result', async () => {
    await createVault(PW)
    fakeWebAuthn.createMode = 'enabled-no-results'

    await enablePasskey(PW)

    expect(getAssertion).toHaveBeenCalledTimes(1)
    const input = vi.mocked(getAssertion).mock.calls[0][0]
    expect(Array.from(input.credentialId)).toEqual(fakeWebAuthn.lastCredentialId)
    expect(Array.from(input.prfSalt)).toEqual(fakeWebAuthn.createSalts[0])
    expect(await openWrapped(record())).toEqual(Array.from(await rawDek(PW)))
    expect(fakeWebAuthn.handedOut.every(allZero)).toBe(true)
  })

  it.each(['disabled', 'undefined'] as const)(
    'is passkey-unsupported when prfEnabled is %s without a result',
    async (mode) => {
      await createVault(PW)
      fakeWebAuthn.createMode = mode

      expect(await codeOf(enablePasskey(PW))).toBe('passkey-unsupported')

      expect(stored()).toBeUndefined()
      expect(getAssertion).not.toHaveBeenCalled()
    },
  )

  it('treats a PRF of the wrong length as no PRF', async () => {
    await createVault(PW)
    vi.mocked(createCredential).mockResolvedValueOnce({
      credentialId: new Uint8Array([1, 2, 3]),
      prfFirst: new Uint8Array(16).fill(5),
      prfEnabled: false,
    })

    expect(await codeOf(enablePasskey(PW))).toBe('passkey-unsupported')
    expect(stored()).toBeUndefined()
  })

  it.each([
    ['no-prf', 'passkey-unsupported'],
    ['cancel', 'passkey-cancelled'],
    ['fail', 'passkey-failed'],
  ] as const)('an extra get ending in %s gives %s and keeps the old record', async (mode, code) => {
    await createVault(PW)
    const old = seededRecord(header().vaultId)
    mockStore.set(META_PASSKEY_KEY, old)
    fakeWebAuthn.createMode = 'enabled-no-results'
    fakeWebAuthn.getMode = mode

    expect(await codeOf(enablePasskey(PW))).toBe(code)
    expect(stored()).toEqual(old)
  })

  it.each([
    ['cancel', 'passkey-cancelled'],
    ['fail', 'passkey-failed'],
  ] as const)('create ending in %s gives %s with nothing stored', async (mode, code) => {
    await createVault(PW)
    fakeWebAuthn.createMode = mode

    expect(await codeOf(enablePasskey(PW))).toBe(code)

    expect(stored()).toBeUndefined()
    expect(getAssertion).not.toHaveBeenCalled()
  })
})

describe('writing the record', () => {
  it('writes nothing when the app locks during the ceremony', async () => {
    await createVault(PW)
    vi.mocked(createCredential).mockImplementationOnce((input) => {
      lockVault()
      return fakeWebAuthn.defaultCreate(input)
    })

    expect(await codeOf(enablePasskey(PW))).toBe('invalid-state')
    expect(stored()).toBeUndefined()
  })

  it('writes nothing when the vault changes during the ceremony', async () => {
    await createVault(PW)
    vi.mocked(createCredential).mockImplementationOnce((input) => {
      mockStore.set(META_VAULT_KEY, { ...header(), vaultId: 'another-vault' })
      return fakeWebAuthn.defaultCreate(input)
    })

    const err = await enablePasskey(PW).then(
      () => null,
      (e: unknown) => e as { code: string; message: string },
    )

    expect(err?.code).toBe('invalid-state')
    expect(err?.message).toBe('The vault changed during setup')
    expect(stored()).toBeUndefined()
  })

  it('waits for the meta:passkey write lock', async () => {
    await createVault(PW)
    let release = (): void => undefined
    const held = withWriteLock(
      META_PASSKEY_KEY,
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        }),
    )
    const run = enablePasskey(PW)
    await vi.waitFor(() => expect(createCredential).toHaveBeenCalled(), {
      timeout: 30000,
    })
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(stored()).toBeUndefined()

    release()
    await run
    await held
    expect(stored()).toBeDefined()
  })
})

describe('getPasskeyStatus', () => {
  it("is 'none' without a record and 'enrolled' for this vault's record", async () => {
    await createVault(PW)
    expect(await getPasskeyStatus()).toBe('none')

    mockStore.set(META_PASSKEY_KEY, seededRecord(header().vaultId))
    expect(await getPasskeyStatus()).toBe('enrolled')
    expect(stored()).toBeDefined()
    expect(getAssertion).not.toHaveBeenCalled()
  })

  it('deletes a junk or foreign record when the header is readable', async () => {
    await createVault(PW)
    const good = seededRecord(header().vaultId)
    const bad: Array<unknown> = [
      'junk',
      { ...good, vaultId: 'another-vault' },
      { ...good, v: 2 },
      { ...good, createdAt: '' },
      { ...good, credentialId: '' },
      { ...good, credentialId: 'a+b/=' },
      { ...good, prfSalt: bytesToBase64(new Uint8Array(16)) },
      { ...good, hkdfSalt: bytesToBase64(new Uint8Array(32)) },
      { ...good, wrapped: { ...good.wrapped, iv: bytesToBase64(new Uint8Array(16)) } },
      { ...good, wrapped: { ...good.wrapped, ct: '' } },
    ]

    for (const value of bad) {
      mockStore.set(META_PASSKEY_KEY, value)
      expect(await getPasskeyStatus(), JSON.stringify(value)).toBe('none')
      expect(stored(), JSON.stringify(value)).toBeUndefined()
    }
  })

  it('deletes nothing without a readable v2 header', async () => {
    const rec = seededRecord('some-vault')
    mockStore.set(META_PASSKEY_KEY, rec)
    expect(await getPasskeyStatus()).toBe('none')
    expect(stored()).toEqual(rec)

    localStorage.setItem('minima_key_verify_u1', 'abcd')
    expect(await getPasskeyStatus()).toBe('none')
    expect(stored()).toEqual(rec)

    mockStore.set('income', new Uint8Array([1, 2, 3]))
    localStorage.clear()
    expect(await getPasskeyStatus()).toBe('none')
    expect(stored()).toEqual(rec)

    mockStore.set(META_VAULT_KEY, { v: 2 })
    expect(await getPasskeyStatus()).toBe('none')
    expect(stored()).toEqual(rec)
  })
})

describe('unlockWithPasskey failures', () => {
  it('is passkey-stale without a record, with no port call', async () => {
    await createVault(PW)
    lockVault()

    expect(await codeOf(unlockWithPasskey())).toBe('passkey-stale')
    expect(getAssertion).not.toHaveBeenCalled()
    expect(getLocalDbKey()).toBeNull()
  })

  it.each([
    ['a junk record', () => 'junk'],
    ['another vaultId', () => seededRecord('another-vault') as unknown],
  ])('is passkey-stale for %s, deletes it and never calls the port', async (_name, value) => {
    await createVault(PW)
    lockVault()
    mockStore.set(META_PASSKEY_KEY, value())

    expect(await codeOf(unlockWithPasskey())).toBe('passkey-stale')

    expect(stored()).toBeUndefined()
    expect(getAssertion).not.toHaveBeenCalled()
  })

  it('keeps the record and the counter on cancel, failure and a missing PRF', async () => {
    await enrolled()
    seedCounter(3)
    const before = JSON.stringify(record())

    fakeWebAuthn.getMode = 'cancel'
    expect(await codeOf(unlockWithPasskey())).toBe('passkey-cancelled')
    fakeWebAuthn.getMode = 'fail'
    expect(await codeOf(unlockWithPasskey())).toBe('passkey-failed')
    fakeWebAuthn.getMode = 'no-prf'
    expect(await codeOf(unlockWithPasskey())).toBe('passkey-failed')
    vi.mocked(getAssertion).mockResolvedValueOnce({
      credentialId: new Uint8Array([1]),
      prfFirst: new Uint8Array(16).fill(5),
      prfEnabled: undefined,
    })
    expect(await codeOf(unlockWithPasskey())).toBe('passkey-failed')

    expect(JSON.stringify(record())).toBe(before)
    expect(settings().failedUnlockAttempts).toBe(3)
    expect(getLocalDbKey()).toBeNull()
  })

  it('asks for the stored credential with the stored PRF salt', async () => {
    await enrolled()
    const rec = record()

    await unlockWithPasskey()

    expect(getAssertion).toHaveBeenCalledTimes(1)
    const input = vi.mocked(getAssertion).mock.calls[0][0]
    expect(base64url(Array.from(input.credentialId))).toBe(rec.credentialId)
    expect(bytesToBase64(input.prfSalt)).toBe(rec.prfSalt)
  })

  it('is passkey-stale for another credential secret and deletes the record', async () => {
    await enrolled()
    seedCounter(3)
    fakeWebAuthn.handedOut = []
    fakeWebAuthn.credentialSecret = new Uint8Array(32).fill(9)

    expect(await codeOf(unlockWithPasskey())).toBe('passkey-stale')

    expect(stored()).toBeUndefined()
    expect(settings().failedUnlockAttempts).toBe(3)
    expect(getLocalDbKey()).toBeNull()
    expect(fakeWebAuthn.handedOut.every(allZero)).toBe(true)
    await unlockWithPassword(PW)
    expect(getLocalDbKey()).not.toBeNull()
  })

  it('is passkey-stale when the stored credential id was swapped (bound by the additional data)', async () => {
    await enrolled()
    mockStore.set(META_PASSKEY_KEY, { ...record(), credentialId: 'b3RoZXI' })

    expect(await codeOf(unlockWithPasskey())).toBe('passkey-stale')
    expect(stored()).toBeUndefined()
  })

  it('keeps a record that was re-enrolled while the stale one was being checked', async () => {
    await enrolled()
    const fresh = { ...record(), createdAt: LATER, credentialId: 'bmV3ZXI' }
    vi.mocked(getAssertion).mockImplementationOnce((input) => {
      mockStore.set(META_PASSKEY_KEY, fresh)
      fakeWebAuthn.credentialSecret = new Uint8Array(32).fill(9)
      return fakeWebAuthn.defaultGet(input)
    })

    expect(await codeOf(unlockWithPasskey())).toBe('passkey-stale')
    expect(stored()).toEqual(fresh)
  })

  it('is damaged for a corrupted verifier, stays locked and keeps the record', async () => {
    await enrolled()
    const h = header()
    const ct = base64ToBytes(h.verifier.ct)
    ct[0] ^= 1
    mockStore.set(META_VAULT_KEY, {
      ...h,
      verifier: { ...h.verifier, ct: bytesToBase64(ct) },
    })
    const before = JSON.stringify(record())

    expect(await codeOf(unlockWithPasskey())).toBe('damaged')

    expect(getLocalDbKey()).toBeNull()
    expect(JSON.stringify(record())).toBe(before)
  })
})

describe('brute-force delay', () => {
  it('a passkey unlock works during an active delay and resets the counter', async () => {
    await enrolled()
    seedCounter(7, LATER)
    expect(await codeOf(unlockWithPassword(PW))).toBe('throttled')

    await unlockWithPasskey()

    expect(getLocalDbKey()).not.toBeNull()
    expect(settings().failedUnlockAttempts).toBe(0)
    expect(settings().unlockBlockedUntil).toBeNull()
  })
})

describe('disablePasskey', () => {
  it('deletes the record first, then signals the stored credential id', async () => {
    await createVault(PW)
    mockStore.set(META_PASSKEY_KEY, seededRecord(header().vaultId))
    let storedAtSignal: unknown = 'not called'
    vi.mocked(signalUnknownCredential).mockImplementationOnce(() => {
      storedAtSignal = stored()
      return Promise.resolve()
    })

    await disablePasskey()

    expect(storedAtSignal).toBeUndefined()
    expect(signalUnknownCredential).toHaveBeenCalledTimes(1)
    expect(signalUnknownCredential).toHaveBeenCalledWith('c2VlZGVkLWNyZWRlbnRpYWw')
    expect(await getPasskeyStatus()).toBe('none')
    expect(await codeOf(unlockWithPasskey())).toBe('passkey-stale')
  })

  it('ignores a failing signal', async () => {
    await createVault(PW)
    mockStore.set(META_PASSKEY_KEY, seededRecord(header().vaultId))
    vi.mocked(signalUnknownCredential).mockRejectedValueOnce(new Error('no'))

    await expect(disablePasskey()).resolves.toBeUndefined()
    expect(stored()).toBeUndefined()
  })

  it('does nothing without a record, and only deletes a record without a credential id', async () => {
    await createVault(PW)
    await expect(disablePasskey()).resolves.toBeUndefined()

    mockStore.set(META_PASSKEY_KEY, { v: 1 })
    await disablePasskey()

    expect(stored()).toBeUndefined()
    expect(signalUnknownCredential).not.toHaveBeenCalled()
  })
})
