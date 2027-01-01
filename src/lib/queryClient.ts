import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'

import { isDecryptError } from './dataErrors'
import { reportDataProblem } from './dataProblem'
import { reportError } from './errorReport'

// Any query or mutation that fails with a DecryptError switches the app to
// the Data problem screen. Other errors are left to the page. Unexpected ones
// are also sent as an anonymous error report.
export function handleQueryError(
  error: unknown,
  source: 'query' | 'mutation' = 'query',
): void {
  reportError(error, source)
  if (isDecryptError(error)) reportDataProblem(error)
}

// A DecryptError will not fix itself, so fail immediately instead of retrying.
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  return !isDecryptError(error) && failureCount < 3
}

export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => handleQueryError(error, 'query'),
    }),
    mutationCache: new MutationCache({
      onError: (error) => handleQueryError(error, 'mutation'),
    }),
    defaultOptions: {
      queries: { networkMode: 'offlineFirst', retry: shouldRetryQuery },
      mutations: { networkMode: 'offlineFirst' },
    },
  })
}
