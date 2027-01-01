// No CONTRACT_GAPs: which Family cycles report is specified in PRD criterion 25
// and plan section 4. The reporter is a spy; the stream runs against fake api,
// ports and record crypto, with real key bundles.

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as ErrorReport from '@/lib/errorReport'
import type { MySpace, SpaceMember, SpacesApi } from '@/lib/cloud/spacesApi'
import type { IdentityKeyPair, WrappedSpaceKey } from '@/lib/spaces/spaceCrypto'
import type { SpaceKeyEntry } from '@/lib/spaces/types'
import type { SyncRecord } from '@/lib/syncRecords'
import type {
  FamilyCryptoPort,
  FamilyPorts,
  FamilySyncMeta,
} from '@/lib/sync/types'
import { CloudError } from '@/lib/cloud/rpc'
import { bytesToBase64 } from '@/lib/crypto'
import { DecryptError } from '@/lib/dataErrors'
import { reportError } from '@/lib/errorReport'
import {
  generateIdentityKeyPair,
  generateIndexKey,
  generateSpaceKey,
  wrapSpaceKeyBundleForPublicKey,
} from '@/lib/spaces/spaceCrypto'
import { createFamilyStream } from '@/lib/sync/familyStream'

vi.mock('@/lib/errorReport', () => ({ reportError: vi.fn() }))

const SPACE = 'a1b2c3d4-0000-4000-8000-0000000000a1'
const OWNER = 'user-owner'
const BOB = 'user-bob'
const DEVICE = 'device-1'
const NOW = '2026-10-30T12:00:00.000Z'

let sk1: Uint8Array<ArrayBuffer>
let indexKey: Uint8Array<ArrayBuffer>
let pair: IdentityKeyPair
let wrapV1: WrappedSpaceKey
let wrapV2: WrappedSpaceKey

beforeAll(async () => {
  sk1 = generateSpaceKey()
  indexKey = generateIndexKey()
  pair = await generateIdentityKeyPair()
  wrapV1 = await wrapSpaceKeyBundleForPublicKey(
    { v: 1, keyVersion: 1, sk: sk1, indexKey },
    pair.publicKeyJwk,
  )
  wrapV2 = await wrapSpaceKeyBundleForPublicKey(
    { v: 1, keyVersion: 2, sk: generateSpaceKey(), indexKey },
    pair.publicKeyJwk,
  )
})

function owner(): SpaceMember {
  return {
    user_id: OWNER,
    email: 'owner@example.com',
    role: 'owner',
    status: 'active',
    public_key: pair.publicKeyJwk,
    requested_at: NOW,
    joined_at: NOW,
  }
}

function mySpace(over: Partial<MySpace> = {}): MySpace {
  return {
    space_id: SPACE,
    role: 'owner',
    status: 'active',
    key_version: 1,
    owner_id: OWNER,
    members: [owner()],
    my_keys: [{ key_version: 1, wrapped_key: wrapV1 }],
    open_invites: [],
    paused: false,
    limits: { max_members: 5 },
    last_seq: 0,
    record_count: 0,
    total_bytes: 0,
    ...over,
  }
}

const record: SyncRecord = {
  type: 'expense',
  id: 'e1',
  updatedAt: NOW,
  data: { id: 'e1', amount: 100, createdAt: NOW, updatedAt: NOW },
}

function row(ciphertext: string) {
  return {
    record_key: 'key-expense-e1',
    ciphertext,
    iv: 'iv',
    enc_v: 1,
    updated_at_ms: Date.parse(NOW),
    key_version: 1,
    author_id: BOB,
    device_id: 'other-device',
    seq: 1,
  }
}

function setup(
  options: { my?: MySpace | null; entry?: Partial<SpaceKeyEntry> } = {},
) {
  const world = {
    my: options.my === undefined ? mySpace() : options.my,
  }
  let entry: SpaceKeyEntry = {
    id: SPACE,
    keyVersion: 1,
    key: bytesToBase64(sk1),
    indexKey: bytesToBase64(indexKey),
    name: 'Home',
    role: 'owner',
    joinedAt: NOW,
    updatedAt: NOW,
    status: 'active',
    wrappedFor: { keyVersion: 1, userIds: [OWNER] },
    ...options.entry,
  }
  let meta: FamilySyncMeta = { localRev: 3 }
  const changed = { maxRev: 7, records: [] as Array<SyncRecord> }

  const spaces = {
    getMySpace: vi.fn(() => Promise.resolve(world.my)),
    rotateSpaceKey: vi.fn(() =>
      Promise.resolve({ space_id: SPACE, key_version: 2 }),
    ),
    pushSpaceRecords: vi.fn(() =>
      Promise.resolve({ results: [], last_seq: 100 }),
    ),
    pullSpaceRecords: vi.fn(() =>
      Promise.resolve({
        records: [] as Array<ReturnType<typeof row>>,
        has_more: false,
        last_seq: 0,
        key_version: 1,
      }),
    ),
  }
  const local = {
    isUnlocked: vi.fn(() => true),
    listSpaceKeyEntries: vi.fn(() => Promise.resolve([entry])),
    adoptSpaceKey: vi.fn((input: { keyVersion: number; sk: Uint8Array }) => {
      if (input.keyVersion > entry.keyVersion) {
        entry = {
          ...entry,
          keyVersion: input.keyVersion,
          key: bytesToBase64(new Uint8Array(input.sk)),
          previousKeys: [{ keyVersion: entry.keyVersion, key: entry.key }],
        }
      }
      return Promise.resolve(entry)
    }),
    updateSpaceEntry: vi.fn((_id: string, patch: Partial<SpaceKeyEntry>) => {
      entry = { ...entry, ...patch }
      return Promise.resolve(entry)
    }),
    ensureIdentityKeyPair: vi.fn(() => Promise.resolve(pair)),
    listChangedRecords: vi.fn(() => Promise.resolve(changed)),
    applyIncomingRecords: vi.fn(() =>
      Promise.resolve({ applied: 1, kept: 0, conflicts: 0 }),
    ),
    dedupeOccurrences: vi.fn(() => Promise.resolve(0)),
    compactTombstones: vi.fn(() => Promise.resolve(0)),
    getSpaceInfo: vi.fn(() => Promise.resolve(null)),
    getMemberProfiles: vi.fn(() => Promise.resolve([])),
    upsertMemberProfile: vi.fn(),
    onSpaceLocalChange: vi.fn(() => () => undefined),
  }
  const metaPort = {
    read: vi.fn(() => Promise.resolve({ ...meta })),
    update: vi.fn((_id: string, patch: Partial<FamilySyncMeta>) => {
      meta = { ...meta, ...patch }
      return Promise.resolve({ ...meta })
    }),
  }
  const crypto = {
    deriveKeys: vi.fn(() => Promise.resolve({})),
    encrypt: vi.fn(() =>
      Promise.resolve({
        record_key: 'key-expense-e1',
        ciphertext: JSON.stringify(record),
        iv: 'iv',
        enc_v: 1,
        updated_at_ms: Date.parse(NOW),
      }),
    ),
    decrypt: vi.fn((_keys: unknown, r: { ciphertext: string }) =>
      r.ciphertext === 'BAD'
        ? Promise.reject(new Error('cannot decrypt'))
        : Promise.resolve(JSON.parse(r.ciphertext) as SyncRecord),
    ),
  }
  const stream = createFamilyStream({
    spaces: spaces as unknown as SpacesApi,
    ports: {
      local,
      meta: metaPort,
      pending: {
        readJoin: vi.fn(() => null),
        saveJoin: vi.fn(),
        clearJoin: vi.fn(),
        clearInvite: vi.fn(),
      },
    } as unknown as FamilyPorts,
    getUserId: () => OWNER,
    crypto: crypto as unknown as FamilyCryptoPort,
    clock: {
      now: () => Date.parse(NOW),
      setTimeout: () => 0,
      clearTimeout: () => undefined,
      yieldToUi: () => Promise.resolve(),
    },
    defaultName: () => 'Family',
  })
  const checkpoint = vi.fn()
  const run = () =>
    stream.run({
      userId: OWNER,
      deviceId: DEVICE,
      status: {
        plan_id: 'family',
        has_sync: true,
        free_for_all: false,
        granted_by: 'entitlement',
        beta_joined_at: null,
        entitlement_status: 'active',
        current_period_end: null,
        limits: {
          sync: true,
          shared_spaces: true,
          max_devices: 5,
          max_records: 1000,
          max_bytes: 1000000,
        },
        vault: null,
        devices_count: 1,
        space: world.my
          ? {
              space_id: SPACE,
              role: world.my.role,
              status: world.my.status,
              paused: world.my.paused,
            }
          : null,
      },
      checkpoint,
      retryUnread: false,
    })
  return { world, spaces, local, meta: metaPort, changed, crypto, checkpoint, stream, run }
}

const calls = () => vi.mocked(reportError).mock.calls

function expectOne(error: unknown): void {
  expect(calls()).toHaveLength(1)
  expect(calls()[0][0]).toBe(error)
  expect(calls()[0][1]).toBe('family')
}

function halted(): Error {
  return Object.assign(new Error('stopped'), { name: 'CycleHalted' })
}

beforeEach(() => {
  vi.mocked(reportError).mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('an error that ends the cycle is reported once', () => {
  it('a server refusal', async () => {
    const w = setup()
    const error = new CloudError('quota_exceeded')
    w.spaces.getMySpace.mockRejectedValue(error)

    await w.run()

    expect(w.stream.getState().status).toBe('error')
    expectOne(error)
  })

  it('a DecryptError', async () => {
    const w = setup()
    const error = new DecryptError(`space:${SPACE}:categories`)
    w.local.listChangedRecords.mockRejectedValue(error)

    await w.run()

    expectOne(error)
  })

  it('an unexpected error', async () => {
    const w = setup()
    const error = new TypeError('boom')
    w.local.listChangedRecords.mockRejectedValue(error)

    await w.run()

    expectOne(error)
  })

  it('a failed "mark the copy" write adds no second report', async () => {
    const w = setup({ entry: { role: 'member' }, my: mySpace({ role: 'member' }) })
    const error = new CloudError('not_space_member')
    w.spaces.pullSpaceRecords.mockRejectedValue(error)
    w.local.updateSpaceEntry.mockRejectedValue(new Error('disk'))

    await w.run()

    expectOne(error)
  })

  it('a failed "save the error" write adds no second report', async () => {
    const w = setup()
    const error = new CloudError('quota_exceeded')
    w.spaces.pullSpaceRecords.mockRejectedValue(error)
    w.meta.update.mockRejectedValue(new Error('disk'))

    await w.run()

    expectOne(error)
  })

  it('a network error passes nothing the reporter would send', async () => {
    const actual =
      await vi.importActual<typeof ErrorReport>('@/lib/errorReport')
    const w = setup()
    w.spaces.getMySpace.mockRejectedValue(new CloudError('network'))

    await w.run()

    for (const [error] of calls()) {
      expect(actual.isExpectedError(error)).toBe(true)
    }
  })
})

describe('halts report nothing', () => {
  it('a halt at a checkpoint', async () => {
    const w = setup()
    w.checkpoint.mockImplementation(() => {
      throw halted()
    })

    await w.run()

    expect(reportError).not.toHaveBeenCalled()
  })

  it('an error thrown after the vault locked', async () => {
    const w = setup()
    w.spaces.pullSpaceRecords.mockImplementation(() => {
      w.checkpoint.mockImplementation(() => {
        throw halted()
      })
      return Promise.reject(new TypeError('locked'))
    })

    await w.run()

    expect(reportError).not.toHaveBeenCalled()
  })
})

describe('recovered errors and membership states report nothing', () => {
  it('a clean cycle', async () => {
    const w = setup()

    const result = await w.run()

    expect(result.status).toBe('synced')
    expect(reportError).not.toHaveBeenCalled()
  })

  it('key_outdated followed by a retry', async () => {
    const w = setup({ entry: { role: 'member' }, my: mySpace({ role: 'member' }) })
    w.changed.records = [record]
    w.spaces.getMySpace
      .mockResolvedValueOnce(mySpace({ role: 'member' }))
      .mockResolvedValue(
        mySpace({
          role: 'member',
          key_version: 2,
          my_keys: [
            { key_version: 1, wrapped_key: wrapV1 },
            { key_version: 2, wrapped_key: wrapV2 },
          ],
        }),
      )
    w.spaces.pushSpaceRecords.mockRejectedValueOnce(
      new CloudError('key_outdated'),
    )

    const result = await w.run()

    expect(w.spaces.pushSpaceRecords).toHaveBeenCalledTimes(2)
    expect(result.status).toBe('synced')
    expect(reportError).not.toHaveBeenCalled()
  })

  it('members_mismatch followed by a retry', async () => {
    const w = setup({
      entry: { wrappedFor: { keyVersion: 1, userIds: [OWNER, BOB] } },
    })
    w.spaces.rotateSpaceKey.mockRejectedValueOnce(
      new CloudError('members_mismatch'),
    )

    const result = await w.run()

    expect(w.spaces.rotateSpaceKey).toHaveBeenCalledTimes(2)
    expect(result.status).toBe('synced')
    expect(reportError).not.toHaveBeenCalled()
  })

  it('a rotation that leaves rotation-pending', async () => {
    const w = setup({
      entry: { wrappedFor: { keyVersion: 1, userIds: [OWNER, BOB] } },
    })
    w.spaces.rotateSpaceKey.mockRejectedValue(new CloudError('quota_exceeded'))

    const result = await w.run()

    expect(result.status).toBe('rotation-pending')
    expect(reportError).not.toHaveBeenCalled()
  })

  it('a Family key that does not open', async () => {
    const w = setup({
      my: mySpace({
        my_keys: [
          { key_version: 1, wrapped_key: wrapV1 },
          {
            key_version: 2,
            wrapped_key: 'not-a-bundle' as unknown as WrappedSpaceKey,
          },
        ],
      }),
    })

    await w.run()

    expect(console.error).toHaveBeenCalled()
    expect(reportError).not.toHaveBeenCalled()
  })

  it('a row that does not decrypt', async () => {
    const w = setup()
    w.spaces.pullSpaceRecords.mockResolvedValue({
      records: [row('BAD')],
      has_more: false,
      last_seq: 1,
      key_version: 1,
    })

    const result = await w.run()

    expect(result.skipped).toBe(1)
    expect(reportError).not.toHaveBeenCalled()
  })

  it('a rejected row', async () => {
    const w = setup()
    w.spaces.pullSpaceRecords.mockResolvedValue({
      records: [row(JSON.stringify(record))],
      has_more: false,
      last_seq: 1,
      key_version: 1,
    })
    w.local.applyIncomingRecords.mockRejectedValue(new Error('invalid'))

    const result = await w.run()

    expect(result.skipped).toBe(1)
    expect(reportError).not.toHaveBeenCalled()
  })

  it.each(['space_gone', 'not_space_member'] as const)(
    'the %s probe answer',
    async (code) => {
      const w = setup({ my: null })
      w.spaces.pullSpaceRecords.mockRejectedValue(new CloudError(code))

      await w.run()

      expect(w.local.updateSpaceEntry).toHaveBeenCalled()
      expect(reportError).not.toHaveBeenCalled()
    },
  )

  it.each<[string, Partial<MySpace>]>([
    ['paused', { paused: true }],
    ['pending approval', { status: 'pending' }],
  ])('%s', async (_label, over) => {
    const w = setup({ my: mySpace(over) })

    await w.run()

    expect(reportError).not.toHaveBeenCalled()
  })
})
