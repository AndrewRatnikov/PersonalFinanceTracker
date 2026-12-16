# Orchestrator prompt: Account review fixes (after PR #39)

Starts from `main` at c32e811 (PR #39, "Remove the Profile page, keep Settings → Account"). Four findings from the code review of that PR.

```text
Fix four small findings from the review of PR #39 (the Profile page removal and the name and avatar in Settings → Account). Each fix is small and self-contained; do them in the order below, one commit each (plus its tests). Where this prompt is silent, prefer the option that changes less and record a CONTRACT_GAP.

CONTEXT
- src/components/Header.tsx: the phone menu renders NAV_LINKS (the `/settings` entry has no testId) and, when `useAccountsVisible()` is true, an Account link to `/settings?tab=account` (`nav-link-account`, `activeOptions={{ includeSearch: true }}`). The NAV_LINKS links use TanStack's default active matching (partial search match), so on `/settings?tab=account` both Settings and Account are highlighted.
- src/lib/accountSession.ts: `getAccountSession()` reads `name` (user_metadata.full_name, else .name) and `avatarUrl` (user_metadata.avatar_url, else .picture) through `metaString()`, which accepts any non-blank string. user_metadata can be changed by the user with `supabase.auth.updateUser({ data })`, so `avatarUrl` may be any string.
- src/components/settings/AccountTab.tsx: `AccountIdentity` keeps `failedSrc` (the avatar URL whose image failed) and shows the `UserRound` fallback for it. An avatar that failed offline stays as the fallback until the card remounts, even after the connection is back.
- src/routes/profile.tsx: `beforeLoad` throws `redirect({ to: '/settings', search: { tab: 'account' }, replace: true })`. `resolveSettingsTab` (src/lib/settingsSections.ts) shows a hidden requested section as General on desktop and as the settings list on the phone. src/test/routes/profile.test.tsx already covers: vault exists → /settings?tab=account, no network, no vault → `/`, the replace redirect, no loader / component.
- Existing tests to extend: src/components/Header.accountLink.test.tsx, src/lib/accountSession.test.ts, src/components/settings/AccountTab.test.tsx, src/test/routes/profile.test.tsx. Testing rules: .claude/rules/testing.md (pin the language in every test that renders text).

1. ONE ACTIVE MENU ITEM ON SETTINGS → ACCOUNT (src/components/Header.tsx)
   - Give the `/settings` NAV_LINKS entry `testId: 'nav-link-settings'`.
   - When the Account link is rendered (accounts visible) and the current location is `/settings` with `search.tab === 'account'`, the Settings link is NOT styled active; the Account link is. Read the location with TanStack Router (`useRouterState` / `useMatchRoute` / `useLocation`, whichever is already used in the codebase; no `window.location`).
   - Everywhere else nothing changes: Settings stays active on `/settings`, `/settings?tab=general` and every other section; with accounts hidden, Settings stays active on `/settings?tab=account` too (there is no Account link to take over).
   - Do not change NAV_LINK_CLASS / NAV_LINK_ACTIVE_CLASS or any other link's behaviour.

2. ONLY HTTPS AVATAR URLS (src/lib/accountSession.ts)
   - Add a helper (e.g. `metaHttpsUrl(value: unknown): string | null`) that returns the value only when it is a non-blank string that parses with `new URL(value)` (absolute, no base) and has `protocol === 'https:'`; anything else (http:, javascript:, data:, blob:, relative paths, junk, non-strings) is null. Never throws.
   - `avatarUrl = metaHttpsUrl(meta.avatar_url) ?? metaHttpsUrl(meta.picture)`: an invalid `avatar_url` falls back to a valid `picture`.
   - Return the original string (not `url.href`), so a valid URL is unchanged. `name` keeps using `metaString`.
   - Update the `AccountSession.avatarUrl` comment to say "https only".

3. RETRY THE AVATAR AFTER RECONNECTING (src/components/settings/AccountTab.tsx)
   - In `AccountIdentity`, listen to the window `online` event while mounted and reset `failedSrc` to null when it fires, so the image is tried again. Remove the listener on unmount.
   - No timers, no polling, no retry loop: one new attempt per `online` event. A URL that fails again shows the fallback again.
   - Update the comment above `failedSrc`.

4. LOCK IN THE /profile EDGE CASES (tests; code only if a test fails)
   - Add route tests to src/test/routes/profile.test.tsx for the cases the current tests don't cover:
     a. Accounts hidden (`ENABLE_ACCOUNTS` false, no session), vault unlocked, desktop (`useIsDesktop` true / matchMedia mocked): `/profile` ends on `/settings` and the General section is shown (no Account card, no blank page).
     b. Same on the phone (desktop false): the settings list (`settings-index`) is shown.
     c. Vault locked: `/profile` ends on the settings route under the unlock gate, and after unlocking the Account section (accounts visible) is shown.
     d. No redirect loop in any case: the router settles (count navigations or assert the final location after the router is idle).
   - Assert today's URL behaviour as it is (whether `?tab=account` stays in the URL when the section is hidden); do not change it.
   - Expected: no code change. If a case shows a loop, a blank page or an error, make the smallest fix in src/routes/profile.tsx or the settings route and record a CONTRACT_GAP explaining it.

CONSTRAINTS
- No change to stored data, the vault, sync, the Supabase session or any network call. `getAccountSession()` still never touches the network.
- No new dependencies, no new i18n keys (if one is truly needed, add it to en.ts and uk.ts and run `npm run i18n:review`).
- Existing tests are not weakened or deleted. A test may change only where it asserted the old behaviour these fixes remove (say which in the PR).
- tsc --noEmit, npm run lint (0 warnings, including test files), npm test and npm run test:precache all pass.

ACCEPTANCE (each a test)
1. Header (Header.accountLink.test.tsx):
   - accounts visible, `/settings?tab=account`: `nav-link-account` active, `nav-link-settings` not active
   - accounts visible, `/settings` and `/settings?tab=general`: `nav-link-settings` active, `nav-link-account` not active
   - accounts hidden, `/settings?tab=account`: `nav-link-settings` active, no `nav-link-account`
2. accountSession.test.ts:
   - `https://lh3.googleusercontent.com/a/x=s96-c` is returned unchanged
   - `http://…`, `javascript:alert(1)`, `data:image/png;base64,AAAA`, `/avatar.png`, `not a url`, `''`, `'   '`, `42`, `{}` give `avatarUrl: null`
   - invalid `avatar_url` + valid https `picture` → the picture; valid `avatar_url` + valid `picture` → `avatar_url`
3. AccountTab.test.tsx:
   - an avatar `error` event shows `account-avatar-fallback`; dispatching `online` on window shows `account-avatar` again with the same src
   - a second `error` after that shows the fallback again
   - after unmount, `online` does not throw or warn (listener removed; spy on add/removeEventListener)
4. profile.test.tsx: cases 4a–4d above.

MANUAL CHECK (document in the PR)
- `npm run dev` with `VITE_ENABLE_ACCOUNTS=true`, signed in with Google: open the menu on Settings → Account (only Account highlighted), then on Settings → General (only Settings highlighted).
- Settings → Account, DevTools offline, reload the section: fallback icon; go back online: the avatar appears without a reload.
- Visit `/profile` signed out with accounts hidden, on desktop width and phone width.

DOCS
- CLAUDE.md, Accounts bullet: the menu's Account link is the only highlighted item on that section; `avatarUrl` is https only; the avatar is retried after reconnecting.
- No ADR needed (small fixes to the decision recorded for PR #39).

OUT OF SCOPE
Any other Header, Settings or AccountTab change, a desktop header nav, caching or proxying the avatar image, changes to `name` parsing, the release checklist, and anything else found along the way (list it as a follow-up in the PR).
```
