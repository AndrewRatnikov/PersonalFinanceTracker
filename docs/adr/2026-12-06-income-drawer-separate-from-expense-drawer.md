# Income adds and edits through its own IncomeDrawer, not a generalised ExpenseDrawer

- **Status:** Accepted
- **Date:** 2026-12-06
- **Source:** orchestrator run `run_20261206_090258` (make the Income page the same as Transactions; the user chose "everything" including editing, the category filter, and keeping all add-form features)
- **Code:** `src/components/income/IncomeDrawer.tsx`, `src/routes/income.tsx`, `src/components/income/IncomeTable.tsx`

## Context

`/income` had a two-column layout with an inline `AddIncomeForm` next to the table, while `/transactions` has a header with filters and an add button, one full-width table card, a mobile FAB and an add/edit `ExpenseDrawer`. The user asked for Income to be the same, covering the add flow, row editing through the drawer and a category filter, and for the add-form features (repeat, description suggestions, per-currency default) to carry over.

`ExpenseDrawer` has a date field, delete, "Save & add another", a recurring note, conversion info and an authorship line, none of which apply to income. It is large and heavily tested, and Transactions was out of scope for this run.

## Decision

A new `IncomeDrawer` in `src/components/income/` uses the same `Sheet` (bottom below `sm`, right from `sm`), controls and footer styling as `ExpenseDrawer`, but holds only the income fields: Amount, Currency, Category chips, Description, and in add mode Received by (Family) and Repeat. It has no date, delete or "Save & add another". The `sm` media-query hook is a private copy.

`AddIncomeForm.tsx` and its three test files are deleted. Income is added through the header button `income-add-btn`, the FAB `income-add-fab`, or a link; a row's edit button opens edit mode. The page reuses `CategoryFilter` and `TransactionsPagination` from `src/components/transactions/` unchanged, with the category held in local state.

## Alternatives considered

- **A `kind: 'expense' | 'income'` prop on `ExpenseDrawer`.** It would need a flag for each excluded feature and would put the Transactions drawer at risk in a run that excludes Transactions. Rejected.
- **Keeping `AddIncomeForm` as a second add path.** Contradicts "same as Transactions". Rejected.
- **An income copy of `CategoryFilter`.** Its props are already plain categories, so a copy would be pure duplication. Rejected.

## Consequences

Transactions is untouched, and the income drawer stays small. Layout code is duplicated between the two drawers, including the media hook, so a visual change to one must be repeated in the other. If a third drawer appears, extract a shared shell. The description-suggestion, currency-default and repeat rules from `AddIncomeForm` now live in `IncomeDrawer`.
