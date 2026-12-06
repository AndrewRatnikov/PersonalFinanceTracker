import { useEffect, useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'
import type * as React from 'react'

import type { Currency } from '@/lib/domain'
import { useT } from '@/i18n'
import { CURRENCIES } from '@/lib/domain'
import { cn } from '@/lib/utils'

interface CurrencyPillProps {
  testIdPrefix: string
  value: Currency
  /** Every choice, also the current code (counts as a tap). */
  onChange: (currency: Currency) => void
  disabled?: boolean
}

type OpenMode = 'pointer' | 'keyboard'

/** Keeps the pointer from moving focus: the focused field keeps the keyboard. */
const keepFocus = (e: React.SyntheticEvent) => e.preventDefault()

// The phone add form's currency control: a pill inside the Amount frame that
// opens a small listbox. Hand-rolled rather than a Radix Popover: a non-modal
// Popover lets the dismissing tap reach Save or Category underneath, and a
// modal one traps focus and hides the focused Amount from assistive tech. A
// pointer tap never moves focus (pointerdown / mousedown are prevented), so
// the on-screen keyboard stays up; a transparent full-screen catcher under the
// list closes it on click and swallows that tap. With the keyboard, focus
// moves into the list and comes back to the pill.
export function CurrencyPill({
  testIdPrefix,
  value,
  onChange,
  disabled,
}: CurrencyPillProps) {
  const { t } = useT()
  const listId = useId()
  const [mode, setMode] = useState<OpenMode | null>(null)
  const open = mode !== null
  const wrapperRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLButtonElement>(null)
  const optionRefs = useRef<Array<HTMLDivElement | null>>([])

  const close = (refocus: boolean) => {
    flushSync(() => setMode(null))
    if (refocus) pillRef.current?.focus()
  }

  const choose = (code: Currency) => {
    const wasKeyboard = mode === 'keyboard'
    onChange(code)
    close(wasKeyboard)
  }

  // Escape anywhere dismisses the open list with no change.
  useEffect(() => {
    if (mode === null) return undefined
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      flushSync(() => setMode(null))
      if (mode === 'keyboard') pillRef.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [mode])

  const focusOption = (index: number) => {
    const clamped = Math.max(0, Math.min(CURRENCIES.length - 1, index))
    optionRefs.current[clamped]?.focus()
  }

  const openWithKeyboard = () => {
    flushSync(() => setMode('keyboard'))
    focusOption(Math.max(0, CURRENCIES.indexOf(value)))
  }

  const handlePillKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (open) return
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
      // Also stops the click the browser synthesises for Enter / Space.
      e.preventDefault()
      openWithKeyboard()
    }
  }

  const handleOptionKeyDown = (
    e: React.KeyboardEvent<HTMLDivElement>,
    index: number,
  ) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        focusOption(index + 1)
        break
      case 'ArrowUp':
        e.preventDefault()
        focusOption(index - 1)
        break
      case 'Home':
        e.preventDefault()
        focusOption(0)
        break
      case 'End':
        e.preventDefault()
        focusOption(CURRENCIES.length - 1)
        break
      case 'Enter':
      case ' ':
        e.preventDefault()
        choose(CURRENCIES[index])
        break
      default:
        break
    }
  }

  // Focus leaving the component (Tab) closes the list with no change.
  const handleListBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    const next = e.relatedTarget
    if (next instanceof Node && wrapperRef.current?.contains(next)) return
    setMode(null)
  }

  return (
    <div ref={wrapperRef} className="relative shrink-0">
      <button
        ref={pillRef}
        type="button"
        data-testid={`${testIdPrefix}-currency-pill`}
        aria-label={`${t('common.currency')}: ${value}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled}
        onPointerDown={keepFocus}
        onMouseDown={keepFocus}
        onClick={() => {
          if (open) close(mode === 'keyboard')
          else setMode('pointer')
        }}
        onKeyDown={handlePillKeyDown}
        className={cn(
          'mr-2 flex h-8 items-center gap-1 rounded-full border border-input bg-muted px-3 text-sm font-semibold text-foreground disabled:opacity-50',
          open && 'relative z-50',
        )}
      >
        <span>{value}</span>
        <ChevronDown className="h-4 w-4 opacity-60" aria-hidden="true" />
      </button>

      {open && (
        <>
          <div
            data-testid={`${testIdPrefix}-currency-dismiss`}
            aria-hidden="true"
            onPointerDown={keepFocus}
            onMouseDown={keepFocus}
            onClick={() => close(mode === 'keyboard')}
            className="fixed inset-0 z-40"
          />
          <div
            id={listId}
            role="listbox"
            aria-label={t('common.currency')}
            data-testid={`${testIdPrefix}-currency-list`}
            onBlur={handleListBlur}
            className="absolute top-full right-0 z-50 mt-1 min-w-28 rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md"
          >
            {CURRENCIES.map((code, index) => {
              const selected = code === value
              return (
                <div
                  key={code}
                  ref={(el) => {
                    optionRefs.current[index] = el
                  }}
                  role="option"
                  data-testid={`${testIdPrefix}-currency-option`}
                  data-value={code}
                  aria-selected={selected}
                  tabIndex={-1}
                  onPointerDown={keepFocus}
                  onMouseDown={keepFocus}
                  onClick={() => choose(code)}
                  onKeyDown={(e) => handleOptionKeyDown(e, index)}
                  className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-sm px-3 text-sm font-semibold outline-none hover:bg-accent focus:bg-accent"
                >
                  <span>{code}</span>
                  {selected && <Check className="h-4 w-4" aria-hidden="true" />}
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
