import { createRouter } from '@tanstack/react-router'

// Import the generated route tree
import { routeTree } from './routeTree.gen'
import { setErrorReportRoute } from './lib/errorReport'

// Create a new router instance
export const getRouter = () => {
  const router = createRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
  })

  // Error reports name the page by its route pattern, never by its URL. Not on
  // the server, which creates a router for every request.
  if (typeof window !== 'undefined') {
    setErrorReportRoute(() => router.state.matches.at(-1)?.routeId ?? null)
  }

  return router
}
