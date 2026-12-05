# `/transactions` gets a `from` / `to` / `category` URL filter that stays separate from the category dropdown

- **Status:** Accepted
- **Date:** 2026-12-05
- **Source:** orchestrator run `run_20261205_155717` (analytics redesign; settled in the PRD assumptions after the PRD ambiguity review)
- **Code:** `src/lib/expenseDraft.ts`, `src/routes/transactions.tsx`

## Context

Analytics rows link into `/transactions` for a category and period. The `category` search param already pre-fills the add drawer (`?add=expense&category=...`, see [2026-10-20-expense-drawer-driven-by-url-params](2026-10-20-expense-drawer-driven-by-url-params.md)), and the page has a local-state `CategoryFilter` dropdown. It was unclear how these relate, and what the Other row should list.

## Decision

- `validateTransactionsSearch` returns `{ from, to }` only when both are strict ISO dates with `from <= to`, plus `category` when it passes the existing id check; anything else gives `{}`. A valid `edit` still wins alone; with `add=expense`, `category` stays the prefill and `from` / `to` are ignored.
- `transactionsFilter` / `applyTransactionsFilter` filter by local entry date and optional category. The page applies them first, then the dropdown, then the member filter. The dropdown and the URL filter never change each other.
- One chip (`transactions-filter-chip`, "{category} · {range}" or "{range}") with a clear button that navigates to `{}` with `replace`. Lone or invalid params, and a `category` unknown after categories load, are removed with a replace navigation.
- The Other row links without `category`, so it lists every expense in the range.

## Alternatives considered

- Drive the dropdown from the URL: two sources of truth for one control.
- An "uncategorised only" filter for Other: needs a param value nobody defined.

## Consequences

- The drawer's URL contract is unchanged.
- Opening an expense from a filtered list uses `?edit=<id>`, which wins over the filter, so closing the drawer returns to the unfiltered list. Restoring the filter is a possible follow-up.
