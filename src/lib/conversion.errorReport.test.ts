// No CONTRACT_GAPs: which conversion failures report is specified in PRD
// criterion 26. The real localDb runs on a Map-backed idb-keyval, as in
// conversion.background.test.ts; the reporter is a spy.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as LocalDb from '@/lib/localDb'
import type * as Rates from '@/lib/rates'
import {
  requestConversion,
  subscribeConversion,
  whenConversionIdle,
} from '@/lib/conversion'
import { DecryptError } from '@/lib/dataErrors'
import { clearDataProblem, getDataProblem } from '@/lib/dataProblem'
import { reportError } from '@/lib/errorReport'
import {
  addExpense,
  readEntriesForConversion,
  unlockLocalDb,
} from '@/lib/localDb'
import { RateUnavailableError } from '@/lib/rates/types'
import { SpaceLockedError } from '@/lib/spaces/types'

const { mockStore, fakeProvider } = vi.hoisted(() => ({
  mockStore: new Map<string, unknown>(),
  fakeProvider: { id: 'nbu', getRates: vi.fn() },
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

vi.mock('@/lib/rates', async (importOriginal) => ({
  ...(await importOriginal<typeof Rates>()),
  rateProvider: fakeProvider,
}))

vi.mock('@/lib/localDb', async (importOriginal) => {
  const actual = await importOriginal<typeof LocalDb>()
  return {
    ...actual,
    readEntriesForConversion: vi.fn(actual.readEntriesForConversion),
  }
})

vi.mock('@/lib/errorReport', () => ({ reportError: vi.fn() }))

beforeEach(async () => {
  mockStore.clear()
  vi.mocked(reportError).mockReset()
  vi.mocked(readEntriesForConversion).mockClear()
  fakeProvider.getRates.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  unlockLocalDb(
    await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]),
  )
})

afterEach(async () => {
  await whenConversionIdle()
  clearDataProblem()
  vi.restoreAllMocks()
})

async function runOnce(): Promise<void> {
  await requestConversion()
  await whenConversionIdle()
}

describe('conversion error reports', () => {
  it('a failed run reports the error as conversion', async () => {
    const error = new TypeError('boom')
    vi.mocked(readEntriesForConversion).mockRejectedValueOnce(error)

    await runOnce()

    expect(vi.mocked(reportError).mock.calls).toEqual([[error, 'conversion']])
  })

  it('a DecryptError is reported and still opens the data problem', async () => {
    const error = new DecryptError('income')
    vi.mocked(readEntriesForConversion).mockRejectedValueOnce(error)

    await runOnce()

    expect(getDataProblem()?.storageKey).toBe('income')
    expect(vi.mocked(reportError).mock.calls).toEqual([[error, 'conversion']])
  })

  it('a locked space reports nothing', async () => {
    vi.mocked(readEntriesForConversion).mockRejectedValueOnce(
      new SpaceLockedError('s1'),
    )

    await runOnce()

    expect(reportError).not.toHaveBeenCalled()
  })

  it('unavailable rates report nothing', async () => {
    fakeProvider.getRates.mockRejectedValue(new RateUnavailableError('none'))
    await addExpense({
      amount: 20,
      currency: 'USD',
      categoryId: 'c1',
      createdAt: new Date(2026, 9, 14, 12).toISOString(),
    })

    await runOnce()

    expect(fakeProvider.getRates).toHaveBeenCalled()
    expect(reportError).not.toHaveBeenCalled()
  })

  it('a subscriber failure reports nothing', async () => {
    const listener = vi.fn(() => {
      throw new Error('subscriber')
    })
    const stop = subscribeConversion(listener)

    await runOnce()
    stop()

    expect(listener).toHaveBeenCalled()
    expect(reportError).not.toHaveBeenCalled()
  })
})
