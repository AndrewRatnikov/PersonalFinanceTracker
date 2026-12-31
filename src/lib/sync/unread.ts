// Cloud rows this device could not read yet (undecryptable, or rejected as
// invalid by this app version), kept in the sync meta as record_key -> seq.
// The pull cursor moves past them so they never block the other rows; this
// list is what brings them back: the engine and the Family stream ask for them
// again on the first cycle after an unlock and on "Sync now", so a newer app
// version picks them up. Pure: no storage, no crypto, nothing at import time.
//
// The server keeps one row per record_key and gives every new version a higher
// seq, so an entry is over when its row is read, or when the row is no longer
// at that seq (the newer version arrives through the normal pull).

/** record_key -> the seq of the row that could not be read. */
export type UnreadRows = Readonly<Record<string, number>>

export const NO_UNREAD: UnreadRows = Object.freeze({})

interface SeqRow {
  record_key: string
  seq: number
}

export function unreadCount(unread: UnreadRows): number {
  return Object.keys(unread).length
}

// Junk entries are dropped; nothing left gives undefined (the field is absent).
export function parseUnread(value: unknown): UnreadRows | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined
  const entries = Object.entries(value).filter(
    ([key, seq]) => key !== '' && Number.isInteger(seq) && (seq as number) > 0,
  )
  return entries.length > 0 ? Object.fromEntries(entries) : undefined
}

// The list after `rows` were handled: the skipped ones are in (at their
// current seq), the others are out. The same object when nothing changed.
export function noteRows(
  unread: UnreadRows,
  rows: ReadonlyArray<SeqRow>,
  skipped: ReadonlySet<string>,
): UnreadRows {
  let next: Record<string, number> | null = null
  for (const { record_key: key, seq } of rows) {
    const current = next ?? unread
    const known = Object.hasOwn(current, key)
    if (skipped.has(key)) {
      if (known && current[key] === seq) continue
      next ??= { ...unread }
      next[key] = seq
    } else if (known) {
      next ??= { ...unread }
      delete next[key]
    }
  }
  return next ?? unread
}

export interface RetryUnreadInput<TRow extends SeqRow> {
  unread: UnreadRows
  /** At most this many rows per request. */
  limit: number
  /** Rows with seq > since, in seq order. */
  pull: (since: number, limit: number) => Promise<{ records: Array<TRow>; has_more: boolean }>
  /** Decrypts and applies rows; resolves with the record_keys still unreadable. */
  read: (rows: Array<TRow>) => Promise<ReadonlySet<string>>
}

// Asks for every listed row once and returns the list that is left. Each
// request starts at the next listed row and passes at least that one, so it
// ends after at most one request per entry (one tiny request in the usual case
// of a single row). Nothing is saved here: a failure leaves the list as it was.
export async function retryUnread<TRow extends SeqRow>({
  unread,
  limit,
  pull,
  read,
}: RetryUnreadInput<TRow>): Promise<UnreadRows> {
  let left = Object.entries(unread).sort((a, b) => a[1] - b[1])
  let result = unread
  while (left.length > 0) {
    const from = left[0][1]
    const page = await pull(from - 1, Math.min(limit, left.length))
    const listed = page.records.filter((row) => unread[row.record_key] === row.seq)
    const skipped = listed.length > 0 ? await read(listed) : new Set<string>()
    const last = page.records.at(-1)
    const passed = page.has_more && last ? Math.max(last.seq, from) : Infinity
    // Everything up to `passed` was seen: a listed row that did not come back
    // has moved to a higher seq or is gone.
    result = noteRows(
      result,
      left.filter(([, seq]) => seq <= passed).map(([record_key, seq]) => ({ record_key, seq })),
      skipped,
    )
    left = left.filter(([, seq]) => seq > passed)
  }
  return result
}
