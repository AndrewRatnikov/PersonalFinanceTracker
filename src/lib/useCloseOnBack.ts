import { useEffect, useRef } from 'react'

/** History state marker of the entry an open Home sheet pushes. */
export const SHEET_HISTORY_KEY = 'minimaHomeSheet'

function markerOnTop(): boolean {
  const state: unknown = window.history.state
  return (
    typeof state === 'object' &&
    state !== null &&
    (state as Record<string, unknown>)[SHEET_HISTORY_KEY] === true
  )
}

/**
 * Lets the system back button close a sheet without changing the URL.
 *
 * When `open` turns true, one same-URL history entry is pushed with the marker
 * merged into the current state (so TanStack Router's `__TSR_key` /
 * `__TSR_index` stay and the router sees the same location). A `popstate` that
 * leaves a state without the marker calls `onClose`. When the sheet closes any
 * other way while its entry is still on top, `history.back()` removes it once.
 */
export function useCloseOnBack(open: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    if (!open) return

    const current: unknown = window.history.state
    const base =
      typeof current === 'object' && current !== null
        ? (current as Record<string, unknown>)
        : {}
    window.history.pushState({ ...base, [SHEET_HISTORY_KEY]: true }, '')

    let closedByBack = false
    const onPopState = () => {
      if (markerOnTop()) return
      closedByBack = true
      onCloseRef.current()
    }
    window.addEventListener('popstate', onPopState)

    return () => {
      window.removeEventListener('popstate', onPopState)
      if (!closedByBack && markerOnTop()) window.history.back()
    }
  }, [open])
}
