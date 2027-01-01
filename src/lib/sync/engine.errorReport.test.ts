// No CONTRACT_GAPs: which cycles report, and with what, is specified in PRD
// criterion 24 and plan section 4. The reporter is a spy; the engine runs
// against fake api and ports.

import { beforeEach, describe, expect, it, vi } from 'vitest'

import type * as ErrorReport from '@/lib/errorReport'
import type { SyncStatus } from '@/lib/cloud/types'
import type { SyncMeta, SyncPorts } from '@/lib/sync/types'
import { CloudError } from '@/lib/cloud/api'
import { DecryptError } from '@/lib/dataErrors'
import { reportError } from '@/lib/errorReport'
import { createSyncEngine } from '@/lib/sync/engine'

vi.mock('@/lib/errorReport', () => ({ reportError: vi.fn() }))

const VAULT = 'vault-1'

const ON_META: SyncMeta = {
  localRev: 9,
  enabled: true,
  userId: 'user-1',
  vaultId: VAULT,
  deviceId: 'device-1',
  pushedRev: 2,
  pullCursor: 10,
  headerRev: 1,
  lastSyncAt: null,
  lastError: null,
}

function status(over: Partial<SyncStatus> = {}): SyncStatus {
  return {
    plan_id: 'beta',
    has_sync: true,
    free_for_all: true,
    granted_by: 'free_for_all',
    beta_joined_at: null,
    entitlement_status: null,
    current_period_end: null,
    limits: { sync: true, max_devices: 5, max_records: 1000, max_bytes: 1000000 },
    vault: {
      vault_id: VAULT,
      header_rev: 1,
      record_count: 0,
      total_bytes: 0,
      last_seq: 10,
    },
    devices_count: 1,
    ...over,
  }
}

function setup(meta: Partial<SyncMeta> = {}) {
  let metaValue: SyncMeta = { ...ON_META, ...meta }
  const state = {
    userId: 'user-1' as string | null,
    online: true,
    unlocked: true,
    lockHeld: false,
  }
  const api = {
    getSyncStatus: vi.fn(() => Promise.resolve(status())),
    getVault: vi.fn(() => Promise.resolve<unknown>(null)),
    updateVaultHeader: vi.fn(() =>
      Promise.resolve({ vault_id: VAULT, header_rev: 2 }),
    ),
    pullRecords: vi.fn(() =>
      Promise.resolve({
        records: [] as Array<unknown>,
        has_more: false,
        last_seq: 10,
        vault_id: VAULT,
      }),
    ),
    pushRecords: vi.fn(),
  }
  const local = {
    isUnlocked: vi.fn(() => state.unlocked),
    listChangedRecords: vi.fn(() =>
      Promise.resolve({ maxRev: 2, records: [] }),
    ),
    applyIncomingRecords: vi.fn(() =>
      Promise.resolve({ applied: 0, kept: 0, conflicts: 0 }),
    ),
    compactTombstones: vi.fn(() => Promise.resolve(0)),
    dedupeOccurrences: vi.fn(() => Promise.resolve(0)),
    onLocalChange: vi.fn(() => () => undefined),
  }
  const vault = {
    getSyncKeys: vi.fn(() => Promise.resolve({})),
    getVaultHeader: vi.fn(() => Promise.resolve({})),
    adoptHeaderIfSameDek: vi.fn(() => Promise.resolve('unchanged')),
    headerMatchesDek: vi.fn(() => Promise.resolve(true)),
  }
  const metaPort = {
    read: vi.fn(() => Promise.resolve({ ...metaValue })),
    update: vi.fn((patch: Partial<SyncMeta>) => {
      metaValue = { ...metaValue, ...patch }
      return Promise.resolve({ ...metaValue })
    }),
  }
  const locks = {
    request: vi.fn(
      <T>(
        _name: string,
        _options: { ifAvailable: true },
        callback: (lock: unknown) => Promise<T>,
      ): Promise<T> => callback(state.lockHeld ? null : {}),
    ),
  }
  const engine = createSyncEngine({
    api: api as never,
    ports: { local, vault, meta: metaPort } as unknown as SyncPorts,
    getUserId: () => state.userId,
    crypto: { encrypt: vi.fn(), decrypt: vi.fn() },
    clock: {
      now: () => Date.parse('2026-10-24T12:00:00.000Z'),
      setTimeout: () => 0,
      clearTimeout: () => undefined,
      yieldToUi: () => Promise.resolve(),
    },
    isOnline: () => state.online,
    locks: locks as never,
    env: { listen: () => () => undefined, isVisible: () => true },
  })
  return { engine, api, local, vault, meta: metaPort, locks, state }
}

type World = ReturnType<typeof setup>

const calls = () => vi.mocked(reportError).mock.calls

function expectOne(error: unknown): void {
  expect(calls()).toHaveLength(1)
  expect(calls()[0][0]).toBe(error)
  expect(calls()[0][1]).toBe('sync')
}

beforeEach(() => {
  vi.mocked(reportError).mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('a cycle that succeeds or does not run reports nothing', () => {
  it.each<[string, (w: World) => void, string]>([
    ['synced', () => {}, 'synced'],
    ['offline', (w) => (w.state.online = false), 'offline'],
    ['locked', (w) => (w.state.unlocked = false), 'off'],
    ['lock held', (w) => (w.state.lockHeld = true), 'off'],
  ])('%s', async (_label, prepare, expected) => {
    const w = setup()
    prepare(w)

    const result = await w.engine.runCycle()

    expect(result.status).toBe(expected)
    expect(reportError).not.toHaveBeenCalled()
  })

  it('sync turned off', async () => {
    const w = setup({ enabled: false })

    await w.engine.runCycle()

    expect(reportError).not.toHaveBeenCalled()
  })
})

describe('a problem status without a thrown error', () => {
  const otherVault = status({
    vault: {
      vault_id: 'other',
      header_rev: 1,
      record_count: 0,
      total_bytes: 0,
      last_seq: 0,
    },
  })
  const newerHeader = status({
    vault: {
      vault_id: VAULT,
      header_rev: 2,
      record_count: 0,
      total_bytes: 0,
      last_seq: 10,
    },
  })

  it.each<[string, string, Partial<SyncMeta>, (w: World) => void]>([
    ['not signed in', 'not_signed_in', {}, (w) => (w.state.userId = null)],
    ['another account', 'other-account', {}, (w) => (w.state.userId = 'user-2')],
    [
      'no plan',
      'paused',
      {},
      (w) =>
        w.api.getSyncStatus.mockResolvedValue(
          status({
            has_sync: false,
            limits: { sync: false, max_devices: 0, max_records: 0, max_bytes: 0 },
          }),
        ),
    ],
    [
      'no cloud vault',
      'cloud-deleted',
      {},
      (w) => w.api.getSyncStatus.mockResolvedValue(status({ vault: null })),
    ],
    [
      'another cloud vault',
      'cloud-deleted',
      {},
      (w) => w.api.getSyncStatus.mockResolvedValue(otherVault),
    ],
    [
      'vault gone while adopting',
      'cloud-deleted',
      {},
      (w) => w.api.getSyncStatus.mockResolvedValue(newerHeader),
    ],
    [
      'adopted header mismatch',
      'vault-mismatch',
      {},
      (w) => {
        w.api.getSyncStatus.mockResolvedValue(newerHeader)
        w.api.getVault.mockResolvedValue({
          vault_id: VAULT,
          header: {},
          header_rev: 2,
        })
        w.vault.adoptHeaderIfSameDek.mockResolvedValue('mismatch')
      },
    ],
    [
      'pushed header mismatch',
      'vault-mismatch',
      { headerPending: true },
      (w) => {
        w.api.updateVaultHeader.mockRejectedValue(
          new CloudError('header_conflict'),
        )
        w.api.getVault.mockResolvedValue({
          vault_id: VAULT,
          header: {},
          header_rev: 2,
        })
        w.vault.headerMatchesDek.mockResolvedValue(false)
      },
    ],
  ])('%s reports SyncStatusError %s', async (_label, code, meta, prepare) => {
    const w = setup(meta)
    prepare(w)

    await w.engine.runCycle()

    expect(calls()).toHaveLength(1)
    const [error, source] = calls()[0]
    expect((error as Error).name).toBe('SyncStatusError')
    expect((error as { code: string }).code).toBe(code)
    expect(source).toBe('sync')
  })
})

describe('a thrown error is reported once, as thrown', () => {
  it.each(['quota_exceeded', 'device_removed', 'sync_not_included', 'unknown'] as const)(
    'CloudError %s',
    async (code) => {
      const w = setup()
      const error = new CloudError(code)
      w.api.getSyncStatus.mockRejectedValue(error)

      await w.engine.runCycle()

      expectOne(error)
    },
  )

  it('also when saving the sync error fails', async () => {
    const w = setup()
    const error = new CloudError('quota_exceeded')
    w.api.getSyncStatus.mockRejectedValue(error)
    w.meta.update.mockRejectedValue(new Error('disk'))

    await w.engine.runCycle()

    expectOne(error)
  })

  it('a DecryptError', async () => {
    const w = setup()
    const error = new DecryptError('categories')
    w.local.listChangedRecords.mockRejectedValue(error)

    const result = await w.engine.runCycle()

    expect(result.status).toBe('error')
    expectOne(error)
  })

  it('an unexpected error', async () => {
    const w = setup()
    const error = new TypeError('boom')
    w.local.listChangedRecords.mockRejectedValue(error)

    await w.engine.runCycle()

    expect(w.engine.getState().errorCode).toBe('unexpected')
    expectOne(error)
  })

  it('a failing lock', async () => {
    const w = setup()
    const error = new TypeError('lock')
    w.locks.request.mockImplementation(() => Promise.reject(error))

    await w.engine.runCycle()

    expectOne(error)
  })

  it('a network error passes nothing the reporter would send', async () => {
    const actual =
      await vi.importActual<typeof ErrorReport>('@/lib/errorReport')
    const w = setup()
    w.api.getSyncStatus.mockRejectedValue(new CloudError('network'))

    await w.engine.runCycle()

    for (const [error] of calls()) {
      expect(actual.isExpectedError(error)).toBe(true)
    }
  })
})

describe('a halted cycle reports nothing', () => {
  it('locked during the pull', async () => {
    const w = setup()
    w.api.pullRecords.mockImplementation(() => {
      w.state.unlocked = false
      return Promise.resolve({
        records: [],
        has_more: false,
        last_seq: 10,
        vault_id: VAULT,
      })
    })

    await w.engine.runCycle()

    expect(reportError).not.toHaveBeenCalled()
  })

  it('an error thrown after the vault locked', async () => {
    const w = setup()
    w.api.pullRecords.mockImplementation(() => {
      w.state.unlocked = false
      return Promise.reject(new TypeError('locked'))
    })

    await w.engine.runCycle()

    expect(reportError).not.toHaveBeenCalled()
  })

  it('an error thrown after stop()', async () => {
    const w = setup()
    w.api.getSyncStatus.mockImplementation(() => {
      w.engine.stop()
      return Promise.reject(new TypeError('stopped'))
    })

    await w.engine.runCycle()

    expect(reportError).not.toHaveBeenCalled()
  })
})
