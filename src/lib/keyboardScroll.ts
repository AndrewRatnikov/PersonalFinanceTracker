import { useEffect } from 'react'
import type * as React from 'react'

import type { KeyboardInset } from '@/lib/useKeyboardInset'
import { useKeyboardInset } from '@/lib/useKeyboardInset'

/** A vertical box in client (layout-viewport) coordinates. */
export interface VerticalSpan {
  top: number
  bottom: number
}

/** Gap kept between the target and the edges of the visible strip. */
export const KEYBOARD_SCROLL_MARGIN = 12

/**
 * How many px to scroll the window so that the focused field and Save sit in
 * the visible strip above the keyboard. Positive scrolls down (the content
 * moves up). When field and Save don't fit together, the field wins; a target
 * taller than the room is aligned by its top edge.
 */
export function keyboardScrollDelta(
  field: VerticalSpan,
  save: VerticalSpan | null,
  visible: VerticalSpan,
  margin: number = KEYBOARD_SCROLL_MARGIN,
): number {
  const span: VerticalSpan = save
    ? {
        top: Math.min(field.top, save.top),
        bottom: Math.max(field.bottom, save.bottom),
      }
    : field
  const room = visible.bottom - visible.top - 2 * margin
  const target = span.bottom - span.top <= room ? span : field
  const lowest = visible.bottom - margin
  const highest = visible.top + margin

  let delta = 0
  if (target.bottom > lowest) {
    delta = target.bottom - lowest
    if (target.top - delta < highest) delta = target.top - highest
  } else if (target.top < highest) {
    delta = target.top - highest
  }
  const rounded = Math.round(delta)
  return rounded === 0 ? 0 : rounded
}

/**
 * The strip of the layout viewport the keyboard leaves visible, or null when
 * there is no keyboard (or its size is unknown).
 */
export function visibleSpanOf(
  innerHeight: number,
  inset: KeyboardInset,
): VerticalSpan | null {
  if (inset.bottom === 0 || inset.visibleHeight === null) return null
  const bottom = innerHeight - inset.bottom
  return { top: bottom - inset.visibleHeight, bottom }
}

/**
 * While `field` is set and the on-screen keyboard is up, scrolls the window so
 * the field (and the element in `saveRef`, when it fits too) sits above the
 * keyboard. Re-runs when the visible strip changes. Without `visualViewport`
 * (jsdom, SSR) the inset stays empty and nothing happens.
 */
export function useScrollAboveKeyboard(
  field: HTMLElement | null,
  saveRef: React.RefObject<HTMLElement | null>,
): void {
  const inset = useKeyboardInset(field !== null)
  const { bottom, visibleHeight } = inset

  useEffect(() => {
    if (field === null) return
    const visible = visibleSpanOf(window.innerHeight, {
      bottom,
      visibleHeight,
    })
    if (visible === null) return
    const save = saveRef.current?.getBoundingClientRect() ?? null
    const delta = keyboardScrollDelta(field.getBoundingClientRect(), save, visible)
    if (delta !== 0) window.scrollBy({ top: delta })
    // saveRef is a stable ref object; its element is read when the effect runs.
  }, [field, bottom, visibleHeight, saveRef])
}
