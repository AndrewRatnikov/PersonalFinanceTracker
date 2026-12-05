# Analytics computes every figure in memory from the shared expenses, income and budgets queries

- **Status:** Accepted
- **Date:** 2026-12-05
- **Source:** orchestrator run `run_20261205_155717` (analytics redesign)
- **Code:** `src/lib/analyticsModel.ts`, `src/lib/analyticsPeriod.ts`, `src/routes/analytics.tsx`, `src/lib/localAnalytics.ts`
- **Supersedes:** `docs/design/2026-12-05_analytics-redesign.md` §Components and §API (the two `computeRangeAnalytics` calls)

## Context

The redesigned `/analytics` shows the period, the previous period, a 12-month income-vs-spending chart, a 6-month budget history, a pace line, the largest expenses, a per-member breakdown and a category detail. The design proposed calling `computeRangeAnalytics` for the period and again for the previous period. That function drops uncategorised expenses from its totals (so there would be no "Other" row), counts pending entries per member, and re-reads storage for every period or member change. The monthly chart, budget history, first-entry month, pace, largest expenses and detail need all entries anyway.

## Decision

The page reads three existing space queries: `expenses` (`db.getAllExpenses`, shared with `/transactions`), `income` (`db.getAllIncome`) and `budgets` (`db.getAllBudgets`). Two pure modules compute everything from those arrays with `useMemo`: `analyticsPeriod.ts` (period rules, previous period, labels) and `analyticsModel.ts` (figures). `today` is passed in, so the modules are deterministic. A "counted" entry is live, has a main-currency amount that is finite and > 0, and matches the member filter. Pending entries (no main-currency amount) are counted for the whole space and shown through `ConversionPendingNote`. Period and member changes only recompute: no refetch, no loading state. `computeRangeAnalytics` stays in `src/lib/localAnalytics.ts` but no page calls it.

## Alternatives considered

- Two `computeRangeAnalytics` calls plus extra reads, as the design suggested. Rejected for the reasons above, and because it would still need the full entry list for most cards.

## Consequences

- One definition of "counted" for every card; uncategorised spending appears as an Other row.
- Every analytics view decrypts all expense chunks, as `/transactions` already does under the same query key. Fine for personal data sizes; reading only from the earliest needed month is a possible later optimisation.
- `computeRangeAnalytics` and `analyticsUtils.ts` are now unused by pages (tests still cover them) and can be removed in a follow-up.
