// No CONTRACT_GAPs: buildReport, isExpectedError, the user agent mappers,
// storageKeyCategory and setErrorReportRoute are specified in the Interface
// Contract (module: errorReport) and PRD criteria 9-12.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import { setLang } from '@/i18n/core'
import { AppError } from '@/lib/appErrors'
import { APP_VERSION } from '@/lib/appVersion'
import { BackupError } from '@/lib/backup'
import { CloudError } from '@/lib/cloud/rpc'
import { MainCurrencyChangeError } from '@/lib/conversion'
import { DecryptError } from '@/lib/dataErrors'
import {
  browserFamily,
  buildReport,
  isExpectedError,
  osFamily,
  setErrorReportRoute,
  storageKeyCategory,
} from '@/lib/errorReport'
import { RateUnavailableError } from '@/lib/rates/types'
import { SpaceReadOnlyError } from '@/lib/spaces/types'
import { VaultError } from '@/lib/vault'

const flags = vi.hoisted(() => ({
  accounts: false,
  sync: false,
  spaces: false,
  passkey: false,
}))

vi.mock('@/lib/featureFlags', () => ({
  get ENABLE_ACCOUNTS() {
    return flags.accounts
  },
  get ENABLE_SYNC() {
    return flags.sync
  },
  get ENABLE_SPACES() {
    return flags.spaces
  },
  get ENABLE_PASSKEY_UNLOCK() {
    return flags.passkey
  },
}))

vi.mock('idb-keyval', () => ({
  createStore: () => 'mock-store',
  get: () => Promise.resolve(undefined),
  set: () => Promise.resolve(),
}))

const ORIGIN = window.location.origin
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'
const SAFARI_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'

function withStack(stack: string, name = 'TypeError'): Error {
  const err = new Error('boom')
  err.name = name
  err.stack = stack
  return err
}

beforeEach(() => {
  Object.assign(flags, {
    accounts: false,
    sync: false,
    spaces: false,
    passkey: false,
  })
})

afterEach(() => {
  setErrorReportRoute(() => null)
  setLang('en', { persist: false })
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'standalone')
  window.history.pushState({}, '', '/')
})

describe('buildReport shape', () => {
  it('returns exactly the allowed keys', () => {
    const report = buildReport(new TypeError('x'), 'query', {
      route: '/transactions',
    })

    expect(Object.keys(report).sort()).toEqual(
      [
        'app_version',
        'browser',
        'build',
        'code',
        'flags',
        'frames',
        'lang',
        'name',
        'online',
        'os',
        'route',
        'source',
        'standalone',
      ].sort(),
    )
    expect(report.source).toBe('query')
    expect(report.name).toBe('TypeError')
    expect(report.app_version).toBe(APP_VERSION)
    expect(APP_VERSION).toBe('1.0.0')
  })

  it('takes the source it is given', () => {
    expect(buildReport(new Error('x'), 'family').source).toBe('family')
    expect(buildReport(new Error('x'), 'window').source).toBe('window')
  })

  it.each<[string, unknown, string]>([
    ['a custom name', withStack('', 'Quota_Error2'), 'Quota_Error2'],
    ['a name with spaces', withStack('', 'My Error!'), 'Error'],
    ['a 41 character name', withStack('', 'N'.repeat(41)), 'Error'],
    ['a plain object', { name: 'Weird' }, 'Weird'],
    ['a string', 'secret-123', 'Error'],
    ['a number', 42, 'Error'],
    ['null', null, 'Error'],
    ['undefined', undefined, 'Error'],
  ])('names %s', (_label, error, expected) => {
    expect(buildReport(error, 'promise').name).toBe(expected)
  })

  it.each<[unknown, string | null]>([
    ['quota_exceeded', 'quota_exceeded'],
    ['MINIMA:v1.2-x', 'MINIMA:v1.2-x'],
    ['c'.repeat(64), 'c'.repeat(64)],
    ['c'.repeat(65), null],
    ['has space', null],
    ['a@b.com', null],
    ['', null],
    [42, null],
  ])('keeps code %s only when it matches the pattern', (code, expected) => {
    const err = Object.assign(new Error('x'), { code })

    expect(buildReport(err, 'query').code).toBe(expected)
  })

  it('has a null code without one', () => {
    expect(buildReport(new Error('x'), 'query').code).toBeNull()
  })

  it('build is dev without __BUILD_ID__ and the injected id with it', () => {
    expect(buildReport(new Error('x'), 'query').build).toBe('dev')
    vi.stubGlobal('__BUILD_ID__', 'abc1234')
    expect(buildReport(new Error('x'), 'query').build).toBe('abc1234')
  })

  it('reports online, language and user agent families', () => {
    const ua = vi.spyOn(navigator, 'userAgent', 'get')
    const online = vi.spyOn(navigator, 'onLine', 'get')
    ua.mockReturnValue(CHROME_ANDROID)
    online.mockReturnValue(true)

    expect(buildReport(new Error('x'), 'query')).toMatchObject({
      online: true,
      lang: 'en',
      browser: 'chrome',
      os: 'android',
    })

    ua.mockReturnValue(SAFARI_MAC)
    online.mockReturnValue(false)
    setLang('uk', { persist: false })

    expect(buildReport(new Error('x'), 'query')).toMatchObject({
      online: false,
      lang: 'uk',
      browser: 'safari',
      os: 'macos',
    })
  })

  it('standalone comes from display-mode or navigator.standalone', () => {
    const media = (matching: string) => (query: string) => ({
      matches: query === matching,
    })
    vi.stubGlobal('matchMedia', media('none'))
    expect(buildReport(new Error('x'), 'query').standalone).toBe(false)

    vi.stubGlobal('matchMedia', media('(display-mode: standalone)'))
    expect(buildReport(new Error('x'), 'query').standalone).toBe(true)

    vi.stubGlobal('matchMedia', undefined)
    expect(buildReport(new Error('x'), 'query').standalone).toBe(false)

    Object.defineProperty(navigator, 'standalone', {
      configurable: true,
      value: true,
    })
    expect(buildReport(new Error('x'), 'query').standalone).toBe(true)
  })

  it('lists the enabled flags in a fixed order', () => {
    expect(buildReport(new Error('x'), 'query').flags).toEqual([])

    flags.passkey = true
    flags.accounts = true
    expect(buildReport(new Error('x'), 'query').flags).toEqual([
      'accounts',
      'passkey',
    ])

    flags.accounts = false
    flags.sync = true
    flags.spaces = true
    expect(buildReport(new Error('x'), 'query').flags).toEqual([
      'sync',
      'spaces',
      'passkey',
    ])
  })
})

describe('buildReport route', () => {
  it('takes the route only from context, never from the URL or the router', () => {
    window.history.pushState({}, '', '/analytics?q=secret-123#hash')
    setErrorReportRoute(() => '/settings')

    expect(buildReport(new Error('x'), 'query').route).toBeNull()
    expect(
      buildReport(new Error('x'), 'query', { route: '/transactions' }).route,
    ).toBe('/transactions')
  })

  it.each([
    '/transactions?q=1',
    '/privacy#error-reports',
    '__root__',
    'https://app.example/transactions',
    `/${'r'.repeat(81)}`,
  ])('drops the route %s', (route) => {
    expect(buildReport(new Error('x'), 'query', { route }).route).toBeNull()
  })
})

describe('buildReport frames', () => {
  const frames = (stack: string) =>
    buildReport(withStack(stack), 'query').frames

  it('reads Chrome frames and strips origin, query and function name', () => {
    const stack = [
      'TypeError: boom',
      `    at secretFunction (${ORIGIN}/assets/index-AbC_1.js?v=1:10:5)`,
      `    at ${ORIGIN}/assets/vendor.js:20:7`,
      `    at async load (${ORIGIN}/assets/route.chunk.js:3:9)`,
    ].join('\n')

    expect(frames(stack)).toEqual([
      'assets/index-AbC_1.js:10:5',
      'assets/vendor.js:20:7',
      'assets/route.chunk.js:3:9',
    ])
  })

  it('reads Safari and Firefox frames', () => {
    const stack = [
      `handle@${ORIGIN}/assets/a.js:1:2`,
      `@${ORIGIN}/assets/b.js:3:4`,
      `${ORIGIN}/assets/c.js:5:6`,
    ].join('\n')

    expect(frames(stack)).toEqual([
      'assets/a.js:1:2',
      'assets/b.js:3:4',
      'assets/c.js:5:6',
    ])
  })

  it('drops external URLs, extensions and everything outside /assets/*.js', () => {
    const stack = [
      'TypeError: boom',
      '    at f (https://evil.example.com/assets/x.js:1:1)',
      '    at f (chrome-extension://abcdef/assets/x.js:1:1)',
      `    at f (${ORIGIN}/sw.js:1:1)`,
      `    at f (${ORIGIN}/assets/style.css:1:1)`,
      `    at f (${ORIGIN}/assets/nested/x.js:1:1)`,
      `    at f (${ORIGIN}/src/lib/x.js:1:1)`,
      '    at <anonymous>',
      `    at f (${ORIGIN}/assets/kept.js:8:9)`,
    ].join('\n')

    expect(frames(stack)).toEqual(['assets/kept.js:8:9'])
  })

  it('keeps the first five usable frames', () => {
    const stack = Array.from(
      { length: 8 },
      (_, i) => `    at f (${ORIGIN}/assets/f${i}.js:${i + 1}:1)`,
    ).join('\n')

    expect(frames(stack)).toEqual([
      'assets/f0.js:1:1',
      'assets/f1.js:2:1',
      'assets/f2.js:3:1',
      'assets/f3.js:4:1',
      'assets/f4.js:5:1',
    ])
  })

  it('is empty without a stack', () => {
    const err = new Error('x')
    err.stack = undefined

    expect(buildReport(err, 'query').frames).toEqual([])
    expect(buildReport('text', 'query').frames).toEqual([])
  })
})

describe('buildReport privacy', () => {
  const SECRETS = ['secret-123', 'jane.doe@example.com', '48213.75']

  it('never puts message, cause or stack text in the body', () => {
    const text = SECRETS.join(' ')
    const err = new Error(`Could not save ${text}`, {
      cause: new Error(text),
    })
    err.stack = [
      `Error: Could not save ${text}`,
      `    at secret123 (${ORIGIN}/assets/app.js?email=jane.doe@example.com&a=48213.75:1:2)`,
      '    at https://evil.example.com/secret-123/48213.75.js:1:2',
      `    at ${text}`,
    ].join('\n')

    const report = buildReport(err, 'mutation', { route: '/transactions' })
    const body = JSON.stringify({ batch: [report] })

    for (const secret of SECRETS) expect(body).not.toContain(secret)
    expect(body).not.toContain('secret123')
    expect(body).not.toContain('evil')
    expect(report.frames).toEqual(['assets/app.js:1:2'])
  })

  it('never reads message or cause', () => {
    const err = new TypeError()
    for (const key of ['message', 'cause']) {
      Object.defineProperty(err, key, {
        get() {
          throw new Error(`read ${key}`)
        },
      })
    }
    err.stack = ''

    expect(buildReport(err, 'query').name).toBe('TypeError')
  })

  it('a DecryptError sends only the storage key category', () => {
    const report = buildReport(new DecryptError('expenses_2031_07'), 'query')

    expect(report.code).toBe('expenses_chunk')
    expect(JSON.stringify(report)).not.toContain('2031')
    expect(buildReport(new DecryptError('categories'), 'query').code).toBe(
      'categories',
    )
  })
})

describe('storageKeyCategory', () => {
  const SPACE = 'a1b2c3d4-0000-4000-8000-0000000000a1'

  it.each([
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
  ])('keeps %s, also for a Family key', (key) => {
    expect(storageKeyCategory(key)).toBe(key)
    expect(storageKeyCategory(`space:${SPACE}:${key}`)).toBe(key)
  })

  it('collapses month chunks', () => {
    expect(storageKeyCategory('expenses_2026_03')).toBe('expenses_chunk')
    expect(storageKeyCategory('expenses_1999_12')).toBe('expenses_chunk')
    expect(storageKeyCategory(`space:${SPACE}:expenses_2026_03`)).toBe(
      'expenses_chunk',
    )
  })

  it.each([
    'quarantine:income:2026-03-01T00:00:00.000Z',
    'meta:settings',
    'expenses_2026',
    'jane.doe@example.com',
    `space:${SPACE}:secret-123`,
    '',
  ])('gives other for %s', (key) => {
    expect(storageKeyCategory(key)).toBe('other')
  })
})

describe('user agent families', () => {
  const IPHONE =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'

  it.each<[string, string, string]>([
    [CHROME_ANDROID, 'chrome', 'android'],
    [SAFARI_MAC, 'safari', 'macos'],
    [`${IPHONE} Version/18.0 Mobile/15E148 Safari/604.1`, 'safari', 'ios'],
    [`${IPHONE} Mobile/15E148`, 'safari', 'ios'],
    [`${IPHONE} CriOS/140.0 Mobile/15E148 Safari/604.1`, 'chrome', 'ios'],
    [`${IPHONE} FxiOS/140.0 Mobile/15E148 Safari/605.1.15`, 'firefox', 'ios'],
    [`${IPHONE} EdgiOS/140.0 Mobile/15E148 Safari/605.1.15`, 'edge', 'ios'],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0',
      'edge',
      'windows',
    ],
    [
      'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
      'firefox',
      'linux',
    ],
    [
      'Mozilla/5.0 (Linux; Android 13; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0 Mobile Safari/537.36',
      'samsung',
      'android',
    ],
    [
      'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 OPR/120.0',
      'other',
      'windows',
    ],
    ['curl/8.0', 'other', 'other'],
    ['', 'other', 'other'],
  ])('maps %s', (ua, browser, os) => {
    expect(browserFamily(ua)).toBe(browser)
    expect(osFamily(ua)).toBe(os)
  })
})

describe('isExpectedError', () => {
  function named(name: string): Error {
    return Object.assign(new Error('x'), { name })
  }
  const zodError = z.object({ a: z.string() }).safeParse(1).error

  it.each<[string, unknown]>([
    ['incorrect-password', new VaultError('incorrect-password', 'x')],
    ['incorrect-recovery-key', new VaultError('incorrect-recovery-key', 'x')],
    ['throttled', new VaultError('throttled', 'x', 1000)],
    ['passkey-cancelled', new VaultError('passkey-cancelled', 'x')],
    ['wrong-secret', new BackupError('wrong-secret', 'x')],
    ['invalid-file', new BackupError('invalid-file', 'x')],
    ['a network CloudError', new CloudError('network')],
    ['RateUnavailableError', new RateUnavailableError('x')],
    ['MainCurrencyChange offline', new MainCurrencyChangeError('offline')],
    ['MainCurrencyChange rates-off', new MainCurrencyChangeError('rates-off')],
    ['SpaceReadOnlyError', new SpaceReadOnlyError('s1')],
    ['a ZodError', zodError],
    ['a zod core error', named('$ZodError')],
    ['a validation AppError', new AppError('validation', 'x')],
    ['AbortError', new DOMException('x', 'AbortError')],
    ['NotAllowedError', named('NotAllowedError')],
  ])('%s is expected', (_label, error) => {
    expect(isExpectedError(error)).toBe(true)
  })

  it.each<[string, unknown]>([
    ['a plain Error', new Error('x')],
    ['a DecryptError', new DecryptError('income')],
    ['a damaged VaultError', new VaultError('damaged', 'x')],
    ['an unsupported-version BackupError', new BackupError('unsupported-version', 'x')],
    ['an unknown CloudError', new CloudError('unknown')],
    ['a quota CloudError', new CloudError('quota_exceeded')],
    ['rates-unavailable', new MainCurrencyChangeError('rates-unavailable')],
    ['another AppError', new AppError('category-exists', 'x')],
    ['an Error with code network', Object.assign(new Error('x'), { code: 'network' })],
    ['a string', 'boom'],
    ['undefined', undefined],
  ])('%s is reported', (_label, error) => {
    expect(isExpectedError(error)).toBe(false)
  })

  it('everything is expected while offline', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

    expect(isExpectedError(new Error('x'))).toBe(true)
    expect(isExpectedError(new DecryptError('income'))).toBe(true)
  })
})
