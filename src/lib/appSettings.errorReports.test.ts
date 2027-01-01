// No CONTRACT_GAPs: getErrorReportsEnabled, updateAppSettings and
// ERROR_REPORTS_QUERY_KEY are specified in the Interface Contract. The last
// block runs the real reporter against the real setting.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ERROR_REPORTS_QUERY_KEY,
  getAppSettings,
  getErrorReportsEnabled,
  updateAppSettings,
} from '@/lib/appSettings'

const { mockStore, getLocalStore, idbGet } = vi.hoisted(() => {
  const store = new Map<string, unknown>()
  return {
    mockStore: store,
    getLocalStore: vi.fn(),
    idbGet: vi.fn((key: string) => Promise.resolve(store.get(key))),
  }
})

vi.mock('idb-keyval', () => ({
  createStore: () => 'mock-store',
  get: idbGet,
  set: (key: string, value: unknown) => {
    mockStore.set(key, value)
    return Promise.resolve()
  },
}))
vi.mock('@/lib/localDb', () => ({ getLocalStore }))
vi.mock('@/lib/vault', () => ({ META_SETTINGS_KEY: 'meta:settings' }))

beforeEach(() => {
  mockStore.clear()
  idbGet.mockClear()
  getLocalStore.mockReset().mockReturnValue('mock-store')
})

describe('the errorReports setting', () => {
  it('has its own query key under settings', () => {
    expect([...ERROR_REPORTS_QUERY_KEY]).toEqual(['settings', 'error-reports'])
  })

  it('is on when missing', async () => {
    expect(await getErrorReportsEnabled()).toBe(true)
    mockStore.set('meta:settings', { autoLockMinutes: 5 })
    expect(await getErrorReportsEnabled()).toBe(true)
  })

  it('persists off and on, keeping the other fields', async () => {
    mockStore.set('meta:settings', { autoLockMinutes: 5, openAppIn: 'family' })

    await updateAppSettings({ errorReports: false })
    expect(await getErrorReportsEnabled()).toBe(false)
    expect(mockStore.get('meta:settings')).toEqual({
      autoLockMinutes: 5,
      openAppIn: 'family',
      errorReports: false,
    })

    await updateAppSettings({ errorReports: true })
    expect(await getErrorReportsEnabled()).toBe(true)
  })

  it('rejects without a store', async () => {
    getLocalStore.mockReturnValue(null)

    await expect(getErrorReportsEnabled()).rejects.toThrow()
  })

  it('rejects when the read fails', async () => {
    idbGet.mockRejectedValueOnce(new Error('broken'))

    await expect(getErrorReportsEnabled()).rejects.toThrow()
  })

  it('does not change the shape of getAppSettings', async () => {
    await updateAppSettings({ errorReports: false })

    expect(Object.keys(await getAppSettings()).sort()).toEqual([
      'autoLockMinutes',
      'installHintDismissed',
      'persistRequestedAt',
      'recoveryKeyConfirmed',
    ])
  })
})

describe('the reporter follows the stored setting', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
    vi.stubEnv('DEV', false)
    vi.stubEnv('MODE', 'production')
    vi.stubEnv('VITE_SUPABASE_URL', 'https://project.example.supabase.co')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key-value')
    fetchMock.mockReset().mockResolvedValue(new Response('1'))
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  async function tick(ms: number): Promise<void> {
    await vi.advanceTimersByTimeAsync(ms)
    await vi.dynamicImportSettled()
    await vi.advanceTimersByTimeAsync(0)
  }

  it('off stops sending and on resumes it without a reload', async () => {
    const { reportError } = await import('@/lib/errorReport')
    mockStore.set('meta:settings', { errorReports: false })

    reportError(new TypeError('x'), 'query')
    await tick(2000)
    expect(fetchMock).not.toHaveBeenCalled()

    // Another tab switches it back on.
    mockStore.set('meta:settings', { errorReports: true })
    reportError(new TypeError('x'), 'query')
    await tick(2000)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    mockStore.set('meta:settings', { errorReports: false })
    reportError(new RangeError('x'), 'query')
    await tick(2000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
