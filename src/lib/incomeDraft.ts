// URL search params of the Income page: which drawer is open. Pure, no React.
// Smaller than the Transactions set: no prefill and no list-filter params.

export type IncomeSearch = {
  add?: 'income'
  edit?: string
  /** Which space the add drawer opens in; kept only with `add: 'income'`. */
  space?: 'personal' | 'family'
}

const ID_RE = /^[A-Za-z0-9_-]{1,100}$/

/**
 * A valid `edit` id wins and is returned alone; otherwise `add=income` (plus a
 * known `space`); anything else is dropped.
 */
export function validateIncomeSearch(search: Record<string, unknown>): IncomeSearch {
  const { edit, add, space } = search
  if (typeof edit === 'string' && ID_RE.test(edit)) return { edit }
  if (add !== 'income') return {}
  const result: IncomeSearch = { add: 'income' }
  if (space === 'personal' || space === 'family') result.space = space
  return result
}
