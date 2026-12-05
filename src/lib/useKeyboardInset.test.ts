import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  NO_KEYBOARD_INSET,
  keyboardInsetOf,
  useKeyboardInset,
} from '@/lib/useKeyboardInset'

class FakeVisualViewport extends EventTarget {
  height = 800
  offsetTop = 0
}

describe('keyboardInsetOf', () => {
  it('is 0 when the visual viewport fills the layout viewport', () => {
    expect(keyboardInsetOf(800, { height: 800, offsetTop: 0 })).toEqual({
      bottom: 0,
      visibleHeight: 800,
    })
  })

  it('is the strip below the visual viewport', () => {
    expect(keyboardInsetOf(800, { height: 450, offsetTop: 0 }).bottom).toBe(350)
  })

  it('accounts for a visual viewport scrolled down inside the layout viewport', () => {
    expect(keyboardInsetOf(800, { height: 450, offsetTop: 100 }).bottom).toBe(
      250,
    )
  })

  it('treats sub-pixel and negative differences as no keyboard', () => {
    expect(keyboardInsetOf(800, { height: 799.6, offsetTop: 0 }).bottom).toBe(0)
    expect(keyboardInsetOf(800, { height: 820, offsetTop: 0 }).bottom).toBe(0)
  })
})

describe('useKeyboardInset', () => {
  let viewport: FakeVisualViewport

  beforeEach(() => {
    viewport = new FakeVisualViewport()
    vi.stubGlobal('visualViewport', viewport)
    vi.stubGlobal('innerHeight', 800)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('is NO_KEYBOARD_INSET while inactive', () => {
    viewport.height = 400
    const { result } = renderHook(() => useKeyboardInset(false))
    expect(result.current).toEqual(NO_KEYBOARD_INSET)
  })

  it('is NO_KEYBOARD_INSET without visualViewport', () => {
    vi.stubGlobal('visualViewport', undefined)
    const { result } = renderHook(() => useKeyboardInset(true))
    expect(result.current).toEqual(NO_KEYBOARD_INSET)
  })

  it('follows resize and scroll of the visual viewport while active', () => {
    const { result } = renderHook(() => useKeyboardInset(true))
    expect(result.current.bottom).toBe(0)

    act(() => {
      viewport.height = 500
      viewport.dispatchEvent(new Event('resize'))
    })
    expect(result.current).toEqual({ bottom: 300, visibleHeight: 500 })

    act(() => {
      viewport.offsetTop = 120
      viewport.dispatchEvent(new Event('scroll'))
    })
    expect(result.current.bottom).toBe(180)
  })

  it('stops listening and resets when it turns inactive', () => {
    const { result, rerender } = renderHook(({ on }) => useKeyboardInset(on), {
      initialProps: { on: true },
    })
    act(() => {
      viewport.height = 500
      viewport.dispatchEvent(new Event('resize'))
    })

    rerender({ on: false })
    expect(result.current).toEqual(NO_KEYBOARD_INSET)

    act(() => {
      viewport.height = 300
      viewport.dispatchEvent(new Event('resize'))
    })
    expect(result.current).toEqual(NO_KEYBOARD_INSET)
  })
})
