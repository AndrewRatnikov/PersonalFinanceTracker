---
paths:
  - 'vitest.config.ts'
  - 'vite.config.ts'
  - 'src/**/*.test.tsx'
  - 'src/**/*.test.ts'
---

# Testing gotchas

## Vitest config must stay separate from vite.config.ts

`vite.config.ts` loads `@tanstack/react-start`'s `tanstackStart()` plugin plus
`nitro()` and `vite-plugin-pwa`'s `VitePWA()`. Under Vitest these break module
loading (`ReferenceError: module is not defined` from `node_modules/react/index.js`).

Vitest config lives in its own `vitest.config.ts` at the repo root, with only
`@vitejs/plugin-react`, the `@ -> ./src` alias, `environment: 'jsdom'`, and
`globals: true`. Do not add SSR/PWA/devtools plugins to it, and do not put a
`test` block back into `vite.config.ts` — Vite 8 doesn't recognize `test` as a
config key (`TS2769`), so it also breaks `tsc --noEmit`.

## Locale-dependent assertions

`toLocaleString()` output depends on the host's resolved locale (this machine
resolves `uk-UA`, not `en-US` — `(1234567).toLocaleString()` is `"1 234 567"`,
not `"1,234,567"`). Never hardcode a thousands-separator literal in a test that
asserts on `.toLocaleString()` output; use a local helper instead:

```ts
const fmt = (n: number) => n.toLocaleString()
```

## No jest-dom; lint runs type-aware on tests

`@testing-library/jest-dom` is not installed and there is no `setupFiles`, so
`toBeDisabled()`, `toBeInTheDocument()`, `toHaveValue()` etc. throw
`Invalid Chai property`. Use plain properties: `.disabled`, `.value`,
`.textContent`, `toBeTruthy()` / `toBeNull()`. `@testing-library/user-event`
isn't installed either — use `fireEvent`, and native `<select>`s where a test
must change a value (Radix Select can't be driven by `fireEvent` in jsdom).
Radix Tabs can't be switched with `fireEvent.click` either: build segmented
controls as plain `<button aria-pressed>` groups (as the Analytics page does).

`npm run lint` is type-aware and covers test files:

- `(screen.getByTestId('x') as HTMLInputElement)` is flagged by
  `no-unnecessary-type-assertion`; write `screen.getByTestId<HTMLInputElement>('x')`.
- Put every `import` at the top of the file, above `vi.hoisted` / `vi.mock`
  (`import/first`). Vitest hoists those calls anyway.
- `import type` lines from `@/lib/*` go before value imports from
  `@/components/*` (`import/order`).
- `el.textContent` is typed `string` (not nullable) here, so
  `.textContent?.trim()` fails `no-unnecessary-condition`; write
  `.textContent.trim()` (keep `?.` only after a `queryBy*` that can be null).

## SVG elements break `className.split` walks

- Symptom: a test that walks every element and calls `el.className.split(' ')`
  (e.g. the "nothing is hidden by class" check in
  `src/test/routes/analytics.test.tsx`) throws `split is not a function`.
- Cause: an SVG element's `className` is an `SVGAnimatedString`, not a string,
  so any lucide icon or inline chart SVG in the walked tree crashes the test.
- Do: in such walks read `el.getAttribute('class') ?? ''` instead; until then,
  don't add SVG icons to the normal-state Analytics page.

## Run the suite under Node 24, not 26

- Symptom: dozens of test files fail with `TypeError: Cannot read properties of
  undefined (reading 'clear')` at `localStorage.clear()`, plus worker-start
  timeouts. It fails the same way on an unmodified `main`.
- Cause: under Node 26 the jsdom `localStorage` global is undefined in vitest.
- Do: run `npm run test` with Node 24 (for example
  `PATH=$HOME/.nvm/versions/node/v24.11.1/bin:$PATH npm run test`). Check
  `node -v` before treating a mass `localStorage` failure as a code bug.

## Render helpers reset mocks: set a custom implementation after them

- Symptom: a test that saves something and expects the refetched data
  (e.g. totals or feed rows after Save) still sees the empty first response.
- Cause: helpers such as `renderHome` in `src/test/routes/index.test.tsx` call
  `vi.mocked(fn).mockResolvedValue(...)`, which replaces any
  `mockImplementation` set before the helper ran.
- Do: set `mockImplementation(() => Promise.resolve([...store]))` after
  `await renderHome(...)` and before the action that triggers the refetch,
  or pass the implementation into the helper. For a mocked `Promise<void>`
  function, use `mockResolvedValue(undefined)`; a value fails tsc.

## jsdom ignores `blur()` on a disabled field

- Symptom: a test expects focus to leave a field after Save (e.g.
  `document.activeElement` is `document.body`), but the field keeps focus.
- Cause: jsdom's `blur()` returns early on an element that can't take focus,
  and the form's fields are still `disabled` while a TanStack mutation's
  `onSuccess` runs (`mutation.isPending` is still true then).
- Do: re-enable the fields before blurring, for example by driving the lock
  from local state that `onSuccess` clears inside `flushSync`, then call
  `blur()`. See `AddEntryForm.tsx`.

## Data-layer tests: seeded categories and `meta:settings`

- Symptom: a Family-space test throws `AppError: Category "Salary" already
  exists` before reaching the code under test, or a `changedKeys(snap)` check
  for exactly `['income', 'meta:sync']` gets `['income', 'meta:settings', 'meta:sync']`.
- Cause: `createLocalSpace` already seeds the default income categories
  (including "Salary"), and every committed mutation goes through
  `afterCommit` → `markDataChanged`, which rewrites the plaintext
  `meta:settings` (`lastDataChangeAt`).
- Do: in a new space, add categories with non-default names (e.g. "Bonus") or
  read the seeded ones with `getAllIncomeCategories()`; filter `meta:settings`
  out before asserting the exact set of changed keys.

## Router redirects: assert `replace` on the thrown redirect, not on history

A memory-history router test can't tell `replace: true` from a push: the
history length comes out the same either way. To check `replace`, call the
route's `beforeLoad` directly, catch the thrown redirect and assert
`replace: true` on its options. Use the memory-history router only to check
where the navigation ends (path and search). Building a test router from the
real routes' `beforeLoad` functions fails `tsc` with TS2719, because the
route types don't match. Cast the `beforeLoad` functions, as
`src/test/routes/profile.test.tsx` does. Reusing a real route's page
(`Route.options.component`) in such a router fails with TS2322
(`ComponentType` is not assignable to `RouteComponent`): cast it
`as unknown as RouteComponent` (type import from `@tanstack/react-router`),
not to React's `ComponentType`. Vitest doesn't type-check, so only `tsc`
catches either error.

## "Still loading" tests: wait for the other queries before asserting nothing happened

A test that asserts something did *not* happen while one query is pending
(no toast, no `navigate`, no summary) proves nothing if it asserts after one
`await Promise.resolve()` or right after the first render. React Query
delivers results through `notifyManager`, which uses `setTimeout(0)`, so at
that point none of the page's other queries has settled either, and a page
that acts too early on the wrong list would still pass. Leave only the query
under test pending, wait until the others have resolved (`waitFor` on their
mock being called, or on rows they produce), flush two macrotask ticks
(`await act(() => new Promise((r) => setTimeout(r, 0)))`), and only then
assert the negative.

## Mocks of the router's `Link` must pass the other props through

`vi.mock('@tanstack/react-router', ...)` with
`Link: ({ to, children }) => <a href={to}>{children}</a>` drops
`data-testid` and every other prop, so `getByTestId` on a link rendered by a
shared component (for example `conversion-pending-settings-link` inside
`ConversionPendingNote`) can never succeed. Spread the rest:
`Link: ({ to, children, ...rest }) => <a href={to} {...rest}>{children}</a>`.

## A new feature flag breaks every factory mock of `@/lib/featureFlags` on its path

About two dozen test files mock flags with
`vi.mock('@/lib/featureFlags', () => ({ ENABLE_X: false, ... }))`. A factory
mock replaces the whole module, so a component that starts importing a new
flag makes those tests throw `No "ENABLE_NEW" export is defined on the mock`.
This includes tests that render the component indirectly (for example
`UnlockScreen` through `PasswordUnlockDialog` or a route). When you add a flag,
`grep -rln "vi.mock('@/lib/featureFlags'" src` and add the new key (usually
`false`) to every mock whose test renders a component that reads it.

## `vi.mock` can miss overlapping dynamic imports

- Symptom: a flaky test, mostly under load, where code that runs
  `await import('./x')` several times in the same tick sometimes gets the real
  `./x` instead of the `vi.mock` factory. In `errorReport.sending.test.ts`,
  queued reports went missing because the real setting could not be read.
- Cause: seen with Vitest 4.1 right after `vi.resetModules()`, when the
  imports overlap. Importing the mocked module first does not help.
- Do: drop the `vi.mock` and spy on the real module after each
  `vi.resetModules()`, before importing the module under test:
  `vi.spyOn(await import('@/lib/x'), 'fn').mockImplementation(mock)`.
  Repeat the file several times in parallel before calling the flake fixed.
