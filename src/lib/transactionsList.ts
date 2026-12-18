// The merged money-in/money-out list of /transactions: merge, filter, totals
// and bulk-selection keys. Pure: no IndexedDB, no React.

import { applyTransactionsFilter } from './expenseDraft'
import { filterByMember } from './memberStats'
import { mainAmountOf } from './money'
import type { Currency, Expense, IncomeEntry } from './domain'
import type { TransactionsFilter } from './expenseDraft'

export type EntryKind = 'expense' | 'income'

export type ListEntry =
  | { kind: 'expense'; entry: Expense }
  | { kind: 'income'; entry: IncomeEntry }

const KIND_ORDER: Record<EntryKind, number> = { expense: 0, income: 1 }

/** Newest first by createdAt; ties: expense before income, then id ascending. */
export function mergeEntries(
  expenses: ReadonlyArray<Expense>,
  income: ReadonlyArray<IncomeEntry>,
): Array<ListEntry> {
  const list: Array<ListEntry> = [
    ...expenses.map((entry): ListEntry => ({ kind: 'expense', entry })),
    ...income.map((entry): ListEntry => ({ kind: 'income', entry })),
  ]
  list.sort((a, b) => {
    const byDate = b.entry.createdAt.localeCompare(a.entry.createdAt)
    if (byDate !== 0) return byDate
    const byKind = KIND_ORDER[a.kind] - KIND_ORDER[b.kind]
    if (byKind !== 0) return byKind
    return a.entry.id < b.entry.id ? -1 : a.entry.id > b.entry.id ? 1 : 0
  })
  return list
}

/** `${kind}:${id}`, the bulk-selection key. */
export function selectionKey(
  item: Pick<ListEntry, 'kind'> & { entry: { id: string } },
): string {
  return `${item.kind}:${item.entry.id}`
}

/** Selection keys split per kind, ids in the order given; unknown prefixes are ignored. */
export function splitSelectionKeys(keys: Iterable<string>): {
  expense: Array<string>
  income: Array<string>
} {
  const result: { expense: Array<string>; income: Array<string> } = {
    expense: [],
    income: [],
  }
  for (const key of keys) {
    const at = key.indexOf(':')
    if (at < 0) continue
    const kind = key.slice(0, at)
    const id = key.slice(at + 1)
    if (kind === 'expense' || kind === 'income') result[kind].push(id)
  }
  return result
}

/** The kind of a category id: 'expense' if the expense list has it, else 'income' if the income list has it, else null. */
export function categoryKindOf(
  id: string,
  expenseCategories: ReadonlyArray<{ id: string }>,
  incomeCategories: ReadonlyArray<{ id: string }>,
): EntryKind | null {
  if (expenseCategories.some((c) => c.id === id)) return 'expense'
  if (incomeCategories.some((c) => c.id === id)) return 'income'
  return null
}

export interface EntriesFilter {
  /** Effective type; undefined = All. */
  type?: EntryKind
  /** The URL range/category filter (transactionsFilter), null = none. */
  url?: TransactionsFilter | null
  /** The CategoryFilter dropdown value; null/undefined = every category. */
  categoryId?: string | null
  /** Member filter value ('all' or a member id); undefined = no member filter (not Family). */
  memberId?: string
}

/** Applies, in order: type, URL range/category (applyTransactionsFilter on the entry), dropdown category, member (filterByMember). */
export function filterEntries(
  list: ReadonlyArray<ListEntry>,
  filter: EntriesFilter,
): Array<ListEntry> {
  let result: Array<ListEntry> = list.slice()
  const { type, url, categoryId, memberId } = filter
  if (type !== undefined) result = result.filter((item) => item.kind === type)
  if (url !== undefined && url !== null) {
    result = result.filter((item) => applyTransactionsFilter([item.entry], url).length > 0)
  }
  if (categoryId !== undefined && categoryId !== null) {
    result = result.filter((item) => item.entry.categoryId === categoryId)
  }
  if (memberId !== undefined) {
    const kept = new Set(filterByMember(result.map((item) => item.entry), memberId))
    result = result.filter((item) => kept.has(item.entry))
  }
  return result
}

export interface EntriesTotals {
  /** Sum of mainAmountOf over income entries that have one. */
  income: number
  /** Same over expenses. */
  expenses: number
  /** income - expenses. */
  net: number
  /** Entries (both kinds) whose mainAmountOf is null. */
  pending: number
}

export function summarizeEntries(
  list: ReadonlyArray<ListEntry>,
  mainCurrency: Currency,
): EntriesTotals {
  let income = 0
  let expenses = 0
  let pending = 0
  for (const item of list) {
    const amount = mainAmountOf(item.entry, mainCurrency)
    if (amount === null) {
      pending += 1
      continue
    }
    if (item.kind === 'income') income += amount
    else expenses += amount
  }
  return { income, expenses, net: income - expenses, pending }
}
