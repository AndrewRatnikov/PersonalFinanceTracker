# Every text-like form control is at least 16 px below `sm`, enforced by a compiler-API guard test

- **Status:** Accepted
- **Date:** 2026-12-18
- **Source:** orchestrator run `run_20261218_230023` (fix mobile layout, iOS input zoom)
- **Code:** `scripts/mobileInputFont.ts`, `src/test/mobileInputFontGuard.test.ts`

## Context

iOS Safari zooms into any focused field with a computed font size under 16 px and stays zoomed, so the page then pans sideways. The run measured 22 such controls: selects, date inputs and inputs whose `className` overrode shadcn `Input`'s `text-base` with `text-sm` or `text-xs`.

## Decision

- Each `input` (except checkbox, radio and hidden), `select`, `textarea`, `Input` and `SelectTrigger` uses `text-base sm:text-sm` (or `sm:text-xs`), so it is 16 px on phones and keeps its small size from `sm` up.
- `src/test/mobileInputFontGuard.test.ts` runs `scanSmallControlFonts` from `scripts/mobileInputFont.ts` over `src/**/*.tsx`, excluding tests. It uses the TypeScript compiler API and fails when one of those elements has `text-xs` or `text-sm` and no unprefixed `text-base` or larger size that wins over it.
- The scan follows same-file `const` class strings, `cn()` and `clsx()` calls, conditionals, `&&`, `||` and arrays. It also treats `!text-sm` and `text-sm/6` as small sizes; this went beyond the plan, because those forms would otherwise pass.
- Classes that come from props or imports can't be seen by the guard.

## Alternatives considered

- `maximum-scale=1` or `user-scalable=no` in the viewport meta: stops the zoom but breaks pinch-zoom accessibility. Rejected.
- A global CSS rule forcing 16 px on form controls: hides the size from the component and fights utility classes.

## Consequences

- A new small control in `src` fails the test until it gets `text-base`, so the fix doesn't rot.
- Controls are 16 px on phones and look larger there than before.
- The guard is static: a size passed in through props or an imported constant is not checked.
