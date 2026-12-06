// CONTRACT_GAP: the exact average per month of the old By member rows is gone
//   with the redesign (the Members card shows amount and share only), so the
//   old "average per month" test is replaced by a share-ordering test.
// CONTRACT_GAP: the member avatar (initials, directory colour) of a Members
//   card row has no test id; it is not asserted.
//
// Analytics page in a Family: the segmented member filter, the Members card
// with hand-computed totals and shares, the member filter on every figure
// (including the previous period) but not on the pending note, Personal
// unchanged. Rewritten for the redesigned page: the old native-select filter
// and the By member / Received by sections became analytics-member-segment
// buttons and the analytics-members card.
//
// "Today" is 2026-12-04 (fake timers fake Date only), so entries stamped "now"
// are in this month. Hand-computed (UAH):
//   Dec 1-4: e1 100 me, e2 300 olena, e3 100 left, e4 50 unknown payer,
//            e5 25 USD pending (olena); income 4000 olena, 1000 me.
//   Nov 1-4: n1 200 me, n2 400 olena.
//   Spent 550 (previous 600), income 5000. By member: olena 300 (55 %), me 100
//   (18 %), left 100 (18 %), unknown 50 (9 %); income olena 80 %, me 20 %.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type * as ReactRouter from '@tanstack/react-router'
import type * as AppSettings from '@/lib/appSettings'

import type { Expense, IncomeEntry } from '@/lib/domain'
import type { ActiveSpaceState } from '@/lib/spaces/switcher'
import { setLang, translate } from '@/i18n/core'
import { formatMoney } from '@/i18n/format'
import { getCurrencySettings } from '@/lib/appSettings'
import { buildMemberDirectory } from '@/lib/memberStats'
import { SpaceSwitchProvider } from '@/lib/spaces/switcher'
import { getAllBudgets, getAllExpenses, getAllIncome } from '@/lib/localDb'
import { Route } from '@/routes/analytics'

const fam = vi.hoisted(() => ({
  getAllExpenses: vi.fn(),
  getAllIncome: vi.fn(),
  getAllBudgets: vi.fn(),
}))

vi.mock('@/lib/localDb', () => ({
  getAllExpenses: vi.fn(),
  getAllIncome: vi.fn(),
  getAllBudgets: vi.fn(),
  spaceDb: vi.fn(() => fam),
}))
vi.mock('@/lib/appSettings', async (importOriginal) => ({
  ...(await importOriginal<typeof AppSettings>()),
  getCurrencySettings: vi.fn(),
}))
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactRouter>()),
  Link: ({
    to,
    search,
    children,
    ...rest
  }: {
    to: string
    search?: Record<string, string>
    children?: ReactNode
  } & Record<string, unknown>) => (
    <a
      href={search === undefined ? to : `${to}?${new URLSearchParams(search).toString()}`}
      {...rest}
    >
      {children}
    </a>
  ),
}))

const FAMILY = { id: 'fam-1', name: 'Our home', role: 'owner' as const, readOnly: false }
const DIR = buildMemberDirectory(
  [
    { id: 'u-me', displayName: 'Andrii', color: 'var(--chart-1)' },
    { id: 'u-olena', displayName: 'Olena', color: 'var(--chart-2)' },
    { id: 'u-left', displayName: 'Maksym', color: 'var(--chart-3)' },
    { id: 'u-new', displayName: 'Zoe', color: 'var(--chart-4)' },
  ],
  ['u-me', 'u-olena', 'u-new'],
  'u-me',
)
const FOOD = { id: 'cat-food', name: 'Food', icon: '🍔' }
const SALARY = { id: 'ic1', name: 'Salary', icon: '💼' }
const money = (n: number) => formatMoney(n, 'UAH', 'en')
const switchTo = vi.fn()
const navigate = vi.fn()

function at(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d, 12).toISOString()
}

function exp(id: string, date: string, amount: number, paidBy?: string, extra: Partial<Expense> = {}): Expense {
  return {
    id,
    amount,
    currency: 'UAH',
    categoryId: FOOD.id,
    category: FOOD,
    createdAt: at(date),
    ...(paidBy === undefined ? {} : { paidBy }),
    ...extra,
  }
}

function inc(id: string, date: string, amount: number, paidBy?: string): IncomeEntry {
  return {
    id,
    amount,
    currency: 'UAH',
    categoryId: SALARY.id,
    category: SALARY,
    createdAt: at(date),
    ...(paidBy === undefined ? {} : { paidBy }),
  }
}

function familyValue(extra: Partial<ActiveSpaceState> = {}): Partial<ActiveSpaceState> {
  return { spaceId: 'fam-1', family: FAMILY, directory: DIR, memberId: 'u-me', switchTo, ...extra }
}

function tree(value: Partial<ActiveSpaceState>, client: QueryClient) {
  const Page = Route.options.component
  if (!Page) throw new Error('no component')
  return (
    <QueryClientProvider client={client}>
      <SpaceSwitchProvider value={{ switchTo, ...value }}>
        <Page />
      </SpaceSwitchProvider>
    </QueryClientProvider>
  )
}

function renderPage(value: Partial<ActiveSpaceState>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(tree(value, client))
  return { ...view, rerenderWith: (next: Partial<ActiveSpaceState>) => view.rerender(tree(next, client)) }
}

const text = (id: string) => screen.getByTestId(id).textContent
const segment = (value: string) => {
  const found = screen
    .getAllByTestId('analytics-member-segment')
    .find((s) => s.getAttribute('data-value') === value)
  if (!found) throw new Error(`no segment ${value}`)
  return found
}
const memberRow = (block: string, memberId: string) => {
  const found = within(screen.getByTestId(block))
    .getAllByTestId('analytics-member-row')
    .find((r) => r.getAttribute('data-member-id') === memberId)
  if (!found) throw new Error(`no ${block} row ${memberId}`)
  return found
}
const memberIds = (block: string) =>
  within(screen.getByTestId(block))
    .getAllByTestId('analytics-member-row')
    .map((r) => r.getAttribute('data-member-id'))
const classesOf = (el: Element) => el.className.split(/\s+/)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 4, 12))
  vi.resetAllMocks()
  setLang('en', { persist: false })
  vi.spyOn(Route, 'useSearch').mockReturnValue({})
  vi.spyOn(Route, 'useNavigate').mockReturnValue(navigate as never)
  vi.mocked(getCurrencySettings).mockResolvedValue({ mainCurrency: 'UAH', fetchExchangeRates: true })
  fam.getAllExpenses.mockResolvedValue([
    exp('e1', '2026-12-02', 100, 'u-me'),
    exp('e2', '2026-12-03', 300, 'u-olena'),
    exp('e3', '2026-12-03', 100, 'u-left'),
    exp('e4', '2026-12-04', 50),
    exp('e5', '2026-12-04', 25, 'u-olena', { currency: 'USD' }),
    exp('n1', '2026-11-02', 200, 'u-me'),
    exp('n2', '2026-11-03', 400, 'u-olena'),
  ])
  fam.getAllIncome.mockResolvedValue([
    inc('i1', '2026-12-01', 4000, 'u-olena'),
    inc('i2', '2026-12-02', 1000, 'u-me'),
  ])
  fam.getAllBudgets.mockResolvedValue([])
  vi.mocked(getAllExpenses).mockResolvedValue([exp('p1', '2026-12-02', 40)])
  vi.mocked(getAllIncome).mockResolvedValue([inc('pi1', '2026-12-01', 900)])
  vi.mocked(getAllBudgets).mockResolvedValue([])
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  setLang('en', { persist: false })
})

describe('Members card (hand-computed)', () => {
  it('lists each payer with total and share of the spending', async () => {
    renderPage(familyValue())

    await screen.findByTestId('analytics-members-expense')
    const olena = memberRow('analytics-members-expense', 'u-olena')
    expect(within(olena).getByTestId('analytics-member-amount').textContent).toBe(money(300))
    expect(within(olena).getByTestId('analytics-member-share').textContent).toBe('55%')
    const me = memberRow('analytics-members-expense', 'u-me')
    expect(within(me).getByTestId('analytics-member-amount').textContent).toBe(money(100))
    expect(within(me).getByTestId('analytics-member-share').textContent).toBe('18%')
    const left = memberRow('analytics-members-expense', 'u-left')
    expect(within(left).getByTestId('analytics-member-share').textContent).toBe('18%')
    expect(left.textContent).toContain('Maksym')
    const unknown = memberRow('analytics-members-expense', 'unknown')
    expect(within(unknown).getByTestId('analytics-member-amount').textContent).toBe(money(50))
    expect(within(unknown).getByTestId('analytics-member-share').textContent).toBe('9%')
  })

  it('sorts the payers by amount, biggest first', async () => {
    renderPage(familyValue())

    await screen.findByTestId('analytics-members-expense')
    const ids = memberIds('analytics-members-expense')
    expect(ids[0]).toBe('u-olena')
    expect(ids[ids.length - 1]).toBe('unknown')
    expect(ids).toHaveLength(4)
  })

  it('leaves out members without an amount in the period', async () => {
    renderPage(familyValue())

    await screen.findByTestId('analytics-members-expense')
    expect(memberIds('analytics-members-expense')).not.toContain('u-new')
    expect(memberIds('analytics-members-income')).not.toContain('u-left')
  })

  it('the Income block covers income', async () => {
    renderPage(familyValue())

    await screen.findByTestId('analytics-members-income')
    expect(memberIds('analytics-members-income')).toEqual(['u-olena', 'u-me'])
    const olena = memberRow('analytics-members-income', 'u-olena')
    expect(within(olena).getByTestId('analytics-member-amount').textContent).toBe(money(4000))
    expect(within(olena).getByTestId('analytics-member-share').textContent).toBe('80%')
    expect(
      within(memberRow('analytics-members-income', 'u-me')).getByTestId('analytics-member-share').textContent,
    ).toBe('20%')
  })

  it('the card has its title and both block headings', async () => {
    renderPage(familyValue())

    const card = await screen.findByTestId('analytics-members')
    expect(card.textContent).toContain('Members')
    expect(screen.getByTestId('analytics-members-expense').textContent).toContain('Expenses')
    expect(screen.getByTestId('analytics-members-income').textContent).toContain('Income')
  })

  it('a block without rows is not rendered', async () => {
    fam.getAllIncome.mockResolvedValue([])
    renderPage(familyValue())

    await screen.findByTestId('analytics-members-expense')
    expect(screen.queryByTestId('analytics-members-income')).toBeNull()
  })

  it('leaves the pending USD entry out of the member totals and counts it in the note', async () => {
    renderPage(familyValue())

    await screen.findByTestId('analytics-members-expense')
    expect(
      within(memberRow('analytics-members-expense', 'u-olena')).getByTestId('analytics-member-amount').textContent,
    ).toBe(money(300))
    expect(text('conversion-pending-note')).toBe('1 entry waiting for exchange rates')
  })

  it('has no member sections or filter in Personal, and Personal totals are the personal ones', async () => {
    renderPage({ spaceId: 'personal', family: FAMILY })

    await screen.findByTestId('analytics-summary')
    expect(text('analytics-spent')).toContain(money(40))
    expect(screen.queryByTestId('analytics-members')).toBeNull()
    expect(screen.queryByTestId('analytics-member-filter')).toBeNull()
    expect(fam.getAllExpenses).not.toHaveBeenCalled()
  })

  it('has no member sections without a Family', async () => {
    renderPage({ spaceId: 'personal', family: null })

    await screen.findByTestId('analytics-summary')
    expect(screen.queryByTestId('analytics-members')).toBeNull()
    expect(screen.queryByTestId('analytics-member-filter')).toBeNull()
  })

  it('has no member filter or card while the directory is unknown', async () => {
    renderPage(familyValue({ directory: null }))

    await screen.findByTestId('analytics-summary')
    expect(screen.queryByTestId('analytics-member-filter')).toBeNull()
    expect(screen.queryByTestId('analytics-members')).toBeNull()
  })
})

describe('member segments', () => {
  it('lists All, the active members and a member who left, All selected', async () => {
    renderPage(familyValue())

    await screen.findByTestId('analytics-member-filter')
    const segments = screen.getAllByTestId('analytics-member-segment')
    expect(segments.map((s) => s.getAttribute('data-value'))).toEqual([
      'all',
      'u-me',
      'u-olena',
      'u-new',
      'u-left',
    ])
    expect(segment('all').textContent).toBe(translate('en', 'members.all'))
    expect(segment('u-olena').textContent).toBe('Olena')
    expect(segment('u-left').textContent).toBe(translate('en', 'members.left', { name: 'Maksym' }))
    expect(segment('all').getAttribute('aria-pressed')).toBe('true')
    for (const value of ['u-me', 'u-olena', 'u-new', 'u-left']) {
      expect(segment(value).getAttribute('aria-pressed'), value).toBe('false')
    }
    for (const s of segments) expect(s.tagName).toBe('BUTTON')
  })

  it('has the Member label', async () => {
    renderPage(familyValue())

    const filter = await screen.findByTestId('analytics-member-filter')
    expect(filter.textContent).toContain(translate('en', 'members.member'))
  })

  it('sits under the period bar and above the summary, outside the grid', async () => {
    renderPage(familyValue())

    const filter = await screen.findByTestId('analytics-member-filter')
    await screen.findByTestId('analytics-grid')
    const bar = screen.getByTestId('analytics-period-bar')
    const summary = screen.getByTestId('analytics-summary')
    expect(bar.compareDocumentPosition(filter) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(filter.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByTestId('analytics-page').contains(filter)).toBe(true)
    expect(screen.getByTestId('analytics-grid').contains(filter)).toBe(false)
  })

  it('scrolls sideways when the segments do not fit', async () => {
    renderPage(familyValue())

    const filter = await screen.findByTestId('analytics-member-filter')
    const scroller = [filter, ...Array.from(filter.querySelectorAll('*'))].find((el) =>
      classesOf(el).includes('overflow-x-auto'),
    )
    expect(scroller).toBeTruthy()
  })

  it('narrows every figure to one member', async () => {
    renderPage(familyValue())
    await screen.findByTestId('analytics-members-expense')
    expect(text('analytics-spent')).toContain(money(550))
    expect(text('analytics-income')).toContain(money(5000))

    fireEvent.click(segment('u-olena'))

    await waitFor(() => {
      expect(text('analytics-spent')).toContain(money(300))
    })
    expect(text('analytics-income')).toContain(money(4000))
    expect(segment('u-olena').getAttribute('aria-pressed')).toBe('true')
    expect(segment('all').getAttribute('aria-pressed')).toBe('false')
  })

  it('a different member gives different numbers', async () => {
    renderPage(familyValue())
    await screen.findByTestId('analytics-members-expense')

    fireEvent.click(segment('u-me'))

    await waitFor(() => {
      expect(text('analytics-spent')).toContain(money(100))
    })
    expect(text('analytics-income')).toContain(money(1000))
  })

  it('the previous period follows the member too', async () => {
    renderPage(familyValue())
    await screen.findByTestId('analytics-members-expense')
    // Everyone: 550 now, 600 in 1-4 Nov -> -8 %.
    expect(text('analytics-spent-change')).toContain('−8%')

    fireEvent.click(segment('u-me'))
    // Andrii: 100 now, 200 before -> -50 %.
    await waitFor(() => {
      expect(text('analytics-spent-change')).toContain('−50%')
    })

    fireEvent.click(segment('u-olena'))
    // Olena: 300 now, 400 before -> -25 %.
    await waitFor(() => {
      expect(text('analytics-spent-change')).toContain('−25%')
    })
  })

  it('a member without entries in the previous period has no data to compare with', async () => {
    renderPage(familyValue())
    await screen.findByTestId('analytics-members-expense')

    fireEvent.click(segment('u-left'))

    await waitFor(() => {
      expect(text('analytics-spent')).toContain(money(100))
    })
    expect(text('analytics-spent-change')).toContain('No data for 1–4 Nov')
  })

  it('a member without entries in the period gets the empty card', async () => {
    renderPage(familyValue())
    await screen.findByTestId('analytics-members-expense')

    fireEvent.click(segment('u-new'))

    const empty = await screen.findByTestId('analytics-empty')
    expect(empty.textContent).toContain('Nothing recorded in December 2026')
    expect(screen.queryByTestId('analytics-summary')).toBeNull()
    expect(screen.getByTestId('analytics-member-filter')).toBeTruthy()
  })

  it('does not change the pending note', async () => {
    renderPage(familyValue())
    await screen.findByTestId('analytics-members-expense')
    expect(text('conversion-pending-note')).toBe('1 entry waiting for exchange rates')

    fireEvent.click(segment('u-me'))

    await waitFor(() => {
      expect(text('analytics-spent')).toContain(money(100))
    })
    expect(text('conversion-pending-note')).toBe('1 entry waiting for exchange rates')
  })

  it('hides the Members card while a member is selected and brings it back with All', async () => {
    renderPage(familyValue())
    await screen.findByTestId('analytics-members')

    fireEvent.click(segment('u-olena'))
    await waitFor(() => {
      expect(screen.queryByTestId('analytics-members')).toBeNull()
    })

    fireEvent.click(segment('all'))
    await waitFor(() => {
      expect(text('analytics-spent')).toContain(money(550))
    })
    expect(screen.getByTestId('analytics-members')).toBeTruthy()
  })

  it('keeps the old content on screen while the filter changes', async () => {
    renderPage(familyValue())
    await screen.findByTestId('analytics-members-expense')

    fireEvent.click(segment('u-olena'))

    expect(screen.queryByTestId('analytics-loading')).toBeNull()
    expect(screen.queryByTestId('analytics-loading-status')).toBeNull()
  })
})

describe('switching space', () => {
  it('shows the other space’s numbers without a reload', async () => {
    const view = renderPage(familyValue())
    await screen.findByTestId('analytics-members-expense')
    expect(text('analytics-spent')).toContain(money(550))

    view.rerenderWith({ spaceId: 'personal', family: FAMILY })

    await waitFor(() => {
      expect(text('analytics-spent')).toContain(money(40))
    })
    expect(screen.queryByTestId('analytics-members')).toBeNull()

    view.rerenderWith(familyValue())

    await waitFor(() => {
      expect(text('analytics-spent')).toContain(money(550))
    })
    expect(screen.getByTestId('analytics-members-expense')).toBeTruthy()
  })

  it('the member filter goes back to All when the space changes', async () => {
    const view = renderPage(familyValue())
    await screen.findByTestId('analytics-members-expense')
    fireEvent.click(segment('u-olena'))
    await waitFor(() => {
      expect(text('analytics-spent')).toContain(money(300))
    })

    view.rerenderWith({ spaceId: 'personal', family: FAMILY })
    await waitFor(() => {
      expect(text('analytics-spent')).toContain(money(40))
    })
    view.rerenderWith(familyValue())

    await waitFor(() => {
      expect(text('analytics-spent')).toContain(money(550))
    })
    expect(segment('all').getAttribute('aria-pressed')).toBe('true')
  })
})

describe('Family analytics layout', () => {
  const cellIds = () =>
    Array.from(screen.getByTestId('analytics-grid').children).map((c) => c.getAttribute('data-testid'))

  it('without budgets the Members card is the last grid cell, beside Largest expenses in the third row', async () => {
    renderPage(familyValue())

    const members = await screen.findByTestId('analytics-members')
    expect(members.parentElement).toBe(screen.getByTestId('analytics-grid'))
    expect(classesOf(members)).toEqual(expect.arrayContaining(['lg:col-start-2', 'lg:row-start-3']))
    expect(classesOf(screen.getByTestId('analytics-largest'))).toEqual(
      expect.arrayContaining(['lg:col-start-1', 'lg:row-start-3']),
    )
    expect(members.contains(screen.getByTestId('analytics-members-expense'))).toBe(true)
    expect(members.contains(screen.getByTestId('analytics-members-income'))).toBe(true)
    const ids = cellIds()
    expect(ids[ids.length - 1]).toBe('analytics-members')
  })

  it('Family cells keep the phone order', async () => {
    renderPage(familyValue())

    await screen.findByTestId('analytics-members')
    expect(cellIds()).toEqual([
      'analytics-where',
      'analytics-pace',
      'analytics-monthly',
      'analytics-largest',
      'analytics-members',
    ])
  })

  it('Personal has no Members cell', async () => {
    renderPage({ spaceId: 'personal', family: FAMILY })

    await screen.findByTestId('analytics-grid')
    expect(screen.queryByTestId('analytics-members')).toBeNull()
    expect(cellIds()).toEqual(['analytics-where', 'analytics-pace', 'analytics-monthly', 'analytics-largest'])
  })

  it('a read-only Family copy shows the same page', async () => {
    renderPage(familyValue({ readOnly: true, family: { ...FAMILY, readOnly: true } }))

    await screen.findByTestId('analytics-members')
    expect(screen.getByTestId('analytics-member-filter')).toBeTruthy()
    expect(text('analytics-spent')).toContain(money(550))
  })
})
