// No CONTRACT_GAPs.

import { describe, expect, it } from 'vitest'

import type { Lang } from '@/i18n/lang'
import { translate } from '@/i18n/core'
import { formatNumber } from '@/i18n/format'
import { en } from '@/i18n/messages/en'
import { uk } from '@/i18n/messages/uk'
import { flattenCatalog } from '@/i18n/review'
import { PBKDF2_ITERATIONS } from '@/lib/vault'

const norm = (s: string) => s.replace(/\s/g, ' ')

const EN_COPY: Array<[string, string]> = [
  ['landing.pricing.title', 'Free to use.'],
  [
    'landing.pricing.body',
    "Tracking, budgets, analytics, backups and CSV on your device are free, forever. No ads, ever, because the model doesn't depend on your data.",
  ],
  [
    'landing.pricing.syncNote',
    'Optional encrypted sync and the Family space are free during the beta and may become a paid add-on later.',
  ],
  ['landing.pricing.forever', 'forever, for the app on your device'],
  [
    'landing.features.offline.body',
    'Install it on your home screen. Log expenses on the subway or in a dead zone: everything works without a connection.',
  ],
  [
    'landing.encryption.body',
    'Your password never leaves your device. A random key encrypts your data, and only your password (through PBKDF2, 600,000 iterations) or the recovery key you save can unlock it.',
  ],
  ['landing.encryption.step2.title', 'PBKDF2 unlocks your data key'],
  ['landing.encryption.step2.body', '600k iterations, random salt'],
  ['landing.encryption.step4.body', 'Unreadable without your password or recovery key'],
  [
    'landing.privacy.bodySync',
    "You don't need an account unless you want sync. Your data lives in your browser's IndexedDB, encrypted before it's written. With sync on, our server stores only encrypted copies it can't read.",
  ],
]

describe('landing English copy', () => {
  it.each(EN_COPY)('%s', (key, text) => {
    expect(translate('en', key as Parameters<typeof translate>[1])).toBe(text)
  })

  it('keeps the price', () => {
    expect(translate('en', 'landing.pricing.price')).toBe('$0')
    expect(translate('uk', 'landing.pricing.price')).toBe('0 $')
  })

  it('keeps the original privacy intro as the fallback, in both languages', () => {
    expect(translate('en', 'landing.privacy.body')).toBe(
      "There is no account to create. Your financial data never touches any server: it lives in your browser's IndexedDB, encrypted before it's written.",
    )
    expect(translate('uk', 'landing.privacy.body')).toBe(
      'Обліковий запис не потрібен. Ваші фінансові дані не потрапляють на жоден сервер: вони зберігаються в IndexedDB вашого браузера й шифруються до запису.',
    )
  })

  it.each([
    ['landing.pricing.forever', 'назавжди'],
    ['landing.encryption.step2.title', 'PBKDF2 виводить ключ шифрування'],
    ['landing.encryption.step4.body', 'Без вашого пароля їх не прочитати'],
  ] as const)('Ukrainian %s no longer has its old wording', (key, oldText) => {
    expect(translate('uk', key)).not.toBe(oldText)
  })
})

const FORBIDDEN = [
  'No asterisk',
  'no premium tier',
  'feature gating',
  'syncs nothing',
  '200,000',
  '200k',
  'device-scoped',
  'Без зірочок',
  'преміум-тарифу',
  'обмежень функцій',
  'нічого не синхронізується',
  '200 000',
  '200 тис.',
  'прив’язан',
]

describe('landing guard: old claims stay gone', () => {
  it.each([
    ['en', en.landing],
    ['uk', uk.landing],
  ] as Array<[string, object]>)('%s catalog has none of the forbidden phrases', (_lang, landing) => {
    const hits: Array<string> = []
    for (const [key, text] of flattenCatalog(landing)) {
      for (const phrase of FORBIDDEN) {
        if (norm(text).includes(norm(phrase))) hits.push(`${key}: ${phrase}`)
      }
    }
    expect(hits).toEqual([])
  })
})

describe('PBKDF2 iteration count in the encryption copy', () => {
  it.each(['en', 'uk'] as Array<Lang>)('%s body has the formatted count', (lang) => {
    const formatted = formatNumber(PBKDF2_ITERATIONS, undefined, lang)
    expect(norm(translate(lang, 'landing.encryption.body'))).toContain(norm(formatted))
  })

  it('step2 body has the short count in each language', () => {
    expect(translate('en', 'landing.encryption.step2.body')).toContain(
      `${PBKDF2_ITERATIONS / 1000}k`,
    )
    expect(translate('uk', 'landing.encryption.step2.body')).toContain(
      `${PBKDF2_ITERATIONS / 1000} тис.`,
    )
  })
})

describe('new Ukrainian keys', () => {
  it.each(['landing.pricing.syncNote', 'landing.privacy.bodySync'] as const)(
    '%s is translated',
    (key) => {
      const ukText = translate('uk', key)
      expect(ukText).not.toBe(translate('en', key))
      expect(ukText).toMatch(/[А-Яа-яІіЇїЄєҐґ]/)
    },
  )
})
