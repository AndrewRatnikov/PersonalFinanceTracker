// No CONTRACT_GAPs: formatSignedMoney(value, currency, lang?) is specified in
// plan Approach section 2 (module: src/i18n/format.ts). Positive: "+" then
// formatMoney; negative: U+2212 then formatMoney of the absolute value; zero:
// formatMoney(0) with no sign.

import { afterEach, describe, expect, it } from 'vitest'

import { setLang } from '@/i18n/core'
import { formatMoney, formatSignedMoney } from '@/i18n/format'

afterEach(() => {
  setLang('en', { persist: false })
})

describe('formatSignedMoney', () => {
  it('prefixes a positive value with "+"', () => {
    expect(formatSignedMoney(1234.5, 'UAH', 'en')).toBe(`+${formatMoney(1234.5, 'UAH', 'en')}`)
    expect(formatSignedMoney(1234.5, 'UAH', 'en').startsWith('+')).toBe(true)
  })

  it('prefixes a negative value with the minus sign U+2212, not a hyphen', () => {
    const text = formatSignedMoney(-50, 'USD', 'en')

    expect(text).toBe(`−${formatMoney(50, 'USD', 'en')}`)
    expect(text.startsWith('−')).toBe(true)
    expect(text.startsWith('-')).toBe(false)
  })

  it('zero has no sign', () => {
    const text = formatSignedMoney(0, 'UAH', 'en')

    expect(text).toBe(formatMoney(0, 'UAH', 'en'))
    expect(text.startsWith('+')).toBe(false)
    expect(text.startsWith('−')).toBe(false)
  })

  it('different values give different texts, and the sign flips with the value', () => {
    expect(formatSignedMoney(10, 'UAH', 'en')).not.toBe(formatSignedMoney(20, 'UAH', 'en'))
    expect(formatSignedMoney(10, 'UAH', 'en')).not.toBe(formatSignedMoney(-10, 'UAH', 'en'))
  })

  it('shows the currency of the argument', () => {
    expect(formatSignedMoney(5, 'EUR', 'en')).toContain('EUR')
    expect(formatSignedMoney(5, 'USD', 'en')).toContain('USD')
  })

  it('in Ukrainian uses грн and Ukrainian separators', () => {
    expect(formatSignedMoney(1234.5, 'UAH', 'uk')).toBe(`+${formatMoney(1234.5, 'UAH', 'uk')}`)
    expect(formatSignedMoney(1234.5, 'UAH', 'uk')).toMatch(/^\+1\s234,50 грн$/u)
    expect(formatSignedMoney(-20, 'USD', 'uk')).toBe(`−${formatMoney(20, 'USD', 'uk')}`)
    expect(formatSignedMoney(-20, 'USD', 'uk')).toMatch(/^−20,00 USD$/u)
  })

  it('defaults to the active language', () => {
    setLang('uk', { persist: false })
    expect(formatSignedMoney(5, 'UAH')).toBe(formatSignedMoney(5, 'UAH', 'uk'))
    expect(formatSignedMoney(5, 'UAH')).toContain('грн')

    setLang('en', { persist: false })
    expect(formatSignedMoney(5, 'UAH')).toBe(formatSignedMoney(5, 'UAH', 'en'))
    expect(formatSignedMoney(5, 'UAH')).toContain('UAH')
  })
})
