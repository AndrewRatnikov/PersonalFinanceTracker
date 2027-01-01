# Architecture Decision Records

Architecture Decision Records for MinimaSpend: one file per decision, named `YYYY-MM-DD-slug.md` after the date it was made.

The nine ADRs below were **backfilled on 2026-10-11** from the AI Orchestrator's run records (plans, PRDs and their "CONTRACT_GAP" notes) for runs between 2026-09-29 and 2026-10-10. Each was checked against the code on `orchestrator/run_20261010_185645` (`56de15c`).

What the system does is already documented in [`docs/free-tier-spec.md`](../free-tier-spec.md) and [`CLAUDE.md`](../../CLAUDE.md). These ADRs add what those files mostly leave out: **why** a choice was made, what was rejected, and where the implementation went beyond or corrected the spec.

| Date | Decision | Status |
|---|---|---|
| [2026-09-29](2026-09-29-cross-month-expense-move-order.md) | Moving an expense to another month writes the new chunk before removing it from the old one | Superseded by [2026-10-22](2026-10-22-sync-ready-local-data.md) |
| [2026-09-30](2026-09-30-one-currency-at-a-time-no-conversion.md) | Totals are computed in one currency at a time; other currencies are listed, not converted | Superseded by [2026-10-15](2026-10-15-main-currency-stored-nbu-conversion.md) |
| [2026-10-05](2026-10-05-no-budget-dashboard-layout.md) | Without a budget, the month figures live in the dashboard hero, and `BudgetSummaryCard` only appears once a budget is set | Superseded by [2026-12-04](2026-12-04-home-hero-and-budget-card-replaced-by-totals-and-attention.md) |
| [2026-10-07](2026-10-07-decrypt-errors-from-queries-and-mutations.md) | A decrypt error from any query *or* mutation opens the Data problem screen and is never retried | Accepted |
| [2026-10-07](2026-10-07-recovery-key-confirmation.md) | The vault is usable before the recovery key is saved; an unconfirmed key is tracked and confirmed with a full random group | Accepted |
| [2026-10-08](2026-10-08-backup-restore-rules.md) | A backup restore is one transaction, with explicit replace and merge rules | Superseded by [2026-10-28](2026-10-28-spaces-personal-plus-family-space-key-identity.md) |
| [2026-10-08](2026-10-08-offline-navigations-fall-back-to-spa-shell.md) | Offline navigations fall back to a precached SPA shell; nothing in the service worker expires | Accepted |
| [2026-10-08](2026-10-08-remove-data-clears-store-then-reloads.md) | "Remove data from this device" clears the store first, then deletes the database and reloads | Accepted |
| [2026-10-10](2026-10-10-auto-lock-is-per-tab.md) | Auto-lock locks only its own tab; a manual lock locks every tab | Accepted |
| [2026-10-14](2026-10-14-recurring-generation-per-item-idempotent.md) | Recurring transactions are generated client-side, one atomic write per item, keyed by recurringId + occurrenceDate | Accepted |
| [2026-10-15](2026-10-15-main-currency-stored-nbu-conversion.md) | Main currency with stored per-entry conversion (NBU) | Accepted |
| [2026-10-20](2026-10-20-expense-drawer-driven-by-url-params.md) | Expense add/edit in one drawer driven by URL params | Accepted |
| [2026-10-20](2026-10-20-category-default-currency-stored-on-category.md) | A category's default currency is an optional field on the category record | Accepted |
| [2026-10-21](2026-10-21-custom-typed-i18n-catalog-cookie-localstorage.md) | Custom typed i18n catalog, language via cookie + localStorage | Accepted |
| [2026-10-22](2026-10-22-sync-ready-local-data.md) | Sync-ready local data: tombstones, local rev, deterministic occurrence ids, synced settings record | Accepted |
| [2026-10-23](2026-10-23-encrypted-sync-server-opaque-keys-plan-permissions.md) | Encrypted sync server: opaque record keys, server-ordered pulls, plan-based permissions with a beta switch | Accepted |
| [2026-10-24](2026-10-24-sync-engine-pull-push-server-wins-ties-linking.md) | Sync engine: pull then push, server-ordered cursors, server wins exact ties, linking flows | Accepted |
| [2026-10-24](2026-10-24-sync-permission-gate-covers-data-movement-only.md) | The sync permission gate covers calls that move data or keys; deleting cloud data and managing devices stay open | Accepted |
| [2026-10-28](2026-10-28-spaces-personal-plus-family-space-key-identity.md) | Spaces: personal plus one Family space, per-space key, member identity keys | Accepted |
| [2026-10-29](2026-10-29-family-space-server-invite-approval-key-rotation.md) | Family space server: invite token without key, owner approval with key wrap, key rotation on removal, owner-plan permissions | Accepted |
| [2026-10-31](2026-10-31-family-sharing-flows-key-bundle-rotation-read-only.md) | Family sharing flows: key bundle with fixed index key, approval with safety code, rotation and re-encryption, read-only after removal | Accepted |
| [2026-10-31](2026-10-31-family-ux-one-active-space-move-as-create-tombstone.md) | Family UX: one active space for the whole app, move as create + tombstone across spaces | Accepted |
| [2026-11-01](2026-11-01-settings-grouped-list-phone-sidebar-desktop.md) | Settings is a grouped list on phones and a sidebar on desktop, driven by `?tab=` | Accepted |
| [2026-11-01](2026-11-01-one-page-width-shared-with-the-header.md) | One page width shared with the header | Accepted |
| [2026-11-01](2026-11-01-desktop-layouts-keep-dom-order-lg-grid-placement.md) | Desktop layouts keep the phone DOM order and place cells with lg-only grid classes | Accepted |
| [2026-11-20](2026-11-20-localdb-split-into-db-modules-behind-barrel.md) | localDb.ts is split into layered `src/lib/db/` modules behind an unchanged barrel that db files never import | Accepted |
| [2026-12-04](2026-12-04-home-add-host-switched-in-js-at-1024.md) | Home switches only its add host and its totals/feed variants in JS at 1024 px; everything else stays one tree | Superseded by [2026-12-05](2026-12-05-home-one-add-card-on-both-layouts.md) |
| [2026-12-04](2026-12-04-home-hero-and-budget-card-replaced-by-totals-and-attention.md) | Home drops the summary hero and budget card; it shows Today and This month, and budgets surface only as attention items | Accepted |
| [2026-12-04](2026-12-04-home-add-sheet-closes-on-back-via-same-url-history-entry.md) | Home adds through its own local sheet; system back closes it through a same-URL history entry | Accepted |
| [2026-12-04](2026-12-04-attention-row-decides-message-visibility.md) | The attention row decides each message's visibility; banners only report onHide | Accepted |
| [2026-12-05](2026-12-05-analytics-figures-computed-in-memory-from-shared-queries.md) | Analytics computes every figure in memory from the shared expenses, income and budgets queries | Accepted |
| [2026-12-05](2026-12-05-analytics-period-lives-in-from-to-url-params.md) | The Analytics period lives only in `from` / `to`; This month is the param-less default | Accepted |
| [2026-12-05](2026-12-05-transactions-url-filter-separate-from-category-dropdown.md) | `/transactions` gets a `from` / `to` / `category` URL filter that stays separate from the category dropdown | Accepted |
| [2026-12-05](2026-12-05-pace-chart-compares-against-whole-previous-unit.md) | The pace chart compares against the whole previous unit; change percentages use the cut previous period | Accepted |
| [2026-12-05](2026-12-05-home-one-add-card-on-both-layouts.md) | Home has one add host, AddEntryCard, on both layouts; only its fields switch | Accepted |
| [2026-12-05](2026-12-05-home-has-no-add-sheet-no-back-to-close.md) | Home has no add sheet, so back-to-close no longer applies there | Accepted |
| [2026-12-05](2026-12-05-phone-keyboard-focus-inside-the-user-gesture.md) | Focus that must raise the phone keyboard runs inside the user's own event handler | Accepted |
| [2026-12-05](2026-12-05-keyboard-scroll-from-visualviewport-and-pure-delta.md) | The focused field and Save are kept above the keyboard with visualViewport and a computed window scroll | Accepted |
| [2026-12-06](2026-12-06-income-drawer-separate-from-expense-drawer.md) | Income adds and edits through its own IncomeDrawer, not a generalised ExpenseDrawer | Accepted |
| [2026-12-06](2026-12-06-income-drawer-driven-by-url-params.md) | The Income drawer is driven by `?add=income`, `?edit=<id>` and `space` URL params | Superseded by [2026-12-17](2026-12-17-income-merged-into-the-transactions-page.md) |
| [2026-12-06](2026-12-06-update-income-edits-four-fields-only.md) | Editing income changes only amount, currency, category and description | Superseded by [2026-12-14](2026-12-14-income-edits-can-change-the-date.md) |
| [2026-12-06](2026-12-06-next-payment-is-earliest-unpaused-expense-not-overdue.md) | The "next payment" is the earliest unpaused expense due today or later; overdue shows a destructive date, and only Ask items get "Due" | Accepted |
| [2026-12-06](2026-12-06-recurring-drawer-driven-by-url-params.md) | The Recurring drawer is driven by `?add=recurring` and `?edit=<id>` only, with no `space` param | Accepted |
| [2026-12-06](2026-12-06-recurring-drawer-third-copy-of-sheet-shell.md) | The Recurring drawer is a third separate Sheet component with its own copy of the drawer shell | Accepted |
| [2026-12-06](2026-12-06-remove-profile-page-settings-account-only-account-screen.md) | Remove the Profile page; Settings → Account is the only account screen | Accepted |
| [2026-12-14](2026-12-14-income-edits-can-change-the-date.md) | Income edits can change the entry date, and a changed date re-converts a foreign-currency entry | Accepted |
| [2026-12-14](2026-12-14-income-drawer-rejects-future-dates-in-the-ui-only.md) | The income drawer rejects future dates, except an untouched date in edit mode; the data layer does not | Accepted |
| [2026-12-17](2026-12-17-income-merged-into-the-transactions-page.md) | Income is merged into the Transactions page, with one URL contract and `/income` as a redirect | Accepted |
| [2026-12-18](2026-12-18-phone-header-chip-shrinks-before-the-wordmark.md) | On phones the space chip shrinks before the title, and the wordmark is hidden below 400 px | Accepted |
| [2026-12-18](2026-12-18-text-controls-16px-on-phones-with-guard-test.md) | Every text-like form control is at least 16 px below `sm`, enforced by a compiler-API guard test | Accepted |
| [2026-12-25](2026-12-25-per-device-passkey-unlock-with-webauthn-prf.md) | Passkey unlock is an optional, per-device third wrap of the DEK under a key derived from WebAuthn PRF output, outside the vault header and behind a flag | Accepted |
| [2026-12-26](2026-12-26-family-approval-bound-to-the-compared-key.md) | Approving a Family join request is bound to the public key whose safety code the owner compared | Accepted |
| [2026-12-26](2026-12-26-unread-cloud-rows-noted-and-asked-for-again.md) | Cloud rows a device can't read are noted in the sync meta and asked for again after each unlock | Accepted |
| [2026-12-31](2026-12-31-own-anonymous-error-reporting-in-supabase.md) | Own anonymous error reporting in Supabase: a fixed allowlist of fields, on by default with a switch | Accepted |
| [2026-12-31](2026-12-31-render-errors-reported-through-oncaughterror.md) | Render errors are reported through React's `onCaughtError` in a custom client entry | Accepted |

## Where else decisions live

- [`docs/free-tier-spec.md`](../free-tier-spec.md): the free tier's product and security decisions. These include "Decisions taken (2026-10-07)", the vault v2 key hierarchy (§4), write serialisation (§5.1), the `.minima` format (§7), CSV (§8) and income categories (§13).
- The 2026-10-05 code review: per-finding outcomes of `run_20261005_215952`. All findings are fixed and the file was removed; read it with `git show d47c694:docs/code-review-2026-10-05.md`.
- `.claude/rules/testing.md`: test-setup decisions (separate `vitest.config.ts`, locale-safe assertions, native `<select>` in testable forms, no jest-dom).

Not written up as ADRs, because the spec or `CLAUDE.md` already covers them: income categories (`run_20261010_185645`, spec §13), the write lock's design (spec §5.1 and `CLAUDE.md`), and the `ENABLE_ACCOUNTS` flag (`CLAUDE.md`).

## Adding a new ADR

The orchestrator writes ADRs for its runs (stage 6d, `orch-adr-writer`). To add one by hand,
copy an existing file. Name it `YYYY-MM-DD-short-slug.md` (the date the decision was made,
lowercase kebab-case slug) and add a row to the table above.

```markdown
# <the decision, stated as a sentence>

- **Status:** Accepted | Superseded by [YYYY-MM-DD-slug](YYYY-MM-DD-slug.md)
- **Date:** YYYY-MM-DD
- **Source:** <run id, PR or discussion>
- **Code:** <main files>

## Context
## Decision
## Alternatives considered
## Consequences
```

Don't edit an accepted ADR's decision. Write a new ADR that supersedes it, and change only
the old one's Status line.
