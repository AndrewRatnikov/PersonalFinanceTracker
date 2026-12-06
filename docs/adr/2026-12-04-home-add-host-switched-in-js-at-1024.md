# Home switches only its add host and its totals/feed variants in JS at 1024 px; everything else stays one tree

- **Status:** Superseded by [2026-12-05-home-one-add-card-on-both-layouts](2026-12-05-home-one-add-card-on-both-layouts.md)
- **Date:** 2026-12-04
- **Source:** orchestrator run `run_20261204_193631` (Home: add first; PRD review finding settled by the product stage)
- **Code:** `src/lib/useWideLayout.ts`, `src/routes/index.tsx`, `src/components/index/AddEntryBar.tsx`, `src/components/index/AddEntryCard.tsx`

## Context

Home now has two different add hosts: a fixed bottom bar with a bottom sheet on phones, and an always-open card in the left column on desktop. CSS cannot place one instance in both roles. Showing both with `lg:hidden` / `hidden lg:block` would mount the form twice (duplicate ids, two sets of state). [2026-11-01-desktop-layouts-keep-dom-order-lg-grid-placement](2026-11-01-desktop-layouts-keep-dom-order-lg-grid-placement.md) keeps the phone DOM order and lists a `useIsDesktop` JS switch at `lg` as a rejected alternative. That ADR stays in force for everything but this host; it is narrowed here, not replaced.

## Decision

- `useWideLayout()` (`src/lib/useWideLayout.ts`) reads `(min-width: 1024px)` through `useSyncExternalStore`. It returns `null` on the server and when `window.matchMedia` is missing, otherwise `matches`. The existing 768 px `useIsDesktop` is untouched.
- The route mounts `AddEntryBar` (phone) or `AddEntryCard` (desktop), and the `phone` / `desktop` variants of `HomeTotals` and `HomeFeed`, only once the value is not `null`. Before that, neither add host is rendered.
- `AttentionRow`, totals and feed are one shared tree in phone DOM order. On desktop the route places them with `lg:col-start-*` / `lg:row-start-*` (add card left, attention row, totals and recent activity right).
- Crossing 1024 px unmounts the sheet: its typed content is discarded and the desktop form starts empty.

## Alternatives considered

- CSS-only show/hide: mounts the add form twice.
- Two whole layout trees switched in JS: breaks the Page layout rule and the DOM-order ADR for the shared parts.

## Consequences

- The add form is in the DOM exactly once, and the shared parts keep the DOM-order guarantee.
- Tests that need either host must mock `matchMedia`; jsdom without it renders neither.
- Home now has a second breakpoint source (1024 px JS) next to the 768 px `useIsDesktop`; the two must not be mixed up.
- Any further layout-specific component on Home should follow this pattern: JS switch only where the components differ.
