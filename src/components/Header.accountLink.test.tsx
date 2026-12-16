// No CONTRACT_GAPs: nav-link-account, nav-link-settings, their hrefs and their
// active rules are specified in the Interface Contract (component: Header).
// Header.test.tsx mocks Link, so the active state is checked here against a
// real router on memory history; the router is NOT mounted as a mock. Account
// session, vault and wipe modules are mocked as in Header.test.tsx.
// "Active" = data-status="active", aria-current="page" and the class tokens
// bg-primary and text-primary-foreground (NAV_LINK_ACTIVE_CLASS). "Inactive" =
// none of the three. On Settings -> Account (accounts visible) exactly one menu
// item, Account, is active; everywhere else the Settings link keeps the default
// matching, and with accounts hidden Settings stays active on ?tab=account.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { setLang } from '@/i18n/core'
import { useAccountsVisible } from '@/lib/accountSession'
import { cancelCreateVault, setVaultPhase } from '@/lib/vaultSession'
import Header from '@/components/Header'

vi.mock('@/lib/accountSession', () => ({ useAccountsVisible: vi.fn() }))
vi.mock('@/lib/vault', () => ({ lockVault: vi.fn() }))
vi.mock('@/lib/localWipe', () => ({ reloadToHome: vi.fn() }))

function makeRouter(initialPath: string) {
  const client = new QueryClient()
  const rootRoute = createRootRoute({
    component: () => (
      <QueryClientProvider client={client}>
        <Header />
        <Outlet />
      </QueryClientProvider>
    ),
  })
  const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/' })
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/settings',
    validateSearch: (search: Record<string, unknown>) => ({
      tab: typeof search.tab === 'string' ? search.tab : undefined,
    }),
  })
  return createRouter({
    routeTree: rootRoute.addChildren([indexRoute, settingsRoute]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })
}

async function openMenu(initialPath: string) {
  const router = makeRouter(initialPath)
  await act(() => router.load())
  render(<RouterProvider router={router} />)
  fireEvent.click(await screen.findByTestId('header-menu-btn'))
}

async function openMenuAt(initialPath: string) {
  await openMenu(initialPath)
  return screen.findByTestId('nav-link-account')
}

async function openMenuAtSettings(initialPath: string) {
  await openMenu(initialPath)
  return screen.findByTestId('nav-link-settings')
}

function classTokens(el: HTMLElement) {
  return (el.getAttribute('class') ?? '').split(/\s+/)
}

function expectActive(el: HTMLElement) {
  expect(el.getAttribute('data-status')).toBe('active')
  expect(el.getAttribute('aria-current')).toBe('page')
  expect(classTokens(el)).toContain('bg-primary')
  expect(classTokens(el)).toContain('text-primary-foreground')
}

function expectInactive(el: HTMLElement) {
  expect(el.getAttribute('data-status')).toBeNull()
  expect(el.getAttribute('aria-current')).toBeNull()
  expect(classTokens(el)).not.toContain('bg-primary')
  expect(classTokens(el)).not.toContain('text-primary-foreground')
}

beforeEach(() => {
  vi.resetAllMocks()
  setLang('en', { persist: false })
  vi.mocked(useAccountsVisible).mockReturnValue(true)
  setVaultPhase('unlocked')
  cancelCreateVault()
})

afterEach(() => {
  cleanup()
})

describe('Header Account link active state (real router)', () => {
  it('is active on /settings?tab=account', async () => {
    const link = await openMenuAt('/settings?tab=account')

    expect(link.getAttribute('href')).toBe('/settings?tab=account')
    expect(link.getAttribute('data-status')).toBe('active')
    expect(link.getAttribute('aria-current')).toBe('page')
  })

  it('is not active on /settings?tab=general', async () => {
    const link = await openMenuAt('/settings?tab=general')

    expect(link.getAttribute('href')).toBe('/settings?tab=account')
    expect(link.getAttribute('data-status')).toBeNull()
    expect(link.getAttribute('aria-current')).toBeNull()
  })

  it('is not active on /', async () => {
    const link = await openMenuAt('/')

    expect(link.getAttribute('data-status')).toBeNull()
    expect(link.getAttribute('aria-current')).toBeNull()
  })
})

describe('Header menu marks exactly one of Settings and Account (real router)', () => {
  it('on /settings?tab=account only Account is active, with the active class', async () => {
    const settings = await openMenuAtSettings('/settings?tab=account')
    const account = screen.getByTestId('nav-link-account')

    expectActive(account)
    expectInactive(settings)
  })

  it('keeps the Settings link href as /settings on the Account section', async () => {
    const settings = await openMenuAtSettings('/settings?tab=account')

    expect(settings.getAttribute('href')).toBe('/settings')
    expect(settings.textContent).toContain('Settings')
  })

  it.each(['/settings', '/settings?tab=general', '/settings?tab=sync'])(
    'on %s only Settings is active (all three markers), Account is not',
    async (path) => {
      const settings = await openMenuAtSettings(path)
      const account = screen.getByTestId('nav-link-account')

      expectActive(settings)
      expectInactive(account)
    },
  )

  it('on / neither Settings nor Account is active', async () => {
    const settings = await openMenuAtSettings('/')
    const account = screen.getByTestId('nav-link-account')

    expectInactive(settings)
    expectInactive(account)
  })

  it('with accounts hidden on /settings?tab=account, Settings is active and there is no Account link', async () => {
    vi.mocked(useAccountsVisible).mockReturnValue(false)

    const settings = await openMenuAtSettings('/settings?tab=account')

    expectActive(settings)
    expect(screen.queryByTestId('nav-link-account')).toBeNull()
  })

  it('the Settings highlight comes back when leaving the Account section', async () => {
    const onAccount = await openMenuAtSettings('/settings?tab=account')
    expectInactive(onAccount)
    cleanup()

    const onGeneral = await openMenuAtSettings('/settings?tab=general')
    expectActive(onGeneral)
  })

  it('leaves the other links alone: Recurring is not active on Settings -> Account', async () => {
    await openMenuAtSettings('/settings?tab=account')

    const recurring = screen.getByTestId('nav-link-recurring')
    expectInactive(recurring)
    expect(recurring.getAttribute('href')).toBe('/recurring')
  })
})
