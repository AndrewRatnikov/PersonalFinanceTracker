# Analytics: a calm page that answers three questions

- **Status:** Chosen: Option A (Calm single column (ranked bars, combined summary, pace line, heat grid)), 2026-12-05. Canvas: https://claude.ai/artifact/9i9geYUewL1fMk9SqzRw9B
- Other options were explored on the canvas (Round 1 boards and Option B); only Option A is described here. One change was made on the canvas before choosing: over-limit budget cells show the red tint and border only, with no icon.
- **Route:** `/analytics` (`src/routes/analytics.tsx`), unlocked vault only.

## Problem

Home no longer shows the summary hero or the pace line (brief 2026-12-04), so Analytics is now the only place where people see how their spending changes over time. Today's page is a stack of loosely related cards: a date form, two totals, two donuts, a daily bar chart, a budget bar chart and a 12-month card. None of these compares the period with anything, so the page doesn't tell people whether their spending is normal. This design rebuilds the page around three questions: where did my money go, is this normal for me, and am I spending less than I earn.

## Design

### Phone (below `lg`, 1024 px): one column, top to bottom

1. **Analytics** ([artboard](https://claude.ai/artifact/9i9geYUewL1fMk9SqzRw9B#artboard-Main)):
   - The existing header, then the page title "Analytics".
   - **Period bar:**
     - Top row: a ‹ button, the period label centred with a muted sub-label below it, and a › button. Both buttons are 44 px icon buttons.
     - Below that, a single row of preset chips, scrolling sideways: This month · Last month · 3 months · Year to date · 12 months · Custom. The selected chip is filled with the foreground colour.
     - Custom opens the From / To date inputs below the chips, keeping the existing validation messages.
   - **Summary** (one card):
     - Small uppercase label "Spent", then the spent amount, large, with the currency.
     - Under the amount, its change vs the previous period, e.g. "↓ −12% vs 1–4 Nov".
     - Under a divider, three rows: **Income**; **Net · Saved 65%**; **Avg per day**. Each row has its amount on the right with its change below it.
   - **Pending note:** one muted line with a clock icon, "2 entries waiting for exchange rates". Only shown when the count is above 0.
   - **Where it went** (one card):
     - Title, plus a Spending | Income segmented toggle.
     - A muted line: "{total} UAH · vs {previous period}".
     - Ranked rows. Each row has the category's stored icon (emoji) in a muted circle, the name, the amount, and the change badge. Below these sits a thin single-colour bar in `--chart-accent` whose width is the row's amount divided by the top row's amount, followed by the % share.
     - A category with no amount in the previous period shows a "New" pill instead of a change.
     - Top 8 rows, then a full-width "Show all ({n})" button.
     - Each row is a button that opens the category detail.
   - **Spending pace** (one card):
     - Title.
     - Caption with an arrow: "↓ 2,490 UAH less than by this day in November".
     - Line chart of cumulative spending:
       - The current period is a solid `--chart-accent` line, drawn up to today, with a dot and the amount at its last point.
       - The previous period is a dashed `--chart-2` line, drawn over its whole length.
     - Legend.
   - **Income vs spending** (one card):
     - Title, with "Last 12 months" on the right, and a legend.
     - For each of 12 months, an income bar (`--chart-1`) and a spending bar (`--chart-accent`) side by side.
     - A net line (`--foreground`, 1.5 px) with a dot per month, and a dashed average-spending reference line (`--chart-accent`) whose value is in the legend.
     - Months inside the selected period have a `--muted` band behind them, full-opacity bars and a bold label. All other months' bars are drawn at 50% opacity.
     - Tapping a month shows a tooltip with the month name, Income, Spent and Net. Net has an arrow ([artboard](https://claude.ai/artifact/9i9geYUewL1fMk9SqzRw9B#artboard-A-dark-charts)).
     - Footer line: "Spent more than earned in 4 of 11 full months".
   - **Budget history** (one card):
     - Title.
     - A grid with one row per budgeted category (icon + name) and one column per month for the last 6 months; the current month's label is bold.
     - Each cell shows spent ÷ limit as a %.
       - Under the limit: `--muted` fill.
       - Over the limit: a `--chart-negative` tint (12% light, 16% dark) and a 1 px `--chart-negative` border.
       - Month in progress: transparent, with a dashed `--muted-foreground` border.
     - Tapping a cell shows a tooltip, e.g. "Eating out · Nov / 6,900 of 6,000 UAH · 900 over".
     - Legend: Under limit / Over limit / In progress.
     - The note "Past months are compared with today's limits."
   - **Largest expenses** (one card): 5 rows. Each row has the category icon, the description (bold) with "{day} · {category}" below it, and the amount. Each row is a link that opens that expense.
   - **Members** (Family space only, see artboard 8).
2. **Category detail, phone** ([artboard](https://claude.ai/artifact/9i9geYUewL1fMk9SqzRw9B#artboard-A-phone-detail)): a bottom sheet (`ui/sheet`, side `bottom`) over the dimmed page, with a drag handle.
   - Header: the category icon (40 px), the category name, and below it "{period label} · {sub-label}". A close button on the right.
   - Two stat tiles side by side:
     - **Average per month**: the amount, with the months it covers below it ("Jan–Nov 2026").
     - **This period vs average**: the amount, with "37% of your monthly average · 4 of 31 days so far" below it.
   - 12 monthly bars (`--chart-accent`; the period's months at full opacity, the others at 40%), with a dashed `--foreground` average line labelled "avg {amount}".
   - **Top descriptions**: up to 5 rows of description, "{n}×" and the total. A missing description shows as "No description" in italic muted text.
   - **Largest entries**: up to 5 rows of description, the date, and the amount. Each row is a link that opens the entry.
   - A full-width outline button, "See all transactions ›".
3. **New user, about 2 weeks of data** ([artboard](https://claude.ai/artifact/9i9geYUewL1fMk9SqzRw9B#artboard-A-phone-new)):
   - Every change reads "No data for 1–4 Nov" in the summary and "—" in category rows.
   - The pace chart has no dashed line, and its caption reads "No November data to compare with yet".
   - The monthly chart has no average line. Its footer reads "The average line appears after 3 full months".
   - Budget cells for months before the space's first entry are dashed and empty, with "–".
4. **Empty period** ([artboard](https://claude.ai/artifact/9i9geYUewL1fMk9SqzRw9B#artboard-A-phone-empty)):
   - The period bar is shown, with › enabled.
   - Below it, a dashed empty card with a chart icon, "Nothing recorded in October 2026", "Pick another period, or add an entry for these dates." and an outline button "Go to this month".
   - Below that, the Income vs spending card, so the user can see which months have data.
   - Nothing else is shown.
   - Note: the artboard highlights the "Last month" chip. By the chip rule in Rules, October seen on 4 Dec matches no preset, so no chip is highlighted. The rule wins.
5. **Income only** ([artboard](https://claude.ai/artifact/9i9geYUewL1fMk9SqzRw9B#artboard-A-phone-income)):
   - The summary shows Spent 0.
   - The toggle starts on Income and lists the income categories.
   - The pace card shows only its title and "No spending in this period".
   - The monthly chart and Budget history are shown.
   - Largest expenses is hidden.
6. **Family** ([artboard](https://claude.ai/artifact/9i9geYUewL1fMk9SqzRw9B#artboard-A-phone-family)):
   - A "Member" label and a segmented control (All · one segment per member) sit directly under the period bar.
   - The category list has 10 rows, so "Show all (10)" appears.
   - The last card is **Members**, with two blocks:
     - "Expenses": one row per member, with an initial avatar, the name, the amount and the % share.
     - "Income": the same for income.
7. **Loading** ([artboard](https://claude.ai/artifact/9i9geYUewL1fMk9SqzRw9B#artboard-A-phone-loading)): the title and the period bar stay interactive. Below them are three skeleton cards (summary, categories, chart) in `--muted`, plus a visually hidden status line, "Loading analytics".
8. **Ukrainian** ([artboard](https://claude.ai/artifact/9i9geYUewL1fMk9SqzRw9B#artboard-A-phone-uk)): the same page in uk. Long labels wrap and are never truncated: summary row labels, the pace caption, budget category names (to 2 lines), and the legend.
9. **Dark** ([artboard](https://claude.ai/artifact/9i9geYUewL1fMk9SqzRw9B#artboard-A-phone-dark)) and the **dark charts close-up** ([artboard](https://claude.ai/artifact/9i9geYUewL1fMk9SqzRw9B#artboard-A-dark-charts)): the same page using the dark token values. No new colours.

### Desktop (`lg` and wider)

10. **Analytics** ([artboard](https://claude.ai/artifact/9i9geYUewL1fMk9SqzRw9B#artboard-A-desktop)): inside `PageContainer` (max 1152 px, 32 px gutters).
    - **Top row:** the title on the left. On the right, the presets as one segmented control, then ‹, the period label with its sub-label (min width 150 px), and ›.
    - **Summary:** full width, one row of four columns (Spent large, then Income, Net, Avg per day), separated by vertical dividers. Each column has its change below it.
    - The pending note.
    - **A 2-column grid** (24 px gap, top-aligned):
      - Where it went | Spending pace
      - Income vs spending across both columns
      - Budget history | Largest expenses
      - Members (Family only), in the left column
    - The DOM order is the phone order. Cells are placed with `lg:` grid classes (ADR 2026-11-01).
11. **Category detail, desktop** ([artboard](https://claude.ai/artifact/9i9geYUewL1fMk9SqzRw9B#artboard-A-desktop-detail)): a right side panel (`ui/sheet`, side `right`), 440 px wide, full height, over the dimmed page. Same content and order as the phone sheet.

The Round 1 boards ([categories](https://claude.ai/artifact/9i9geYUewL1fMk9SqzRw9B#artboard-R1-categories), [summary](https://claude.ai/artifact/9i9geYUewL1fMk9SqzRw9B#artboard-R1-summary), [is this normal](https://claude.ai/artifact/9i9geYUewL1fMk9SqzRw9B#artboard-R1-pace), [budget](https://claude.ai/artifact/9i9geYUewL1fMk9SqzRw9B#artboard-R1-budget)) show where each Option A part came from. The variants marked recommended on them are the ones described above.

## Rules

### Period

- **URL.**
  - The period is held in the existing `from` and `to` search params (`YYYY-MM-DD`, local dates).
  - With neither param, the period is **This month**.
  - If only one is present, or either is invalid, the page falls back to This month and drops the params.
  - Custom shows the existing messages (`analytics.filters.bothDates`, `invalidDates`, `startAfterEnd`, `endInFuture`) under the From/To inputs and doesn't change the URL until the inputs are valid.
  - Reload keeps the period. Every other piece of page state is local and resets on reload: the toggle, Show all, the member filter, open tooltips and the detail panel.
- **Presets.** "Today" is the device's local date.

  | Preset | from | to |
  | --- | --- | --- |
  | This month | 1st of the current month | today |
  | Last month | 1st of the previous month | last day of the previous month |
  | 3 months | 1st of the month two months before the current one | today |
  | Year to date | 1 January of the current year | today |
  | 12 months | 1st of the month eleven months before the current one | today |

  Custom keeps the last valid range and opens the inputs.

- **Highlighted chip.** A chip is highlighted when `from`/`to` equal that preset's range for today. If none matches, no preset is highlighted unless the inputs are open, in which case Custom is highlighted. When two presets give the same range, the first in the chip order wins: in January, This month beats Year to date (label "January 2027", arrows move by 1 calendar month); in December, Year to date beats 12 months (label "2026", arrows move by a year).
- **Arrows.** ‹ and › move the period by its own size:
  - **Calendar months:** the period starts on the 1st and ends on the last day of a month, or on today in the current month. One month moves by 1 calendar month, 3 months by 3, and 12 months by 12; the new period is always made of whole months.
  - **Year:** Year to date or a whole calendar year moves to the whole previous or next calendar year.
  - **Custom:** any other range moves by its length in days.
  - Moving forward into the current month (or year) ends the period on today.
  - › is disabled when the period already includes today.
  - ‹ is never disabled.
- **Period label.**
  - A single calendar month: "December 2026" (`formatMonth`).
  - A whole calendar year, or Year to date: "2026".
  - Anything else: "1 Sep – 4 Dec 2026". The year is shown once if both dates share it, otherwise on both dates.
  - **Sub-label**, only when the period ends today and its calendar unit isn't over yet: "{1–4 Dec} · so far" for the elapsed range.

### Previous period and changes

- **Previous period.**
  - **Calendar-month or year period:** the same number of calendar months immediately before it.
  - **Period still in progress:** the previous period is cut to the same elapsed length. Day *n* maps to day *n* of the previous unit, clamped to that unit's last day. So 1–4 Dec is compared with 1–4 Nov, 1 Oct–4 Dec with 1 Jul–4 Sep, and Year to date to 4 Dec 2026 with 1 Jan–4 Dec 2025.
  - **Custom range:** the same number of days immediately before it.
- **Naming the previous period** ("vs {p}"):
  - a whole month: its name ("vs November");
  - a whole year: the year;
  - anything else, including cut-off ranges: the date range ("vs 1–4 Nov", "vs 2 Jun – 31 Aug").
- **Change %** = (current − previous) ÷ |previous| × 100, rounded to a whole number.
  - The sign is shown as "+" or "−" (U+2212). 0 shows as "0%" with a flat arrow.
  - Shown as "—" when the previous value is 0 or the change can't be worked out.
- **No previous data.** When the previous period has no live entries at all (no expenses and no income):
  - each summary change line shows "No data for {p}";
  - category rows show "—";
  - the pace chart drops its dashed line.
- **Good and bad.**
  - Spent, Avg per day and spending-category changes: going down is good.
  - Income, Net and income-category changes: going up is good.
  - Good arrows use `--chart-positive`, bad arrows `--chart-negative`, and 0 uses `--muted-foreground`.
  - **Only the arrow is coloured.** The % and the "vs …" text stay in the foreground and muted-foreground colours. The arrow direction and the sign carry the meaning without colour.

### Figures

- **Currency and pending entries.** All amounts are in the main currency. Entries still waiting for an exchange rate are left out of every figure on the page (ADR one-currency-at-a-time) and counted in the pending note, which uses the existing `common.pendingEntries` plural.
- **Spent** = the sum of live expenses dated within the period.
- **Income** = the sum of live income dated within the period.
- **Net** = Income − Spent, shown with "+" when positive and "−" when negative.
- **Savings rate** = Net ÷ Income × 100, rounded.
  - "Saved {p}%" when Net ≥ 0.
  - "Spent {p}% more than earned" when Net < 0, where p = |Net| ÷ Income × 100.
  - Not shown when Income = 0.
- **Avg per day** = Spent ÷ the number of days in the period up to and including today. The previous period's average uses its own length.

### Where it went

- **Rows.**
  - Spending lists the expense categories with an amount above 0 in the period; Income does the same for income categories.
  - Sorted by amount, high to low; ties by name (`localeCompare` in the UI language).
  - Entries without a valid category are grouped as "Other" (`analytics.other`), as today. The Other row opens the detail like any row; its icon is the muted circle with no emoji, and its "See all transactions" links to `/transactions?from=<from>&to=<to>` with no `category` param.
- **Share.** Share = row amount ÷ the total of the shown list × 100, rounded. Below 1, it shows as "<1%".
- **Show all.** Shows the first 8 rows. With more than 8, "Show all ({n})" (n = number of rows) expands the list in place and becomes "Show less"; it resets on a period change.
- **Toggle.**
  - Starts on Spending.
  - Starts on Income instead when the period has income but no expenses.
  - A user's choice holds until reload, but resets to that default when the period changes.
- **New / —.** "New" when the category had 0 in a previous period that has entries; "—" when the previous period has none.

### Spending pace

- **Axes.** x is the day index of the period (1…its length); y is cumulative Spent.
- **Lines.**
  - The current line is drawn from day 1 to today's index, or to the end for a past period. Days after today aren't drawn.
  - The previous period's line covers its own whole length. When its length differs, the x axis spans the longer of the two.
- **Caption.**
  - **In-progress period:** compares cumulative spending at today's index. "{a} less than by this day in {p}" with a ↓ in `--chart-positive`; "{a} more …" with a ↑ in `--chart-negative`; "Same as by this day in {p}" when equal.
  - **Complete period:** compares totals. "{a} less than in {p}" / "{a} more than in {p}" / "Same as in {p}".
  - {p} names the previous period with the same rule as "vs", except that a cut-off month uses the month name ("November").
- **Edge cases.**
  - No previous data: the caption is "No {p} data to compare with yet" (e.g. "No November data to compare with yet").
  - No spending in the period: the card shows only "No spending in this period".

### Income vs spending by month

- **Months.** The 12 calendar months ending with the month that contains the period's `to`. Each month's income and spending are worked out in memory from all live entries, in the main currency.
- **Highlight.** The months that overlap the period are highlighted.
- **Net line.** One point per month with any entry.
- **Average-spending line.** The mean of Spent over the **full months** in the window, counted from the first month with a live entry in the space (whole space, member filter ignored; the amounts themselves follow the member filter). The month in progress is excluded.
  - It is drawn only when there are at least 3 such months.
- **Footer.** n = the full months counted as above; k = how many of them had Spent > Income.
  - n ≥ 3: "Spent more than earned in {k} of {n} full months" (plural forms), and no other footer line.
  - n = 1 or 2: only "The average line appears after 3 full months".
  - n = 0: no footer.

### Budget history

- **When shown.** Only when the space has at least one budget. With no budgets the card is not rendered, and it leaves no gap on desktop either.
- **Rows.** One row per budgeted expense category, sorted by limit, high to low; ties by name.
- **Columns.** The 6 calendar months ending with the month that contains the period's `to`.
- **Cell value.** Spent in that category in that month ÷ **the current monthly limit** (no per-range scaling), as a rounded %.
- **Cell state.**
  - **Over:** Spent > limit.
  - **In progress:** the month is the current month and it isn't over.
  - **Under:** everything else.
  - A month that ends before the space's first live entry (whole space, member filter ignored) shows "–" with a dashed border. A later month with no spending in that category shows "0%" in the Under state.
- **Tap.** Tapping a cell shows "{category} · {month}", "{spent} of {limit} {currency}", and "{x} over" in `--chart-negative` when over, or "{x} left" when not. Only one tooltip is open at a time; tapping elsewhere closes it. On desktop it also opens on hover.

### Largest expenses

- **Rows.** The 5 live expenses in the period with the highest main-currency amount; ties go newest first (date, then `createdAt`).
- **Text.** The description, or the category name when there's no description, with "{formatDay} · {category}" below it.
- **Opening.** A row opens `/transactions?edit=<id>`, the existing edit drawer.
- **Edge cases.** Hidden when the period has no expenses. With fewer than 5, it shows what exists.

### Category detail

- **Opening and closing.**
  - Opened by a category row; local state, not in the URL.
  - Closed by the close button, the backdrop, Escape or the system back gesture.
  - Below 1024 px (`lg`, the page's own layout switch) it's a bottom sheet; from 1024 px it's a 440 px right panel. This deliberately differs from `ExpenseDrawer`'s 640 px switch, so tablets get the bottom sheet.
- **Stats** (the window is the 12 calendar months ending with the month that contains the period's `to`, as in the monthly chart):
  - **Average per month** = the mean of the category's monthly amounts over the full months in that window, counted from the first month with a live entry in the space (whole space, member filter ignored). Months with 0 for this category count. The sub-label names those months ("Jan–Nov 2026").
  - **This period vs average**, only when the period is exactly one calendar month:
    - the category's amount in the period;
    - "{p}% of your monthly average", where p = amount ÷ average × 100, rounded;
    - for a month in progress, also "· {d} of {n} days so far".
    - For any other period this tile is not shown, and Average per month takes the full width.
  - With fewer than 1 full month there is no average. The tile shows "—" and the chart has no average line.
- **Bars.** One per month in the window.
- **Top descriptions.**
  - The category's entries in the period, grouped by description: trimmed, case-insensitive, with accents kept. A group shows the spelling of its most recent entry.
  - An empty description is a group of its own, shown as "No description".
  - Each group shows its count ("{n}×") and total. Sorted by total, high to low; ties by count, then name. Top 5.
- **Largest entries.** The top 5 entries of the category in the period, by amount; ties newest first. Expense rows open `/transactions?edit=<id>`.
  - Income has no edit URL today (`/income` has no `edit` param), so in an income category's detail the rows are not links.
- **See all transactions.**
  - For an expense category, links to `/transactions?category=<id>&from=<from>&to=<to>`. This needs new search params on `/transactions` (see API).
  - For an income category, links to `/income` with no filter.

### Members (Family)

- **When shown.** Only in a Family space, and only while the member filter is "All".
- **Content.** "Expenses" lists each member's total of the expenses they paid in the period; "Income" lists the income they received. Rows are sorted by amount, high to low, with the % of that block's total. A member with 0 is left out of that block.
- **Member filter.**
  - Applies to every figure on the page, including the previous period, the 12-month chart, budget history and the category detail. The pending note is not affected.
  - Its options are the existing `memberFilterOptions`.
  - It resets to All when the space changes, as today.
  - When the segments don't fit the width, the control scrolls sideways.

### Read-only and errors

- Analytics only reads data, so it behaves the same in a read-only Family copy.
- A failed query shows `QueryErrorState` with Retry in place of everything below the period bar.

## States

| State | Phone | Desktop |
| --- | --- | --- |
| Normal | Artboard 1 | Artboard 10 |
| Category detail open | Artboard 2 | Artboard 11 |
| Loading | Artboard 7: period bar live, three skeleton cards, hidden "Loading analytics" status. Changing only the member filter keeps the old content on screen while it loads (as today). | Same skeletons in the grid shape: a full-width summary skeleton, then two side by side. |
| New user (~2 weeks, no previous data) | Artboard 3 | Same rules in the desktop grid. |
| Empty period | Artboard 4. "Go to this month" sets the period to This month. | Empty card full width, then the monthly card. |
| Income only | Artboard 5 | Same: pace card with "No spending in this period", no Largest expenses cell. Budget history moves to the left column. |
| No budgets | Budget history not rendered. | Same; Largest expenses takes the left column. |
| One entry | One category row (100%), a one-point pace line, one Largest expense row. | Same. |
| No entries in the space at all | Same as Empty period, and the monthly chart shows no bars. | Same. |
| Family, member filter | Artboard 6; with a member selected, the Members card is hidden. | Members card in the left column of the last row. |
| Ukrainian | Artboard 8: labels wrap, never truncated. | Same rule. |
| Dark | Artboard 9 | Dark tokens; no new colours. |
| Pending entries | One-line note under the summary; hidden at 0. | Same, under the summary row. |
| Error | `QueryErrorState` with Retry under the period bar. | Same. |
| Signed out / locked | Landing page (unchanged). | Same. |

## Components

- **Reused:**
  - `src/components/ui/card`, `ui/sheet`, `ui/tabs` (Spending/Income toggle and preset control), `ui/button`, `ui/badge` ("New").
  - `src/components/ConversionPendingNote.tsx`, `src/components/QueryErrorState.tsx`, `PageContainer`.
  - `src/lib/localAnalytics.ts` (`computeRangeAnalytics`, called for the period and for the previous period).
  - `src/lib/memberStats.ts` (`filterByMember`, `memberFilterOptions`).
  - Format helpers in `src/i18n/format.ts` (`formatMoney`, `formatShortMoney`, `formatDay`, `formatMonth`, `formatShortMonth`).
  - Validation from `AnalyticsFilters.tsx` (its messages move into the new period bar).
- **New** (all under `src/components/analytics/`, so the chart-colour guard covers them):
  - period bar
  - summary card
  - category ranked list
  - pace chart (Recharts `LineChart`)
  - income-vs-spending chart (Recharts `ComposedChart`: two `Bar`s, a `Line`, a `ReferenceLine`)
  - budget heat grid (HTML grid, not Recharts)
  - largest expenses list
  - members card
  - category detail (sheet / panel content, with a Recharts `BarChart` + `ReferenceLine`)
  - the segmented member control (replaces the native-select `MemberFilter` on this page only)
- **Made unused** (delete together with their tests if nothing else uses them):
  - `CategoryDonutChart.tsx`: also remove its exemption from `src/test/chartColourGuard.test.ts`.
  - `TimelineBarChart.tsx`, `BudgetVarianceBarChart.tsx`, `MemberBreakdown.tsx`, `AnalyticsFilters.tsx`.
  - `src/components/index/DashboardStats.tsx`: also remove it from the guard's file list.
  - The `StatCard` function inside the route.
  - `MemberFilter.tsx` stays if other pages use it.

## API

- **No server or storage change.** Everything is computed in memory from local data.
- **New:** a previous-period computation (a second `computeRangeAnalytics` call), monthly income and spending series for 12 months, and per-category monthly series and description groups for the detail view.
- **New `/transactions` search params:** `category` (category id), `from`, `to` (`YYYY-MM-DD`).
  - They filter the list to live expenses in that category and date range, and show one removable chip, "{category} · {range}", above the list. Removing the chip clears all three params.
  - Invalid values are dropped.
  - They don't combine with `add`/`edit` (an `edit` param still wins, as today).
- **Analytics search:** `from`, `to` only (unchanged names, new default).

## Copy

New keys (under `analytics` unless noted). `{p}` is a period name, `{a}` a money amount.

| Key | en | uk |
| --- | --- | --- |
| `analytics.period.thisMonth` | This month | Цей місяць |
| `analytics.period.lastMonth` | Last month | Минулий місяць |
| `analytics.period.threeMonths` | 3 months | 3 місяці |
| `analytics.period.yearToDate` | Year to date | З початку року |
| `analytics.period.twelveMonths` | 12 months | 12 місяців |
| `analytics.period.custom` | Custom | Свій період |
| `analytics.period.previous` | Previous period | Попередній період |
| `analytics.period.next` | Next period | Наступний період |
| `analytics.period.soFar` | {range} · so far | {range} · поки що |
| `analytics.income` | Income | Доходи |
| `analytics.net` | Net | Залишок |
| `analytics.saved` | Saved {p}% | Заощаджено {p}% |
| `analytics.overspent` | Spent {p}% more than earned | Витрачено на {p}% більше, ніж зароблено |
| `analytics.avgPerDay` | Avg per day | У середньому за день |
| `analytics.vs` | vs {p} | проти {p} |
| `analytics.noDataFor` | No data for {p} | Немає даних за {p} |
| `analytics.whereItWent` | Where it went | Куди пішли гроші |
| `analytics.spending` | Spending | Витрати |
| `analytics.new` | New | Нова |
| `analytics.showAll` | Show all ({n}) | Показати всі ({n}) |
| `analytics.showLess` | Show less | Згорнути |
| `analytics.pace.title` | Spending pace | Темп витрат |
| `analytics.pace.lessByDay` | {a} less than by this day in {p} | На {a} менше, ніж на цей день у {p} |
| `analytics.pace.moreByDay` | {a} more than by this day in {p} | На {a} більше, ніж на цей день у {p} |
| `analytics.pace.sameByDay` | Same as by this day in {p} | Стільки ж, як на цей день у {p} |
| `analytics.pace.less` | {a} less than in {p} | На {a} менше, ніж у {p} |
| `analytics.pace.more` | {a} more than in {p} | На {a} більше, ніж у {p} |
| `analytics.pace.same` | Same as in {p} | Стільки ж, як у {p} |
| `analytics.pace.noPrevious` | No {p} data to compare with yet | Ще немає даних за {p} для порівняння |
| `analytics.noSpending` | No spending in this period | У цьому періоді витрат немає |
| `analytics.monthly.title` | Income vs spending | Доходи й витрати |
| `analytics.monthly.last12` | Last 12 months | Останні 12 місяців |
| `analytics.monthly.avgSpending` | Avg spending | Середні витрати |
| `analytics.monthly.overMonths` (plural on n) | one: `Spent more than earned in {k} of {n} full month`; other: `Spent more than earned in {k} of {n} full months` | one: `Витрати перевищили доходи у {k} з {n} повного місяця`; few/many/other: `Витрати перевищили доходи у {k} з {n} повних місяців` |
| `analytics.monthly.avgLater` | The average line appears after 3 full months | Лінія середнього з’явиться після 3 повних місяців |
| `analytics.budget.title` | Budget history | Історія бюджетів |
| `analytics.budget.under` | Under limit | У межах ліміту |
| `analytics.budget.over` | Over limit | Понад ліміт |
| `analytics.budget.inProgress` | In progress | Триває |
| `analytics.budget.note` | Past months are compared with today’s limits. | Минулі місяці порівнюються з поточними лімітами. |
| `analytics.budget.ofLimit` | {spent} of {limit} | {spent} з {limit} |
| `analytics.budget.overBy` | {a} over | на {a} більше |
| `analytics.budget.left` | {a} left | залишилось {a} |
| `analytics.largest` | Largest expenses | Найбільші витрати |
| `analytics.members.title` | Members | Учасники |
| `analytics.members.expenses` | Expenses | Витрати |
| `analytics.members.income` | Income | Доходи |
| `analytics.detail.avgPerMonth` | Average per month | У середньому за місяць |
| `analytics.detail.thisVsAvg` | This period vs average | Цей період і середнє |
| `analytics.detail.ofAvg` | {p}% of your monthly average | {p}% від вашого середнього за місяць |
| `analytics.detail.daysSoFar` (plural on n) | one: `{d} of {n} day so far`; other: `{d} of {n} days so far` | one (n = 21, 31): `Минуло {d} з {n} дня`; few/many/other: `Минуло {d} з {n} днів` |
| `analytics.detail.avgLabel` | avg {a} | сер. {a} |
| `analytics.detail.topDescriptions` | Top descriptions | Найчастіші описи |
| `analytics.detail.largestEntries` | Largest entries | Найбільші записи |
| `analytics.detail.noDescription` | No description | Без опису |
| `analytics.detail.times` | {n}× | {n}× |
| `analytics.detail.seeAll` | See all transactions | Переглянути всі транзакції |
| `analytics.detail.close` | Close | Закрити |
| `analytics.empty.title` | Nothing recorded in {p} | У {p} нічого не записано |
| `analytics.empty.body` | Pick another period, or add an entry for these dates. | Оберіть інший період або додайте запис за ці дати. |
| `analytics.empty.goNow` | Go to this month | До цього місяця |
| `analytics.loading` | Loading analytics | Завантаження аналітики |
| `transactions.clearFilter` | Clear filter | Скинути фільтр |

Reused: `analytics.title`, `analytics.spent`, `analytics.other`, `analytics.filters.from`, `analytics.filters.to`, `analytics.filters.bothDates`, `analytics.filters.invalidDates`, `analytics.filters.startAfterEnd`, `analytics.filters.endInFuture`, `common.pendingEntries`, `members.member`, `members.all` (or the existing "All" label used by `MemberFilter`).

Ukrainian month names inside sentences ("у листопаді", "у жовтні 2026") need the locative case, and "за листопад" uses the accusative. The uk strings use a separate month-in-sentence form from `Intl` (`month: 'long'` in a date context gives the genitive, "листопада"). A small per-case month table in `uk.ts` is acceptable. The canvas shows the intended uk output: "На 2 490 грн менше, ніж на цей день у листопаді", "Ще немає даних за листопад для порівняння", "У жовтні 2026 нічого не записано".

Removed (when their components go): `analytics.totalSpent`, `totalIncome`, `byCategory`, `spendingByCategory`, `incomeSources`, `incomeByCategory`, `noIncome`, `overTime`, `budgetVsActual`, `budget`, `actual`, `noBudgetData`, `noData`, `noDataForPeriod`, `spentThisMonth`, `filters.showing`, `filters.presetDays`. Keep any key that's still used elsewhere.

## Out of scope

- Changes to Home.
- Refund handling.
- Sankey or flow diagrams.
- Saved or custom reports.
- Net worth.
- Calendar heatmaps.
- AI insights.
- Tags.
- Export.
- Per-month budget limits: past months use today's limit.
- An `edit` URL for income entries.

## Handoff for `/run-dev`

Render review must see:

| Route | State | Look for |
| --- | --- | --- |
| `/analytics` at 390 px | default (This month, seeded data with budgets, a previous month) | Period bar with › disabled. Summary with 4 figures and "vs 1–4 Nov". Category bars (single colour) with change badges. Pace line with dashed previous line. 12-month chart with avg line. Budget heat grid with an over cell (red tint + border, no icon). Largest expenses. Nothing overflows horizontally. |
| `/analytics` at 390 px | category row tapped | Bottom sheet: 2 stat tiles, 12 bars + dashed avg, Top descriptions, Largest entries, See all transactions. |
| `/analytics?from=2026-10-01&to=2026-10-31` at 390 px (or any empty month) | empty period | Empty card + monthly chart only, no preset chip highlighted. |
| `/analytics` at 390 px | uk locale | Labels wrap, no truncation, uk plurals. |
| `/analytics` at 390 px | dark scheme | Dark tokens only; arrows readable. |
| `/analytics` at 1280 px | default | Summary as one row of 4. Grid: categories \| pace, monthly full width, budget \| largest. |
| `/analytics` at 1280 px | category row clicked | 440 px right panel. |
| `/transactions?category=<id>&from=…&to=…` at 390 px | filtered | Only that category in range; removable chip. |

The Architect must not:
- Add a server endpoint or a storage key.
- Put the detail panel, toggle or member filter in the URL.
- Mount the page twice for phone and desktop (one DOM, `lg:` placement).
- Use colours other than the tokens, or a per-category palette.
- Scale budget limits to the range in Budget history (the cell compares a whole month with the monthly limit).

## Open questions

- None known.
