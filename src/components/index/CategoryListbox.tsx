import { useId, useRef, useState } from 'react'
import { Popover } from 'radix-ui'
import { ChevronDown } from 'lucide-react'
import type { KeyboardEvent } from 'react'

import type { Category } from '@/lib/domain'
import { cn } from '@/lib/utils'

interface CategoryListboxProps {
  testIdPrefix: string
  categories: ReadonlyArray<Category>
  /** The selected category id ('' = none). */
  value: string
  onChange: (id: string) => void
  /** The trigger's id, for a `<Label htmlFor>`. */
  id?: string
  disabled?: boolean
  'aria-labelledby'?: string
}

// A single-select category listbox (replaces the native <select> on Home).
// It sits on a Radix Popover so that Escape with the list open closes only
// the list, also inside the add sheet's Dialog (the layers stack).
export function CategoryListbox({
  testIdPrefix,
  categories,
  value,
  onChange,
  id,
  disabled,
  'aria-labelledby': ariaLabelledBy,
}: CategoryListboxProps) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const baseId = useId()
  const optionId = (index: number) => `${baseId}-option-${index}`
  const selected = categories.find((c) => c.id === value)

  const openList = () => {
    if (disabled || categories.length === 0) return
    const index = categories.findIndex((c) => c.id === value)
    setActive(index >= 0 ? index : 0)
    setOpen(true)
  }

  const choose = (index: number) => {
    const category = categories[index] as Category | undefined
    if (!category) return
    onChange(category.id)
    setOpen(false)
    triggerRef.current?.focus()
  }

  const handleTriggerKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (open || disabled) return
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      // preventDefault also stops the browser's own Enter/Space click, which
      // would toggle the list shut again.
      e.preventDefault()
      openList()
    }
  }

  const handleListKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = categories.length - 1
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        setActive((i) => Math.min(i + 1, last))
        break
      case 'ArrowUp':
        e.preventDefault()
        setActive((i) => Math.max(i - 1, 0))
        break
      case 'Home':
        e.preventDefault()
        setActive(0)
        break
      case 'End':
        e.preventDefault()
        setActive(last)
        break
      case 'Enter':
      case ' ':
        e.preventDefault()
        choose(active)
        break
      // Escape is handled by the Popover's dismissable layer.
      default:
        break
    }
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => (next ? openList() : setOpen(false))}
    >
      <Popover.Trigger asChild>
        <button
          ref={triggerRef}
          type="button"
          id={id}
          data-testid={`${testIdPrefix}-category`}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-labelledby={ariaLabelledBy}
          disabled={disabled}
          onKeyDown={handleTriggerKeyDown}
          className="flex h-11 w-full items-center gap-2 rounded-md border border-input bg-background px-3 text-left text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
          {selected?.icon && <span aria-hidden="true">{selected.icon}</span>}
          <span className="min-w-0 flex-1 truncate">{selected?.name ?? ''}</span>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            listRef.current?.focus()
          }}
          className="z-50 max-h-72 w-(--radix-popover-trigger-width) min-w-48 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
        >
          <div
            ref={listRef}
            role="listbox"
            tabIndex={-1}
            data-testid={`${testIdPrefix}-category-list`}
            aria-labelledby={ariaLabelledBy}
            aria-activedescendant={optionId(active)}
            onKeyDown={handleListKeyDown}
            className="outline-none"
          >
            {categories.map((category, index) => {
              const isSelected = category.id === value
              return (
                <div
                  key={category.id}
                  id={optionId(index)}
                  role="option"
                  data-testid={`${testIdPrefix}-category-option`}
                  data-value={category.id}
                  aria-selected={isSelected}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(index)}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center gap-2 rounded-sm px-2 text-sm',
                    index === active && 'bg-accent text-accent-foreground',
                    isSelected && 'font-semibold text-primary',
                  )}
                >
                  {category.icon && <span aria-hidden="true">{category.icon}</span>}
                  <span className="min-w-0 break-words">{category.name}</span>
                </div>
              )
            })}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
