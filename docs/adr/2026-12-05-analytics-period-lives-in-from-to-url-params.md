# The Analytics period lives only in `from` / `to`; This month is the param-less default

- **Status:** Accepted
- **Date:** 2026-12-05
- **Source:** orchestrator run `run_20261205_155717` (analytics redesign; settled in the PRD assumptions after the PRD ambiguity review)
- **Code:** `src/lib/analyticsPeriod.ts`, `src/routes/analytics.tsx`

## Context

The page needs a shareable, back-button-friendly period with presets, custom ranges and previous/next arrows. A bookmark of "this month" must not turn into a stale fixed range the next month.

## Decision

The period is the `from` and `to` search params, validated by `validateAnalyticsSearch(raw, today)`. Both must be real `YYYY-MM-DD` dates, `from <= to` and `to <= today`; otherwise the search is `{}` and the period is This month. This month (the chip and "Go to this month") clears both params, so it stays live. Every other preset, Custom and the arrows write literal dates (a push navigation). TanStack does not rewrite the URL after `validateSearch`, so an effect compares `window.location.search` with the sanitised search (`hasDroppedParams`) and replaces the URL when params were dropped or changed. `periodKind` derives whether a range is calendar months, a year or custom days from the dates alone, which decides arrow steps, labels and the previous period.

## Alternatives considered

- Write dates for This month too. Rejected: a bookmark would reopen as a fixed past range with no chip highlighted.

## Consequences

- `/analytics` always means the current month; the URL never carries values the page ignores.
- Any test rendering the page must stub `Route.useSearch()` and `Route.useNavigate()`.
- Edge ties are fixed by rule: in January This month wins over year-to-date, in December year-to-date wins over twelve months.
