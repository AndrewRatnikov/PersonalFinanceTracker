# Backlog

> **Historical.** This describes the original Supabase-based design and is no longer kept up to date. The current spec is docs/free-tier-spec.md; the roadmap is in docs/project-review-2026-11-13.md (Planned features).

Items ranked by urgency. Each block is self-contained — implement top to bottom.

---

## 1. Form validation + toast notifications ✅

_Unvalidated inputs currently reach the DB or throw unhandled errors._

- [x] Install `zod` and confirm `sonner` in `package.json`
- [x] Add `<Toaster />` to `src/routes/__root.tsx`
- [x] Define Zod schema for expense creation in `src/lib/schemas.ts`
- [x] Apply schema in `SpeedEntryForm` — show inline field errors
- [x] Fire `toast.success` on expense create in `src/routes/index.tsx`
- [x] Fire `toast.error` on server function throw in `src/routes/index.tsx`
- [x] Transactions delete already had toasts — no change needed
- [ ] Apply schema in the transaction edit form (blocked — edit UI not built yet)

---

## 2. Default category provisioning on first login ✅

_New users land with no categories, which breaks expense entry immediately._

- [x] Add `provisionDefaultCategories` server function in `src/lib/categories.ts`
  - Checks whether the user already has any categories
  - If none, bulk-inserts: Food 🍔, Transport 🚌, Rent 🏠, Coffee ☕, Entertainment 🎬, Server Costs 🖥️
- [x] Call it inside `beforeLoad` of `src/routes/__root.tsx` after `getServerUser` resolves (only when user is present)

---

## 3. Income tracking

_No income table, route, form, or analytics integration exists yet._

### 3.1 Database ✅

- [x] Run migration in Supabase SQL Editor:
  ```sql
  create table public.income (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
    source text not null,
    amount numeric not null,
    currency text not null check (currency in ('UAH', 'USD', 'EUR')) default 'UAH',
    description text,
    created_at timestamptz not null default now()
  );
  alter table public.income enable row level security;
  create policy "Users can view their own income" on public.income for select using (auth.uid() = user_id);
  create policy "Users can insert their own income" on public.income for insert with check (auth.uid() = user_id);
  create policy "Users can update their own income" on public.income for update using (auth.uid() = user_id);
  create policy "Users can delete their own income" on public.income for delete using (auth.uid() = user_id);
  ```
- [x] Add `income` table schema to `docs/db.md`

### 3.2 Domain & validation ✅

- [x] Add `IncomeEntry` and `CreateIncomeInput` types to `src/lib/domain.ts`
  - `IncomeEntry`: `id`, `source`, `amount`, `currency`, `description`, `createdAt`
  - `CreateIncomeInput`: `source`, `amount`, `currency`, `description?`
- [x] Add `createIncomeSchema` to `src/lib/schemas.ts` (amount positive; source min 1 char)

### 3.3 Server functions — `src/lib/income.ts` (new file) ✅

- [x] `getIncomePaginated({ pageIndex, pageSize })` — mirrors `getTransactionsPaginated`; returns `{ income, totalCount }`
- [x] `createIncome({ data })` — validates with `inputValidator`, inserts row, returns `IncomeEntry`
- [x] `deleteIncome({ data: id })` — deletes by id scoped to `user_id`
- [x] `getIncomeTotalForRange({ from, to })` — returns a single `number`; used by analytics

### 3.4 Route — `src/routes/income.tsx` (new file) ✅

- [x] Mirror the structure of `src/routes/transactions.tsx`:
  - TanStack Query for paginated fetch (`useQuery` with `['income', queryInput]` key)
  - Delete mutation with `toast.success` / `toast.error`
- [x] "Add Income" form inline at the top of the page (no separate route needed):
  - Fields: Amount + Currency (same combined input as `SpeedEntryForm`), Source (text input, required), Description (optional)
  - Validate with `createIncomeSchema` — show inline errors, same pattern as `SpeedEntryForm`
  - On success: invalidate query + `toast.success('Income saved')`
- [x] Income history table below the form:
  - Columns: Date, Source, Description, Amount
  - Pagination controls (reuse `TransactionsPagination`)
  - Delete button per row with `AlertDialog` confirmation (reuse pattern from `TransactionsTable`)

### 3.5 Navigation ✅

- [x] Add `{ to: '/income', icon: TrendingUp, label: 'Income' }` to `NAV_LINKS` in `src/components/Header.tsx` — insert between Transactions and Settings

### 3.6 Analytics integration ✅

- [x] Extend `getRangeAnalytics` in `src/lib/analytics.ts` to also call `getIncomeTotalForRange` and include `totalIncome: number` in `AnalyticsRangeSummary`
- [x] Add `totalIncome` field to `AnalyticsRangeSummary` in `src/lib/domain.ts`
- [x] Show "Total Income" stat card on the Analytics page alongside the existing "Total Spent" card

---

## 4. Budget system

_No budget table, limit-setting UI, or budget vs. actual chart._

### 4.1 Database

- [x] Run migration in Supabase SQL Editor:

  ```sql
  create table public.budgets (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
    category_id uuid not null references public.categories(id) on delete cascade,
    monthly_limit numeric not null check (monthly_limit > 0),
    currency text not null check (currency in ('UAH', 'USD', 'EUR')) default 'UAH',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (user_id, category_id)
  );
  alter table public.budgets enable row level security;
  create policy "Users can view their own budgets" on public.budgets for select using (auth.uid() = user_id);
  create policy "Users can insert their own budgets" on public.budgets for insert with check (auth.uid() = user_id);
  create policy "Users can update their own budgets" on public.budgets for update using (auth.uid() = user_id);
  create policy "Users can delete their own budgets" on public.budgets for delete using (auth.uid() = user_id);

  create trigger set_budgets_updated_at
    before update on public.budgets
    for each row execute function public.handle_updated_at();
  ```

- [x] Add `budgets` table schema to `docs/db.md`

### 4.2 Domain & validation ✅

- [x] Add types to `src/lib/domain.ts`:
  - `BudgetEntry`: `id`, `categoryId`, `monthlyLimit`, `currency`
  - `UpsertBudgetInput`: `categoryId`, `monthlyLimit`, `currency`
  - `BudgetVarianceItem`: `categoryId`, `name`, `icon?`, `budget`, `actual`, `overBudget` (bool)
- [x] Add `budgetVariance: Array<BudgetVarianceItem>` field to `AnalyticsRangeSummary` in `src/lib/domain.ts`
- [x] Add `upsertBudgetSchema` to `src/lib/schemas.ts`:
  - `categoryId`: non-empty string
  - `monthlyLimit`: positive number
  - `currency`: `z.enum(CURRENCIES)`

### 4.3 Server functions — `src/lib/budgets.ts` (new file) ✅

- [x] `getBudgets()` — fetches all budgets for the current user, joined with `categories (id, name, icon)`; returns `Array<BudgetEntry & { categoryName: string; categoryIcon: string | null }>`
- [x] `upsertBudget({ data })` — validates with `inputValidator` using `upsertBudgetSchema`; issues an `upsert` on `(user_id, category_id)` with `onConflict: 'user_id,category_id'`; returns the saved `BudgetEntry`
- [x] `deleteBudget({ data: id })` — deletes budget row by id scoped to `user_id`; used when the user clears a category's limit

### 4.4 Analytics integration ✅

- [x] Extend `getRangeAnalytics` in `src/lib/analytics.ts`:
  - Add a third parallel query: `supabase.from('budgets').select('category_id, monthly_limit, currency').eq('user_id', user.id)`
  - After building `categoryMap`, merge budget limits: for each budget row look up the matching category in `categoryMap` and compute `actual` (use `0` if category had no spend), `budget: monthly_limit`, `overBudget: actual > monthly_limit`
  - Include categories that have a budget but zero spend in the range
  - Append `budgetVariance: Array<BudgetVarianceItem>` to the returned `AnalyticsRangeSummary`

### 4.5 Budget variance chart — `src/components/analytics/BudgetVarianceBarChart.tsx` (new file) ✅

- [x] Props: `data: Array<BudgetVarianceItem>`
- [x] Use Recharts `BarChart` with two `Bar` components: "Budget" (blue, `fill="hsl(var(--primary))"`) and "Actual" (dynamic fill — green when under, red/destructive when over)
  - Implement a custom `Cell`-per-bar fill: iterate `data` and apply `fill="hsl(var(--destructive))"` when `overBudget` is true, else `fill="hsl(var(--chart-2))"` (match the color used by `CategoryDonutChart`)
- [x] `XAxis dataKey="name"`, `YAxis`, `Tooltip`, `Legend` — same import pattern as `TimelineBarChart`
- [x] Wrap in a `<ResponsiveContainer width="100%" height={260}>`

### 4.6 Settings — Budget tab ✅

- [x] Add `BudgetTab` to `src/components/settings/BudgetTab.tsx` (new file):
  - `useQuery(['budgets'], getBudgets)` to load existing limits
  - Accept `categories: Array<Category>` as a prop (already loaded by the settings route loader)
  - Render one row per category: icon + name on the left; a number `<Input>` for the monthly limit and a `<Select>` for currency on the right; a "Save" `<Button>` per row
  - Pre-fill inputs from the budgets query result; show empty inputs for categories with no budget
  - On "Save": call `upsertBudget` mutation → `toast.success('Budget saved')` / `toast.error(...)`; invalidate `['budgets']` query
  - Show a trash icon button per row only when a budget exists; on click: `AlertDialog` confirmation → `deleteBudget` → `toast.success('Budget removed')` → invalidate `['budgets']`
- [x] Update `src/routes/settings.tsx`:
  - Change `TabsList` to `grid-cols-3`; add third `TabsTrigger` with `value="budget"` and `<Wallet>` icon from lucide-react
  - Add `<TabsContent value="budget"><BudgetTab categories={categories} /></TabsContent>`

### 4.7 Analytics page wiring ✅

- [x] In `src/routes/analytics.tsx`, after the "Over Time" section, conditionally render the variance chart

---

## 5. PWA setup

_App is not installable and has no offline shell._

**Current state**

- `public/manifest.json` exists but has TanStack placeholder content (`name`, `theme_color`, icons)
- `public/logo192.png` and `public/logo512.png` exist but are TanStack logos — need replacing
- `vite-plugin-pwa` is not installed; no service worker is registered

**Compatibility note**
The app uses `nitro` (Vercel preset) + `@tanstack/react-start`. `vite-plugin-pwa` generates a static SW file and injects the registration script at build time — this is fine for Nitro because the SW file lands in the output root and Nitro serves it as a static asset. Use `injectRegister: 'script'` (not `'auto'`) so the plugin emits an explicit `<script>` tag rather than relying on module injection that Nitro's HTML transform may strip.

### 5.1 Install

- [x] `npm install -D vite-plugin-pwa`

### 5.2 App icons

- [x] Replace `public/logo192.png` with a 192×192 Minima Spend app icon
- [x] Replace `public/logo512.png` with a 512×512 Minima Spend app icon
  - Both must be square PNG with a solid or transparent background
  - Derive from `public/favicon.svg` if possible (e.g. via Inkscape, Figma, or `sharp` CLI)

### 5.3 Manifest

- [x] Update `public/manifest.json`:
  ```json
  {
    "name": "Minima Spend",
    "short_name": "Minima",
    "start_url": "/",
    "display": "standalone",
    "theme_color": "#6366f1",
    "background_color": "#09090b",
    "icons": [
      { "src": "logo192.png", "sizes": "192x192", "type": "image/png" },
      {
        "src": "logo512.png",
        "sizes": "512x512",
        "type": "image/png",
        "purpose": "any maskable"
      }
    ]
  }
  ```

### 5.4 Vite plugin

- [x] Add `VitePWA` to `vite.config.ts`:

  ```ts
  import { VitePWA } from 'vite-plugin-pwa'

  // inside plugins array:
  VitePWA({
    registerType: 'autoUpdate',
    injectRegister: 'script',
    manifest: false, // use the file in public/ — don't let the plugin overwrite it
    workbox: {
      globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
    },
  })
  ```

  - `manifest: false` keeps `public/manifest.json` as the single source of truth
  - Place `VitePWA(...)` **before** `tanstackStart()` in the plugins array so it runs first

### 5.5 Manifest link

- [x] Confirm `<link rel="manifest" href="/manifest.json">` is present in the HTML shell (check `src/routes/__root.tsx` `<Meta />` / `<Links />` — TanStack Start auto-injects assets from `public/`; add the link explicitly if it is missing)

### 5.6 Verify

- [x] Run `npm run build && npm run preview`
- [x] Open Chrome DevTools → Application → Manifest — confirm name, icons, and display mode load correctly
- [x] DevTools → Application → Service Workers — confirm SW is registered and active
- [x] On mobile Chrome (or via DevTools device emulation + "Add to Home Screen"): verify install prompt appears

---

## 6. Workbox offline cache

_Depends on #5. The Workbox SW from #5 already caches static assets and JS bundles via `CacheFirst`. This step adds a navigation cache strategy and a data-layer offline fallback so the app renders meaningful content without a network connection._

_Data note: the app fetches data through TanStack Router `loader` functions (not React Query `useQuery`), so offline fallback is implemented at the loader level, not in query hooks._

### 6.1 Install

- [x] `npm install idb-keyval` — tiny (≈ 1 kB gzipped) typed key-value wrapper over IndexedDB; no separate `@types` package required

### 6.2 Workbox navigation strategy — `vite.config.ts` ✅

- [x] Add a `NetworkFirst` entry for navigate-mode requests to the existing `runtimeCaching` array inside `VitePWA`:

  ```ts
  {
    urlPattern: ({ request }) => request.mode === 'navigate',
    handler: 'NetworkFirst',
    options: {
      cacheName: 'navigation',
      networkTimeoutSeconds: 3,
      expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 },
    },
  }
  ```

  - `networkTimeoutSeconds: 3` — fall back to the cached shell after 3 s if the server does not respond
  - Place this entry **before** the existing `CacheFirst` assets entry in the array

### 6.3 IDB cache module — `src/lib/offlineCache.ts` (new file) ✅

- [x] Create a typed IDB wrapper using `idb-keyval`'s custom-store API:
  ```ts
  import { createStore, get, set, clear } from 'idb-keyval'
  const store = createStore('minima-offline', 'cache')
  ```
- [x] Define a `OfflineCacheKey` string-union type covering the three persisted datasets:
  - `'recentExpenses'` → `Array<Expense>`
  - `'categories'` → `Array<Category>`
  - `'monthlyStats'` → `Array<MonthlyExpenseSummary>`
- [x] Export three SSR-safe helpers (guard with `typeof window === 'undefined'` and return early/undefined on the server):
  - `getOfflineCache<T>(key: OfflineCacheKey): Promise<T | undefined>`
  - `setOfflineCache<T>(key: OfflineCacheKey, value: T): Promise<void>`
  - `clearOfflineCache(): Promise<void>` — called on sign-out (used by #8)

### 6.4 Offline-aware loader — `src/routes/index.tsx` ✅

- [x] Wrap the existing `Promise.all([getMonthlyExpenses(), getRecentExpenses(), getUserCategories()])` in `try/catch`:
  - **On success** (happy path): after destructuring, call `setOfflineCache` for `'recentExpenses'`, `'categories'`, and `'monthlyStats'` when `typeof window !== 'undefined'`; return the data as before
  - **On network failure**: if `typeof window !== 'undefined' && !navigator.onLine`, attempt to read all three keys via `getOfflineCache`; if at least `recentExpenses` and `categories` are present, return them (use `[]` as fallback for `monthlyStats`) with a `fromCache: true` flag appended to the return value; if IDB is empty, re-throw the original error
- [x] Add `fromCache?: boolean` to the loader's inferred return type so `Route.useLoaderData()` exposes it

### 6.5 Offline-aware loader — `src/routes/settings.tsx` ✅

- [x] Apply the same try/catch pattern to the `getUserCategories()` call in the settings loader:
  - On success: write to `'categories'` via `setOfflineCache`
  - On offline error: read `'categories'` from IDB and return it; re-throw if IDB is empty

### 6.6 Online status hook — `src/lib/useOnlineStatus.ts` (new file) ✅

- [x] Implement using `navigator.onLine` as the initial value plus `'online'` / `'offline'` event listeners:

  ```ts
  import { useEffect, useState } from 'react'

  export function useOnlineStatus(): boolean {
    const [online, setOnline] = useState(
      typeof navigator !== 'undefined' ? navigator.onLine : true,
    )
    useEffect(() => {
      const on = () => setOnline(true)
      const off = () => setOnline(false)
      window.addEventListener('online', on)
      window.addEventListener('offline', off)
      return () => {
        window.removeEventListener('online', on)
        window.removeEventListener('offline', off)
      }
    }, [])
    return online
  }
  ```

### 6.7 Offline banner — `src/components/OfflineBanner.tsx` (new file) ✅

- [x] Render a fixed bar at the top of the viewport when offline:

  ```tsx
  import { WifiOff } from 'lucide-react'
  import { useOnlineStatus } from '@/lib/useOnlineStatus'

  export function OfflineBanner() {
    const online = useOnlineStatus()
    if (online) return null
    return (
      <div className="fixed top-0 inset-x-0 z-50 flex items-center justify-center gap-2 bg-muted px-4 py-2 text-xs text-muted-foreground">
        <WifiOff className="h-3.5 w-3.5" />
        Viewing cached data — some features may be unavailable
      </div>
    )
  }
  ```

- [x] Import and render `<OfflineBanner />` in `RootDocument` in `src/routes/__root.tsx` as the very first child inside `<body>`, before `<Header />`

### 6.8 Verify

- [x] Run `npm run build && npm run preview`
- [x] DevTools → Application → Cache Storage — confirm a `navigation` cache with HTML entries appears after visiting a few routes
- [x] DevTools → Network → Offline; reload — confirm the app shell loads from SW cache and the dashboard renders recent expenses + categories from IDB instead of a blank or error state
- [x] Confirm the "Viewing cached data" banner appears while offline and disappears when the network is restored (toggle the DevTools offline switch while the app is open)
- [x] DevTools → Application → IndexedDB → `minima-offline` → `cache` — confirm `recentExpenses`, `categories`, and `monthlyStats` keys are present with correct data after an online visit
- [x] DevTools → Network → back Online; navigate to `/` — confirm live data resumes, banner disappears, and IDB is refreshed

---

## 7. Local-first storage with encryption

_Depends on #6 — IDB infrastructure and offlineCache module exist._

**Goal:** IDB becomes the primary data store for all user data (expenses, categories, income, budgets). Every write is encrypted with AES-GCM before it touches disk. Supabase is retained for auth and will be used for cloud sync in a future Premium tier — for now all data operations bypass the server entirely.

**Architectural shift**

|                  | Before                 | After                         |
| ---------------- | ---------------------- | ----------------------------- |
| Primary store    | Supabase (PostgreSQL)  | IndexedDB (encrypted)         |
| Offline data     | IDB read-through cache | IDB is the source of truth    |
| Server functions | All CRUD               | Auth only                     |
| Analytics        | Computed server-side   | Computed client-side from IDB |

**Key derivation strategy:** the user provides a local encryption password on every login. The key is derived from that password using PBKDF2-SHA256 (200,000 iterations) with a per-device random salt stored in `localStorage` under `minima_device_salt_{userId}`. The derived `CryptoKey` lives only in a module-level variable — never written to storage. To detect a wrong password without storing the password itself, a small sentinel blob is encrypted with the derived key and stored in `localStorage` under `minima_key_verify_{userId}`; successful decryption of that blob confirms the correct password. On sign-out the in-memory key and the IDB data are wiped; the device salt and verifier are kept so the same user can re-enter their password on next login on the same device.

### 7.1 Crypto module — `src/lib/crypto.ts` ✅

- [x] Export `getOrCreateDeviceSalt(userId: string): Uint8Array`
- [x] Export `deriveKey(password: string, deviceSalt: Uint8Array): Promise<CryptoKey>` — PBKDF2-SHA256, 200k iterations
- [x] Export `encryptValue(key: CryptoKey, value: unknown): Promise<Uint8Array>`
- [x] Export `decryptValue(key: CryptoKey, data: Uint8Array): Promise<unknown>`
- [x] Export `storeKeyVerifier(key: CryptoKey, userId: string): Promise<void>`
- [x] Export `checkKeyVerifier(key: CryptoKey, userId: string): Promise<boolean>`

### 7.2 Password unlock UI — `src/components/PasswordUnlockDialog.tsx` ✅

- [x] Props: `userId: string`, `onUnlocked: (key: CryptoKey) => void`
- [x] Mode detection on mount: absent verifier → create mode (two fields + validation); verifier present → unlock mode (one field + `checkKeyVerifier`)
- [x] `Loader2` spinner during PBKDF2 derivation; inline error for wrong password / mismatched confirm
- [x] Full-screen `fixed inset-0` overlay with centered Card; cannot be dismissed

### 7.3 Local DB module — `src/lib/localDb.ts` (new file) ✅

This module replaces direct calls to server functions for all data operations. `offlineCache.ts` is retired — its three cache keys become part of the richer schema here.

**IDB store layout** (one `idb-keyval` custom store `'minima-local'` / `'data'`):

| Key            | Type                 |
| -------------- | -------------------- |
| `'expenses'`   | `Array<Expense>`     |
| `'categories'` | `Array<Category>`    |
| `'income'`     | `Array<IncomeEntry>` |
| `'budgets'`    | `Array<BudgetEntry>` |

- [x] Module-level `let _key: CryptoKey | null = null`
- [x] Create a `createStore('minima-local', 'data')` store (same guard pattern as `offlineCache.ts`)
- [x] Export `initLocalDb(userId: string): void` — SSR-safe; calls `getOrCreateDeviceSalt(userId)` and stores the salt in module scope; does **not** derive the key (no password yet at this point)
- [x] Export `unlockLocalDb(key: CryptoKey): void` — sets `_key`; called by `PasswordUnlockDialog` via `onUnlocked`
- [x] Export `wipeLocalDbKey(): void` — sets `_key = null`; called on sign-out by #8
- [x] Export `clearLocalDb(): Promise<void>` — calls `clear(store)` to wipe all IDB blobs; called on sign-out by #8
- [x] Internal helpers `readStore<K>(key)` / `writeStore<K>(key, data)`:
  - `readStore`: if `_key` is null return `undefined`; read raw IDB value; if not `Uint8Array` return `undefined` (legacy data); `decryptValue` in `try/catch`, return `undefined` on error
  - `writeStore`: if `_key` is null throw `'LocalDb not initialized'`; `encryptValue` then `set(key, encrypted, store)`
- [x] **Expenses CRUD**:
  - `getAllExpenses(): Promise<Array<Expense>>` — reads `'expenses'`, returns `[]` if absent; joins category from `'categories'` by id so `expense.category` is always populated
  - `addExpense(input: CreateExpenseInput): Promise<Expense>` — reads current array, appends new entry with `crypto.randomUUID()` id and `new Date().toISOString()` createdAt, writes back; returns the new entry
  - `deleteExpense(id: string): Promise<void>` — filters out by id and writes back
- [x] **Categories CRUD**:
  - `getAllCategories(): Promise<Array<Category>>` — reads `'categories'`, returns `[]` if absent
  - `addCategory(input: CreateCategoryInput): Promise<Category>` — appends with new UUID, writes back
  - `updateCategory(input: UpdateCategoryInput): Promise<Category>` — maps over array replacing matching id, writes back
  - `deleteCategory(id: string): Promise<void>` — checks for any expense in `'expenses'` referencing this `categoryId`; throws the same "X expenses use this category" error if found; otherwise filters and writes back
  - `provisionDefaultCategories(): Promise<void>` — reads `'categories'`; if non-empty returns early; inserts the same six default entries as the current `categories.ts` server function (Food 🍔, Transport 🚌, Rent 🏠, Coffee ☕, Entertainment 🎬, Server Costs 🖥️) with client-generated UUIDs; writes back
- [x] **Income CRUD**:
  - `getAllIncome(): Promise<Array<IncomeEntry>>` — reads `'income'`, returns `[]` if absent
  - `addIncome(input: CreateIncomeInput): Promise<IncomeEntry>` — appends with UUID + createdAt, writes back
  - `deleteIncome(id: string): Promise<void>` — filters and writes back
- [x] **Budgets CRUD**:
  - `getAllBudgets(): Promise<Array<BudgetEntry & { categoryName: string; categoryIcon: string | null }>>` — reads `'budgets'`, joins category name/icon from `'categories'`
  - `upsertBudget(input: UpsertBudgetInput): Promise<BudgetEntry>` — reads current array; if entry with same `categoryId` exists replace it (preserving `id`), otherwise append with new UUID; writes back
  - `deleteBudget(id: string): Promise<void>` — filters and writes back

### 7.4 One-time data migration from Supabase — `src/lib/dataMigration.ts` (skipped)

_Skipped — only a test user exists; no Supabase data needs to be migrated. App starts fresh from IDB seeded by `provisionDefaultCategories`._

### 7.5 Local analytics — `src/lib/localAnalytics.ts` (new file) ✅

Replace the `getRangeAnalytics` server function with a client-side computation over IDB data.

- [x] Export `computeRangeAnalytics(from: string, to: string): Promise<AnalyticsRangeSummary>`:
  - [x] Call `getAllExpenses()`, `getAllCategories()`, `getAllIncome()`, `getAllBudgets()` in parallel
  - [x] Filter expenses to those with `createdAt >= from && createdAt <= to`
  - [x] Build `categoryBreakdown`: group filtered expenses by `categoryId`, sum amounts, join name/icon from categories
  - [x] Build `timeline`: group filtered expenses by ISO date (`createdAt.slice(0, 10)`), sum amounts, format label as `DD Mon`
  - [x] Compute `totalIncome`: sum income entries whose `createdAt` falls in range
  - [x] Compute `budgetVariance`: for each budget, find actual spend in range from `categoryBreakdown` (default 0); set `overBudget: actual > monthlyLimit`; include categories with budget but zero spend
  - [x] Return `AnalyticsRangeSummary` with `from`, `to`, and all computed fields

### 7.6 Update routes to use localDb ✅

All routes drop their Supabase server function calls. Data fetching moves entirely to React Query `useQuery` against `localDb` functions. The SSR `loader` for each route becomes auth-only (no data).

**`src/routes/index.tsx`**

- [x] Remove `getMonthlyExpenses()`, `getRecentExpenses()`, `getUserCategories()` from the `loader`; remove the offline try/catch pattern — it is no longer needed
- [x] Add `useQuery(['categories'], getAllCategories)` and `useQuery(['expenses'], getAllExpenses)` in the component
- [x] Compute monthly stats client-side: group `getAllExpenses()` result by month/year, sum totals — replaces `MonthlyExpenseSummary` server logic
- [x] Remove `fromCache` flag handling (IDB is always the source of truth now)

**`src/routes/transactions.tsx`**

- [x] Replace `getTransactionsPaginated` fetcher with a local function that calls `getAllExpenses()` and paginates in-memory (sort by `createdAt` descending, slice by `pageIndex`/`pageSize`)
- [x] Replace `createExpense` mutation with `addExpense` from `localDb`; keep `toast.success` / `toast.error` and `queryClient.invalidateQueries(['expenses'])`
- [x] Replace `deleteExpense` mutation with `deleteExpense` from `localDb`

**`src/routes/income.tsx`**

- [x] Same pattern: replace `getIncomePaginated`, `createIncome`, `deleteIncome` with localDb equivalents; query key stays `['income']`

**`src/routes/settings.tsx`**

- [x] Remove `getUserCategories()` from the `loader`; remove offline try/catch
- [x] `CategoriesTab`: replace `createCategory`, `updateCategory`, `deleteCategory` mutations and `getUserCategories` query with localDb equivalents; query key `['categories']`
- [x] `BudgetTab`: replace `getBudgets`, `upsertBudget`, `deleteBudget` with localDb equivalents; query key `['budgets']`

**`src/routes/analytics.tsx`**

- [x] Replace `getRangeAnalytics({ from, to })` call with `computeRangeAnalytics(from, to)` from `localAnalytics.ts`

### 7.7 Wire init + unlock — `src/routes/__root.tsx` ✅

- [x] In `beforeLoad`, after `getServerUser()` resolves and `user` is non-null, call `initLocalDb(user.id)` client-side (sets up the IDB store and device salt in module scope; no key derived yet)
- [x] Remove the `provisionDefaultCategories()` server function call from `beforeLoad` entirely — it requires the key to write to IDB and must happen after unlock (see below)
- [x] In `RootDocument`, read `user` from route context; if `user` is present and `_key` is null, render `<PasswordUnlockDialog userId={user.id} onUnlocked={unlockLocalDb} />` as a full-screen overlay before `{children}`
- [x] After `onUnlocked` fires (key set), trigger `provisionDefaultCategories()` and `runDataMigration(user.id)` from `localDb` — these require `_key` to write to IDB; run them once via a `useEffect` keyed on whether the key is set

### 7.8 Premium Supabase sync (stub — not wired) ✅

- [x] Add `export const ENABLE_SUPABASE_SYNC = false` at the top of `src/lib/localDb.ts`
- [x] Add a comment block explaining: when `true`, each write mutation should also call the corresponding server function in `src/lib/expenses.ts` / `categories.ts` / `income.ts` / `budgets.ts`; guarded behind a Premium check; not implemented yet

### 7.9 Retire `src/lib/offlineCache.ts` ✅

- [x] Remove `offlineCache.ts` (all its functionality is superseded by `localDb.ts`)
- [x] Remove `import … from '../lib/offlineCache'` from `src/routes/index.tsx` and `src/routes/settings.tsx`
- [x] Remove the `<OfflineBanner />` offline try/catch fallbacks in loaders — they existed to serve the old IDB-as-cache pattern; with local-first the banner still shows when offline, but data always comes from IDB without a special code path

### 7.10 Verify

- [x] First login: confirm password creation dialog appears; create password; confirm app loads
- [x] Reload page: confirm password entry dialog appears (not creation); enter same password; confirm app loads with existing data
- [x] Enter wrong password on reload: confirm inline "Incorrect password" error; correct password then works
- [x] Create a new expense; DevTools → IndexedDB → `minima-local` → `data` → confirm `expenses` is a binary blob, not readable JSON
- [x] DevTools → Network → Offline; reload + enter password — confirm dashboard loads from IDB with no server calls
- [-] Add an expense while offline; go back online; confirm it persists (written directly to IDB)
- [x] Sign out; sign back in with the same password — confirm data is still present (deviceSalt + verifier were kept; IDB was re-populated from migration)
- [x] Open a second browser profile: confirm a different `deviceSalt` is generated; IDB blobs from the first profile cannot be decrypted even with the same password

### 7.11 Fix offline navigation regression ✅

_After the local-first migration, the app is not navigable when offline. Root cause: the `beforeLoad` offline fallback in `src/routes/__root.tsx` only activates when `navigator.onLine === false`. That flag is unreliable — the browser can report online while a network request is already failing. Any fetch error from `getServerUser()` that does not pass the `!navigator.onLine` guard is re-thrown, which crashes navigation before the unlock dialog ever renders._

- [x] Widen the offline catch in `beforeLoad` — instead of gating on `navigator.onLine`, fall back to the localStorage user whenever `getServerUser()` throws on the client **and** a cached user exists in `minima_offline_user`; only re-throw when the client is confirmed online **and** no cached user is present (genuine auth failure):

  ```ts
  } catch (err) {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem(OFFLINE_USER_KEY)
      if (raw) {
        user = JSON.parse(raw) as User   // use cached identity regardless of onLine flag
      } else if (!navigator.onLine) {
        user = null                        // offline, no cache → let redirect handle it
      } else {
        throw err                          // online, no cache → real auth error
      }
    } else {
      throw err
    }
  }
  ```

- [x] Verify: DevTools → Network → Offline; hard-reload — confirm the unlock dialog appears without a 3-second hang or uncaught error; enter password; confirm dashboard renders data from IDB

---

## 8. Data wipe on sign-out

_Depends on #7. With IDB as the primary data store (not just a cache), clearing it on sign-out is a security requirement — the next person who opens the browser must not be able to read another user's expenses._

### 8.1 Local CSV export — `src/lib/localExport.ts` (new file)

The existing `exportExpensesCSV` in `csvTools.ts` is a server function that reads from Supabase. After #7 all data lives in IDB, so it must be replaced with a client-side export covering all four collections.

- [x] Export `exportAllLocalData(): Promise<void>`:
  - Reads `getAllExpenses()`, `getAllCategories()`, `getAllIncome()`, `getAllBudgets()` in parallel from `localDb`
  - Builds four CSV strings:
    - **expenses.csv** — columns: `date, amount, currency, category, description` (same format as the existing `exportExpensesCSV` so import still works)
    - **income.csv** — columns: `date, source, amount, currency, description`
    - **categories.csv** — columns: `name, icon`
    - **budgets.csv** — columns: `category, monthly_limit, currency`
  - For each CSV string, triggers a browser download via a temporary `<a href="blob:..." download="filename.csv">` element (no extra dependency — four sequential downloads)
  - Helper: `triggerDownload(filename: string, csvContent: string): void` — creates a `Blob` with `type: 'text/csv'`, creates a temporary object URL, clicks a hidden `<a>`, then revokes the URL

### 8.2 Sign-out confirmation dialog

- [x] Replace the sign-out button in `src/components/Header.tsx` with an `AlertDialog` confirmation:
  - Title: `"Sign out?"`
  - Description: `"All locally stored data — expenses, categories, income, and budgets — will be permanently deleted from this device. Export your data first if you want to keep a copy."`
  - Secondary action button: `"Export my data"` — calls `exportAllLocalData()` without closing the dialog, so the user can download and then confirm
  - Confirm button: `"Sign out & delete data"` (destructive variant)
  - Cancel button: `"Cancel"`
  - Only proceed with cleanup + sign-out when the user confirms

### 8.3 Sign-out cleanup

- [x] Wrap the sign-out flow in a helper that runs in this order:
  1. `exportAllLocalData()` is already opt-in from the dialog — no automatic export here
  2. `wipeLocalDbKey()` from `src/lib/localDb.ts` — clears the in-memory `CryptoKey`
  3. `clearLocalDb()` from `src/lib/localDb.ts` — wipes all encrypted IDB blobs
  4. Clear these `localStorage` keys for the signed-out user:
     - `minima_migrated_{userId}` — reset migration flag so re-login re-seeds from Supabase
     - `minima_offline_user` — cached user identity used by the offline `beforeLoad` fallback
  5. **Keep** `minima_device_salt_{userId}` and `minima_key_verify_{userId}` — these allow the same user to re-enter their password on next login on this device and have the key re-derived identically; without them the IDB data (already wiped) would be permanently unreadable and the user would have to create a new password
  6. Call `supabase.auth.signOut()` and redirect to `/login`

### 8.4 Update `csvTools.ts`

- [x] Mark `exportExpensesCSV` server function as deprecated with a comment pointing to `localExport.ts`; do not delete it yet — the import UI still references it and will be migrated separately

### 8.5 Verify

- [x] Click sign-out → confirm the dialog appears with the warning description
- [x] Click "Export my data" → confirm four `.csv` files download (expenses, income, categories, budgets); dialog remains open
- [x] Click "Sign out & delete data" → DevTools → Application → IndexedDB → confirm `minima-local` store is empty; LocalStorage → confirm `minima_migrated_{userId}` and `minima_offline_user` are gone but `minima_device_salt_{userId}` and `minima_key_verify_{userId}` are still present
- [x] Navigate back to `/` — confirm redirect to `/login` with no stale data
- [x] Sign back in → confirm password entry dialog (not creation) → enter same password → app loads with empty data (IDB was wiped; migration re-seeds from Supabase if applicable)

---

## 9. Full local CSV import

_The export (#8.1) produces four CSV files (`expenses.csv`, `income.csv`, `categories.csv`, `budgets.csv`). The current import in `DataToolsTab` only handles a single expenses file and still calls the deprecated Supabase server function `importExpensesCSV` from `csvTools.ts`, which writes to Supabase — not IDB. This step replaces it with a client-side importer that covers all four collections._

### 9.1 Local import module — `src/lib/localImport.ts` (new file) ✅

- [x] Add shared `parseCSV(text: string): Array<Record<string, string>>` helper — splits lines, uses the first row as column headers, handles quoted fields and escaped `""` sequences; returns objects keyed by header name
- [x] Add `importCategoriesFromCSV(csv: string): Promise<ImportResult>` where `ImportResult = { inserted: number; skipped: number; errors: Array<string> }`:
  - Reads existing categories from IDB once to build a name-based dedupe set
  - For each row: require non-empty `name`; skip without error if a category with the same name already exists; otherwise call `addCategory({ name, icon: icon || null })`
- [x] Add `importExpensesFromCSV(csv: string): Promise<ImportResult>`:
  - Reads `getAllCategories()` once to build a case-insensitive `name → id` map
  - For each row: validate `amount` is a positive finite number; validate `currency` is in `CURRENCIES`; look up `category` name — error the row if not found; parse `date` with `new Date(dateStr)` (fall back to `new Date()` if blank/invalid); call `addExpense({ amount, currency, categoryId, description: description || undefined, createdAt: date.toISOString() })`
- [x] Add `importIncomeFromCSV(csv: string): Promise<ImportResult>`:
  - For each row: require non-empty `source`; validate `amount` positive; validate `currency`; parse `date`; call `addIncome({ source, amount, currency, description: description || undefined, createdAt: date.toISOString() })`
- [x] Add `importBudgetsFromCSV(csv: string): Promise<ImportResult>`:
  - Reads `getAllCategories()` to build a name → id map
  - For each row: look up `category` name; validate `monthly_limit` positive; validate `currency`; call `upsertBudget({ categoryId, monthlyLimit, currency })`
- [x] Add top-level `importLocalDataFile(file: File): Promise<{ type: string; result: ImportResult }>` dispatcher:
  - Detects importer by filename (case-insensitive): `categories.csv` → categories, `expenses.csv` → expenses, `income.csv` → income, `budgets.csv` → budgets
  - Falls back to header-sniffing if filename doesn't match: `source` column → income; `category` + no `source` → expenses; `monthly_limit` column → budgets; `name` + `icon` → categories
  - If the user uploads an expenses or budgets file while categories IDB store is empty, throws `"Import categories.csv first so expense/budget rows can be matched to categories."`

### 9.2 Extend `addExpense` and `addIncome` — `src/lib/domain.ts` + `src/lib/localDb.ts` ✅

- [x] Add optional `createdAt?: string` to `CreateExpenseInput` and `CreateIncomeInput` in `src/lib/domain.ts`
- [x] In `addExpense`: use `input.createdAt ?? new Date().toISOString()` when building the entry
- [x] In `addIncome`: same pattern

### 9.3 Update `DataToolsTab` — `src/components/settings/DataToolsTab.tsx` ✅

- [x] Replace `import { importExpensesCSV } from '@/lib/csvTools'` with `import { importLocalDataFile } from '@/lib/localImport'`
- [x] Add `multiple` attribute to the file input so the user can select all four CSVs at once
- [x] When multiple files are selected, import in dependency order: categories first, then expenses, income, and budgets in parallel; collect per-file results
- [x] Display results per file in the success alert: one line per file — `"categories.csv — 6 inserted"`, `"expenses.csv — 42 inserted, 3 skipped"` etc.; row-level errors listed below (reuse existing `errors` array rendering pattern)
- [x] Update `CardDescription` to: `"Upload one or more CSV files from a Minima export (expenses.csv, income.csv, categories.csv, budgets.csv). Import categories before expenses or budgets."`

### 9.4 Retire the Supabase import — `src/lib/csvTools.ts` ✅

- [x] Remove the `importExpensesCSV` server function (the `exportExpensesCSV` is already deprecated; this cleans up the last active reference)

### 9.5 Verify

- [x] Export all data (Settings → Data Tools → Download CSV) — confirm four files download
- [x] Sign out → sign back in → IDB is now empty; in Data Tools tab, upload all four CSVs at once
- [x] Confirm the success alert shows per-file results with correct inserted counts
- [x] Navigate to Transactions, Income, and Settings → Categories, Budget — confirm all records are present and match the original data
- [x] Upload only `expenses.csv` when no categories exist — confirm the error `"Import categories.csv first…"` appears; upload `categories.csv` first, then `expenses.csv` — confirm success
- [x] Upload an `expenses.csv` row with an unrecognised category name — confirm a row-level error is shown and the row is skipped while valid rows are inserted
- [x] Upload a file with a non-standard name (e.g. `my-expenses.csv`) — confirm header-sniffing detects it as expenses and imports correctly

---

## 10. Code review fixes (2026-06-23)

_15 findings from a full-codebase review. Grouped by severity — implement top to bottom._

---

### 10.1 Critical runtime bugs

_These break core functionality silently._

#### 10.1.1 Expense delete always no-ops

**File:** `src/components/transactions/TransactionsTable.tsx:162`

- [x] Change the `onDelete` prop type from `(id: string) => void` to `(id: string, createdAt: string) => void`
- [x] Update the call site to `onDelete(tx.id, tx.createdAt)` so `createdAt` is never `undefined` when it reaches `deleteExpense`

#### 10.1.2 No try/catch in `handleSignOut` — broken state on error

**File:** `src/components/SignOutDialog.tsx:42`

- [x] Wrap the entire `handleSignOut` body in `try/catch`
- [x] In `catch`: show a `toast.error` describing the failure
- [x] In `finally`: call `navigate({ to: '/login' })` so the user is never left in a broken state even if a step throws

---

### 10.2 Data integrity

_Bugs that silently corrupt or lose data._

#### 10.2.1 Invalid date → `expenses_NaN_NaN` chunk, data permanently lost

**File:** `src/lib/localDb.ts:82` (`expenseChunkKey`)

- [x] Add a guard at the top of `expenseChunkKey`: if `new Date(dateStr)` is invalid (`isNaN(date.getTime())`), throw `"expenseChunkKey: invalid date string"` immediately
- [x] In `addExpense`, assert that `input.createdAt` (if provided) is a valid ISO string before calling `expenseChunkKey`; throw a descriptive error if not

#### 10.2.2 `deleteCategory` leaves orphaned budget entries

**File:** `src/lib/localDb.ts:233` (`deleteCategory`)

- [x] After the existing expense-reference check, read the `'budgets'` store
- [x] Filter out any budget entry whose `categoryId` matches the deleted category id
- [x] Write the filtered array back to `'budgets'` before returning

#### 10.2.3 `updateCategory` non-null assertion crashes on missing id

**File:** `src/lib/localDb.ts:230` (`updateCategory`)

- [x] Replace `return updated.find((c) => c.id === input.id)!` with an explicit check: if `.find()` returns `undefined`, throw `'Category not found: ' + input.id`

---

### 10.3 Import bugs

#### 10.3.1 `Promise.all` in `DataToolsTab` discards partial success, causes duplication on retry

**File:** `src/components/settings/DataToolsTab.tsx:57`

- [x] Replace the `Promise.all` over the non-category files with a sequential `for…of` loop (or `Promise.allSettled`) that runs each importer independently
- [x] Collect per-file results and errors in an array regardless of individual failures
- [x] Always set `importResults` with the collected results; only set `importError` for files that individually failed — never discard results from files that succeeded

#### 10.3.2 `YYYY-MM-DD` dates parsed as UTC midnight — wrong day in UTC− timezones

**File:** `src/lib/localImport.ts:66`

- [x] Replace `new Date(dateStr)` with `new Date(dateStr + 'T00:00:00')` (no `Z` suffix) wherever a bare date string from CSV is parsed, so it is treated as local midnight rather than UTC midnight

---

### 10.4 UX bugs

#### 10.4.1 `from`/`to` range frozen at mount — new expenses invisible after midnight

**File:** `src/routes/index.tsx:41`

- [x] Replace the `useState(() => dayjs().endOf('day').toISOString())` initialiser for `to` with a `useMemo` that derives `from`/`to` from `dayjs().format('YYYY-MM-DD')` so the range re-computes when the date changes
- [-] Alternatively, invalidate the range query when a new expense is added so the UI always reflects the current day

#### 10.4.2 `categoryId` accepts empty string

**File:** `src/lib/schemas.ts:15` (`createExpenseSchema`)

- [x] Change `z.string()` to `z.string().min(1, 'Category is required')` for the `categoryId` field

#### 10.4.3 `BudgetRow` inputs go stale after a query refetch or import

**File:** `src/components/settings/BudgetTab.tsx:38`

- [x] Add `key={existingBudget?.id ?? 'new'}` to the `BudgetRow` component at its call site so React remounts the row (and re-initialises state) whenever the budget identity changes

#### 10.4.4 Income list unsorted — imported historical records appear last

**File:** `src/routes/income.tsx:29`

- [x] Sort the income array by `createdAt` descending before slicing for pagination, matching the sort order used in the expenses list

---

### 10.5 Security and privacy

#### 10.5.1 Open redirect via unvalidated `redirect_to` query param

**File:** `src/routes/auth.callback.tsx:18`

- [x] Before passing `redirectTo` to `throw redirect({ to: redirectTo })`, validate that it starts with `/`
- [x] Fall back to `'/'` if the value is missing, empty, or an absolute URL

#### 10.5.2 Expense chunk keys readable before password unlock

**File:** `src/lib/localDb.ts:129` (`allExpenseChunkKeys`)

- [x] Add `if (!_key || !store) return []` at the top of `allExpenseChunkKeys`, consistent with all other read helpers

#### 10.5.3 User email stored in plaintext `localStorage`

**File:** `src/routes/__root.tsx:44`

- [x] Change the `minima_offline_user` serialisation to store only `{ id }` — drop `email`
- [x] Update all read sites that previously destructured `email` from this value to derive display name from the live Supabase session instead

---

### 10.6 Dead code cleanup

#### 10.6.1 `localStore.ts` `categoriesProvisioned` flag is never written or read

**File:** `src/lib/localStore.ts`

- [x] Delete `src/lib/localStore.ts` entirely — the provisioning guard is already in `provisionDefaultCategories()` in `localDb.ts` (checks if the categories array is non-empty)
