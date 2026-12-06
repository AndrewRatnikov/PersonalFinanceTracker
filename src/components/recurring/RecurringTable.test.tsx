// No CONTRACT_GAPs: RecurringTable props and testids are specified in the
// Interface Contract (component: RecurringTable). The component runs no
// queries, so it renders without QueryClientProvider; useSpaceAccess() defaults
// to readOnly false. Each id is expected at most once per row (one DOM copy of
// every cell and button). Expected texts come from the catalog keys named in
// plan section 5 and from the same helpers the table uses.

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Category, RecurringItem } from '@/lib/domain'
import type { RecurringTableProps } from '@/components/recurring/RecurringTable'
import { setLang, translate } from '@/i18n/core'
import { I18nProvider } from '@/i18n/react'
import { describeFrequency, formatRecurringAmount } from '@/lib/recurrence'
import { formatNextDate } from '@/lib/recurringList'
import { RecurringTable } from '@/components/recurring/RecurringTable'

const TODAY = '2026-12-06'

const FOOD: Category = { id: 'c1', name: 'Food', icon: '🍔' }
const SALARY: Category = { id: 'ic1', name: 'Salary', icon: '💼' }

function make(overrides: Partial<RecurringItem> & { id: string }): RecurringItem {
  return {
    kind: 'expense',
    amount: 100,
    currency: 'UAH',
    categoryId: 'c1',
    description: 'Gym',
    frequency: { unit: 'month', interval: 1 },
    startDate: '2026-12-15',
    end: { type: 'never' },
    mode: 'auto',
    paused: false,
    handledThrough: null,
    handledAhead: [],
    occurrenceCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const GYM = make({ id: 'e1', description: 'Gym', startDate: '2026-12-15' })
const NETFLIX = make({
  id: 'e2',
  description: 'Netflix',
  amount: 419,
  startDate: '2026-12-10',
})
const PAYCHECK = make({
  id: 'i1',
  kind: 'income',
  categoryId: 'ic1',
  description: 'Paycheck',
  amount: 2000,
  currency: 'EUR',
  mode: 'ask',
  startDate: '2027-01-05',
})

function categoryOf(item: RecurringItem): Category | undefined {
  if (item.categoryId === 'c1') return FOOD
  if (item.categoryId === 'ic1') return SALARY
  return undefined
}

function renderTable(overrides: Partial<RecurringTableProps> = {}) {
  const handlers = {
    onAdd: vi.fn(),
    onEdit: vi.fn(),
    onTogglePaused: vi.fn(),
    onDelete: vi.fn(),
  }
  const props: RecurringTableProps = {
    rows: [NETFLIX, GYM],
    tab: 'active',
    today: TODAY,
    isLoading: false,
    hasAnyItems: true,
    nextPaymentId: null,
    categoryOf,
    isBusy: false,
    ...handlers,
    ...overrides,
  }
  const view = render(<RecurringTable {...props} />)
  return { ...handlers, ...view }
}

function rowOf(name: string) {
  const row = screen
    .getAllByTestId('recurring-row')
    .find((r) => within(r).getByTestId('recurring-row-name').textContent === name)
  if (!row) throw new Error(`no row ${name}`)
  return row
}

function classesOf(el: Element) {
  return el.className.split(/\s+/)
}

beforeEach(() => {
  setLang('en', { persist: false })
})

afterEach(() => {
  cleanup()
  setLang('en', { persist: false })
})

describe('RecurringTable: rows', () => {
  it('renders one row per item, in the given order', () => {
    renderTable({ rows: [NETFLIX, GYM, PAYCHECK] })

    const names = screen
      .getAllByTestId('recurring-row')
      .map((r) => within(r).getByTestId('recurring-row-name').textContent)
    expect(names).toEqual(['Netflix', 'Gym', 'Paycheck'])
  })

  it('rows follow the given list: other rows give other content', () => {
    renderTable({ rows: [GYM] })

    expect(screen.getAllByTestId('recurring-row')).toHaveLength(1)
    expect(screen.queryByText('Netflix')).toBeNull()
  })

  it('a row carries the group class, for the hover reveal of its actions', () => {
    renderTable()

    for (const row of screen.getAllByTestId('recurring-row')) {
      expect(classesOf(row)).toContain('group')
    }
  })

  it('renders each cell and button once per row', () => {
    renderTable({ rows: [GYM], onMove: vi.fn(), moveLabel: 'Move to Family' })

    const row = within(rowOf('Gym'))
    for (const id of [
      'recurring-row-next',
      'recurring-row-name',
      'recurring-row-kind',
      'recurring-row-frequency',
      'recurring-row-mode',
      'recurring-row-amount',
      'recurring-row-actions',
      'recurring-edit-btn',
      'recurring-pause-btn',
      'recurring-move-btn',
      'recurring-delete-btn',
    ]) {
      expect(row.getAllByTestId(id), id).toHaveLength(1)
    }
  })

  it('dims rows of the Paused and Ended tabs and not the Active ones', () => {
    renderTable({ rows: [GYM], tab: 'active' })
    expect(classesOf(screen.getByTestId('recurring-row'))).not.toContain('opacity-60')
    cleanup()

    renderTable({ rows: [make({ id: 'p1', paused: true })], tab: 'paused' })
    expect(classesOf(screen.getByTestId('recurring-row'))).toContain('opacity-60')
  })

  it('clicking elsewhere on a row does nothing', () => {
    const h = renderTable({ onMove: vi.fn(), moveLabel: 'Move' })

    const row = screen.getAllByTestId('recurring-row')[0]
    fireEvent.click(row)
    fireEvent.click(within(row).getByTestId('recurring-row-name'))
    fireEvent.click(within(row).getByTestId('recurring-row-amount'))

    expect(h.onEdit).not.toHaveBeenCalled()
    expect(h.onTogglePaused).not.toHaveBeenCalled()
    expect(h.onDelete).not.toHaveBeenCalled()
  })
})

describe('RecurringTable: name cell', () => {
  it('shows the description, with the category icon', () => {
    renderTable({ rows: [GYM] })

    const row = screen.getByTestId('recurring-row')
    expect(within(row).getByTestId('recurring-row-name').textContent).toBe('Gym')
    expect(row.textContent).toContain('🍔')
  })

  it('falls back to the category name, and shows another category icon', () => {
    renderTable({
      rows: [make({ id: 'x', description: null, categoryId: 'ic1', kind: 'income' })],
    })

    const row = screen.getByTestId('recurring-row')
    expect(within(row).getByTestId('recurring-row-name').textContent).toBe('Salary')
    expect(row.textContent).toContain('💼')
    expect(row.textContent).not.toContain('🍔')
  })

  it('shows "Unknown category", the repeat icon and the missing-category note when the category is gone', () => {
    renderTable({ rows: [make({ id: 'x', description: null, categoryId: 'gone' })] })

    const row = within(screen.getByTestId('recurring-row'))
    expect(row.getByTestId('recurring-row-name').textContent).toBe(
      translate('en', 'recurring.unknownCategory'),
    )
    expect(row.getByTestId('recurring-row-category-missing').textContent).toBe(
      translate('en', 'recurring.row.categoryMissing'),
    )
    expect(screen.getByTestId('recurring-row').textContent).toContain('🔁')
  })

  it('shows no missing-category note when the category exists', () => {
    renderTable({ rows: [GYM] })

    expect(screen.queryByTestId('recurring-row-category-missing')).toBeNull()
  })

  it('adds the income suffix to an income row only', () => {
    renderTable({ rows: [GYM, PAYCHECK] })

    const suffix = translate('en', 'recurring.incomeSuffix')
    expect(rowOf('Paycheck').textContent).toContain(suffix)
    expect(rowOf('Gym').textContent).not.toContain(suffix)
  })
})

describe('RecurringTable: kind, repeats and amount', () => {
  it('shows the kind badge', () => {
    renderTable({ rows: [GYM, PAYCHECK] })

    expect(within(rowOf('Gym')).getByTestId('recurring-row-kind').textContent).toBe(
      translate('en', 'recurring.form.kindExpense'),
    )
    expect(within(rowOf('Paycheck')).getByTestId('recurring-row-kind').textContent).toBe(
      translate('en', 'recurring.form.kindIncome'),
    )
  })

  it('shows the frequency and the mode', () => {
    renderTable({ rows: [GYM, PAYCHECK] })

    const gym = within(rowOf('Gym'))
    expect(gym.getByTestId('recurring-row-frequency').textContent).toBe(
      describeFrequency(GYM),
    )
    expect(gym.getByTestId('recurring-row-mode').textContent).toBe(
      translate('en', 'recurring.row.auto'),
    )
    expect(
      within(rowOf('Paycheck')).getByTestId('recurring-row-mode').textContent,
    ).toBe(translate('en', 'recurring.row.ask'))
  })

  it('shows the amount in the item currency only, income in green', () => {
    renderTable({ rows: [GYM, PAYCHECK] })

    const gym = screen.getAllByTestId('recurring-row-amount')
    expect(within(rowOf('Gym')).getByTestId('recurring-row-amount').textContent).toBe(
      formatRecurringAmount(100, 'UAH'),
    )
    expect(
      within(rowOf('Paycheck')).getByTestId('recurring-row-amount').textContent,
    ).toBe(formatRecurringAmount(2000, 'EUR'))
    expect(gym).toHaveLength(2)
    expect(
      classesOf(within(rowOf('Paycheck')).getByTestId('recurring-row-amount')),
    ).toContain('text-emerald-600')
    expect(
      classesOf(within(rowOf('Gym')).getByTestId('recurring-row-amount')),
    ).not.toContain('text-emerald-600')
  })
})

describe('RecurringTable: next cell', () => {
  it('Active tab: shows the date, in the normal colour, with no badges', () => {
    renderTable({ rows: [NETFLIX, GYM] })

    const netflix = within(rowOf('Netflix'))
    expect(netflix.getByTestId('recurring-row-next').textContent).toBe(
      formatNextDate('2026-12-10', TODAY, 'en'),
    )
    expect(classesOf(netflix.getByTestId('recurring-row-next'))).not.toContain(
      'text-destructive',
    )
    expect(netflix.queryByTestId('recurring-row-due')).toBeNull()
    expect(netflix.queryByTestId('recurring-row-next-badge')).toBeNull()
    expect(within(rowOf('Gym')).getByTestId('recurring-row-next').textContent).toBe(
      formatNextDate('2026-12-15', TODAY, 'en'),
    )
  })

  it('adds the year to a date in another year', () => {
    renderTable({ rows: [PAYCHECK] })

    expect(screen.getByTestId('recurring-row-next').textContent).toContain('2027')
  })

  it('Active tab: puts the Next badge on the row of nextPaymentId only', () => {
    renderTable({ rows: [NETFLIX, GYM], nextPaymentId: 'e2' })

    const netflix = within(rowOf('Netflix'))
    expect(netflix.getByTestId('recurring-row-next-badge').textContent).toBe(
      translate('en', 'recurring.nextBadge'),
    )
    expect(within(rowOf('Gym')).queryByTestId('recurring-row-next-badge')).toBeNull()
  })

  it('another nextPaymentId moves the badge', () => {
    renderTable({ rows: [NETFLIX, GYM], nextPaymentId: 'e1' })

    expect(within(rowOf('Gym')).getByTestId('recurring-row-next-badge')).toBeTruthy()
    expect(within(rowOf('Netflix')).queryByTestId('recurring-row-next-badge')).toBeNull()
  })

  it('Active tab: an overdue Ask item has a destructive date and the Due badge', () => {
    renderTable({
      rows: [make({ id: 'o1', description: 'Overdue ask', startDate: '2026-12-01', mode: 'ask' })],
    })

    const row = within(screen.getByTestId('recurring-row'))
    expect(classesOf(row.getByTestId('recurring-row-next'))).toContain('text-destructive')
    expect(row.getByTestId('recurring-row-due').textContent).toBe(
      translate('en', 'recurring.due'),
    )
    expect(row.getByTestId('recurring-row-next').textContent).toContain(
      formatNextDate('2026-12-01', TODAY, 'en'),
    )
  })

  it('Active tab: an overdue Auto item has a destructive date and no Due badge', () => {
    renderTable({
      rows: [make({ id: 'o2', description: 'Overdue auto', startDate: '2026-12-01', mode: 'auto' })],
    })

    const row = within(screen.getByTestId('recurring-row'))
    expect(classesOf(row.getByTestId('recurring-row-next'))).toContain('text-destructive')
    expect(row.queryByTestId('recurring-row-due')).toBeNull()
  })

  it('an item due today is not overdue', () => {
    renderTable({ rows: [make({ id: 't1', startDate: TODAY, mode: 'ask' })] })

    const row = within(screen.getByTestId('recurring-row'))
    expect(classesOf(row.getByTestId('recurring-row-next'))).not.toContain('text-destructive')
    expect(row.queryByTestId('recurring-row-due')).toBeNull()
  })

  it('Paused tab: shows the raw date in the normal colour, with no Due and no Next badge', () => {
    renderTable({
      tab: 'paused',
      rows: [
        make({ id: 'p1', paused: true, startDate: '2026-12-01', mode: 'ask', description: 'Old pause' }),
      ],
      nextPaymentId: 'p1',
    })

    const row = within(screen.getByTestId('recurring-row'))
    expect(row.getByTestId('recurring-row-next').textContent).toBe(
      formatNextDate('2026-12-01', TODAY, 'en'),
    )
    expect(classesOf(row.getByTestId('recurring-row-next'))).not.toContain('text-destructive')
    expect(row.queryByTestId('recurring-row-due')).toBeNull()
    expect(row.queryByTestId('recurring-row-next-badge')).toBeNull()
  })

  it('Ended tab: shows "Ended" instead of a date, with no badges', () => {
    renderTable({
      tab: 'ended',
      rows: [
        make({
          id: 'x1',
          description: 'Old plan',
          end: { type: 'afterCount', count: 1 },
          startDate: '2026-01-01',
          handledThrough: '2026-01-01',
        }),
      ],
      nextPaymentId: 'x1',
    })

    const row = within(screen.getByTestId('recurring-row'))
    expect(row.getByTestId('recurring-row-next').textContent).toBe(
      translate('en', 'recurring.row.ended'),
    )
    expect(row.queryByTestId('recurring-row-due')).toBeNull()
    expect(row.queryByTestId('recurring-row-next-badge')).toBeNull()
  })
})

describe('RecurringTable: row actions', () => {
  it('shows Edit, Pause, Delete in this order, and Move between Pause and Delete when onMove is given', () => {
    renderTable({ rows: [GYM], onMove: vi.fn(), moveLabel: 'Move to Family' })

    const actions = within(screen.getByTestId('recurring-row-actions'))
    const order = actions
      .getAllByRole('button')
      .map((b) => b.getAttribute('data-testid'))
    expect(order).toEqual([
      'recurring-edit-btn',
      'recurring-pause-btn',
      'recurring-move-btn',
      'recurring-delete-btn',
    ])
  })

  it('has no Move button without onMove', () => {
    renderTable({ rows: [GYM] })

    expect(screen.queryByTestId('recurring-move-btn')).toBeNull()
    expect(
      within(screen.getByTestId('recurring-row-actions'))
        .getAllByRole('button')
        .map((b) => b.getAttribute('data-testid')),
    ).toEqual(['recurring-edit-btn', 'recurring-pause-btn', 'recurring-delete-btn'])
  })

  it('every button has both an aria-label and a title', () => {
    renderTable({ rows: [GYM], onMove: vi.fn(), moveLabel: 'Move to Family' })

    const labels: Record<string, string> = {
      'recurring-edit-btn': translate('en', 'recurring.row.edit'),
      'recurring-pause-btn': translate('en', 'recurring.row.pause'),
      'recurring-move-btn': 'Move to Family',
      'recurring-delete-btn': translate('en', 'recurring.row.delete'),
    }
    for (const [id, label] of Object.entries(labels)) {
      const button = screen.getByTestId(id)
      expect(button.getAttribute('aria-label'), id).toBe(label)
      expect(button.getAttribute('title'), id).toBe(label)
    }
  })

  it('the Pause button reads Resume for a paused item', () => {
    renderTable({ rows: [make({ id: 'p1', paused: true })], tab: 'paused' })

    const button = screen.getByTestId('recurring-pause-btn')
    expect(button.getAttribute('aria-label')).toBe(translate('en', 'recurring.row.resume'))
    expect(button.getAttribute('title')).toBe(translate('en', 'recurring.row.resume'))
    expect(translate('en', 'recurring.row.resume')).not.toBe(
      translate('en', 'recurring.row.pause'),
    )
  })

  it('has no Pause or Resume in the Ended tab', () => {
    renderTable({
      tab: 'ended',
      rows: [
        make({
          id: 'x1',
          end: { type: 'afterCount', count: 1 },
          startDate: '2026-01-01',
          handledThrough: '2026-01-01',
        }),
      ],
    })

    expect(screen.queryByTestId('recurring-pause-btn')).toBeNull()
    expect(screen.getByTestId('recurring-edit-btn')).toBeTruthy()
    expect(screen.getByTestId('recurring-delete-btn')).toBeTruthy()
  })

  it('the actions are always visible below md and revealed on hover and focus from md', () => {
    renderTable({ rows: [GYM] })

    const classes = classesOf(screen.getByTestId('recurring-row-actions'))
    for (const token of [
      'opacity-100',
      'md:opacity-0',
      'md:group-hover:opacity-100',
      'md:group-focus-within:opacity-100',
    ]) {
      expect(classes, token).toContain(token)
    }
  })

  it('Edit calls onEdit with that row item', () => {
    const h = renderTable({ rows: [NETFLIX, GYM] })

    fireEvent.click(within(rowOf('Gym')).getByTestId('recurring-edit-btn'))

    expect(h.onEdit).toHaveBeenCalledTimes(1)
    expect(h.onEdit).toHaveBeenCalledWith(GYM)
    expect(h.onTogglePaused).not.toHaveBeenCalled()
  })

  it('Pause calls onTogglePaused at once with that row item, without a confirm', () => {
    const h = renderTable({ rows: [NETFLIX, GYM] })

    fireEvent.click(within(rowOf('Netflix')).getByTestId('recurring-pause-btn'))

    expect(h.onTogglePaused).toHaveBeenCalledTimes(1)
    expect(h.onTogglePaused).toHaveBeenCalledWith(NETFLIX)
    expect(screen.queryByTestId('recurring-delete-description')).toBeNull()
  })

  it('Move calls onMove with that row item', () => {
    const onMove = vi.fn()
    renderTable({ rows: [NETFLIX, GYM], onMove, moveLabel: 'Move to Family' })

    fireEvent.click(within(rowOf('Gym')).getByTestId('recurring-move-btn'))

    expect(onMove).toHaveBeenCalledTimes(1)
    expect(onMove).toHaveBeenCalledWith(GYM)
  })

  it('Move is disabled by moveDisabled and enabled otherwise', () => {
    renderTable({ rows: [GYM], onMove: vi.fn(), moveLabel: 'Move', moveDisabled: true })
    expect(screen.getByTestId<HTMLButtonElement>('recurring-move-btn').disabled).toBe(true)
    cleanup()

    renderTable({ rows: [GYM], onMove: vi.fn(), moveLabel: 'Move' })
    expect(screen.getByTestId<HTMLButtonElement>('recurring-move-btn').disabled).toBe(false)
  })

  it('Delete asks first, then calls onDelete with that row item on confirm', () => {
    const h = renderTable({ rows: [NETFLIX, GYM] })

    fireEvent.click(within(rowOf('Gym')).getByTestId('recurring-delete-btn'))

    expect(screen.getByTestId('recurring-delete-description').textContent).toBe(
      translate('en', 'recurring.row.deleteQuestion', { name: 'Gym' }),
    )
    expect(screen.getByTestId('recurring-delete-description').textContent).toContain(
      'Past transactions are kept.',
    )
    expect(h.onDelete).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('recurring-delete-confirm'))
    expect(h.onDelete).toHaveBeenCalledTimes(1)
    expect(h.onDelete).toHaveBeenCalledWith(GYM)
  })

  it('the delete question names the row it was opened from', () => {
    renderTable({ rows: [NETFLIX, GYM] })

    fireEvent.click(within(rowOf('Netflix')).getByTestId('recurring-delete-btn'))

    expect(screen.getByTestId('recurring-delete-description').textContent).toContain(
      'Netflix',
    )
    expect(screen.getByTestId('recurring-delete-description').textContent).not.toContain(
      'Gym',
    )
  })

  it('disables all four buttons when readOnly', () => {
    renderTable({ rows: [GYM], readOnly: true, onMove: vi.fn(), moveLabel: 'Move' })

    for (const id of [
      'recurring-edit-btn',
      'recurring-pause-btn',
      'recurring-move-btn',
      'recurring-delete-btn',
    ]) {
      expect(screen.getByTestId<HTMLButtonElement>(id).disabled, id).toBe(true)
    }
  })

  it('disables all four buttons while busy', () => {
    renderTable({ rows: [GYM], isBusy: true, onMove: vi.fn(), moveLabel: 'Move' })

    for (const id of [
      'recurring-edit-btn',
      'recurring-pause-btn',
      'recurring-move-btn',
      'recurring-delete-btn',
    ]) {
      expect(screen.getByTestId<HTMLButtonElement>(id).disabled, id).toBe(true)
    }
  })

  it('leaves the buttons enabled otherwise', () => {
    renderTable({ rows: [GYM], onMove: vi.fn(), moveLabel: 'Move' })

    for (const id of [
      'recurring-edit-btn',
      'recurring-pause-btn',
      'recurring-move-btn',
      'recurring-delete-btn',
    ]) {
      expect(screen.getByTestId<HTMLButtonElement>(id).disabled, id).toBe(false)
    }
  })
})

describe('RecurringTable: loading and empty states', () => {
  it('shows one spinner row while loading, and no data rows', () => {
    renderTable({ rows: [], isLoading: true })

    expect(screen.getAllByTestId('recurring-loading')).toHaveLength(1)
    expect(screen.queryByTestId('recurring-row')).toBeNull()
    expect(screen.queryByTestId('recurring-empty')).toBeNull()
  })

  it('shows neither the spinner nor the empty state when there are rows', () => {
    renderTable()

    expect(screen.queryByTestId('recurring-loading')).toBeNull()
    expect(screen.queryByTestId('recurring-empty')).toBeNull()
  })

  it.each(['active', 'paused', 'ended'] as const)(
    'with no items at all, the %s tab shows "No recurring items yet" and an Add button',
    (tab) => {
      const h = renderTable({ rows: [], tab, hasAnyItems: false })

      expect(screen.getByTestId('recurring-empty').textContent).toContain(
        translate('en', 'recurring.empty'),
      )
      expect(screen.getByTestId('recurring-empty').textContent).toContain(
        'No recurring items yet',
      )
      const add = screen.getByTestId<HTMLButtonElement>('recurring-empty-add')
      expect(add.textContent).toContain(translate('en', 'recurring.addTitle'))
      fireEvent.click(add)
      expect(h.onAdd).toHaveBeenCalledTimes(1)
    },
  )

  it('the empty Add button is disabled when readOnly', () => {
    const h = renderTable({ rows: [], hasAnyItems: false, readOnly: true })

    const add = screen.getByTestId<HTMLButtonElement>('recurring-empty-add')
    expect(add.disabled).toBe(true)
    fireEvent.click(add)
    expect(h.onAdd).not.toHaveBeenCalled()
  })

  it('an empty Paused tab with items elsewhere says "No paused items" and has no Add button', () => {
    renderTable({ rows: [], tab: 'paused', hasAnyItems: true })

    expect(screen.getByTestId('recurring-empty').textContent).toContain(
      translate('en', 'recurring.emptyPaused'),
    )
    expect(screen.queryByTestId('recurring-empty-add')).toBeNull()
  })

  it('an empty Ended tab with items elsewhere says "No ended items" and has no Add button', () => {
    renderTable({ rows: [], tab: 'ended', hasAnyItems: true })

    const text = screen.getByTestId('recurring-empty').textContent
    expect(text).toContain(translate('en', 'recurring.emptyEnded'))
    expect(text).not.toContain(translate('en', 'recurring.emptyPaused'))
    expect(screen.queryByTestId('recurring-empty-add')).toBeNull()
  })

  it('an empty Active tab with items elsewhere shows the plain empty text and no Add button', () => {
    renderTable({ rows: [], tab: 'active', hasAnyItems: true })

    expect(screen.getByTestId('recurring-empty').textContent).toContain(
      translate('en', 'recurring.empty'),
    )
    expect(screen.queryByTestId('recurring-empty-add')).toBeNull()
  })
})

describe('RecurringTable in Ukrainian', () => {
  const CYRILLIC = /[Ѐ-ӿ]/

  function renderUk(overrides: Partial<RecurringTableProps> = {}) {
    setLang('uk', { persist: false })
    return render(
      <I18nProvider initialLang="uk">
        <RecurringTable
          rows={[NETFLIX]}
          tab="active"
          today={TODAY}
          isLoading={false}
          hasAnyItems
          nextPaymentId="e2"
          categoryOf={categoryOf}
          isBusy={false}
          onAdd={vi.fn()}
          onEdit={vi.fn()}
          onTogglePaused={vi.fn()}
          onDelete={vi.fn()}
          {...overrides}
        />
      </I18nProvider>,
    )
  }

  it('writes the date, amount, badges and button labels in Ukrainian', () => {
    renderUk()

    expect(screen.getByTestId('recurring-row-next').textContent).toContain(
      formatNextDate('2026-12-10', TODAY, 'uk'),
    )
    expect(screen.getByTestId('recurring-row-amount').textContent).toContain('грн')
    expect(screen.getByTestId('recurring-row-next-badge').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('recurring-row-kind').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('recurring-row-frequency').textContent).toBe(
      describeFrequency(NETFLIX),
    )
    expect(screen.getByTestId('recurring-edit-btn').getAttribute('aria-label')).toMatch(
      CYRILLIC,
    )
    expect(screen.getByTestId('recurring-edit-btn').getAttribute('title')).toMatch(CYRILLIC)
    expect(screen.getByTestId('recurring-row-next-badge').textContent).not.toBe(
      translate('en', 'recurring.nextBadge'),
    )
  })

  it('writes the empty states in Ukrainian', () => {
    renderUk({ rows: [], tab: 'paused' })

    expect(screen.getByTestId('recurring-empty').textContent).toMatch(CYRILLIC)
    expect(screen.getByTestId('recurring-empty').textContent).not.toContain(
      'No paused items',
    )
  })
})
