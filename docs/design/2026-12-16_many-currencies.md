# Many currencies: investigation and proposal

Status: proposal, not implemented. Written against `main` at da5fc07.

## TL;DR

- Today the app supports exactly UAH, USD and EUR. Widening the list is not just a constant change: three things break as soon as a fourth code is added (rates, sync with older app versions, the pickers).
- Proposal: support every active ISO 4217 currency (about 160 codes). Each space keeps a short "Your currencies" list, used for the quick buttons. Everything else is behind a searchable "More…" list.
- Names and symbols come free from the browser (`Intl.DisplayNames`, `Intl.NumberFormat`), in both English and Ukrainian. Nothing needs translating by hand.
- Rates: keep the NBU as the first source, so every UAH figure stays exactly as it is today. Add **Frankfurter v2** (free, no key, open source) for currencies the NBU doesn't publish. Frankfurter blends 219 currencies from more than 100 central banks, with history by date.
- Ship it in two releases. Release 1 makes the app tolerate unknown codes; release 2 lets users pick them. Otherwise an older app version that syncs a record using a new main currency stops syncing.

## How it works today

| Area | Where | What it assumes |
| ---- | ----- | --------------- |
| The list | `src/lib/domain.ts` | `type Currency = 'UAH' \| 'USD' \| 'EUR'`, `CURRENCIES`, `isCurrency`, `DEFAULT_MAIN_CURRENCY = 'UAH'` |
| Validation | `src/lib/schemas.ts` (`z.enum(CURRENCIES)` ×3), `localImport.ts` (3 checks), `expenseDraft.ts` (URL param), `categories.ts`, `settings.ts`, `backup.ts`, `move.ts`, `db/syncApply.ts` | Anything not in the list is invalid |
| Rates | `src/lib/rates/nbu.ts`, `rates/index.ts` (single swap point), `rates/types.ts` (`RateTable.perBase`, `crossRate`) | NBU, base UAH |
| Conversion | `src/lib/conversion.ts`, `money.ts` | `crossRate(table, from, main)`. A missing rate leaves the entry pending |
| Pickers | `CurrencyPicker` (segmented buttons: expense, income and recurring drawers, desktop Home form), `CurrencyPill` (phone Home form), native `<select>` in `GeneralTab` (main currency) and `CategoryRow` (category default) | Three buttons fit in a row |
| Formatting | `src/i18n/format.ts` | Always 2 decimals. The code is shown as text, except "грн" for UAH in Ukrainian |
| Amount input | `expenseDraft.ts` `AMOUNT_RE` (`\d{1,9}(\.\d{1,2})?`), `parseAmount`, rounding to cents in `recurrence.ts` and `localAnalytics.ts` | 2 decimals |
| Storage | Records keep `currency` as a string | Nothing to migrate |

49 non-test files use the `Currency` type, and 78 test files mention `'USD'` or `'EUR'`.

## What breaks when you add a currency

1. **Rates stop for everyone.** `parseResponse` in `nbu.ts` accepts a day only when *every* code in `CURRENCIES` has a rate. Otherwise it steps back a day, up to 7 days, and then fails. Add one code the NBU doesn't publish, and no entry ever converts, even UAH ↔ USD.
2. **Older app versions stop syncing.** `isValidIncoming` in `db/syncApply.ts` checks the settings record with `isCurrency(data.mainCurrency)`. `applyIncomingRecords` validates the whole batch first and throws on one bad record. So when a newer device sets PLN as main currency, every device still on the old build fails each pull, both personal sync and Family. Expense and income records aren't checked for currency, so an older build stores them and shows the code with the conversion pending. Editing such an entry there fails validation.
3. **The pickers don't scale.** A segmented row of 160 buttons, or a 160-option native select, is unusable, especially in the phone Home form, where focus and keyboard handling are tuned carefully (see CLAUDE.md, Home add flow).
4. **Decimals are wrong for some currencies.** JPY, KRW and others have 0 decimals. KWD, BHD, OMR, JOD, TND, LYD and IQD have 3. Display and input both assume 2.

## Rate sources compared

| Source | Currencies | History by date | Key | Official? | Notes |
| ------ | ---------- | --------------- | --- | --------- | ----- |
| NBU (today) | Its official daily list: a few dozen codes plus SDR and metals | Yes | No | Yes, the legal UAH rate | Keep it for what it covers |
| **Frankfurter v2** (`api.frankfurter.dev/v2/rates?base=UAH&date=YYYY-MM-DD`) | 219 currencies plus 39 other assets, from 100+ central banks (the NBU is one of them) | Yes, back to 1948 | No | Blend of official rates | Free, including commercial use. Rate-limited for abuse only. Open source, can be self-hosted with Docker. For a date with no data, returns the latest rate within 14 days and says which date it used. Blends can be revised for up to about a month |
| fawazahmed0 currency-api (jsDelivr) | 200+, including crypto | Yes (date in URL) | No | No (undisclosed sources) | No rate limits. Criticised for undisclosed data sources and missing days |
| open.er-api.com (ExchangeRate-API open access) | about 166 | **No** (latest only on the free tier) | No | No | Attribution required, rate-limited. History needs a key |
| ECB (directly or Frankfurter's ECB provider) | about 30 | Yes | No | Yes | Too few currencies |

The app converts each entry at the rate *for its date*, so history by date is required. Only Frankfurter combines that with official sources and broad coverage.

## Proposal

### 1. The list
- One generated file, `src/lib/currencies.ts`, with a fixed list of active ISO 4217 codes and each code's minor units (0 / 2 / 3). Generate it once from `Intl.supportedValuesOf('currency')` (162 in Node 22) plus `resolvedOptions().maximumFractionDigits`, and commit the result. Don't read `Intl.supportedValuesOf` at runtime: browsers differ, and every synced device must agree on what is valid.
- `Currency` becomes `string` with a type guard (`isCurrency` checks the list). The old literal union goes away. `DEFAULT_MAIN_CURRENCY` stays `'UAH'`.
- `z.enum(CURRENCIES)` keeps working with the bigger list.
- Out of scope for now: crypto and metals. They aren't ISO currencies, need 8 decimals and have volatile rates.

### 2. Names, symbols, decimals
- `currencyName(code, lang)` uses `Intl.DisplayNames(lang, { type: 'currency' })`, for example "польський злотий" / "Polish Zloty". It falls back to the code.
- Keep the code-after-amount style ("12.50 PLN"), with "грн" kept for UAH in Ukrainian. Symbols such as zł or ₾ can appear in the picker list as a hint, from `formatToParts` with `narrowSymbol`.
- `formatAmount` / `formatMoney` / `formatShortMoney` use the currency's minor units, so "1 500 JPY" and "1.250 KWD". Totals in the main currency follow the main currency's digits.
- Amount input allows as many decimals as the currency has (0, 2 or 3). Storage stays a plain number.

### 3. "Your currencies" plus a searchable list
- New synced setting `currencies: Currency[]` in the space's `syncedSettings` record. It's additive: older builds ignore unknown fields, and the record already syncs per space. The default is the main currency plus whichever of UAH/USD/EUR it has used, so existing users see no change.
- `CurrencyPicker` and `CurrencyPill` show "Your currencies" (up to about 5) plus a **"More…"** item. "More…" opens one shared `CurrencySearchSheet` (a `Sheet`, search by code and by English or Ukrainian name, recently used at the top). Picking a code from there selects it and adds it to "Your currencies".
- Settings → General gets a "Your currencies" card: add, remove and reorder. The main currency can't be removed. The main-currency select and the `CategoryRow` select switch to the same search sheet.
- Phone Home form: opening the sheet must not break the keyboard rules. Picking a currency returns focus to Amount inside the tap handler.

### 4. Rates
- `parseResponse` is no longer all-or-nothing. A table holds whatever rates the day has. `getRates(date, needed)` steps back only while a currency in `needed` is missing; `needed` is the main currency plus the entry currencies in that run.
- New composite provider in `rates/index.ts`. It tries the NBU first (one request per date, as today, with unchanged figures and `source: 'nbu'`). For needed codes the NBU doesn't publish, it asks `frankfurter` (`/v2/rates?base=UAH&date=…&quotes=<missing>`) and merges the result into the same UAH-based table. Each entry's `conversion.source` records which provider supplied its rate. The existing per-run cache, concurrency limit, retries and `credentials: 'omit'` / no-referrer apply to both.
- The settings switch "Fetch exchange rates from the National Bank of Ukraine" becomes "Fetch exchange rates (National Bank of Ukraine, Frankfurter)". Update the Privacy page too: only the date and currency codes leave the device.
- Simpler alternative: Frankfurter only, with one provider and one request. UAH figures would then be a blend rather than the NBU's official rate, so they'd differ slightly from today's.

### 5. Rollout (two releases)
- **Release 1 (tolerance only, no new UI):** the generated list, `isCurrency` widened, `isValidIncoming` accepting any listed code, decimals by currency, and the non-all-or-nothing NBU parser. Users can still only pick UAH/USD/EUR.
- **Release 2 (at least a few days later, so installed PWAs have updated):** "Your currencies", the search sheet, the Frankfurter fallback, and the settings and privacy text.
- Even after release 1, an older build that receives an entry in a code it doesn't know only shows it as pending. Nothing is lost.

## Work breakdown

1. Generated list and type change (`domain.ts`, new `currencies.ts`, a guard test that the list is sorted, unique and ISO-shaped). Fix the compile errors in about 49 files, mostly type-only.
2. Decimals per currency in `format.ts`, `AMOUNT_RE` / `parseAmount`, and the rounding helpers. Tests for JPY and KWD in both languages.
3. Tolerant sync and backup validation, plus a two-version simulation test in `src/test/sync/`: a new device sets PLN as main currency, and the old device keeps syncing.
4. NBU parser with `needed`, and the composite provider plus a Frankfurter provider, with injected `fetchJson` in tests (never the real API).
5. `currencies` synced setting, `CurrencySearchSheet`, `CurrencyPicker` / `CurrencyPill` "More…", the Settings card, the two selects replaced. New strings in `en.ts` / `uk.ts` and `npm run i18n:review`.
6. CLAUDE.md (Main currency, Exchange rates, Formatting), the Privacy page, and an ADR.

## Open questions

1. NBU first plus Frankfurter for the rest, or Frankfurter only?
2. Should "Your currencies" be per space (like the main currency) or per device?
3. Should crypto and metals come later or never?
4. Does Frankfurter allow calls from the browser (CORS)? Not verified. Check it first with one `fetch` from the dev build. If it doesn't, put the provider behind a server function (the `rates/index.ts` comment already plans for this) or self-host Frankfurter.

## Sources
- Frankfurter: https://frankfurter.dev (API overview, `/providers/nbu/`, `/methodology/`)
- NBU API instructions: https://bank.gov.ua/admin_uploads/article/Instr_API_KURS_VAL_Full_eng.pdf
- fawazahmed0 exchange-api: https://github.com/fawazahmed0/exchange-api
- ExchangeRate-API open access: https://www.exchangerate-api.com/docs/free
