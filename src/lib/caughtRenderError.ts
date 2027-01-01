import { isNotFound, isRedirect } from '@tanstack/react-router'

import { reportError } from './errorReport'

// React's onCaughtError (src/client.tsx): called once for every render error
// that any error boundary catches. Keeps React's production logging. The
// router throws notFound() and redirect() through render too; those are not
// errors.
export function handleCaughtRenderError(error: unknown): void {
  console.error(error)
  if (isNotFound(error) || isRedirect(error)) return
  reportError(error, 'boundary')
}
