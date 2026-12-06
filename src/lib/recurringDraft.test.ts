// No CONTRACT_GAPs: validateRecurringSearch and RecurringSearch are specified in
// the Interface Contract (module: recurringDraft). There is no `space` param.

import { describe, expect, it } from 'vitest'

import type { RecurringSearch } from '@/lib/recurringDraft'
import { validateRecurringSearch } from '@/lib/recurringDraft'

describe('validateRecurringSearch: add', () => {
  it('keeps add=recurring', () => {
    expect(validateRecurringSearch({ add: 'recurring' })).toEqual({
      add: 'recurring',
    })
  })

  it('drops any other add value', () => {
    expect(validateRecurringSearch({ add: 'income' })).toEqual({})
    expect(validateRecurringSearch({ add: 'expense' })).toEqual({})
    expect(validateRecurringSearch({ add: 'x' })).toEqual({})
    expect(validateRecurringSearch({ add: 1 })).toEqual({})
  })
})

describe('validateRecurringSearch: edit', () => {
  it('keeps a valid id', () => {
    expect(validateRecurringSearch({ edit: 'abc-123_X' })).toEqual({
      edit: 'abc-123_X',
    })
  })

  it('a valid edit wins over add and is returned alone', () => {
    expect(validateRecurringSearch({ edit: 'r1', add: 'recurring' })).toEqual({
      edit: 'r1',
    })
  })

  it('rejects an id with bad characters, an empty id, a too long id and non-strings', () => {
    expect(validateRecurringSearch({ edit: 'a b' })).toEqual({})
    expect(validateRecurringSearch({ edit: 'a/b' })).toEqual({})
    expect(validateRecurringSearch({ edit: '' })).toEqual({})
    expect(validateRecurringSearch({ edit: 'a'.repeat(101) })).toEqual({})
    expect(validateRecurringSearch({ edit: 5 })).toEqual({})
  })

  it('accepts an id of exactly 100 characters', () => {
    const id = 'a'.repeat(100)

    expect(validateRecurringSearch({ edit: id })).toEqual({ edit: id })
  })

  it('an invalid edit falls through to a valid add', () => {
    expect(validateRecurringSearch({ edit: 'a b', add: 'recurring' })).toEqual({
      add: 'recurring',
    })
  })
})

describe('validateRecurringSearch: nothing else is kept', () => {
  it('returns {} for an empty search', () => {
    expect(validateRecurringSearch({})).toEqual({})
  })

  it('drops space, filter and prefill params', () => {
    const search: Record<string, unknown> = {
      add: 'recurring',
      space: 'family',
      tab: 'paused',
      from: '2026-01-01',
      category: 'c1',
      amount: '100',
    }

    const result: RecurringSearch = validateRecurringSearch(search)

    expect(result).toEqual({ add: 'recurring' })
    expect(Object.keys(result)).toEqual(['add'])
  })

  it('drops space next to a valid edit', () => {
    expect(validateRecurringSearch({ edit: 'r1', space: 'family' })).toEqual({
      edit: 'r1',
    })
  })

  it('drops params when there is no add or edit', () => {
    expect(validateRecurringSearch({ space: 'family', tab: 'ended' })).toEqual({})
  })
})
