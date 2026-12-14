# The income drawer rejects future dates, except an untouched date in edit mode; the data layer does not

- **Status:** Accepted
- **Date:** 2026-12-14
- **Source:** orchestrator run `run_20261214_215732` (income drawer date field; settled by the Product agent after the PRD review)
- **Code:** `src/components/income/IncomeDrawer.tsx`, `src/lib/db/income.ts`

## Context

The two existing precedents differ: the phone add form blocks a future date, and the expense drawer only shows a "Future date" hint. Entries that arrive through sync or import can already be dated in the future, and they must stay editable.

## Decision

- The date input has `max` set to today. On save, an empty date, an invalid date or a date after today sets `income-drawer-error-createdAt` (`errors.validation.dateRequired`, `invalidDate`, `futureDate`) and blocks the save.
- The check runs for any non-repeating date in add mode, and in edit mode only when the date changed (`date !== initialDate`). An untouched future date is saved as is.
- `updateIncomeIn` and `addIncome` do not check for future dates. They reject only an invalid `createdAt`.
- With Repeat on in add mode the date is reset to today and disabled, with the hint `drawer.repeatStartsToday`, as in the expense drawer. This keeps `addRepeatingIncome` unchanged and avoids catch-up occurrences.

## Alternatives considered

- Hint-only, like the expense drawer. Income is recorded after it arrives, so a future date is almost always a mistake. Rejected.
- Check inside `updateIncomeIn`. It would break re-saving entries already dated in the future from sync or import. Rejected.

## Consequences

The future-date rule is a UI rule only, so other callers of `updateIncome` can still write a future date. If the rule must hold everywhere, it needs its own check that spares existing future-dated entries.
