// WebAuthn port for passkey unlock (docs/free-tier-spec.md §4.6). This is the
// only module that talks to the browser's credential API; everything else
// (vaultPasskey.ts, the UI, tests) goes through these functions, so tests can
// swap the whole module for a fake.
//
// There is no server: the challenge is required by the API but never checked,
// and the user id is random (no account id). What matters is the PRF
// extension output, which vaultPasskey.ts turns into KEK_pk. Errors carry only
// a code and the DOMException name, never any detail.
//
// No imports from the rest of the app.

export type PasskeyPortErrorCode = 'cancelled' | 'failed'

export class PasskeyPortError extends Error {
  readonly code: PasskeyPortErrorCode

  constructor(code: PasskeyPortErrorCode, message: string) {
    super(message)
    this.name = 'PasskeyPortError'
    this.code = code
  }
}

export interface PasskeyCredentialResult {
  credentialId: Uint8Array<ArrayBuffer>
  prfFirst: Uint8Array<ArrayBuffer> | null
  prfEnabled: boolean | undefined
}

type Bytes = Uint8Array<ArrayBuffer>

const RP_NAME = 'MinimaSpend'
const TIMEOUT_MS = 60000
const USER_ID_BYTES = 16
const CHALLENGE_BYTES = 32

// The statics read through a partial type: lib.dom declares some as always
// present (they aren't in every browser) and lacks signalUnknownCredential.
interface PasskeyStatics {
  getClientCapabilities: () => Promise<Record<string, boolean | undefined>>
  isUserVerifyingPlatformAuthenticatorAvailable: () => Promise<boolean>
  signalUnknownCredential: (o: {
    rpId: string
    credentialId: string
  }) => Promise<void>
}

function statics(): Partial<PasskeyStatics> | undefined {
  if (typeof window === 'undefined') return undefined
  return (window as { PublicKeyCredential?: Partial<PasskeyStatics> })
    .PublicKeyCredential
}

function randomBytes(n: number): Bytes {
  return crypto.getRandomValues(new Uint8Array(n))
}

export function mapWebAuthnError(err: unknown): PasskeyPortError {
  const name =
    typeof err === 'object' && err !== null && 'name' in err
      ? String(err.name)
      : 'UnknownError'
  const code: PasskeyPortErrorCode =
    name === 'NotAllowedError' || name === 'AbortError' ? 'cancelled' : 'failed'
  return new PasskeyPortError(code, name)
}

export function buildCreateOptions(o: {
  rpId: string
  userId: Bytes
  challenge: Bytes
  prfSalt: Bytes
}): PublicKeyCredentialCreationOptions {
  // `hints` is WebAuthn Level 3; this lib.dom only declares it on the JSON form.
  const options: PublicKeyCredentialCreationOptions & { hints: Array<string> } = {
    rp: { id: o.rpId, name: RP_NAME },
    user: { id: o.userId, name: RP_NAME, displayName: RP_NAME },
    challenge: o.challenge,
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
    timeout: TIMEOUT_MS,
    extensions: { prf: { eval: { first: o.prfSalt } } },
  }
  return options
}

export function buildGetOptions(o: {
  credentialId: Bytes
  challenge: Bytes
  prfSalt: Bytes
}): PublicKeyCredentialRequestOptions {
  return {
    challenge: o.challenge,
    allowCredentials: [{ type: 'public-key', id: o.credentialId }],
    userVerification: 'required',
    timeout: TIMEOUT_MS,
    extensions: { prf: { eval: { first: o.prfSalt } } },
  }
}

// A first answer only: the real one comes at enrolment (a password manager
// may still return a credential without PRF). Never rejects.
export async function isPasskeySupported(): Promise<boolean> {
  try {
    if (typeof window === 'undefined') return false
    if (window.isSecureContext !== true) return false
    const pkc = statics()
    if (!pkc) return false
    if (typeof pkc.getClientCapabilities === 'function') {
      try {
        const caps = await pkc.getClientCapabilities()
        return caps['extension:prf'] !== false
      } catch {
        // Fall through to the platform authenticator check.
      }
    }
    if (typeof pkc.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await pkc.isUserVerifyingPlatformAuthenticatorAvailable()
    }
    return false
  } catch {
    return false
  }
}

// A copy of the PRF output, so the caller owns (and can zero) the bytes.
function prfOf(cred: PublicKeyCredential): {
  prfFirst: Bytes | null
  prfEnabled: boolean | undefined
} {
  const ext = cred.getClientExtensionResults() as {
    prf?: { enabled?: boolean; results?: { first?: BufferSource } }
  }
  const first = ext.prf?.results?.first
  let prfFirst: Bytes | null = null
  if (first) {
    const view = ArrayBuffer.isView(first)
      ? new Uint8Array(first.buffer, first.byteOffset, first.byteLength)
      : new Uint8Array(first)
    prfFirst = new Uint8Array(view)
  }
  return { prfFirst, prfEnabled: ext.prf?.enabled }
}

export async function createCredential(o: {
  prfSalt: Bytes
}): Promise<PasskeyCredentialResult> {
  const publicKey = buildCreateOptions({
    rpId: location.hostname,
    userId: randomBytes(USER_ID_BYTES),
    challenge: randomBytes(CHALLENGE_BYTES),
    prfSalt: o.prfSalt,
  })
  let cred: Credential | null
  try {
    cred = await navigator.credentials.create({ publicKey })
  } catch (e) {
    throw mapWebAuthnError(e)
  }
  if (!cred) throw new PasskeyPortError('failed', 'no credential')
  const pk = cred as PublicKeyCredential
  const { prfFirst, prfEnabled } = prfOf(pk)
  return { credentialId: new Uint8Array(pk.rawId), prfFirst, prfEnabled }
}

export async function getAssertion(o: {
  credentialId: Bytes
  prfSalt: Bytes
}): Promise<PasskeyCredentialResult> {
  const publicKey = buildGetOptions({
    credentialId: o.credentialId,
    challenge: randomBytes(CHALLENGE_BYTES),
    prfSalt: o.prfSalt,
  })
  let cred: Credential | null
  try {
    cred = await navigator.credentials.get({ publicKey })
  } catch (e) {
    throw mapWebAuthnError(e)
  }
  if (!cred) throw new PasskeyPortError('failed', 'no credential')
  const pk = cred as PublicKeyCredential
  const { prfFirst } = prfOf(pk)
  return {
    credentialId: new Uint8Array(pk.rawId),
    prfFirst,
    prfEnabled: undefined,
  }
}

// Tells the password manager the passkey is gone (credentialId is the stored
// base64url string). Best effort: never rejects.
export async function signalUnknownCredential(
  credentialId: string,
): Promise<void> {
  try {
    const pkc = statics()
    if (typeof pkc?.signalUnknownCredential !== 'function') return
    await pkc.signalUnknownCredential({ rpId: location.hostname, credentialId })
  } catch {
    // Ignored: the record is already deleted.
  }
}
