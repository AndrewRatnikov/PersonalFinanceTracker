# Cloud rows a device can't read are noted in the sync meta and asked for again after each unlock

- **Status:** Accepted
- **Date:** 2026-12-26
- **Source:** code review of 2026-12-26, fix requested by the user
- **Code:** `src/lib/sync/unread.ts`, `src/lib/sync/engine.ts`, `src/lib/sync/familyStream.ts`, `src/lib/sync/syncMeta.ts`, `src/lib/sync/familyMeta.ts`
- **Supersedes:** the skip-and-report rule (cycle, point 4) of [2026-10-24](2026-10-24-sync-engine-pull-push-server-wins-ties-linking.md)

## Context

A row that doesn't decrypt, or that `applyIncomingRecords` rejects, was skipped and counted, and the pull cursor moved past it. The server sends a row again only when it changes, so the device never saw it again, and the next clean cycle cleared the warning. It takes an unusual case, for example an older app version that meets a record from a newer one, but then the record was missing on that device for good, without a sign.

## Decision

**Note.** The rows a device could not read are kept in the plaintext meta as `unread: { [record_key]: seq }`, for the personal stream and per Family space. The field is absent when empty. It is written in the same update as `pullCursor`, so the cursor never passes a row that isn't noted. The other rows are applied as before. Both values are already known to the server and say nothing about the record.

**Ask again.** The first cycle after a page load, after each unlock and on "Sync now" asks for the noted rows again before the normal pull (`retryUnread`), usually with one request for one row. An app update always comes with a page load. Interval, focus and local-change cycles don't ask, so a row that stays unreadable costs nothing extra.

**When an entry ends.** The server keeps one row per `record_key` and gives each new version a higher `seq`. An entry goes when its row is read, or when the row is no longer at that `seq`: the newer version arrives through the normal pull. A record that is unreadable twice counts once. A pull from cursor 0 starts with an empty list, so a new link never uses the list of an earlier one.

**The warning** (`lastError: { code: 'undecryptable', count }`) is the size of the list and stays until the list is empty.

**Pushes are unchanged.** The server refuses a push that isn't strictly newer than its row, so an older local copy can't replace a row this device couldn't read, not even in a full snapshot. An edit made here later than that version still wins, as newest-wins does for every record.

## Alternatives considered

- **Holding the cursor at the first unread row**, as for a missing Family key. Every cycle would pull everything after it again, every minute, for as long as it stays unreadable.
- **One `unreadFrom` seq and a full pull from there.** Less to store, but one old bad row would mean downloading nearly everything after every unlock.
- **Keeping the ciphertext locally.** It saves the request and duplicates data the server already has.
- **Retrying only when the app version changes.** It misses other causes, such as a failed local write.
- **Holding back local edits of an unread record.** When the record becomes readable the later edit would win anyway, so it only delays the same result.

## Consequences

- Rows that were skipped before this change are not in the list. A new link (turning sync off and on) pulls them again.
- Old app versions ignore the field and keep it.
- `lastError` with `missing-key` for a Family keeps priority over `undecryptable`.
