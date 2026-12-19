// CONTRACT_GAP: the aria-label wording of the buttons is not fixed; they are
//   asserted to be non-empty and, for Personal, to contain the catalog text of
//   space.personal.
// Mobile-layout run: the 44 px touch target is now asserted through the class
//   tokens the plan names for the chip (h-9 pill with an after:-inset-y-[5px]
//   hit area), replacing the old min-h-11 assertion. The chip label has no
//   testid, so it is found as the span inside the chip.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactElement, ReactNode } from 'react'

import type { ActiveSpaceState } from '@/lib/spaces/switcher'
import { setLang, translate } from '@/i18n/core'
import { SpaceSwitchProvider } from '@/lib/spaces/switcher'
import { setVaultPhase } from '@/lib/vaultSession'
import Header from '@/components/Header'
import { SpaceChip, SpaceSwitcher } from '@/components/space/SpaceSwitcher'

// Header.family.test.tsx is not in the plan's Files table, so the Header wiring
// cases live here.
vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: ReactNode; [key: string]: unknown }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('@/lib/accountSession', () => ({ useAccountsVisible: vi.fn(() => false) }))
vi.mock('@/lib/vault', () => ({ lockVault: vi.fn() }))
vi.mock('@/lib/localWipe', () => ({ reloadToHome: vi.fn() }))

const FAMILY = { id: 'fam-1', name: 'Our home', role: 'owner' as const, readOnly: false }
const switchTo = vi.fn()

const tokens = (el: Element) =>
  (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

function renderWith(value: Partial<ActiveSpaceState>, ui: ReactElement) {
  return render(<SpaceSwitchProvider value={{ switchTo, ...value }}>{ui}</SpaceSwitchProvider>)
}

beforeEach(() => {
  switchTo.mockReset()
  setLang('en', { persist: false })
})

afterEach(() => {
  cleanup()
  setLang('en', { persist: false })
})

describe('without a Family', () => {
  it('renders nothing for any variant or the chip', () => {
    const { container } = renderWith(
      { spaceId: 'personal', family: null },
      <>
        <SpaceSwitcher variant="header" />
        <SpaceSwitcher variant="nav" />
        <SpaceChip />
      </>,
    )

    expect(container.innerHTML).toBe('')
    expect(screen.queryByTestId('space-switcher')).toBeNull()
    expect(screen.queryByTestId('nav-space-switcher')).toBeNull()
    expect(screen.queryByTestId('space-chip')).toBeNull()
  })
})

describe('header variant', () => {
  it('is a group of two buttons with the Personal label and the Family name', () => {
    renderWith({ spaceId: 'personal', family: FAMILY }, <SpaceSwitcher variant="header" />)

    const group = screen.getByTestId('space-switcher')
    expect(group.getAttribute('role')).toBe('group')
    expect(screen.getByTestId('space-switch-personal').textContent).toContain(translate('en', 'space.personal'))
    expect(screen.getByTestId('space-switch-family').textContent).toContain('Our home')
    expect(screen.getByTestId('space-switch-personal').getAttribute('aria-label')).toBeTruthy()
    expect(screen.getByTestId('space-switch-family').getAttribute('aria-label')).toContain('Our home')
  })

  it('marks the active space with aria-pressed', () => {
    const { unmount } = renderWith({ spaceId: 'personal', family: FAMILY }, <SpaceSwitcher variant="header" />)
    expect(screen.getByTestId('space-switch-personal').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('space-switch-family').getAttribute('aria-pressed')).toBe('false')
    unmount()

    renderWith({ spaceId: 'fam-1', family: FAMILY }, <SpaceSwitcher variant="header" />)
    expect(screen.getByTestId('space-switch-personal').getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByTestId('space-switch-family').getAttribute('aria-pressed')).toBe('true')
  })

  it('clicking an option switches to that space', () => {
    renderWith({ spaceId: 'personal', family: FAMILY }, <SpaceSwitcher variant="header" />)

    fireEvent.click(screen.getByTestId('space-switch-family'))
    expect(switchTo).toHaveBeenLastCalledWith('fam-1')
    fireEvent.click(screen.getByTestId('space-switch-personal'))
    expect(switchTo).toHaveBeenLastCalledWith('personal')
  })

  it('uses native buttons so they are keyboard operable', () => {
    renderWith({ spaceId: 'personal', family: FAMILY }, <SpaceSwitcher variant="header" />)

    expect(screen.getByTestId('space-switch-personal').tagName).toBe('BUTTON')
    expect(screen.getByTestId('space-switch-family').tagName).toBe('BUTTON')
  })

  it('is hidden on mobile (md:flex only)', () => {
    renderWith({ spaceId: 'personal', family: FAMILY }, <SpaceSwitcher variant="header" />)

    const className = screen.getByTestId('space-switcher').className
    expect(className).toContain('hidden')
    expect(className).toContain('md:flex')
  })

  it('shows the Family name in uk too, with the Personal label translated', () => {
    setLang('uk', { persist: false })
    renderWith({ spaceId: 'personal', family: FAMILY }, <SpaceSwitcher variant="header" />)

    expect(screen.getByTestId('space-switch-personal').textContent).toContain(translate('uk', 'space.personal'))
    expect(translate('uk', 'space.personal')).toBe('Особисте')
    expect(screen.getByTestId('space-switch-family').textContent).toContain('Our home')
  })
})

describe('sync state icon', () => {
  it.each(['synced', 'syncing', 'paused', 'rotation-pending', 'offline'] as const)(
    'carries the Family status %s',
    (status) => {
      renderWith({ spaceId: 'fam-1', family: FAMILY, familyStatus: status }, <SpaceSwitcher variant="header" />)

      const icon = screen.getByTestId('space-sync-state')
      expect(icon.getAttribute('data-status')).toBe(status)
      expect(icon.getAttribute('aria-label')).toBeTruthy()
    },
  )

  it('paused and synced get different accessible labels', () => {
    const { unmount } = renderWith(
      { spaceId: 'fam-1', family: FAMILY, familyStatus: 'paused' },
      <SpaceSwitcher variant="header" />,
    )
    const paused = screen.getByTestId('space-sync-state').getAttribute('aria-label')
    unmount()
    renderWith({ spaceId: 'fam-1', family: FAMILY, familyStatus: 'synced' }, <SpaceSwitcher variant="header" />)

    expect(screen.getByTestId('space-sync-state').getAttribute('aria-label')).not.toBe(paused)
  })

  it.each(['synced', 'syncing', 'paused', 'rotation-pending', 'offline'] as const)(
    'never shrinks with the Family status %s',
    (status) => {
      renderWith({ spaceId: 'fam-1', family: FAMILY, familyStatus: status }, <SpaceSwitcher variant="header" />)

      expect(tokens(screen.getByTestId('space-sync-state'))).toContain('shrink-0')
    },
  )

  it('never shrinks while the account is signed out either', () => {
    renderWith(
      { spaceId: 'fam-1', family: FAMILY, familyStatus: 'synced', signedOut: true },
      <SpaceSwitcher variant="header" />,
    )

    expect(tokens(screen.getByTestId('space-sync-state'))).toContain('shrink-0')
  })
})

describe('nav variant', () => {
  it('uses the nav-space-* ids so both can live in the DOM', () => {
    renderWith(
      { spaceId: 'fam-1', family: FAMILY },
      <>
        <SpaceSwitcher variant="header" />
        <SpaceSwitcher variant="nav" />
      </>,
    )

    expect(screen.getByTestId('nav-space-switcher')).toBeTruthy()
    expect(screen.getByTestId('nav-space-switch-family').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('nav-space-switch-personal').getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByTestId('space-switcher')).toBeTruthy()
  })

  it('switches from the nav buttons', () => {
    renderWith({ spaceId: 'fam-1', family: FAMILY }, <SpaceSwitcher variant="nav" />)

    fireEvent.click(screen.getByTestId('nav-space-switch-personal'))

    expect(switchTo).toHaveBeenCalledWith('personal')
  })
})

describe('Header wiring', () => {
  const LITERAL_COLOUR = /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|oklch\(/

  function renderHeader(value: Partial<ActiveSpaceState>) {
    setVaultPhase('unlocked')
    const client = new QueryClient()
    return render(
      <QueryClientProvider client={client}>
        <SpaceSwitchProvider value={{ switchTo, ...value }}>
          <Header />
        </SpaceSwitchProvider>
      </QueryClientProvider>,
    )
  }

  it('hosts the switcher, sync icon and chip inside the header root, marked family with a themed accent', () => {
    const { container } = renderHeader({ spaceId: 'fam-1', family: FAMILY, familyStatus: 'synced' })

    const root = container.querySelector('header')
    if (!root) throw new Error('no header root')
    expect(root.getAttribute('data-active-space')).toBe('family')
    expect(root.contains(screen.getByTestId('space-switcher'))).toBe(true)
    expect(root.contains(screen.getByTestId('space-sync-state'))).toBe(true)
    expect(root.contains(screen.getByTestId('space-chip'))).toBe(true)
    expect(screen.getByTestId('space-sync-state').getAttribute('data-status')).toBe('synced')
    expect(root.className).not.toMatch(LITERAL_COLOUR)
  })

  it('is marked personal in Personal and the accent class differs from the Family one', () => {
    const family = renderHeader({ spaceId: 'fam-1', family: FAMILY, familyStatus: 'synced' })
    const familyClass = family.container.querySelector('header')?.className
    family.unmount()

    const { container } = renderHeader({ spaceId: 'personal', family: FAMILY, familyStatus: 'synced' })
    const root = container.querySelector('header')
    expect(root?.getAttribute('data-active-space')).toBe('personal')
    expect(root?.className).not.toBe(familyClass)
    expect(root?.className ?? '').not.toMatch(LITERAL_COLOUR)
  })

  it('without a Family there is no attribute and no switcher element', () => {
    const { container } = renderHeader({ spaceId: 'personal', family: null })

    expect(container.querySelector('header')?.hasAttribute('data-active-space')).toBe(false)
    expect(screen.queryByTestId('space-switcher')).toBeNull()
    expect(screen.queryByTestId('space-chip')).toBeNull()
  })

  it('the menu sheet holds the nav switcher', () => {
    renderHeader({ spaceId: 'fam-1', family: FAMILY, familyStatus: 'synced' })
    expect(screen.queryByTestId('nav-space-switcher')).toBeNull()

    fireEvent.click(screen.getByTestId('header-menu-btn'))

    expect(screen.getByTestId('nav-space-switcher')).toBeTruthy()
  })

  it('tapping the header chip switches to the other space', () => {
    renderHeader({ spaceId: 'fam-1', family: FAMILY, familyStatus: 'synced' })

    fireEvent.click(screen.getByTestId('space-chip'))

    expect(switchTo).toHaveBeenCalledWith('personal')
  })

  it('the chip sits in the actions group next to Lock', () => {
    renderHeader({ spaceId: 'fam-1', family: FAMILY, familyStatus: 'synced' })

    const group = screen.getByTestId('header-actions')
    expect(group.contains(screen.getByTestId('space-chip'))).toBe(true)
    expect(group.contains(screen.getByTestId('header-lock-btn'))).toBe(true)
  })
})

describe('SpaceChip', () => {
  it('shows the current space name and switches to the other space on tap', () => {
    const { unmount } = renderWith({ spaceId: 'personal', family: FAMILY }, <SpaceChip />)
    const chip = screen.getByTestId('space-chip')
    expect(chip.textContent).toContain(translate('en', 'space.personal'))
    fireEvent.click(chip)
    expect(switchTo).toHaveBeenLastCalledWith('fam-1')
    unmount()

    renderWith({ spaceId: 'fam-1', family: FAMILY }, <SpaceChip />)
    expect(screen.getByTestId('space-chip').textContent).toContain('Our home')
    fireEvent.click(screen.getByTestId('space-chip'))
    expect(switchTo).toHaveBeenLastCalledWith('personal')
  })

  it('is mobile only, a native button with an accessible label', () => {
    renderWith({ spaceId: 'fam-1', family: FAMILY }, <SpaceChip />)

    const chip = screen.getByTestId('space-chip')
    expect(chip.tagName).toBe('BUTTON')
    expect(chip.className).toContain('md:hidden')
    expect(chip.getAttribute('aria-label')).toContain('Our home')
  })

  it('is a 36 px pill with a 44 px hit area, no longer min-h-11', () => {
    renderWith({ spaceId: 'fam-1', family: FAMILY }, <SpaceChip />)

    const classes = tokens(screen.getByTestId('space-chip'))
    expect(classes).toContain('h-9')
    expect(classes).toContain('after:absolute')
    expect(classes).toContain('after:-inset-y-[5px]')
    expect(classes).toContain('after:inset-x-0')
    expect(classes).toContain('relative')
    expect(classes).not.toContain('min-h-11')
  })

  it('keeps today\'s size from the sm breakpoint', () => {
    renderWith({ spaceId: 'fam-1', family: FAMILY }, <SpaceChip />)

    const classes = tokens(screen.getByTestId('space-chip'))
    for (const token of ['sm:h-11', 'sm:max-w-[9rem]', 'sm:px-3', 'sm:after:hidden']) {
      expect(classes, token).toContain(token)
    }
  })

  it('can shrink and is capped at 7rem on phones, so Lock keeps its room', () => {
    renderWith({ spaceId: 'fam-1', family: FAMILY }, <SpaceChip />)

    const classes = tokens(screen.getByTestId('space-chip'))
    for (const token of ['min-w-0', 'shrink', 'max-w-[7rem]', 'px-2']) {
      expect(classes, token).toContain(token)
    }
    expect(classes).not.toContain('shrink-0')
  })

  it('truncates a long label and keeps the full name in the accessible name', () => {
    const long = { ...FAMILY, name: 'Ratnikov family with a very long name' }
    renderWith({ spaceId: 'fam-1', family: long }, <SpaceChip />)

    const chip = screen.getByTestId('space-chip')
    const label = Array.from(chip.querySelectorAll('span')).find(
      (span) => span.textContent === long.name,
    )
    if (!label) throw new Error('no label span with the family name')
    expect(tokens(label)).toContain('min-w-0')
    expect(tokens(label)).toContain('truncate')
    expect(chip.getAttribute('aria-label')).toContain(long.name)
  })
})

describe('while the account is signed out', () => {
  it('the Family sync icon says so instead of the stored "synced"', () => {
    renderWith(
      { spaceId: 'personal', family: FAMILY, familyStatus: 'synced', signedOut: true },
      <SpaceSwitcher variant="header" />,
    )

    const icon = screen.getByTestId('space-sync-state')
    expect(icon.getAttribute('data-status')).toBe('signed-out')
    expect(icon.getAttribute('aria-label')).toBe(translate('en', 'family.state.signedOut'))
  })

  it('signed in: the stored status shows as before', () => {
    renderWith(
      { spaceId: 'personal', family: FAMILY, familyStatus: 'synced' },
      <SpaceSwitcher variant="header" />,
    )

    expect(screen.getByTestId('space-sync-state').getAttribute('data-status')).toBe('synced')
  })
})
