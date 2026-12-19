// No CONTRACT_GAPs: props and selectors of PeriodBar are in the Interface
// Contract. The Custom inputs are <input type="date">; jsdom sanitises a value
// that is not a real date to '', so the "invalid date" message is covered in
// analyticsPeriod.test.ts (validateCustomRange) and here only through the
// messages an input can actually produce (both dates, start after end, end in
// the future).
// Mobile-layout run: the "wrapping preset group" block asserts class tokens
// (jsdom has no layout).

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AnalyticsSearch, Period, PresetId } from '@/lib/analyticsPeriod'
import { setLang, translate } from '@/i18n/core'
import { formatDateRange } from '@/i18n/format'
import { PRESETS, presetPeriod, presetSearch } from '@/lib/analyticsPeriod'
import PeriodBar from '@/components/analytics/PeriodBar'

const TODAY = '2026-12-04'
const DEC: Period = { from: '2026-12-01', to: TODAY }
const NOV: Period = { from: '2026-11-01', to: '2026-11-30' }

function renderBar(period: Period, today = TODAY) {
  const onChange = vi.fn<(next: AnalyticsSearch) => void>()
  render(<PeriodBar period={period} today={today} onChange={onChange} />)
  return onChange
}

const chip = (id: PresetId | 'custom') => screen.getByTestId(`analytics-preset-${id}`)
const pressed = (id: PresetId | 'custom') => chip(id).getAttribute('aria-pressed')

beforeEach(() => {
  setLang('en', { persist: false })
})

afterEach(() => {
  cleanup()
  setLang('en', { persist: false })
})

describe('PeriodBar label', () => {
  it('shows the period label and, while in progress, the "so far" sub-label', () => {
    renderBar(DEC)

    expect(screen.getByTestId('analytics-period-bar')).toBeTruthy()
    expect(screen.getByTestId('analytics-period-label').textContent).toBe('December 2026')
    expect(screen.getByTestId('analytics-period-sublabel').textContent).toBe(
      translate('en', 'analytics.period.soFar', {
        range: formatDateRange('2026-12-01', '2026-12-04', false, 'en'),
      }),
    )
    expect(screen.getByTestId('analytics-period-sublabel').textContent).toBe('1–4 Dec · so far')
  })

  it('has no sub-label for a complete period', () => {
    renderBar(NOV)

    expect(screen.getByTestId('analytics-period-label').textContent).toBe('November 2026')
    expect(screen.queryByTestId('analytics-period-sublabel')).toBeNull()
  })

  it('shows a date range label for a custom range', () => {
    renderBar({ from: '2026-09-01', to: '2026-10-20' })

    expect(screen.getByTestId('analytics-period-label').textContent).toBe('1 Sep – 20 Oct 2026')
  })
})

describe('PeriodBar arrows', () => {
  it('both arrows have accessible names', () => {
    renderBar(NOV)

    expect(screen.getByTestId('analytics-period-prev').getAttribute('aria-label')).toBe(
      'Previous period',
    )
    expect(screen.getByTestId('analytics-period-next').getAttribute('aria-label')).toBe(
      'Next period',
    )
  })

  it('the previous arrow moves back by the period size', () => {
    const onChange = renderBar(DEC)

    fireEvent.click(screen.getByTestId('analytics-period-prev'))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ from: '2026-11-01', to: '2026-11-30' })
  })

  it('the previous arrow is never disabled', () => {
    renderBar(DEC)
    expect(screen.getByTestId<HTMLButtonElement>('analytics-period-prev').disabled).toBe(false)
  })

  it('the next arrow is disabled while the period includes today and does nothing', () => {
    const onChange = renderBar(DEC)

    const next = screen.getByTestId<HTMLButtonElement>('analytics-period-next')
    expect(next.disabled).toBe(true)
    fireEvent.click(next)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('the next arrow moves forward and ends the new period on today', () => {
    const onChange = renderBar(NOV)

    const next = screen.getByTestId<HTMLButtonElement>('analytics-period-next')
    expect(next.disabled).toBe(false)
    fireEvent.click(next)

    expect(onChange).toHaveBeenCalledWith({ from: '2026-12-01', to: TODAY })
  })

  it('arrows follow the kind of period: 3 months move by 3, a year by a year', () => {
    const three = renderBar({ from: '2026-07-01', to: '2026-09-30' })
    fireEvent.click(screen.getByTestId('analytics-period-prev'))
    expect(three).toHaveBeenCalledWith({ from: '2026-04-01', to: '2026-06-30' })
    cleanup()

    const year = renderBar({ from: '2025-01-01', to: '2025-12-31' })
    fireEvent.click(screen.getByTestId('analytics-period-prev'))
    expect(year).toHaveBeenCalledWith({ from: '2024-01-01', to: '2024-12-31' })
  })
})

describe('PeriodBar preset chips', () => {
  it('renders the chips in the documented order with their copy', () => {
    renderBar(DEC)

    const ids = PRESETS.map((p) => `analytics-preset-${p}`)
    const all = [...ids, 'analytics-preset-custom'].map((id) => screen.getByTestId(id))
    for (let i = 1; i < all.length; i += 1) {
      expect(
        all[i - 1].compareDocumentPosition(all[i]) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
    }
    expect(chip('this-month').textContent).toBe('This month')
    expect(chip('last-month').textContent).toBe('Last month')
    expect(chip('three-months').textContent).toBe('3 months')
    expect(chip('year-to-date').textContent).toBe('Year to date')
    expect(chip('twelve-months').textContent).toBe('12 months')
    expect(chip('custom').textContent).toBe('Custom')
  })

  it.each(PRESETS)('clicking %s reports that preset', (preset) => {
    const today = '2026-09-15'
    const onChange = renderBar(presetPeriod('last-month', today), today)

    fireEvent.click(chip(preset))

    expect(onChange).toHaveBeenCalledWith(presetSearch(preset, today))
  })

  it('This month reports an empty search so the period stays live', () => {
    const onChange = renderBar(NOV)

    fireEvent.click(chip('this-month'))

    expect(onChange).toHaveBeenCalledWith({})
  })

  it('other presets report literal dates', () => {
    const today = '2026-09-15'
    const onChange = renderBar(presetPeriod('this-month', today), today)

    fireEvent.click(chip('three-months'))
    expect(onChange).toHaveBeenLastCalledWith({ from: '2026-07-01', to: today })

    fireEvent.click(chip('twelve-months'))
    expect(onChange).toHaveBeenLastCalledWith({ from: '2025-10-01', to: today })
  })

  it('highlights the preset that matches the period and no other', () => {
    renderBar(DEC)

    expect(pressed('this-month')).toBe('true')
    for (const id of ['last-month', 'three-months', 'year-to-date', 'twelve-months', 'custom'] as const) {
      expect(pressed(id), id).toBe('false')
    }
  })

  it('a different period highlights a different chip', () => {
    renderBar(NOV)

    expect(pressed('last-month')).toBe('true')
    expect(pressed('this-month')).toBe('false')
  })

  it('in December Year to date is highlighted, not 12 months', () => {
    renderBar({ from: '2026-01-01', to: TODAY })

    expect(pressed('year-to-date')).toBe('true')
    expect(pressed('twelve-months')).toBe('false')
  })

  it('highlights nothing when no preset matches', () => {
    renderBar({ from: '2026-10-01', to: '2026-10-31' })

    for (const id of [...PRESETS, 'custom'] as const) {
      expect(pressed(id), id).toBe('false')
    }
  })
})

describe('PeriodBar preset group wraps instead of scrolling', () => {
  const tokens = (el: Element) =>
    (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

  it('is a wrapping flex group that never grows past its container', () => {
    renderBar(DEC)

    const group = screen.getByTestId('analytics-preset-group')
    expect(group.getAttribute('role')).toBe('group')
    for (const token of ['flex', 'w-fit', 'max-w-full', 'flex-wrap', 'gap-1', 'rounded-lg', 'bg-muted', 'p-1']) {
      expect(tokens(group), token).toContain(token)
    }
  })

  it('holds every preset and the Custom chip, all still buttons with aria-pressed', () => {
    renderBar(DEC)

    const group = screen.getByTestId('analytics-preset-group')
    for (const id of [...PRESETS, 'custom'] as const) {
      const el = chip(id)
      expect(group.contains(el), id).toBe(true)
      expect(el.tagName).toBe('BUTTON')
      expect(el.getAttribute('aria-pressed'), id).not.toBeNull()
    }
  })

  it('no element of the bar scrolls sideways', () => {
    renderBar(DEC)
    fireEvent.click(chip('custom'))

    const bar = screen.getByTestId('analytics-period-bar')
    expect(bar.innerHTML).not.toContain('overflow-x-auto')
    expect(bar.querySelectorAll('[class*="overflow-x"]')).toHaveLength(0)
  })

  it('the group wrapper can shrink', () => {
    renderBar(DEC)

    const wrapper = screen.getByTestId('analytics-preset-group').parentElement
    if (!wrapper) throw new Error('no wrapper')
    expect(tokens(wrapper)).toContain('min-w-0')
    expect(tokens(wrapper)).not.toContain('overflow-x-auto')
    expect(tokens(wrapper)).not.toContain('-mx-1')
  })
})

describe('PeriodBar Custom range', () => {
  it('has no inputs until Custom is clicked', () => {
    renderBar(DEC)

    expect(screen.queryByTestId('analytics-custom-from')).toBeNull()
    expect(screen.queryByTestId('analytics-custom-to')).toBeNull()
  })

  it('Custom opens the From and To inputs prefilled with the current period and is highlighted', () => {
    renderBar(NOV)

    fireEvent.click(chip('custom'))

    const from = screen.getByTestId<HTMLInputElement>('analytics-custom-from')
    const to = screen.getByTestId<HTMLInputElement>('analytics-custom-to')
    expect(from.type).toBe('date')
    expect(to.type).toBe('date')
    expect(from.value).toBe('2026-11-01')
    expect(to.value).toBe('2026-11-30')
    expect(pressed('custom')).toBe('true')
    expect(pressed('last-month')).toBe('false')
  })

  it('the date inputs are 16 px below sm and 14 px from sm up', () => {
    renderBar(DEC)
    fireEvent.click(chip('custom'))

    for (const id of ['analytics-custom-from', 'analytics-custom-to']) {
      const classes = (screen.getByTestId(id).getAttribute('class') ?? '').split(/\s+/)
      expect(classes, id).toContain('text-base')
      expect(classes, id).toContain('sm:text-sm')
      expect(classes, id).not.toContain('text-sm')
    }
  })

  it('a valid range is reported with literal dates', () => {
    const onChange = renderBar(DEC)
    fireEvent.click(chip('custom'))

    fireEvent.change(screen.getByTestId('analytics-custom-from'), {
      target: { value: '2026-11-10' },
    })

    expect(onChange).toHaveBeenLastCalledWith({ from: '2026-11-10', to: TODAY })
    expect(screen.queryByTestId('analytics-custom-error')).toBeNull()

    fireEvent.change(screen.getByTestId('analytics-custom-to'), {
      target: { value: '2026-11-20' },
    })
    expect(onChange).toHaveBeenLastCalledWith({ from: '2026-11-10', to: '2026-11-20' })
  })

  it('a start after the end shows the message and reports nothing', () => {
    const onChange = renderBar(DEC)
    fireEvent.click(chip('custom'))

    fireEvent.change(screen.getByTestId('analytics-custom-from'), {
      target: { value: '2026-12-10' },
    })

    expect(screen.getByTestId('analytics-custom-error').textContent).toBe(
      translate('en', 'analytics.filters.startAfterEnd'),
    )
    expect(onChange).not.toHaveBeenCalled()
  })

  it('an end in the future shows its own message', () => {
    const onChange = renderBar(DEC)
    fireEvent.click(chip('custom'))

    fireEvent.change(screen.getByTestId('analytics-custom-to'), {
      target: { value: '2026-12-30' },
    })

    expect(screen.getByTestId('analytics-custom-error').textContent).toBe(
      translate('en', 'analytics.filters.endInFuture'),
    )
    expect(onChange).not.toHaveBeenCalled()
  })

  it('an empty date asks for both dates, and fixing it clears the message', () => {
    const onChange = renderBar(DEC)
    fireEvent.click(chip('custom'))

    fireEvent.change(screen.getByTestId('analytics-custom-from'), { target: { value: '' } })
    expect(screen.getByTestId('analytics-custom-error').textContent).toBe(
      translate('en', 'analytics.filters.bothDates'),
    )
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.change(screen.getByTestId('analytics-custom-from'), {
      target: { value: '2026-12-02' },
    })
    expect(screen.queryByTestId('analytics-custom-error')).toBeNull()
    expect(onChange).toHaveBeenLastCalledWith({ from: '2026-12-02', to: TODAY })
  })
})

describe('PeriodBar in Ukrainian', () => {
  it('the chips, the arrows and the sub-label are Ukrainian', () => {
    setLang('uk', { persist: false })
    renderBar(DEC)

    expect(chip('this-month').textContent).toBe(translate('uk', 'analytics.period.thisMonth'))
    expect(chip('custom').textContent).toBe('Свій період')
    expect(screen.getByTestId('analytics-period-prev').getAttribute('aria-label')).toBe(
      'Попередній період',
    )
    expect(screen.getByTestId('analytics-period-sublabel').textContent).toContain('поки що')
  })
})
