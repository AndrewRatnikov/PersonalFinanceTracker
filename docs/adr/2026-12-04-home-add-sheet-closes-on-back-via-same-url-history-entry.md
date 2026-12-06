# Home adds through its own local sheet; system back closes it through a same-URL history entry

- **Status:** Superseded by [2026-12-05-home-has-no-add-sheet-no-back-to-close](2026-12-05-home-has-no-add-sheet-no-back-to-close.md)
- **Date:** 2026-12-04
- **Source:** orchestrator run `run_20261204_193631` (Home: add first; the design doc forbids the sheet state in the URL)
- **Code:** `src/lib/useCloseOnBack.ts`, `src/components/index/AddEntryBar.tsx`, `src/components/index/AddEntryForm.tsx`, `src/components/index/CategoryListbox.tsx`

## Context

Phone users expect the back gesture to dismiss a bottom sheet, but the design doc forbids putting the Home sheet's open state in the URL. [2026-10-20-expense-drawer-driven-by-url-params](2026-10-20-expense-drawer-driven-by-url-params.md) had the dashboard open the shared `ExpenseDrawer`; that no longer holds for Home. The drawer's `/transactions` URL-param behaviour is unchanged, so that ADR is narrowed, not replaced.

## Decision

- Home has its own `AddEntryForm` (sheet and card variants) and does not use `ExpenseDrawer`. Repeat, Paid by and delete are not part of it.
- `useCloseOnBack(open, onClose)` pushes one history entry with the same URL when the sheet opens, merging `SHEET_HISTORY_KEY` into the existing state so TanStack Router's `__TSR_*` keys stay. A `popstate` that leaves a state without the marker calls `onClose`. When the sheet closes any other way and the marker entry is still on top, it calls `history.back()` once.
- The category field is `CategoryListbox`, built on a Radix `Popover`, so Escape with the list open closes only the list and not the sheet.

## Alternatives considered

- URL params such as `/transactions?add=expense`: forbidden by the design doc.
- No back handling: back would leave Home, which the PRD rejects.
- `CloseWatcher`: Chromium-only.
- Reusing `ExpenseDrawer`: different layout and extra features out of scope for the sheet.

## Consequences

- Back closes the sheet and the URL never changes; the sheet's state is lost on reload.
- Behaviour depends on TanStack Router tolerating a same-URL `pushState` and a pop with an unchanged index. A real-device check was left to the manual list; if it misbehaves, drop the marker entry and accept that back leaves Home.
- Any other sheet that wants back-to-close can reuse the hook.
