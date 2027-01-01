// No CONTRACT_GAPs: ErrorReportsCard, its testids, its strings and the order of
// its calls are specified in the Interface Contract and plan section 5.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

import type * as AppSettings from '@/lib/appSettings'
import type { Lang } from '@/i18n/lang'
import { setLang } from '@/i18n/core'
import { I18nProvider } from '@/i18n/react'
import {
  getErrorReportsEnabled,
  updateAppSettings,
} from '@/lib/appSettings'
import { discardWaitingReports } from '@/lib/errorReport'
import { ErrorReportsCard } from '@/components/settings/ErrorReportsCard'

vi.mock('@/lib/localDb', () => ({ getLocalStore: vi.fn() }))
vi.mock('@/lib/appSettings', async (importOriginal) => ({
  ...(await importOriginal<typeof AppSettings>()),
  getErrorReportsEnabled: vi.fn(),
  updateAppSettings: vi.fn(),
}))
vi.mock('@/lib/errorReport', () => ({ discardWaitingReports: vi.fn() }))
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    hash,
    children,
    ...rest
  }: {
    to: string
    hash?: string
    children?: ReactNode
  }) => (
    <a href={hash ? `${to}#${hash}` : to} {...rest}>
      {children}
    </a>
  ),
}))

function renderCard(lang: Lang = 'en') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  render(
    <QueryClientProvider client={client}>
      <I18nProvider initialLang={lang}>
        <ErrorReportsCard />
      </I18nProvider>
    </QueryClientProvider>,
  )
  return { invalidate }
}

const box = () =>
  screen.getByTestId<HTMLInputElement>('settings-error-reports-switch')

async function ready(): Promise<void> {
  await waitFor(() => {
    expect(box().disabled).toBe(false)
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  setLang('en', { persist: false })
  vi.mocked(getErrorReportsEnabled).mockResolvedValue(true)
  vi.mocked(updateAppSettings).mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
  setLang('en', { persist: false })
  vi.restoreAllMocks()
})

describe('ErrorReportsCard', () => {
  it('is a switch that is on by default, with label and description', async () => {
    renderCard()
    await ready()

    expect(box().type).toBe('checkbox')
    expect(box().getAttribute('role')).toBe('switch')
    expect(box().checked).toBe(true)
    expect(box().getAttribute('aria-checked')).toBe('true')
    expect(
      screen.getByTestId('settings-error-reports-card').textContent,
    ).toContain('Send anonymous error reports')
    expect(
      screen.getByTestId('settings-error-reports-help').textContent,
    ).toBe(
      'Sends the error type, app version, page and browser family when something goes wrong. Never your data, amounts, names or account.',
    )
  })

  it('links to the error reports section of the Privacy page', () => {
    renderCard()

    const link = screen.getByTestId('settings-error-reports-link')
    expect(link.getAttribute('href')).toBe('/privacy#error-reports')
    expect(link.textContent).toBe('What a report contains')
  })

  it('is disabled while the setting loads', () => {
    vi.mocked(getErrorReportsEnabled).mockReturnValue(new Promise(() => {}))
    renderCard()

    expect(box().disabled).toBe(true)
    expect(box().checked).toBe(true)
  })

  it('shows a stored off', async () => {
    vi.mocked(getErrorReportsEnabled).mockResolvedValue(false)
    renderCard()
    await ready()

    expect(box().checked).toBe(false)
    expect(box().getAttribute('aria-checked')).toBe('false')
  })

  it('turning it off discards waiting reports, then saves', async () => {
    let stored = true
    vi.mocked(getErrorReportsEnabled).mockImplementation(() =>
      Promise.resolve(stored),
    )
    vi.mocked(updateAppSettings).mockImplementation((patch) => {
      stored = patch.errorReports ?? stored
      return Promise.resolve()
    })
    const { invalidate } = renderCard()
    await ready()

    fireEvent.click(box())

    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: ['settings', 'error-reports'],
      })
    })
    expect(updateAppSettings).toHaveBeenCalledWith({ errorReports: false })
    expect(discardWaitingReports).toHaveBeenCalledTimes(1)
    expect(
      vi.mocked(discardWaitingReports).mock.invocationCallOrder[0],
    ).toBeLessThan(vi.mocked(updateAppSettings).mock.invocationCallOrder[0])
    await ready()
    expect(box().checked).toBe(false)
  })

  it('turning it on saves true and discards nothing', async () => {
    vi.mocked(getErrorReportsEnabled).mockResolvedValue(false)
    renderCard()
    await ready()

    fireEvent.click(box())

    await waitFor(() => {
      expect(updateAppSettings).toHaveBeenCalledWith({ errorReports: true })
    })
    expect(discardWaitingReports).not.toHaveBeenCalled()
  })

  it('shows the new value and is disabled while saving', async () => {
    vi.mocked(updateAppSettings).mockReturnValue(new Promise(() => {}))
    renderCard()
    await ready()

    fireEvent.click(box())

    await waitFor(() => {
      expect(box().disabled).toBe(true)
    })
    expect(box().checked).toBe(false)
  })

  it('goes back to the stored value when the write fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const error = new Error('disk full')
    vi.mocked(updateAppSettings).mockRejectedValue(error)
    renderCard()
    await ready()

    fireEvent.click(box())

    await waitFor(() => {
      expect(log).toHaveBeenCalledWith(
        'Could not save the error reports setting:',
        error,
      )
    })
    await ready()
    expect(box().checked).toBe(true)
  })

  it('is translated to Ukrainian', async () => {
    renderCard('uk')
    await ready()

    expect(
      screen.getByTestId('settings-error-reports-card').textContent,
    ).toContain('Надсилати анонімні звіти про помилки')
    expect(
      screen.getByTestId('settings-error-reports-help').textContent,
    ).toBe(
      'Коли щось іде не так, надсилає тип помилки, версію застосунку, сторінку та сімейство браузера. Ніколи не надсилає ваші дані, суми, імена чи обліковий запис.',
    )
    expect(
      screen.getByTestId('settings-error-reports-link').textContent,
    ).toBe('Що містить звіт')
  })
})
