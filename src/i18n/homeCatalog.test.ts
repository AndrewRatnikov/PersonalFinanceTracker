// No CONTRACT_GAPs: the dashboard keys and their en / uk text are specified in the
// Interface Contract (Copy). dashboard.addExpense, dashboard.addIncome and
// dashboard.closeSheet are removed from both catalogs (the phone bar and sheet
// are gone); the currency pill reuses common.currency. The uk plural forms are
// checked through Intl.PluralRules categories (1 one, 2 few, 5 many, 1.5 other).

import { afterEach, describe, expect, it } from 'vitest'

import { plural, setLang, translate } from '@/i18n/core'
import { en } from '@/i18n/messages/en'
import { uk } from '@/i18n/messages/uk'

function lookup(catalog: unknown, key: string): unknown {
  let node: unknown = catalog
  for (const part of key.split('.')) {
    if (node === null || typeof node !== 'object') return undefined
    node = (node as Record<string, unknown>)[part]
  }
  return node
}

const TEXT: Array<[string, string, string]> = [
  ['dashboard.addDescription', 'Add description', 'Додати опис'],
  ['dashboard.today', 'Today', 'Сьогодні'],
  ['dashboard.yesterday', 'Yesterday', 'Вчора'],
  ['dashboard.thisMonth', 'This month', 'Цей місяць'],
  ['dashboard.spentThisMonth', 'Spent this month', 'Витрачено цього місяця'],
  ['dashboard.expenseTab', 'Expense', 'Витрата'],
  ['dashboard.incomeTab', 'Income', 'Дохід'],
  ['dashboard.allTransactions', 'All transactions', 'Усі операції'],
  ['common.currency', 'Currency', 'Валюта'],
]

const REMOVED = ['dashboard.addExpense', 'dashboard.addIncome', 'dashboard.closeSheet']

afterEach(() => {
  setLang('en', { persist: false })
})

describe('home copy keys', () => {
  it.each(TEXT)('%s has the agreed en and uk text', (key, enText, ukText) => {
    expect(lookup(en, key)).toBe(enText)
    expect(lookup(uk, key)).toBe(ukText)
  })

  it.each(TEXT)('%s differs between en and uk', (key) => {
    expect(lookup(en, key)).not.toBe(lookup(uk, key))
  })

  it('translate returns the text of the language asked for', () => {
    expect(translate('en', 'dashboard.addDescription')).toBe('Add description')
    expect(translate('uk', 'dashboard.addDescription')).toBe('Додати опис')
  })
})

describe('removed home copy keys', () => {
  it.each(REMOVED)('%s is gone from the English catalog', (key) => {
    expect(lookup(en, key)).toBeUndefined()
  })

  it.each(REMOVED)('%s is gone from the Ukrainian catalog', (key) => {
    expect(lookup(uk, key)).toBeUndefined()
  })

  it('keeps the other dashboard keys the card uses', () => {
    for (const key of ['dashboard.expenseTab', 'dashboard.incomeTab', 'dashboard.addDescription']) {
      expect(lookup(en, key), key).toBeTypeOf('string')
      expect(lookup(uk, key), key).toBeTypeOf('string')
    }
  })
})

describe('dashboard.attention plural', () => {
  it('has one and other forms in English', () => {
    expect(lookup(en, 'dashboard.attention')).toEqual({
      one: '{count} thing needs your attention',
      other: '{count} things need your attention',
    })
  })

  it('has one, few, many and other forms in Ukrainian', () => {
    expect(lookup(uk, 'dashboard.attention')).toEqual({
      one: '{count} справа потребує уваги',
      few: '{count} справи потребують уваги',
      many: '{count} справ потребують уваги',
      other: '{count} справи потребують уваги',
    })
  })

  it('picks the English form from the count', () => {
    setLang('en', { persist: false })

    expect(plural('dashboard.attention', 1)).toBe('1 thing needs your attention')
    expect(plural('dashboard.attention', 3)).toBe('3 things need your attention')
  })

  it('picks the Ukrainian form from the count', () => {
    setLang('uk', { persist: false })

    expect(plural('dashboard.attention', 1)).toBe('1 справа потребує уваги')
    expect(plural('dashboard.attention', 21)).toBe('21 справа потребує уваги')
    expect(plural('dashboard.attention', 2)).toBe('2 справи потребують уваги')
    expect(plural('dashboard.attention', 5)).toBe('5 справ потребують уваги')
    expect(plural('dashboard.attention', 1.5)).toBe('1,5 справи потребують уваги')
  })
})
