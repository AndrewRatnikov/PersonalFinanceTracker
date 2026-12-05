// No CONTRACT_GAPs: keyboardScrollDelta, visibleSpanOf, useScrollAboveKeyboard and
// KEYBOARD_SCROLL_MARGIN are specified in the plan (Approach 1 and the
// Interface Contract: Module keyboardScroll), with worked examples that are used
// below as the expected values.
//
// The hook tests stub window.visualViewport (as useKeyboardInset.test.ts does),
// stub getBoundingClientRect on the field and the Save element, and spy on
// window.scrollBy.

import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { KeyboardInset } from '@/lib/useKeyboardInset'
import { NO_KEYBOARD_INSET } from '@/lib/useKeyboardInset'
import {
  KEYBOARD_SCROLL_MARGIN,
  keyboardScrollDelta,
  useScrollAboveKeyboard,
  visibleSpanOf,
} from '@/lib/keyboardScroll'

const span = (top: number, bottom: number) => ({ top, bottom })

describe('keyboardScrollDelta', () => {
  it('uses a margin of 12 px by default', () => {
    expect(KEYBOARD_SCROLL_MARGIN).toBe(12)
  })

  it('scrolls down so that the field and Save both fit above the keyboard', () => {
    expect(keyboardScrollDelta(span(300, 348), span(500, 548), span(0, 400))).toBe(160)
  })

  it('lets the focused field win when field and Save do not fit together', () => {
    expect(keyboardScrollDelta(span(150, 198), span(500, 548), span(0, 200))).toBe(10)
  })

  it('scrolls up (negative) when the span sits above the visible area', () => {
    expect(keyboardScrollDelta(span(50, 98), span(120, 168), span(100, 400))).toBe(-62)
  })

  it('does nothing when everything is already visible', () => {
    expect(keyboardScrollDelta(span(100, 148), span(200, 248), span(0, 400))).toBe(0)
  })

  it('works without a Save button: only the field counts', () => {
    expect(keyboardScrollDelta(span(300, 348), null, span(0, 400))).toBe(0)
    expect(keyboardScrollDelta(span(380, 428), null, span(0, 400))).toBe(40)
    expect(keyboardScrollDelta(span(50, 98), null, span(100, 400))).toBe(-62)
  })

  it('follows the margin argument', () => {
    expect(keyboardScrollDelta(span(350, 398), null, span(0, 400))).toBe(10)
    expect(keyboardScrollDelta(span(350, 398), null, span(0, 400), 0)).toBe(0)
    expect(keyboardScrollDelta(span(350, 398), null, span(0, 400), 30)).toBe(28)
  })

  it('scrolls only far enough to show the top of a target taller than the room', () => {
    // The bottom would need 212 px, which would push the top 112 px above the
    // visible area, so the top edge is aligned with the margin instead.
    expect(keyboardScrollDelta(span(100, 400), null, span(0, 200))).toBe(88)
  })

  it('rounds to whole pixels', () => {
    expect(keyboardScrollDelta(span(300, 400.6), null, span(0, 400))).toBe(13)
  })

  it('never returns -0', () => {
    const result = keyboardScrollDelta(span(11.8, 59.8), null, span(0, 400))
    expect(Object.is(result, 0)).toBe(true)
  })
})

describe('visibleSpanOf', () => {
  it('is the strip above the keyboard', () => {
    expect(visibleSpanOf(800, { bottom: 300, visibleHeight: 480 })).toEqual({
      top: 20,
      bottom: 500,
    })
  })

  it('follows the inputs', () => {
    expect(visibleSpanOf(700, { bottom: 250, visibleHeight: 450 })).toEqual({
      top: 0,
      bottom: 450,
    })
  })

  it('is null without a keyboard', () => {
    expect(visibleSpanOf(800, { bottom: 0, visibleHeight: 800 })).toBeNull()
    expect(visibleSpanOf(800, NO_KEYBOARD_INSET)).toBeNull()
  })

  it('is null when the visible height is unknown', () => {
    const inset: KeyboardInset = { bottom: 300, visibleHeight: null }
    expect(visibleSpanOf(800, inset)).toBeNull()
  })
})

class FakeVisualViewport extends EventTarget {
  height = 800
  offsetTop = 0
}

function rectOf(top: number, bottom: number): DOMRect {
  return {
    top,
    bottom,
    left: 0,
    right: 0,
    width: 0,
    height: bottom - top,
    x: 0,
    y: top,
    toJSON: () => ({}),
  }
}

function elementAt(top: number, bottom: number): HTMLElement {
  const el = document.createElement('div')
  el.getBoundingClientRect = () => rectOf(top, bottom)
  return el
}

describe('useScrollAboveKeyboard', () => {
  let viewport: FakeVisualViewport
  const scrollBy = vi.fn()

  beforeEach(() => {
    viewport = new FakeVisualViewport()
    vi.stubGlobal('visualViewport', viewport)
    vi.stubGlobal('innerHeight', 800)
    scrollBy.mockReset()
    vi.spyOn(window, 'scrollBy').mockImplementation(scrollBy)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function openKeyboard(visibleHeight: number) {
    act(() => {
      viewport.height = visibleHeight
      viewport.dispatchEvent(new Event('resize'))
    })
  }

  it('scrolls by the computed delta when the keyboard comes up', () => {
    const field = elementAt(300, 348)
    const save = elementAt(500, 548)
    renderHook(() => useScrollAboveKeyboard(field, { current: save }))
    expect(scrollBy).not.toHaveBeenCalled()

    // 800 - 320 = 480 visible: the span 300..548 fits, 548 - (480 - 12) = 80
    openKeyboard(480)

    expect(scrollBy).toHaveBeenCalledTimes(1)
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 80 }))
  })

  it('scrolls by another amount for other positions', () => {
    const field = elementAt(420, 468)
    const save = elementAt(560, 608)
    renderHook(() => useScrollAboveKeyboard(field, { current: save }))

    openKeyboard(480)

    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 140 }))
  })

  it('does not scroll when the field and Save are already above the keyboard', () => {
    const field = elementAt(100, 148)
    const save = elementAt(200, 248)
    renderHook(() => useScrollAboveKeyboard(field, { current: save }))

    openKeyboard(480)

    expect(scrollBy).not.toHaveBeenCalled()
  })

  it('does not scroll while there is no keyboard', () => {
    const field = elementAt(700, 748)
    renderHook(() => useScrollAboveKeyboard(field, { current: elementAt(760, 800) }))

    expect(scrollBy).not.toHaveBeenCalled()
  })

  it('does nothing without a field', () => {
    const save = elementAt(500, 548)
    renderHook(() => useScrollAboveKeyboard(null, { current: save }))

    openKeyboard(300)

    expect(scrollBy).not.toHaveBeenCalled()
  })

  it('uses only the field when there is no Save button', () => {
    const field = elementAt(450, 498)
    renderHook(() => useScrollAboveKeyboard(field, { current: null }))

    openKeyboard(480)

    expect(scrollBy).toHaveBeenCalledTimes(1)
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 30 }))
  })

  it('scrolls again when the visible area changes', () => {
    const field = elementAt(300, 348)
    const save = elementAt(500, 548)
    renderHook(() => useScrollAboveKeyboard(field, { current: save }))

    openKeyboard(480)
    openKeyboard(440)

    expect(scrollBy).toHaveBeenCalledTimes(2)
    expect(scrollBy).toHaveBeenNthCalledWith(1, expect.objectContaining({ top: 80 }))
    expect(scrollBy).toHaveBeenNthCalledWith(2, expect.objectContaining({ top: 120 }))
  })

  it('reacts to a field that is set after the keyboard is already up', () => {
    const save = elementAt(500, 548)
    const field = elementAt(450, 498)
    const { rerender } = renderHook(
      ({ target }: { target: HTMLElement | null }) =>
        useScrollAboveKeyboard(target, { current: save }),
      { initialProps: { target: null as HTMLElement | null } },
    )
    openKeyboard(480)
    expect(scrollBy).not.toHaveBeenCalled()

    rerender({ target: field })

    expect(scrollBy).toHaveBeenCalledTimes(1)
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 80 }))
  })

  it('does nothing and does not throw without visualViewport', () => {
    vi.stubGlobal('visualViewport', undefined)
    const field = elementAt(700, 748)

    expect(() => {
      renderHook(() => useScrollAboveKeyboard(field, { current: elementAt(760, 800) }))
    }).not.toThrow()

    expect(scrollBy).not.toHaveBeenCalled()
  })
})
