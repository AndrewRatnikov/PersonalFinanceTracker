# The Recurring drawer is a third separate Sheet component with its own copy of the drawer shell

- **Status:** Accepted
- **Date:** 2026-12-06
- **Source:** orchestrator run `run_20261206_121726` (restyle the Recurring page like Transactions; the design doc forbids changing the other two drawers)
- **Code:** `src/components/recurring/RecurringDrawer.tsx`, `src/components/income/IncomeDrawer.tsx`

## Context

[2026-12-06-income-drawer-separate-from-expense-drawer](2026-12-06-income-drawer-separate-from-expense-drawer.md) copied the `ExpenseDrawer` shell for Income and said that a third drawer should trigger extracting a shared shell. This run adds the third drawer, for adding and editing recurring items. The task says `ExpenseDrawer`, `IncomeDrawer` and the Transactions and Income pages must not change, so an extraction cannot happen here.

## Decision

`RecurringDrawer` is a new component that holds the whole recurring form (kind switch, amount, currency, category, description, schedule fields, Paid by, backfill in add mode). It copies the `Sheet` shell of `IncomeDrawer` (bottom sheet below `sm`, right sheet from `sm`, sticky footer) including a private `useIsSm` hook. `RecurringForm.tsx`, its test and `RecurringRow.tsx` are deleted; the form's state and validation logic moved into the drawer.

## Alternatives considered

- **Keep `RecurringForm` as the drawer body** with `isPending`, `readOnly` and footer slots. Its card and form shell, inline buttons and native selects would all change anyway, and the footer must sit in the Sheet's sticky area outside the scrolling body. Rejected.
- **Extract a shared drawer shell now.** Would edit `ExpenseDrawer` and `IncomeDrawer`, which this run must not touch. Deferred.

## Consequences

About 40 lines of shell, and the `useIsSm` hook, now exist in three drawers; a visual change to the shell must be made in all three. The follow-up named in the Income ADR is still open and now has three copies to merge, in a run that is allowed to touch all of them.
