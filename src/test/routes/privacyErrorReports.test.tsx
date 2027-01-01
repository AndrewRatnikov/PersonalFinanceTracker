// No CONTRACT_GAPs: the section id `error-reports`, its position, its full text
// in both languages, the `local` and `processors` changes and the new date are
// specified in plan section 6. The page is rendered as legal.test.tsx does it.

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type * as ReactRouter from '@tanstack/react-router'

import type { Lang } from '@/i18n/lang'
import { setLang } from '@/i18n/core'
import { I18nProvider } from '@/i18n/react'
import { legalEn } from '@/content/legal/en'
import { legalUk } from '@/content/legal/uk'
import { LEGAL_LAST_UPDATED } from '@/lib/legal'
import { Route as PrivacyRoute } from '@/routes/privacy'

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactRouter>()),
  Link: ({ to, children }: { to: string; children?: ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}))

const TEXT = {
  en: {
    heading: 'Anonymous error reports',
    paragraphs: [
      'When something goes wrong, the app sends a small anonymous error report, so that we can find and fix the problem. You can turn this off in Settings → Data → Send anonymous error reports.',
      'A report never contains your data, amounts, names, account or the text of the error message. Nothing in it identifies you or your account, and it is sent without your sign-in, even when you are signed in.',
      'Reports are kept for 30 days in our Supabase database; older ones are removed when a later report arrives. As with any request, the technical logs described under Server logs apply.',
      'A report contains only:',
    ],
    bullets: [
      'the type and code of the error, and the part of the app where it happened;',
      'the page pattern, for example /transactions, never the full address;',
      "positions in the app's code (file, line and column);",
      'the app version and build, and the time the report arrived;',
      'whether you were online and whether the app was installed;',
      'the interface language, and the browser and operating system family;',
      'which optional features are enabled in the app (accounts, sync, Family, passkey).',
    ],
    local: [
      "Without an account, your expenses, income, categories and budgets stay in your browser's storage on your device, encrypted with your password. Apart from anonymous error reports (which you can turn off), nothing is sent to our servers.",
      'For exchange rates, the app sends only a date to the National Bank of Ukraine (NBU), without cookies or any information about you or your data.',
    ],
    supabase:
      'Supabase: accounts, sign-in, the database for sync and anonymous error reports;',
    oldLocal: 'Nothing is sent to our servers.',
    oldRates: 'The only request the app makes',
  },
  uk: {
    heading: 'Анонімні звіти про помилки',
    paragraphs: [
      'Коли щось іде не так, застосунок надсилає невеликий анонімний звіт про помилку, щоб ми могли знайти й виправити проблему. Це можна вимкнути: Налаштування → Дані → Надсилати анонімні звіти про помилки.',
      'Звіт ніколи не містить ваших даних, сум, імен, облікового запису чи тексту помилки. Ніщо в ньому не вказує на вас або ваш обліковий запис, і він надсилається без даних вашого входу, навіть якщо ви ввійшли.',
      'Звіти зберігаються 30 днів у нашій базі даних Supabase; старіші видаляються, коли надходить наступний звіт. Як і для будь-якого запиту, ведуться технічні журнали, описані в розділі «Журнали серверів».',
      'Звіт містить лише:',
    ],
    bullets: [
      'тип і код помилки та частину застосунку, де вона сталася;',
      'шаблон сторінки, наприклад /transactions, але ніколи не повну адресу;',
      'позиції в коді застосунку (файл, рядок і стовпець);',
      'версію та збірку застосунку і час надходження звіту;',
      'чи були ви онлайн і чи встановлено застосунок;',
      'мову інтерфейсу, сімейство браузера та операційної системи;',
      'які додаткові функції ввімкнено в застосунку (облікові записи, синхронізація, Сім’я, passkey).',
    ],
    local: [
      'Без облікового запису ваші витрати, доходи, категорії та бюджети залишаються у сховищі браузера на вашому пристрої, зашифровані вашим паролем. Крім анонімних звітів про помилки (їх можна вимкнути), на наші сервери нічого не надсилається.',
      'Щоб отримати курси валют, застосунок надсилає до Національного банку України (НБУ) лише дату, без cookie-файлів і без жодних відомостей про вас чи ваші дані.',
    ],
    supabase:
      'Supabase: облікові записи, вхід, база даних для синхронізації та анонімні звіти про помилки;',
    oldLocal: 'На наші сервери нічого не надсилається.',
    oldRates: 'Єдиний запит, який робить застосунок',
  },
} as const

const DOCS = { en: legalEn, uk: legalUk }
const LANGS: Array<Lang> = ['en', 'uk']

function renderPage(lang: Lang): void {
  const Page = PrivacyRoute.options.component
  if (!Page) throw new Error('privacy route has no component')
  render(
    <I18nProvider initialLang={lang}>
      <Page />
    </I18nProvider>,
  )
}

function domSection(id: string): Element {
  const found = screen.getByTestId('legal-body').querySelector(`section#${id}`)
  if (!found) throw new Error(`no section ${id}`)
  return found
}

const texts = (root: Element, selector: string) =>
  Array.from(root.querySelectorAll(selector)).map((el) => el.textContent)

afterEach(() => {
  cleanup()
  setLang('en', { persist: false })
})

describe.each(LANGS)('/privacy in %s', (lang) => {
  const expected = TEXT[lang]

  it('renders the error reports section with its full text', () => {
    renderPage(lang)

    const section = domSection('error-reports')
    expect(texts(section, 'h2')).toEqual([expected.heading])
    expect(texts(section, 'p')).toEqual(expected.paragraphs)
    expect(texts(section, 'li')).toEqual(expected.bullets)
  })

  it('puts it right before the server logs section', () => {
    const ids = DOCS[lang].privacy.sections.map((s) => s.id)

    expect(ids[ids.indexOf('logs') - 1]).toBe('error-reports')
    expect(ids.filter((id) => id === 'error-reports')).toHaveLength(1)
  })

  it('no longer says nothing is sent', () => {
    renderPage(lang)

    expect(texts(domSection('local'), 'p')).toEqual(expected.local)
    const body = screen.getByTestId('legal-body').textContent
    expect(body).not.toContain(expected.oldLocal)
    expect(body).not.toContain(expected.oldRates)
  })

  it('mentions error reports in the Supabase processor line', () => {
    renderPage(lang)

    expect(texts(domSection('processors'), 'li')[0]).toBe(expected.supabase)
  })
})

describe('Last updated', () => {
  it('is 2026-12-31 for both documents in both languages', () => {
    expect(LEGAL_LAST_UPDATED).toBe('2026-12-31')
    for (const doc of [legalEn, legalUk]) {
      expect(doc.privacy.lastUpdated).toBe('2026-12-31')
      expect(doc.terms.lastUpdated).toBe('2026-12-31')
    }
  })
})
