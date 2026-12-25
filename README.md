# MinimaSpend

A minimal, local-first expense and income tracker. It is a PWA that works offline, and the UI is in English and Ukrainian.

**Live app:** https://minima-spend.vercel.app/

## How data is stored

All data stays in the browser's IndexedDB, encrypted with AES-GCM. The encryption key is protected by your password and by a recovery key (vault v2, see `docs/free-tier-spec.md` §4). No account is needed. Optional end-to-end-encrypted sync and a shared Family space exist behind feature flags (`VITE_ENABLE_ACCOUNTS`, `VITE_ENABLE_SYNC`, `VITE_ENABLE_SPACES`); all three are off by default.

## Getting started

Use the Node version in `.nvmrc`, then:

```bash
npm ci
npm run dev
```

The dev server runs on port 3000. For accounts and sync only, add a `.env.local` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; the app works without them.

## Commands

```bash
npm run dev            # start dev server on port 3000
npm run build          # production build
npm run preview        # preview production build locally
npm run test           # run all tests (Vitest)
npm run test:precache  # build, then check sw.js precaches the whole build output
npm run lint           # ESLint
npm run check          # prettier --write + eslint --fix
npm run typecheck      # tsc --noEmit
npm run i18n:review    # regenerate docs/i18n/uk-review.md after changing UI strings
```

## CI

`.github/workflows/ci.yml` runs on every pull request to `main` and on pushes to `main`, with the Node version from `.nvmrc`: typecheck, lint and tests in one job, and the production build with the precache check (`npm run test:precache`) in another. It uses placeholder Supabase values and leaves the feature flags off.

## Where things live

- [`CLAUDE.md`](CLAUDE.md): the architecture, for contributors and coding agents.
- [`docs/free-tier-spec.md`](docs/free-tier-spec.md): the product spec.
- [`docs/adr/`](docs/adr/): architecture decision records.
- [`docs/design/`](docs/design/): feature designs.
- [`docs/release/accounts-sync-family-checklist.md`](docs/release/accounts-sync-family-checklist.md): the go-live checklist for accounts, sync and Family.
- [`docs/db.md`](docs/db.md): the Supabase schema used by sync.

## Deploy

The app is deployed on Vercel and built with Nitro (`preset: 'vercel'` in `vite.config.ts`).
