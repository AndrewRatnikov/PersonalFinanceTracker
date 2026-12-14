// Layer 4 of src/lib/db: income entries.

import { isLive } from '../syncRecords'
import {
  SYNC_META_KEY,
  readStore,
  stampCreated,
  withSpaceLock,
} from './context'
import { liveRecords, nowIso, softDeleteIn, withoutRev } from './records'
import { openRevCounter } from './revs'
import { writeKeysMany } from './storage'
import { afterCommit } from './events'
import { conversionOnSave, readMainCurrency } from './settings'
import { liveCategories } from './categories'
import type {
  Category,
  CreateIncomeInput,
  IncomeEntry,
  UpdateIncomeInput,
} from '../domain'
import type { SpaceCtx } from './context'

// ── Income ────────────────────────────────────────────────────────────────────

function joinIncomeCategories(
  income: Array<IncomeEntry>,
  categories: Array<Category>,
): Array<IncomeEntry> {
  const categoryMap = new Map(categories.map((c) => [c.id, c]))
  return income.map((i) => ({
    ...i,
    category: categoryMap.get(i.categoryId),
  }))
}

export async function getAllIncomeIn(ctx: SpaceCtx): Promise<Array<IncomeEntry>> {
  const income = liveRecords((await readStore(ctx, 'income')) ?? [])
  return joinIncomeCategories(income, await liveCategories(ctx, 'incomeCategories'))
}

export async function withIncomeCategory(ctx: SpaceCtx, entry: IncomeEntry): Promise<IncomeEntry> {
  const categories = await liveCategories(ctx, 'incomeCategories')
  const category = categories.find((c) => c.id === entry.categoryId)
  return { ...withoutRev(entry), category }
}

export async function addIncomeIn(
  ctx: SpaceCtx,
  input: CreateIncomeInput,
): Promise<IncomeEntry> {
  const main = await readMainCurrency(ctx)
  const entry = await withSpaceLock(ctx, ['income', SYNC_META_KEY], async () => {
    const income = (await readStore(ctx, 'income')) ?? []
    const now = nowIso()
    const created: IncomeEntry = {
      id: crypto.randomUUID(),
      categoryId: input.categoryId,
      amount: input.amount,
      currency: input.currency,
      description: input.description,
      createdAt: input.createdAt ?? now,
      updatedAt: now,
    }
    const conversion = conversionOnSave(created, main)
    if (conversion) created.conversion = conversion
    const counter = await openRevCounter(ctx)
    stampCreated(counter.member, created, { paidBy: input.paidBy })
    await writeKeysMany(
      ctx,
      { income: [...income, { ...created, rev: counter.next() }] },
      counter,
    )
    return created
  })
  await afterCommit(ctx, ['income'])
  return withIncomeCategory(ctx, entry)
}

export async function updateIncomeIn(
  ctx: SpaceCtx,
  id: string,
  patch: UpdateIncomeInput,
): Promise<IncomeEntry> {
  const main = await readMainCurrency(ctx)
  const entry = await withSpaceLock(ctx, ['income', SYNC_META_KEY], async () => {
    const income = (await readStore(ctx, 'income')) ?? []
    const index = income.findIndex((e) => e.id === id && isLive(e))
    if (index === -1) {
      throw new Error(`updateIncome: income not found: ${id}`)
    }
    const existing = income[index]

    const createdAt = patch.createdAt ?? existing.createdAt
    if (isNaN(new Date(createdAt).getTime())) {
      throw new Error(`updateIncome: invalid createdAt "${createdAt}"`)
    }

    if (patch.categoryId !== undefined) {
      const categories = await liveCategories(ctx, 'incomeCategories')
      if (!categories.some((c) => c.id === patch.categoryId)) {
        throw new Error(`updateIncome: unknown categoryId "${patch.categoryId}"`)
      }
    }

    const description =
      patch.description !== undefined
        ? patch.description === ''
          ? null
          : patch.description
        : existing.description

    // Built from scratch: the legacy `source` is never written by updates.
    // The date (`createdAt`) is kept unless the patch moves it.
    const updated: IncomeEntry = {
      id: existing.id,
      categoryId: patch.categoryId ?? existing.categoryId,
      amount: patch.amount ?? existing.amount,
      currency: patch.currency ?? existing.currency,
      description,
      createdAt,
      updatedAt: nowIso(),
    }
    // A generated record keeps its idempotency key (recurringId + occurrenceDate).
    if (existing.recurringId !== undefined) {
      updated.recurringId = existing.recurringId
    }
    if (existing.occurrenceDate !== undefined) {
      updated.occurrenceDate = existing.occurrenceDate
    }
    // The conversion stays while amount, currency and date are unchanged;
    // otherwise it is the identity (in the main currency) or dropped
    // (pending). A manual rate stays unless the currency changed.
    const sameMoney =
      updated.amount === existing.amount &&
      updated.currency === existing.currency &&
      updated.createdAt === existing.createdAt
    const conversion = sameMoney ? existing.conversion : conversionOnSave(updated, main)
    if (conversion !== undefined) updated.conversion = conversion
    if (existing.manualRate !== undefined && updated.currency === existing.currency) {
      updated.manualRate = existing.manualRate
    }

    const counter = await openRevCounter(ctx)
    // Family: createdBy and paidBy (received by) stay; updatedBy is this
    // writer (left out when unknown).
    if (counter.member !== undefined) {
      if (existing.createdBy !== undefined) updated.createdBy = existing.createdBy
      if (existing.paidBy !== undefined) updated.paidBy = existing.paidBy
      if (counter.member) updated.updatedBy = counter.member
    }
    const next = [...income]
    next[index] = { ...updated, rev: counter.next() }
    await writeKeysMany(ctx, { income: next }, counter)
    return updated
  })
  await afterCommit(ctx, ['income'])
  return withIncomeCategory(ctx, entry)
}

export async function deleteIncomeIn(ctx: SpaceCtx, id: string): Promise<void> {
  if (await softDeleteIn(ctx, 'income', id)) await afterCommit(ctx, ['income'])
}
