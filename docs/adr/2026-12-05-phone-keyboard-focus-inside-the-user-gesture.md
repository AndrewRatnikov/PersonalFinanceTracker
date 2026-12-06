# Focus that must raise the phone keyboard runs inside the user's own event handler

- **Status:** Accepted
- **Date:** 2026-12-05
- **Source:** orchestrator run `run_20261205_210750` (Home inline add card, brief `docs/design/2026-12-05_home-inline-add.md`; PRD criteria 8, 15, 17)
- **Code:** `src/components/index/AddEntryCard.tsx`, `src/components/index/AddEntryForm.tsx`, `src/components/index/RepeatLastChips.tsx`, `src/components/index/CurrencyPill.tsx`

## Context

iOS raises the keyboard only for a `focus()` that runs during a user-activation event. Focusing in an effect or a timer, as the sheet did, leaves the keyboard down.

## Decision

- Any focus meant to raise the keyboard happens synchronously in the click or pointerup handler. When a re-render must come first, the handler wraps it in `flushSync` (`react-dom`) and then calls `focus()`.
- Description toggle (phone): `flushSync(() => setDescriptionOpen(true))`, then focus the input.
- `AddEntryCardHandle.startExpense()` (React 19 `ref`, replacing `focusRequest`) switches to expense with `flushSync`, scrolls the card to the top on phone and focuses Amount with `preventScroll`.
- Chip "…" calls `onCustomize(initial, 'more')`: fill with `flushSync`, then focus Amount on phone. A long press fills from the 500 ms timer (`'longPress'`, no focus) and focuses in the pointerup that ends it through `onLongPressEnd`.
- The currency pill prevents default on pointerdown and mousedown so a tap never moves focus off the field.
- Desktop moves no focus after any fill.

## Alternatives considered

- Focus in `useEffect` or a timer: iOS ignores it, which was the bug.
- Keep the description input always mounted but hidden: an extra hidden focusable input that must be hidden from assistive tech.

## Consequences

- Tests assert `document.activeElement` synchronously after the event, with no `waitFor`.
- New code that needs the keyboard on phone must follow this pattern; `flushSync` is not allowed in render or effects.
- iOS behaviour, including whether pointerup fires after a long press, can only be confirmed on a device.
