// No CONTRACT_GAPs: Header selectors, phases and mocks are fully specified in
// the Interface Contract (component: Header). The Link mock serialises the
// typed `search` into the href, as AccountTab.test.tsx's mock does.
// Account-review-fixes run: the router mock gains a useRouterState stub that
// applies `select` to a fixed location (/, no search), because the menu's
// Settings item reads the location with it. Harness only, no assertion changes.
// Mobile-layout run: layout is asserted through class tokens (jsdom has no
// layout); the last describe block is new.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

import { setLang } from '@/i18n/core'
import { useAccountsVisible } from '@/lib/accountSession'
import { lockVault } from '@/lib/vault'
import {
  cancelCreateVault,
  getVaultSession,
  setVaultPhase,
} from '@/lib/vaultSession'
import Header from '@/components/Header'
import { PAGE_FRAME_CLASS } from '@/components/PageContainer'

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    search,
    children,
    ...rest
  }: {
    to: string
    search?: Record<string, string>
    children?: ReactNode
    [key: string]: unknown
  }) => (
    <a
      href={search ? `${to}?${new URLSearchParams(search).toString()}` : to}
      {...rest}
    >
      {children}
    </a>
  ),
  useRouterState: ({
    select,
  }: {
    select: (state: {
      location: { pathname: string; search: Record<string, unknown> }
    }) => unknown
  }) => select({ location: { pathname: '/', search: {} } }),
}))

vi.mock('@/lib/accountSession', () => ({ useAccountsVisible: vi.fn() }))
vi.mock('@/lib/vault', () => ({ lockVault: vi.fn() }))
vi.mock('@/lib/localWipe', () => ({ reloadToHome: vi.fn() }))

let client = new QueryClient()

function renderHeader() {
  return render(
    <QueryClientProvider client={client}>
      <Header />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  client = new QueryClient()
  setLang('en', { persist: false })
  vi.mocked(useAccountsVisible).mockReturnValue(false)
  setVaultPhase('checking')
  cancelCreateVault()
})

afterEach(() => {
  cleanup()
})

describe('Header when unlocked', () => {
  beforeEach(() => {
    setVaultPhase('unlocked')
  })

  it('shows the menu button and the lock button, not the marketing CTAs', () => {
    renderHeader()

    expect(screen.getByTestId('header-menu-btn')).toBeTruthy()
    expect(screen.getByTestId('header-lock-btn')).toBeTruthy()
    expect(screen.queryByTestId('header-start-tracking')).toBeNull()
    expect(screen.queryByTestId('header-sign-in')).toBeNull()
  })

  it('has neither the Account nor the Profile link in the sheet when accounts are hidden', () => {
    renderHeader()

    fireEvent.click(screen.getByTestId('header-menu-btn'))

    expect(screen.getByText('Settings')).toBeTruthy()
    expect(screen.queryByTestId('nav-link-account')).toBeNull()
    expect(screen.queryByTestId('nav-link-profile')).toBeNull()
    expect(screen.queryByText('Profile')).toBeNull()
  })

  it('shows the Account link to /settings?tab=account when accounts are visible', () => {
    vi.mocked(useAccountsVisible).mockReturnValue(true)
    renderHeader()

    fireEvent.click(screen.getByTestId('header-menu-btn'))

    const account = screen.getByTestId('nav-link-account')
    expect(account.getAttribute('href')).toBe('/settings?tab=account')
    expect(account.getAttribute('href')).not.toBe('/settings')
    expect(account.textContent).toContain('Account')
  })

  it('has no Profile link when accounts are visible', () => {
    vi.mocked(useAccountsVisible).mockReturnValue(true)
    renderHeader()

    fireEvent.click(screen.getByTestId('header-menu-btn'))

    expect(screen.queryByTestId('nav-link-profile')).toBeNull()
    expect(screen.queryByText('Profile')).toBeNull()
    expect(document.querySelector('a[href="/profile"]')).toBeNull()
  })

  it('locks the app from the lock button: key cleared, cache emptied, phase locked', () => {
    client.setQueryData(['income'], [{ id: 'i1' }])
    renderHeader()

    fireEvent.click(screen.getByTestId('header-lock-btn'))

    expect(lockVault).toHaveBeenCalledTimes(1)
    expect(client.getQueryData(['income'])).toBeUndefined()
    expect(getVaultSession().phase).toBe('locked')
  })
})

describe.each(['checking', 'none', 'locked'] as const)(
  'Header marketing mode (phase %s)',
  (phase) => {
    beforeEach(() => {
      setVaultPhase(phase)
    })

    it('shows Start tracking and no lock or menu-nav controls', () => {
      renderHeader()

      expect(screen.getByTestId('header-start-tracking').textContent).toContain(
        'Start tracking',
      )
      expect(screen.queryByTestId('header-lock-btn')).toBeNull()
      expect(screen.queryByTestId('header-menu-btn')).toBeNull()
    })

    it('hides Sign in and every /login link when accounts are hidden', () => {
      const { container } = renderHeader()

      expect(screen.queryByTestId('header-sign-in')).toBeNull()
      expect(container.querySelector('a[href="/login"]')).toBeNull()
    })

    it('shows the Sign in link to /login when accounts are visible', () => {
      vi.mocked(useAccountsVisible).mockReturnValue(true)
      renderHeader()

      expect(screen.getByTestId('header-sign-in').getAttribute('href')).toBe(
        '/login',
      )
    })
  },
)

describe('Header Start tracking button', () => {
  it('requests the create-vault flow', () => {
    setVaultPhase('none')
    renderHeader()
    expect(getVaultSession().createRequested).toBe(false)

    fireEvent.click(screen.getByTestId('header-start-tracking'))

    expect(getVaultSession().createRequested).toBe(true)
  })

  it('is not a link to /login', () => {
    setVaultPhase('none')
    renderHeader()

    expect(screen.getByTestId('header-start-tracking').closest('a')).toBeNull()
  })
})

describe('Header bar shares the page frame', () => {
  const frameTokens = PAGE_FRAME_CLASS.split(/\s+/)

  it.each(['unlocked', 'checking', 'none', 'locked'] as const)(
    'carries every PAGE_FRAME_CLASS token in phase %s (one bar at a time)',
    (phase) => {
      setVaultPhase(phase)
      renderHeader()

      const bars = screen.getAllByTestId('header-bar')
      expect(bars).toHaveLength(1)
      const classes = bars[0].className.split(/\s+/)
      for (const token of frameTokens) expect(classes, token).toContain(token)
    },
  )

  it('the bar keeps its own height and flex layout next to the frame', () => {
    setVaultPhase('unlocked')
    renderHeader()

    const classes = screen.getByTestId('header-bar').className.split(/\s+/)
    expect(classes).toContain('h-16')
    expect(classes).toContain('flex')
    expect(classes).toContain('items-center')
  })

  it('the frame is the 1152 px column with the page gutter, not a narrower width', () => {
    setVaultPhase('unlocked')
    renderHeader()

    const classes = screen.getByTestId('header-bar').className.split(/\s+/)
    expect(classes).toContain('max-w-6xl')
    expect(classes).not.toContain('max-w-2xl')
    expect(classes).not.toContain('max-w-xl')
  })
})

describe('Header unlocked layout on phones', () => {
  const tokens = (el: Element) =>
    (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

  beforeEach(() => {
    setVaultPhase('unlocked')
  })

  it('keeps the wordmark in the DOM but hidden from sight below 400 px', () => {
    renderHeader()

    const wordmark = screen.getByTestId('header-wordmark')
    expect(wordmark.textContent).toBe('MinimaSpend')
    const classes = tokens(wordmark)
    expect(classes).toContain('sr-only')
    expect(classes).toContain('min-[400px]:not-sr-only')
    expect(classes).toContain('min-[400px]:min-w-0')
  })

  it('the title link still has the accessible name MinimaSpend', () => {
    renderHeader()

    const link = screen.getByTestId('header-title-link')
    expect(link.textContent).toContain('MinimaSpend')
    expect(screen.getByRole('link', { name: /MinimaSpend/ })).toBe(link)
    expect(screen.getByText('MinimaSpend')).toBeTruthy()
    for (const el of Array.from(link.querySelectorAll('[aria-hidden="true"]'))) {
      expect(el.tagName.toLowerCase()).toBe('svg')
    }
  })

  it('the wordmark text truncates inside it', () => {
    renderHeader()

    const inner = screen.getByTestId('header-wordmark').firstElementChild
    expect(inner?.textContent).toBe('MinimaSpend')
    expect(tokens(inner as Element)).toContain('truncate')
  })

  it('the title link and the h1 can shrink', () => {
    renderHeader()

    const link = screen.getByTestId('header-title-link')
    for (const token of ['flex', 'min-w-0', 'items-center', 'gap-2']) {
      expect(tokens(link), token).toContain(token)
    }
    const h1 = screen.getByRole('heading', { level: 1 })
    for (const token of ['min-w-0', 'shrink', 'text-xl', 'font-bold', 'tracking-tight']) {
      expect(tokens(h1), token).toContain(token)
    }
  })

  it('the actions group fills the remaining width on the right and holds Lock', () => {
    renderHeader()

    const group = screen.getByTestId('header-actions')
    for (const token of [
      'ml-auto',
      'flex',
      'min-w-0',
      'flex-1',
      'items-center',
      'justify-end',
      'gap-1',
      'pl-1',
    ]) {
      expect(tokens(group), token).toContain(token)
    }
    expect(group.contains(screen.getByTestId('header-lock-btn'))).toBe(true)
  })

  it('the menu and Lock buttons never shrink', () => {
    renderHeader()

    expect(tokens(screen.getByTestId('header-menu-btn'))).toContain('shrink-0')
    expect(tokens(screen.getByTestId('header-lock-btn'))).toContain('shrink-0')
  })
})
