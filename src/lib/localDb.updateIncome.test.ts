// No CONTRACT_GAPs: the `updateIncome` contract (signature, rules, errors, and
// the new `createdAt` patch field) is fully specified in the Interface Contract
// (function: updateIncome / updateIncomeIn).
//
// Integration style (as localDb.update.test.ts / localDb.readOnly.test.ts): real
// crypto and real localDb, idb-keyval backed by a Map. The main currency is the
// default one (UAH).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getAccountSession } from '@/lib/accountSession'
import { decryptValue } from '@/lib/crypto'
import {
  SpaceReadOnlyError,
  addIncome,
  addIncomeCategory,
  addRepeatingIncome,
  applyEntryConversions,
  createLocalSpace,
  deleteIncome,
  getAllIncome,
  getLocalRev,
  spaceDb,
  unlockLocalDb,
  updateIncome,
  updateSpaceEntry,
  wipeLocalDbKey,
} from '@/lib/localDb'
import { clearKeyring } from '@/lib/spaces/keyring'
import { setSyncChannel } from '@/lib/syncChannel'

const { mockStore } = vi.hoisted(() => ({ mockStore: new Map<string, unknown>() }))

vi.mock('idb-keyval', () => ({
  createStore: () => 'mock-store',
  get: (key: string) => Promise.resolve(mockStore.get(key)),
  getMany: (list: Array<string>) => Promise.resolve(list.map((k) => mockStore.get(k))),
  set: (key: string, value: unknown) => {
    mockStore.set(key, value)
    return Promise.resolve()
  },
  setMany: (entries: Array<[string, unknown]>) => {
    for (const [key, value] of entries) mockStore.set(key, value)
    return Promise.resolve()
  },
  del: (key: string) => {
    mockStore.delete(key)
    return Promise.resolve()
  },
  delMany: (list: Array<string>) => {
    for (const key of list) mockStore.delete(key)
    return Promise.resolve()
  },
  clear: () => {
    mockStore.clear()
    return Promise.resolve()
  },
  keys: () => Promise.resolve(Array.from(mockStore.keys())),
}))
vi.mock('@/lib/accountSession', () => ({ getAccountSession: vi.fn() }))

const T0 = '2026-10-30T09:00:00.000Z'
const T1 = '2026-11-02T10:30:00.000Z'
const MARCH = '2026-03-15T12:00:00.000Z'
const MAY = '2026-05-20T12:00:00.000Z'
const JUNE = '2026-06-11T12:00:00.000Z'

let dek: CryptoKey

function snapshot(): Map<string, unknown> {
  return new Map(mockStore)
}

function changedKeys(before: Map<string, unknown>): Array<string> {
  const all = new Set([...before.keys(), ...mockStore.keys()])
  return Array.from(all).filter((k) => before.get(k) !== mockStore.get(k))
}

async function readRaw(key: string): Promise<Array<Record<string, unknown>>> {
  const raw = mockStore.get(key)
  if (!(raw instanceof Uint8Array)) return []
  return (await decryptValue(dek, raw)) as Array<Record<string, unknown>>
}

async function reason(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => null,
    (e: unknown) => e,
  )
}

beforeEach(async () => {
  mockStore.clear()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(T0))
  vi.mocked(getAccountSession).mockReset()
  vi.mocked(getAccountSession).mockResolvedValue({ userId: 'user-1', email: null, name: null, avatarUrl: null })
  setSyncChannel(null)
  clearKeyring()
  dek = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ])
  unlockLocalDb(dek)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('localDb.updateIncome: patching fields', () => {
  it('changes amount, currency, category and description and joins the category', async () => {
    const salary = await addIncomeCategory({ name: 'Salary', icon: '💼' })
    const gifts = await addIncomeCategory({ name: 'Gifts', icon: '🎁' })
    const created = await addIncome({
      categoryId: salary.id,
      amount: 100,
      currency: 'UAH',
      description: 'March',
      createdAt: MARCH,
    })

    const updated = await updateIncome(created.id, {
      amount: 250.5,
      currency: 'EUR',
      categoryId: gifts.id,
      description: 'Birthday',
    })

    expect(updated.id).toBe(created.id)
    expect(updated.amount).toBe(250.5)
    expect(updated.currency).toBe('EUR')
    expect(updated.categoryId).toBe(gifts.id)
    expect(updated.category?.name).toBe('Gifts')
    expect(updated.description).toBe('Birthday')
    const [stored] = await getAllIncome()
    expect(stored.amount).toBe(250.5)
    expect(stored.categoryId).toBe(gifts.id)
  })

  it('leaves omitted fields as they were', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addIncome({
      categoryId: salary.id,
      amount: 100,
      currency: 'EUR',
      description: 'March',
      createdAt: MARCH,
    })

    const updated = await updateIncome(created.id, { amount: 7 })

    expect(updated.amount).toBe(7)
    expect(updated.currency).toBe('EUR')
    expect(updated.categoryId).toBe(salary.id)
    expect(updated.description).toBe('March')
  })

  it('keeps createdAt when it is omitted, and stamps updatedAt with now', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addIncome({
      categoryId: salary.id,
      amount: 100,
      currency: 'UAH',
      createdAt: MARCH,
    })
    vi.setSystemTime(new Date(T1))

    const updated = await updateIncome(created.id, { amount: 101 })

    expect(updated.createdAt).toBe(MARCH)
    expect(updated.updatedAt).toBe(T1)
    expect(updated.updatedAt).not.toBe(T0)
    const [stored] = await getAllIncome()
    expect(stored.createdAt).toBe(MARCH)
  })

  it('stores a given createdAt as is and stamps updatedAt with now', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addIncome({
      categoryId: salary.id,
      amount: 100,
      currency: 'UAH',
      createdAt: MARCH,
    })
    vi.setSystemTime(new Date(T1))

    const updated = await updateIncome(created.id, { createdAt: MAY })

    expect(updated.createdAt).toBe(MAY)
    expect(updated.createdAt).not.toBe(MARCH)
    expect(updated.updatedAt).toBe(T1)
    const [stored] = await getAllIncome()
    expect(stored.createdAt).toBe(MAY)
    expect(stored.amount).toBe(100)
  })

  it('a different createdAt gives a different stored date', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addIncome({
      categoryId: salary.id,
      amount: 100,
      currency: 'UAH',
      createdAt: MARCH,
    })

    const first = await updateIncome(created.id, { createdAt: MAY })
    const second = await updateIncome(created.id, { createdAt: JUNE })

    expect(first.createdAt).toBe(MAY)
    expect(second.createdAt).toBe(JUNE)
    expect((await getAllIncome())[0].createdAt).toBe(JUNE)
  })

  it('stores an empty-string description as null and keeps one that is omitted', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addIncome({
      categoryId: salary.id,
      amount: 100,
      currency: 'UAH',
      description: 'March',
    })

    const cleared = await updateIncome(created.id, { description: '' })
    expect(cleared.description).toBeNull()

    const again = await updateIncome(created.id, { amount: 5 })
    expect(again.description).toBeNull()
  })

  it('never returns the local rev', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addIncome({ categoryId: salary.id, amount: 1, currency: 'UAH' })

    const updated = await updateIncome(created.id, { amount: 2 })

    expect('rev' in updated).toBe(false)
  })

  it('gives the edited record exactly one new rev and advances meta:sync', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addIncome({ categoryId: salary.id, amount: 100, currency: 'UAH' })
    const before = await getLocalRev()
    const snap = snapshot()

    await updateIncome(created.id, { amount: 222 })

    expect(await getLocalRev()).toBe(before + 1)
    const stored = (await readRaw('income')).find((e) => e.id === created.id)
    expect(stored?.amount).toBe(222)
    expect(stored?.rev).toBe(before + 1)
    expect(
      changedKeys(snap)
        .filter((k) => k !== 'meta:settings')
        .sort(),
    ).toEqual(['income', 'meta:sync'])
  })

  it('a date change alone gives exactly one new rev and only touches income and meta:sync', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addIncome({
      categoryId: salary.id,
      amount: 100,
      currency: 'UAH',
      createdAt: MARCH,
    })
    const before = await getLocalRev()
    const snap = snapshot()

    await updateIncome(created.id, { createdAt: MAY })

    expect(await getLocalRev()).toBe(before + 1)
    const stored = (await readRaw('income')).find((e) => e.id === created.id)
    expect(stored?.createdAt).toBe(MAY)
    expect(stored?.rev).toBe(before + 1)
    expect(
      changedKeys(snap)
        .filter((k) => k !== 'meta:settings')
        .sort(),
    ).toEqual(['income', 'meta:sync'])
  })

  it('keeps recurringId and occurrenceDate of a generated entry', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addRepeatingIncome(
      { categoryId: salary.id, amount: 100, currency: 'UAH' },
      'month',
    )
    expect(created.recurringId).toBeTruthy()

    await updateIncome(created.id, { amount: 120 })

    const stored = (await getAllIncome()).find((e) => e.id === created.id)
    expect(stored?.amount).toBe(120)
    expect(stored?.recurringId).toBe(created.recurringId)
    expect(stored?.occurrenceDate).toBe(created.occurrenceDate)
  })

  it('keeps recurringId and occurrenceDate of a generated entry when its date changes', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addRepeatingIncome(
      { categoryId: salary.id, amount: 100, currency: 'UAH' },
      'month',
    )
    expect(created.recurringId).toBeTruthy()
    expect(created.occurrenceDate).toBeTruthy()

    const updated = await updateIncome(created.id, { createdAt: MAY })

    expect(updated.createdAt).toBe(MAY)
    expect(updated.createdAt).not.toBe(created.createdAt)
    expect(updated.recurringId).toBe(created.recurringId)
    expect(updated.occurrenceDate).toBe(created.occurrenceDate)
    const stored = (await getAllIncome()).find((e) => e.id === created.id)
    expect(stored?.createdAt).toBe(MAY)
    expect(stored?.recurringId).toBe(created.recurringId)
    expect(stored?.occurrenceDate).toBe(created.occurrenceDate)
  })
})

describe('localDb.updateIncome: conversion', () => {
  const conversionFor = (rateDate: string) => ({
    mainCurrency: 'UAH' as const,
    rate: 45,
    mainAmount: 4500,
    rateDate,
    source: 'nbu' as const,
  })

  it('recomputes the identity conversion when the amount of a main-currency entry changes', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addIncome({ categoryId: salary.id, amount: 100, currency: 'UAH' })

    const first = await updateIncome(created.id, { amount: 300 })
    const second = await updateIncome(created.id, { amount: 450 })

    expect(first.conversion?.mainAmount).toBe(300)
    expect(second.conversion?.mainAmount).toBe(450)
  })

  it('keeps the stored conversion while amount and currency are unchanged', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const gifts = await addIncomeCategory({ name: 'Gifts' })
    const created = await addIncome({
      categoryId: salary.id,
      amount: 100,
      currency: 'EUR',
      createdAt: MARCH,
    })
    const conversion = {
      mainCurrency: 'UAH' as const,
      rate: 45,
      mainAmount: 4500,
      rateDate: '2026-03-15',
      source: 'nbu' as const,
    }
    await applyEntryConversions('income', 'UAH', [
      { id: created.id, amount: 100, currency: 'EUR', createdAt: MARCH, conversion },
    ])

    const updated = await updateIncome(created.id, {
      description: 'new text',
      categoryId: gifts.id,
    })

    expect(updated.conversion).toEqual(conversion)
  })

  it('keeps the stored conversion when amount, currency and createdAt are all unchanged', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addIncome({
      categoryId: salary.id,
      amount: 100,
      currency: 'EUR',
      createdAt: MARCH,
    })
    const conversion = conversionFor('2026-03-15')
    await applyEntryConversions('income', 'UAH', [
      { id: created.id, amount: 100, currency: 'EUR', createdAt: MARCH, conversion },
    ])

    const updated = await updateIncome(created.id, {
      amount: 100,
      currency: 'EUR',
      createdAt: MARCH,
      description: 'same money, same day',
    })

    expect(updated.conversion).toEqual(conversion)
    expect(updated.createdAt).toBe(MARCH)
  })

  it('drops the stored conversion (rate pending) when the amount of a foreign entry changes', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addIncome({
      categoryId: salary.id,
      amount: 100,
      currency: 'EUR',
      createdAt: MARCH,
    })
    await applyEntryConversions('income', 'UAH', [
      {
        id: created.id,
        amount: 100,
        currency: 'EUR',
        createdAt: MARCH,
        conversion: {
          mainCurrency: 'UAH',
          rate: 45,
          mainAmount: 4500,
          rateDate: '2026-03-15',
          source: 'nbu',
        },
      },
    ])

    const updated = await updateIncome(created.id, { amount: 200 })

    expect(updated.conversion).toBeUndefined()
  })

  it('drops the stored conversion (rate pending) when only the date of a foreign entry changes', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addIncome({
      categoryId: salary.id,
      amount: 100,
      currency: 'EUR',
      createdAt: MARCH,
    })
    await applyEntryConversions('income', 'UAH', [
      {
        id: created.id,
        amount: 100,
        currency: 'EUR',
        createdAt: MARCH,
        conversion: conversionFor('2026-03-15'),
      },
    ])
    expect((await getAllIncome())[0].conversion).toBeDefined()

    const updated = await updateIncome(created.id, { createdAt: MAY })

    expect(updated.createdAt).toBe(MAY)
    expect(updated.conversion).toBeUndefined()
    expect(updated.amount).toBe(100)
    expect(updated.currency).toBe('EUR')
    expect((await getAllIncome())[0].conversion).toBeUndefined()
  })

  it('a date change on a main-currency entry gives the identity conversion with the new rateDate', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addIncome({
      categoryId: salary.id,
      amount: 100,
      currency: 'UAH',
      createdAt: MARCH,
    })

    const moved = await updateIncome(created.id, { createdAt: MAY })
    const movedAgain = await updateIncome(created.id, { createdAt: JUNE })

    expect(moved.conversion?.mainCurrency).toBe('UAH')
    expect(moved.conversion?.mainAmount).toBe(100)
    expect(moved.conversion?.rateDate).toBe('2026-05-20')
    expect(movedAgain.conversion?.rateDate).toBe('2026-06-11')
    expect(movedAgain.conversion?.rateDate).not.toBe(moved.conversion?.rateDate)
  })

  it('a foreign entry changed to the main currency gets the identity conversion', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addIncome({ categoryId: salary.id, amount: 80, currency: 'EUR' })

    const updated = await updateIncome(created.id, { currency: 'UAH' })

    expect(updated.conversion?.mainAmount).toBe(80)
    expect(updated.conversion?.mainCurrency).toBe('UAH')
  })
})

describe('localDb.updateIncome: errors write nothing', () => {
  it('throws "not found" for a missing id', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    await addIncome({ categoryId: salary.id, amount: 1, currency: 'UAH' })
    const before = snapshot()

    const error = await reason(updateIncome('missing-id', { amount: 5 }))

    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toContain('not found')
    expect(changedKeys(before)).toEqual([])
  })

  it('throws "not found" for a deleted entry', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addIncome({ categoryId: salary.id, amount: 1, currency: 'UAH' })
    await deleteIncome(created.id)
    const before = snapshot()

    const error = await reason(updateIncome(created.id, { amount: 5 }))

    expect((error as Error).message).toContain('not found')
    expect(changedKeys(before)).toEqual([])
  })

  it('throws "unknown categoryId" for a category that does not exist', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addIncome({ categoryId: salary.id, amount: 1, currency: 'UAH' })
    const before = snapshot()

    const error = await reason(updateIncome(created.id, { categoryId: 'nope' }))

    expect((error as Error).message).toContain('unknown categoryId')
    expect(changedKeys(before)).toEqual([])
    expect((await getAllIncome())[0].categoryId).toBe(salary.id)
  })

  it('rejects an unparseable createdAt with the invalid createdAt message and writes nothing', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addIncome({
      categoryId: salary.id,
      amount: 1,
      currency: 'UAH',
      createdAt: MARCH,
    })
    const before = snapshot()

    const error = await reason(updateIncome(created.id, { amount: 9, createdAt: 'not-a-date' }))

    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toBe('updateIncome: invalid createdAt "not-a-date"')
    expect(changedKeys(before)).toEqual([])
    const [stored] = await getAllIncome()
    expect(stored.createdAt).toBe(MARCH)
    expect(stored.amount).toBe(1)
  })

  it('rejects an empty createdAt and writes nothing', async () => {
    const salary = await addIncomeCategory({ name: 'Salary' })
    const created = await addIncome({
      categoryId: salary.id,
      amount: 1,
      currency: 'UAH',
      createdAt: MARCH,
    })
    const before = snapshot()

    const error = await reason(updateIncome(created.id, { createdAt: '' }))

    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toBe('updateIncome: invalid createdAt ""')
    expect(changedKeys(before)).toEqual([])
    expect((await getAllIncome())[0].createdAt).toBe(MARCH)
  })
})

describe('localDb.updateIncome in a Family space', () => {
  async function familyIncome() {
    const space = await createLocalSpace({ name: 'Home', lang: 'en' })
    const db = spaceDb(space.id)
    const category = await db.addIncomeCategory({ name: 'Bonus' })
    const created = await db.addIncome({
      categoryId: category.id,
      amount: 100,
      currency: 'UAH',
      createdAt: MARCH,
    })
    return { spaceId: space.id, db, category, created }
  }

  it('keeps who received it and who created it, and stamps updatedBy', async () => {
    const { db, created } = await familyIncome()
    expect(created.paidBy).toBeTruthy()

    const updated = await db.updateIncome(created.id, { amount: 140 })

    expect(updated.amount).toBe(140)
    expect(updated.paidBy).toBe(created.paidBy)
    expect(updated.createdBy).toBe(created.createdBy)
    expect(updated.updatedBy).toBeTruthy()
    expect(updated.createdAt).toBe(MARCH)
  })

  it('a date change keeps who received it and who created it', async () => {
    const { db, created } = await familyIncome()

    const updated = await db.updateIncome(created.id, { createdAt: MAY })

    expect(updated.createdAt).toBe(MAY)
    expect(updated.paidBy).toBe(created.paidBy)
    expect(updated.createdBy).toBe(created.createdBy)
    expect(updated.updatedBy).toBeTruthy()
  })

  it('throws SpaceReadOnlyError in a read-only Family copy and writes nothing', async () => {
    const { spaceId, db, created } = await familyIncome()
    await updateSpaceEntry(spaceId, { status: 'removed' })
    wipeLocalDbKey()
    unlockLocalDb(dek)
    await spaceDb(spaceId).getAllIncome()
    const before = snapshot()

    const error = await reason(db.updateIncome(created.id, { amount: 999 }))

    expect(error).toBeInstanceOf(SpaceReadOnlyError)
    expect(changedKeys(before)).toEqual([])
    const [stored] = await spaceDb(spaceId).getAllIncome()
    expect(stored.amount).toBe(100)
  })
})
