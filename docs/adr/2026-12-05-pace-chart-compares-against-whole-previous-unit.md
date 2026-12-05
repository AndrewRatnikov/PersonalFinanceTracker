# The pace chart compares against the whole previous unit; change percentages use the cut previous period

- **Status:** Accepted
- **Date:** 2026-12-05
- **Source:** orchestrator run `run_20261205_155717` (analytics redesign; gap in the design found by the Architect)
- **Code:** `src/lib/analyticsPeriod.ts`, `src/lib/analyticsModel.ts`, `src/components/analytics/PaceChart.tsx`

## Context

For an in-progress period (1-4 December), the design asks for a cumulative pace line with the previous period as a dashed line, an x axis spanning the longer of the two, and a caption naming the previous month. It also asks for change percentages against the previous period. If both used the previous period cut to the same length (1-4 November), the pace axis would collapse to four points and the "longer of the two" and month-name rules would mean nothing.

## Decision

Two previous periods exist. `previousPeriod` is cut to the elapsed length (a month's `to` is moved back by the period's month count, day clamped). It drives every change percentage and the "no previous data" test. `previousFullPeriod = previousPeriod(fullPeriod(period))` is the whole previous unit. It drives only the pace chart's dashed line and the caption's name. The caption delta compares the two cumulative lines at today's day index while the period is in progress, and the two totals once it is complete.

## Alternatives considered

- Use the cut previous period for the pace line too. Rejected for the axis problem above.

## Consequences

- The pace chart shows how last month ended, not only how it began.
- Two "previous" definitions exist side by side; code touching either must keep them apart.
