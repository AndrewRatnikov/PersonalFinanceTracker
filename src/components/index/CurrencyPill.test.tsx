// No CONTRACT_GAPs: CurrencyPill props, the four test ids (pill, list, option,
// dismiss, with the add-entry prefix) and the behaviour are specified in the
// plan (Approach 2) and the Interface Contract (Component: CurrencyPill).
//
// The harness puts an Amount-like input (add-entry-amount) and a Save-like
// button (add-entry-save) next to the pill: the first shows which element keeps
// focus, the second proves that a tap outside the open list never reaches the
// control underneath. Pointer events are checked through the return value of
// fireEvent (false = preventDefault was called).

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Currency } from '@/lib/domain'
import { setLang } from '@/i18n/core'
import { CurrencyPill } from '@/components/index/CurrencyPill'

interface HarnessProps {
  value?: Currency
  disabled?: boolean
  onChange?: (currency: Currency) => void
  onSave?: () => void
}

function Harness({
  value = 'UAH',
  disabled,
  onChange = () => {},
  onSave = () => {},
}: HarnessProps) {
  return (
    <div>
      <input data-testid="add-entry-amount" />
      <CurrencyPill
        testIdPrefix="add-entry"
        value={value}
        onChange={onChange}
        disabled={disabled}
      />
      <button type="button" data-testid="add-entry-save" onClick={onSave}>
        Save
      </button>
      <button type="button">Elsewhere</button>
    </div>
  )
}

function setup(props: HarnessProps = {}) {
  const onChange = vi.fn<(currency: Currency) => void>()
  const onSave = vi.fn()
  const view = render(<Harness onChange={onChange} onSave={onSave} {...props} />)
  return { onChange, onSave, ...view }
}

const pill = () => screen.getByTestId<HTMLButtonElement>('add-entry-currency-pill')
const list = () => screen.queryByTestId('add-entry-currency-list')
const options = () => screen.getAllByTestId('add-entry-currency-option')
const amount = () => screen.getByTestId<HTMLInputElement>('add-entry-amount')
const optionOf = (code: Currency) => {
  const found = options().find((o) => o.getAttribute('data-value') === code)
  if (!found) throw new Error(`no option ${code}`)
  return found
}

function active(): Element {
  const el = document.activeElement
  if (!el) throw new Error('nothing is focused')
  return el
}

// A pointer tap: the browser sends pointerdown, mousedown, then click. The
// first two must not move focus (preventDefault).
function tap(el: Element): { pointerPrevented: boolean; mousePrevented: boolean } {
  const pointerPrevented = !fireEvent.pointerDown(el)
  const mousePrevented = !fireEvent.mouseDown(el)
  fireEvent.click(el)
  return { pointerPrevented, mousePrevented }
}

beforeEach(() => {
  setLang('en', { persist: false })
})

afterEach(() => {
  cleanup()
})

describe('CurrencyPill: the closed pill', () => {
  it('is a button that shows the code and is named "Currency: {code}"', () => {
    setup({ value: 'UAH' })

    expect(pill().tagName).toBe('BUTTON')
    expect(pill().type).toBe('button')
    expect(pill().textContent).toContain('UAH')
    expect(pill().getAttribute('aria-label')).toBe('Currency: UAH')
    expect(pill().getAttribute('aria-haspopup')).toBe('listbox')
    expect(pill().getAttribute('aria-expanded')).toBe('false')
    expect(list()).toBeNull()
    expect(screen.queryByTestId('add-entry-currency-dismiss')).toBeNull()
  })

  it('follows the value', () => {
    setup({ value: 'EUR' })

    expect(pill().textContent).toContain('EUR')
    expect(pill().textContent).not.toContain('UAH')
    expect(pill().getAttribute('aria-label')).toBe('Currency: EUR')
  })

  it('is named in Ukrainian', () => {
    setLang('uk', { persist: false })

    setup({ value: 'USD' })

    expect(pill().getAttribute('aria-label')).toBe('Валюта: USD')
  })

  it('can be disabled, and then does not open', () => {
    setup({ disabled: true })

    expect(pill().disabled).toBe(true)
    fireEvent.click(pill())

    expect(list()).toBeNull()
  })

  it('is enabled by default', () => {
    setup()

    expect(pill().disabled).toBe(false)
  })
})

describe('CurrencyPill: the open list', () => {
  it('opens a listbox with UAH, USD and EUR in that order, the current one selected', () => {
    setup({ value: 'USD' })

    fireEvent.click(pill())

    const listbox = screen.getByTestId('add-entry-currency-list')
    expect(listbox.getAttribute('role')).toBe('listbox')
    expect(listbox.getAttribute('aria-label')).toBe('Currency')
    expect(pill().getAttribute('aria-expanded')).toBe('true')
    expect(pill().getAttribute('aria-controls')).toBe(listbox.id)
    expect(listbox.id).not.toBe('')
    expect(options().map((o) => o.getAttribute('data-value'))).toEqual(['UAH', 'USD', 'EUR'])
    expect(options().every((o) => o.getAttribute('role') === 'option')).toBe(true)
    expect(options().map((o) => o.getAttribute('aria-selected'))).toEqual([
      'false',
      'true',
      'false',
    ])
    expect(options().map((o) => o.textContent)).toEqual([
      expect.stringContaining('UAH'),
      expect.stringContaining('USD'),
      expect.stringContaining('EUR'),
    ])
  })

  it('marks another current code as selected', () => {
    setup({ value: 'EUR' })

    fireEvent.click(pill())

    expect(options().map((o) => o.getAttribute('aria-selected'))).toEqual([
      'false',
      'false',
      'true',
    ])
  })

  it('renders a transparent, hidden outside-tap catcher while open only', () => {
    setup()
    expect(screen.queryByTestId('add-entry-currency-dismiss')).toBeNull()

    fireEvent.click(pill())

    expect(screen.getByTestId('add-entry-currency-dismiss').getAttribute('aria-hidden')).toBe(
      'true',
    )
  })

  it('lists the options in Ukrainian with a Ukrainian listbox name', () => {
    setLang('uk', { persist: false })
    setup()

    fireEvent.click(pill())

    expect(screen.getByTestId('add-entry-currency-list').getAttribute('aria-label')).toBe('Валюта')
  })
})

describe('CurrencyPill: choosing', () => {
  it.each(['USD', 'EUR'] as const)('choosing %s reports it and closes the list', (code) => {
    const { onChange } = setup({ value: 'UAH' })
    fireEvent.click(pill())

    tap(optionOf(code))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(code)
    expect(list()).toBeNull()
    expect(screen.queryByTestId('add-entry-currency-dismiss')).toBeNull()
    expect(pill().getAttribute('aria-expanded')).toBe('false')
  })

  it('choosing the current code still reports it (it counts as a tap)', () => {
    const { onChange } = setup({ value: 'UAH' })
    fireEvent.click(pill())

    tap(optionOf('UAH'))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('UAH')
    expect(list()).toBeNull()
  })
})

describe('CurrencyPill: dismissing without a change', () => {
  it('a second tap on the pill closes the list', () => {
    const { onChange } = setup()
    fireEvent.click(pill())
    expect(list()).toBeTruthy()

    fireEvent.click(pill())

    expect(list()).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('Escape closes the list', () => {
    const { onChange } = setup()
    fireEvent.click(pill())

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(list()).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('other keys do not close the list', () => {
    setup()
    fireEvent.click(pill())

    fireEvent.keyDown(document, { key: 'a' })

    expect(list()).toBeTruthy()
  })

  it('a tap on the outside catcher closes the list and nothing else acts', () => {
    const { onChange, onSave } = setup()
    fireEvent.click(pill())

    const pointerPrevented = !fireEvent.pointerDown(screen.getByTestId('add-entry-currency-dismiss'))
    const mousePrevented = !fireEvent.mouseDown(screen.getByTestId('add-entry-currency-dismiss'))
    // The catcher closes on click, not on pointerdown.
    expect(list()).toBeTruthy()
    fireEvent.click(screen.getByTestId('add-entry-currency-dismiss'))

    expect(pointerPrevented).toBe(true)
    expect(mousePrevented).toBe(true)
    expect(list()).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
    expect(onSave).not.toHaveBeenCalled()
  })
})

describe('CurrencyPill: focus with a pointer', () => {
  it('a tap on the pill does not move focus: Amount keeps it, before and after a choice', () => {
    const { onChange } = setup()
    act(() => amount().focus())
    expect(active()).toBe(amount())

    const pillTap = tap(pill())

    expect(pillTap).toEqual({ pointerPrevented: true, mousePrevented: true })
    expect(list()).toBeTruthy()
    expect(active()).toBe(amount())

    const optionTap = tap(optionOf('EUR'))

    expect(optionTap).toEqual({ pointerPrevented: true, mousePrevented: true })
    expect(onChange).toHaveBeenCalledWith('EUR')
    expect(list()).toBeNull()
    expect(active()).toBe(amount())
  })

  it('keeps focus on Amount after a dismiss by the second tap', () => {
    setup()
    act(() => amount().focus())

    tap(pill())
    tap(pill())

    expect(list()).toBeNull()
    expect(active()).toBe(amount())
  })

  it('keeps focus on Amount after a dismiss by the outside catcher', () => {
    setup()
    act(() => amount().focus())
    tap(pill())

    tap(screen.getByTestId('add-entry-currency-dismiss'))

    expect(list()).toBeNull()
    expect(active()).toBe(amount())
  })

  it('focuses nothing when nothing had focus', () => {
    setup()
    expect(active()).toBe(document.body)

    tap(pill())
    expect(active()).toBe(document.body)

    tap(optionOf('USD'))
    expect(active()).toBe(document.body)
  })
})

describe('CurrencyPill: focus with the keyboard', () => {
  function openWithKeyboard(key: string) {
    act(() => pill().focus())
    const notPrevented = fireEvent.keyDown(pill(), { key })
    return notPrevented
  }

  it.each(['Enter', ' ', 'ArrowDown'])('%j opens the list and focuses the selected option', (key) => {
    setup({ value: 'USD' })

    const notPrevented = openWithKeyboard(key)

    expect(notPrevented).toBe(false)
    expect(list()).toBeTruthy()
    expect(active()).toBe(optionOf('USD'))
  })

  it('focuses the option of the current code, whichever it is', () => {
    setup({ value: 'EUR' })

    openWithKeyboard('Enter')

    expect(active()).toBe(optionOf('EUR'))
    expect(active()).not.toBe(optionOf('USD'))
  })

  it('other keys do not open the list', () => {
    setup()

    openWithKeyboard('a')

    expect(list()).toBeNull()
  })

  it('arrow keys move between options and stop at the ends; Home and End jump', () => {
    setup({ value: 'USD' })
    openWithKeyboard('Enter')

    fireEvent.keyDown(active(), { key: 'ArrowDown' })
    expect(active()).toBe(optionOf('EUR'))
    fireEvent.keyDown(active(), { key: 'ArrowDown' })
    expect(active()).toBe(optionOf('EUR'))
    fireEvent.keyDown(active(), { key: 'ArrowUp' })
    expect(active()).toBe(optionOf('USD'))
    fireEvent.keyDown(active(), { key: 'ArrowUp' })
    expect(active()).toBe(optionOf('UAH'))
    fireEvent.keyDown(active(), { key: 'ArrowUp' })
    expect(active()).toBe(optionOf('UAH'))
    fireEvent.keyDown(active(), { key: 'End' })
    expect(active()).toBe(optionOf('EUR'))
    fireEvent.keyDown(active(), { key: 'Home' })
    expect(active()).toBe(optionOf('UAH'))
  })

  it.each(['Enter', ' '])('%j on a focused option chooses it and returns focus to the pill', (key) => {
    const { onChange } = setup({ value: 'UAH' })
    openWithKeyboard('Enter')
    fireEvent.keyDown(active(), { key: 'ArrowDown' })
    expect(active()).toBe(optionOf('USD'))

    fireEvent.keyDown(active(), { key })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('USD')
    expect(list()).toBeNull()
    expect(active()).toBe(pill())
  })

  it('choosing another option chooses that one', () => {
    const { onChange } = setup({ value: 'UAH' })
    openWithKeyboard('Enter')

    fireEvent.keyDown(active(), { key: 'End' })
    fireEvent.keyDown(active(), { key: 'Enter' })

    expect(onChange).toHaveBeenCalledWith('EUR')
  })

  it('Escape closes with no change and returns focus to the pill', () => {
    const { onChange } = setup()
    openWithKeyboard('Enter')

    fireEvent.keyDown(active(), { key: 'Escape' })

    expect(list()).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
    expect(active()).toBe(pill())
  })

  it('a click on an option while in keyboard mode chooses it and refocuses the pill', () => {
    const { onChange } = setup()
    openWithKeyboard('Enter')

    fireEvent.click(optionOf('EUR'))

    expect(onChange).toHaveBeenCalledWith('EUR')
    expect(active()).toBe(pill())
  })

  it('Tab out of the list closes it with no change and does not pull focus back', () => {
    const { onChange } = setup()
    openWithKeyboard('Enter')
    const outside = screen.getByText('Elsewhere')

    act(() => outside.focus())

    expect(list()).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
    expect(active()).toBe(outside)
  })
})

describe('CurrencyPill: disabled while open', () => {
  it('stays open and keeps the button disabled when it becomes disabled', () => {
    const onChange = vi.fn<(currency: Currency) => void>()
    const view = render(<Harness onChange={onChange} />)
    fireEvent.click(pill())
    expect(list()).toBeTruthy()

    view.rerender(<Harness onChange={onChange} disabled />)

    expect(pill().disabled).toBe(true)
    expect(list()).toBeTruthy()
  })
})
