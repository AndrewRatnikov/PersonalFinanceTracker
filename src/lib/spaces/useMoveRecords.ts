// The move mutation behind the "Move to Family" / "Move to Personal" actions
// (spec §23, D2). The direction follows the active space: in the Family the
// records go to Personal, in Personal (with a Family held) to the Family.
// localDb.moveRecords is reached at call time (test mocks may be partial).

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'

import { moveRecords } from '../localDb'
import { useSpaceSwitch } from './switcher'
import { PERSONAL_SPACE_ID } from './types'
import type { MoveRecordType } from '../localDb'
import { useT } from '@/i18n'
import { errorMessage, familyErrorMessage } from '@/i18n/errors'

// Space errors (read-only copy, ...) read as Family errors; everything else
// (AppError codes such as move-too-many, plain errors) through errorMessage.
function moveErrorText(err: unknown): string {
  const name = err instanceof Error ? err.name : ''
  if (name === 'SpaceReadOnlyError' || name === 'CloudError' || name === 'FamilyActionError') {
    return familyErrorMessage(err)
  }
  return errorMessage(err)
}

const INVALIDATED = [
  'expenses',
  'income',
  'recurring',
  'analytics',
  'categories',
  'incomeCategories',
  'budgets',
]

export interface MoveGroupsResult {
  /** Records moved across all groups that succeeded. */
  moved: number
  /** Types whose call succeeded, in call order. */
  done: Array<MoveRecordType>
  /** The type whose call failed (the run stopped there), or null. */
  failed: MoveRecordType | null
}

export function useMoveRecords(): {
  direction: 'to-family' | 'to-personal' | null
  disabled: boolean
  isPending: boolean
  move: (type: MoveRecordType, ids: Array<string>) => Promise<boolean>
  /**
   * One moveRecords call per non-empty group, in order, stopping at the first
   * failure; exactly one toast for the whole run. null (nothing done) without
   * a direction, when disabled or when every group is empty.
   */
  moveGroups: (
    groups: ReadonlyArray<{ type: MoveRecordType; ids: Array<string> }>,
  ) => Promise<MoveGroupsResult | null>
} {
  const { t, plural } = useT()
  const queryClient = useQueryClient()
  const { spaceId, family, isFamily, readOnly } = useSpaceSwitch()
  const direction = family === null ? null : isFamily ? 'to-personal' : 'to-family'
  const disabled =
    readOnly || (direction === 'to-family' && family !== null && family.readOnly)

  const [groupsPending, setGroupsPending] = useState(false)

  const mutation = useMutation({
    mutationFn: (input: { type: MoveRecordType; ids: Array<string> }) => {
      if (family === null) throw new Error('No Family space')
      const to = isFamily ? PERSONAL_SPACE_ID : family.id
      return moveRecords({ from: spaceId, to, type: input.type, ids: input.ids })
    },
  })

  const move = async (type: MoveRecordType, ids: Array<string>): Promise<boolean> => {
    if (direction === null || disabled || ids.length === 0) return false
    try {
      const result = await mutation.mutateAsync({ type, ids })
      await Promise.all(
        INVALIDATED.map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      )
      toast.success(plural('move.done', result.moved))
      return true
    } catch (err) {
      toast.error(t('move.failed', { error: moveErrorText(err) }))
      return false
    }
  }

  const moveGroups = async (
    groups: ReadonlyArray<{ type: MoveRecordType; ids: Array<string> }>,
  ): Promise<MoveGroupsResult | null> => {
    const todo = groups.filter((g) => g.ids.length > 0)
    if (direction === null || disabled || todo.length === 0) return null
    const outcome: MoveGroupsResult = { moved: 0, done: [], failed: null }
    let error: unknown = null
    setGroupsPending(true)
    try {
      for (const group of todo) {
        try {
          const result = await mutation.mutateAsync({ type: group.type, ids: group.ids })
          outcome.moved += result.moved
          outcome.done.push(group.type)
        } catch (err) {
          outcome.failed = group.type
          error = err
          break
        }
      }
      if (outcome.done.length > 0) {
        await Promise.all(
          INVALIDATED.map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
        )
      }
      if (outcome.failed === null) {
        toast.success(plural('move.done', outcome.moved))
      } else if (outcome.done.length === 0) {
        toast.error(t('move.failed', { error: moveErrorText(error) }))
      } else {
        toast.error(
          plural('move.partialFailed', outcome.moved, { error: moveErrorText(error) }),
        )
      }
      return outcome
    } finally {
      setGroupsPending(false)
    }
  }

  return {
    direction,
    disabled,
    isPending: groupsPending || mutation.isPending,
    move,
    moveGroups,
  }
}
