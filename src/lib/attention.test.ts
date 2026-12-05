// No CONTRACT_GAPs: buildAttentionItems, its order, kinds and keys are specified
// in the Interface Contract (Lib: attention).

import { describe, expect, it } from 'vitest'

import type { BudgetWatchItem } from '@/lib/dashboardSummary'
import type { RecurringItem, RecurringOccurrence } from '@/lib/domain'
import type { AttentionInput } from '@/lib/attention'
import { buildAttentionItems } from '@/lib/attention'

function recurring(id: string): RecurringItem {
  return {
    id,
    kind: 'expense',
    amount: 100,
    currency: 'UAH',
    categoryId: 'c1',
    description: null,
    frequency: { unit: 'month', interval: 1 },
    startDate: '2026-10-15',
    end: { type: 'never' },
    mode: 'ask',
    paused: false,
    handledThrough: null,
    handledAhead: [],
    occurrenceCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

const occurrence = (id: string, occurrenceDate: string): RecurringOccurrence => ({
  item: recurring(id),
  occurrenceDate,
})

function budget(
  categoryId: string,
  status: BudgetWatchItem['status'],
): BudgetWatchItem {
  const ratio = status === 'ok' ? 0.3 : status === 'warning' ? 0.9 : 1.4
  return {
    categoryId,
    name: categoryId.toUpperCase(),
    spent: ratio * 100,
    limit: 100,
    ratio,
    status,
  }
}

const NOTHING: AttentionInput = {
  installHint: false,
  recoveryKey: false,
  backupReminder: false,
  due: [],
  budgetWatch: [],
  pendingCount: 0,
}

const build = (overrides: Partial<AttentionInput>) =>
  buildAttentionItems({ ...NOTHING, ...overrides })

describe('buildAttentionItems', () => {
  it('is empty when there is nothing to say', () => {
    expect(build({})).toEqual([])
  })

  it('has one item per flag, with a stable key', () => {
    expect(build({ installHint: true })).toEqual([
      { kind: 'install-hint', key: 'install-hint' },
    ])
    expect(build({ recoveryKey: true })).toEqual([
      { kind: 'recovery-key', key: 'recovery-key' },
    ])
    expect(build({ backupReminder: true })).toEqual([
      { kind: 'backup-reminder', key: 'backup-reminder' },
    ])
  })

  it('orders install hint, recovery key, backup, due, budgets, conversion', () => {
    const items = build({
      pendingCount: 2,
      budgetWatch: [budget('food', 'over')],
      due: [occurrence('r1', '2026-12-01')],
      backupReminder: true,
      recoveryKey: true,
      installHint: true,
    })

    expect(items.map((i) => i.kind)).toEqual([
      'install-hint',
      'recovery-key',
      'backup-reminder',
      'recurring-due',
      'budget',
      'conversion-pending',
    ])
  })

  it('has one recurring-due item per occurrence, in input order, with its own key', () => {
    const items = build({
      due: [
        occurrence('r2', '2026-12-03'),
        occurrence('r1', '2026-12-01'),
        occurrence('r1', '2026-12-04'),
      ],
    })

    expect(items.map((i) => i.key)).toEqual([
      'recurring-due:r2:2026-12-03',
      'recurring-due:r1:2026-12-01',
      'recurring-due:r1:2026-12-04',
    ])
    const first = items[0]
    expect(first.kind).toBe('recurring-due')
    if (first.kind === 'recurring-due') {
      expect(first.occurrence.item.id).toBe('r2')
      expect(first.occurrence.occurrenceDate).toBe('2026-12-03')
    }
  })

  it('keeps only warning and over budgets, in input order', () => {
    const items = build({
      budgetWatch: [
        budget('a', 'ok'),
        budget('b', 'warning'),
        budget('c', 'over'),
        budget('d', 'ok'),
        budget('e', 'warning'),
      ],
    })

    expect(items.map((i) => i.key)).toEqual(['budget:b', 'budget:c', 'budget:e'])
    const second = items[1]
    expect(second.kind).toBe('budget')
    if (second.kind === 'budget') expect(second.budget.status).toBe('over')
  })

  it('has no budget item when every budget is ok', () => {
    expect(build({ budgetWatch: [budget('a', 'ok'), budget('b', 'ok')] })).toEqual([])
  })

  it('adds the conversion note only when entries are pending, with the count', () => {
    expect(build({ pendingCount: 0 })).toEqual([])

    const one = build({ pendingCount: 1 })
    const many = build({ pendingCount: 7 })
    expect(one).toEqual([{ kind: 'conversion-pending', key: 'conversion-pending', count: 1 }])
    expect(many).toEqual([{ kind: 'conversion-pending', key: 'conversion-pending', count: 7 }])
  })

  it('counts every message as one item: the row count is items.length', () => {
    const few = build({ installHint: true, backupReminder: true })
    const more = build({
      installHint: true,
      backupReminder: true,
      due: [occurrence('r1', '2026-12-01'), occurrence('r1', '2026-12-02')],
      budgetWatch: [budget('x', 'warning')],
      pendingCount: 4,
    })

    expect(few).toHaveLength(2)
    expect(more).toHaveLength(6)
  })

  it('keys are unique within one list', () => {
    const items = build({
      installHint: true,
      recoveryKey: true,
      backupReminder: true,
      due: [occurrence('r1', '2026-12-01'), occurrence('r2', '2026-12-01')],
      budgetWatch: [budget('a', 'over'), budget('b', 'over')],
      pendingCount: 1,
    })

    expect(new Set(items.map((i) => i.key)).size).toBe(items.length)
  })
})
