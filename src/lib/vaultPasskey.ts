// Passkey unlock (docs/free-tier-spec.md §4.6): an optional, per-device third
// wrap of the vault DEK.
//
//   passkey PRF output (32 bytes) ──HKDF-SHA256(hkdfSalt, info
//     'minima-passkey-kek-v1')──► KEK_pk ── AES-GCM wrap (AAD
//     'minima-passkey-v1:<vaultId>:<credentialId>') ─► DEK
//
// The result lives in the plaintext IDB key `meta:passkey` of this device. It
// is not a data key: never synced, never backed up, and VaultHeaderV2 doesn't
// change. Turning it on needs the vault password (that is how the raw DEK is
// obtained); the password and the recovery key keep working as before.
//
// Brute-force rules: passkey failures and cancels never touch the counter, a
// passkey unlock is allowed during a password delay, and a passkey success
// resets the counter. A record that belongs to another vault, or that no
// longer opens (AES-GCM failure), is deleted and reported as 'passkey-stale'.
// The operations in vault.ts / backup.ts that change the DEK remove the record
// in the same transaction; the vaultId check and the AES-GCM failure here are
// the safety net.
//
// The PRF output, KEK_pk and the DEK bytes are never logged or stored; raw
// bytes are zeroed right after use. Nothing runs at import time.

import { del, get, set } from 'idb-keyval'

import { base64ToBytes, bytesToBase64 } from './crypto'
import { getLocalDbKey, getLocalStore, unlockLocalDb } from './localDb'
import {
  createCredential,
  getAssertion,
  signalUnknownCredential,
} from './passkey/webauthn'
import {
  META_PASSKEY_KEY,
  VaultError,
  getVaultHeader,
  getVaultState,
  openDek,
  recordSuccess,
  unwrapDek,
} from './vault'
import { withWriteLock } from './writeLock'
import type { UseStore } from 'idb-keyval'
import type { PasskeyCredentialResult } from './passkey/webauthn'
import type { UnlockResult } from './vault'

export const PASSKEY_HKDF_INFO = 'minima-passkey-kek-v1'

export type PasskeyStatus = 'none' | 'enrolled'

export interface PasskeyRecordV1 {
  v: 1
  vaultId: string
  credentialId: string // base64url, no padding
  prfSalt: string // base64, 32 bytes
  hkdfSalt: string // base64, 16 bytes
  wrapped: { iv: string; ct: string } // base64, iv 12 bytes
  createdAt: string // ISO
}

type Bytes = Uint8Array<ArrayBuffer>

const PRF_BYTES = 32
const PRF_SALT_BYTES = 32
const HKDF_SALT_BYTES = 16
const IV_BYTES = 12
const DEK_BYTES = 32

const utf8 = new TextEncoder()

export function passkeyAdditionalData(vaultId: string, credentialId: string): Bytes {
  return utf8.encode(`minima-passkey-v1:${vaultId}:${credentialId}`)
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function randomBytes(n: number): Bytes {
  return crypto.getRandomValues(new Uint8Array(n))
}

function toBase64url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64url(text: string): Bytes {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/')
  return base64ToBytes(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
}

const BASE64URL = /^[A-Za-z0-9_-]+$/

function decodedLength(b64: unknown): number {
  if (typeof b64 !== 'string' || b64 === '') return -1
  return base64ToBytes(b64).length
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value !== ''
}

function parseRecord(raw: unknown): PasskeyRecordV1 | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Partial<Record<keyof PasskeyRecordV1, unknown>>
  try {
    if (r.v !== 1) return null
    if (!isNonEmptyString(r.vaultId) || !isNonEmptyString(r.createdAt)) return null
    if (!isNonEmptyString(r.credentialId) || !BASE64URL.test(r.credentialId)) {
      return null
    }
    if (fromBase64url(r.credentialId).length === 0) return null
    if (decodedLength(r.prfSalt) !== PRF_SALT_BYTES) return null
    if (decodedLength(r.hkdfSalt) !== HKDF_SALT_BYTES) return null
    const wrapped = r.wrapped
    if (!wrapped || typeof wrapped !== 'object') return null
    const box = wrapped as { iv?: unknown; ct?: unknown }
    if (decodedLength(box.iv) !== IV_BYTES) return null
    if (decodedLength(box.ct) <= 0) return null
  } catch {
    // A base64 decode failure.
    return null
  }
  return raw as PasskeyRecordV1
}

async function deriveKekPk(prf: Bytes, hkdfSalt: Bytes): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', prf, { name: 'HKDF' }, false, [
    'deriveKey',
  ])
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: hkdfSalt,
      info: utf8.encode(PASSKEY_HKDF_INFO),
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

// Port errors are recognised by name, so a test fake may throw its own class.
function portError(err: unknown): unknown {
  if (
    typeof err === 'object' &&
    err !== null &&
    (err as { name?: unknown }).name === 'PasskeyPortError'
  ) {
    return (err as { code?: unknown }).code === 'cancelled'
      ? new VaultError('passkey-cancelled', 'Passkey cancelled')
      : new VaultError('passkey-failed', 'Passkey failed')
  }
  return err
}

async function callPort(
  fn: () => Promise<PasskeyCredentialResult>,
): Promise<PasskeyCredentialResult> {
  try {
    return await fn()
  } catch (err) {
    throw portError(err)
  }
}

function lockedError(): VaultError {
  return new VaultError('invalid-state', 'Vault is locked')
}

function staleError(): VaultError {
  return new VaultError('passkey-stale', 'Passkey no longer valid')
}

// Deletes the record only if it is still the one judged bad: the same
// credentialId and createdAt, or still unparseable. A record another tab
// enrolled meanwhile is kept.
async function deleteIfSame(store: UseStore, seen: unknown): Promise<void> {
  const seenRec = parseRecord(seen)
  await withWriteLock(META_PASSKEY_KEY, async () => {
    const current = await get<unknown>(META_PASSKEY_KEY, store)
    if (current === undefined) return
    const currentRec = parseRecord(current)
    const same = seenRec
      ? currentRec !== null &&
        currentRec.credentialId === seenRec.credentialId &&
        currentRec.createdAt === seenRec.createdAt
      : currentRec === null
    if (same) await del(META_PASSKEY_KEY, store)
  })
}

function usablePrf(prf: Bytes | null): Bytes | null {
  return prf && prf.length === PRF_BYTES ? prf : null
}

// ── API ───────────────────────────────────────────────────────────────────────

export async function getPasskeyStatus(): Promise<PasskeyStatus> {
  const store = getLocalStore()
  if (!store) return 'none'
  const raw = await get<unknown>(META_PASSKEY_KEY, store)
  if (raw === undefined) return 'none'
  let vaultId: string
  try {
    vaultId = (await getVaultHeader()).vaultId
  } catch {
    // No vault or a malformed header: nothing to compare with, delete nothing.
    return 'none'
  }
  const rec = parseRecord(raw)
  if (!rec || rec.vaultId !== vaultId) {
    await deleteIfSame(store, raw)
    return 'none'
  }
  return 'enrolled'
}

export async function enablePasskey(password: string): Promise<void> {
  const store = getLocalStore()
  if (!store || !getLocalDbKey() || (await getVaultState()) !== 'v2') {
    throw lockedError()
  }
  const header = await getVaultHeader()
  // The password check counts toward the brute-force delay like verifyPassword.
  const dekBytes = await unwrapDek(store, header, { password })
  const prfArrays: Array<Bytes> = []
  try {
    await openDek(header, dekBytes)
    await recordSuccess(store)

    const prfSalt = randomBytes(PRF_SALT_BYTES)
    const created = await callPort(() => createCredential({ prfSalt }))
    if (created.prfFirst) prfArrays.push(created.prfFirst)
    let prf = usablePrf(created.prfFirst)
    if (!prf && created.prfEnabled === true) {
      const got = await callPort(() =>
        getAssertion({ credentialId: created.credentialId, prfSalt }),
      )
      if (got.prfFirst) prfArrays.push(got.prfFirst)
      prf = usablePrf(got.prfFirst)
    }
    if (!prf) throw new VaultError('passkey-unsupported', 'Passkey has no PRF')

    const credentialId = toBase64url(created.credentialId)
    const hkdfSalt = randomBytes(HKDF_SALT_BYTES)
    const kek = await deriveKekPk(prf, hkdfSalt)
    for (const bytes of prfArrays) bytes.fill(0)
    const iv = randomBytes(IV_BYTES)
    const ct = await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: passkeyAdditionalData(header.vaultId, credentialId),
      },
      kek,
      dekBytes,
    )
    const record: PasskeyRecordV1 = {
      v: 1,
      vaultId: header.vaultId,
      credentialId,
      prfSalt: bytesToBase64(prfSalt),
      hkdfSalt: bytesToBase64(hkdfSalt),
      wrapped: { iv: bytesToBase64(iv), ct: bytesToBase64(new Uint8Array(ct)) },
      createdAt: new Date().toISOString(),
    }

    await withWriteLock(META_PASSKEY_KEY, async () => {
      // The ceremony can take up to a minute: the app may have locked, or the
      // vault changed, meanwhile.
      if (!getLocalDbKey()) throw lockedError()
      const now = await getVaultHeader()
      if (now.vaultId !== header.vaultId) {
        throw new VaultError('invalid-state', 'The vault changed during setup')
      }
      await set(META_PASSKEY_KEY, record, store)
    })
  } finally {
    dekBytes.fill(0)
    for (const bytes of prfArrays) bytes.fill(0)
  }
}

export async function unlockWithPasskey(): Promise<UnlockResult> {
  const store = getLocalStore()
  if (!store) throw new VaultError('invalid-state', 'No vault on this device')
  const raw = await get<unknown>(META_PASSKEY_KEY, store)
  if (raw === undefined) throw staleError()
  const header = await getVaultHeader()
  const rec = parseRecord(raw)
  if (!rec || rec.vaultId !== header.vaultId) {
    await deleteIfSame(store, raw)
    throw staleError()
  }

  const got = await callPort(() =>
    getAssertion({
      credentialId: fromBase64url(rec.credentialId),
      prfSalt: base64ToBytes(rec.prfSalt),
    }),
  )
  let kek: CryptoKey
  try {
    const prf = usablePrf(got.prfFirst)
    if (!prf) throw new VaultError('passkey-failed', 'Passkey gave no PRF output')
    kek = await deriveKekPk(prf, base64ToBytes(rec.hkdfSalt))
  } finally {
    got.prfFirst?.fill(0)
  }

  let dekBytes: Bytes | null = null
  try {
    const pt = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: base64ToBytes(rec.wrapped.iv),
        additionalData: passkeyAdditionalData(rec.vaultId, rec.credentialId),
      },
      kek,
      base64ToBytes(rec.wrapped.ct),
    )
    dekBytes = new Uint8Array(pt)
  } catch {
    // An AES-GCM failure: handled below as a stale record.
  }
  if (!dekBytes || dekBytes.length !== DEK_BYTES) {
    dekBytes?.fill(0)
    await deleteIfSame(store, raw)
    throw staleError()
  }

  let dek: CryptoKey
  try {
    // A failing verifier takes the same 'damaged' path as a password unlock.
    dek = await openDek(header, dekBytes)
  } finally {
    dekBytes.fill(0)
  }
  // Never throttled and never counted; a success resets the counter.
  await recordSuccess(store)
  unlockLocalDb(dek)
  return { recoveryKey: null }
}

export async function disablePasskey(): Promise<void> {
  const store = getLocalStore()
  if (!store) return
  const raw = await withWriteLock(META_PASSKEY_KEY, async () => {
    const value = await get<unknown>(META_PASSKEY_KEY, store)
    if (value !== undefined) await del(META_PASSKEY_KEY, store)
    return value
  })
  const credentialId =
    raw && typeof raw === 'object'
      ? (raw as { credentialId?: unknown }).credentialId
      : undefined
  if (isNonEmptyString(credentialId)) {
    try {
      await signalUnknownCredential(credentialId)
    } catch {
      // Ignored: the record is gone either way.
    }
  }
}
