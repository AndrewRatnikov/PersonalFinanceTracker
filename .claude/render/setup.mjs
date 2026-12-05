// Render-review setup hook for MinimaSpend. Loaded ONLY by the AI Orchestrator's
// render-capture script against a throwaway dev server; nothing in the app imports it,
// so none of it reaches a build. Plain Node ESM, standard library only.
//
// MinimaSpend is local-first: "No account needed". All data lives in an encrypted
// IndexedDB vault (src/lib/vault.ts, v2: a random DEK wrapped by a password KEK and a
// recovery key). "/" shows <LandingPage /> until useVaultSession().phase === 'unlocked'.
//
// start():
//   Starts a tiny local HTTP stub and passes VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
//   pointing at it. Supabase is only the optional account, but src/routes/__root.tsx calls
//   createBrowserSupabaseClient() on mount, and @supabase/ssr throws without a URL. The
//   stub answers every request with 401 "no session"; no cookie is set, so the app runs
//   signed out (accounts, sync and spaces flags stay off). No real Supabase is contacted.
//
// seed({ page, fixture, now }), in a fresh browser context at "/":
//   1. Creates the vault through the real UI: Landing "Start tracking" -> CreateVaultScreen
//      (password + confirm) -> RecoveryKeySaveStep (tick "saved", type back the requested
//      group of the shown recovery key) -> Continue. The app then runs prepareUnlockedVault,
//      which writes the default expense and income categories.
//   2. Writes the fixture through the app's own modules (the same module instances the app
//      uses, so the vault DEK is already in memory): '/src/lib/localDb.ts' (addExpense,
//      addIncome, upsertBudget), then converts the one USD entry with the app's
//      conversion queue ('/src/lib/conversion.ts' requestConversion) so nothing is left "pending".
//   3. Reloads, so every query reads the seeded data; unlock() then enters the password.
//
// unlock({ page }), after every navigation: reads the vault phase from the app's
//   '/src/lib/vaultSession.ts'. 'none' (no vault, landing page) or 'unlocked': returns.
//   'locked': fills the UnlockScreen password and waits for 'unlocked'.
//
// Exchange rates: the app fetches NBU rates from https://bank.gov.ua. Every context gets a
//   route that answers them with fixed rates (USD 41.25, EUR 45.10 UAH), so conversions
//   never depend on the network or on the day.
//
// Fixtures (now = 2026-09-15T12:00:00Z, UTC; categories are looked up by their default
// icon, so they work in either UI language):
//   no-budget    this month (1-14 Sep): 13 UAH expenses in Food, Transport, Coffee, Rent,
//                Entertainment, plus one 45 USD subscription; last month (Aug): 6 UAH
//                expenses; income: Salary 45 000 UAH in Sep and in Aug, and 30 000 UAH in
//                Sep 2025 (must not count for this month). No budgets.
//   with-budget  the same, plus monthly budgets: Food 5 000 UAH (1 685 spent, fine),
//                Transport 400 UAH (460 spent, over), Coffee 450 UAH (380 spent, near).
//
// To add a fixture: add its name and description to verify.json render.fixtures, add a
// branch in writeFixture() below (it runs in the page and may use any localDb export),
// and keep it deterministic (dates from `now`, no randomness).

import http from 'node:http'

// Test-only password for a throwaway browser profile; protects nothing real.
const PASSWORD = 'render-fixture-pw-2026'

const FIXTURES = new Set(['no-budget', 'with-budget'])

const NBU_RATES = { USD: 41.25, EUR: 45.1 }

// ── start ────────────────────────────────────────────────────────────────────

export async function start() {
  const server = http.createServer((req, res) => {
    res.setHeader('access-control-allow-origin', '*')
    res.setHeader('access-control-allow-headers', '*')
    res.setHeader('access-control-allow-methods', '*')
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      return res.end()
    }
    res.writeHead(401, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ code: 401, error_code: 'no_session', msg: 'render stub: signed out' }))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${server.address().port}`
  return {
    env: {
      VITE_SUPABASE_URL: url,
      VITE_SUPABASE_ANON_KEY: 'render-stub-anon-key',
    },
    cookies: [],
    stop: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.()
        server.close(() => resolve())
      }),
  }
}

// ── network stubs per browser context ────────────────────────────────────────

const routedContexts = new WeakSet()

async function ensureRoutes(page) {
  const ctx = page.context()
  if (routedContexts.has(ctx)) return
  routedContexts.add(ctx)
  await ctx.route('https://bank.gov.ua/**', (route) => {
    const m = /date=(\d{4})(\d{2})(\d{2})/.exec(route.request().url())
    const d = m ? `${m[3]}.${m[2]}.${m[1]}` : '15.09.2026'
    const body = [
      { r030: 840, txt: 'Долар США', rate: NBU_RATES.USD, cc: 'USD', exchangedate: d },
      { r030: 978, txt: 'Євро', rate: NBU_RATES.EUR, cc: 'EUR', exchangedate: d },
    ]
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(body),
    })
  })
}

// ── vault phase helpers ──────────────────────────────────────────────────────

// The app's own session store; null while the page is navigating or reloading.
async function vaultPhase(page) {
  try {
    return await page.evaluate(async () => {
      const m = await import('/src/lib/vaultSession.ts')
      return m.getVaultSession().phase
    })
  } catch {
    return null
  }
}

async function waitForPhase(page, accept, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  let phase = null
  while (Date.now() < deadline) {
    phase = await vaultPhase(page)
    if (phase && accept.includes(phase)) return phase
    await page.waitForTimeout(250)
  }
  throw new Error(`render setup: vault phase stayed "${phase}", expected ${accept.join(' or ')}`)
}

async function visible(page, testid) {
  return page
    .locator(`[data-testid="${testid}"]`)
    .first()
    .isVisible()
    .catch(() => false)
}

// ── unlock ───────────────────────────────────────────────────────────────────

/** Idempotent: enters the password on the UnlockScreen if the vault is locked. */
export async function unlock({ page }) {
  await ensureRoutes(page)
  const deadline = Date.now() + 90000
  while (Date.now() < deadline) {
    const phase = await waitForPhase(page, ['none', 'locked', 'unlocked'], Math.max(1000, deadline - Date.now()))
    if (phase === 'none' || phase === 'unlocked') return
    // locked: the gate shows "checking" first, then the UnlockScreen.
    if (await visible(page, 'unlock-password-input')) {
      const input = page.locator('[data-testid="unlock-password-input"]')
      if (await input.isEnabled().catch(() => false)) {
        await input.fill(PASSWORD)
        await page.locator('[data-testid="unlock-submit"]').click()
        // PBKDF2 (600k) takes a moment; a dev-server reload sends us round the loop again.
        await waitForPhase(page, ['unlocked'], 30000).catch(() => {})
        continue
      }
    }
    await page.waitForTimeout(250)
  }
  throw new Error('render setup: could not unlock the vault')
}

// ── seed ─────────────────────────────────────────────────────────────────────

async function createVaultThroughUi(page) {
  // Landing page -> "Start tracking" opens the create-vault gate.
  const start = page.locator('[data-testid="landing-start-tracking"]').first()
  await start.waitFor({ state: 'visible', timeout: 30000 })
  await start.click()

  const pw = page.locator('[data-testid="create-vault-password-input"]')
  await pw.waitFor({ state: 'visible', timeout: 30000 })
  await pw.fill(PASSWORD)
  await page.locator('[data-testid="create-vault-confirm-input"]').fill(PASSWORD)
  await page.locator('[data-testid="create-vault-submit"]').click()

  // Recovery key step: tick "saved" and type back the group it asks for.
  const keyEl = page.locator('[data-testid="recovery-key-value"]')
  await keyEl.waitFor({ state: 'visible', timeout: 60000 })
  const recoveryKey = (await keyEl.innerText()).trim()
  const prompt = await page.locator('[data-testid="recovery-key-group-prompt"]').innerText()
  const group = Number((/(\d+)/.exec(prompt) || [])[1])
  const part = recoveryKey.split('-')[group - 1]
  if (!part) throw new Error(`render setup: could not read recovery key group from "${prompt}"`)
  await page.locator('[data-testid="recovery-key-saved-checkbox"]').check()
  await page.locator('[data-testid="recovery-key-group-input"]').fill(part)
  await page.locator('[data-testid="recovery-key-continue"]').click()
}

/** Runs in the page, after the vault is unlocked. Uses the app's own modules. */
async function writeFixture({ fixture, now }) {
  const db = await import('/src/lib/localDb.ts')
  const appSettings = await import('/src/lib/appSettings.ts')

  // The recovery key was confirmed in the UI; repeat it in case a reload interrupted it.
  await appSettings.updateAppSettings({ recoveryKeyConfirmed: true })

  if ((await db.getAllCategories()).length === 0) await db.provisionDefaultCategories()
  await db.ensureIncomeCategories()
  const byIcon = (list) => Object.fromEntries(list.map((c) => [c.icon, c.id]))
  const cat = byIcon(await db.getAllCategories())
  const inc = byIcon(await db.getAllIncomeCategories())
  const C = { Food: cat['🍔'], Transport: cat['🚌'], Rent: cat['🏠'], Coffee: cat['☕'], Entertainment: cat['🎬'] }
  const salary = inc['💼']
  for (const [k, v] of Object.entries({ ...C, Salary: salary })) {
    if (!v) throw new Error('render setup: default category missing: ' + k)
  }

  const base = new Date(now)
  const y = base.getUTCFullYear()
  const m = base.getUTCMonth()
  const at = (monthOffset, day, h) => new Date(Date.UTC(y, m + monthOffset, day, h)).toISOString()

  // [category, amount, day, hour, description]; every timestamp distinct, so order is stable.
  const thisMonth = [
    ['Rent', 12000, 1, 9, 'Rent'],
    ['Coffee', 85, 1, 8, 'Flat white'],
    ['Food', 420, 2, 18, 'Groceries'],
    ['Transport', 150, 3, 8, 'Metro card top-up'],
    ['Coffee', 95, 4, 9, 'Cappuccino'],
    ['Food', 380, 5, 19, 'Groceries'],
    ['Coffee', 110, 6, 10, 'Coffee beans'],
    ['Entertainment', 650, 7, 20, 'Cinema'],
    ['Transport', 220, 8, 22, 'Taxi'],
    ['Food', 610, 9, 13, 'Lunch with friends'],
    ['Coffee', 90, 11, 9, 'Latte'],
    ['Food', 275, 13, 18, 'Bakery'],
    ['Transport', 90, 14, 8, 'Bus tickets'],
  ]
  for (const [c, amount, day, h, description] of thisMonth) {
    await db.addExpense({ amount, currency: 'UAH', categoryId: C[c], description, createdAt: at(0, day, h) })
  }
  await db.addExpense({ amount: 45, currency: 'USD', categoryId: C.Entertainment, description: 'Streaming subscription', createdAt: at(0, 10, 12) })

  const lastMonth = [
    ['Rent', 12000, 1, 9, 'Rent'],
    ['Food', 1800, 4, 18, 'Groceries'],
    ['Transport', 700, 10, 8, 'Monthly pass'],
    ['Coffee', 400, 12, 9, 'Coffee'],
    ['Food', 900, 18, 19, 'Groceries'],
    ['Entertainment', 1200, 22, 20, 'Concert'],
  ]
  for (const [c, amount, day, h, description] of lastMonth) {
    await db.addExpense({ amount, currency: 'UAH', categoryId: C[c], description, createdAt: at(-1, day, h) })
  }

  await db.addIncome({ categoryId: salary, amount: 45000, currency: 'UAH', description: 'Salary', createdAt: at(0, 1, 7) })
  await db.addIncome({ categoryId: salary, amount: 45000, currency: 'UAH', description: 'Salary', createdAt: at(-1, 1, 7) })
  // Same month a year earlier: must not count towards this month.
  await db.addIncome({ categoryId: salary, amount: 30000, currency: 'UAH', description: 'Old salary', createdAt: at(-12, 1, 7) })

  if (fixture === 'with-budget') {
    await db.upsertBudget({ categoryId: C.Food, monthlyLimit: 5000, currency: 'UAH' }) // 1 685 spent
    await db.upsertBudget({ categoryId: C.Transport, monthlyLimit: 400, currency: 'UAH' }) // 460 spent: over
    await db.upsertBudget({ categoryId: C.Coffee, monthlyLimit: 450, currency: 'UAH' }) // 380 spent: near
  }

  // Convert the USD entry now (rates come from the context's stubbed NBU route).
  // requestConversion() queues behind any run the app's ConversionRunner already started.
  const conversion = await import('/src/lib/conversion.ts')
  await conversion.whenConversionIdle()
  await conversion.requestConversion()
  await conversion.whenConversionIdle()
}

export async function seed({ page, fixture, now }) {
  if (!FIXTURES.has(fixture)) throw new Error(`render setup: unknown fixture "${fixture}"`)
  await ensureRoutes(page)
  await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {})

  const phase = await waitForPhase(page, ['none', 'locked', 'unlocked'], 60000)
  if (phase === 'none') {
    await createVaultThroughUi(page)
  } else if (phase === 'locked') {
    // A dev-server reload interrupted an earlier attempt after the vault was written.
    await unlock({ page })
  }
  await waitForPhase(page, ['unlocked'], 60000)

  await page.evaluate(writeFixture, { fixture, now })

  // Reload so every query reads the seeded data; unlock() runs next and enters the password.
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 })
}
