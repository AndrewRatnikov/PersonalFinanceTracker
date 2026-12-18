// No CONTRACT_GAPs: the /income route (validateSearch + beforeLoad that throws a
// replace redirect to /transactions; no loader, no component) and the root
// beforeLoad are specified in the Interface Contract.
//
// Two layers, as src/test/routes/profile.test.tsx does:
//  - the route's beforeLoad is called directly (cast), and the thrown redirect
//    is asserted for `replace: true`, `to` and `search` (a memory-history router
//    cannot tell a replace from a push);
//  - a minimal router (root, /, /transactions, /income) on memory history, with
//    the real root beforeLoad, checks where the navigation ends (path and
//    search) and that without a vault the user still lands on / (the normal
//    data-route rules apply after the redirect).
// The registered route types do not match this scratch tree, so the beforeLoad
// functions are cast.

import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  isRedirect,
} from '@tanstack/react-router'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as VaultModule from '@/lib/vault'

import { getVaultState } from '@/lib/vault'
import { Route as RootRoute } from '@/routes/__root'
import { Route } from '@/routes/income'
import { Route as TransactionsRoute } from '@/routes/transactions'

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
  getAllCategories: vi.fn(),
}))

vi.mock('@/lib/vault', async (importOriginal) => {
  const actual = await importOriginal<typeof VaultModule>()
  return { ...actual, getVaultState: vi.fn() }
})

const rootBeforeLoad = RootRoute.options.beforeLoad as unknown as (ctx: {
  location: { pathname: string }
}) => Promise<void>
const incomeBeforeLoad = Route.options.beforeLoad as unknown as (ctx: {
  search: Record<string, unknown>
}) => void
const incomeValidateSearch = Route.options.validateSearch as unknown as (
  search: Record<string, unknown>,
) => Record<string, unknown>
const transactionsValidateSearch = TransactionsRoute.options
  .validateSearch as unknown as (search: Record<string, unknown>) => Record<string, unknown>

// What the router hands to beforeLoad: the validated search.
function runBeforeLoad(rawSearch: Record<string, unknown>): unknown {
  try {
    incomeBeforeLoad({ search: incomeValidateSearch(rawSearch) })
  } catch (err) {
    return err
  }
  return undefined
}

function makeRouter(initialPath: string) {
  const rootRoute = createRootRoute({
    beforeLoad: ({ location }) => rootBeforeLoad({ location }),
  })
  const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/' })
  const transactionsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/transactions',
    validateSearch: transactionsValidateSearch,
  })
  const incomeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/income',
    validateSearch: incomeValidateSearch,
    beforeLoad: (ctx: { search: Record<string, unknown> }) => incomeBeforeLoad(ctx),
  })
  return createRouter({
    routeTree: rootRoute.addChildren([indexRoute, transactionsRoute, incomeRoute]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })
}

let fetchSpy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  getServerUser.mockReset()
  exchangeAuthCode.mockReset()
  vi.mocked(getVaultState).mockReset()
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network in tests'))
})

afterEach(() => {
  cleanup()
  fetchSpy.mockRestore()
})

describe('/income beforeLoad: the thrown redirect', () => {
  it('a bare /income redirects to /transactions?type=income with a replace', () => {
    const thrown = runBeforeLoad({})

    expect(isRedirect(thrown)).toBe(true)
    expect((thrown as { options: unknown }).options).toMatchObject({
      to: '/transactions',
      search: { type: 'income' },
      replace: true,
    })
  })

  it('?add=income&space=family keeps add and space', () => {
    const thrown = runBeforeLoad({ add: 'income', space: 'family' })

    expect(isRedirect(thrown)).toBe(true)
    expect((thrown as { options: unknown }).options).toMatchObject({
      to: '/transactions',
      search: { add: 'income', space: 'family' },
      replace: true,
    })
  })

  it('?add=income without a space has no space', () => {
    const thrown = runBeforeLoad({ add: 'income' })

    const search = (thrown as { options: { search: Record<string, unknown> } }).options.search
    expect(search).toEqual({ add: 'income' })
    expect('space' in search).toBe(false)
  })

  it('?edit=X goes to ?edit=X&kind=income', () => {
    const thrown = runBeforeLoad({ edit: 'X' })

    expect(isRedirect(thrown)).toBe(true)
    expect((thrown as { options: unknown }).options).toMatchObject({
      to: '/transactions',
      search: { edit: 'X', kind: 'income' },
      replace: true,
    })
  })

  it('a different edit id gives a different target', () => {
    const thrown = runBeforeLoad({ edit: 'other-id_9' })

    expect((thrown as { options: { search: unknown } }).options.search).toEqual({
      edit: 'other-id_9',
      kind: 'income',
    })
  })

  it('an edit wins over add', () => {
    const thrown = runBeforeLoad({ edit: 'X', add: 'income', space: 'family' })

    expect((thrown as { options: { search: unknown } }).options.search).toEqual({
      edit: 'X',
      kind: 'income',
    })
  })

  it('anything else (an invalid id, unknown params) falls back to the Income type', () => {
    const thrown = runBeforeLoad({ edit: 'a b', foo: 'bar', from: '2026-01-01' })

    expect((thrown as { options: { search: unknown } }).options.search).toEqual({
      type: 'income',
    })
  })

  it('always throws: the redirect is never skipped', () => {
    for (const search of [{}, { add: 'income' }, { edit: 'X' }, { add: 'expense' }]) {
      expect(isRedirect(runBeforeLoad(search))).toBe(true)
    }
  })

  it('has no loader and no component', () => {
    expect(Route.options.loader).toBeUndefined()
    expect(Route.options.component).toBeUndefined()
  })
})

describe('/income on a memory-history router', () => {
  it('/income ends on /transactions?type=income when a vault exists', async () => {
    vi.mocked(getVaultState).mockResolvedValue('v2')
    const router = makeRouter('/income')

    await router.load()

    expect(router.state.location.pathname).toBe('/transactions')
    expect(router.state.location.search).toEqual({ type: 'income' })
  })

  it('?add=income&space=family ends on /transactions?add=income&space=family', async () => {
    vi.mocked(getVaultState).mockResolvedValue('v2')
    const router = makeRouter('/income?add=income&space=family')

    await router.load()

    expect(router.state.location.pathname).toBe('/transactions')
    expect(router.state.location.search).toEqual({ add: 'income', space: 'family' })
  })

  it('?edit=X ends on /transactions?edit=X&kind=income', async () => {
    vi.mocked(getVaultState).mockResolvedValue('v2')
    const router = makeRouter('/income?edit=X')

    await router.load()

    expect(router.state.location.pathname).toBe('/transactions')
    expect(router.state.location.search).toEqual({ edit: 'X', kind: 'income' })
  })

  it('does not leave the old path in the history (replace)', async () => {
    vi.mocked(getVaultState).mockResolvedValue('v2')
    const router = makeRouter('/income')

    await router.load()

    expect(router.history.location.pathname).toBe('/transactions')
    expect(router.state.location.pathname).not.toBe('/income')
  })

  it('never calls a server function or the network', async () => {
    vi.mocked(getVaultState).mockResolvedValue('v2')
    const router = makeRouter('/income?edit=X')

    await router.load()

    expect(getServerUser).not.toHaveBeenCalled()
    expect(exchangeAuthCode).not.toHaveBeenCalled()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('ends on / when there is no vault (the data-route rules apply)', async () => {
    vi.mocked(getVaultState).mockResolvedValue('none')
    const router = makeRouter('/income')

    await router.load()

    expect(router.state.location.pathname).toBe('/')
    expect(router.state.location.pathname).not.toBe('/transactions')
  })

  it('ends on / without a vault for an old edit link too', async () => {
    vi.mocked(getVaultState).mockResolvedValue('none')
    const router = makeRouter('/income?edit=X')

    await router.load()

    expect(router.state.location.pathname).toBe('/')
  })
})
