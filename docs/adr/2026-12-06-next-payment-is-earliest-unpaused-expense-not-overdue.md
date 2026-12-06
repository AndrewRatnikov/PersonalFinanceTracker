# The "next payment" is the earliest unpaused expense due today or later; overdue shows a destructive date, and only Ask items get "Due"

- **Status:** Accepted
- **Date:** 2026-12-06
- **Source:** orchestrator run `run_20261206_121726` (Recurring page next-payment summary; rules settled in the PRD review)
- **Code:** `src/lib/recurringList.ts`, `src/components/recurring/RecurringSummary.tsx`, `src/components/recurring/RecurringTable.tsx`, `src/routes/recurring.tsx`

## Context

The new Recurring summary names the next payment, and the table marks it with a "Next" badge. The spec did not say whether overdue items count, whether income counts, or what "Due" means on a row. Items overdue are possible because an Ask item stays unhandled until the user confirms it.

## Decision

The rules are pure functions in `src/lib/recurringList.ts`, used by the route and components.

- `pickNextPayment(items, today)` considers only `kind === 'expense'`, not paused items, with `nextUnhandledOccurrence` on or after `today`. The earliest date wins; a tie goes to the item first in the given list (the Active tab order). `routes/recurring.tsx` passes the Active list.
- `recurringStatus`: Ended means no next unhandled occurrence (paused or not); otherwise Paused if `paused`, otherwise Active.
- `isOverdue`: the next unhandled occurrence is before `today`. An overdue Active row shows its date in the destructive colour; Paused rows never get overdue styling. Only items with `mode === 'ask'` add the "Due" badge.
- Active and Paused tabs sort by next date then name; Ended sorts by name.

## Alternatives considered

- **Count overdue items as "next".** It would name a payment that is already past rather than what is charged next. Rejected.
- **"Due" on every overdue item.** "Due" means awaiting the user's confirmation, as on Home's attention row, which only Ask items do. Rejected.
- **Special-case the Paused tab sort.** No value; the same date-then-name sort is used.

## Consequences

"Next payment" ignores income and overdue Ask items, so an overdue item can exist while the summary shows a later date. Other pages that show a "next" payment should call `pickNextPayment` rather than re-derive the rule. Changing what counts as next only needs a change in that function.
