// No CONTRACT_GAPs: every export of src/lib/recurringList.ts is specified in the
// Interface Contract (module: recurringList). Dates are plain YYYY-MM-DD
// strings; an item's next unhandled occurrence is its startDate (monthly, never
// ending, handledThrough null) unless a test says otherwise. The date text
// expectations are built with formatDateRange from @/i18n/format.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Category, RecurringItem } from '@/lib/domain'
import { setLang } from '@/i18n/core'
import { formatDateRange } from '@/i18n/format'
import {
  RECURRING_PAGE_SIZE,
  RECURRING_STATUSES,
  activeCountByKind,
  daysUntil,
  formatNextDate,
  isOverdue,
  pickNextPayment,
  recurringDisplayName,
  recurringStatus,
  sortForTab,
  splitByStatus,
} from '@/lib/recurringList'
import { nextUnhandledOccurrence } from '@/lib/recurrence'

const TODAY = '2026-12-06'

function make(overrides: Partial<RecurringItem> & { id: string }): RecurringItem {
  return {
    kind: 'expense',
    amount: 100,
    currency: 'UAH',
    categoryId: 'c1',
    description: null,
    frequency: { unit: 'month', interval: 1 },
    startDate: '2026-12-10',
    end: { type: 'never' },
    mode: 'auto',
    paused: false,
    handledThrough: null,
    handledAhead: [],
    occurrenceCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

// An item whose next unhandled occurrence is `next`.
function dueOn(
  id: string,
  next: string,
  extra: Partial<RecurringItem> = {},
): RecurringItem {
  return make({ id, startDate: next, ...extra })
}

// An item with no next occurrence left.
function ended(id: string, extra: Partial<RecurringItem> = {}): RecurringItem {
  const startDate = extra.startDate ?? '2026-01-01'
  return make({
    id,
    end: { type: 'afterCount', count: 1 },
    handledThrough: startDate,
    occurrenceCount: 1,
    ...extra,
    startDate,
  })
}

const nameOf = (i: RecurringItem) => i.description ?? ''
const ids = (items: ReadonlyArray<RecurringItem>) => items.map((i) => i.id)

beforeEach(() => {
  setLang('en', { persist: false })
})

afterEach(() => {
  setLang('en', { persist: false })
})

describe('constants', () => {
  it('lists the three statuses in tab order and pages by 15', () => {
    expect([...RECURRING_STATUSES]).toEqual(['active', 'paused', 'ended'])
    expect(RECURRING_PAGE_SIZE).toBe(15)
  })
})

describe('fixture sanity', () => {
  it('dueOn and ended build the next dates the tests rely on', () => {
    expect(nextUnhandledOccurrence(dueOn('a', '2026-12-10'))).toBe('2026-12-10')
    expect(nextUnhandledOccurrence(dueOn('b', '2027-01-05'))).toBe('2027-01-05')
    expect(nextUnhandledOccurrence(ended('c'))).toBeNull()
  })
})

describe('recurringStatus', () => {
  it('is active for an unpaused item with a next date', () => {
    expect(recurringStatus(dueOn('a', '2026-12-10'))).toBe('active')
  })

  it('is paused for a paused item that still has a next date', () => {
    expect(recurringStatus(dueOn('a', '2026-12-10', { paused: true }))).toBe(
      'paused',
    )
  })

  it('is ended for an unpaused item without a next date', () => {
    expect(recurringStatus(ended('a'))).toBe('ended')
  })

  it('is ended, not paused, for a paused item without a next date', () => {
    expect(recurringStatus(ended('a', { paused: true }))).toBe('ended')
  })

  it('an overdue unpaused item is still active', () => {
    expect(recurringStatus(dueOn('a', '2026-12-01'))).toBe('active')
  })
})

describe('splitByStatus', () => {
  it('puts each item in one list and keeps the input order inside each list', () => {
    const items = [
      dueOn('a1', '2026-12-20'),
      dueOn('p1', '2026-12-10', { paused: true }),
      ended('e1'),
      dueOn('a2', '2026-12-08'),
      ended('e2', { paused: true }),
      dueOn('p2', '2026-12-30', { paused: true }),
    ]

    const split = splitByStatus(items)

    expect(ids(split.active)).toEqual(['a1', 'a2'])
    expect(ids(split.paused)).toEqual(['p1', 'p2'])
    expect(ids(split.ended)).toEqual(['e1', 'e2'])
  })

  it('returns three empty lists for no items', () => {
    expect(splitByStatus([])).toEqual({ active: [], paused: [], ended: [] })
  })

  it('a different input gives different lists', () => {
    const split = splitByStatus([ended('e1')])

    expect(split.ended).toHaveLength(1)
    expect(split.active).toHaveLength(0)
  })
})

describe('recurringDisplayName', () => {
  const FOOD: Category = { id: 'c1', name: 'Food', icon: '🍔' }

  it('prefers the description', () => {
    expect(
      recurringDisplayName(make({ id: 'a', description: 'Netflix' }), FOOD, 'Unknown'),
    ).toBe('Netflix')
  })

  it('falls back to the category name when the description is null or empty', () => {
    expect(recurringDisplayName(make({ id: 'a' }), FOOD, 'Unknown')).toBe('Food')
    expect(
      recurringDisplayName(make({ id: 'a', description: '' }), FOOD, 'Unknown'),
    ).toBe('Food')
  })

  it('falls back to the unknown label when there is neither', () => {
    expect(recurringDisplayName(make({ id: 'a' }), undefined, 'Unknown')).toBe(
      'Unknown',
    )
    expect(recurringDisplayName(make({ id: 'a' }), undefined, 'Невідомо')).toBe(
      'Невідомо',
    )
  })
})

describe('sortForTab', () => {
  it('sorts active items by next date ascending', () => {
    const items = [
      dueOn('c', '2027-01-05', { description: 'C' }),
      dueOn('a', '2026-12-10', { description: 'A' }),
      dueOn('b', '2026-12-15', { description: 'B' }),
    ]

    expect(ids(sortForTab(items, 'active', nameOf, 'en'))).toEqual(['a', 'b', 'c'])
  })

  it('breaks date ties by name, ignoring case', () => {
    const items = [
      dueOn('x', '2026-12-10', { description: 'banana' }),
      dueOn('y', '2026-12-10', { description: 'Apple' }),
      dueOn('z', '2026-12-10', { description: 'cherry' }),
    ]

    expect(ids(sortForTab(items, 'active', nameOf, 'en'))).toEqual(['y', 'x', 'z'])
  })

  it('a date wins over a name', () => {
    const items = [
      dueOn('late', '2026-12-20', { description: 'Aaa' }),
      dueOn('early', '2026-12-10', { description: 'Zzz' }),
    ]

    expect(ids(sortForTab(items, 'active', nameOf, 'en'))).toEqual(['early', 'late'])
  })

  it('puts overdue active items first because their dates are the earliest', () => {
    const items = [
      dueOn('soon', '2026-12-10', { description: 'Soon' }),
      dueOn('overdue', '2026-12-01', { description: 'Overdue' }),
    ]

    expect(ids(sortForTab(items, 'active', nameOf, 'en'))).toEqual(['overdue', 'soon'])
  })

  it('sorts paused items by their raw next date, then by name', () => {
    const items = [
      dueOn('p2', '2026-12-20', { paused: true, description: 'Beta' }),
      dueOn('p1', '2026-11-01', { paused: true, description: 'Zeta' }),
      dueOn('p3', '2026-12-20', { paused: true, description: 'alpha' }),
    ]

    expect(ids(sortForTab(items, 'paused', nameOf, 'en'))).toEqual(['p1', 'p3', 'p2'])
  })

  it('sorts ended items by name only, ignoring case', () => {
    const items = [
      ended('e1', { description: 'Zed', startDate: '2026-01-01' }),
      ended('e2', { description: 'alpha', startDate: '2026-06-01' }),
      ended('e3', { description: 'Mid', startDate: '2026-03-01' }),
    ]

    expect(ids(sortForTab(items, 'ended', nameOf, 'en'))).toEqual(['e2', 'e3', 'e1'])
  })

  it('sorts by the names the callback returns', () => {
    const items = [
      dueOn('a', '2026-12-10', { description: 'Zzz' }),
      dueOn('b', '2026-12-10', { description: 'Aaa' }),
    ]

    const reversed = (i: RecurringItem) => (i.id === 'a' ? 'A' : 'B')

    expect(ids(sortForTab(items, 'active', nameOf, 'en'))).toEqual(['b', 'a'])
    expect(ids(sortForTab(items, 'active', reversed, 'en'))).toEqual(['a', 'b'])
  })

  it('returns a new array and leaves the input untouched', () => {
    const items = [
      dueOn('b', '2026-12-15'),
      dueOn('a', '2026-12-10'),
    ]

    const sorted = sortForTab(items, 'active', nameOf, 'en')

    expect(sorted).not.toBe(items)
    expect(ids(items)).toEqual(['b', 'a'])
    expect(ids(sorted)).toEqual(['a', 'b'])
  })
})

describe('isOverdue', () => {
  it('is true when the next date is before today', () => {
    expect(isOverdue(dueOn('a', '2026-12-05'), TODAY)).toBe(true)
  })

  it('is false for today and for later dates', () => {
    expect(isOverdue(dueOn('a', TODAY), TODAY)).toBe(false)
    expect(isOverdue(dueOn('a', '2026-12-07'), TODAY)).toBe(false)
  })

  it('is false for an item with no next date', () => {
    expect(isOverdue(ended('a'), TODAY)).toBe(false)
  })

  it('depends on today', () => {
    const item = dueOn('a', '2026-12-10')

    expect(isOverdue(item, '2026-12-09')).toBe(false)
    expect(isOverdue(item, '2026-12-11')).toBe(true)
  })
})

describe('pickNextPayment', () => {
  it('picks the earliest upcoming expense: today 2026-12-06, due 2027-01-05, 2026-12-10, 2026-12-15', () => {
    const items = [
      dueOn('jan', '2027-01-05'),
      dueOn('dec10', '2026-12-10'),
      dueOn('dec15', '2026-12-15'),
    ]

    const next = pickNextPayment(items, TODAY)

    expect(next?.item.id).toBe('dec10')
    expect(next?.date).toBe('2026-12-10')
  })

  it('a different set gives a different winner', () => {
    const items = [dueOn('jan', '2027-01-05'), dueOn('dec15', '2026-12-15')]

    expect(pickNextPayment(items, TODAY)?.item.id).toBe('dec15')
  })

  it('an item due today counts', () => {
    const next = pickNextPayment(
      [dueOn('later', '2026-12-10'), dueOn('now', TODAY)],
      TODAY,
    )

    expect(next?.item.id).toBe('now')
    expect(next?.date).toBe(TODAY)
  })

  it('on a date tie the item first in the given order wins', () => {
    const a = dueOn('a', '2026-12-10')
    const b = dueOn('b', '2026-12-10')

    expect(pickNextPayment([a, b], TODAY)?.item.id).toBe('a')
    expect(pickNextPayment([b, a], TODAY)?.item.id).toBe('b')
  })

  it('never picks income, paused, ended or overdue items', () => {
    const items = [
      dueOn('income', '2026-12-07', { kind: 'income' }),
      dueOn('paused', '2026-12-07', { paused: true }),
      ended('ended'),
      dueOn('overdue-auto', '2026-12-01', { mode: 'auto' }),
      dueOn('overdue-ask', '2026-12-02', { mode: 'ask' }),
      dueOn('valid', '2026-12-30'),
    ]

    expect(pickNextPayment(items, TODAY)?.item.id).toBe('valid')
    expect(pickNextPayment(items.slice(0, 5), TODAY)).toBeNull()
  })

  it('returns null for no items', () => {
    expect(pickNextPayment([], TODAY)).toBeNull()
  })

  it('depends on today', () => {
    const items = [dueOn('a', '2026-12-10'), dueOn('b', '2026-12-20')]

    expect(pickNextPayment(items, '2026-12-06')?.item.id).toBe('a')
    expect(pickNextPayment(items, '2026-12-11')?.item.id).toBe('b')
  })
})

describe('daysUntil', () => {
  it('is 0 for the same day and 1 for the next day', () => {
    expect(daysUntil('2026-12-06', '2026-12-06')).toBe(0)
    expect(daysUntil('2026-12-06', '2026-12-07')).toBe(1)
  })

  it('counts whole calendar days', () => {
    expect(daysUntil('2026-12-06', '2026-12-10')).toBe(4)
    expect(daysUntil('2026-12-06', '2027-01-05')).toBe(30)
  })

  it('crosses a year boundary', () => {
    expect(daysUntil('2026-12-31', '2027-01-01')).toBe(1)
  })

  it('is not shifted by daylight saving changes', () => {
    expect(daysUntil('2026-03-28', '2026-03-30')).toBe(2)
    expect(daysUntil('2026-10-24', '2026-10-26')).toBe(2)
    expect(daysUntil('2026-03-01', '2026-04-01')).toBe(31)
  })
})

describe('formatNextDate', () => {
  it('shows day and month in the current year', () => {
    expect(formatNextDate('2026-12-10', TODAY, 'en')).toBe('10 Dec')
  })

  it('adds the year when it differs from the current year', () => {
    expect(formatNextDate('2027-03-03', TODAY, 'en')).toBe('3 Mar 2027')
  })

  it('follows the language', () => {
    expect(formatNextDate('2026-12-10', TODAY, 'uk')).toBe(
      formatDateRange('2026-12-10', '2026-12-10', false, 'uk'),
    )
    expect(formatNextDate('2027-03-03', TODAY, 'uk')).toBe(
      formatDateRange('2027-03-03', '2027-03-03', true, 'uk'),
    )
    expect(formatNextDate('2026-12-10', TODAY, 'uk')).not.toBe(
      formatNextDate('2026-12-10', TODAY, 'en'),
    )
  })

  it('defaults to the UI language', () => {
    expect(formatNextDate('2026-12-10', TODAY)).toBe('10 Dec')
    setLang('uk', { persist: false })
    expect(formatNextDate('2026-12-10', TODAY)).toBe(
      formatDateRange('2026-12-10', '2026-12-10', false, 'uk'),
    )
  })
})

describe('activeCountByKind', () => {
  it('counts the items of each kind', () => {
    const items = [
      dueOn('e1', '2026-12-10'),
      dueOn('e2', '2026-12-11'),
      dueOn('e3', '2026-12-12'),
      dueOn('i1', '2026-12-13', { kind: 'income' }),
    ]

    expect(activeCountByKind(items)).toEqual({ expense: 3, income: 1 })
  })

  it('is 0 and 0 for no items and follows the input', () => {
    expect(activeCountByKind([])).toEqual({ expense: 0, income: 0 })
    expect(
      activeCountByKind([dueOn('i1', '2026-12-13', { kind: 'income' })]),
    ).toEqual({ expense: 0, income: 1 })
  })
})
