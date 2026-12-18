# Income is merged into the Transactions page, with one URL contract and `/income` as a redirect

- **Status:** Accepted
- **Date:** 2026-12-17
- **Source:** orchestrator run `run_20261217_203241` (merge the Income page into the Transactions page)
- **Code:** `src/routes/transactions.tsx`, `src/routes/income.tsx`, `src/lib/expenseDraft.ts`, `src/lib/incomeDraft.ts`, `src/lib/transactionsList.ts`, `src/lib/spaces/useMoveRecords.ts`, `src/components/transactions/EntriesTable.tsx`
- **Supersedes:** [2026-12-06-income-drawer-driven-by-url-params](2026-12-06-income-drawer-driven-by-url-params.md)

## Context

"Transactions" reads as all money movements, but `/transactions` listed only expenses and Income was a separate page. Home's feed mixes both kinds, yet its "All transactions" link opened the expenses-only page. `src/routes/transactions.tsx` and `src/routes/income.tsx` were near-duplicates (about 500 and 440 lines), each with its own add/edit URL handling, filters, bulk bar and table.

[2026-12-06-income-drawer-driven-by-url-params](2026-12-06-income-drawer-driven-by-url-params.md) had rejected widening `validateTransactionsSearch` for income, to avoid coupling the two routes. With one page, that coupling is the point.

## Decision

`/transactions` is the one page for expenses and income. The drawers, the data layer and the Analytics figures are unchanged.

**URL contract** (`TransactionsSearch` in `src/lib/expenseDraft.ts`):
- `add` is `'expense' | 'income'`. `space` is kept with either value. The prefill params (`category`, `amount`, `currency`, `description`) are kept only with `add=expense`.
- `edit=<id>` opens an expense. `edit=<id>&kind=income` opens an income entry. `kind` alone, or any other value, is dropped. Existing expense edit links parse as before.
- `type=expense|income` is the list type filter; absent means All. It may stand alone or combine with `from`/`to`/`category`. It is dropped when `add` or `edit` is present.
- The `category` list filter keeps its rule (valid only with a valid `from`/`to` pair).

**The validator stays pure.** `validateTransactionsSearch` never sees category lists, so it cannot know a category's kind. The page checks that once both category lists have loaded. It removes an unknown category id, or one whose kind conflicts with `type`, with `replace`. When `type` is absent, the list uses the category's own kind (`effectiveType`).

**The page** merges both lists with `mergeEntries` (`src/lib/transactionsList.ts`): newest first by `createdAt`, ties expense before income, then id ascending. It filters in the order type, URL range/category, category dropdown, member filter, then paginates. One `EntriesTable` renders both kinds; row keys and test ids carry the kind.

**`/income` is a redirect.** `src/routes/income.tsx` has only `validateSearch: validateIncomeSearch` and a `beforeLoad` that throws a `redirect` to `/transactions` with `replace: true`, like `/profile`. `incomeRedirectSearch` picks the target: a valid `edit` wins (`{ edit, kind: 'income' }`), then `add=income` (+ `space`), else `{ type: 'income' }`. `/income` stays in `DATA_ROUTES` and in `routeTree.gen.ts`, so with no vault the root `beforeLoad` still sends the user to `/`.

**Mixed bulk move (Family).** The selection holds `${kind}:${id}` keys. One `MoveConfirmDialog` shows the combined count. The page then calls `useMoveRecords().moveGroups`, a new method that runs one `moveRecords` call per kind present (expense, then income), stops at the first failure, and shows one toast (`move.done`, `move.failed` or `move.partialFailed`). If the first call fails, the whole selection stays. If the expense call succeeds and the income call fails, only the unmoved income keys stay selected. `move(type, ids)` and its callers are unchanged.

**Add menu.** With type All, `transactions-add-btn` and the FAB open a small hand-rolled menu (`transactions-add-menu`: Expense / Income). With a single type they open that drawer directly. `src/components/ui` has no DropdownMenu or Popover, and the task forbade adding a primitive.

## Alternatives considered

- **Keep two pages and add a type filter to Transactions.** Keeps two add/edit paths and two near-identical route files. Rejected.
- **Delete the `/income` route.** Breaks bookmarks, old edit links and the `/income` entry in the route tree. A `beforeLoad` redirect costs no network.
- **Category data in the validator, or a kind prefix on category ids.** Makes a pure synchronous `validateSearch` async or data-dependent, and changes the URL format of existing Analytics links. Rejected for the page-side check.
- **A `quiet` flag on `useMoveRecords.move`, or one `moveRecords` call taking several types.** The first would make the page rebuild toast and error text the hook owns. The second is a data-layer change, out of scope.
- **A shadcn `dropdown-menu`, or two always-visible add buttons.** A new primitive was out of scope. Two buttons double the FAB on phones.

## Consequences

- One add/edit path, one filter set and one bulk bar. Analytics "See all" links for income now point at `/transactions?type=income&from&to(&category)`, and the Header has no Income item.
- A mixed move is not atomic. The two writes are separate `setMany`s, so a failure on the income call leaves the expenses already moved. The partial toast and the reduced selection make that visible. Making it atomic needs a data-layer change.
- Category-kind cleanup runs in the page, so a bad `type`/`category` pair is briefly in the URL before the effect rewrites it, and a validator unit test cannot cover it.
- The add menu is hand-rolled (Escape, an outside pointerdown, picking an item, a type change or a space switch close it). If a DropdownMenu primitive is added later, replace it.
- When a query fails, expense add stays enabled and income add is disabled, which keeps each old page's rule.
- Revisit if a third entry kind is added: `kind` and `type` are both two-valued.
