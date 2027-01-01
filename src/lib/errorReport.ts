// Anonymous error reports: the only module that talks to report_client_errors
// (supabase/migrations/20270101000000_client_errors.sql, docs/db.md §10).
//
// A report holds only the fields of ErrorReport. Never add an error message, a
// cause, a URL, a storage key or anything else that could carry user data; the
// server drops items with other fields or values.
//
// queryClient, the sync engine and the conversion engine import this module, so
// it must not import the modules that open IndexedDB at import (app settings,
// backup, local db). The switch is read through a dynamic import, again for
// every report and every send, so a change in another tab is followed.
// Nothing happens at import time.

import { getLang } from '../i18n/core'
import { APP_VERSION } from './appVersion'
import { isDecryptError } from './dataErrors'
import {
  ENABLE_ACCOUNTS,
  ENABLE_PASSKEY_UNLOCK,
  ENABLE_SPACES,
  ENABLE_SYNC,
} from './featureFlags'
import type { Lang } from '../i18n/lang'

export type ErrorReportSource =
  | 'query'
  | 'mutation'
  | 'sync'
  | 'family'
  | 'conversion'
  | 'boundary'
  | 'window'
  | 'promise'
  | 'service-worker'

export interface ErrorReport {
  source: ErrorReportSource
  name: string
  code: string | null
  route: string | null
  app_version: string
  build: string
  online: boolean
  standalone: boolean
  lang: Lang
  browser: 'chrome' | 'safari' | 'firefox' | 'edge' | 'samsung' | 'other'
  os: 'ios' | 'android' | 'macos' | 'windows' | 'linux' | 'other'
  flags: Array<'accounts' | 'sync' | 'spaces' | 'passkey'>
  frames: Array<string>
}

const BATCH_DELAY_MS = 2000
// The server reads at most 20 items per call, so one batch always fits.
const MAX_REPORTS_PER_LOAD = 20
const MAX_FRAMES = 5

// The same patterns as in the SQL function.
const NAME_RE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/
const CODE_RE = /^[A-Za-z0-9_:.-]{1,64}$/
const ROUTE_RE = /^\/[A-Za-z0-9/_$.-]{0,80}$/

// ── What is expected ─────────────────────────────────────────────────────────

const EXPECTED_NAMES: ReadonlySet<unknown> = new Set([
  'AbortError',
  'NotAllowedError',
  'RateUnavailableError',
  'SpaceReadOnlyError',
  'ZodError',
  '$ZodError',
])

const EXPECTED_CODES: ReadonlyMap<unknown, ReadonlyArray<unknown>> = new Map([
  [
    'VaultError',
    [
      'incorrect-password',
      'incorrect-recovery-key',
      'throttled',
      'passkey-cancelled',
    ],
  ],
  ['BackupError', ['wrong-secret', 'invalid-file']],
  ['CloudError', ['network']],
  ['MainCurrencyChangeError', ['offline', 'rates-off']],
  ['AppError', ['validation']],
])

type ErrorFields = { name?: unknown; code?: unknown; stack?: unknown }

function fieldsOf(error: unknown): ErrorFields {
  return typeof error === 'object' && error !== null ? error : {}
}

// Errors that are part of normal use (a wrong password, no network, invalid
// input) and are never reported. Recognised by name + code, like
// i18n/errors.ts, so the modules that define them are not imported.
export function isExpectedError(error: unknown): boolean {
  if (!navigator.onLine) return true
  const { name, code } = fieldsOf(error)
  if (EXPECTED_NAMES.has(name)) return true
  return EXPECTED_CODES.get(name)?.includes(code) ?? false
}

// ── Building a report ────────────────────────────────────────────────────────

export function browserFamily(userAgent: string): ErrorReport['browser'] {
  if (/SamsungBrowser\//.test(userAgent)) return 'samsung'
  if (/Edg(?:A|iOS)?\//.test(userAgent)) return 'edge'
  if (/OPR\//.test(userAgent)) return 'other'
  if (/(?:Firefox|FxiOS)\//.test(userAgent)) return 'firefox'
  if (/(?:Chrome|Chromium|CriOS)\//.test(userAgent)) return 'chrome'
  if (/Safari\//.test(userAgent)) return 'safari'
  // An iOS home-screen app has no "Safari/" in its user agent.
  if (/iPhone|iPad|iPod/.test(userAgent) && /AppleWebKit/.test(userAgent)) {
    return 'safari'
  }
  return 'other'
}

export function osFamily(userAgent: string): ErrorReport['os'] {
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'ios'
  if (/Android/.test(userAgent)) return 'android'
  if (/Windows/.test(userAgent)) return 'windows'
  if (/Macintosh/.test(userAgent)) return 'macos'
  if (/Linux|CrOS/.test(userAgent)) return 'linux'
  return 'other'
}

const KEY_CATEGORIES: ReadonlySet<string> = new Set([
  'categories',
  'incomeCategories',
  'income',
  'budgets',
  'recurring',
  'syncedSettings',
  'identity',
  'spaceKeys',
  'spaceInfo',
  'memberProfiles',
])

// What kind of record a storage key holds, without its month or space id.
export function storageKeyCategory(key: string): string {
  const baseKey = key.replace(/^space:[^:]+:/, '')
  if (/^expenses_\d{4}_\d{2}$/.test(baseKey)) return 'expenses_chunk'
  return KEY_CATEGORIES.has(baseKey) ? baseKey : 'other'
}

function matching(value: unknown, pattern: RegExp): string | null {
  return typeof value === 'string' && pattern.test(value) ? value : null
}

// One complete stack line: "at fn (URL:l:c)", "at URL:l:c" and
// "at async fn (URL:l:c)" in Chrome, "fn@URL:l:c" and "URL:l:c" in Safari and
// Firefox.
const FRAME_RE =
  /^\s*(?:at (?:.*\(|async )?|[^@]*@)?(https?:\/\/[^\s()]+):(\d{1,7}):(\d{1,7})\)?$/
const ASSET_RE = /^\/(assets\/[A-Za-z0-9_.-]{1,100}\.js)$/

// Not URL.canParse: older Safari versions don't have it.
function parseUrl(value: string): URL | null {
  try {
    return new URL(value)
  } catch {
    return null
  }
}

// Positions in this app's own build files; every other line (also the error
// message, which Chrome puts first) is ignored.
function framesOf(stack: unknown): Array<string> {
  const frames: Array<string> = []
  if (typeof stack !== 'string') return frames
  for (const line of stack.split('\n')) {
    const match = FRAME_RE.exec(line)
    const url = match && parseUrl(match[1])
    if (!url || url.origin !== window.location.origin) continue
    const asset = ASSET_RE.exec(url.pathname)
    if (!asset) continue
    frames.push(`${asset[1]}:${match[2]}:${match[3]}`)
    if (frames.length === MAX_FRAMES) break
  }
  return frames
}

function isStandalone(): boolean {
  if ((navigator as { standalone?: unknown }).standalone === true) return true
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches
  )
}

function enabledFlags(): ErrorReport['flags'] {
  const flags: ErrorReport['flags'] = []
  if (ENABLE_ACCOUNTS) flags.push('accounts')
  if (ENABLE_SYNC) flags.push('sync')
  if (ENABLE_SPACES) flags.push('spaces')
  if (ENABLE_PASSKEY_UNLOCK) flags.push('passkey')
  return flags
}

// The only place a report is built. Never reads the message or the cause.
export function buildReport(
  error: unknown,
  source: ErrorReportSource,
  context?: { route?: string },
): ErrorReport {
  const { name, code, stack } = fieldsOf(error)
  const userAgent = navigator.userAgent
  return {
    source,
    name: matching(name, NAME_RE) ?? 'Error',
    code: isDecryptError(error)
      ? storageKeyCategory(error.storageKey)
      : matching(code, CODE_RE),
    route: matching(context?.route, ROUTE_RE),
    app_version: APP_VERSION,
    build: typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'dev',
    online: navigator.onLine,
    standalone: isStandalone(),
    lang: getLang(),
    browser: browserFamily(userAgent),
    os: osFamily(userAgent),
    flags: enabledFlags(),
    frames: framesOf(stack),
  }
}

// ── Sending ──────────────────────────────────────────────────────────────────

interface WaitingReport {
  report: ErrorReport
  fingerprint: string
}

let waiting: Array<WaitingReport> = []
// Fingerprints whose send time was reached with reporting on.
const counted = new Set<string>()
let timer: ReturnType<typeof setTimeout> | null = null
let readRoute: () => string | null = () => null

// The router's current route pattern (routeId), set by getRouter().
export function setErrorReportRoute(read: () => string | null): void {
  readRoute = read
}

function currentRoute(): string | undefined {
  try {
    return readRoute() ?? undefined
  } catch {
    return undefined
  }
}

// Where to send, or null when reporting is not possible in this environment.
function endpoint(): { url: string; apikey: string } | null {
  if (typeof window === 'undefined') return null
  if (import.meta.env.MODE === 'test') return null
  if (
    import.meta.env.DEV &&
    import.meta.env.VITE_ERROR_REPORTS_DEV !== 'true'
  ) {
    return null
  }
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const apikey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  return url && apikey ? { url, apikey } : null
}

// The stored switch; a setting that can't be read counts as off.
async function isSwitchedOn(): Promise<boolean> {
  try {
    const { getErrorReportsEnabled } = await import('./appSettings')
    return await getErrorReportsEnabled()
  } catch {
    return false
  }
}

function stopTimer(): void {
  if (timer !== null) clearTimeout(timer)
  timer = null
}

async function dropIfSwitchedOff(entry: WaitingReport): Promise<void> {
  if (await isSwitchedOn()) return
  const index = waiting.indexOf(entry)
  if (index === -1) return
  waiting.splice(index, 1)
  if (waiting.length === 0) stopTimer()
}

async function flush(): Promise<void> {
  timer = null
  const on = await isSwitchedOn()
  // Taken after the wait, so discardWaitingReports() also works during it.
  const entries = waiting
  waiting = []
  stopTimer()
  if (!on || entries.length === 0) return
  for (const entry of entries) counted.add(entry.fingerprint)
  const target = endpoint()
  if (!target || !navigator.onLine) return
  try {
    // No Authorization header: reports are anonymous even when signed in.
    await fetch(`${target.url}/rest/v1/rpc/report_client_errors`, {
      method: 'POST',
      keepalive: true,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { apikey: target.apikey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ batch: entries.map((entry) => entry.report) }),
    })
  } catch {
    // No retry and no log: the reporter never reports its own errors.
  }
}

// Queues an anonymous report of an unexpected error. Never throws and never
// makes the caller wait.
export function reportError(
  error: unknown,
  source: ErrorReportSource,
  context?: { route?: string },
): void {
  try {
    if (endpoint() === null || isExpectedError(error)) return
    const route = context?.route ?? currentRoute()
    const report = buildReport(error, source, { route })
    const fingerprint = [
      report.source,
      report.name,
      report.code,
      report.route,
      report.frames[0] ?? '',
    ].join('|')
    if (
      counted.has(fingerprint) ||
      waiting.some((entry) => entry.fingerprint === fingerprint) ||
      counted.size + waiting.length >= MAX_REPORTS_PER_LOAD
    ) {
      return
    }
    const entry = { report, fingerprint }
    waiting.push(entry)
    timer ??= setTimeout(() => void flush(), BATCH_DELAY_MS)
    void dropIfSwitchedOff(entry)
  } catch {
    // Reporting must never break the code that failed.
  }
}

// Called when the switch is turned off. Discarded reports don't count toward
// the limits.
export function discardWaitingReports(): void {
  waiting = []
  stopTimer()
}

// ── Window events ────────────────────────────────────────────────────────────

export function startErrorListeners(): () => void {
  const onError = (event: ErrorEvent) => {
    const error: unknown = event.error
    // Without an error object: a resource that failed to load, or a
    // cross-origin "Script error.".
    if (typeof error === 'object' && error !== null) reportError(error, 'window')
  }
  const onRejection = (event: PromiseRejectionEvent) => {
    reportError(event.reason, 'promise')
  }
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  return () => {
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
  }
}
