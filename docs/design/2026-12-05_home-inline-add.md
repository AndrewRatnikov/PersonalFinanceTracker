# Home: the add card inline on the phone, one tap to start typing

- **Status:** Chosen: Option A (Desktop card, on the phone), 2026-12-05. Canvas: https://claude.ai/artifact/757gzUpa2RWyvSDkirYj14
- Other options were explored on the canvas; only Option A is described here. The user asked for one change to Option A when choosing it: the currency selector sits inside the Amount input on phone (as drawn in Option B).
- **Route:** `/` (the Dashboard, `src/routes/index.tsx`), unlocked vault only. The Landing page is unchanged.
- **Supersedes** the phone part of `docs/design/2026-12-04_home-add-first.md` (bottom bar and bottom sheet). Its desktop layout, attention row, totals and feed rules stay in force except where this brief says otherwise.

## Problem

People open MinimaSpend on their phone to record an expense. Today, below 1024 px, they tap "Add expense" in the bottom bar and the sheet opens. The sheet then focuses Amount from its own open handler, outside the tap, so on iOS the keyboard doesn't come up and they need a second tap on Amount. The user likes the desktop Home, where the add form is always open on the page, and wants the phone to work the same way: one tap on Amount and they are typing.

## Design

### Phone (below the `lg` breakpoint, 1024 px)

1. **Home** ([artboard](https://claude.ai/artifact/757gzUpa2RWyvSDkirYj14#artboard-A-phone)), top to bottom:
   - The existing header.
   - **Add card** (the desktop add card, full width), always open:
     - Expense | Income switch (two tabs).
     - Repeat last chips (only while Expense is selected and there are candidates).
     - **Amount** label, then the Amount input with the **currency pill** inside its right end (code and a chevron, e.g. "UAH ▾"). The `CurrencyPicker` row under Amount is gone from this form.
     - **Category** (the existing `CategoryListbox`).
     - A collapsed "+ Add description" row.
     - A "Date" row with the date in numbers.
     - The full-width **Save Expense** (or **Save Income**) button.
   - **Attention row**, as today (only when at least one message exists).
   - **Totals**: Today (large) and This month, as today.
   - **Feed** grouped by day, and "All transactions", as today.
   - No bottom bar and no sheet. The page has no extra bottom padding for a bar.
2. **After one tap on Amount** ([artboard](https://claude.ai/artifact/757gzUpa2RWyvSDkirYj14#artboard-A-typing)): the numeric keyboard is up and the caret is in Amount. The page is scrolled so that the card from Amount down to Save is visible above the keyboard (the tabs and chips may scroll out above).
3. **Currency menu open** ([artboard](https://claude.ai/artifact/757gzUpa2RWyvSDkirYj14#artboard-A-state-currency)): tapping the pill opens a small list under the pill's right edge with UAH, USD and EUR, and a check on the selected one.
4. **Just saved** ([artboard](https://claude.ai/artifact/757gzUpa2RWyvSDkirYj14#artboard-A-state-saved)): Amount is empty and Save is disabled. The category stays (Coffee). The totals and the feed show the new entry, and the "Expense saved" toast is at the bottom.
5. **Income selected** ([artboard](https://claude.ai/artifact/757gzUpa2RWyvSDkirYj14#artboard-A-state-income)): no Repeat last chips, the income categories, Save Income.

### Desktop (`lg` and wider)

6. **Home** ([artboard](https://claude.ai/artifact/757gzUpa2RWyvSDkirYj14#artboard-Main)): unchanged from today, with the add card on the left and the attention row, totals card and 6 recent rows on the right. The desktop card keeps the `CurrencyPicker` row (UAH / USD / EUR buttons) under Amount. The currency pill is phone only.

## Rules

- **One tap.** Neither layout focuses Amount on page load. A tap on Amount focuses it, and because the tap itself does that, the platform raises the keyboard. Amount keeps `type="number"` and `inputMode="decimal"`, so phones show the numeric keyboard.
- **Keyboard on phone.** When Amount or Description gets focus and the on-screen keyboard covers part of the page, the page scrolls so that the focused field and the Save button are both visible, if they fit. If they don't fit, the focused field wins. The page itself scrolls (there is no sheet). How this is measured is the Architect's choice.
- **Fields on phone.** The phone card uses the fields of today's phone sheet:
  - Description starts collapsed as "+ Add description". A tap anywhere on the row opens it, focuses the text input, and it stays open until the next successful save or reload.
  - The Date row shows the date in numbers, formatted by the UI language (`05.12.2026` in uk, `12/05/2026` in en). A tap shows the native `type="date"` input, with a maximum of today.
  - On desktop the card keeps today's fields: Description always open, and no Date field (entries are dated today).
- **Currency pill (phone only; desktop keeps the `CurrencyPicker` row).** It shows the code of the currency the entry will be saved in. That currency is decided as today: a tapped currency wins, otherwise a description suggestion's currency (until the category changes), otherwise `currencyForCategory`.
  - A tap on the pill opens a listbox with every code in `CURRENCIES` (UAH, USD, EUR), in that order, with the current one marked selected.
  - Choosing a code sets it as the tapped currency and closes the list. Choosing the current code also counts as a tap (same as `CurrencyPicker` today).
  - Escape, a tap outside, or a second tap on the pill closes the list without a change.
  - The pill is a real button with the accessible name "Currency: {code}" (`common.currency`, then the code). The list uses `role="listbox"` and `role="option"`, and works with arrow keys and Enter.
  - **Focus, pointer:** a tap on the pill does not move focus. If Amount was focused, it stays focused and the phone keyboard stays up while the list is open over the page. After a choice or a dismiss, focus is back in Amount if it was there before; otherwise nothing is focused.
  - **Focus, keyboard:** when the pill is activated from the keyboard (Tab to it, then Enter or Space), focus moves into the list on the selected option. After a choice or a dismiss, focus returns to the pill.
- **Save.**
  - Save is disabled while saving, while Amount is empty or not a positive number, and while no category is selected. On phone it is also disabled while the Date is empty or later than today, as in today's sheet.
  - After a successful save the card clears Amount and Description, collapses Description on phone, and keeps the type, the category, the tapped currency and the date.
  - Phone only: Amount (or whatever field has focus) loses focus, so the keyboard closes and the toast, totals and feed are visible. Desktop keeps today's focus behaviour after a save.
  - The toast is the existing "Expense saved" / "Income saved", and the feed and totals refresh.
  - On a failed save the card keeps everything typed, and the existing error toast is shown.
- **Expense | Income** switch: as on desktop today. The typed amount stays, the category resets to the first of the new list, and a suggested currency is dropped. The switch resets to Expense on reload.
- **Defaults on load.** Category: the first category in the category order. Currency: per the rules above. Date: today. Expense is selected. Amount and Description are empty.
- **Repeat last chips** keep their tap behaviour (tap adds with a 5 s Undo). Long press or "…" on a chip fills the card with that expense (switching it to Expense), on phone as on desktop. Nothing opens. It works as desktop does today: the form starts over with the chip's amount, category, currency and description. Anything typed is replaced, the phone Date resets to today, and Description is open only if the chip has one. Then Amount is focused within the same user gesture, so the phone keyboard comes up for adjusting the amount.
- **Layout switch.** The same add card renders on phone and desktop. It is the first thing in the page's DOM; on desktop it is placed in the left column, on phone it is first in the single column. The card is mounted exactly once. It switches its phone/desktop fields at the existing 1024 px JS query (`useWideLayout`), and renders nothing until that value is known (as today's add hosts). When the width crosses 1024 px, the card is remounted and starts empty (what was typed is discarded).
- **Family.** The existing "Adding to {name}" cue stays where it renders today: at the top of the form, below the Repeat last chips. In a read-only Family copy every control that adds or changes data is disabled: Amount, the currency pill, Category, the description row, Date, Save, the Repeat last chips and the attention row's Add and Skip. The tabs, the attention row's expand/collapse, the totals and the feed stay usable. `FamilyEmptyState` still replaces the feed in an empty Family space, and its "Add the first expense" works on phone too: it switches the card to Expense, scrolls the card into view and focuses Amount within the same user gesture, so the phone keyboard comes up. On desktop it focuses Amount as today.
- **No categories.** With no expense categories, the card shows the existing "No categories found. Please create some categories first." text in place of the form while Expense is selected. With no income categories, it shows the existing "Add income categories in Settings → Categories" link while Income is selected. The tabs stay.
- Attention row, totals and feed: unchanged from the 2026-12-04 brief (contents, order, limits, grouping).

## States

| State | Phone | Desktop |
| --- | --- | --- |
| Default | [A-phone](https://claude.ai/artifact/757gzUpa2RWyvSDkirYj14#artboard-A-phone) | [Main](https://claude.ai/artifact/757gzUpa2RWyvSDkirYj14#artboard-Main), unchanged |
| Typing in Amount | [A-typing](https://claude.ai/artifact/757gzUpa2RWyvSDkirYj14#artboard-A-typing) | Focus ring on Amount, nothing moves. |
| Currency menu open | [A-state-currency](https://claude.ai/artifact/757gzUpa2RWyvSDkirYj14#artboard-A-state-currency) | n/a: desktop keeps the `CurrencyPicker` row. |
| Just saved | [A-state-saved](https://claude.ai/artifact/757gzUpa2RWyvSDkirYj14#artboard-A-state-saved) | Amount and Description cleared, toast; focus as today. |
| Income selected | [A-state-income](https://claude.ai/artifact/757gzUpa2RWyvSDkirYj14#artboard-A-state-income) | As today. |
| Empty (no entries, no messages) | [A-state-empty](https://claude.ai/artifact/757gzUpa2RWyvSDkirYj14#artboard-A-state-empty): no chips, no attention row, totals 0.00, "No recent activity yet." | As today. |
| One entry | One day group with one row, as today. | One row. |
| Read-only Family copy | [A-state-readonly](https://claude.ai/artifact/757gzUpa2RWyvSDkirYj14#artboard-A-state-readonly) (the description and date rows are disabled too, though the artboard leaves them out) | Same controls disabled. |
| Longest copy (uk) | [A-state-uk](https://claude.ai/artifact/757gzUpa2RWyvSDkirYj14#artboard-A-state-uk): labels fit on one line; the attention text wraps, never truncates. | Same rule. |
| Dark | [A-state-dark](https://claude.ai/artifact/757gzUpa2RWyvSDkirYj14#artboard-A-state-dark): existing dark tokens only. | Existing tokens. |
| Loading | As today: no data content, `aria-busy`, no add card until all queries have loaded. | Same. |
| Error | As today: `QueryErrorState` with Retry, no add card. | Same. |
| Signed out / locked | Landing page, unchanged. | Same. |
| No categories | Card shows the no-categories text (Rules). | Same. |

## Components

- **Reused:** `src/components/index/AddEntryCard.tsx` (now also the phone host), `src/components/index/AddEntryForm.tsx` (phone fields come from today's `sheet` variant, desktop fields from `card`), `src/components/index/CategoryListbox.tsx`, `src/components/index/RepeatLastChips.tsx`, `src/components/DescriptionSuggestInput.tsx`, `src/components/index/AttentionRow.tsx`, `src/components/index/HomeTotals.tsx`, `src/components/index/HomeFeed.tsx`, `src/components/index/FamilyEmptyState.tsx`, `src/components/QueryErrorState.tsx`, `src/lib/useWideLayout.ts`.
- **New:** a currency pill with its listbox, rendered inside the Amount input's frame on phone only.
- **Made unused on Home** (delete with their tests if nothing else uses them):
  - `src/components/index/AddEntryBar.tsx` and the route's sheet state (`AddSheetState`, `barHeight`).
  - `src/lib/useKeyboardInset.ts`, unless the Architect reuses it for the keyboard rule.
  - `CurrencyPicker` stays: the desktop card and `ExpenseDrawer` still use it.
  - `src/lib/useCloseOnBack.ts` stays, because `analytics/CategoryDetail.tsx` uses it.

## API

None. Everything comes from the queries the Dashboard already runs.

## Copy

No new strings. The currency pill's accessible name reuses `common.currency` ("Currency" / "Валюта") followed by the code.

Keys that become unused and are removed from `en` and `uk` (only `AddEntryBar` uses them): `dashboard.addExpense`, `dashboard.addIncome`, `dashboard.closeSheet`.

Reused as today: `dashboard.expenseTab`, `dashboard.incomeTab`, `common.amount`, `common.category`, `common.date`, `common.optional`, `common.description`, `dashboard.addDescription`, `dashboard.quickAdd.descriptionPlaceholder`, `dashboard.quickAdd.save`, `income.save`, `common.saving`, `dashboard.today`, `dashboard.thisMonth`, `dashboard.attention`, `dashboard.noRecentActivity`, `dashboard.allTransactions`, `dashboard.quickAdd.noCategories`, `income.noCategoriesLink`, `toasts.expenseSaved`, `toasts.incomeSaved`, `space.adding`.

## Out of scope

- The desktop layout beyond the currency question in Open questions.
- The `/transactions` `ExpenseDrawer`, its URL params and the manifest "Add expense" shortcut (still `/transactions?add=expense`).
- Repeat, Paid by and other drawer-only fields in the Home card.
- Moving the attention row, totals or feed to another page.

## Handoff for `/run-dev`

Render review must see:

| Route | State | Look for |
| --- | --- | --- |
| `/` at 375 px | default, with 2 messages | add card first (tabs, chips, Amount with "UAH ▾" pill inside, Category, "+ Add description", Date, Save Expense), then attention row, totals, day-grouped feed; no bottom bar, no sheet |
| `/` at 375 px | currency pill tapped | list with UAH, USD, EUR under the pill, UAH marked |
| `/` at 375 px | Income tab selected | no chips, income category, Save Income |
| `/` at 375 px | no entries, no messages | no attention row, totals 0.00, empty feed card, card present |
| `/` at 375 px | read-only Family copy | every add control disabled, feed readable |
| `/` at 1280 px | default | unchanged from today: card left with the UAH / USD / EUR row under Amount (no pill), attention, totals and 6 recent rows right |

The Architect must not:
- mount the add card twice;
- autofocus Amount on load;
- open a sheet or dialog to add from Home;
- add an API or storage key;
- change the Landing page or the `/transactions` drawer.

This narrows ADR `2026-12-04-home-add-host-switched-in-js-at-1024`: the add host no longer differs by layout, only the card's fields do. It also retires ADR `2026-12-04-home-add-sheet-closes-on-back-via-same-url-history-entry` for Home, since Home has no sheet.

## Open questions

- None.
