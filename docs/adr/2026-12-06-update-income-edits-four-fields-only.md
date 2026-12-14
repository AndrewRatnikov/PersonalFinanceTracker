# Editing income changes only amount, currency, category and description

- **Status:** Superseded by [2026-12-14-income-edits-can-change-the-date](2026-12-14-income-edits-can-change-the-date.md)
- **Date:** 2026-12-06
- **Source:** orchestrator run `run_20261206_090258` (Income edit through the drawer; the user chose editing and keeping all add-time features, the field limits follow the PRD)
- **Code:** `src/lib/db/income.ts`, `src/lib/domain.ts`, `src/lib/db/personal.ts`, `src/lib/db/handles.ts`, `src/lib/localDb.ts`

## Context

Income could be added, moved and deleted but never edited, so there was no data operation for it. Income entries have no date field in the UI (new ones are dated now), and Received by is chosen only when adding. `UpdateExpenseInput` also lets the date and payer change.

## Decision

`updateIncome(id, patch: UpdateIncomeInput)` takes `amount?`, `currency?`, `categoryId?` and `description?` (`''` clears it, stored as `null`). It is implemented as `updateIncomeIn` in `src/lib/db/income.ts`, exposed as the personal wrapper, `SpaceDb.updateIncome` and the `localDb` barrel, as `updateExpense` is.

- `createdAt`, `recurringId`, `occurrenceDate`, `createdBy` and `paidBy` are kept; the legacy `source` is dropped; `updatedAt` is now; `updatedBy` is the current member in a Family space.
- The conversion is kept while amount and currency are unchanged. Otherwise it is recomputed with `conversionOnSave` (identity in the main currency, else pending). `manualRate` is kept while the currency is unchanged.
- A missing or deleted id, or a `categoryId` that is not a live income category, throws and writes nothing. The category list is read only when `patch.categoryId` is given. A read-only Family copy throws `SpaceReadOnlyError`.
- The record gets a new `rev` and `meta:sync` advances in the same write.

## Alternatives considered

- **Mirror `UpdateExpenseInput` fully (editable date and payer).** The PRD rules out a date on income and makes Received by add-only. Rejected.

## Consequences

An edit never moves an entry between months or reassigns who received it. To fix those, delete and re-add, or move it to another space. Keeping the stored conversion when the money is unchanged follows [2026-10-15-main-currency-stored-nbu-conversion](2026-10-15-main-currency-stored-nbu-conversion.md). If date editing is wanted later, `UpdateIncomeInput` and the drawer both need a new field.
