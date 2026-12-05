import { useSyncExternalStore } from 'react'

/** Tailwind `lg`: Home switches to the two-column desktop layout here. */
export const WIDE_QUERY = '(min-width: 1024px)'

function hasMatchMedia(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
}

function subscribe(onChange: () => void): () => void {
  if (!hasMatchMedia()) return () => {}
  const mql = window.matchMedia(WIDE_QUERY)
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }
  // Safari < 14.
  mql.addListener(onChange)
  return () => mql.removeListener(onChange)
}

function getSnapshot(): boolean | null {
  return hasMatchMedia() ? window.matchMedia(WIDE_QUERY).matches : null
}

function getServerSnapshot(): boolean | null {
  return null
}

/**
 * True from the `lg` breakpoint up, false below it, and null while unknown
 * (on the server and when `window.matchMedia` is missing), so callers can
 * render neither layout-specific host until it resolves.
 */
export function useWideLayout(): boolean | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
