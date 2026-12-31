# Approving a Family join request is bound to the public key whose safety code the owner compared

- **Status:** Accepted
- **Date:** 2026-12-26
- **Source:** code review of 2026-12-26, fix requested by the user
- **Code:** `src/lib/sync/familyActions.ts` (`approveMember`), `src/components/settings/FamilyRequestsList.tsx`, `src/i18n/errors.ts`
- **Extends:** [2026-10-31](2026-10-31-family-sharing-flows-key-bundle-rotation-read-only.md) (approval with a safety code)

## Context

The owner compares a safety code of the joiner's public key and presses Approve. Approve passed only the user id: `approveMember` read the member list from the server again and wrapped the Family key for whatever public key was there, also on the retry after `wrong_key_version`. The safety code exists because the server isn't trusted with keys, so a server that swapped the key after the comparison could have received a Family key it can open.

## Decision

`approveMember(userId, publicKey)` takes the key whose code the row shows. The key is compared in canonical form (`canonicalPublicJwk`), not by its 48-bit code. When the server lists another key, on the first try or the retry, nothing is sent, the fresh request list is shown and the call rejects with `FamilyActionError('key_changed')`. The Family key is wrapped for the key that was passed in.

In the request row the code always belongs to the key that Approve passes, and Approve is disabled until the code is ready. When the key changes while the row is on screen, the row says so, because the background sync refreshes the list every minute and a new code would otherwise appear unnoticed.

## Alternatives considered

- **Checking only the safety code again.** It is 48 bits; the whole key is at hand and costs nothing to compare.
- **Checking in the server function.** The server is the party the code protects against.
- **Pinning approved keys and checking them on every rotation.** Worth doing, but it needs a synced record of approved keys and a rule for members approved before it. Left out here.

## Consequences

- Rotation still wraps the new key for the public keys the server lists for active members (`familyStream.ts`), so the same swap is possible there after an approval. Revisit with pinned keys.
- The safety code still only helps if people compare it.
