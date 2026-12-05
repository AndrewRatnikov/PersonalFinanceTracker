// No CONTRACT_GAPs: HomeTotals props and testids are specified in the Interface
// Contract (Component: HomeTotals). The labels are read from the root text and
// built with translate(); the amounts with formatMoney and an explicit language.

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { setLang, translate } from '@/i18n/core'
import { formatMoney } from '@/i18n/format'
import { HomeTotals } from '@/components/index/HomeTotals'

beforeEach(() => {
  setLang('en', { persist: false })
})

afterEach(() => {
  cleanup()
  setLang('en', { persist: false })
})

describe('HomeTotals phone', () => {
  it('shows Today and This month with their amounts', () => {
    render(<HomeTotals variant="phone" today={125.5} month={4300} mainCurrency="UAH" />)

    const root = screen.getByTestId('home-totals')
    expect(screen.getByTestId('home-totals-today').textContent).toBe(
      formatMoney(125.5, 'UAH', 'en'),
    )
    expect(screen.getByTestId('home-totals-month').textContent).toBe(
      formatMoney(4300, 'UAH', 'en'),
    )
    expect(root.textContent).toContain(translate('en', 'dashboard.today'))
    expect(root.textContent).toContain(translate('en', 'dashboard.thisMonth'))
    expect(root.textContent).not.toContain(translate('en', 'dashboard.spentThisMonth'))
  })

  it('follows the numbers it is given', () => {
    const { rerender } = render(
      <HomeTotals variant="phone" today={10} month={20} mainCurrency="UAH" />,
    )
    const first = screen.getByTestId('home-totals-today').textContent

    rerender(<HomeTotals variant="phone" today={77} month={900} mainCurrency="UAH" />)

    expect(screen.getByTestId('home-totals-today').textContent).not.toBe(first)
    expect(screen.getByTestId('home-totals-today').textContent).toBe(
      formatMoney(77, 'UAH', 'en'),
    )
    expect(screen.getByTestId('home-totals-month').textContent).toBe(
      formatMoney(900, 'UAH', 'en'),
    )
  })

  it('shows 0.00 amounts when nothing was spent', () => {
    render(<HomeTotals variant="phone" today={0} month={0} mainCurrency="UAH" />)

    expect(screen.getByTestId('home-totals-today').textContent).toBe(
      formatMoney(0, 'UAH', 'en'),
    )
    expect(screen.getByTestId('home-totals-month').textContent).toBe(
      formatMoney(0, 'UAH', 'en'),
    )
  })

  it('writes the amounts in the main currency', () => {
    render(<HomeTotals variant="phone" today={5} month={50} mainCurrency="USD" />)

    expect(screen.getByTestId('home-totals-today').textContent).toBe(
      formatMoney(5, 'USD', 'en'),
    )
    expect(screen.getByTestId('home-totals-today').textContent).not.toBe(
      formatMoney(5, 'UAH', 'en'),
    )
  })
})

describe('HomeTotals desktop', () => {
  it('shows Spent this month and Today with the same test ids', () => {
    render(<HomeTotals variant="desktop" today={125.5} month={4300} mainCurrency="UAH" />)

    const root = screen.getByTestId('home-totals')
    expect(screen.getByTestId('home-totals-today').textContent).toBe(
      formatMoney(125.5, 'UAH', 'en'),
    )
    expect(screen.getByTestId('home-totals-month').textContent).toBe(
      formatMoney(4300, 'UAH', 'en'),
    )
    expect(root.textContent).toContain(translate('en', 'dashboard.spentThisMonth'))
    expect(root.textContent).toContain(translate('en', 'dashboard.today'))
    expect(root.textContent).not.toContain(translate('en', 'dashboard.thisMonth'))
  })
})

describe('HomeTotals in Ukrainian', () => {
  it('uses the Ukrainian labels and number format', () => {
    setLang('uk', { persist: false })

    render(<HomeTotals variant="phone" today={1250.5} month={9000} mainCurrency="UAH" />)

    expect(screen.getByTestId('home-totals').textContent).toContain('Сьогодні')
    expect(screen.getByTestId('home-totals').textContent).toContain('Цей місяць')
    expect(screen.getByTestId('home-totals-today').textContent).toBe(
      formatMoney(1250.5, 'UAH', 'uk'),
    )
    expect(formatMoney(1250.5, 'UAH', 'uk')).not.toBe(formatMoney(1250.5, 'UAH', 'en'))
  })
})
