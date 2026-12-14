# Income edits can change the entry date, and a changed date re-converts a foreign-currency entry

- **Status:** Accepted
- **Date:** 2026-12-14
- **Source:** orchestrator run `run_20261214_215732` (bug report: the income drawer has no date field, although the table shows one and it cannot be edited; the Product agent settled the conversion and the edit rule after the PRD review)
- **Code:** `src/lib/db/income.ts`, `src/lib/domain.ts`, `src/components/income/IncomeDrawer.tsx`
- **Supersedes:** [2026-12-06-update-income-edits-four-fields-only](2026-12-06-update-income-edits-four-fields-only.md), `CLAUDE.md` "Adding and editing income" (the old "there is no date" text; updated in this run)

## Context

The income table shows each entry's `createdAt` as its date, but the drawer had no date field, so a user could neither choose a date when adding nor fix it later. The earlier ADR limited `updateIncome` to amount, currency, category and description on the grounds that the PRD ruled out a date on income. The stored conversion's `rateDate` comes from `createdAt`, so a date change affects the NBU rate that belongs to the entry.

## Decision

- `UpdateIncomeInput` gets an optional `createdAt`. `updateIncomeIn` keeps the existing date when it is omitted and throws (writing nothing) when the resulting value is not a valid date.
- The `sameMoney` check in `updateIncomeIn` now includes `createdAt`, as in `updateExpenseIn`. A changed date drops the stored conversion and recomputes it with `conversionOnSave` (identity in the main currency, else pending). A manual rate is still kept while the currency is unchanged.
- `IncomeDrawer` has a native date input (`income-drawer-date`) between Category and Description. Add mode starts at today and saves through `createdAtForDate` (today sends no `createdAt`, so `addIncome` stamps now). Edit mode starts at the entry's local date and sends `createdAt` only when the date changed, built with `buildCreatedAt`, which keeps the entry's original time of day on the new date.
- `paidBy`, `createdBy`, `recurringId` and `occurrenceDate` are still never changed by an edit.

## Alternatives considered

- Keep the four-field rule and add the date only on create. It does not fix the reported "can't edit date". Rejected.
- Allow the date edit but keep the old conversion. The NBU rate would belong to a different day than the entry. Rejected.
- `createdAtForDate` for edits (time of day from now). It returns `undefined` for today, so moving a past entry to today would look like no change. `buildCreatedAt` was chosen.

## Consequences

An edit can now move an entry between months, and a foreign-currency entry gets a new conversion on a date change. Entries with a pending conversion stay pending. Payer is still add-only. The earlier ADR's remark that keeping the stored conversion follows [2026-10-15-main-currency-stored-nbu-conversion](2026-10-15-main-currency-stored-nbu-conversion.md) still holds when amount, currency and date are all unchanged.
