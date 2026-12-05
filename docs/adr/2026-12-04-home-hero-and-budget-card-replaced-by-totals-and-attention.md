# Home drops the summary hero and budget card; it shows Today and This month, and budgets surface only as attention items

- **Status:** Accepted
- **Date:** 2026-12-04
- **Source:** orchestrator run `run_20261204_193631` (Home: add first; the user chose Option B in the design doc)
- **Code:** `src/routes/index.tsx`, `src/components/index/HomeTotals.tsx`, `src/components/index/AttentionRow.tsx`, `src/lib/attention.ts`, `src/lib/homeFeed.ts`
- **Supersedes:** [2026-10-05-no-budget-dashboard-layout](2026-10-05-no-budget-dashboard-layout.md), `docs/design/2026-12-04_home-add-first.md` (implemented as written)

## Context

Home stacked banners, a summary hero (Left to spend, per day, Income / Expenses / Net), budget cards, recurring cards, an inline Quick Add and large recent cards, so the add form sat below the fold. The earlier ADR kept the Income / Expenses / Net hero and `BudgetSummaryCard` so each month figure appeared once. The design doc for this run puts adding first and removes them.

## Decision

- Home shows compact totals only: `HomeTotals` with "Today" (`spentToday` in `src/lib/homeFeed.ts`: live expenses whose `createdAt` is on today's local day) and "This month" (`summary.monthExpenses`). Income and entries pending a rate are excluded.
- Budgets with status `warning` or `over` appear as items in the single `AttentionRow`, built by `buildAttentionItems` (`src/lib/attention.ts`) in a fixed order: install hint, recovery key, backup reminder, due recurring, budgets, conversion pending. The count shown is the item count.
- `DashboardSummarySection`, `BudgetSummaryCard`, `MemberSummaryCard`, `SpeedEntryForm`, `RecentActivityList` and `RecurringDashboardSection` were deleted with their tests. `DashboardStats` stays, because `/analytics` renders it.
- The Upcoming recurring list leaves Home (due occurrences move into the attention row). The route queries `recurring` and income categories with its other queries, so a failure shows the page's one `QueryErrorState`.
- The "budgets in another currency" note left Home with the hero; Analytics still shows it.

## Alternatives considered

- Keep the hero (ADR 2026-10-05) above the add form: contradicts the goal of adding first.
- Move Budget watch to another page: out of scope.

## Consequences

- Income, Net and Left to spend are no longer on Home; their test ids are gone.
- Only budgets at warning or over are visible on Home, and `budgetWatch` still keeps at most 5 budgets.
- Revisit if users miss the month income/net figures on the main screen.
