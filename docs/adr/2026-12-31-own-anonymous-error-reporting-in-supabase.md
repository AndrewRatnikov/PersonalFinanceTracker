# Own anonymous error reporting in Supabase: a fixed allowlist of fields, on by default with a switch

- **Status:** Accepted
- **Date:** 2026-12-31
- **Source:** orchestrator run `run_20261231_224459` (anonymous, privacy-safe error reporting); the own reporter, the default and the field list come from the task text
- **Code:** `src/lib/errorReport.ts`, `supabase/migrations/20270101000000_client_errors.sql`, `src/lib/appSettings.ts`, `src/components/settings/ErrorReportsCard.tsx`, `src/content/legal/en.ts`, `src/content/legal/uk.ts`

## Context

Sync and Family are live, and failures on users' devices were invisible. The go-live checklist asked to watch client error reports that did not exist. The Privacy page promises no analytics and no trackers, and the app holds encrypted financial data, so a report must not be able to carry any of it. The free tier spec (§10) rules out analytics or telemetry on user data.

## Decision

- **Own reporter, no third party.** `src/lib/errorReport.ts` posts to the Supabase function `report_client_errors`. It is the only non-test source file that may name that function (guard test).
- **Field allowlist, checked twice.** `buildReport` returns only `source`, `name`, `code`, `route`, `app_version`, `build`, `online`, `standalone`, `lang`, `browser`, `os`, `flags` and `frames`. It never reads an error's message or cause. `route` is the router's `routeId`, never the URL. `frames` are at most 5 positions in this origin's `/assets/*.js`. A `DecryptError` sends the category of its storage key (for example `expenses_chunk`), not the key. The SQL function drops any item with an unknown key or a value outside its patterns.
- **Nothing identifies the sender.** No user, device or IP column. The request carries the anon `apikey` only, with no `Authorization` header, `credentials: 'omit'` and `referrerPolicy: 'no-referrer'`.
- **Write-only storage.** `client_errors` has RLS with no policies and no grants to `public`, `anon` or `authenticated`. `anon` and `authenticated` may only execute the `SECURITY DEFINER` function. The operator reads the view `client_error_summary` in the dashboard or SQL editor.
- **Limits.** Client: 2 s batching, each fingerprint (`source|name|code|route|first frame`) once and at most 20 reports per page load, no retry. Server: first 20 items per call, rows older than 30 days deleted on a later call (at most 1,000 each time), nothing inserted while more than 50,000 rows are under 24 hours old.
- **What is reported.** Unexpected errors only. `isExpectedError` filters wrong password or recovery key, unlock throttling, cancelled passkey, wrong-secret or invalid backup files, network and offline errors, unavailable rates, read-only space, validation errors and `AbortError` / `NotAllowedError`. A sync cycle that ends in a problem status is reported even without a thrown error (`SyncStatusError`). A Family run reports only an error that ends it, not ones it recovers from.
- **On by default**, with a per-device switch in Settings → Data (`errorReports` in plaintext `meta:settings`, missing = on). A setting that can't be read counts as off. It is read from storage again for every report and every send, not cached, so a change in another tab is followed. Turning it off discards reports still waiting.
- **Off** in tests, in development (unless `VITE_ERROR_REPORTS_DEV=true`) and without the Supabase URL or anon key.
- The Privacy page has an `error-reports` section in both languages, and no longer says that nothing is sent to our servers without an account.

## Alternatives considered

- **Sentry or PostHog.** Rejected: a new third-party processor and script, which the Privacy page rules out. Supabase and Vercel are already listed.
- **Opt-in.** Rejected: hardly anyone would turn it on, so failures would stay invisible.
- **Send error messages or full stacks.** Rejected: they can contain user data.
- **Cache the setting in the module**, as the task suggested. Rejected: following a change made in another tab would need cache invalidation, and reports are rare enough that re-reading costs nothing.

## Consequences

- A new field has to be added to `buildReport`, the SQL function, `docs/db.md` and both Privacy texts. The server drops items with keys it doesn't know, so the migration has to be applied first.
- Reports fail silently until the migration is run in production.
- Without messages, a report gives a class name, a code, a page and minified positions. There are no source maps or de-minification.
- The anon key is public, so anyone can post fake rows. The validation, batch limit, retention and daily cap limit the damage, but a flood can use up the cap and hide real reports for a day.
- There is no scheduled cleanup: rows older than 30 days stay until another report arrives.
- The table stores no IP address, but Supabase's technical request logs apply as for any request (the Privacy page says so).
- Normal states such as `paused`, `device-removed` or not signed in are reported and may dominate the summary; filter by name `SyncStatusError`.
- A Family rotation that keeps failing as `rotation-pending` is not reported. Neither are errors raised before the app has mounted, nor errors that code catches and only logs.
- Visitors without a vault have reporting on and cannot reach the switch yet.
- `build` is `dev` unless Vercel exposes `VERCEL_GIT_COMMIT_SHA` to the build.
- **Open:** the Privacy page says important changes are announced in the app before they apply. This change adds default-on collection with no such notice; the owner has not decided whether one is needed.
