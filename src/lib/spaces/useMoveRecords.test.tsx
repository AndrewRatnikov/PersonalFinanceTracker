// No CONTRACT_GAPs: useMoveRecords().moveGroups and MoveGroupsResult are
// specified in plan Approach section 3. `move` keeps its behaviour (the
// Recurring page and single-kind callers use it).
//
// moveRecords is mocked at '@/lib/localDb'; the space comes from a
// SpaceSwitchProvider value; toasts are mocked.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

import type { ActiveSpaceState } from '@/lib/spaces/switcher'
import { plural, setLang, translate } from '@/i18n/core'
import { moveRecords } from '@/lib/localDb'
import { SpaceSwitchProvider } from '@/lib/spaces/switcher'
import { useMoveRecords } from '@/lib/spaces/useMoveRecords'

vi.mock('@/lib/localDb', () => ({
  moveRecords: vi.fn(),
}))
vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

const FAMILY = { id: 'fam-1', name: 'Our home', role: 'owner' as const, readOnly: false }

function wrapperFor(value: Partial<ActiveSpaceState>, client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <SpaceSwitchProvider value={{ switchTo: vi.fn(), ...value }}>{children}</SpaceSwitchProvider>
      </QueryClientProvider>
    )
  }
}

function setup(value: Partial<ActiveSpaceState> = { spaceId: 'personal', family: FAMILY }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const view = renderHook(() => useMoveRecords(), { wrapper: wrapperFor(value, client) })
  return { ...view, invalidate }
}

function result(moved: number) {
  return { moved, createdCategories: 0, skipped: 0 }
}

beforeEach(() => {
  vi.clearAllMocks()
  setLang('en', { persist: false })
})

afterEach(() => {
  cleanup()
})

describe('moveGroups', () => {
  it('runs one moveRecords call per group, expense first, then income', async () => {
    vi.mocked(moveRecords).mockResolvedValueOnce(result(2)).mockResolvedValueOnce(result(1))
    const { result: hook } = setup()

    await act(async () => {
      await hook.current.moveGroups([
        { type: 'expense', ids: ['e1', 'e2'] },
        { type: 'income', ids: ['i1'] },
      ])
    })

    expect(moveRecords).toHaveBeenCalledTimes(2)
    expect(vi.mocked(moveRecords).mock.calls[0][0]).toEqual({
      from: 'personal',
      to: 'fam-1',
      type: 'expense',
      ids: ['e1', 'e2'],
    })
    expect(vi.mocked(moveRecords).mock.calls[1][0]).toEqual({
      from: 'personal',
      to: 'fam-1',
      type: 'income',
      ids: ['i1'],
    })
  })

  it('goes the other way in the Family', async () => {
    vi.mocked(moveRecords).mockResolvedValue(result(1))
    const { result: hook } = setup({ spaceId: 'fam-1', family: FAMILY })

    await act(async () => {
      await hook.current.moveGroups([{ type: 'income', ids: ['i1'] }])
    })

    expect(vi.mocked(moveRecords).mock.calls[0][0]).toMatchObject({
      from: 'fam-1',
      to: 'personal',
      type: 'income',
    })
  })

  it('returns moved (summed), done and no failure, with exactly one success toast', async () => {
    vi.mocked(moveRecords).mockResolvedValueOnce(result(2)).mockResolvedValueOnce(result(3))
    const { result: hook } = setup()

    let outcome: Awaited<ReturnType<typeof hook.current.moveGroups>> = null
    await act(async () => {
      outcome = await hook.current.moveGroups([
        { type: 'expense', ids: ['e1', 'e2'] },
        { type: 'income', ids: ['i1', 'i2', 'i3'] },
      ])
    })

    expect(outcome).toEqual({ moved: 5, done: ['expense', 'income'], failed: null })
    expect(toast.success).toHaveBeenCalledTimes(1)
    expect(toast.success).toHaveBeenCalledWith(plural('move.done', 5))
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('the combined count follows the moved records, not the group count', async () => {
    vi.mocked(moveRecords).mockResolvedValueOnce(result(1)).mockResolvedValueOnce(result(1))
    const { result: hook } = setup()

    await act(async () => {
      await hook.current.moveGroups([
        { type: 'expense', ids: ['e1'] },
        { type: 'income', ids: ['i1'] },
      ])
    })

    expect(toast.success).toHaveBeenCalledWith(plural('move.done', 2))
    expect(toast.success).not.toHaveBeenCalledWith(plural('move.done', 5))
  })

  it('a first-call failure stops the second call and shows one error toast', async () => {
    vi.mocked(moveRecords).mockRejectedValueOnce(new Error('boom'))
    const { result: hook } = setup()

    let outcome: Awaited<ReturnType<typeof hook.current.moveGroups>> = null
    await act(async () => {
      outcome = await hook.current.moveGroups([
        { type: 'expense', ids: ['e1'] },
        { type: 'income', ids: ['i1'] },
      ])
    })

    expect(moveRecords).toHaveBeenCalledTimes(1)
    expect(outcome).toEqual({ moved: 0, done: [], failed: 'expense' })
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(vi.mocked(toast.error).mock.calls[0][0]).toContain('boom')
    expect(vi.mocked(toast.error).mock.calls[0][0]).toBe(
      translate('en', 'move.failed', { error: 'boom' }),
    )
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('a later failure reports the partial result with one error toast', async () => {
    vi.mocked(moveRecords).mockResolvedValueOnce(result(2)).mockRejectedValueOnce(new Error('refused'))
    const { result: hook, invalidate } = setup()

    let outcome: Awaited<ReturnType<typeof hook.current.moveGroups>> = null
    await act(async () => {
      outcome = await hook.current.moveGroups([
        { type: 'expense', ids: ['e1', 'e2'] },
        { type: 'income', ids: ['i1'] },
      ])
    })

    expect(moveRecords).toHaveBeenCalledTimes(2)
    expect(outcome).toEqual({ moved: 2, done: ['expense'], failed: 'income' })
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(vi.mocked(toast.error).mock.calls[0][0]).toBe(
      plural('move.partialFailed', 2, { error: 'refused' }),
    )
    expect(toast.success).not.toHaveBeenCalled()
    // Something moved, so the lists are refreshed.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['expenses'] })
  })

  it('invalidates the data keys of both kinds once after a success', async () => {
    vi.mocked(moveRecords).mockResolvedValue(result(1))
    const { result: hook, invalidate } = setup()

    await act(async () => {
      await hook.current.moveGroups([
        { type: 'expense', ids: ['e1'] },
        { type: 'income', ids: ['i1'] },
      ])
    })

    const keys = invalidate.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey))
    expect(keys).toContain(JSON.stringify(['expenses']))
    expect(keys).toContain(JSON.stringify(['income']))
    expect(keys.filter((k) => k === JSON.stringify(['expenses']))).toHaveLength(1)
  })

  it('does not invalidate anything when the first call fails', async () => {
    vi.mocked(moveRecords).mockRejectedValue(new Error('boom'))
    const { result: hook, invalidate } = setup()

    await act(async () => {
      await hook.current.moveGroups([{ type: 'expense', ids: ['e1'] }])
    })

    expect(invalidate).not.toHaveBeenCalled()
  })

  it('skips empty groups', async () => {
    vi.mocked(moveRecords).mockResolvedValue(result(1))
    const { result: hook } = setup()

    let outcome: Awaited<ReturnType<typeof hook.current.moveGroups>> = null
    await act(async () => {
      outcome = await hook.current.moveGroups([
        { type: 'expense', ids: [] },
        { type: 'income', ids: ['i1'] },
      ])
    })

    expect(moveRecords).toHaveBeenCalledTimes(1)
    expect(vi.mocked(moveRecords).mock.calls[0][0]).toMatchObject({ type: 'income', ids: ['i1'] })
    expect(outcome).toEqual({ moved: 1, done: ['income'], failed: null })
  })

  it('returns null and does nothing when every group is empty', async () => {
    const { result: hook } = setup()

    let outcome: Awaited<ReturnType<typeof hook.current.moveGroups>> | undefined
    await act(async () => {
      outcome = await hook.current.moveGroups([
        { type: 'expense', ids: [] },
        { type: 'income', ids: [] },
      ])
    })

    expect(outcome).toBeNull()
    expect(moveRecords).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('returns null and does nothing without a Family (no direction)', async () => {
    const { result: hook } = setup({ spaceId: 'personal', family: null })

    expect(hook.current.direction).toBeNull()
    let outcome: Awaited<ReturnType<typeof hook.current.moveGroups>> | undefined
    await act(async () => {
      outcome = await hook.current.moveGroups([{ type: 'expense', ids: ['e1'] }])
    })

    expect(outcome).toBeNull()
    expect(moveRecords).not.toHaveBeenCalled()
  })

  it('returns null and does nothing in a read-only Family', async () => {
    const { result: hook } = setup({ spaceId: 'fam-1', family: FAMILY, readOnly: true })

    expect(hook.current.disabled).toBe(true)
    let outcome: Awaited<ReturnType<typeof hook.current.moveGroups>> | undefined
    await act(async () => {
      outcome = await hook.current.moveGroups([{ type: 'income', ids: ['i1'] }])
    })

    expect(outcome).toBeNull()
    expect(moveRecords).not.toHaveBeenCalled()
  })
})

describe('move (unchanged)', () => {
  it('moves one kind, toasts once and returns true', async () => {
    vi.mocked(moveRecords).mockResolvedValue(result(3))
    const { result: hook } = setup()

    let ok: boolean | undefined
    await act(async () => {
      ok = await hook.current.move('expense', ['a', 'b', 'c'])
    })

    expect(ok).toBe(true)
    expect(moveRecords).toHaveBeenCalledTimes(1)
    expect(toast.success).toHaveBeenCalledTimes(1)
    expect(toast.success).toHaveBeenCalledWith(plural('move.done', 3))
  })

  it('returns false with the error toast when the move fails', async () => {
    vi.mocked(moveRecords).mockRejectedValue(new Error('nope'))
    const { result: hook } = setup()

    let ok: boolean | undefined
    await act(async () => {
      ok = await hook.current.move('income', ['a'])
    })

    expect(ok).toBe(false)
    expect(toast.error).toHaveBeenCalledWith(translate('en', 'move.failed', { error: 'nope' }))
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('returns false without a call for no ids, no Family or a read-only space', async () => {
    const personal = setup({ spaceId: 'personal', family: FAMILY })
    let ok: boolean | undefined
    await act(async () => {
      ok = await personal.result.current.move('expense', [])
    })
    expect(ok).toBe(false)

    const none = setup({ spaceId: 'personal', family: null })
    await act(async () => {
      ok = await none.result.current.move('expense', ['a'])
    })
    expect(ok).toBe(false)
    expect(moveRecords).not.toHaveBeenCalled()
  })
})
