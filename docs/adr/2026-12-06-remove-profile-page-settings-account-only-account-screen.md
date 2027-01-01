# Remove the Profile page; Settings → Account is the only account screen

- **Status:** Accepted
- **Date:** 2026-12-06
- **Source:** orchestrator run `run_20261206_161754` (Remove the Profile page, keep Settings → Account)
- **Code:** `src/routes/profile.tsx`, `src/components/Header.tsx`, `src/components/settings/AccountTab.tsx`, `src/lib/accountSession.ts`, `src/lib/auth.ts`

## Context

Two screens showed the signed-in account. Settings → Account already had the email, Sign out, Delete account, the plan and the legal links. It reads the session locally, so it works offline, and it handles the signed-out state. The `/profile` page duplicated part of that. Its loader called the server function `getServerUserProfile()`, so it needed the network. When there was no user it returned `null`, which left a blank page. It was one of only three online-only pages (with `/login` and `/auth/callback`). The only thing it had that Settings lacked was the name and avatar.

## Decision

Settings → Account is the only account screen.

- `src/routes/profile.tsx` stays as a route with no component and no loader. Its `beforeLoad` throws `redirect({ to: '/settings', search: { tab: 'account' }, replace: true })`. It runs on the server and the client and makes no network call. The normal settings rules then apply: with no vault the root sends the user to `/`, and with accounts hidden the usual `?tab` fallback applies.
- The Header menu link (shown only while `useAccountsVisible()` is true) is now "Account" (`settings.tabs.account`, `UserRound` icon, `data-testid="nav-link-account"`). It links to `/settings?tab=account` and uses `activeOptions={{ includeSearch: true }}`, so it is active only on that section.
- `AccountSession` gains required `name` and `avatarUrl` (`string | null`). They are read from the local Supabase user's `user_metadata` (`full_name` / `name`, `avatar_url` / `picture`) with no new network call. `AccountTab` shows them above the email. If there is no avatar, or the image fails to load (for example offline), it shows a `UserRound` icon in a muted circle.
- `getServerUserProfile`, the `UserProfile` type, `nav.profile` and the `profile.*` strings are deleted. A test (`src/test/removedProfileRefs.test.ts`) fails if they come back.
- `/profile` is dropped from the `computeGate` list of pages that keep rendering under the overlay and from "Online only" in `CLAUDE.md`.

## Alternatives considered

- **Delete the route outright:** old links and bookmarks would get a 404, so the route stays as a redirect.
- **Keep the Profile page and fix its signed-out state:** it would still be a duplicate screen that needs the network.
- **Redirect from a component:** SSR would still render a page, so the redirect is in `beforeLoad`.
- **Optional `name?` / `avatarUrl?` on `AccountSession`:** this would have avoided changing 14 test fixtures, but it lets callers skip the missing case, so the fields are required.

## Consequences

- There is one account screen, and it works offline and signed out. A signed-out visit to `/profile` lands on the "Account (optional)" card instead of a blank page.
- On `/settings?tab=account` the Settings link is not changed, so it can be highlighted together with the Account link. The settings navigation was out of scope.
- The avatar alt is the name, else the email, else empty (a recorded contract gap).
- The avatar is a remote Google image. `referrerPolicy="no-referrer"` is set, and offline it falls back to the icon.
- `docs/prd.md` §4.10 (since removed, in git history at `d47c694`) still listed a Profile page, and the Consequences of [2026-10-08-offline-navigations-fall-back-to-spa-shell](2026-10-08-offline-navigations-fall-back-to-spa-shell.md) still list `/profile` as online only. The decision there is unchanged.
- Revisit if editing the name or avatar is added: it would need a new home in Settings → Account.
