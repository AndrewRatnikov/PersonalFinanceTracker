// No CONTRACT_GAPs: nav-link-account, its href and its active rule
// (includeSearch: active only on /settings?tab=account) are specified in the
// Interface Contract (component: Header). Header.test.tsx mocks Link, so the
// active state is checked here against a real router on memory history; the
// router is NOT mocked. Account session, vault and wipe modules are mocked as
// in Header.test.tsx.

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

async function openMenuAt(initialPath: string) {
  const router = makeRouter(initialPath)
  await act(() => router.load())
  render(<RouterProvider router={router} />)
  fireEvent.click(await screen.findByTestId('header-menu-btn'))
  return screen.findByTestId('nav-link-account')
}

beforeEach(() => {
  vi.resetAllMocks()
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
