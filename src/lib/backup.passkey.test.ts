// No CONTRACT_GAPs: what backup, sync, restore and hasLocalData do with
// meta:passkey is specified in the plan (section 4) and the Interface Contract.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { PasskeyRecordV1 } from '@/lib/vaultPasskey'
import { createBackup, restoreBackup, serializeBackup } from '@/lib/backup'
import { base64ToBytes, bytesToBase64 } from '@/lib/crypto'
import {
  addIncome,
  getAllIncome,
  getLocalDbKey,
  hasLocalData,
  listChangedRecords,
} from '@/lib/localDb'
import {
  META_PASSKEY_KEY,
  META_VAULT_KEY,
  createVault,
  getVaultState,
  lockVault,
} from '@/lib/vault'
import { withWriteLock } from '@/lib/writeLock'

const { mockStore, ctl } = vi.hoisted(() => ({
  mockStore: new Map<string, unknown>(),
  ctl: { failSetMany: false, setManyCalls: [] as Array<Array<string>> },
}))

vi.mock('idb-keyval', () => ({
  createStore: () => 'mock-store',
  get: (key: string) => Promise.resolve(mockStore.get(key)),
  set: (key: string, value: unknown) => {
    mockStore.set(key, value)
    return Promise.resolve()
  },
  setMany: (entries: Array<[string, unknown]>) => {
    ctl.setManyCalls.push(entries.map(([key]) => key))
    if (ctl.failSetMany) return Promise.reject(new Error('transaction aborted'))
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

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 })

const PW = 'correct horse battery'

const RECORD: PasskeyRecordV1 = {
  v: 1,
  vaultId: 'sentinel-vault-id',
  credentialId: 'U0VOVElORUwtY3JlZGVudGlhbA',
  prfSalt: bytesToBase64(new Uint8Array(32).fill(0x5a)),
  hkdfSalt: bytesToBase64(new Uint8Array(16).fill(0x6b)),
  wrapped: {
    iv: bytesToBase64(new Uint8Array(12).fill(0x7c)),
    ct: bytesToBase64(new TextEncoder().encode('SENTINEL-wrapped-ciphertext-bytes')),
  },
  createdAt: '2026-10-01T00:00:00.000Z',
}

const SENTINELS = [
  RECORD.vaultId,
  RECORD.credentialId,
  RECORD.prfSalt,
  RECORD.hkdfSalt,
  RECORD.wrapped.iv,
  RECORD.wrapped.ct,
  'meta:passkey',
  'hkdfSalt',
]

function stored(): unknown {
  return mockStore.get(META_PASSKEY_KEY)
}

function seed() {
  mockStore.set(META_PASSKEY_KEY, structuredClone(RECORD))
}

async function device(amount = 4321): Promise<void> {
  await createVault(PW)
  await addIncome({ categoryId: 'ic-job', amount, currency: 'UAH' })
}

async function backupText(): Promise<string> {
  await device()
  return serializeBackup(await createBackup())
}

function headerCommit(): Array<string> {
  const call = ctl.setManyCalls.find((keys) => keys.includes(META_VAULT_KEY))
  if (!call) throw new Error('no setMany wrote the header')
  return call
}

function wipeDevice() {
  lockVault()
  mockStore.clear()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-25T10:00:00.000Z'))
  wipeDevice()
  localStorage.clear()
  ctl.failSetMany = false
  ctl.setManyCalls = []
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the record is not data', () => {
  it('is never part of a backup, inside or outside the encrypted payload', async () => {
    // Without compression the payload is plain AES-GCM over the JSON.
    vi.stubGlobal('CompressionStream', undefined)
    await device()
    seed()

    const backup = await createBackup()

    // The payload is encrypted with the DEK in use.
    const dek = getLocalDbKey()
    if (!dek) throw new Error('the vault is locked')
    const payload = new TextDecoder().decode(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: base64ToBytes(backup.payload.iv) },
        dek,
        base64ToBytes(backup.payload.ct),
      ),
    )
    expect(backup.payload.enc).toBe('aes-gcm')
    expect(payload).toContain('4321')
    for (const sentinel of SENTINELS) {
      expect(payload).not.toContain(sentinel)
      expect(serializeBackup(backup)).not.toContain(sentinel)
    }
    expect(stored()).toEqual(RECORD)
  })

  it('is never listed as a changed record for sync', async () => {
    await device()
    seed()

    const text = JSON.stringify(await listChangedRecords(-1))

    expect(text).toContain('4321')
    for (const sentinel of SENTINELS) expect(text).not.toContain(sentinel)
  })

  it('does not count as local data', async () => {
    await createVault(PW)
    for (const key of Array.from(mockStore.keys())) {
      if (key !== META_VAULT_KEY) mockStore.delete(key)
    }
    seed()

    expect(await hasLocalData()).toBe(false)
    mockStore.delete(META_VAULT_KEY)
    expect(await getVaultState()).toBe('none')

    mockStore.set('income', new Uint8Array([1]))
    expect(await hasLocalData()).toBe(true)
  })
})

describe('restore that adopts the backup vault', () => {
  it('removes the record on a fresh device in the same setMany as the header', async () => {
    const text = await backupText()
    wipeDevice()
    seed()
    ctl.setManyCalls = []

    const summary = await restoreBackup(text, PW, 'replace')

    expect(summary.adoptedVault).toBe(true)
    expect(stored()).toBeUndefined()
    expect(headerCommit()).toContain(META_PASSKEY_KEY)
  })

  it('removes the record on an orphaned device', async () => {
    const text = await backupText()
    lockVault()
    mockStore.delete(META_VAULT_KEY)
    seed()
    expect(await getVaultState()).toBe('orphaned')
    ctl.setManyCalls = []

    const summary = await restoreBackup(text, PW, 'merge')

    expect(summary.adoptedVault).toBe(true)
    expect(stored()).toBeUndefined()
    expect(headerCommit()).toContain(META_PASSKEY_KEY)
  })

  it('leaves the record on a wrong password or a failed transaction', async () => {
    const text = await backupText()
    wipeDevice()
    seed()

    await expect(restoreBackup(text, 'wrong password', 'replace')).rejects.toThrow()
    expect(stored()).toEqual(RECORD)

    ctl.failSetMany = true
    await expect(restoreBackup(text, PW, 'replace')).rejects.toThrow('transaction aborted')
    expect(stored()).toEqual(RECORD)
  })

  it('writes no passkey key when there was no record', async () => {
    const text = await backupText()
    wipeDevice()
    ctl.setManyCalls = []

    await restoreBackup(text, PW, 'replace')

    expect(headerCommit()).not.toContain(META_PASSKEY_KEY)
  })

  it('commits under a lock that includes meta:passkey', async () => {
    const text = await backupText()
    wipeDevice()
    let release = (): void => undefined
    const held = withWriteLock(
      META_PASSKEY_KEY,
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        }),
    )
    const run = restoreBackup(text, PW, 'replace')
    await new Promise((resolve) => setTimeout(resolve, 1500))
    expect(mockStore.has(META_VAULT_KEY)).toBe(false)

    release()
    await run
    await held
    expect(mockStore.has(META_VAULT_KEY)).toBe(true)
  })
})

describe('restore into an unlocked vault', () => {
  function expectRecordUntouched() {
    expect(ctl.setManyCalls.length).toBeGreaterThan(0)
    for (const keys of ctl.setManyCalls) {
      expect(keys).not.toContain(META_PASSKEY_KEY)
    }
    expect(stored()).toEqual(RECORD)
  }

  it('replace neither removes nor writes the record', async () => {
    const text = await backupText()
    await addIncome({ categoryId: 'ic-job', amount: 7, currency: 'UAH' })
    seed()
    ctl.setManyCalls = []

    await restoreBackup(text, PW, 'replace')

    expect((await getAllIncome()).map((i) => i.amount)).toEqual([4321])
    expectRecordUntouched()
  })

  it('merge neither removes nor writes the record', async () => {
    // Another vault's backup, merged into this unlocked one.
    await device(99)
    const other = serializeBackup(await createBackup())
    wipeDevice()
    await device()
    seed()
    ctl.setManyCalls = []

    await restoreBackup(other, PW, 'merge')

    expect((await getAllIncome()).map((i) => i.amount).sort()).toEqual([4321, 99].sort())
    expectRecordUntouched()
  })
})
