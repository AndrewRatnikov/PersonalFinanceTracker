// No CONTRACT_GAPs: every export, signature and range rule is in the Interface
// Contract (module analyticsPeriod) and the design's Rules / Presets sections.
//
// "today" is always passed in, so nothing here depends on the clock, except the
// todayIso tests which pass an explicit Date. The language is pinned to English
// (or passed explicitly) and expected strings come from the format helpers
// where the contract does not spell the text out.

import { beforeEach, describe, expect, it } from 'vitest'

import {
  PRESETS,
  canGoForward,
  elapsedDays,
  formatPeriodLabel,
  formatPeriodLabelIn,
  formatPeriodName,
  fullPeriod,
  hasDroppedParams,
  highlightedPreset,
  isInProgress,
  isIsoDate,
  isSingleMonth,
  isWholeMonth,
  isWholeYear,
  periodDays,
  periodFromSearch,
  periodKind,
  periodSubLabel,
  presetPeriod,
  presetSearch,
  previousFullPeriod,
  previousPeriod,
  shiftPeriod,
  todayIso,
  validateAnalyticsSearch,
  validateCustomRange,
} from './analyticsPeriod'
import type { PresetId } from './analyticsPeriod'
import { setLang } from '@/i18n/core'
import { formatMonth } from '@/i18n/format'

const TODAY = '2026-12-04'

beforeEach(() => {
  setLang('en', { persist: false })
})

describe('todayIso', () => {
  it('is the local calendar date of the given Date', () => {
    expect(todayIso(new Date(2026, 11, 4, 23, 30))).toBe('2026-12-04')
    expect(todayIso(new Date(2027, 0, 1, 0, 5))).toBe('2027-01-01')
  })
})

describe('isIsoDate', () => {
  it('accepts a real YYYY-MM-DD date', () => {
    expect(isIsoDate('2026-12-04')).toBe(true)
    expect(isIsoDate('2028-02-29')).toBe(true)
  })

  it('rejects impossible dates, other shapes and non-strings', () => {
    expect(isIsoDate('2026-02-30')).toBe(false)
    expect(isIsoDate('2027-02-29')).toBe(false)
    expect(isIsoDate('2026-1-4')).toBe(false)
    expect(isIsoDate('20261204')).toBe(false)
    expect(isIsoDate('2026-12-04T10:00')).toBe(false)
    expect(isIsoDate('')).toBe(false)
    expect(isIsoDate(20261204)).toBe(false)
    expect(isIsoDate(null)).toBe(false)
    expect(isIsoDate(undefined)).toBe(false)
  })
})

describe('validateAnalyticsSearch', () => {
  it('keeps a valid pair', () => {
    expect(
      validateAnalyticsSearch({ from: '2026-11-01', to: '2026-11-30' }, TODAY),
    ).toEqual({ from: '2026-11-01', to: '2026-11-30' })
  })

  it('a pair ending today is valid, one ending tomorrow is not', () => {
    expect(
      validateAnalyticsSearch({ from: '2026-12-01', to: TODAY }, TODAY),
    ).toEqual({ from: '2026-12-01', to: TODAY })
    expect(
      validateAnalyticsSearch({ from: '2026-12-01', to: '2026-12-05' }, TODAY),
    ).toEqual({})
  })

  it('falls back to {} for a lone from or a lone to', () => {
    expect(validateAnalyticsSearch({ from: '2026-11-01' }, TODAY)).toEqual({})
    expect(validateAnalyticsSearch({ to: '2026-11-30' }, TODAY)).toEqual({})
  })

  it('falls back to {} for invalid values or from after to', () => {
    expect(
      validateAnalyticsSearch({ from: '2026-02-30', to: '2026-03-10' }, TODAY),
    ).toEqual({})
    expect(
      validateAnalyticsSearch({ from: 'soon', to: '2026-03-10' }, TODAY),
    ).toEqual({})
    expect(
      validateAnalyticsSearch({ from: '2026-11-30', to: '2026-11-01' }, TODAY),
    ).toEqual({})
    expect(validateAnalyticsSearch({ from: 5, to: 6 }, TODAY)).toEqual({})
  })

  it('drops every other param', () => {
    expect(
      validateAnalyticsSearch(
        { from: '2026-11-01', to: '2026-11-30', tab: 'x', category: 'c1' },
        TODAY,
      ),
    ).toEqual({ from: '2026-11-01', to: '2026-11-30' })
  })
})

describe('hasDroppedParams', () => {
  const KEYS = ['from', 'to']

  it('is true when the URL has a key that was not kept', () => {
    expect(hasDroppedParams('?from=2026-11-01', {}, KEYS)).toBe(true)
    expect(hasDroppedParams('?from=nope&to=2026-11-30', {}, KEYS)).toBe(true)
  })

  it('is false when the URL is clean or every key was kept', () => {
    expect(hasDroppedParams('', {}, KEYS)).toBe(false)
    expect(
      hasDroppedParams(
        '?from=2026-11-01&to=2026-11-30',
        { from: '2026-11-01', to: '2026-11-30' },
        KEYS,
      ),
    ).toBe(false)
  })

  it('ignores params that are not in the key list', () => {
    expect(hasDroppedParams('?tab=general', {}, KEYS)).toBe(false)
  })
})

describe('periodFromSearch', () => {
  it('an empty search is This month: the 1st to today', () => {
    expect(periodFromSearch({}, TODAY)).toEqual({
      from: '2026-12-01',
      to: TODAY,
    })
    expect(periodFromSearch({}, '2026-09-15')).toEqual({
      from: '2026-09-01',
      to: '2026-09-15',
    })
  })

  it('uses the search dates when both are present', () => {
    expect(
      periodFromSearch({ from: '2026-08-01', to: '2026-08-31' }, TODAY),
    ).toEqual({ from: '2026-08-01', to: '2026-08-31' })
  })
})

describe('presetPeriod and presetSearch', () => {
  it('lists the chips in the documented order', () => {
    expect(PRESETS).toEqual([
      'this-month',
      'last-month',
      'three-months',
      'year-to-date',
      'twelve-months',
    ])
  })

  it('gives the design ranges on 2026-12-04', () => {
    expect(presetPeriod('this-month', TODAY)).toEqual({ from: '2026-12-01', to: TODAY })
    expect(presetPeriod('last-month', TODAY)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(presetPeriod('three-months', TODAY)).toEqual({ from: '2026-10-01', to: TODAY })
    expect(presetPeriod('year-to-date', TODAY)).toEqual({ from: '2026-01-01', to: TODAY })
    expect(presetPeriod('twelve-months', TODAY)).toEqual({ from: '2026-01-01', to: TODAY })
  })

  it('gives different ranges mid-year (2026-09-15)', () => {
    const today = '2026-09-15'
    expect(presetPeriod('last-month', today)).toEqual({ from: '2026-08-01', to: '2026-08-31' })
    expect(presetPeriod('three-months', today)).toEqual({ from: '2026-07-01', to: today })
    expect(presetPeriod('year-to-date', today)).toEqual({ from: '2026-01-01', to: today })
    expect(presetPeriod('twelve-months', today)).toEqual({ from: '2025-10-01', to: today })
  })

  it('last month in January is the whole of December of the year before', () => {
    expect(presetPeriod('last-month', '2027-01-10')).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    })
  })

  it('last month knows the length of February', () => {
    expect(presetPeriod('last-month', '2027-03-05')).toEqual({
      from: '2027-02-01',
      to: '2027-02-28',
    })
    expect(presetPeriod('last-month', '2028-03-05')).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    })
  })

  it('this month writes no params (it stays live), every other preset writes dates', () => {
    expect(presetSearch('this-month', TODAY)).toEqual({})
    expect(presetSearch('last-month', TODAY)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(presetSearch('three-months', '2026-09-15')).toEqual({
      from: '2026-07-01',
      to: '2026-09-15',
    })
    expect(presetSearch('year-to-date', TODAY)).toEqual({ from: '2026-01-01', to: TODAY })
  })
})

describe('highlightedPreset', () => {
  it('names the preset whose range equals the period', () => {
    for (const id of ['this-month', 'last-month', 'three-months'] as Array<PresetId>) {
      expect(highlightedPreset(presetPeriod(id, TODAY), TODAY)).toBe(id)
    }
  })

  it('In December Year to date beats 12 months', () => {
    const period = presetPeriod('twelve-months', TODAY)
    expect(highlightedPreset(period, TODAY)).toBe('year-to-date')
  })

  it('In January This month beats Year to date', () => {
    const today = '2027-01-10'
    expect(highlightedPreset({ from: '2027-01-01', to: today }, today)).toBe('this-month')
  })

  it('12 months is highlighted when nothing earlier matches', () => {
    const today = '2026-09-15'
    expect(highlightedPreset(presetPeriod('twelve-months', today), today)).toBe('twelve-months')
  })

  it('is null when no preset matches', () => {
    expect(highlightedPreset({ from: '2026-10-01', to: '2026-10-31' }, TODAY)).toBeNull()
    expect(highlightedPreset({ from: '2026-12-02', to: TODAY }, TODAY)).toBeNull()
  })
})

describe('periodKind', () => {
  it('one calendar month, in progress or complete', () => {
    expect(periodKind({ from: '2026-12-01', to: TODAY }, TODAY)).toEqual({ type: 'months', months: 1 })
    expect(periodKind({ from: '2026-11-01', to: '2026-11-30' }, TODAY)).toEqual({
      type: 'months',
      months: 1,
    })
  })

  it('several calendar months, ending on a month end or today', () => {
    expect(periodKind({ from: '2026-10-01', to: TODAY }, TODAY)).toEqual({ type: 'months', months: 3 })
    expect(periodKind({ from: '2026-09-01', to: '2026-11-30' }, TODAY)).toEqual({
      type: 'months',
      months: 3,
    })
    expect(periodKind({ from: '2026-01-01', to: '2026-03-31' }, TODAY)).toEqual({
      type: 'months',
      months: 3,
    })
  })

  it('a whole calendar year and Year to date are a year', () => {
    expect(periodKind({ from: '2025-01-01', to: '2025-12-31' }, TODAY)).toEqual({ type: 'year' })
    expect(periodKind({ from: '2026-01-01', to: TODAY }, TODAY)).toEqual({ type: 'year' })
  })

  it('January: This month is a month, not a year', () => {
    const today = '2027-01-10'
    expect(periodKind({ from: '2027-01-01', to: today }, today)).toEqual({ type: 'months', months: 1 })
    expect(periodKind({ from: '2026-01-01', to: '2026-01-31' }, TODAY)).toEqual({
      type: 'months',
      months: 1,
    })
  })

  it('a 12 month range across two years is 12 months', () => {
    const today = '2026-09-15'
    expect(periodKind({ from: '2025-10-01', to: today }, today)).toEqual({ type: 'months', months: 12 })
  })

  it('any other range is custom with its length in days', () => {
    expect(periodKind({ from: '2026-11-05', to: '2026-11-20' }, TODAY)).toEqual({ type: 'custom', days: 16 })
    expect(periodKind({ from: '2026-12-02', to: TODAY }, TODAY)).toEqual({ type: 'custom', days: 3 })
  })
})

describe('periodDays and elapsedDays', () => {
  it('periodDays is inclusive', () => {
    expect(periodDays({ from: '2026-11-01', to: '2026-11-30' })).toBe(30)
    expect(periodDays({ from: '2026-12-01', to: '2026-12-31' })).toBe(31)
    expect(periodDays({ from: TODAY, to: TODAY })).toBe(1)
  })

  it('elapsedDays stops at today for a period in progress', () => {
    expect(elapsedDays({ from: '2026-12-01', to: TODAY }, TODAY)).toBe(4)
    expect(elapsedDays({ from: '2026-12-01', to: '2026-12-31' }, TODAY)).toBe(4)
    expect(elapsedDays({ from: '2026-11-01', to: '2026-11-30' }, TODAY)).toBe(30)
  })

  it('elapsedDays is at least 1', () => {
    expect(elapsedDays({ from: '2026-12-04', to: '2026-12-04' }, TODAY)).toBe(1)
  })
})

describe('isInProgress, canGoForward and the whole-unit helpers', () => {
  it('a period ending today before its unit ends is in progress', () => {
    expect(isInProgress({ from: '2026-12-01', to: TODAY }, TODAY)).toBe(true)
    expect(isInProgress({ from: '2026-10-01', to: TODAY }, TODAY)).toBe(true)
    expect(isInProgress({ from: '2026-01-01', to: TODAY }, TODAY)).toBe(true)
  })

  it('a complete period, a custom one, or one ending on the unit end is not', () => {
    expect(isInProgress({ from: '2026-11-01', to: '2026-11-30' }, TODAY)).toBe(false)
    expect(isInProgress({ from: '2026-12-02', to: TODAY }, TODAY)).toBe(false)
    expect(isInProgress({ from: '2026-12-01', to: '2026-12-31' }, '2026-12-31')).toBe(false)
    expect(isInProgress({ from: '2026-01-01', to: '2026-12-31' }, '2026-12-31')).toBe(false)
  })

  it('canGoForward is false while the period includes today', () => {
    expect(canGoForward({ from: '2026-12-01', to: TODAY }, TODAY)).toBe(false)
    expect(canGoForward({ from: '2026-11-01', to: '2026-11-30' }, TODAY)).toBe(true)
  })

  it('isWholeMonth / isWholeYear / isSingleMonth', () => {
    expect(isWholeMonth({ from: '2026-11-01', to: '2026-11-30' })).toBe(true)
    expect(isWholeMonth({ from: '2026-11-01', to: '2026-11-29' })).toBe(false)
    expect(isWholeMonth({ from: '2026-10-01', to: '2026-11-30' })).toBe(false)
    expect(isWholeYear({ from: '2025-01-01', to: '2025-12-31' })).toBe(true)
    expect(isWholeYear({ from: '2025-01-01', to: '2025-12-30' })).toBe(false)
    expect(isSingleMonth({ from: '2026-12-01', to: TODAY }, TODAY)).toBe(true)
    expect(isSingleMonth({ from: '2026-10-01', to: TODAY }, TODAY)).toBe(false)
    expect(isSingleMonth({ from: '2026-12-02', to: TODAY }, TODAY)).toBe(false)
  })
})

describe('shiftPeriod', () => {
  it('moves a month back to a whole month', () => {
    expect(shiftPeriod({ from: '2026-12-01', to: TODAY }, -1, TODAY)).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    })
  })

  it('moving forward into the current month ends on today', () => {
    expect(shiftPeriod({ from: '2026-11-01', to: '2026-11-30' }, 1, TODAY)).toEqual({
      from: '2026-12-01',
      to: TODAY,
    })
    expect(shiftPeriod({ from: '2026-08-01', to: '2026-08-31' }, 1, TODAY)).toEqual({
      from: '2026-09-01',
      to: '2026-09-30',
    })
  })

  it('moves 3 months by 3 and keeps whole months', () => {
    expect(shiftPeriod({ from: '2026-10-01', to: TODAY }, -1, TODAY)).toEqual({
      from: '2026-07-01',
      to: '2026-09-30',
    })
    expect(shiftPeriod({ from: '2026-07-01', to: '2026-09-30' }, 1, TODAY)).toEqual({
      from: '2026-10-01',
      to: TODAY,
    })
  })

  it('moves 12 months by 12', () => {
    expect(shiftPeriod({ from: '2025-10-01', to: '2026-09-15' }, -1, '2026-09-15')).toEqual({
      from: '2024-10-01',
      to: '2025-09-30',
    })
  })

  it('a year moves by a whole calendar year', () => {
    expect(shiftPeriod({ from: '2026-01-01', to: TODAY }, -1, TODAY)).toEqual({
      from: '2025-01-01',
      to: '2025-12-31',
    })
    expect(shiftPeriod({ from: '2025-01-01', to: '2025-12-31' }, 1, TODAY)).toEqual({
      from: '2026-01-01',
      to: TODAY,
    })
    expect(shiftPeriod({ from: '2024-01-01', to: '2024-12-31' }, 1, TODAY)).toEqual({
      from: '2025-01-01',
      to: '2025-12-31',
    })
  })

  it('a custom range moves by its length in days, clamped to today', () => {
    const period = { from: '2026-11-05', to: '2026-11-20' }
    expect(shiftPeriod(period, -1, TODAY)).toEqual({ from: '2026-10-20', to: '2026-11-04' })
    expect(shiftPeriod(period, 1, TODAY)).toEqual({ from: '2026-11-21', to: TODAY })
  })

  it('back then forward returns a complete period to itself', () => {
    const november = { from: '2026-11-01', to: '2026-11-30' }
    const back = shiftPeriod(november, -1, TODAY)
    expect(shiftPeriod(back, 1, TODAY)).toEqual(november)
  })
})

describe('fullPeriod', () => {
  it('extends an in-progress period to the end of its unit', () => {
    expect(fullPeriod({ from: '2026-12-01', to: TODAY }, TODAY)).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    })
    expect(fullPeriod({ from: '2026-10-01', to: TODAY }, TODAY)).toEqual({
      from: '2026-10-01',
      to: '2026-12-31',
    })
    expect(fullPeriod({ from: '2026-01-01', to: TODAY }, TODAY)).toEqual({
      from: '2026-01-01',
      to: '2026-12-31',
    })
  })

  it('leaves a complete or custom period alone', () => {
    const complete = { from: '2026-11-01', to: '2026-11-30' }
    expect(fullPeriod(complete, TODAY)).toEqual(complete)
    const custom = { from: '2026-12-02', to: TODAY }
    expect(fullPeriod(custom, TODAY)).toEqual(custom)
  })
})

describe('previousPeriod and previousFullPeriod', () => {
  it('a month in progress is compared with the same days of the month before', () => {
    expect(previousPeriod({ from: '2026-12-01', to: TODAY }, TODAY)).toEqual({
      from: '2026-11-01',
      to: '2026-11-04',
    })
  })

  it('clamps the day to the end of a shorter month', () => {
    expect(previousPeriod({ from: '2026-03-01', to: '2026-03-30' }, '2026-03-30')).toEqual({
      from: '2026-02-01',
      to: '2026-02-28',
    })
  })

  it('3 months in progress map to the same days 3 months earlier', () => {
    expect(previousPeriod({ from: '2026-10-01', to: TODAY }, TODAY)).toEqual({
      from: '2026-07-01',
      to: '2026-09-04',
    })
  })

  it('Year to date maps to the same days of the year before', () => {
    expect(previousPeriod({ from: '2026-01-01', to: TODAY }, TODAY)).toEqual({
      from: '2025-01-01',
      to: '2025-12-04',
    })
    expect(previousPeriod({ from: '2028-01-01', to: '2028-02-29' }, '2028-02-29')).toEqual({
      from: '2027-01-01',
      to: '2027-02-28',
    })
  })

  it('complete periods map to the same number of whole units before', () => {
    expect(previousPeriod({ from: '2026-11-01', to: '2026-11-30' }, TODAY)).toEqual({
      from: '2026-10-01',
      to: '2026-10-31',
    })
    expect(previousPeriod({ from: '2026-07-01', to: '2026-09-30' }, TODAY)).toEqual({
      from: '2026-04-01',
      to: '2026-06-30',
    })
    expect(previousPeriod({ from: '2025-01-01', to: '2025-12-31' }, TODAY)).toEqual({
      from: '2024-01-01',
      to: '2024-12-31',
    })
  })

  it('a custom range maps to the same number of days right before it', () => {
    expect(previousPeriod({ from: '2026-11-05', to: '2026-11-20' }, TODAY)).toEqual({
      from: '2026-10-20',
      to: '2026-11-04',
    })
  })

  it('previousFullPeriod is the whole previous unit', () => {
    expect(previousFullPeriod({ from: '2026-12-01', to: TODAY }, TODAY)).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    })
    expect(previousFullPeriod({ from: '2026-10-01', to: TODAY }, TODAY)).toEqual({
      from: '2026-07-01',
      to: '2026-09-30',
    })
    expect(previousFullPeriod({ from: '2026-01-01', to: TODAY }, TODAY)).toEqual({
      from: '2025-01-01',
      to: '2025-12-31',
    })
    expect(previousFullPeriod({ from: '2026-11-05', to: '2026-11-20' }, TODAY)).toEqual({
      from: '2026-10-20',
      to: '2026-11-04',
    })
  })
})

describe('validateCustomRange', () => {
  it('asks for both dates when one is empty', () => {
    expect(validateCustomRange('', '2026-11-30', TODAY)).toBe('analytics.filters.bothDates')
    expect(validateCustomRange('2026-11-01', '', TODAY)).toBe('analytics.filters.bothDates')
    expect(validateCustomRange('', '', TODAY)).toBe('analytics.filters.bothDates')
  })

  it('rejects dates that are not real dates', () => {
    expect(validateCustomRange('2026-02-30', '2026-03-10', TODAY)).toBe(
      'analytics.filters.invalidDates',
    )
    expect(validateCustomRange('2026-03-01', 'abc', TODAY)).toBe('analytics.filters.invalidDates')
  })

  it('rejects a start after the end', () => {
    expect(validateCustomRange('2026-11-30', '2026-11-01', TODAY)).toBe(
      'analytics.filters.startAfterEnd',
    )
  })

  it('rejects an end in the future', () => {
    expect(validateCustomRange('2026-11-01', '2026-12-05', TODAY)).toBe(
      'analytics.filters.endInFuture',
    )
  })

  it('accepts a valid range, including one ending today or a single day', () => {
    expect(validateCustomRange('2026-11-01', TODAY, TODAY)).toBeNull()
    expect(validateCustomRange(TODAY, TODAY, TODAY)).toBeNull()
  })
})

describe('labels', () => {
  it('one month is "December 2026", a year is "2026"', () => {
    expect(formatPeriodLabel({ from: '2026-12-01', to: TODAY }, TODAY, 'en')).toBe('December 2026')
    expect(formatPeriodLabel({ from: '2026-11-01', to: '2026-11-30' }, TODAY, 'en')).toBe(
      'November 2026',
    )
    expect(formatPeriodLabel({ from: '2026-01-01', to: TODAY }, TODAY, 'en')).toBe('2026')
    expect(formatPeriodLabel({ from: '2025-01-01', to: '2025-12-31' }, TODAY, 'en')).toBe('2025')
  })

  it('anything else is a date range, with the year once when shared', () => {
    expect(formatPeriodLabel({ from: '2026-09-01', to: TODAY }, TODAY, 'en')).toBe(
      '1 Sep – 4 Dec 2026',
    )
    expect(formatPeriodLabel({ from: '2025-12-15', to: '2026-01-04' }, '2026-06-01', 'en')).toBe(
      '15 Dec 2025 – 4 Jan 2026',
    )
  })

  it('the month label follows the UI language', () => {
    expect(formatPeriodLabel({ from: '2026-12-01', to: TODAY }, TODAY, 'uk')).toBe(
      formatMonth('2026-12-01', 'uk'),
    )
    expect(formatPeriodLabel({ from: '2026-12-01', to: TODAY }, TODAY, 'uk')).not.toBe(
      formatPeriodLabel({ from: '2026-12-01', to: TODAY }, TODAY, 'en'),
    )
  })

  it('the sub-label is the elapsed range plus "so far", only while in progress', () => {
    expect(periodSubLabel({ from: '2026-12-01', to: TODAY }, TODAY, 'en')).toBe('1–4 Dec · so far')
    expect(periodSubLabel({ from: '2026-10-01', to: TODAY }, TODAY, 'en')).toBe('1 Oct – 4 Dec · so far')
    expect(periodSubLabel({ from: '2026-11-01', to: '2026-11-30' }, TODAY, 'en')).toBeNull()
    expect(periodSubLabel({ from: '2026-12-02', to: TODAY }, TODAY, 'en')).toBeNull()
  })
})

describe('names in sentences', () => {
  const NOVEMBER = { from: '2026-11-01', to: '2026-11-30' }

  it('a whole month is its name', () => {
    expect(formatPeriodName(NOVEMBER, 'genitive', 'en')).toBe('November')
    expect(formatPeriodName(NOVEMBER, 'genitive', 'uk')).toBe('листопада')
    expect(formatPeriodName(NOVEMBER, 'accusative', 'uk')).toBe('листопад')
    expect(formatPeriodName(NOVEMBER, 'locative', 'uk')).toBe('листопаді')
  })

  it('a whole year is the year, whatever the form', () => {
    expect(formatPeriodName({ from: '2025-01-01', to: '2025-12-31' }, 'locative', 'uk')).toBe('2025')
  })

  it('anything else is the date range without the year', () => {
    expect(formatPeriodName({ from: '2026-11-01', to: '2026-11-04' }, 'genitive', 'en')).toBe('1–4 Nov')
    expect(formatPeriodName({ from: '2026-06-02', to: '2026-08-31' }, 'genitive', 'en')).toBe(
      '2 Jun – 31 Aug',
    )
  })

  it('the empty-period title uses the locative month and the year', () => {
    const october = { from: '2026-10-01', to: '2026-10-31' }
    expect(formatPeriodLabelIn(october, TODAY, 'locative', 'en')).toBe('October 2026')
    expect(formatPeriodLabelIn(october, TODAY, 'locative', 'uk')).toBe('жовтні 2026')
    expect(formatPeriodLabelIn({ from: '2026-10-01', to: '2026-12-04' }, TODAY, 'locative', 'en')).toBe(
      '1 Oct – 4 Dec 2026',
    )
  })
})
