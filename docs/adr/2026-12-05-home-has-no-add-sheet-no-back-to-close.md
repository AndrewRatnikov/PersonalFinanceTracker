# Home has no add sheet, so back-to-close no longer applies there

- **Status:** Accepted
- **Date:** 2026-12-05
- **Source:** orchestrator run `run_20261205_210750` (Home inline add card, brief `docs/design/2026-12-05_home-inline-add.md`; PRD criterion 20)
- **Code:** `src/routes/index.tsx`, `src/lib/useCloseOnBack.ts`, `src/components/analytics/CategoryDetail.tsx`
- **Supersedes:** [2026-12-04-home-add-sheet-closes-on-back-via-same-url-history-entry](2026-12-04-home-add-sheet-closes-on-back-via-same-url-history-entry.md)

## Context

The sheet opened from a tap and focused its field afterwards, which iOS ignores, so the keyboard did not rise. The history-entry back handling existed only to dismiss that sheet.

## Decision

- The route's sheet state, `AddEntryBar` and the Home use of `useCloseOnBack` are removed. Adding from Home never opens a sheet or dialog.
- `useCloseOnBack` stays, and `CategoryDetail` still uses it.
- Home's own `AddEntryForm` (not `ExpenseDrawer`) and the Radix-Popover `CategoryListbox` are unchanged.

## Alternatives considered

- Keep the sheet as a second way in: the brief forbids any sheet or dialog for adding from Home.

## Consequences

- The system back gesture on Home leaves Home, as on any page. There is no history marker entry to go wrong.
- The same-URL history entry pattern is now used only by `CategoryDetail`.
