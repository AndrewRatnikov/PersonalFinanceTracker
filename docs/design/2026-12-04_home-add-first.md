# Home: add first, one bottom bar, one attention row

- **Status:** Chosen: Option B (Bottom bar with two buttons (B + C)), 2026-12-04. Canvas: https://claude.ai/artifact/9HS7hvnG6fx4u5PwdqMxQV
- Other options were explored on the canvas (pages Round 1 and Round 2); only Option B is described here. On desktop, Option B uses the entry-form layout from Round 2 with the category as a dropdown, as the user asked.
- **Route:** `/` (the Dashboard, `src/routes/index.tsx`), unlocked vault only. The Landing page is unchanged.

## Problem

People open MinimaSpend on their phone to record an expense or an income, then check what they spent. Today the home screen stacks up to three banners, a summary card, a pace line, a conversion note, a budget card, Budget watch, recurring Due and Upcoming cards, Quick Add and five large recent-activity cards, so the add form is below the fold and the messages compete with each other. This design makes adding the first thing on the screen and folds every message into one row.

## Design

### Phone (below the `lg` breakpoint, 1024 px)

1. **Home** ([artboard](https://claude.ai/artifact/9HS7hvnG6fx4u5PwdqMxQV#artboard-R3-phone)), top to bottom:
   - The existing header.
   - **Attention row** (only when at least one message exists, see Rules): one full-width row, "{count} things need your attention" with a chevron. Tapping it expands it in place into the list of messages; tapping again collapses it.
   - **Totals:** "Today" with today's spent amount (large) and the main currency, and on the right "This month" with this month's spent amount.
   - **Feed:** the most recent entries grouped by day, each group headed by its day label and that day's expense total; each entry is one compact row (category icon, category name, time, amount; expenses as `-amount`, income as `+amount` in the income colour). Below the feed: "All transactions" link to `/transactions`.
   - **Bottom bar**, fixed to the bottom of the viewport, above the safe area: a row of "Repeat last" chips (the existing `RepeatLastChips`), then two buttons side by side, **Add expense** (primary, minus icon) and **Add income** (outline, plus icon), each 52 px tall. The page content gets bottom padding equal to the bar's height, so the last feed row is never hidden behind it.
2. **Add expense open** ([artboard](https://claude.ai/artifact/9HS7hvnG6fx4u5PwdqMxQV#artboard-R3-phone-expense)): tapping Add expense grows the bottom bar upward into a sheet over a dimmed page. The sheet shows, in order: title "Add expense" and a close button; **Amount** (large, focused); the existing currency picker (`CurrencyPicker`) as its own row directly below Amount, as in today's drawer and Quick Add (the canvas draws it inside the Amount field; the picker in its current position wins); **Category** as a dropdown; a collapsed row "Add description" with a chevron down; a collapsed row "Date" with the date in numbers (e.g. `04.12.2026`) and a chevron down; the full-width **Save Expense** button.
3. **Category dropdown open** ([artboard](https://claude.ai/artifact/9HS7hvnG6fx4u5PwdqMxQV#artboard-R3-phone-category)): tapping the Category field opens a list of the expense categories (icon and name), the selected one highlighted; choosing one closes the list. This is a new custom listbox (not a native `<select>`), used on both phone and desktop, replacing the native category select in this form.
4. **Description and date opened** ([artboard](https://claude.ai/artifact/9HS7hvnG6fx4u5PwdqMxQV#artboard-R3-phone-details)): tapping the text or the chevron of "Add description" replaces the row with a "Description" label (chevron up) and a focused text input. Tapping the text or the chevron of "Date" shows a date input whose value is the date in numbers; it opens the platform date picker.
5. **Add income open** ([artboard](https://claude.ai/artifact/9HS7hvnG6fx4u5PwdqMxQV#artboard-R3-phone-income)): the same sheet, titled "Add income", with the income categories in the dropdown and a **Save Income** button.

### Desktop (`lg` and wider)

6. **Home** ([artboard](https://claude.ai/artifact/9HS7hvnG6fx4u5PwdqMxQV#artboard-R3-desktop)): two equal columns in the page frame.
   - **Left: the add form in a card**, always open: an Expense | Income switch (two tabs), the Repeat last chips (shown only while Expense is selected), Amount, the `CurrencyPicker` row, Category dropdown (the same custom listbox as on phone), Description input (always visible on desktop), and Save Expense / Save Income.
   - **Right:** the attention row, the totals card (Spent this month, Today), and "Recent activity" with the 6 most recent entries as compact rows plus "All transactions".
   - No bottom bar and no sheet on desktop.

## Rules

- **Breakpoint.** Below 1024 px (`lg`) the phone layout is used (bottom bar + sheet); from 1024 px the desktop layout. The switch is a new JS media query at `(min-width: 1024px)` (the existing `useIsDesktop` at 768 px is not used), and only the matching layout is mounted, so the form is never mounted twice (ADR 2026-11-01's no-duplicate-mount rule). When the width crosses 1024 px, an open sheet closes and what was typed in it is discarded; the desktop form starts fresh (dated today, empty Amount and Description).
- **Totals.** All amounts are in the main currency; entries still waiting for an exchange rate are left out of the totals (as today). "Today" = sum of live expenses whose date is today's local date. "This month" = `summary.monthExpenses` (live expenses of the current calendar month). Income is not in either total.
- **Feed (phone).** Shows the 10 most recent live entries (expenses and income), sorted by date then `createdAt`, newest first. Grouped by local calendar day; the day label is "Today", "Yesterday", or the date via `formatDay` with the weekday. A group's total is the sum of its expenses only (income excluded); a group with only income shows no total. **Recent activity (desktop)** shows the 6 most recent with the same sorting, ungrouped, with date and time per row. With no entries at all, the existing empty card "No recent activity yet." is shown in place of the feed.
- **Attention row: what counts as a message.** One count of the messages that apply now, each listed as one item when the row is expanded, in this order:
  1. the install hint (`InstallHintCard` conditions);
  2. the recovery key warning (`RecoveryKeyBanner` conditions);
  3. the backup reminder (`BackupReminderBanner` conditions);
  4. one item per due recurring occurrence (ask mode), with its Add and Skip actions;
  5. one item per budget with status `warning` or `over` (`budgetWatch`), showing the category, spent / limit and its bar;
  6. the conversion pending note (`ConversionPendingNote`, when its count > 0).

  Each item keeps its current copy and actions. The count is the number of items. With 0 items the row is not rendered. The row starts collapsed on every page load; its open state is not remembered.
- **What leaves Home.** The summary hero (Left to spend / per day, Income / Expenses / Net), the pace line, `BudgetSummaryCard`, the full Budget watch list (only warning/over budgets remain, inside the attention row), the Upcoming list of recurring items (still on `/recurring`), the inline Quick Add form, `MemberSummaryCard` and the large recent-activity cards.
- **Bottom sheet behaviour (phone).** Only one sheet is open at a time. It opens with Amount focused and empty. Category defaults to the first category in the category order (same default as today's Quick Add); Currency defaults per `currencyForCategory` rules (ADR 2026-10-20). Date defaults to today. Description and Date start collapsed every time the sheet opens. The close button, a tap on the dimmed page, the system back gesture and Escape close the sheet and discard what was typed. After a successful save the sheet closes back to the bar, the existing toast ("Expense saved" / "Income saved") is shown and the feed and totals refresh. On a failed save the sheet stays open with what was typed, and the existing error toast is shown. Save is disabled while saving and while Amount is empty or not a positive number.
- **Collapsed rows.** "Add description" opens on a tap anywhere on the row (text or chevron); once open it stays open until the sheet closes. The collapsed "Date" row shows the selected date, formatted in numbers by the UI language's locale (`Intl.DateTimeFormat` with `day: '2-digit', month: '2-digit', year: 'numeric'`: `04.12.2026` in uk, `12/04/2026` in en). The opened date input is a native `type="date"` input, so its value is shown in numbers by the platform.
- **Desktop form.** Selecting Expense or Income keeps the typed amount and resets the category to the first category of the new list. Save (phone and desktop) is disabled while Amount is empty or not a positive number, or no category is selected. After a save the form clears Amount and Description, keeps the type, the category and the date, and shows the same toast. Desktop has no Date field: entries are dated today. The Expense | Income choice resets to Expense on reload.
- **Repeat last chips** keep today's tap behaviour (tap adds with a 5 s Undo) and are hidden when there are no candidates. Long press or "…" on a chip: on phone it opens the new Add expense sheet prefilled with that expense (category, amount, currency, description); on desktop it fills the left form card (switching it to Expense). `ExpenseDrawer` is no longer used on Home.
- **Description suggestions.** The Description input (phone sheet and desktop card) is the existing `DescriptionSuggestInput`: picking a suggestion fills the category and currency unless the user has already changed them, as in today's Quick Add.
- **Family.** In a Family space the sheet and the desktop card show the existing "Adding to {name}" cue under the title. Entries are added by the current member (today's Quick Add behaviour). In a read-only Family copy every control that adds or changes data is disabled: the two bar buttons, the Repeat last chips, desktop Save, and the Add and Skip actions of due recurring items in the attention row. The attention row (expand/collapse), the totals and the feed stay readable. `FamilyEmptyState` still replaces the feed in an empty Family space.
- **No categories.** If there are no expense categories, Add expense opens the sheet showing the existing "No categories found. Please create some categories first." text in place of the form; the same for income with the existing "Add income categories in Settings → Categories" link.

## States

| State | Phone | Desktop |
| --- | --- | --- |
| Loading | As today: no data content, `aria-busy`; the bottom bar is not rendered until data has loaded. | Same, no form card. |
| Error | As today: `QueryErrorState` with Retry; no bottom bar. | Same. |
| Signed out / locked | Landing page (unchanged). | Same. |
| Empty (no entries) | Totals show 0.00; feed shows "No recent activity yet."; bottom bar present. | Totals 0.00; recent shows the empty card. |
| One entry | One day group with one row. | One row. |
| No messages | Attention row not rendered. | Same. |
| Sheet open / dropdown open / description + date open | Artboards 2–5. | n/a |
| Longest copy (uk) | Button labels wrap to at most 2 lines inside the 52 px buttons, never truncated; the attention row text wraps. | Same rule. |

## Components

- **Reused:** `src/components/index/RepeatLastChips.tsx`, `src/components/index/RecoveryKeyBanner.tsx`, `src/components/index/BackupReminderBanner.tsx`, `src/components/InstallHintCard.tsx`, `src/components/ConversionPendingNote.tsx` (all as items inside the attention row), `src/components/EntryAmount.tsx`, `src/components/QueryErrorState.tsx`, `src/components/index/FamilyEmptyState.tsx`, `src/components/ui/card`, `ui/button`, `src/components/CurrencyPicker.tsx`, `src/components/DescriptionSuggestInput.tsx`, `src/lib/dashboardSummary.ts` (totals, `budgetWatch`), `src/lib/recurrence.ts` (`dueOccurrences`).
- **New:** a category listbox (icon + name, keyboard accessible) used by the new form; an add-entry form (expense or income) rendered as the phone bottom bar + bottom sheet and as the desktop card; the attention row; the phone day-grouped feed (compact rows).
- **Made unused on Home** (delete with their tests if nothing else uses them): `DashboardSummarySection.tsx`, `BudgetSummaryCard.tsx`, `DashboardStats.tsx`, `MemberSummaryCard.tsx`, `SpeedEntryForm.tsx`, `RecentActivityList.tsx`, `RecurringDashboardSection.tsx` (its Due Add/Skip logic moves into the attention row).

## API

None. Everything is computed from the queries the Dashboard already runs.

## Copy

New keys (under `dashboard`):

| Key | en | uk |
| --- | --- | --- |
| `dashboard.addExpense` | Add expense | Додати витрату |
| `dashboard.addIncome` | Add income | Додати дохід |
| `dashboard.addDescription` | Add description | Додати опис |
| `dashboard.today` | Today | Сьогодні |
| `dashboard.yesterday` | Yesterday | Вчора |
| `dashboard.thisMonth` | This month | Цей місяць |
| `dashboard.spentThisMonth` | Spent this month | Витрачено цього місяця |
| `dashboard.expenseTab` | Expense | Витрата |
| `dashboard.incomeTab` | Income | Дохід |
| `dashboard.closeSheet` | Close | Закрити |
| `dashboard.attention` (plural) | one: `{count} thing needs your attention`; other: `{count} things need your attention` | one: `{count} справа потребує уваги`; few: `{count} справи потребують уваги`; many: `{count} справ потребують уваги`; other: `{count} справи потребують уваги` |

Reused: `common.amount`, `common.category`, `common.description`, `common.date`, `dashboard.quickAdd.save` (Save Expense), `income.save` (Save Income), `dashboard.repeatLast`, `dashboard.recentActivity`, `dashboard.noRecentActivity`, `dashboard.quickAdd.noCategories`, `income.noCategoriesLink`, `toasts.expenseSaved`, `toasts.incomeSaved`, `space.adding`.

## Out of scope

- The Repeat and Paid by fields and the currency override in the phone sheet beyond the currency selector (still in the full drawer on `/transactions`).
- Moving Budget watch, Left to spend or Upcoming to another page.
- A bottom bar on any page other than Home.
- Dark mode changes beyond using the existing tokens.

## Handoff for `/run-dev`

Render review must see:

| Route | State | Look for |
| --- | --- | --- |
| `/` at 375 px | default, with 3 messages | attention row collapsed with "3 things need your attention", totals, day-grouped feed, bottom bar with chips and two buttons, nothing hidden behind the bar |
| `/` at 375 px | Add expense open | sheet over dimmed page: Amount, Category, collapsed description and numeric date rows, Save Expense |
| `/` at 375 px | Add income open | income categories, Save Income |
| `/` at 375 px | no messages, no entries | no attention row, empty feed card, bottom bar present |
| `/` at 1280 px | default | form card left (Expense selected, category dropdown), attention row + totals + 6 recent rows right, no bottom bar |

The Architect must not: mount the form twice for the two layouts; change the Landing page; add an API or storage key; put the sheet's open state in the URL (it is local state; the existing `ExpenseDrawer` URL params on `/transactions` are unchanged).

## Open questions

- None known.
