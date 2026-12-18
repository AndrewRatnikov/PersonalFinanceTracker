// No CONTRACT_GAPs: validateIncomeSearch and IncomeSearch are specified in the
// Interface Contract (module: src/lib/incomeDraft.ts); incomeRedirectSearch is
// the new function used by the /income redirect (plan Approach section 1).

import { describe, expect, it } from 'vitest'

import type { IncomeSearch } from '@/lib/incomeDraft'
import { incomeRedirectSearch, validateIncomeSearch } from '@/lib/incomeDraft'

describe('validateIncomeSearch: add', () => {
  it('keeps add=income', () => {
    expect(validateIncomeSearch({ add: 'income' })).toEqual({ add: 'income' })
  })

  it('drops any other add value, including expense', () => {
    expect(validateIncomeSearch({ add: 'expense' })).toEqual({})
    expect(validateIncomeSearch({ add: 'x' })).toEqual({})
    expect(validateIncomeSearch({ add: 1 })).toEqual({})
  })
})

describe('validateIncomeSearch: edit', () => {
  it('keeps a valid id', () => {
    expect(validateIncomeSearch({ edit: 'abc-123_X' })).toEqual({ edit: 'abc-123_X' })
  })

  it('a valid edit wins over add and space and is returned alone', () => {
    expect(
      validateIncomeSearch({ edit: 'i1', add: 'income', space: 'family' }),
    ).toEqual({ edit: 'i1' })
  })

  it('rejects an id with bad characters, an empty id, a too long id and non-strings', () => {
    expect(validateIncomeSearch({ edit: 'a b' })).toEqual({})
    expect(validateIncomeSearch({ edit: 'a/b' })).toEqual({})
    expect(validateIncomeSearch({ edit: '' })).toEqual({})
    expect(validateIncomeSearch({ edit: 'a'.repeat(101) })).toEqual({})
    expect(validateIncomeSearch({ edit: 5 })).toEqual({})
  })

  it('accepts an id of exactly 100 characters', () => {
    const id = 'a'.repeat(100)
    expect(validateIncomeSearch({ edit: id })).toEqual({ edit: id })
  })

  it('an invalid edit falls through to a valid add', () => {
    expect(validateIncomeSearch({ edit: 'a b', add: 'income' })).toEqual({ add: 'income' })
  })
})

describe('validateIncomeSearch: space', () => {
  it('keeps personal and family together with add=income', () => {
    expect(validateIncomeSearch({ add: 'income', space: 'personal' })).toEqual({
      add: 'income',
      space: 'personal',
    })
    expect(validateIncomeSearch({ add: 'income', space: 'family' })).toEqual({
      add: 'income',
      space: 'family',
    })
  })

  it('drops an unknown space value but keeps add', () => {
    expect(validateIncomeSearch({ add: 'income', space: 'work' })).toEqual({ add: 'income' })
  })

  it('drops space without add=income', () => {
    expect(validateIncomeSearch({ space: 'family' })).toEqual({})
    expect(validateIncomeSearch({ add: 'expense', space: 'family' })).toEqual({})
  })
})

describe('validateIncomeSearch: nothing else is kept', () => {
  it('returns {} for an empty search', () => {
    expect(validateIncomeSearch({})).toEqual({})
  })

  it('drops list-filter and prefill params', () => {
    const search: Record<string, unknown> = {
      add: 'income',
      from: '2026-01-01',
      to: '2026-02-01',
      category: 'ic1',
      amount: '100',
      currency: 'EUR',
      description: 'x',
    }

    const result: IncomeSearch = validateIncomeSearch(search)

    expect(result).toEqual({ add: 'income' })
    expect(Object.keys(result)).toEqual(['add'])
  })

  it('drops filter params when there is no add or edit', () => {
    expect(validateIncomeSearch({ from: '2026-01-01', category: 'ic1' })).toEqual({})
  })
})

describe('incomeRedirectSearch', () => {
  it('an edit goes to ?edit=<id>&kind=income', () => {
    expect(incomeRedirectSearch({ edit: 'i1' })).toEqual({ edit: 'i1', kind: 'income' })
    expect(incomeRedirectSearch({ edit: 'other-9' })).toEqual({
      edit: 'other-9',
      kind: 'income',
    })
  })

  it('edit wins over add and space', () => {
    expect(
      incomeRedirectSearch({ edit: 'i1', add: 'income', space: 'family' }),
    ).toEqual({ edit: 'i1', kind: 'income' })
  })

  it('add=income keeps add and the space', () => {
    expect(incomeRedirectSearch({ add: 'income', space: 'family' })).toEqual({
      add: 'income',
      space: 'family',
    })
    expect(incomeRedirectSearch({ add: 'income', space: 'personal' })).toEqual({
      add: 'income',
      space: 'personal',
    })
  })

  it('add=income without a space has no space key', () => {
    const result = incomeRedirectSearch({ add: 'income' })

    expect(result).toEqual({ add: 'income' })
    expect('space' in result).toBe(false)
  })

  it('anything else becomes the Income type filter', () => {
    expect(incomeRedirectSearch({})).toEqual({ type: 'income' })
  })

  it('a validated bad link ends on the Income type filter too', () => {
    expect(incomeRedirectSearch(validateIncomeSearch({ edit: 'a b', foo: 1 }))).toEqual({
      type: 'income',
    })
  })
})
