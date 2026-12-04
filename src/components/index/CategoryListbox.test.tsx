// CONTRACT_GAP: which option is active right after the list opens is not
//   specified, so every keyboard test first moves the active option with Home
//   or End, which the contract does specify.
// CONTRACT_GAP: whether ArrowDown wraps past the last option is not specified;
//   it is not asserted.
//
// The listbox may be built on a Radix Popover (portal, Popper). jsdom has no
// ResizeObserver or scrollIntoView, which a browser always has, so both are
// stubbed. Keyboard events go to the listbox element (or the trigger while
// closed); "outside" clicks go to document.body.

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Category } from '@/lib/domain'
import { setLang } from '@/i18n/core'
import { CategoryListbox } from '@/components/index/CategoryListbox'

const CATEGORIES: Array<Category> = [
  { id: 'c1', name: 'Food', icon: '🍔' },
  { id: 'c2', name: 'Coffee', icon: '☕' },
  { id: 'c3', name: 'Transport', icon: '🚌' },
]

class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  setLang('en', { persist: false })
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  Element.prototype.scrollIntoView = vi.fn()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function renderListbox(
  props: Partial<React.ComponentProps<typeof CategoryListbox>> = {},
) {
  const onChange = vi.fn<(id: string) => void>()
  render(
    <CategoryListbox
      testIdPrefix="add-entry"
      categories={CATEGORIES}
      value="c1"
      onChange={onChange}
      {...props}
    />,
  )
  return { onChange }
}

function Controlled({ onChange }: { onChange: (id: string) => void }) {
  const [value, setValue] = useState('c1')
  return (
    <CategoryListbox
      testIdPrefix="add-entry"
      categories={CATEGORIES}
      value={value}
      onChange={(id) => {
        setValue(id)
        onChange(id)
      }}
    />
  )
}

const trigger = () => screen.getByTestId<HTMLButtonElement>('add-entry-category')
const list = () => screen.getByTestId('add-entry-category-list')
const options = () => screen.getAllByTestId('add-entry-category-option')

function open() {
  fireEvent.click(trigger())
  return list()
}

describe('CategoryListbox closed', () => {
  it('shows the selected icon and name on a button that opens a listbox', () => {
    renderListbox({ value: 'c2' })

    expect(trigger().tagName).toBe('BUTTON')
    expect(trigger().type).toBe('button')
    expect(trigger().getAttribute('aria-haspopup')).toBe('listbox')
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
    expect(trigger().textContent).toContain('Coffee')
    expect(trigger().textContent).toContain('☕')
    expect(trigger().textContent).not.toContain('Food')
  })

  it('follows the value it is given', () => {
    const { onChange } = renderListbox({ value: 'c3' })

    expect(trigger().textContent).toContain('Transport')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('renders no list while closed', () => {
    renderListbox()

    expect(screen.queryByTestId('add-entry-category-list')).toBeNull()
    expect(screen.queryAllByTestId('add-entry-category-option')).toHaveLength(0)
  })

  it('uses the trigger id for a label', () => {
    renderListbox({ id: 'category-field' })

    expect(trigger().id).toBe('category-field')
  })

  it('uses the test id prefix it is given', () => {
    render(
      <CategoryListbox
        testIdPrefix="other"
        categories={CATEGORIES}
        value="c1"
        onChange={() => undefined}
      />,
    )

    expect(screen.getByTestId('other-category')).toBeTruthy()
    expect(screen.queryByTestId('add-entry-category')).toBeNull()
  })
})

describe('CategoryListbox open', () => {
  it('opens on click: expanded trigger, a listbox with one option per category', () => {
    renderListbox()

    const box = open()

    expect(trigger().getAttribute('aria-expanded')).toBe('true')
    expect(box.getAttribute('role')).toBe('listbox')
    expect(options()).toHaveLength(3)
    expect(options().map((o) => o.getAttribute('data-value'))).toEqual(['c1', 'c2', 'c3'])
    for (const option of options()) expect(option.getAttribute('role')).toBe('option')
  })

  it('shows the icon and the name in each option', () => {
    renderListbox()
    open()

    expect(options()[1].textContent).toContain('☕')
    expect(options()[1].textContent).toContain('Coffee')
    expect(options()[2].textContent).toContain('Transport')
  })

  it('marks only the selected option with aria-selected', () => {
    renderListbox({ value: 'c2' })
    open()

    expect(options().map((o) => o.getAttribute('aria-selected'))).toEqual([
      'false',
      'true',
      'false',
    ])
  })

  it('marks no option when nothing is selected', () => {
    renderListbox({ value: '' })
    open()

    expect(options().map((o) => o.getAttribute('aria-selected'))).toEqual([
      'false',
      'false',
      'false',
    ])
  })

  it('opens with ArrowDown and with Enter on the closed trigger', () => {
    renderListbox()

    fireEvent.keyDown(trigger(), { key: 'ArrowDown' })
    expect(screen.getByTestId('add-entry-category-list')).toBeTruthy()
    cleanup()

    renderListbox()
    fireEvent.keyDown(trigger(), { key: 'Enter' })
    expect(screen.getByTestId('add-entry-category-list')).toBeTruthy()
  })

  it('lists the categories it is given', () => {
    renderListbox({ categories: [CATEGORIES[2], CATEGORIES[0]], value: 'c3' })
    open()

    expect(options().map((o) => o.getAttribute('data-value'))).toEqual(['c3', 'c1'])
  })
})

describe('CategoryListbox choosing', () => {
  it('a click on an option reports its id, closes the list and focuses the trigger', async () => {
    const { onChange } = renderListbox()
    open()

    fireEvent.click(options()[1])

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('c2')
    await waitFor(() => {
      expect(screen.queryByTestId('add-entry-category-list')).toBeNull()
    })
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger())
    })
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
  })

  it('a different option reports a different id', () => {
    const { onChange } = renderListbox()
    open()

    fireEvent.click(options()[2])

    expect(onChange).toHaveBeenCalledWith('c3')
    expect(onChange).not.toHaveBeenCalledWith('c2')
  })

  it('the trigger shows the new name once the parent passes the new value', () => {
    const onChange = vi.fn()
    render(<Controlled onChange={onChange} />)
    expect(trigger().textContent).toContain('Food')

    open()
    fireEvent.click(options()[1])

    expect(trigger().textContent).toContain('Coffee')
    expect(trigger().textContent).not.toContain('Food')
  })
})

describe('CategoryListbox keyboard', () => {
  it('Home and End jump to the first and last option, Enter chooses', async () => {
    const { onChange } = renderListbox({ value: 'c2' })
    const box = open()

    fireEvent.keyDown(box, { key: 'End' })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(onChange).toHaveBeenLastCalledWith('c3')
    await waitFor(() => {
      expect(screen.queryByTestId('add-entry-category-list')).toBeNull()
    })

    open()
    fireEvent.keyDown(list(), { key: 'Home' })
    fireEvent.keyDown(list(), { key: 'Enter' })
    expect(onChange).toHaveBeenLastCalledWith('c1')
  })

  it('ArrowDown and ArrowUp move the active option, shown by aria-activedescendant', () => {
    renderListbox()
    const box = open()

    fireEvent.keyDown(box, { key: 'Home' })
    expect(box.getAttribute('aria-activedescendant')).toBe(options()[0].id)

    fireEvent.keyDown(box, { key: 'ArrowDown' })
    expect(box.getAttribute('aria-activedescendant')).toBe(options()[1].id)

    fireEvent.keyDown(box, { key: 'ArrowDown' })
    expect(box.getAttribute('aria-activedescendant')).toBe(options()[2].id)

    fireEvent.keyDown(box, { key: 'ArrowUp' })
    expect(box.getAttribute('aria-activedescendant')).toBe(options()[1].id)

    fireEvent.keyDown(box, { key: 'End' })
    expect(box.getAttribute('aria-activedescendant')).toBe(options()[2].id)
  })

  it('the options have distinct ids', () => {
    renderListbox()
    open()

    const ids = options().map((o) => o.id)
    expect(ids.every((id) => id !== '')).toBe(true)
    expect(new Set(ids).size).toBe(3)
  })

  it('moving with the arrows and pressing Enter chooses the active option', () => {
    const { onChange } = renderListbox()
    const box = open()

    fireEvent.keyDown(box, { key: 'Home' })
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    fireEvent.keyDown(box, { key: 'Enter' })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('c2')
  })

  it('Space chooses the active option too', () => {
    const { onChange } = renderListbox()
    const box = open()

    fireEvent.keyDown(box, { key: 'End' })
    fireEvent.keyDown(box, { key: ' ' })

    expect(onChange).toHaveBeenCalledWith('c3')
  })

  it('moving the active option alone does not choose', () => {
    const { onChange } = renderListbox()
    const box = open()

    fireEvent.keyDown(box, { key: 'Home' })
    fireEvent.keyDown(box, { key: 'ArrowDown' })

    expect(onChange).not.toHaveBeenCalled()
  })

  it('Escape closes the list without choosing', async () => {
    const { onChange } = renderListbox()
    const box = open()

    fireEvent.keyDown(box, { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByTestId('add-entry-category-list')).toBeNull()
    })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('typing a letter does nothing', () => {
    const { onChange } = renderListbox()
    const box = open()
    fireEvent.keyDown(box, { key: 'Home' })
    const before = box.getAttribute('aria-activedescendant')

    fireEvent.keyDown(box, { key: 'c' })
    fireEvent.keyDown(box, { key: 't' })

    expect(box.getAttribute('aria-activedescendant')).toBe(before)
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByTestId('add-entry-category-list')).toBeTruthy()
  })
})

describe('CategoryListbox click outside', () => {
  it('closes the list without choosing', async () => {
    const { onChange } = renderListbox()
    open()
    // Radix registers its outside listener on the next tick.
    await new Promise((resolve) => setTimeout(resolve, 10))

    fireEvent.pointerDown(document.body)
    fireEvent.mouseDown(document.body)
    fireEvent.mouseUp(document.body)
    fireEvent.click(document.body)

    await waitFor(() => {
      expect(screen.queryByTestId('add-entry-category-list')).toBeNull()
    })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('a click inside the list does not count as outside', () => {
    renderListbox()
    const box = open()

    fireEvent.pointerDown(within(box).getAllByTestId('add-entry-category-option')[0])

    expect(screen.getByTestId('add-entry-category-list')).toBeTruthy()
  })
})

describe('CategoryListbox disabled', () => {
  it('disables the trigger and does not open', () => {
    renderListbox({ disabled: true })

    expect(trigger().disabled).toBe(true)
    fireEvent.click(trigger())
    fireEvent.keyDown(trigger(), { key: 'ArrowDown' })

    expect(screen.queryByTestId('add-entry-category-list')).toBeNull()
  })

  it('is enabled by default', () => {
    renderListbox()

    expect(trigger().disabled).toBe(false)
  })
})
