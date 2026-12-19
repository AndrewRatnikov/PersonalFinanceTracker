// @vitest-environment node
// No CONTRACT_GAPs: findSmallControlFonts / scanSmallControlFonts, the checked
// elements, the exemptions and the class-collection rules are specified in the
// Interface Contract (Guard: scripts/mobileInputFont.ts). The directory scan is
// exercised on a throw-away directory under the OS temp dir; the real codebase
// is scanned from src as the plan requires.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  findSmallControlFonts,
  scanSmallControlFonts,
} from '../../scripts/mobileInputFont'

const wrap = (body: string, before = '') =>
  `${before}export const X = () => (\n  <div>${body}</div>\n)\n`

describe('findSmallControlFonts: reported', () => {
  it('reports an input with text-sm', () => {
    const found = findSmallControlFonts(wrap('<input className="text-sm" />'))

    expect(found).toHaveLength(1)
    expect(found[0].element).toBe('input')
    expect(found[0].className).toContain('text-sm')
    expect(found[0].file).toBe('inline.tsx')
  })

  it('reports text-xs as well', () => {
    const found = findSmallControlFonts(wrap('<select className="h-8 text-xs" />'))

    expect(found).toHaveLength(1)
    expect(found[0].element).toBe('select')
  })

  it.each(['input', 'select', 'textarea', 'Input', 'SelectTrigger'])(
    'checks the element %s',
    (tag) => {
      const found = findSmallControlFonts(wrap(`<${tag} className="text-sm" />`))

      expect(found).toHaveLength(1)
      expect(found[0].element).toBe(tag)
    },
  )

  it('does not check other elements', () => {
    expect(findSmallControlFonts(wrap('<p className="text-sm">x</p>'))).toEqual([])
    expect(findSmallControlFonts(wrap('<button className="text-xs" />'))).toEqual([])
  })

  it('reports sm:text-sm alone (no unprefixed large size)', () => {
    const found = findSmallControlFonts(wrap('<input className="sm:text-sm" />'))

    expect(found).toHaveLength(1)
  })

  it('reports a small size without a large one even when other classes are around', () => {
    const found = findSmallControlFonts(
      wrap('<textarea className="w-full rounded border px-2 text-sm" />'),
    )

    expect(found).toHaveLength(1)
    expect(found[0].element).toBe('textarea')
  })

  it('reports an unprefixed small size after the last unprefixed large one', () => {
    const found = findSmallControlFonts(
      wrap('<input className="text-base text-sm" />'),
    )

    expect(found).toHaveLength(1)
  })

  it('reports a literal inside a template string', () => {
    const found = findSmallControlFonts(
      wrap('<input className={`w-20 ${"text-sm"}`} />'),
    )

    expect(found).toHaveLength(1)
  })

  it('reports a same-file constant with text-sm', () => {
    const source = wrap(
      '<select className={SELECT_CLASS} />',
      "const SELECT_CLASS = 'h-9 rounded-md border text-sm'\n",
    )

    const found = findSmallControlFonts(source)

    expect(found).toHaveLength(1)
    expect(found[0].element).toBe('select')
    expect(found[0].className).toContain('text-sm')
  })

  it('reports cn(CONSTANT, ...) when the constant has text-sm', () => {
    const source = wrap(
      "<select className={cn(SELECT_CLASS, 'w-20')} />",
      "const SELECT_CLASS = 'h-9 rounded-md border text-sm'\n",
    )

    const found = findSmallControlFonts(source)

    expect(found).toHaveLength(1)
    expect(found[0].className).toContain('text-sm')
  })

  it('follows a nested constant', () => {
    const source = wrap(
      '<select className={OUTER} />',
      "const INNER = 'text-xs'\nconst OUTER = `h-9 ${INNER}`\n",
    )

    expect(findSmallControlFonts(source)).toHaveLength(1)
  })

  it('reports a small size in either branch of a conditional', () => {
    expect(
      findSmallControlFonts(
        wrap("<input className={compact ? 'text-sm' : 'h-8'} />"),
      ),
    ).toHaveLength(1)
    expect(
      findSmallControlFonts(
        wrap("<input className={compact ? 'h-8' : 'text-sm'} />"),
      ),
    ).toHaveLength(1)
    expect(
      findSmallControlFonts(
        wrap("<input className={compact ? 'text-base' : 'text-sm'} />"),
      ),
    ).toHaveLength(1)
  })

  it('reports a small size behind && and ||', () => {
    expect(
      findSmallControlFonts(wrap("<input className={on && 'text-sm'} />")),
    ).toHaveLength(1)
    expect(
      findSmallControlFonts(wrap("<input className={extra || 'text-xs'} />")),
    ).toHaveLength(1)
  })

  it('reports a small size in an array and in clsx arguments', () => {
    expect(
      findSmallControlFonts(wrap("<input className={['h-8', 'text-sm']} />")),
    ).toHaveLength(1)
    expect(
      findSmallControlFonts(wrap("<input className={clsx('h-8', 'text-xs')} />")),
    ).toHaveLength(1)
  })

  it('reports one finding per element, with the line of its opening tag', () => {
    const source =
      'export const X = () => (\n  <div>\n    <input className="text-sm" />\n\n    <select\n      className="text-xs"\n    />\n  </div>\n)\n'

    const found = findSmallControlFonts(source, 'Foo.tsx')

    expect(found).toHaveLength(2)
    expect(found.map((f) => f.line)).toEqual([3, 5])
    expect(found.map((f) => f.element)).toEqual(['input', 'select'])
    expect(found[0].file).toBe('Foo.tsx')
  })

  it('does not hang on a constant that refers to itself', () => {
    const source = wrap(
      '<input className={A} />',
      'const A = `text-sm ${B}`\nconst B = `${A} h-8`\n',
    )

    const found = findSmallControlFonts(source)

    expect(found).toHaveLength(1)
  })
})

describe('findSmallControlFonts: allowed', () => {
  it('allows text-base sm:text-sm', () => {
    expect(
      findSmallControlFonts(wrap('<input className="text-base sm:text-sm" />')),
    ).toEqual([])
  })

  it('allows text-base sm:text-xs', () => {
    expect(
      findSmallControlFonts(wrap('<select className="text-base sm:text-xs" />')),
    ).toEqual([])
  })

  it('allows a large size with a variant prefix on the same size', () => {
    expect(
      findSmallControlFonts(wrap('<input className="text-3xl md:text-3xl" />')),
    ).toEqual([])
  })

  it.each(['text-lg', 'text-xl', 'text-2xl', 'text-9xl'])(
    'allows %s as the unprefixed large size',
    (size) => {
      expect(
        findSmallControlFonts(wrap(`<input className="${size} sm:text-sm" />`)),
      ).toEqual([])
    },
  )

  it('allows a class list with no text size', () => {
    expect(findSmallControlFonts(wrap('<input className="h-9 w-full" />'))).toEqual([])
  })

  it('allows an element without className', () => {
    expect(findSmallControlFonts(wrap('<input />'))).toEqual([])
    expect(findSmallControlFonts(wrap('<select value="a" />'))).toEqual([])
  })

  it('allows an unprefixed small size before the large one (the later class wins)', () => {
    expect(
      findSmallControlFonts(wrap('<input className="text-sm text-base" />')),
    ).toEqual([])
  })

  it('allows a constant that has text-base sm:text-sm', () => {
    const source = wrap(
      "<select className={cn(SELECT_CLASS, 'w-20')} />",
      "const SELECT_CLASS = 'h-9 text-base sm:text-sm'\n",
    )

    expect(findSmallControlFonts(source)).toEqual([])
  })

  it.each(['checkbox', 'radio', 'hidden'])('exempts type="%s"', (type) => {
    expect(
      findSmallControlFonts(wrap(`<input type="${type}" className="text-xs" />`)),
    ).toEqual([])
  })

  it('does not exempt other types', () => {
    expect(
      findSmallControlFonts(wrap('<input type="text" className="text-xs" />')),
    ).toHaveLength(1)
    expect(
      findSmallControlFonts(wrap('<input type="date" className="text-sm" />')),
    ).toHaveLength(1)
  })

  it('ignores a className that comes from a prop or an import', () => {
    expect(
      findSmallControlFonts(wrap('<input className={props.className} />')),
    ).toEqual([])
    expect(
      findSmallControlFonts(
        wrap('<input className={IMPORTED} />', "import { IMPORTED } from './x'\n"),
      ),
    ).toEqual([])
  })
})

describe('scanSmallControlFonts', () => {
  const dirs: Array<string> = []

  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
  })

  function makeRoot(): string {
    const dir = mkdtempSync(join(tmpdir(), 'mobile-input-font-'))
    dirs.push(dir)
    return dir
  }

  it('finds offenders in nested folders, with paths relative to the root', () => {
    const root = makeRoot()
    mkdirSync(join(root, 'a', 'b'), { recursive: true })
    writeFileSync(join(root, 'Top.tsx'), wrap('<input className="text-sm" />'))
    writeFileSync(join(root, 'a', 'b', 'Deep.tsx'), wrap('<select className="text-xs" />'))

    const found = scanSmallControlFonts(root)

    expect(found).toHaveLength(2)
    expect(found.map((f) => f.file).sort()).toEqual(['Top.tsx', join('a', 'b', 'Deep.tsx')].sort())
  })

  it('skips *.test.tsx files and non-tsx files', () => {
    const root = makeRoot()
    writeFileSync(join(root, 'Foo.test.tsx'), wrap('<input className="text-sm" />'))
    writeFileSync(join(root, 'notes.ts'), "const x = '<input className=\"text-sm\" />'\n")
    writeFileSync(join(root, 'Ok.tsx'), wrap('<input className="text-base sm:text-sm" />'))

    expect(scanSmallControlFonts(root)).toEqual([])
  })

  it('includes components/ui', () => {
    const root = makeRoot()
    mkdirSync(join(root, 'components', 'ui'), { recursive: true })
    writeFileSync(
      join(root, 'components', 'ui', 'field.tsx'),
      wrap('<input className="text-sm" />'),
    )

    const found = scanSmallControlFonts(root)

    expect(found).toHaveLength(1)
    expect(found[0].file).toBe(join('components', 'ui', 'field.tsx'))
  })

  it('every form control in src is 16 px below sm', () => {
    expect(scanSmallControlFonts(resolve('src'))).toEqual([])
  }, 60_000)
})
