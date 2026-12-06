// No CONTRACT_GAPs: the /profile route (beforeLoad only, no loader, no
// component) and the root beforeLoad are specified in the Interface Contract.
// A minimal router (root, /, /settings, /profile) runs on memory history. The
// root and /profile beforeLoad functions are the real ones, called through
// casts because the registered route types do not match this scratch tree.

import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  isRedirect,
} from '@tanstack/react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as VaultModule from '@/lib/vault'

import { getVaultState } from '@/lib/vault'
import { Route as RootRoute } from '@/routes/__root'
import { Route } from '@/routes/profile'

const { getServerUser, exchangeAuthCode } = vi.hoisted(() => ({
  getServerUser: vi.fn(),
  exchangeAuthCode: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({ getServerUser, exchangeAuthCode }))

// The real module opens IndexedDB at import time, which jsdom does not have.
vi.mock('@/lib/localDb', () => ({
  initLocalDb: vi.fn(),
  provisionDefaultCategories: vi.fn(),
  prepareUnlockedVault: vi.fn(),
  unlockLocalDb: vi.fn(),
  clearLocalDb: vi.fn(),
  wipeLocalDbKey: vi.fn(),
  getLocalStore: vi.fn(),
  getLocalDbKey: vi.fn(),
}))

vi.mock('@/lib/vault', async (importOriginal) => {
  const actual = await importOriginal<typeof VaultModule>()
  return { ...actual, getVaultState: vi.fn() }
})

const rootBeforeLoad = RootRoute.options.beforeLoad as unknown as (ctx: {
  location: { pathname: string }
}) => Promise<void>
const profileBeforeLoad = Route.options.beforeLoad as unknown as () => void

function makeRouter(initialPath: string) {
  const rootRoute = createRootRoute({
    beforeLoad: ({ location }) => rootBeforeLoad({ location }),
  })
  const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/' })
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/settings',
    validateSearch: (search: Record<string, unknown>) => ({
      tab: typeof search.tab === 'string' ? search.tab : undefined,
    }),
  })
  const profileRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/profile',
    beforeLoad: () => profileBeforeLoad(),
  })
  return createRouter({
    routeTree: rootRoute.addChildren([indexRoute, settingsRoute, profileRoute]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })
}

let fetchSpy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  getServerUser.mockReset()
  exchangeAuthCode.mockReset()
  vi.mocked(getVaultState).mockReset()
  fetchSpy = vi
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new Error('no network in tests'))
})

afterEach(() => {
  fetchSpy.mockRestore()
})

describe('/profile redirect', () => {
  it('ends on /settings with search { tab: "account" } when a vault exists', async () => {
    vi.mocked(getVaultState).mockResolvedValue('v2')
    const router = makeRouter('/profile')

    await router.load()

    expect(router.state.location.pathname).toBe('/settings')
    expect(router.state.location.search).toEqual({ tab: 'account' })
  })

  it('never calls a server function or the network', async () => {
    vi.mocked(getVaultState).mockResolvedValue('v2')
    const router = makeRouter('/profile')

    await router.load()

    expect(getServerUser).not.toHaveBeenCalled()
    expect(exchangeAuthCode).not.toHaveBeenCalled()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('ends on / when there is no vault (normal settings rules apply)', async () => {
    vi.mocked(getVaultState).mockResolvedValue('none')
    const router = makeRouter('/profile')

    await router.load()

    expect(router.state.location.pathname).toBe('/')
    expect(router.state.location.pathname).not.toBe('/settings')
  })

  it('beforeLoad throws a replace redirect to /settings?tab=account', () => {
    let thrown: unknown
    try {
      profileBeforeLoad()
    } catch (err) {
      thrown = err
    }

    expect(isRedirect(thrown)).toBe(true)
    expect((thrown as { options: unknown }).options).toMatchObject({
      to: '/settings',
      search: { tab: 'account' },
      replace: true,
    })
  })

  it('has no loader and no component', () => {
    expect(Route.options.loader).toBeUndefined()
    expect(Route.options.component).toBeUndefined()
  })
})
