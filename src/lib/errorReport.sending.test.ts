// No CONTRACT_GAPs: sending, dedupe, the cap, the env conditions and the switch
// are specified in PRD criteria 13-16, 19, 20 and plan section 2. The module
// holds state, so every test loads a fresh copy.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { getErrorReportsEnabled } = vi.hoisted(() => ({
  getErrorReportsEnabled: vi.fn<() => Promise<boolean>>(),
}))

const URL_BASE = 'https://project.example.supabase.co'
const KEY = 'anon-key-value'
const fetchMock = vi.fn<typeof fetch>()

// The setting is spied on, not vi.mock'ed: reports raised in the same tick
// import appSettings concurrently, and right after resetModules() Vitest can
// then hand some of them the real module instead of the mock factory. The spy is
// set before errorReport loads, so a read at import time would reach it too.
async function load() {
  vi.resetModules()
  vi.spyOn(
    await import('@/lib/appSettings'),
    'getErrorReportsEnabled',
  ).mockImplementation(getErrorReportsEnabled)
  return import('@/lib/errorReport')
}

async function tick(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms)
  await vi.dynamicImportSettled()
  await vi.advanceTimersByTimeAsync(0)
}

interface Sent {
  source: string
  name: string
  code: string | null
  route: string | null
  frames: Array<string>
}

function batchOf(call = 0): Array<Sent> {
  const init = fetchMock.mock.calls[call][1]
  return (JSON.parse(init?.body as string) as { batch: Array<Sent> }).batch
}

function named(name: string, frame?: string): Error {
  const err = new Error('x')
  err.name = name
  err.stack = frame
    ? `${name}\n    at f (${window.location.origin}/assets/${frame})`
    : ''
  return err
}

function enable(): void {
  vi.stubEnv('DEV', false)
  vi.stubEnv('MODE', 'production')
  vi.stubEnv('VITE_SUPABASE_URL', URL_BASE)
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', KEY)
  vi.stubEnv('VITE_ERROR_REPORTS_DEV', '')
}

beforeEach(() => {
  vi.useFakeTimers()
  enable()
  getErrorReportsEnabled.mockReset().mockResolvedValue(true)
  fetchMock.mockReset().mockResolvedValue(new Response('1'))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('module and timer', () => {
  it('does nothing at import time', async () => {
    await load()
    await tick(5000)

    expect(vi.getTimerCount()).toBe(0)
    expect(getErrorReportsEnabled).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('returns at once and sends one batch 2 s after the first report', async () => {
    const { reportError } = await load()

    expect(reportError(named('First'), 'query')).toBeUndefined()
    await tick(1500)
    reportError(named('Second'), 'mutation')
    await tick(499)
    expect(fetchMock).not.toHaveBeenCalled()

    await tick(1)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(batchOf().map((r) => [r.name, r.source])).toEqual([
      ['First', 'query'],
      ['Second', 'mutation'],
    ])
  })

  it('starts a new timer for a report after the send', async () => {
    const { reportError } = await load()
    reportError(named('First'), 'query')
    await tick(2000)

    reportError(named('Later'), 'query')
    await tick(2000)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(batchOf(1).map((r) => r.name)).toEqual(['Later'])
  })

  it('posts to the rpc with keepalive, no credentials and no Authorization', async () => {
    const { reportError } = await load()
    reportError(named('First'), 'query')
    await tick(2000)

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`${URL_BASE}/rest/v1/rpc/report_client_errors`)
    expect(init?.method).toBe('POST')
    expect(init?.keepalive).toBe(true)
    expect(init?.credentials).toBe('omit')
    expect(init?.referrerPolicy).toBe('no-referrer')
    expect(init?.headers).toEqual({
      apikey: KEY,
      'Content-Type': 'application/json',
    })
    expect(Object.keys(JSON.parse(init?.body as string) as object)).toEqual([
      'batch',
    ])
    expect(Object.keys(batchOf()[0])).toHaveLength(13)
  })
})

describe('dedupe and cap', () => {
  it('sends each fingerprint once per page load', async () => {
    const { reportError } = await load()
    reportError(named('A', 'x.js:1:1'), 'query')
    reportError(named('A', 'x.js:1:1'), 'query')
    await tick(2000)
    reportError(named('A', 'x.js:1:1'), 'query')
    await tick(2000)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(batchOf()).toHaveLength(1)
  })

  it('source, name, code, route and first frame each make a new fingerprint', async () => {
    const { reportError } = await load()
    const base = () => named('A', 'x.js:1:1')
    reportError(base(), 'query')
    reportError(base(), 'mutation')
    reportError(named('B', 'x.js:1:1'), 'query')
    reportError(Object.assign(base(), { code: 'c1' }), 'query')
    reportError(base(), 'query', { route: '/analytics' })
    reportError(named('A', 'x.js:2:1'), 'query')
    await tick(2000)

    expect(batchOf()).toHaveLength(6)
  })

  it('sends at most 20 reports per page load', async () => {
    const { reportError } = await load()
    for (let i = 0; i < 15; i++) reportError(named(`E${i}`), 'query')
    await tick(2000)
    for (let i = 15; i < 30; i++) reportError(named(`E${i}`), 'query')
    await tick(2000)
    reportError(named('Extra'), 'query')
    await tick(2000)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(batchOf(0)).toHaveLength(15)
    expect(batchOf(1).map((r) => r.name)).toEqual([
      'E15',
      'E16',
      'E17',
      'E18',
      'E19',
    ])
  })
})

describe('route', () => {
  it('uses the router match at call time, and context.route wins', async () => {
    const { reportError, setErrorReportRoute } = await load()
    let current = '/transactions'
    setErrorReportRoute(() => current)
    reportError(named('A'), 'sync')
    current = '/analytics'
    reportError(named('B'), 'family')
    reportError(named('C'), 'query', { route: '/settings' })
    await tick(2000)

    expect(batchOf().map((r) => r.route)).toEqual([
      '/transactions',
      '/analytics',
      '/settings',
    ])
  })

  it('is null for a throwing source, __root__ or no source', async () => {
    const { reportError, setErrorReportRoute } = await load()
    reportError(named('A'), 'query')
    setErrorReportRoute(() => {
      throw new Error('no router')
    })
    reportError(named('B'), 'query')
    setErrorReportRoute(() => '__root__')
    reportError(named('C'), 'query')
    await tick(2000)

    expect(batchOf().map((r) => r.route)).toEqual([null, null, null])
  })
})

describe('failures and offline', () => {
  it('swallows a rejected request without retry or log', async () => {
    const logs = (['error', 'warn', 'log'] as const).map((m) =>
      vi.spyOn(console, m),
    )
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const { reportError } = await load()

    reportError(named('A'), 'query')
    await tick(2000)
    reportError(named('A'), 'query')
    await tick(60_000)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    for (const log of logs) expect(log).not.toHaveBeenCalled()
  })

  it('does not retry a non-2xx answer', async () => {
    fetchMock.mockResolvedValue(new Response('no', { status: 500 }))
    const { reportError } = await load()

    reportError(named('A'), 'query')
    await tick(60_000)

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('never throws when fetch throws synchronously', async () => {
    fetchMock.mockImplementation(() => {
      throw new Error('blocked')
    })
    const { reportError } = await load()

    expect(() => reportError(named('A'), 'query')).not.toThrow()
    await tick(2000)

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('never throws for a hostile error object', async () => {
    const { reportError } = await load()
    const hostile = {
      get name(): string {
        throw new Error('nope')
      },
    }

    expect(() => reportError(hostile, 'query')).not.toThrow()
    await tick(2000)
  })

  it('sends nothing for an error raised offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { reportError } = await load()

    reportError(named('A'), 'query')
    await tick(2000)

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('drops the batch when offline at send time, and it still counts', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    const { reportError } = await load()
    reportError(named('A'), 'query')
    online.mockReturnValue(false)
    await tick(2000)
    expect(fetchMock).not.toHaveBeenCalled()

    online.mockReturnValue(true)
    reportError(named('A'), 'query')
    reportError(named('B'), 'query')
    await tick(2000)

    expect(batchOf().map((r) => r.name)).toEqual(['B'])
  })

  it('sends only the unexpected errors', async () => {
    const { reportError } = await load()
    reportError(named('AbortError'), 'query')
    reportError(named('ZodError'), 'query')
    reportError(named('Real'), 'query')
    await tick(2000)

    expect(batchOf().map((r) => r.name)).toEqual(['Real'])
  })
})

describe('disabled', () => {
  async function sendsAfterOne(): Promise<number> {
    const { reportError } = await load()
    reportError(named('A'), 'query')
    await tick(2000)
    return fetchMock.mock.calls.length
  }

  it('sends when every condition is met', async () => {
    expect(await sendsAfterOne()).toBe(1)
  })

  it.each<[string, string, string | boolean]>([
    ['in DEV', 'DEV', true],
    ['in test mode', 'MODE', 'test'],
    ['without the URL', 'VITE_SUPABASE_URL', ''],
    ['without the anon key', 'VITE_SUPABASE_ANON_KEY', ''],
  ])('sends nothing %s', async (_label, key, value) => {
    vi.stubEnv(key, value as string)

    expect(await sendsAfterOne()).toBe(0)
  })

  it('VITE_ERROR_REPORTS_DEV lifts the DEV condition', async () => {
    vi.stubEnv('DEV', true)
    vi.stubEnv('VITE_ERROR_REPORTS_DEV', 'true')

    expect(await sendsAfterOne()).toBe(1)
  })

  it('VITE_ERROR_REPORTS_DEV does not lift test mode', async () => {
    vi.stubEnv('MODE', 'test')
    vi.stubEnv('VITE_ERROR_REPORTS_DEV', 'true')

    expect(await sendsAfterOne()).toBe(0)
  })

  it('sends nothing on the server', async () => {
    const { reportError } = await load()
    vi.stubGlobal('window', undefined)

    expect(() => reportError(named('A'), 'query')).not.toThrow()
    await tick(2000)

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends nothing with the switch off', async () => {
    getErrorReportsEnabled.mockResolvedValue(false)

    expect(await sendsAfterOne()).toBe(0)
  })

  it('sends nothing when the setting cannot be read', async () => {
    getErrorReportsEnabled.mockRejectedValue(new Error('no store'))

    expect(await sendsAfterOne()).toBe(0)
  })
})

describe('the switch', () => {
  it.each(['off', 'unreadable'] as const)(
    'errors raised while it is %s do not count',
    async (state) => {
      if (state === 'off') getErrorReportsEnabled.mockResolvedValue(false)
      else getErrorReportsEnabled.mockRejectedValue(new Error('x'))
      const { reportError } = await load()
      for (let i = 0; i < 25; i++) reportError(named(`E${i}`), 'query')
      await tick(2000)
      expect(fetchMock).not.toHaveBeenCalled()

      getErrorReportsEnabled.mockResolvedValue(true)
      reportError(named('E0'), 'query')
      await tick(2000)

      expect(batchOf().map((r) => r.name)).toEqual(['E0'])
    },
  )

  it('is re-read at send time', async () => {
    const { reportError } = await load()
    reportError(named('A'), 'query')
    await tick(1000)
    getErrorReportsEnabled.mockResolvedValue(false)
    await tick(1000)

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('holds errors raised before the setting is read, then drops them if off', async () => {
    const answers: Array<(value: boolean) => void> = []
    getErrorReportsEnabled.mockImplementation(
      () => new Promise<boolean>((resolve) => answers.push(resolve)),
    )
    const { reportError } = await load()
    reportError(named('A'), 'query')
    await tick(3000)
    expect(fetchMock).not.toHaveBeenCalled()

    for (const answer of answers.splice(0)) answer(false)
    await tick(0)
    for (const answer of answers.splice(0)) answer(false)
    await tick(2000)

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('discardWaitingReports drops the batch without counting it', async () => {
    const { reportError, discardWaitingReports } = await load()
    reportError(named('A'), 'query')
    discardWaitingReports()
    await tick(5000)
    expect(fetchMock).not.toHaveBeenCalled()

    reportError(named('A'), 'query')
    await tick(2000)

    expect(batchOf().map((r) => r.name)).toEqual(['A'])
  })

  it('discardWaitingReports also works while the send is reading the setting', async () => {
    const answers: Array<(value: boolean) => void> = []
    getErrorReportsEnabled.mockImplementation(
      () => new Promise<boolean>((resolve) => answers.push(resolve)),
    )
    const { reportError, discardWaitingReports } = await load()
    reportError(named('A'), 'query')
    await tick(2000)

    discardWaitingReports()
    for (const answer of answers.splice(0)) answer(true)
    await tick(2000)

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
