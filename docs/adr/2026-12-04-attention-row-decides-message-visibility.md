# The attention row decides each message's visibility; banners only report onHide

- **Status:** Accepted
- **Date:** 2026-12-04
- **Source:** orchestrator run `run_20261204_193631` (Home: add first; Architect decision)
- **Code:** `src/components/index/AttentionRow.tsx`, `src/lib/attention.ts`, `src/components/InstallHintCard.tsx`, `src/components/index/BackupReminderBanner.tsx`

## Context

Home folds six kinds of message into one expandable row whose collapsed text shows a count. The count must equal the number of items before the row is opened, so visibility has to be known above the banners, which used to each decide for themselves.

## Decision

- `AttentionRow` reads the shared queries itself (`APP_SETTINGS_QUERY_KEY`, `BACKUP_REMINDER_QUERY_KEY`, and `shouldShowInstallHint()` read once into state). It receives due occurrences, budget watch and the pending count as props.
- The pure `buildAttentionItems` orders the items and gives each a stable key; the count is `items.length`. With 0 items the row renders `null`.
- The row starts collapsed on every mount and its state is not persisted.
- `InstallHintCard` and `BackupReminderBanner` get an optional `onHide`. The row keeps a local `hidden` set so an item disappears at once after Dismiss, Later or a saved backup, before its query refetches. Banners keep their copy, actions and test ids.

## Alternatives considered

- Each banner returns null and the row counts rendered children: racy and hard to test.
- A context the banners register into: more machinery for no gain.

## Consequences

- The count and the list cannot disagree; ordering is unit-tested in one pure function.
- A new message kind must be added to `buildAttentionItems` and to the row's renderer, not just rendered somewhere on Home.
- The shared query keys are deduplicated by React Query, so no extra requests.
