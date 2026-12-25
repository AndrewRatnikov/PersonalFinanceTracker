// No CONTRACT_GAPs: which vault operations remove or keep meta:passkey is
// specified in the Interface Contract (module: vault additions).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { VaultHeaderV2 } from '@/lib/vault'
import type { PasskeyRecordV1 } from '@/lib/vaultPasskey'
import { bytesToBase64 } from '@/lib/crypto'
import { addIncome, clearLocalDb, getAllIncome } from '@/lib/localDb'
import { wipeLocalData } from '@/lib/localWipe'
import { setSyncChannel } from '@/lib/syncChannel'
import {
  META_PASSKEY_KEY,
  META_SETTINGS_KEY,
  META_VAULT_KEY,
  adoptCloudVault,
  adoptHeaderIfSameDek,
  changePassword,
  createVault,
  getVaultHeader,
  joinCloudVault,
  lockVault,
  regenerateRecoveryKey,
  resetPasswordWithRecoveryKey,
} from '@/lib/vault'
import { enablePasskey, getPasskeyStatus, unlockWithPasskey } from '@/lib/vaultPasskey'
import { withWriteLock } from '@/lib/writeLock'
import { fakeWebAuthn } from '@/test/passkey/fakeWebAuthn'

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
vi.mock('@/lib/passkey/webauthn', async () =>
  (await import('@/test/passkey/fakeWebAuthn')).fakeWebAuthnModule(),
)

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 })

const PW = 'local password 1'
const NEW_PW = 'brand new password 2'
const CLOUD_PW = 'cloud password 3'

function stored(): unknown {
  return mockStore.get(META_PASSKEY_KEY)
}

function seededRecord(vaultId = 'old-vault'): PasskeyRecordV1 {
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

function seed() {
  mockStore.set(META_PASSKEY_KEY, seededRecord())
}

function wipeDevice() {
  lockVault()
  mockStore.clear()
  localStorage.clear()
}

// A vault that exists only as a header (what the server would hold).
async function makeCloud(): Promise<VaultHeaderV2> {
  wipeDevice()
  await createVault(CLOUD_PW)
  const header = await getVaultHeader()
  wipeDevice()
  return header
}

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  )
  return (err as { code?: string } | null)?.code
}

// The setMany call that wrote the vault header.
function headerCommit(): Array<string> {
  const call = ctl.setManyCalls.find((keys) => keys.includes(META_VAULT_KEY))
  if (!call) throw new Error('no setMany wrote the header')
  return call
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-25T10:00:00.000Z'))
  wipeDevice()
  ctl.failSetMany = false
  ctl.setManyCalls = []
  fakeWebAuthn.reset()
  setSyncChannel(null)
})

afterEach(() => {
  vi.useRealTimers()
  setSyncChannel(undefined)
})

describe('createVault', () => {
  it('removes a leftover record in the same setMany as the header', async () => {
    seed()

    await createVault(PW)

    expect(stored()).toBeUndefined()
    expect(headerCommit()).toContain(META_PASSKEY_KEY)
    expect(await codeOf(unlockWithPasskey())).toBe('passkey-stale')
  })

  it('writes no passkey key when there was no record', async () => {
    await createVault(PW)
    expect(headerCommit()).not.toContain(META_PASSKEY_KEY)
  })

  it('leaves the record when the transaction fails', async () => {
    seed()
    ctl.failSetMany = true

    await expect(createVault(PW)).rejects.toThrow('transaction aborted')

    expect(stored()).toEqual(seededRecord())
  })

  it('commits under a lock that includes meta:passkey', async () => {
    let release = (): void => undefined
    const held = withWriteLock(
      META_PASSKEY_KEY,
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        }),
    )
    const run = createVault(PW)
    await new Promise((resolve) => setTimeout(resolve, 1500))
    expect(mockStore.has(META_VAULT_KEY)).toBe(false)

    release()
    await run
    await held
    expect(mockStore.has(META_VAULT_KEY)).toBe(true)
  })
})

describe('adoptCloudVault', () => {
  it('removes a leftover record in the same setMany as the header', async () => {
    const cloud = await makeCloud()
    seed()
    ctl.setManyCalls = []

    await adoptCloudVault(cloud, { password: CLOUD_PW })

    expect(stored()).toBeUndefined()
    expect(headerCommit()).toContain(META_PASSKEY_KEY)
  })

  it('leaves the record on a wrong password or a failed transaction', async () => {
    const cloud = await makeCloud()
    seed()

    expect(await codeOf(adoptCloudVault(cloud, { password: 'wrong one' }))).toBe(
      'incorrect-password',
    )
    expect(stored()).toEqual(seededRecord())

    ctl.failSetMany = true
    await expect(adoptCloudVault(cloud, { password: CLOUD_PW })).rejects.toThrow(
      'transaction aborted',
    )
    expect(stored()).toEqual(seededRecord())
  })

  it('writes no passkey key when there was no record', async () => {
    const cloud = await makeCloud()
    ctl.setManyCalls = []

    await adoptCloudVault(cloud, { password: CLOUD_PW })

    expect(headerCommit()).not.toContain(META_PASSKEY_KEY)
  })
})

describe('joinCloudVault', () => {
  it('removes the record in the re-key transaction', async () => {
    const cloud = await makeCloud()
    await createVault(PW)
    seed()
    ctl.setManyCalls = []

    await joinCloudVault(cloud, CLOUD_PW, {})

    expect(stored()).toBeUndefined()
    expect(headerCommit()).toContain(META_PASSKEY_KEY)
  })

  it('leaves the record when the join fails', async () => {
    const cloud = await makeCloud()
    await createVault(PW)
    seed()

    expect(await codeOf(joinCloudVault(cloud, 'wrong one', {}))).toBe('incorrect-password')
    expect(stored()).toEqual(seededRecord())

    ctl.failSetMany = true
    await expect(joinCloudVault(cloud, CLOUD_PW, {})).rejects.toThrow()
    expect(stored()).toEqual(seededRecord())
  })

  it('writes no passkey key when there was no record', async () => {
    const cloud = await makeCloud()
    await createVault(PW)
    ctl.setManyCalls = []

    await joinCloudVault(cloud, CLOUD_PW, {})

    expect(headerCommit()).not.toContain(META_PASSKEY_KEY)
  })
})

describe('removing all data', () => {
  it('wipeLocalData leaves no record', async () => {
    await createVault(PW)
    seed()

    await wipeLocalData()

    expect(stored()).toBeUndefined()
  })

  it('clearLocalDb leaves no record', async () => {
    seed()
    await clearLocalDb()
    expect(stored()).toBeUndefined()
  })
})

describe('operations that keep the DEK keep the record', () => {
  async function setup() {
    const { recoveryKey } = await createVault(PW)
    await addIncome({ categoryId: 'ic-job', amount: 321, currency: 'UAH' })
    await enablePasskey(PW)
    return { recoveryKey, before: JSON.stringify(stored()) }
  }

  async function expectStillUnlocks(before: string) {
    expect(JSON.stringify(stored())).toBe(before)
    lockVault()
    await unlockWithPasskey()
    expect((await getAllIncome()).map((i) => i.amount)).toEqual([321])
    expect(await getPasskeyStatus()).toBe('enrolled')
  }

  it('changePassword', async () => {
    const { before } = await setup()
    await changePassword(PW, NEW_PW)
    await expectStillUnlocks(before)
  })

  it('regenerateRecoveryKey', async () => {
    const { before } = await setup()
    await regenerateRecoveryKey(PW)
    await expectStillUnlocks(before)
  })

  it('resetPasswordWithRecoveryKey', async () => {
    const { before, recoveryKey } = await setup()
    lockVault()
    await resetPasswordWithRecoveryKey(recoveryKey, NEW_PW)
    await expectStillUnlocks(before)
  })

  it('adoptHeaderIfSameDek and lockVault leave it byte for byte', async () => {
    await createVault(PW)
    const first = await getVaultHeader()
    await changePassword(PW, NEW_PW)
    const second = await getVaultHeader()
    mockStore.set(META_VAULT_KEY, first)
    const rec = seededRecord(first.vaultId)
    mockStore.set(META_PASSKEY_KEY, rec)
    const settingsBefore = mockStore.get(META_SETTINGS_KEY)

    expect(await adoptHeaderIfSameDek(second)).toBe('adopted')
    lockVault()

    expect(stored()).toEqual(seededRecord(first.vaultId))
    expect(mockStore.get(META_SETTINGS_KEY)).toEqual(settingsBefore)
  })
})
