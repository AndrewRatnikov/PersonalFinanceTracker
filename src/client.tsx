// TanStack Start's default client entry
// (node_modules/@tanstack/react-start/src/default-entry/client.tsx) plus
// onCaughtError, which reports the render errors that any error boundary
// catches. When an upgrade changes the default entry, change this file too.
import { StrictMode, startTransition } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { StartClient } from '@tanstack/react-start/client'

import { handleCaughtRenderError } from './lib/caughtRenderError'

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <StartClient />
    </StrictMode>,
    { onCaughtError: handleCaughtRenderError },
  )
})
