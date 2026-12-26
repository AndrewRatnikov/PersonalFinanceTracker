import { describe, expect, it, vi } from 'vitest'

import {
  NO_UNREAD,
  noteRows,
  parseUnread,
  retryUnread,
  unreadCount,
} from '@/lib/sync/unread'

const r = (record_key: string, seq: number) => ({ record_key, seq })

// A server with one row per key: rows with seq > since, in seq order.
function server(rows: Array<{ record_key: string; seq: number }>) {
  const sorted = [...rows].sort((a, b) => a.seq - b.seq)
  return vi.fn((since: number, limit: number) => {
    const found = sorted.filter((row) => row.seq > since)
    return Promise.resolve({ records: found.slice(0, limit), has_more: found.length > limit })
  })
}

describe('parseUnread', () => {
  it.each([null, undefined, 5, 'x', [], {}, { a: 'x' }, { a: 0 }, { a: 1.5 }])(
    '%j gives no list',
    (value) => {
      expect(parseUnread(value)).toBeUndefined()
    },
  )

  it('keeps the well-formed entries', () => {
    expect(parseUnread({ a: 3, b: -1, c: 'x', d: 7 })).toEqual({ a: 3, d: 7 })
  })
})

describe('noteRows', () => {
  it('adds skipped rows and removes the ones that were read', () => {
    const next = noteRows({ a: 1, b: 2 }, [r('a', 5), r('c', 6), r('d', 7)], new Set(['c']))
    expect(next).toEqual({ b: 2, c: 6 })
  })

  it('a record that is unreadable again counts once, at its new seq', () => {
    const next = noteRows({ a: 1 }, [r('a', 9)], new Set(['a']))
    expect(next).toEqual({ a: 9 })
    expect(unreadCount(next)).toBe(1)
  })

  it('returns the same object when nothing changed', () => {
    const list = { a: 1 }
    expect(noteRows(list, [r('b', 2)], new Set())).toBe(list)
    expect(noteRows(list, [r('a', 1)], new Set(['a']))).toBe(list)
    expect(noteRows(NO_UNREAD, [], new Set())).toBe(NO_UNREAD)
  })
})

describe('retryUnread', () => {
  it('asks for a single row with a one-row request', async () => {
    const pull = server([r('a', 4), r('b', 5), r('c', 6)])
    const read = vi.fn(() => Promise.resolve(new Set<string>()))

    expect(await retryUnread({ unread: { b: 5 }, limit: 500, pull, read })).toEqual({})
    expect(pull.mock.calls).toEqual([[4, 1]])
    expect(read).toHaveBeenCalledWith([r('b', 5)])
  })

  it('keeps the rows that still cannot be read', async () => {
    const pull = server([r('a', 4), r('b', 5)])
    const read = () => Promise.resolve(new Set(['a']))

    expect(await retryUnread({ unread: { a: 4, b: 5 }, limit: 500, pull, read })).toEqual({ a: 4 })
  })

  it('drops a row that moved to a newer seq or is gone, without reading it', async () => {
    const pull = server([r('a', 90)])
    const read = vi.fn(() => Promise.resolve(new Set<string>()))

    expect(await retryUnread({ unread: { a: 4, gone: 95 }, limit: 500, pull, read })).toEqual({})
    expect(read).not.toHaveBeenCalled()
  })

  it('reaches rows far apart, never more requests than rows, and hands on only listed rows', async () => {
    const rows = Array.from({ length: 1000 }, (_, i) => r(`k${i + 1}`, i + 1))
    const pull = server(rows)
    const seen: Array<string> = []
    const read = (list: Array<{ record_key: string }>) => {
      seen.push(...list.map((x) => x.record_key))
      return Promise.resolve(new Set<string>())
    }

    const left = await retryUnread({
      unread: { k3: 3, k500: 500, k501: 501, k1000: 1000 },
      limit: 500,
      pull,
      read,
    })

    expect(left).toEqual({})
    expect(seen).toEqual(['k3', 'k500', 'k501', 'k1000'])
    expect(pull.mock.calls.length).toBeLessThanOrEqual(4)
  })

  it('respects the request limit with many unread rows in a row', async () => {
    const rows = Array.from({ length: 1200 }, (_, i) => r(`k${i + 1}`, i + 1))
    const pull = server(rows)
    const unread = Object.fromEntries(rows.map((x) => [x.record_key, x.seq]))

    const left = await retryUnread({
      unread,
      limit: 500,
      pull,
      read: (list) => Promise.resolve(new Set(list.map((x) => x.record_key))),
    })

    expect(left).toEqual(unread)
    expect(pull).toHaveBeenCalledTimes(3)
    expect(pull.mock.calls.every(([, limit]) => limit <= 500)).toBe(true)
  })

  it('ends even if a server answers with rows from before the asked seq', async () => {
    const pull = vi.fn(() => Promise.resolve({ records: [r('x', 1)], has_more: true }))

    await retryUnread({ unread: { a: 4, b: 8 }, limit: 500, pull, read: () => Promise.resolve(new Set<string>()) })

    expect(pull).toHaveBeenCalledTimes(2)
  })

  it('a failed request rejects and leaves the list to the caller', async () => {
    const pull = () => Promise.reject(new Error('offline'))
    const unread = { a: 4 }

    await expect(
      retryUnread({ unread, limit: 500, pull, read: () => Promise.resolve(new Set<string>()) }),
    ).rejects.toThrow('offline')
    expect(unread).toEqual({ a: 4 })
  })
})
