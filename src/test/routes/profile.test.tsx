// No CONTRACT_GAPs: the /profile route (beforeLoad only, no loader, no
// component) and the root beforeLoad are specified in the Interface Contract.
// A minimal router (root, /, /settings, /profile) runs on memory history. The
// root and /profile beforeLoad functions are the real ones, called through
// casts because the registered route types do not match this scratch tree.
//
// Account-review-fixes run (cases 12a-12d, second router below): the root route
// of that router renders a small gate harness built from the real unlock-gate
// pieces (useVaultSession, computeGate, PasswordUnlockDialog) instead of
// RootDocument, which renders <html>/<head>/<body>, devtools and Scripts that
// jsdom cannot host. /settings uses the real validateSearch and the real page
// component from Route.options. Test-only mocks: useIsDesktop (mutable),
// featureFlags (all off), accountSession (mutable useAccountsVisible), light
// fake tab bodies, and getAllCategories on the localDb mock. The real
// PasswordUnlockDialog is used (no fake-unlock-gate). The search is asserted as
// today's value ({ tab: 'account' }): validateSearch keeps it, only the
// rendering falls back to General (desktop) or the list (phone).

import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  isRedirect,
  useRouterState,
} from '@tanstack/react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RouteComponent } from '@tanstack/react-router'
import type * as VaultModule from '@/lib/vault'

import { setLang } from '@/i18n/core'
import { useAccountsVisible } from '@/lib/accountSession'
import { getAllCategories } from '@/lib/localDb'
import { getVaultState } from '@/lib/vault'
import {
  cancelCreateVault,
  computeGate,
  setVaultPhase,
  useVaultSession,
} from '@/lib/vaultSession'
import { PasswordUnlockDialog } from '@/components/PasswordUnlockDialog'
import { Route as RootRoute } from '@/routes/__root'
import { Route } from '@/routes/profile'
import { Route as SettingsRoute } from '@/routes/settings'

const { getServerUser, exchangeAuthCode, layout } = vi.hoisted(() => ({
  getServerUser: vi.fn(),
  exchangeAuthCode: vi.fn(),
  layout: { desktop: true },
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
  getAllCategories: vi.fn(),
}))

vi.mock('@/lib/vault', async (importOriginal) => {
  const actual = await importOriginal<typeof VaultModule>()
  return { ...actual, getVaultState: vi.fn() }
})

vi.mock('@/lib/useIsDesktop', () => ({
  DESKTOP_QUERY: '(min-width: 768px)',
  useIsDesktop: () => layout.desktop,
}))
vi.mock('@/lib/featureFlags', () => ({
  ENABLE_ACCOUNTS: false,
  ENABLE_SYNC: false,
  ENABLE_SPACES: false,
  ENABLE_PASSKEY_UNLOCK: false,
}))
vi.mock('@/lib/accountSession', () => ({
  ACCOUNT_SESSION_QUERY_KEY: ['account-session'],
  useAccountsVisible: vi.fn(),
  useAccountSession: vi.fn(),
  signOutAccount: vi.fn(),
}))
vi.mock('@/components/settings/GeneralTab', () => ({
  GeneralTab: () => <div data-testid="fake-general-tab" />,
}))
vi.mock('@/components/settings/CategoriesTab', () => ({
  CategoriesTab: () => <div data-testid="categories-tab" />,
}))
vi.mock('@/components/settings/BudgetTab', () => ({
  BudgetTab: () => <div data-testid="budget-tab" />,
}))
vi.mock('@/components/settings/SecurityTab', () => ({
  SecurityTab: () => <div data-testid="security-tab" />,
}))
vi.mock('@/components/settings/DataToolsTab', () => ({
  DataToolsTab: () => <div data-testid="fake-storage-status" />,
}))
vi.mock('@/components/settings/AccountTab', () => ({
  AccountTab: () => <div data-testid="fake-account-tab" />,
}))
vi.mock('@/components/settings/SyncTab', () => ({
  SyncTab: () => <div data-testid="fake-sync-tab" />,
}))
vi.mock('@/components/settings/FamilyTab', () => ({
  FamilyTab: () => <div data-testid="fake-family-tab" />,
}))

const rootBeforeLoad = RootRoute.options.beforeLoad as unknown as (ctx: {
  location: { pathname: string }
}) => Promise<void>
const profileBeforeLoad = Route.options.beforeLoad as unknown as () => void
const settingsValidateSearch = SettingsRoute.options
  .validateSearch as unknown as (
  search: Record<string, unknown>,
) => Record<string, unknown>
const SettingsPage = SettingsRoute.options
  .component as unknown as RouteComponent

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

// The root unlock gate from its real parts, as RootDocument wires them after
// mount: the overlay when the gate decision says so, the page otherwise.
function GateHarness({ client }: { client: QueryClient }) {
  const { phase, createRequested } = useVaultSession()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { showGate, showChildren } = computeGate({
    mounted: true,
    phase,
    createRequested,
    pathname,
  })
  return (
    <QueryClientProvider client={client}>
      {showGate && <PasswordUnlockDialog onUnlocked={() => undefined} />}
      {showChildren && <Outlet />}
    </QueryClientProvider>
  )
}

function makeGateRouter(initialPath: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const rootRoute = createRootRoute({
    beforeLoad: ({ location }) => rootBeforeLoad({ location }),
    component: () => <GateHarness client={client} />,
  })
  const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/' })
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/settings',
    validateSearch: settingsValidateSearch,
    component: SettingsPage,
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

describe('/profile with the real settings page and the real unlock gate', () => {
  beforeEach(() => {
    setLang('en', { persist: false })
    layout.desktop = true
    cancelCreateVault()
    vi.mocked(getVaultState).mockResolvedValue('v2')
    vi.mocked(getAllCategories).mockResolvedValue([])
    vi.mocked(useAccountsVisible).mockReturnValue(false)
  })

  afterEach(() => {
    cleanup()
    act(() => {
      setVaultPhase('checking')
    })
  })

  // Loads /profile on a memory-history router, counts navigations from the
  // first load on, mounts the router, and returns both for the assertions.
  async function openProfile() {
    const router = makeGateRouter('/profile')
    const navigations = { count: 0 }
    const unsubscribe = router.subscribe('onBeforeNavigate', () => {
      navigations.count += 1
    })
    await router.load()
    render(<RouterProvider router={router} />)
    return { router, navigations, unsubscribe }
  }

  // (d) The redirect is one navigation, the router goes idle, and nothing moves
  // again: no loop, the location is the same after an extra load and a tick.
  async function expectSettled(
    router: ReturnType<typeof makeGateRouter>,
    navigations: { count: number },
  ) {
    expect(navigations.count).toBeLessThanOrEqual(3)
    await act(async () => {
      await router.load()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    const countAfterSettle = navigations.count
    const pathname = router.state.location.pathname
    const search = router.state.location.search
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    expect(router.state.status).toBe('idle')
    expect(navigations.count).toBeLessThanOrEqual(3)
    expect(navigations.count).toBe(countAfterSettle)
    expect(router.state.location.pathname).toBe(pathname)
    expect(router.state.location.pathname).toBe('/settings')
    expect(router.state.location.search).toEqual(search)
  }

  it('(a) accounts hidden, unlocked, desktop: lands on Settings with General, no Account', async () => {
    setVaultPhase('unlocked')
    layout.desktop = true

    const { router, navigations, unsubscribe } = await openProfile()
    await screen.findByTestId('settings-page')

    expect(router.state.location.pathname).toBe('/settings')
    expect(router.state.location.search).toEqual({ tab: 'account' })
    expect(screen.getByTestId('settings-sidebar')).toBeTruthy()
    expect(
      screen.getByTestId('settings-section').getAttribute('data-section'),
    ).toBe('general')
    expect(screen.getByTestId('fake-general-tab')).toBeTruthy()
    expect(screen.queryByTestId('fake-account-tab')).toBeNull()
    expect(screen.queryByTestId('settings-item-account')).toBeNull()
    expect(screen.queryByTestId('unlock-screen')).toBeNull()

    await expectSettled(router, navigations)
    unsubscribe()
  })

  it('(b) accounts hidden, unlocked, phone: lands on the settings list, no section', async () => {
    setVaultPhase('unlocked')
    layout.desktop = false

    const { router, navigations, unsubscribe } = await openProfile()
    await screen.findByTestId('settings-page')

    expect(router.state.location.pathname).toBe('/settings')
    expect(router.state.location.search).toEqual({ tab: 'account' })
    expect(screen.getByTestId('settings-index')).toBeTruthy()
    expect(screen.queryByTestId('settings-sidebar')).toBeNull()
    expect(screen.queryByTestId('settings-section')).toBeNull()
    expect(screen.queryByTestId('fake-account-tab')).toBeNull()
    expect(screen.queryByTestId('fake-general-tab')).toBeNull()
    expect(screen.queryByTestId('settings-item-account')).toBeNull()

    await expectSettled(router, navigations)
    unsubscribe()
  })

  it('(c) locked vault, desktop: Settings sits under the unlock gate, then shows Account after unlock with accounts visible', async () => {
    setVaultPhase('locked')
    layout.desktop = true

    const { router, navigations, unsubscribe } = await openProfile()
    await screen.findByTestId('unlock-screen')

    expect(router.state.location.pathname).toBe('/settings')
    expect(router.state.location.search).toEqual({ tab: 'account' })
    expect(screen.queryByTestId('settings-page')).toBeNull()
    expect(screen.queryByTestId('settings-section')).toBeNull()
    expect(screen.queryByTestId('fake-general-tab')).toBeNull()
    expect(screen.queryByTestId('fake-account-tab')).toBeNull()

    vi.mocked(useAccountsVisible).mockReturnValue(true)
    act(() => {
      setVaultPhase('unlocked')
    })

    await screen.findByTestId('settings-page')
    await waitFor(() => {
      expect(
        screen.getByTestId('settings-section').getAttribute('data-section'),
      ).toBe('account')
    })
    expect(screen.getByTestId('fake-account-tab')).toBeTruthy()
    expect(screen.queryByTestId('fake-general-tab')).toBeNull()
    expect(screen.queryByTestId('unlock-screen')).toBeNull()
    expect(router.state.location.pathname).toBe('/settings')

    await expectSettled(router, navigations)
    unsubscribe()
  })

  it('(c) the gate hides the page only while locked: the same router, unlocked with accounts hidden, shows General', async () => {
    setVaultPhase('locked')
    layout.desktop = true

    const { router, navigations, unsubscribe } = await openProfile()
    await screen.findByTestId('unlock-screen')
    expect(screen.queryByTestId('settings-page')).toBeNull()

    act(() => {
      setVaultPhase('unlocked')
    })

    await screen.findByTestId('settings-page')
    expect(
      screen.getByTestId('settings-section').getAttribute('data-section'),
    ).toBe('general')
    expect(screen.queryByTestId('fake-account-tab')).toBeNull()
    expect(screen.queryByTestId('unlock-screen')).toBeNull()

    await expectSettled(router, navigations)
    unsubscribe()
  })
})
