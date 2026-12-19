// No CONTRACT_GAPs: SM_QUERY and useIsPhone (true only when matchMedia exists
// and the query does not match; false on the server and without matchMedia;
// legacy addListener fallback; unsubscribes on unmount) are specified in the
// Interface Contract (Hook: useIsPhone). window.matchMedia is replaced by a
// small fake whose "matches" value and listeners the tests control.

import { act, cleanup, renderHook } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SM_QUERY, useIsPhone } from '@/lib/useIsPhone'

type Listener = () => void

interface FakeMedia {
  matches: boolean
  listeners: Set<Listener>
  matchMedia: ReturnType<typeof vi.fn>
  change: (matches: boolean) => void
}

function installMatchMedia(initial: boolean, modern = true): FakeMedia {
  const fake: FakeMedia = {
    matches: initial,
    listeners: new Set<Listener>(),
    matchMedia: vi.fn(),
    change(matches) {
      fake.matches = matches
      act(() => {
        for (const listener of Array.from(fake.listeners)) listener()
      })
    },
  }
  fake.matchMedia.mockImplementation((query: string) => {
    const mql: Record<string, unknown> = {
      get matches() {
        return fake.matches
      },
      media: query,
      onchange: null,
      dispatchEvent: vi.fn(),
    }
    if (modern) {
      mql.addEventListener = (_type: string, l: Listener) => fake.listeners.add(l)
      mql.removeEventListener = (_type: string, l: Listener) => fake.listeners.delete(l)
    } else {
      mql.addListener = (l: Listener) => fake.listeners.add(l)
      mql.removeListener = (l: Listener) => fake.listeners.delete(l)
    }
    return mql
  })
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: fake.matchMedia,
  })
  return fake
}

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(window, 'matchMedia')
})

describe('SM_QUERY', () => {
  it('is the Tailwind sm breakpoint', () => {
    expect(SM_QUERY).toBe('(min-width: 640px)')
  })
})

describe('useIsPhone', () => {
  it('is false when window.matchMedia is missing', () => {
    expect(typeof window.matchMedia).not.toBe('function')

    const { result } = renderHook(() => useIsPhone())

    expect(result.current).toBe(false)
  })

  it('asks matchMedia for the sm query', () => {
    const fake = installMatchMedia(false)

    renderHook(() => useIsPhone())

    expect(fake.matchMedia).toHaveBeenCalledWith('(min-width: 640px)')
  })

  it('is true when the sm query does not match and false when it does', () => {
    installMatchMedia(false)
    const narrow = renderHook(() => useIsPhone())
    expect(narrow.result.current).toBe(true)
    narrow.unmount()

    installMatchMedia(true)
    const wide = renderHook(() => useIsPhone())
    expect(wide.result.current).toBe(false)
  })

  it('re-renders when the media query changes, in both directions', () => {
    const fake = installMatchMedia(true)
    const { result } = renderHook(() => useIsPhone())
    expect(result.current).toBe(false)

    fake.change(false)
    expect(result.current).toBe(true)

    fake.change(true)
    expect(result.current).toBe(false)
  })

  it('removes its listener on unmount', () => {
    const fake = installMatchMedia(false)
    const { unmount } = renderHook(() => useIsPhone())
    expect(fake.listeners.size).toBeGreaterThan(0)

    unmount()

    expect(fake.listeners.size).toBe(0)
  })

  it('works with the legacy addListener API', () => {
    const fake = installMatchMedia(true, false)
    const { result, unmount } = renderHook(() => useIsPhone())
    expect(result.current).toBe(false)
    expect(fake.listeners.size).toBeGreaterThan(0)

    fake.change(false)
    expect(result.current).toBe(true)

    unmount()
    expect(fake.listeners.size).toBe(0)
  })

  it('is false on the server even when the query would not match', () => {
    installMatchMedia(false)
    function Probe() {
      return createElement('p', null, String(useIsPhone()))
    }

    expect(renderToString(createElement(Probe))).toContain('false')
  })
})
