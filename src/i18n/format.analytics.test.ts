// No CONTRACT_GAPs: the new format helpers and UK_MONTH_FORMS are specified
// with examples in the Interface Contract ("Format helpers (additions)").
// formatChangePercent is only asserted in English: the contract gives the
// English shape ("+12%", "−12%" with U+2212, "0%") and no Ukrainian shape.

import { describe, expect, it } from 'vitest'

import {
  formatChangePercent,
  formatDateRange,
  formatMonthName,
  formatMonthRange,
  formatMonthShort,
  formatShare,
} from './format'
import { UK_MONTH_FORMS } from './messages/uk'
import type { MonthForm } from './format'

const FORMS: Array<MonthForm> = ['nominative', 'genitive', 'accusative', 'locative']

const UK_NOMINATIVE = [
  'січень',
  'лютий',
  'березень',
  'квітень',
  'травень',
  'червень',
  'липень',
  'серпень',
  'вересень',
  'жовтень',
  'листопад',
  'грудень',
]
const UK_GENITIVE = [
  'січня',
  'лютого',
  'березня',
  'квітня',
  'травня',
  'червня',
  'липня',
  'серпня',
  'вересня',
  'жовтня',
  'листопада',
  'грудня',
]
const UK_LOCATIVE = [
  'січні',
  'лютому',
  'березні',
  'квітні',
  'травні',
  'червні',
  'липні',
  'серпні',
  'вересні',
  'жовтні',
  'листопаді',
  'грудні',
]

describe('UK_MONTH_FORMS', () => {
  it('has 12 months per form, January first', () => {
    for (const form of FORMS) {
      expect(UK_MONTH_FORMS[form]).toHaveLength(12)
    }
    expect(UK_MONTH_FORMS.nominative).toEqual(UK_NOMINATIVE)
    expect(UK_MONTH_FORMS.genitive).toEqual(UK_GENITIVE)
    expect(UK_MONTH_FORMS.locative).toEqual(UK_LOCATIVE)
  })

  it('the accusative equals the nominative', () => {
    expect(UK_MONTH_FORMS.accusative).toEqual(UK_MONTH_FORMS.nominative)
  })
})

describe('formatMonthName', () => {
  it('Ukrainian: each form comes from the case table, for every month', () => {
    for (let month = 1; month <= 12; month += 1) {
      const date = `2026-${String(month).padStart(2, '0')}-15`
      for (const form of FORMS) {
        expect(formatMonthName(date, form, false, 'uk')).toBe(UK_MONTH_FORMS[form][month - 1])
      }
    }
  })

  it('Ukrainian: the three cases of November differ', () => {
    expect(formatMonthName('2026-11-15', 'genitive', false, 'uk')).toBe('листопада')
    expect(formatMonthName('2026-11-15', 'accusative', false, 'uk')).toBe('листопад')
    expect(formatMonthName('2026-11-15', 'locative', false, 'uk')).toBe('листопаді')
    expect(formatMonthName('2026-11-15', 'nominative', false, 'uk')).toBe('листопад')
  })

  it('Ukrainian with the year: "жовтні 2026"', () => {
    expect(formatMonthName('2026-10-05', 'locative', true, 'uk')).toBe('жовтні 2026')
    expect(formatMonthName('2026-10-05', 'genitive', true, 'uk')).toBe('жовтня 2026')
  })

  it('English uses the same long month name for every form', () => {
    for (const form of FORMS) {
      expect(formatMonthName('2026-11-15', form, false, 'en')).toBe('November')
      expect(formatMonthName('2026-11-15', form, true, 'en')).toBe('November 2026')
    }
    expect(formatMonthName('2026-03-01', 'locative', false, 'en')).toBe('March')
  })

  it('follows the current language when none is given', () => {
    // The default language is English in tests.
    expect(formatMonthName('2026-11-15', 'locative')).toBe('November')
  })
})

describe('formatMonthShort', () => {
  it('is the short month name', () => {
    expect(formatMonthShort('2026-11-05', 'en')).toBe('Nov')
    expect(formatMonthShort('2026-03-05', 'en')).toBe('Mar')
    expect(formatMonthShort('2026-11-05', 'uk')).not.toBe(formatMonthShort('2026-11-05', 'en'))
    expect(formatMonthShort('2026-11-05', 'uk')).not.toBe(formatMonthShort('2026-03-05', 'uk'))
  })
})

describe('formatDateRange', () => {
  it('one month: "1–4 Nov" with an en dash and no spaces', () => {
    expect(formatDateRange('2026-11-01', '2026-11-04', false, 'en')).toBe('1–4 Nov')
    expect(formatDateRange('2026-12-01', '2026-12-31', false, 'en')).toBe('1–31 Dec')
  })

  it('the same day is one date', () => {
    expect(formatDateRange('2026-11-04', '2026-11-04', false, 'en')).toBe('4 Nov')
  })

  it('two months: "1 Sep – 4 Dec" with spaces around the en dash', () => {
    expect(formatDateRange('2026-09-01', '2026-12-04', false, 'en')).toBe('1 Sep – 4 Dec')
    expect(formatDateRange('2026-06-02', '2026-08-31', false, 'en')).toBe('2 Jun – 31 Aug')
  })

  it('withYear appends the year once when both dates share it', () => {
    expect(formatDateRange('2026-09-01', '2026-12-04', true, 'en')).toBe('1 Sep – 4 Dec 2026')
    expect(formatDateRange('2026-11-01', '2026-11-04', true, 'en')).toBe('1–4 Nov 2026')
  })

  it('withYear puts the year on both dates across years', () => {
    expect(formatDateRange('2025-12-15', '2026-01-04', true, 'en')).toBe('15 Dec 2025 – 4 Jan 2026')
  })

  it('withYear false never shows a year', () => {
    expect(formatDateRange('2025-12-15', '2026-01-04', false, 'en')).not.toContain('202')
  })
})

describe('formatMonthRange', () => {
  it('"Jan–Nov 2026" inside one year', () => {
    expect(formatMonthRange('2026-01-01', '2026-11-30', 'en')).toBe('Jan–Nov 2026')
    expect(formatMonthRange('2026-03-01', '2026-05-31', 'en')).toBe('Mar–May 2026')
  })

  it('across years each end has its year', () => {
    expect(formatMonthRange('2025-12-01', '2026-11-30', 'en')).toBe('Dec 2025 – Nov 2026')
  })

  it('one month is "Nov 2026"', () => {
    expect(formatMonthRange('2026-11-01', '2026-11-30', 'en')).toBe('Nov 2026')
  })
})

describe('formatChangePercent', () => {
  it('shows a plus for growth, a real minus sign (U+2212) for a drop and a bare 0%', () => {
    expect(formatChangePercent(12, 'en')).toBe('+12%')
    expect(formatChangePercent(-12, 'en')).toBe('−12%')
    expect(formatChangePercent(0, 'en')).toBe('0%')
    expect(formatChangePercent(150, 'en')).toBe('+150%')
    expect(formatChangePercent(-100, 'en')).toBe('−100%')
  })

  it('the minus is not a hyphen', () => {
    expect(formatChangePercent(-12, 'en')).not.toContain('-')
  })
})

describe('formatShare', () => {
  it('rounds to a whole percent', () => {
    expect(formatShare(37.2, 'en')).toBe('37%')
    expect(formatShare(37.8, 'en')).toBe('38%')
    expect(formatShare(100, 'en')).toBe('100%')
    expect(formatShare(99.6, 'en')).toBe('100%')
  })

  it('anything above 0 and below 1 is "<1%"', () => {
    expect(formatShare(0.4, 'en')).toBe('<1%')
    expect(formatShare(0.01, 'en')).toBe('<1%')
    expect(formatShare(1, 'en')).toBe('1%')
  })

  it('0 is "0%"', () => {
    expect(formatShare(0, 'en')).toBe('0%')
  })
})
