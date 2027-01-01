// No CONTRACT_GAPs: handleQueryError, handleCaughtRenderError,
// startErrorListeners and registerServiceWorker are specified in the Interface
// Contract. The real reporter runs; only the setting, fetch and the storage
// modules are faked. Every test loads fresh copies (the reporter holds state).

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
  redirect,
} from '@tanstack/react-router'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

vi.mock('@/lib/localDb', () => ({ quarantineKey: vi.fn() }))
vi.mock('@/lib/backup', () => ({
  downloadBackup: vi.fn(),
  formatRestoreSummary: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/components/RestoreBackupDialog', () => ({
  RestoreBackupDialog: () => null,
}))

const fetchMock = vi.fn<typeof fetch>()
const stops: Array<() => void> = []

interface Sent {
  source: string
  name: string
  code: string | null
  route: string | null
}

function sent(): Array<Sent> {
  return fetchMock.mock.calls.flatMap(
    (call) =>
      (JSON.parse(call[1]?.body as string) as { batch: Array<Sent> }).batch,
  )
}

async function tick(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms)
  await vi.dynamicImportSettled()
  await vi.advanceTimersByTimeAsync(0)
}

beforeEach(async () => {
  vi.resetModules()
  // The setting is spied on, not vi.mock'ed: reports raised in the same tick
  // import appSettings concurrently, and right after resetModules() Vitest can
  // then hand some of them the real module instead of the mock factory.
  vi.spyOn(
    await import('@/lib/appSettings'),
    'getErrorReportsEnabled',
  ).mockResolvedValue(true)
  vi.useFakeTimers()
  vi.stubEnv('DEV', false)
  vi.stubEnv('MODE', 'production')
  vi.stubEnv('VITE_SUPABASE_URL', 'https://project.example.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key-value')
  fetchMock.mockReset().mockResolvedValue(new Response('1'))
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  for (const stop of stops.splice(0)) stop()
  Reflect.deleteProperty(navigator, 'serviceWorker')
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function expectedErrors(): Promise<Array<[string, unknown]>> {
  const { CloudError } = await import('@/lib/cloud/rpc')
  const { AppError } = await import('@/lib/appErrors')
  return [
    ['network', new CloudError('network')],
    ['validation', new AppError('validation', 'x')],
  ]
}

describe('queries and mutations', () => {
  async function failQuery(error: unknown, client?: QueryClient) {
    const { createAppQueryClient } = await import('@/lib/queryClient')
    const qc = client ?? createAppQueryClient()
    await qc
      .fetchQuery({
        queryKey: ['k', String(error)],
        queryFn: () => Promise.reject(error as Error),
        retry: false,
      })
      .catch(() => undefined)
  }

  async function failMutation(error: unknown) {
    const { createAppQueryClient } = await import('@/lib/queryClient')
    const qc = createAppQueryClient()
    await qc
      .getMutationCache()
      .build(qc, { mutationFn: () => Promise.reject(error as Error) })
      .execute({ amount: 5 })
      .catch(() => undefined)
  }

  it('a failed query gives one query report', async () => {
    await failQuery(new TypeError('x'))
    await tick(2000)

    expect(sent().map((r) => [r.source, r.name])).toEqual([
      ['query', 'TypeError'],
    ])
  })

  it('a failed mutation gives one mutation report', async () => {
    await failMutation(new RangeError('x'))
    await tick(2000)

    expect(sent().map((r) => [r.source, r.name])).toEqual([
      ['mutation', 'RangeError'],
    ])
  })

  it('a DecryptError still opens the data problem and reports its category', async () => {
    const { DecryptError } = await import('@/lib/dataErrors')
    const { getDataProblem } = await import('@/lib/dataProblem')

    await failQuery(new DecryptError('expenses_2031_07'))
    await tick(2000)

    expect(getDataProblem()?.storageKey).toBe('expenses_2031_07')
    expect(sent().map((r) => [r.source, r.code])).toEqual([
      ['query', 'expenses_chunk'],
    ])
    expect(fetchMock.mock.calls[0][1]?.body).not.toContain('2031')
  })

  it('network and validation errors give no report', async () => {
    for (const [, error] of await expectedErrors()) {
      await failQuery(error)
      await failMutation(error)
    }
    await tick(2000)

    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('window listeners', () => {
  function fireError(error: unknown): void {
    window.dispatchEvent(
      new ErrorEvent('error', { error, message: 'Script error.' }),
    )
  }

  function fireRejection(reason: unknown): void {
    const event = new Event('unhandledrejection')
    Object.defineProperty(event, 'reason', { value: reason })
    window.dispatchEvent(event)
  }

  async function start(): Promise<() => void> {
    const { startErrorListeners } = await import('@/lib/errorReport')
    const stop = startErrorListeners()
    stops.push(stop)
    return stop
  }

  it('a window error gives one window report', async () => {
    await start()

    fireError(new TypeError('x'))
    await tick(2000)

    expect(sent().map((r) => [r.source, r.name])).toEqual([
      ['window', 'TypeError'],
    ])
  })

  it('an unhandled rejection gives one promise report, also for a non-Error', async () => {
    await start()

    fireRejection(new RangeError('x'))
    fireRejection('secret-123')
    await tick(2000)

    expect(sent().map((r) => [r.source, r.name])).toEqual([
      ['promise', 'RangeError'],
      ['promise', 'Error'],
    ])
  })

  it('ignores error events without an error object', async () => {
    await start()

    fireError(undefined)
    fireError(null)
    fireError('text only')
    window.dispatchEvent(new Event('error'))
    await tick(2000)

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reports no network or validation error', async () => {
    await start()

    for (const [, error] of await expectedErrors()) {
      fireError(error)
      fireRejection(error)
    }
    await tick(2000)

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('adds one listener each and removes exactly those', async () => {
    const add = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')
    const stop = await start()

    for (const type of ['error', 'unhandledrejection']) {
      expect(add.mock.calls.filter((c) => c[0] === type)).toHaveLength(1)
    }

    stop()

    for (const type of ['error', 'unhandledrejection']) {
      const added = add.mock.calls.find((c) => c[0] === type)
      expect(remove.mock.calls.filter((c) => c[0] === type)).toHaveLength(1)
      expect(remove.mock.calls.find((c) => c[0] === type)?.[1]).toBe(added?.[1])
    }
    // Keeps the test runner from treating the event below as uncaught.
    const swallow = (event: Event) => event.preventDefault()
    window.addEventListener('error', swallow)
    stops.push(() => window.removeEventListener('error', swallow))
    fireError(new TypeError('after'))
    fireRejection(new TypeError('after'))
    await tick(2000)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('service worker registration', () => {
  function stubRegister(result: () => Promise<unknown>) {
    const register = vi.fn(result)
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { register },
    })
    return register
  }

  it('a failed registration gives one service-worker report', async () => {
    const register = stubRegister(() => Promise.reject(new TypeError('x')))
    const { registerServiceWorker } = await import('@/lib/serviceWorker')

    registerServiceWorker()
    await tick(2000)

    expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/' })
    expect(sent().map((r) => [r.source, r.name])).toEqual([
      ['service-worker', 'TypeError'],
    ])
  })

  it('a successful registration reports nothing', async () => {
    const register = stubRegister(() => Promise.resolve({}))
    const { registerServiceWorker } = await import('@/lib/serviceWorker')

    registerServiceWorker()
    await tick(2000)

    expect(register).toHaveBeenCalledTimes(1)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does nothing without service worker support', async () => {
    const { registerServiceWorker } = await import('@/lib/serviceWorker')

    expect(() => registerServiceWorker()).not.toThrow()
    await tick(2000)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('render errors', () => {
  async function renderApp(parts: { page?: () => ReactNode; shell?: () => ReactNode }) {
    const { handleCaughtRenderError } = await import('@/lib/caughtRenderError')
    const { setErrorReportRoute } = await import('@/lib/errorReport')
    const Shell = parts.shell
    const Page = parts.page ?? (() => <p>page ok</p>)
    const root = createRootRoute({
      component: () => (
        <>
          {Shell ? <Shell /> : null}
          <Outlet />
        </>
      ),
      notFoundComponent: () => <p>nothing here</p>,
    })
    const page = createRoute({
      getParentRoute: () => root,
      path: '/transactions',
      component: Page,
    })
    const router = createRouter({
      routeTree: root.addChildren([page]),
      history: createMemoryHistory({ initialEntries: ['/transactions'] }),
    })
    setErrorReportRoute(() => router.state.matches.at(-1)?.routeId ?? null)
    const loading = router.load()
    await vi.advanceTimersByTimeAsync(0)
    await loading
    await act(async () => {
      render(<RouterProvider router={router as never} />, {
        onCaughtError: handleCaughtRenderError,
      })
      await vi.advanceTimersByTimeAsync(0)
    })
  }

  it('a route component that throws gives one boundary report', async () => {
    await renderApp({
      page: () => {
        throw new TypeError('secret-123')
      },
    })
    await tick(2000)

    expect(document.body.textContent).toContain('Something went wrong!')
    expect(sent().map((r) => [r.source, r.name, r.route])).toEqual([
      ['boundary', 'TypeError', '/transactions'],
    ])
  })

  it('a crash outside the routes gives one boundary report', async () => {
    await renderApp({
      shell: () => {
        throw new RangeError('header')
      },
    })
    await tick(2000)

    expect(sent().map((r) => [r.source, r.name])).toEqual([
      ['boundary', 'RangeError'],
    ])
  })

  it('a DecryptError caught by DataErrorBoundary gives one boundary report', async () => {
    const { handleCaughtRenderError } = await import('@/lib/caughtRenderError')
    const { DataProblemGate } = await import('@/components/DataProblemGate')
    const { DecryptError } = await import('@/lib/dataErrors')
    const { getDataProblem } = await import('@/lib/dataProblem')
    const Thrower = (): ReactNode => {
      throw new DecryptError('categories')
    }

    await act(async () => {
      render(
        <QueryClientProvider client={new QueryClient()}>
          <DataProblemGate>
            <Thrower />
          </DataProblemGate>
        </QueryClientProvider>,
        { onCaughtError: handleCaughtRenderError },
      )
      await vi.advanceTimersByTimeAsync(0)
    })
    await tick(2000)

    expect(getDataProblem()?.storageKey).toBe('categories')
    expect(sent().map((r) => [r.source, r.name, r.code])).toEqual([
      ['boundary', 'DecryptError', 'categories'],
    ])
  })

  it('notFound() is not an error', async () => {
    await renderApp({
      page: () => {
        throw notFound()
      },
    })
    await tick(2000)

    expect(document.body.textContent).toContain('nothing here')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('a network or validation error on screen gives no report', async () => {
    const [[, network], [, validation]] = await expectedErrors()
    for (const error of [network, validation]) {
      await renderApp({
        page: () => {
          throw error
        },
      })
      cleanup()
    }
    await tick(2000)

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('handleCaughtRenderError keeps the console log and ignores redirects', async () => {
    const { handleCaughtRenderError } = await import('@/lib/caughtRenderError')
    handleCaughtRenderError(redirect({ to: '/' }))
    handleCaughtRenderError(notFound())
    await tick(2000)
    expect(fetchMock).not.toHaveBeenCalled()

    const error = new SyntaxError('x')
    handleCaughtRenderError(error)
    await tick(2000)

    expect(console.error).toHaveBeenCalledWith(error)
    expect(sent().map((r) => r.source)).toEqual(['boundary'])
  })
})
