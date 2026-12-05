// No CONTRACT_GAPs: formatDayWithWeekday and formatNumericDate are specified in
// the Interface Contract (Format helpers). Expected values for the weekday
// format are built with Intl, so they do not depend on the ICU version; the
// numeric date is checked against the literals the contract gives.

import { afterEach, describe, expect, it } from 'vitest'

import { localeOf, setLang } from '@/i18n/core'
import {
  formatDay,
  formatDayWithWeekday,
  formatNumericDate,
} from '@/i18n/format'

afterEach(() => {
  setLang('en', { persist: false })
})

describe('formatNumericDate', () => {
  it('is day.month.year in Ukrainian and month/day/year in English', () => {
    expect(formatNumericDate('2026-12-04', 'uk')).toBe('04.12.2026')
    expect(formatNumericDate('2026-12-04', 'en')).toBe('12/04/2026')
  })

  it('pads day and month to two digits and follows the date', () => {
    expect(formatNumericDate('2026-01-09', 'uk')).toBe('09.01.2026')
    expect(formatNumericDate('2026-01-09', 'en')).toBe('01/09/2026')
    expect(formatNumericDate('2027-11-23', 'uk')).toBe('23.11.2027')
    expect(formatNumericDate('2027-11-23', 'uk')).not.toBe(
      formatNumericDate('2026-01-09', 'uk'),
    )
  })

  it('reads a YYYY-MM-DD string as a local date, like a Date built locally', () => {
    expect(formatNumericDate('2026-12-04', 'uk')).toBe(
      formatNumericDate(new Date(2026, 11, 4, 0, 0, 0), 'uk'),
    )
    expect(formatNumericDate('2026-12-31', 'en')).toBe('12/31/2026')
  })

  it('accepts a Date and keeps its local day late in the evening', () => {
    expect(formatNumericDate(new Date(2026, 11, 4, 23, 30, 0), 'uk')).toBe('04.12.2026')
  })

  it('follows the UI language when no language is passed', () => {
    setLang('uk', { persist: false })
    expect(formatNumericDate('2026-12-04')).toBe('04.12.2026')

    setLang('en', { persist: false })
    expect(formatNumericDate('2026-12-04')).toBe('12/04/2026')
  })
})

describe('formatDayWithWeekday', () => {
  const expected = (date: Date, lang: 'en' | 'uk') =>
    new Intl.DateTimeFormat(localeOf(lang), {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(date)

  it('is the short weekday, day and short month in the UI language', () => {
    const date = new Date(2026, 11, 4)

    expect(formatDayWithWeekday('2026-12-04', 'en')).toBe(expected(date, 'en'))
    expect(formatDayWithWeekday('2026-12-04', 'uk')).toBe(expected(date, 'uk'))
  })

  it('differs between languages and between days', () => {
    expect(formatDayWithWeekday('2026-12-04', 'en')).not.toBe(
      formatDayWithWeekday('2026-12-04', 'uk'),
    )
    expect(formatDayWithWeekday('2026-12-04', 'en')).not.toBe(
      formatDayWithWeekday('2026-12-05', 'en'),
    )
  })

  it('adds the weekday that formatDay leaves out', () => {
    expect(formatDayWithWeekday('2026-12-04', 'en')).not.toBe(formatDay('2026-12-04', 'en'))
    expect(formatDayWithWeekday('2026-12-04', 'en').length).toBeGreaterThan(
      formatDay('2026-12-04', 'en').length,
    )
  })

  it('reads a YYYY-MM-DD string as a local date', () => {
    expect(formatDayWithWeekday('2026-12-06', 'en')).toBe(
      expected(new Date(2026, 11, 6), 'en'),
    )
  })

  it('accepts a Date', () => {
    expect(formatDayWithWeekday(new Date(2026, 11, 4, 22, 0, 0), 'en')).toBe(
      expected(new Date(2026, 11, 4), 'en'),
    )
  })

  it('follows the UI language when no language is passed', () => {
    setLang('uk', { persist: false })
    const uk = formatDayWithWeekday('2026-12-04')

    setLang('en', { persist: false })
    const en = formatDayWithWeekday('2026-12-04')

    expect(uk).toBe(expected(new Date(2026, 11, 4), 'uk'))
    expect(en).toBe(expected(new Date(2026, 11, 4), 'en'))
    expect(uk).not.toBe(en)
  })
})
