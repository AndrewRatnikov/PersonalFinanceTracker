# The Income drawer is driven by `?add=income`, `?edit=<id>` and `space` URL params

- **Status:** Superseded by [2026-12-17-income-merged-into-the-transactions-page](2026-12-17-income-merged-into-the-transactions-page.md)
- **Date:** 2026-12-06
- **Source:** orchestrator run `run_20261206_090258` (make the Income page the same as Transactions; extends the Transactions pattern)
- **Code:** `src/lib/incomeDraft.ts`, `src/routes/income.tsx`

## Context

[2026-10-20-expense-drawer-driven-by-url-params](2026-10-20-expense-drawer-driven-by-url-params.md) put the Transactions drawer in the URL so Back closes it, links can open it, and it survives the lock screen (data routes stay unmounted while locked). The user asked for Income to work the same way. Income has no prefill and no URL list filters.

## Decision

`validateIncomeSearch` in `src/lib/incomeDraft.ts` is the `/income` route's `validateSearch`:

- A valid `edit` (`/^[A-Za-z0-9_-]{1,100}$/`, the Transactions id rule) wins and is returned alone.
- Otherwise `add=income` is kept, plus `space` only when it is exactly `personal` or `family`.
- Everything else (`add=expense`, `from`, `to`, `category`, `amount`, ...) gives `{}`.

The page follows the Transactions behaviour. Opening pushes history; closing navigates to empty search with `replace: true`. An unknown `edit` id toasts "Income entry not found" once the list has loaded, once per id, and drops the param; closing a drawer marks its edit id as judged. With a Family space held, the other space is checked first and the page switches to it if it has the entry. `?space=` with a Family held switches to that space, then the param is dropped.

## Alternatives considered

- **Local React state.** Back would not close the drawer and links could not open it. Rejected.
- **Widening `validateTransactionsSearch` / `expenseDraft.ts`.** Couples the two routes and touches Transactions. Rejected.

## Consequences

Back-to-close, deep links and open-after-unlock work on Income with no extra code. The category filter is not in the URL, so an Income filter cannot be linked. If one is added later, it needs new params in `validateIncomeSearch`.
