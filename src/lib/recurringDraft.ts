// URL search params of the Recurring page: which drawer is open. Pure, no React.
// Like the Income set, without a `space` param.

export type RecurringSearch = { add?: 'recurring'; edit?: string }

const ID_RE = /^[A-Za-z0-9_-]{1,100}$/

/**
 * A valid `edit` id wins and is returned alone; otherwise `add=recurring`;
 * anything else is dropped.
 */
export function validateRecurringSearch(
  search: Record<string, unknown>,
): RecurringSearch {
  const { edit, add } = search
  if (typeof edit === 'string' && ID_RE.test(edit)) return { edit }
  if (add === 'recurring') return { add: 'recurring' }
  return {}
}
