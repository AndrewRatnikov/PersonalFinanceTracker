import { useSyncExternalStore } from 'react'

/** Tailwind `sm`: below this width the app uses its phone layout. */
export const SM_QUERY = '(min-width: 640px)'

function hasMatchMedia(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
}

function subscribe(onChange: () => void): () => void {
  if (!hasMatchMedia()) return () => {}
  const mql = window.matchMedia(SM_QUERY)
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }
  // Safari < 14.
  mql.addListener(onChange)
  return () => mql.removeListener(onChange)
}

function getSnapshot(): boolean {
  return hasMatchMedia() && !window.matchMedia(SM_QUERY).matches
}

function getServerSnapshot(): boolean {
  return false
}

/**
 * True below the `sm` breakpoint. False on the server and when
 * `window.matchMedia` is missing (jsdom without a mock): an unknown width
 * never hides anything.
 */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
