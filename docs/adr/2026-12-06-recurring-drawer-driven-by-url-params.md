# The Recurring drawer is driven by `?add=recurring` and `?edit=<id>` only, with no `space` param

- **Status:** Accepted
- **Date:** 2026-12-06
- **Source:** orchestrator run `run_20261206_121726` (restyle the Recurring page like Transactions; extends the URL-drawer pattern to a third route)
- **Code:** `src/lib/recurringDraft.ts`, `src/routes/recurring.tsx`, `src/components/recurring/RecurringDrawer.tsx`

## Context

The Transactions and Income drawers live in the URL so Back closes them, links open them and they survive the lock screen ([2026-10-20-expense-drawer-driven-by-url-params](2026-10-20-expense-drawer-driven-by-url-params.md), [2026-12-06-income-drawer-driven-by-url-params](2026-12-06-income-drawer-driven-by-url-params.md)). The Recurring page needed the same behaviour. Income also carries a `space` param and looks for an edited id in the other held space; nobody asked for that on Recurring.

## Decision

`validateRecurringSearch` in `src/lib/recurringDraft.ts` returns `{ edit }` when `edit` matches the id rule (`/^[A-Za-z0-9_-]{1,100}$/`; a valid `edit` wins over `add`), `{ add: 'recurring' }` for `add=recurring`, and `{}` otherwise. There is no `space` param. Closing navigates to `{ search: {}, replace: true }`. An unknown `edit` id toasts "Recurring item not found" once the list has loaded and is dropped from the URL; the other space is not searched. The Active / Paused / Ended tab is local state, not a URL param.

## Alternatives considered

- **Copy the Income behaviour** (`space` param, lookup and switch to the other space). Out of scope, and extra machinery nobody asked for.
- **Local drawer state.** Gives no Back-to-close, no deep links and no open-after-unlock.
- **A `?tab=` param for the status tab.** It would have to coexist with the drawer params; the design requires local state, as for the Income category filter.

## Consequences

Recurring behaves like the other two pages for Back, links and unlock. A link to an item in the other space does not switch space; it shows the not-found toast. If cross-space links to recurring items are needed, a `space` param can be added to `validateRecurringSearch` the way Income has it.
