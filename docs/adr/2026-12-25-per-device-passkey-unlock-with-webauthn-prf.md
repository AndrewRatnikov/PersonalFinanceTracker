# Passkey unlock is an optional, per-device third wrap of the DEK under a key derived from WebAuthn PRF output, outside the vault header and behind a flag

- **Status:** Accepted
- **Date:** 2026-12-25
- **Source:** orchestrator run `run_20261225_202225` (unlock with a passkey; the per-device, password-required and flag decisions were fixed in the task)
- **Code:** `src/lib/vaultPasskey.ts`, `src/lib/passkey/webauthn.ts`, `src/lib/vault.ts`, `src/lib/backup.ts`, `src/components/vault/UnlockScreen.tsx`, `src/components/settings/PasskeyCard.tsx`, `src/lib/featureFlags.ts`
- **Supersedes:** `docs/free-tier-spec.md` §10 (biometric unlock through WebAuthn PRF was out of scope; the same change removes that item and adds §4.6)

## Context

The vault locks after 15 minutes by default, and typing the password after every auto-lock was the app's biggest daily friction. There is no server in the free tier, so a shortcut has to be local and has to produce key material: the data can only be read with the DEK. The WebAuthn PRF extension gives a secret that the authenticator releases only after user verification (Face ID, Touch ID, fingerprint, Windows Hello).

Support is uneven. Firefox on Android and Android WebView have no PRF, and some password-manager extensions create a passkey but return no PRF value. Safari allows WebAuthn calls only from a user gesture.

## Decision

**A third wrap, per device.** `KEK_pk` = HKDF-SHA256(32-byte PRF output, 16-byte salt, info `minima-passkey-kek-v1`), a non-extractable AES-GCM 256 key. It wraps the raw DEK with additional data `minima-passkey-v1:<vaultId>:<credentialId>`. The result is one plaintext record, `meta:passkey`, in the same IndexedDB store as the data. It is not a data key: it is never synced or backed up. `VaultHeaderV2`, the cloud header, backups and sync records don't change.

**The password stays required.** Creating a vault needs a password, and so does turning the passkey on: `enablePasskey` requires an unlocked v2 vault, unwraps the DEK with the password (same brute-force counter and `damaged` verifier check as `verifyPassword`) and only then calls WebAuthn. The raw DEK stays in memory through the passkey prompt (60 s timeout) and is zeroed in `finally`. Password and recovery key work as before.

**Invalidation.** Every DEK change (createVault, joinCloudVault, adoptCloudVault, an adopting restore) removes the record in the same transaction, by writing `undefined` under the key when a record exists. Operations that keep the DEK keep the record. As a safety net, a record with another vaultId, or one that no longer opens (AES-GCM failure), is deleted and reported as `passkey-stale`.

**Brute-force rules.** Passkey failures and cancels never count as failed attempts. A passkey unlock is allowed during an active password delay, and a success resets the counter.

**Flag.** The UI is behind `ENABLE_PASSKEY_UNLOCK` (`VITE_ENABLE_PASSKEY_UNLOCK === 'true'`, off by default). It is opt-in from Settings → Security and never auto-prompted. WebAuthn runs only from a click, and `src/lib/passkey/webauthn.ts` is the only module that touches `navigator.credentials` (guard test).

## Alternatives considered

- **A passkey wrap in the synced vault header**, so other devices could unlock with it. It needs a header format change, a cloud header migration and backup rules; out of scope.
- **Replacing the password at vault creation.** It removes the way the raw DEK is obtained and makes a lost passkey far more costly.
- **Shipping without a flag.** Browser and password-manager support is uneven, and the check on real devices has to happen first.
- **Counting passkey failures against the delay.** They aren't password guesses: user verification happens on the authenticator.
- **A shorter raw-DEK window at enrolment**, by keeping KEK_pw and unwrapping again after the passkey prompt. It adds code to a sensitive path and a second header race.
- **Removing a stale record with a separate delete or a custom IndexedDB transaction.** The first isn't atomic with the header change; the second means changing `src/lib/db/`.

## Consequences

- A lost or broken passkey never locks anyone out; the password form is always below the passkey button. Each device is turned on separately.
- A synced passkey (iCloud Keychain, Google Password Manager) lives in that account too. Anyone who has a copy of this device's data and that account, and passes its user verification, can unlock the data. This is accepted and recorded in `docs/free-tier-spec.md` §4.6.
- New code that changes the DEK must remove `meta:passkey` in the same transaction. These removals don't depend on the flag.
- `isPasskeySupported` is only a first answer; enrolment fails with `passkey-unsupported` when no PRF output arrives. A passkey left in the password manager by a failed or replaced enrolment is not signalled for removal.
- Real devices are untested by the run. The main risk is Safari rejecting `create`, or the follow-up assertion, because `enablePasskey` runs PBKDF2 first and asks for no second tap. The manual check on iPhone and Mac decides whether the flow has to change before the flag is turned on.
