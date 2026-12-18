// The single number / money / date formatting module. Everything follows the
// UI language (getLang()) unless a language is passed, never the device locale.
// Machine formats (YYYY-MM-DD for storage, CSV, URLs, file names) stay on dayjs
// in their own modules and never come through here.

import dayjs from 'dayjs'

import { getLang, localeOf } from './core'
import { UK_MONTH_FORMS } from './messages/uk'
import type { Lang } from './lang'
import type { Currency } from '../lib/domain'

type DateInput = Date | string | number

function toDate(input: DateInput): Date {
  return dayjs(input).toDate()
}

export function formatNumber(
  value: number,
  options?: Intl.NumberFormatOptions,
  lang: Lang = getLang(),
): string {
  return new Intl.NumberFormat(localeOf(lang), options).format(value)
}

// Always 2 decimals: "1,234.50" (en) / "1 234,50" (uk).
export function formatAmount(value: number, lang: Lang = getLang()): string {
  return formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 }, lang)
}

// Ukrainian shows the hryvnia as "грн"; every other case keeps the code.
export function currencyLabel(currency: Currency, lang: Lang = getLang()): string {
  return lang === 'uk' && currency === 'UAH' ? 'грн' : currency
}

// "1,234.50 UAH" (en) / "1 234,50 грн", "20,00 USD" (uk)
export function formatMoney(value: number, currency: Currency, lang: Lang = getLang()): string {
  return `${formatAmount(value, lang)} ${currencyLabel(currency, lang)}`
}

// formatMoney with an explicit sign: "+1,234.50 UAH", "−50.00 USD" (U+2212, as in
// formatChangePercent); zero has no sign. Used for net figures such as the
// Transactions summary.
export function formatSignedMoney(
  value: number,
  currency: Currency,
  lang: Lang = getLang(),
): string {
  if (value > 0) return `+${formatMoney(value, currency, lang)}`
  if (value < 0) return `−${formatMoney(Math.abs(value), currency, lang)}`
  return formatMoney(0, currency, lang)
}

// "65 UAH" / "65 грн" for whole numbers, "12.50 USD" / "12,50 USD" otherwise.
// Used for short hints, chips, chart ticks and toasts.
export function formatShortMoney(
  amount: number,
  currency: Currency,
  lang: Lang = getLang(),
): string {
  const digits = Number.isInteger(amount) ? 0 : 2
  const text = formatNumber(
    amount,
    { minimumFractionDigits: digits, maximumFractionDigits: digits },
    lang,
  )
  return `${text} ${currencyLabel(currency, lang)}`
}

// Up to 4 fraction digits: "41.52" / "41,52".
export function formatRate(rate: number, lang: Lang = getLang()): string {
  return formatNumber(rate, { maximumFractionDigits: 4 }, lang)
}

// "Oct 14" / "14 жовт."
export function formatDay(date: DateInput, lang: Lang = getLang()): string {
  return new Intl.DateTimeFormat(localeOf(lang), { day: 'numeric', month: 'short' }).format(
    toDate(date),
  )
}

// Feed day headers: "Thu, Dec 4" / "чт, 4 груд."
export function formatDayWithWeekday(date: DateInput, lang: Lang = getLang()): string {
  return new Intl.DateTimeFormat(localeOf(lang), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(toDate(date))
}

// "12/04/2026" (en) / "04.12.2026" (uk)
export function formatNumericDate(date: DateInput, lang: Lang = getLang()): string {
  return new Intl.DateTimeFormat(localeOf(lang), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(toDate(date))
}

// "October 2026" / "жовтень 2026" (without the Ukrainian "р.")
export function formatMonth(date: DateInput, lang: Lang = getLang()): string {
  const parts = new Intl.DateTimeFormat(localeOf(lang), {
    month: 'long',
    year: 'numeric',
  }).formatToParts(toDate(date))
  const month = parts.find((p) => p.type === 'month')?.value ?? ''
  const year = parts.find((p) => p.type === 'year')?.value ?? ''
  return `${month} ${year}`
}

// Chart axes: "Oct '26" / "жовт. '26"
export function formatShortMonth(date: DateInput, lang: Lang = getLang()): string {
  const d = toDate(date)
  const month = new Intl.DateTimeFormat(localeOf(lang), { month: 'short' }).format(d)
  const year = String(d.getFullYear() % 100).padStart(2, '0')
  return `${month} '${year}`
}

// "Oct 14, 2026" / "14 жовт. 2026 р."
export function formatFullDate(date: DateInput, lang: Lang = getLang()): string {
  return new Intl.DateTimeFormat(localeOf(lang), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(toDate(date))
}

// "09:05 AM" (en, ASCII space) / "09:05" (uk, 24-hour clock)
export function formatTime(date: DateInput, lang: Lang = getLang()): string {
  const d = toDate(date)
  const pad = (n: number) => String(n).padStart(2, '0')
  const hours = d.getHours()
  const minutes = pad(d.getMinutes())
  if (lang === 'uk') return `${pad(hours)}:${minutes}`
  const hours12 = hours % 12 === 0 ? 12 : hours % 12
  return `${pad(hours12)}:${minutes} ${hours < 12 ? 'AM' : 'PM'}`
}

// Grammatical case of a month name inside a sentence. Only Ukrainian
// distinguishes them; English uses the same long name for every form.
export type MonthForm = 'nominative' | 'genitive' | 'accusative' | 'locative'

// "November" / "November 2026" (en); "листопада", "листопад", "листопаді",
// "жовтні 2026" (uk, from the per-case table in messages/uk.ts).
export function formatMonthName(
  date: DateInput,
  form: MonthForm,
  withYear = false,
  lang: Lang = getLang(),
): string {
  const d = toDate(date)
  const name =
    lang === 'uk'
      ? UK_MONTH_FORMS[form][d.getMonth()]
      : new Intl.DateTimeFormat(localeOf(lang), { month: 'long' }).format(d)
  return withYear ? `${name} ${d.getFullYear()}` : name
}

// "Nov" / "лист."
export function formatMonthShort(date: DateInput, lang: Lang = getLang()): string {
  return new Intl.DateTimeFormat(localeOf(lang), { month: 'short' }).format(toDate(date))
}

// "4 Nov", or "4 Nov 2026" with the year.
function dayMonth(d: Date, withYear: boolean, lang: Lang): string {
  const text = `${d.getDate()} ${formatMonthShort(d, lang)}`
  return withYear ? `${text} ${d.getFullYear()}` : text
}

// "1–4 Nov" (one month, unspaced en dash), "4 Nov" (one day),
// "1 Sep – 4 Dec" (spaced en dash). withYear adds the year once when both
// dates share it ("1 Sep – 4 Dec 2026"), else to each ("15 Dec 2025 – 4 Jan 2026").
export function formatDateRange(
  from: DateInput,
  to: DateInput,
  withYear: boolean,
  lang: Lang = getLang(),
): string {
  const a = toDate(from)
  const b = toDate(to)
  const sameYear = a.getFullYear() === b.getFullYear()
  const yearSuffix = withYear ? ` ${b.getFullYear()}` : ''
  if (sameYear && a.getMonth() === b.getMonth()) {
    const month = formatMonthShort(b, lang)
    const days = a.getDate() === b.getDate() ? `${b.getDate()}` : `${a.getDate()}–${b.getDate()}`
    return `${days} ${month}${yearSuffix}`
  }
  if (sameYear || !withYear) {
    return `${dayMonth(a, false, lang)} – ${dayMonth(b, false, lang)}${yearSuffix}`
  }
  return `${dayMonth(a, true, lang)} – ${dayMonth(b, true, lang)}`
}

// "Jan–Nov 2026"; "Dec 2025 – Nov 2026" across years; "Nov 2026" for one month.
export function formatMonthRange(from: DateInput, to: DateInput, lang: Lang = getLang()): string {
  const a = toDate(from)
  const b = toDate(to)
  const fromMonth = formatMonthShort(a, lang)
  const toMonth = formatMonthShort(b, lang)
  if (a.getFullYear() !== b.getFullYear()) {
    return `${fromMonth} ${a.getFullYear()} – ${toMonth} ${b.getFullYear()}`
  }
  if (a.getMonth() === b.getMonth()) return `${toMonth} ${b.getFullYear()}`
  return `${fromMonth}–${toMonth} ${b.getFullYear()}`
}

// "+12%", "−12%" (U+2212 minus), "0%".
export function formatChangePercent(change: number, lang: Lang = getLang()): string {
  const rounded = Math.round(change)
  const digits = formatNumber(Math.abs(rounded), { maximumFractionDigits: 0 }, lang)
  if (rounded > 0) return `+${digits}%`
  if (rounded < 0) return `−${digits}%`
  return `${digits}%`
}

// Share of a total (0–100): "37%", and "<1%" for anything above 0 and below 1.
export function formatShare(share: number, lang: Lang = getLang()): string {
  if (share > 0 && share < 1) return '<1%'
  return `${formatNumber(Math.round(share), { maximumFractionDigits: 0 }, lang)}%`
}
