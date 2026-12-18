// No CONTRACT_GAPs: TransactionsSummary props, the testids transactions-summary
// / -in / -out / -net and the keys transactions.summary.* are specified in plan
// Approach section 6. With All it shows In, Out and Net separated by " · ";
// with a single type only the matching one. The pending count uses the existing
// ConversionPendingNote (conversion-pending-note).

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

import type { EntriesTotals } from '@/lib/transactionsList'
import { setLang, translate } from '@/i18n/core'
import { formatMoney, formatSignedMoney } from '@/i18n/format'
import { I18nProvider } from '@/i18n/react'
import { TransactionsSummary } from '@/components/transactions/TransactionsSummary'

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    children,
    ...rest
  }: { to: string; children?: ReactNode } & Record<string, unknown>) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}))

const TOTALS: EntriesTotals = { income: 5000, expenses: 1250.5, net: 3749.5, pending: 0 }

beforeEach(() => {
  setLang('en', { persist: false })
})

afterEach(() => {
  cleanup()
  setLang('en', { persist: false })
})

function renderSummary(
  props: Partial<{
    type: 'expense' | 'income' | undefined
    totals: EntriesTotals
    mainCurrency: 'UAH' | 'EUR' | 'USD'
    fetchExchangeRates: boolean
  }> = {},
) {
  return render(
    <TransactionsSummary
      type={props.type}
      totals={props.totals ?? TOTALS}
      mainCurrency={props.mainCurrency ?? 'UAH'}
      fetchExchangeRates={props.fetchExchangeRates ?? true}
    />,
  )
}

const text = (id: string) => screen.getByTestId(id).textContent

describe('TransactionsSummary with All', () => {
  it('shows In, Out and Net in the main currency', () => {
    renderSummary()

    expect(text('transactions-summary-in')).toBe(
      translate('en', 'transactions.summary.in', { amount: formatMoney(5000, 'UAH', 'en') }),
    )
    expect(text('transactions-summary-out')).toBe(
      translate('en', 'transactions.summary.out', { amount: formatMoney(1250.5, 'UAH', 'en') }),
    )
    expect(text('transactions-summary-net')).toBe(
      translate('en', 'transactions.summary.net', {
        amount: formatSignedMoney(3749.5, 'UAH', 'en'),
      }),
    )
  })

  it('the Net is signed: "+" when positive', () => {
    renderSummary()

    expect(text('transactions-summary-net')).toContain('+')
  })

  it('a negative Net shows the minus sign U+2212', () => {
    renderSummary({ totals: { income: 100, expenses: 700, net: -600, pending: 0 } })

    expect(text('transactions-summary-net')).toContain('−')
    expect(text('transactions-summary-net')).not.toContain('+')
    expect(text('transactions-summary-out')).toContain(formatMoney(700, 'UAH', 'en'))
  })

  it('different totals give different texts', () => {
    const { unmount } = renderSummary()
    const first = text('transactions-summary-in')
    unmount()

    renderSummary({ totals: { income: 42, expenses: 7, net: 35, pending: 0 } })

    expect(text('transactions-summary-in')).not.toBe(first)
    expect(text('transactions-summary-in')).toContain(formatMoney(42, 'UAH', 'en'))
  })

  it('separates the three figures with " · " inside one labelled root', () => {
    renderSummary()

    const root = screen.getByTestId('transactions-summary')
    expect(root.getAttribute('aria-label')).toBe(translate('en', 'transactions.summary.label'))
    expect(root.textContent).toContain(' · ')
    const order = ['transactions-summary-in', 'transactions-summary-out', 'transactions-summary-net'].map(
      (id) => screen.getByTestId(id),
    )
    for (let i = 1; i < order.length; i += 1) {
      expect(
        Boolean(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING),
      ).toBe(true)
    }
  })

  it('uses the main currency passed in', () => {
    renderSummary({ mainCurrency: 'EUR' })

    expect(text('transactions-summary-in')).toContain('EUR')
    expect(text('transactions-summary-in')).not.toContain('UAH')
  })
})

describe('TransactionsSummary with a single type', () => {
  it('Expenses shows only Out', () => {
    renderSummary({ type: 'expense' })

    expect(text('transactions-summary-out')).toContain(formatMoney(1250.5, 'UAH', 'en'))
    expect(screen.queryByTestId('transactions-summary-in')).toBeNull()
    expect(screen.queryByTestId('transactions-summary-net')).toBeNull()
  })

  it('Income shows only In', () => {
    renderSummary({ type: 'income' })

    expect(text('transactions-summary-in')).toContain(formatMoney(5000, 'UAH', 'en'))
    expect(screen.queryByTestId('transactions-summary-out')).toBeNull()
    expect(screen.queryByTestId('transactions-summary-net')).toBeNull()
  })
})

describe('TransactionsSummary pending entries', () => {
  it('shows the pending note with the count and keeps the figures', () => {
    renderSummary({ totals: { ...TOTALS, pending: 3 } })

    expect(text('conversion-pending-note')).toBe('3 entries waiting for exchange rates')
    expect(text('transactions-summary-in')).toContain(formatMoney(5000, 'UAH', 'en'))
  })

  it('a different count gives a different note', () => {
    renderSummary({ totals: { ...TOTALS, pending: 1 } })

    expect(text('conversion-pending-note')).toBe('1 entry waiting for exchange rates')
  })

  it('shows no note without pending entries', () => {
    renderSummary()

    expect(screen.queryByTestId('conversion-pending-note')).toBeNull()
  })

  it('links to Settings only while exchange rates are off', () => {
    renderSummary({ totals: { ...TOTALS, pending: 2 } })
    expect(screen.queryByTestId('conversion-pending-settings-link')).toBeNull()
    cleanup()

    renderSummary({ totals: { ...TOTALS, pending: 2 }, fetchExchangeRates: false })
    expect(screen.getByTestId('conversion-pending-settings-link')).toBeTruthy()
  })

  it('the note is shown with a single type too', () => {
    renderSummary({ type: 'income', totals: { ...TOTALS, pending: 2 } })

    expect(text('conversion-pending-note')).toBe('2 entries waiting for exchange rates')
  })
})

describe('TransactionsSummary in Ukrainian', () => {
  it('shows Ukrainian labels, грн and the signed Net', () => {
    render(
      <I18nProvider initialLang="uk">
        <TransactionsSummary
          type={undefined}
          totals={TOTALS}
          mainCurrency="UAH"
          fetchExchangeRates
        />
      </I18nProvider>,
    )

    expect(text('transactions-summary-in')).toBe(
      translate('uk', 'transactions.summary.in', { amount: formatMoney(5000, 'UAH', 'uk') }),
    )
    expect(text('transactions-summary-in')).toContain('грн')
    expect(text('transactions-summary-in')).not.toContain('In ')
    expect(text('transactions-summary-net')).toBe(
      translate('uk', 'transactions.summary.net', {
        amount: formatSignedMoney(3749.5, 'UAH', 'uk'),
      }),
    )
    expect(screen.getByTestId('transactions-summary').getAttribute('aria-label')).toMatch(
      /[Ѐ-ӿ]/,
    )
  })
})
