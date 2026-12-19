# On phones the space chip shrinks before the title, and the wordmark is hidden below 400 px

- **Status:** Accepted
- **Date:** 2026-12-18
- **Source:** orchestrator run `run_20261218_230023` (fix mobile layout; the shrink order came from the PRD review, criterion 1)
- **Code:** `src/components/Header.tsx`, `src/components/space/SpaceSwitcher.tsx`, `src/components/SyncIndicator.tsx`, `src/lib/useIsPhone.ts`

## Context

With accounts, sync and a Family space on, the unlocked header was one non-wrapping row wider than a 320 to 414 px screen. The sync icon and the Lock button ended up off-screen, and the whole page scrolled sideways. The row holds the menu button, the "MinimaSpend" title (which never shrank), the space chip, `SyncIndicator`, `SpaceSyncState` and the Lock button. Something has to give, and the task didn't say what.

## Decision

- The actions group (`data-testid="header-actions"`) is `ml-auto flex min-w-0 flex-1 justify-end`. The space chip is its only shrinkable child: `min-w-0 shrink`, `max-w-[7rem]` on phones, label `truncate`. The menu button, both status icons and the Lock button are `shrink-0`.
- Below 400 px the title shows only `BrandIcon`. The text stays in the DOM as `sr-only min-[400px]:not-sr-only`, so the link keeps its accessible name. From 400 px it is `truncate` inside a `min-w-0 shrink` h1.
- The chip is 36 px tall on phones with a 44 px tap area from an `after:` pseudo-element. From `sm` it returns to `h-11`.
- `SyncIndicator` renders nothing when the displayed status is `synced` and the width is below `sm`. It still renders `syncing`, `offline` and `problem`. The width comes from a `useIsPhone` hook (`useSyncExternalStore` on `(min-width: 640px)`), which is `false` when `matchMedia` is missing, so an unknown width never hides the icon.
- `SpaceSyncState` stays visible on phones and does not shrink.
- The landing (locked) header is unchanged.

## Alternatives considered

- Shrink or truncate both the title and the chip: the wordmark would be cut ("Mini…") as well. Rejected.
- Hide the chip or a status icon on phones: both status icons must stay reachable, and Lock must always be reachable. The Family name is also shown in the banner under the header, so a truncated chip loses little.
- Hide the synced icon with CSS (`hidden sm:inline-flex`): the task asked for nothing to be rendered, and a hook follows the existing `useIsDesktop` pattern.

## Consequences

- Lock and the sync warnings are always inside the screen. A long Family name is cut to about 7rem on phones.
- A phone user with a healthy sync sees no sync icon at all.
- Below 400 px the visible brand is the icon alone.
- Anything added to the header actions on phones must be `shrink-0` or will compete with the chip. This refines the shared width in [2026-11-01-one-page-width-shared-with-the-header](2026-11-01-one-page-width-shared-with-the-header.md) and doesn't replace it.
