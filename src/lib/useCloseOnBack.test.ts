// No CONTRACT_GAPs: SHEET_HISTORY_KEY and useCloseOnBack (one same-URL
// pushState with the marker merged into the current state on open, popstate
// without the marker calls onClose, history.back() once when the hook's own
// entry is still on top at close, listener removed on close and unmount) are
// specified in the Interface Contract (Hook: useCloseOnBack).
//
// jsdom's history.back() fires popstate asynchronously and entries pile up
// between tests, so "system back" is simulated the way the plan's test notes
// describe: replaceState drops the marker, then popstate is dispatched.

import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SHEET_HISTORY_KEY, useCloseOnBack } from '@/lib/useCloseOnBack'

function systemBack() {
  window.history.replaceState({}, '')
  window.dispatchEvent(new PopStateEvent('popstate'))
}

beforeEach(() => {
  window.history.replaceState(null, '')
  // A real history.back() fires popstate later, into whatever test runs then.
  vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('SHEET_HISTORY_KEY', () => {
  it('is the marker name', () => {
    expect(SHEET_HISTORY_KEY).toBe('minimaHomeSheet')
  })
})

describe('useCloseOnBack: opening', () => {
  it('does nothing while closed', () => {
    const push = vi.spyOn(window.history, 'pushState')

    renderHook(() => useCloseOnBack(false, vi.fn()))

    expect(push).not.toHaveBeenCalled()
  })

  it('pushes one history entry with the marker, on the same URL', () => {
    const push = vi.spyOn(window.history, 'pushState')
    const before = window.location.href

    renderHook(() => useCloseOnBack(true, vi.fn()))

    expect(push).toHaveBeenCalledTimes(1)
    expect(window.history.state[SHEET_HISTORY_KEY]).toBe(true)
    expect(window.location.href).toBe(before)
  })

  it('keeps the router keys of the current state next to the marker', () => {
    window.history.replaceState({ __TSR_key: 'abc123', __TSR_index: 3 }, '')

    renderHook(() => useCloseOnBack(true, vi.fn()))

    expect(window.history.state).toMatchObject({
      __TSR_key: 'abc123',
      __TSR_index: 3,
      [SHEET_HISTORY_KEY]: true,
    })
  })

  it('pushes when it turns from closed to open, and only once', () => {
    const push = vi.spyOn(window.history, 'pushState')
    const { rerender } = renderHook(({ open }) => useCloseOnBack(open, vi.fn()), {
      initialProps: { open: false },
    })
    expect(push).not.toHaveBeenCalled()

    rerender({ open: true })
    expect(push).toHaveBeenCalledTimes(1)

    rerender({ open: true })
    expect(push).toHaveBeenCalledTimes(1)
  })
})

describe('useCloseOnBack: system back', () => {
  it('calls onClose when a popstate leaves a state without the marker', () => {
    const onClose = vi.fn()
    renderHook(() => useCloseOnBack(true, onClose))
    expect(onClose).not.toHaveBeenCalled()

    systemBack()

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('ignores a popstate while the marker entry is still current', () => {
    const onClose = vi.fn()
    renderHook(() => useCloseOnBack(true, onClose))

    window.dispatchEvent(new PopStateEvent('popstate'))

    expect(onClose).not.toHaveBeenCalled()
  })

  it('does not call history.back() when the sheet closes after a system back', () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
    const onClose = vi.fn()
    const { rerender } = renderHook(({ open }) => useCloseOnBack(open, onClose), {
      initialProps: { open: true },
    })

    systemBack()
    rerender({ open: false })

    expect(back).not.toHaveBeenCalled()
  })

  it('does not listen while closed', () => {
    const onClose = vi.fn()
    renderHook(() => useCloseOnBack(false, onClose))

    systemBack()

    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('useCloseOnBack: closing another way', () => {
  it('removes its own entry with history.back() exactly once', () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
    const { rerender } = renderHook(({ open }) => useCloseOnBack(open, vi.fn()), {
      initialProps: { open: true },
    })
    expect(back).not.toHaveBeenCalled()

    rerender({ open: false })
    expect(back).toHaveBeenCalledTimes(1)

    rerender({ open: false })
    expect(back).toHaveBeenCalledTimes(1)
  })

  it('stops listening once closed', () => {
    vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
    const onClose = vi.fn()
    const { rerender } = renderHook(({ open }) => useCloseOnBack(open, onClose), {
      initialProps: { open: true },
    })

    rerender({ open: false })
    systemBack()

    expect(onClose).not.toHaveBeenCalled()
  })

  it('stops listening on unmount', () => {
    const onClose = vi.fn()
    const { unmount } = renderHook(() => useCloseOnBack(true, onClose))

    unmount()
    systemBack()

    expect(onClose).not.toHaveBeenCalled()
  })

  it('opens again with a fresh entry', () => {
    vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
    const push = vi.spyOn(window.history, 'pushState')
    const { rerender } = renderHook(({ open }) => useCloseOnBack(open, vi.fn()), {
      initialProps: { open: true },
    })

    rerender({ open: false })
    rerender({ open: true })

    expect(push).toHaveBeenCalledTimes(2)
  })
})
