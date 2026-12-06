# The focused field and Save are kept above the keyboard with visualViewport and a computed window scroll

- **Status:** Accepted
- **Date:** 2026-12-05
- **Source:** orchestrator run `run_20261205_210750` (Home inline add card, brief `docs/design/2026-12-05_home-inline-add.md`; method left to the Architect)
- **Code:** `src/lib/keyboardScroll.ts`, `src/lib/useKeyboardInset.ts`, `src/components/index/AddEntryForm.tsx`

## Context

On the phone card the on-screen keyboard can cover the focused field or Save. The page is not resized by the keyboard on iOS.

## Decision

- `useScrollAboveKeyboard(field, saveRef)` reuses `useKeyboardInset` (visualViewport). When a field is focused and a keyboard is open, it calls `window.scrollBy` by `keyboardScrollDelta(field, save, visible)`.
- `keyboardScrollDelta` is pure. It aims at the span covering field and Save with a 12 px margin (`KEYBOARD_SCROLL_MARGIN`). If that span does not fit, the focused field wins. It returns 0 when nothing needs to move.
- `visibleSpanOf` returns `null` without a keyboard. Without `visualViewport` (jsdom, SSR) nothing happens.
- `AddEntryForm` enables it on the phone variant for the Amount and description inputs only.

## Alternatives considered

- `scrollIntoView` on the field: cannot keep Save in view.
- `interactive-widget=resizes-content` viewport meta: not supported by iOS Safari and affects every page.
- CSS `scroll-padding-bottom` with a guessed keyboard height.

## Consequences

- The maths is unit-tested; only the device behaviour is manual.
- If the page below the card is too short to scroll, Save may stay hidden; the field still wins.
