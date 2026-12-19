---
paths:
  - 'src/**/*.tsx'
---

# Phone layout (below `sm`)

- **Form controls are at least 16px on phones.** iOS Safari zooms in on focus when an `input`, `select` or `textarea` is smaller, and the page then pans sideways. Write `text-base sm:text-sm` (or `sm:text-xs`), never a bare `text-sm`, also when overriding shadcn `Input`. `src/test/mobileInputFontGuard.test.ts` fails otherwise; it follows same-file constants and `cn()` but not imported constants or props, so check those by hand. Don't use `maximum-scale` or `user-scalable=no` instead.
- **The unlocked header has no spare width with a Family active.** Anything added to it must be `shrink-0` and paid for by the space chip. The default render fixtures run with the feature flags off and don't show that header: measure it at 320px with accounts, sync and spaces on.
- **Enlarging a tap target with an `after:` hit area:** `absolute` insets start inside the border, so a bordered 36px pill needs `after:-inset-y-[5px]` to reach 44px (`-inset-y-1` gives 42px).
