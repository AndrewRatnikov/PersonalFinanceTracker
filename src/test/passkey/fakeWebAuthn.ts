// Test-only fake of the WebAuthn port (src/lib/passkey/webauthn.ts). Not a test
// file and never imported by app code. The PRF output is
// HMAC-SHA256(credentialSecret, prfSalt), 32 bytes, so replacing
// `fakeWebAuthn.credentialSecret` behaves like another authenticator.

import { vi } from 'vitest'

import type { PasskeyCredentialResult } from '@/lib/passkey/webauthn'

export type FakeCreateMode =
  | 'prf'
  | 'enabled-no-results'
  | 'disabled'
  | 'undefined'
  | 'cancel'
  | 'fail'

export type FakeGetMode = 'ok' | 'cancel' | 'fail' | 'no-prf'

type Bytes = Uint8Array<ArrayBuffer>

interface CreateInput {
  prfSalt: Bytes
}

interface GetInput {
  credentialId: Bytes
  prfSalt: Bytes
}

class PasskeyPortError extends Error {
  readonly code: 'cancelled' | 'failed'

  constructor(code: 'cancelled' | 'failed', message: string) {
    super(message)
    this.name = 'PasskeyPortError'
    this.code = code
  }
}

async function prfOf(secret: Bytes, salt: Bytes): Promise<Bytes> {
  const key = await crypto.subtle.importKey(
    'raw',
    secret,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, salt))
}

// Bytes chosen so that the base64 form holds '+', '/' and padding: a stored
// base64url id differs from plain base64.
function credentialIdNumber(n: number): Bytes {
  return new Uint8Array([0xfb, 0xef, 0xff, 0xfa, n, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
}

const isPasskeySupported = vi.fn<() => Promise<boolean>>()
const createCredential = vi.fn<(o: CreateInput) => Promise<PasskeyCredentialResult>>()
const getAssertion = vi.fn<(o: GetInput) => Promise<PasskeyCredentialResult>>()
const signalUnknownCredential = vi.fn<(credentialId: string) => Promise<void>>()

async function defaultCreate({ prfSalt }: CreateInput): Promise<PasskeyCredentialResult> {
  const mode = fakeWebAuthn.createMode
  if (mode === 'cancel') throw new PasskeyPortError('cancelled', 'NotAllowedError')
  if (mode === 'fail') throw new PasskeyPortError('failed', 'SecurityError')
  fakeWebAuthn.created += 1
  const credentialId = credentialIdNumber(fakeWebAuthn.created)
  fakeWebAuthn.lastCredentialId = Array.from(credentialId)
  fakeWebAuthn.createSalts.push(Array.from(prfSalt))
  let prfFirst: Bytes | null = null
  if (mode === 'prf') {
    prfFirst = await prfOf(fakeWebAuthn.credentialSecret, prfSalt)
    fakeWebAuthn.handedOut.push(prfFirst)
  }
  const prfEnabled =
    mode === 'undefined' ? undefined : mode !== 'disabled'
  return { credentialId, prfFirst, prfEnabled }
}

async function defaultGet({
  credentialId,
  prfSalt,
}: GetInput): Promise<PasskeyCredentialResult> {
  const mode = fakeWebAuthn.getMode
  if (mode === 'cancel') throw new PasskeyPortError('cancelled', 'NotAllowedError')
  if (mode === 'fail') throw new PasskeyPortError('failed', 'SecurityError')
  let prfFirst: Bytes | null = null
  if (mode === 'ok') {
    prfFirst = await prfOf(fakeWebAuthn.credentialSecret, prfSalt)
    fakeWebAuthn.handedOut.push(prfFirst)
  }
  return {
    credentialId: new Uint8Array(credentialId),
    prfFirst,
    prfEnabled: undefined,
  }
}

export const fakeWebAuthn = {
  credentialSecret: new Uint8Array(32).fill(7),
  createMode: 'prf' as FakeCreateMode,
  getMode: 'ok' as FakeGetMode,
  created: 0,
  lastCredentialId: [] as Array<number>,
  createSalts: [] as Array<Array<number>>,
  // The very PRF arrays handed to the code under test (to check zeroing).
  handedOut: [] as Array<Bytes>,
  prfOf,
  defaultCreate,
  defaultGet,
  reset(): void {
    fakeWebAuthn.credentialSecret = new Uint8Array(32).fill(7)
    fakeWebAuthn.createMode = 'prf'
    fakeWebAuthn.getMode = 'ok'
    fakeWebAuthn.created = 0
    fakeWebAuthn.lastCredentialId = []
    fakeWebAuthn.createSalts = []
    fakeWebAuthn.handedOut = []
    isPasskeySupported.mockReset().mockImplementation(() => Promise.resolve(true))
    createCredential.mockReset().mockImplementation(defaultCreate)
    getAssertion.mockReset().mockImplementation(defaultGet)
    signalUnknownCredential.mockReset().mockImplementation(() => Promise.resolve())
  },
}

fakeWebAuthn.reset()

export function fakeWebAuthnModule() {
  return {
    PasskeyPortError,
    isPasskeySupported,
    createCredential,
    getAssertion,
    signalUnknownCredential,
    mapWebAuthnError: vi.fn(
      () => new PasskeyPortError('failed', 'SecurityError'),
    ),
    buildCreateOptions: vi.fn(),
    buildGetOptions: vi.fn(),
  }
}
