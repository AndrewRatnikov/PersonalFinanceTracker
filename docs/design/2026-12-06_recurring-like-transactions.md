# Recurring: a Transactions-style page with a summary and the next payment

- **Status:** Chosen: Option C (One summary line, next row in the table), 2026-12-06. Canvas: https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ
- Other options were explored on the canvas; only Option C is described here. When choosing it the user asked for two changes, both drawn: Add recurring opens in a drawer, and the row actions are icon buttons as on Transactions plus a pause / resume icon (no "⋯" menu).
- **Route:** `/recurring` (`src/routes/recurring.tsx`), unlocked vault only.

## Problem

People who manage subscriptions, rent and salary on `/recurring` get a page that works differently from Transactions and Income: the add/edit form opens inline above a grid of cards, and nothing says which payment comes next. The user wants the page to look and behave like Transactions (a table, add and edit in a drawer) and to see at a glance the next recurring payment: with payments on the 5th, 10th and 15th and today the 6th, the page names the one on the 10th.

## Design

### Desktop (`sm`, 640 px, and wider)

Breakpoints: from 640 px (`sm`) the page uses the header Add button (no FAB), the three-cell summary row and the right-side drawer. The column table shows only from 768 px (`md`); between 640 and 767 px the items use the phone two-line list with the action icons always visible.

**Page** ([artboard](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-desktop)), top to bottom, inside `PageContainer` (full width):

1. **Header row:** title "Recurring" and the existing subtitle on the left; on the right the standard primary **Add recurring** button (`Plus` icon), the same `Button` styling as `transactions-add-btn` (the hard-coded indigo colours go).
2. **Summary card** (one `Card`, three cells in a row separated by vertical rules):
   - **Next payment**: date and amount of the next expense payment in large type ("10 Dec · ₴419.00"); under it the item's name and how far away it is ("Netflix · in 4 days").
   - **Expenses per month**: the monthly committed expense total ("≈ ₴20,892"); under it the count of active expense items ("6 active").
   - **Income per month**: the monthly committed income total in green; under it the count of active income items.
3. **Status tabs** "Active · 6", "Paused · 1", "Ended · 0" (underline tabs), joined to the top of the table card.
4. **Table** (in the table card, as on Transactions): columns **Next** (date), **Name** (category icon + name), **Kind** (Expense / Income badge, Income tinted green), **Repeats** (frequency · mode), **Amount** (right-aligned, income green), **Actions** (right-aligned icon buttons). The next payment's row carries a **Next** badge after its date.
5. **Pagination** under the table, as on Transactions (15 rows a page), only when a tab has more than 15 rows.

**Add drawer** ([artboard](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-drawer-desktop)): a right-side `Sheet`, `sm:max-w-md`, same shell as `ExpenseDrawer` (header with title and close, scrolling body, sticky footer). Body top to bottom: Expense | Income switch; Amount (large input) with the `CurrencyPicker` segmented row under it; Category chips (radiogroup, as in `ExpenseDrawer`); Description (optional); Every [n] [unit]; Starts on; Ends (Never / On date / After N times, with its date or count field); When due (Add automatically / Ask me first); Paid by (Family only); "Also add occurrences up to today" (only when Starts on is today or earlier). On desktop the four fields Every, Starts on, Ends, When due sit in a two-column grid. Footer: **Save** (primary, fills the row) and **Cancel**.

### Phone (below `sm`, 640 px)

**Page** ([artboard](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-phone)):

1. Title and subtitle. No header Add button below `sm`; the round add button (FAB) sits bottom right, as `transactions-add-fab`.
2. **Summary card**: Next payment on the first line (label, then "10 Dec · ₴419.00" left, name and "in 4 days" right); under a rule, two cells: Expenses / mo and Income / mo.
3. **Status tabs** (three equal tabs, 44 px high).
4. **List** in the table card: each item is two lines. Line 1: category icon, name (+ Next badge on the next payment; income items add "· income"), amount on the right. Line 2: date · frequency · mode on the left; the action icons on the right (44 × 40 px touch targets).

**Add drawer** ([artboard](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-drawer-phone)): the same form as a bottom sheet (`max-h-[90dvh]`, rounded top), one field per row, 44 px controls, footer Save + Cancel.

**Edit drawer** ([artboard](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-state-edit)): title "Edit recurring", the fields filled from the item, no "Also add occurrences up to today", a note "Changes apply to future payments. Past transactions are kept." at the end of the body, footer **Save**, **Delete** (destructive) and **Cancel**.

## Rules

### Next payment

- Candidates: recurring items with `kind === 'expense'`, `paused === false`, and `nextUnhandledOccurrence(item)` not null and **on or after today** (`toLocalDateString()`, local date, compared as `YYYY-MM-DD` strings). Income never counts.
- The next payment is the candidate with the earliest such date. Ties on the date: the one that comes first in the table order (below).
- Example: today 2026-12-06; expense items next due 2026-12-05 (already handled, so its next date is 2027-01-05), 2026-12-10 and 2026-12-15 → the 2026-12-10 item.
- An "Ask me first" item whose `nextUnhandledOccurrence` is before today (due, not yet confirmed or skipped) is not a candidate; it stays in the Active tab, sorted first; its overdue date still shows (in the Next column and in the phone row's second line), in the destructive colour, with the existing **Due** badge (`recurring.due`) right after it. Confirming or skipping still happens on Home's attention row, as today.
- Shown: the date (`formatDay`-style short date, "10 Dec"; with the year when it is not this year), the amount in the item's own currency (`formatRecurringAmount`), the name (description, else category name, else "Unknown category", as `RecurringRow` does today) and the distance: "today", "tomorrow", "in {count} days" (plural), counted in calendar days from today.
- No candidate: the cell shows "—" and "No upcoming payments" ([artboard](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-state-no-next)).
- The **Next** badge in the table marks exactly this item's row, in the Active tab only.

### Monthly totals

- Expenses / Income per month are today's "Committed per month" figures: `monthlyTotalsInMain(items, today, mainCurrency, rates)` per kind, "≈ " in front when any item was converted, in the main currency.
- When `monthlyTotalsInMain` returns null (rates missing or turned off), each cell lists that kind's per-currency totals from `monthlyTotals`, joined with " + " ("₴20,436 + $10.99"), and the summary card ends with the existing "Exchange rates unavailable" line ([artboard](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-state-family)). The rates query and when it runs stay as today.
- A kind with no committed total shows "—".
- "{count} active" counts the items of that kind in the Active tab (not paused, not ended), Due items included. Plural forms in both languages.

### Tabs

- **Ended:** `nextUnhandledOccurrence(item) === null`, whether paused or not.
- **Paused:** `paused === true` and not ended.
- **Active:** everything else.
- Each tab shows its count; a tab with 0 is still shown and selectable. With no items at all, every tab shows "No recurring items yet" and an Add recurring button. When other items exist, an empty Paused tab shows "No paused items" and an empty Ended tab "No ended items", with no Add button.
- Before the recurring list has loaded the tabs show their names without a count ("Active", "Paused", "Ended").
- The selected tab is local state, starts on Active on every visit and reload, and is not in the URL. It resets to Active when the space changes. Changing tab returns to page 1.
- Pausing an item moves it to Paused, resuming moves it back to Active; the selected tab does not change.

### Table order and content

- Rows sort by next date ascending (`nextUnhandledOccurrence`), ties by name (case-insensitive, `localeCompare` in the UI language); in the Ended tab (no next date) by name.
- **Next** column and the phone row's date: the same short date as the summary ("10 Dec"; with the year when it is not this year, "3 Mar 2027"), in the UI language. "Paused" text is not used in the date column. In the Ended tab it shows the existing "Ended".
- **Repeats** column: `describeFrequency(item)` (e.g. "Every month on the 10th") · "Auto" / "Ask" (`recurring.row.auto` / `recurring.row.ask`). The canvas abbreviates this text; the code uses `describeFrequency`.
- **Amount**: the item's own currency only (`formatRecurringAmount`), no main-currency conversion line; income in green (`text-emerald-600`, as today).
- A row whose category is gone keeps today's "Category missing – edit to choose one" line under the name.

### Row actions

- Icon buttons in this order: **Edit** (pencil, opens the edit drawer), **Pause** / **Resume** (pause or play icon, toggles at once, no confirm), **Move to Family / Personal** (only while a Family is held, opens `MoveConfirmDialog` as today), **Delete** (trash, opens the existing confirm "Stop repeating {name}? Past transactions are kept.").
- Icons have `aria-label`s and `title`s (the existing `recurring.row.*` strings).
- Visibility as on Transactions: always visible below `md`; from `md` they fade in on row hover and on keyboard focus within the row. (The desktop artboard shows them on every row only to show the set.)
- Clicking elsewhere on a row does nothing (as on Transactions).

### Drawer and URL

- The drawer's state lives in the URL, as on `/transactions` and `/income`: `?add=recurring` opens Add, `?edit=<id>` opens Edit; a new `validateRecurringSearch` sanitises them with the same id rule as expenses (`[A-Za-z0-9_-]{1,100}`, a valid `edit` wins). No prefill params.
- **Delete** in the edit drawer opens the same confirm as the row's delete (`recurring.row.delete` title, "Stop repeating {name}? Past transactions are kept."); only after it is confirmed is the item deleted and the drawer closed.
- Opening pushes a history entry; closing (Save, Cancel, close button, overlay, Escape, a confirmed Delete) navigates to `{ search: {}, replace: true }`, so Back closes the drawer.
- An unknown `edit` id: once the recurring list has loaded, toast "Recurring item not found" once and drop the param.
- Add saves through `addRecurring(input, { createThroughToday })`, edit through `updateRecurring(id, input)`, delete through `deleteRecurring(id)`; each invalidates the same keys as today (`['recurring']`, `['expenses']`, `['income']`, `['analytics']` for saves). Toasts as today.
- The form keeps `RecurringForm`'s fields, defaults, validation (`recurringInputSchemaFor`) and error messages; only the presentation changes: Category becomes chips, Currency becomes `CurrencyPicker`, Cancel/Submit move to the drawer footer. A new item follows the chosen category's default currency until the user picks one (as today). Switching Expense / Income picks the first category of that kind. The switch stays active in the Edit drawer too: an item's kind can be changed, and like any edit it applies to future payments only.
- After a failed save the drawer stays open with what was typed.
- No "Save & add another" in this drawer.

### Read-only and Family

- A read-only Family copy: the Add button and FAB are disabled, every row icon is disabled ([artboard](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-state-readonly)); a deep link `?edit=<id>` still opens the drawer with every field and button except Cancel disabled.
- Paid by shows in the drawer only in a Family, as today.

## States

| State | Phone | Desktop |
| --- | --- | --- |
| Default | [C-phone](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-phone) | [C-desktop](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-desktop) |
| Add drawer | [C-drawer-phone](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-drawer-phone) | [C-drawer-desktop](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-drawer-desktop) |
| Edit drawer | [C-state-edit](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-state-edit) | same fields in the right sheet |
| Empty (no items) | [C-state-empty](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-state-empty): summary "—" / "No upcoming payments" / "—" / "—", tabs all 0, table shows "No recurring items yet" and an Add recurring button | same, in the desktop table card |
| No upcoming expense (only income, or every expense paused/ended) | [C-state-no-next](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-state-no-next) | same |
| Paused tab | [C-state-paused](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-state-paused): rows dimmed, Resume (play) icon | same |
| Ended tab | as Paused, date column "Ended", no Pause/Resume icon | same |
| Family held, rates unavailable | [C-state-family](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-state-family): Move icon per row, per-currency totals, "Exchange rates unavailable" | same |
| Read-only Family | [C-state-readonly](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-state-readonly) | same |
| Ukrainian | [C-state-uk](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-state-uk): longest strings ("Регулярні платежі", "Призупинені · 1") fit; tabs may wrap their label to two lines but keep equal widths | same |
| Dark | [C-state-dark](https://claude.ai/artifact/VbUyhvexvw9Bc6v2DzJjHJ#artboard-C-state-dark): theme tokens; income `emerald-400`, Next badge `--chart-accent` | same |
| Loading | header and tabs render (tab names without counts); summary cells show "—"; the table body shows the `TransactionsTable` spinner row | same |
| Query error | `QueryErrorState` with Retry replaces the summary, tabs and table (header stays) | same |
| One item | one row; summary and tabs as usual | same |

## Components

- **Reused:** `PageShell`, `PageContainer`, `QueryErrorState`, `Card`, `Table` (`src/components/ui/table.tsx`), `Badge`, `Button`, `AlertDialog`, `Sheet` (shell as in `src/components/transactions/ExpenseDrawer.tsx`), `TransactionsPagination` (`src/components/transactions/TransactionsPagination.tsx`), `CurrencyPicker`, `PaidBySelect`, `MoveConfirmDialog`, `useMoveRecords`; recurrence helpers in `src/lib/recurrence.ts` (`nextUnhandledOccurrence`, `monthlyTotals`, `monthlyTotalsInMain`, `formatRecurringAmount`, `describeFrequency`).
- **New:** a recurring drawer (`src/components/recurring/RecurringDrawer.tsx`), a recurring table (`RecurringTable`), a summary card (`RecurringSummary`), a pure helper that picks the next payment and one that splits items into Active / Paused / Ended, and `validateRecurringSearch`.
- **Made unused, to delete:** `src/components/recurring/RecurringRow.tsx` (no own test file; its assertions in `src/test/routes/recurring.test.tsx` move to the new table). `RecurringForm` either becomes the drawer's body or is replaced by it; its test file `src/components/recurring/RecurringForm.test.tsx` follows whichever survives.

## API

None. Everything comes from the queries `/recurring` already runs (`['recurring']`, categories, income categories, currency settings, `['rates', today]`).

## Copy

New strings (`en` / `uk`), in the `recurring` group:

| Key | en | uk |
| --- | --- | --- |
| `recurring.addTitle` | Add recurring | Додати регулярний платіж |
| `recurring.editTitle` | Edit recurring | Редагувати регулярний платіж |
| `recurring.addDescription` (sr-only) | Enter the amount, category and schedule of a new recurring item. | Введіть суму, категорію та розклад нового регулярного платежу. |
| `recurring.editDescription` (sr-only) | Change the amount, category or schedule of this recurring item. | Змініть суму, категорію або розклад цього регулярного платежу. |
| `recurring.editNote` | Changes apply to future payments. Past transactions are kept. | Зміни застосуються до майбутніх платежів. Минулі операції збережуться. |
| `recurring.notFound` (toast) | Recurring item not found | Регулярний платіж не знайдено |
| `recurring.summary.label` (aria) | Summary | Підсумок |
| `recurring.summary.next` | Next payment | Наступний платіж |
| `recurring.summary.noUpcoming` | No upcoming payments | Немає найближчих платежів |
| `recurring.summary.today` | today | сьогодні |
| `recurring.summary.tomorrow` | tomorrow | завтра |
| `recurring.summary.inDays` | one: in {count} day / other: in {count} days | one: через {count} день / few: через {count} дні / many: через {count} днів / other: через {count} дня |
| `recurring.summary.expensesPerMonth` | Expenses per month (phone: Expenses / mo) | Витрати на місяць (phone: Витрати / міс) |
| `recurring.summary.incomePerMonth` | Income per month (phone: Income / mo) | Доходи на місяць (phone: Доходи / міс) |
| `recurring.summary.active` | one: {count} active / other: {count} active | one: {count} активний / few: {count} активні / many: {count} активних / other: {count} активного |
| `recurring.tabs.label` (aria) | Status | Статус |
| `recurring.tabs.active` | Active · {count} | Активні · {count} |
| `recurring.tabs.paused` | Paused · {count} | Призупинені · {count} |
| `recurring.tabs.ended` | Ended · {count} | Завершені · {count} |
| `recurring.table.next` | Next | Наступний |
| `recurring.table.name` | Name | Назва |
| `recurring.table.kind` | Kind | Тип |
| `recurring.table.repeats` | Repeats | Повторення |
| `recurring.nextBadge` | Next | Наступний |
| `recurring.emptyPaused` | No paused items | Немає призупинених платежів |
| `recurring.emptyEnded` | No ended items | Немає завершених платежів |
| `recurring.tabs.activeLoading` etc. | the tab names alone: Active / Paused / Ended | Активні / Призупинені / Завершені |
| `recurring.incomeSuffix` (phone row) | income | дохід |

The short phone labels are separate keys (`expensesPerMonthShort`, `incomePerMonthShort`) if the Architect prefers, with the values above.

Reused: `recurring.title`, `recurring.subtitle`, `recurring.empty`, `recurring.due`, `recurring.ratesUnavailable`, `recurring.unknownCategory`, `recurring.form.*`, `recurring.row.*` (ended, auto, ask, paused, categoryMissing, edit, pause, resume, delete, deleteQuestion), `common.amount`, `common.actions`, `common.save`, `common.cancel`, `common.delete`, `common.saving`, `common.optional`, `common.description`, `common.category`, `move.toFamily`, `move.toPersonal`, `members.paidBy`, `toasts.recurringSaved`, `toasts.recurringDeleted`.

Unused and removed from `en` and `uk`: `recurring.committedPerMonth`, `recurring.nothingCommitted`, `recurring.expenses`, `recurring.income` — only if no other file uses them (grep first).

## Out of scope

- Confirming or skipping due "Ask" occurrences on this page (stays on Home's attention row).
- A kind filter, category filter or member filter on `/recurring`.
- Bulk selection and bulk move.
- Changing how occurrences are generated, `nextUnhandledOccurrence`, or the monthly-equivalent maths.
- A `space` URL param for the recurring drawer, and a manifest shortcut.
- The Transactions and Income pages and their drawers.

## Handoff for `/run-dev`

Render review must see (seed: today 2026-12-06; expense items next due 2027-01-05 (Rent, handled 2026-12-05), 2026-12-10 (Netflix ₴419), 2026-12-15 (Gym), one USD item 2026-12-20, one income item 2026-12-25, one paused expense):

| Route | State | Look for |
| --- | --- | --- |
| `/recurring` at 375 px | default | summary "Next payment 10 Dec · ₴419.00 · Netflix · in 4 days", two monthly cells; tabs Active / Paused / Ended with counts; two-line rows with edit / pause / delete icons; Next badge on Netflix; FAB; no inline form |
| `/recurring` at 1280 px | default | one summary card with three cells; table with Next, Name, Kind, Repeats, Amount, Actions; Next badge on Netflix; Add recurring button in the header |
| `/recurring?add=recurring` at 375 px | add drawer | bottom sheet with Expense/Income, Amount, currency row, category chips, Description, Every, Starts on, Ends, When due, backfill checkbox, Save + Cancel |
| `/recurring?add=recurring` at 1280 px | add drawer | right sheet, the four schedule fields in two columns |
| `/recurring?edit=<netflix id>` at 375 px | edit drawer | fields filled, edit note, Save + Delete + Cancel, no backfill checkbox |
| `/recurring` at 375 px | Paused tab | the paused item, Resume icon |
| `/recurring` at 375 px | no items | "—" cells, "No upcoming payments", "No recurring items yet" |
| `/recurring` at 375 px | Ukrainian | no overflow in tabs or summary |

The Architect must not:
- count income, paused, ended or overdue items as the next payment;
- open the add/edit form inline on the page, or keep the drawer state outside the URL;
- put the selected tab in the URL;
- add an API, a storage key or a stored field;
- change `ExpenseDrawer` or `IncomeDrawer` (ADR 2026-12-06: income drawer separate from expense drawer; the recurring drawer is a third, separate component).

## Open questions

- None.
