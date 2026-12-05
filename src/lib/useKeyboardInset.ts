import { useEffect, useState } from 'react'

/** What the on-screen keyboard leaves of the layout viewport. */
export interface KeyboardInset {
  /** Pixels at the bottom of the layout viewport the keyboard covers (0 = none). */
  bottom: number
  /** Height of the visible area (the visual viewport), or null when unknown. */
  visibleHeight: number | null
}

export const NO_KEYBOARD_INSET: KeyboardInset = {
  bottom: 0,
  visibleHeight: null,
}

/**
 * The covered strip at the bottom of the layout viewport. iOS Safari (and
 * Android Chrome without `interactive-widget=resizes-content`) keeps the layout
 * viewport when the keyboard opens and only shrinks the visual viewport, so a
 * `bottom: 0` element ends up behind the keyboard. Values under 1 px are noise.
 */
export function keyboardInsetOf(
  innerHeight: number,
  viewport: Pick<VisualViewport, 'height' | 'offsetTop'>,
): KeyboardInset {
  const covered = Math.round(innerHeight - viewport.height - viewport.offsetTop)
  return {
    bottom: covered >= 1 ? covered : 0,
    visibleHeight: Math.round(viewport.height),
  }
}

/**
 * Tracks the keyboard inset through `window.visualViewport` while `active`.
 * Inactive, on the server or without `visualViewport` it is
 * `NO_KEYBOARD_INSET`.
 */
export function useKeyboardInset(active: boolean): KeyboardInset {
  const [inset, setInset] = useState<KeyboardInset>(NO_KEYBOARD_INSET)

  useEffect(() => {
    const viewport =
      typeof window === 'undefined' ? undefined : window.visualViewport
    if (!active || !viewport) {
      setInset(NO_KEYBOARD_INSET)
      return undefined
    }
    const update = () => {
      const next = keyboardInsetOf(window.innerHeight, viewport)
      setInset((prev) =>
        prev.bottom === next.bottom && prev.visibleHeight === next.visibleHeight
          ? prev
          : next,
      )
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
    }
  }, [active])

  return inset
}
