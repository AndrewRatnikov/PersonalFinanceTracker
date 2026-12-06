# Home has one add host, AddEntryCard, on both layouts; only its fields switch

- **Status:** Accepted
- **Date:** 2026-12-05
- **Source:** orchestrator run `run_20261205_210750` (Home inline add card, brief `docs/design/2026-12-05_home-inline-add.md`; layout-switch Option A chosen 2026-12-05)
- **Code:** `src/components/index/AddEntryCard.tsx`, `src/components/index/AddEntryForm.tsx`, `src/routes/index.tsx`
- **Supersedes:** [2026-12-04-home-add-host-switched-in-js-at-1024](2026-12-04-home-add-host-switched-in-js-at-1024.md)

## Context

Home had two add hosts: a bottom bar with a sheet on phones and an always-open card on desktop, switched in JS at 1024 px. The brief wants the phone to start typing in one tap, which the sheet blocked, so the bar and sheet go. The same card then serves both layouts.

## Decision

- `AddEntryCard` takes a required `layout: AddEntryLayout` (`'phone' | 'desktop'`) and passes it to `AddEntryForm` as `variant`. The phone form keeps the old sheet fields (collapsed description, Date row) and a `CurrencyPill` inside the Amount frame; desktop keeps the card fields and `CurrencyPicker`.
- `src/routes/index.tsx` mounts the card once, first child of `dashboard-grid`, when `useWideLayout()` is not `null`. Its key is `add-card-${spaceId}-${wide ? 'desktop' : 'phone'}`, so crossing 1024 px remounts it empty.
- `AddEntryBar` and its test are deleted. No field autofocuses on mount.
- After a successful save the card clears amount and description and drops a description-suggested currency; kind, category, tapped currency and date stay. On phone it also collapses the description and blurs the form.
- In family read-only every field and Save is disabled.

## Alternatives considered

- Keep separate phone and desktop hosts: two components for one form, and the brief removes the bar.
- Switch the fields with CSS only (`lg:hidden`): duplicates inputs and test ids, and the layouts differ in behaviour, not just style.

## Consequences

- One form implementation; the JS switch now only chooses which fields show.
- A resize across 1024 px discards typed input.
- Tests need `matchMedia` mocked, as before.
- The 1024 px JS switch for the totals and feed variants is unchanged.
