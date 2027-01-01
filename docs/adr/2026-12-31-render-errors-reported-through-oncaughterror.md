# Render errors are reported through React's `onCaughtError` in a custom client entry

- **Status:** Accepted
- **Date:** 2026-12-31
- **Source:** orchestrator run `run_20261231_224459` (anonymous error reporting), architect's decision
- **Code:** `src/client.tsx`, `src/lib/caughtRenderError.ts`

## Context

[Error reporting](2026-12-31-own-anonymous-error-reporting-in-supabase.md) had to cover every render error that a boundary catches, without changing what the user sees. The app's own `DataErrorBoundary` is not enough: TanStack Router wraps each route in its own boundary (see [2026-10-07-decrypt-errors-from-queries-and-mutations](2026-10-07-decrypt-errors-from-queries-and-mutations.md)), so a crashing route shows the router's default error screen.

## Decision

- The repo now has its own `src/client.tsx`: TanStack Start's default client entry plus `onCaughtError: handleCaughtRenderError` on `hydrateRoot`.
- `handleCaughtRenderError` logs with `console.error`, ignores the router's `notFound()` and `redirect()` throws, and calls `reportError(error, 'boundary')`.
- No boundary or error screen is changed.

## Alternatives considered

- **The router's `defaultOnCatch` plus `DataErrorBoundary.componentDidCatch`.** Rejected: it misses crashes in the header and other root components, which reach the router's global boundary with no production hook, and errors that `DataErrorBoundary` rethrows.
- **Own error components.** Rejected: they would change what the user sees.

## Consequences

- One hook covers every boundary, including ones added later.
- A TanStack Start upgrade that changes its default client entry must be mirrored in `src/client.tsx` by hand. A source check in `src/test/errorReportGuard.test.ts` covers the `onCaughtError` wiring, not drift from the default entry.
- Passing `onCaughtError` replaces React's default logging, so in development the console message for a caught render error is shorter (no component name).
