// The guard against form controls below 16px on phones
// (src/test/mobileInputFontGuard.test.ts). iOS Safari zooms into a smaller
// field on focus and stays zoomed, so controls use `text-base sm:text-sm`.
// Uses the TypeScript compiler API to find, in .tsx files, input / select /
// textarea / Input / SelectTrigger elements whose className has text-xs or
// text-sm and no unprefixed text-base (or larger) that wins over it.
// Classes that come from props or imports can't be seen here.

import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

import ts from 'typescript'

export interface SmallControlFont {
  file: string
  line: number
  element: string
  className: string
}

const CHECKED_ELEMENTS = new Set(['input', 'select', 'textarea', 'Input', 'SelectTrigger'])
const EXEMPT_TYPES = new Set(['checkbox', 'radio', 'hidden'])
const SMALL_SIZE = /^text-(?:xs|sm)$/
const LARGE_SIZE = /^text-(?:base|lg|xl|[2-9]xl)$/

type Constants = Map<string, ts.Expression>

// Every `const NAME = ...` in the file, at any depth.
function collectConstants(source: ts.SourceFile): Constants {
  const constants: Constants = new Map()
  const visit = (node: ts.Node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      ts.isVariableDeclarationList(node.parent) &&
      (node.parent.flags & ts.NodeFlags.BlockScoped) === ts.NodeFlags.Const
    ) {
      constants.set(node.name.text, node.initializer)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return constants
}

// All class text an expression can contribute, in source order. `active` holds
// the constants being expanded, so a cycle ends.
function classText(
  node: ts.Expression,
  constants: Constants,
  active: ReadonlySet<string> = new Set(),
): string {
  const collect = (child: ts.Expression) => classText(child, constants, active)

  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  if (ts.isTemplateExpression(node)) {
    return (
      node.head.text +
      node.templateSpans.map((s) => collect(s.expression) + s.literal.text).join('')
    )
  }
  if (ts.isParenthesizedExpression(node)) return collect(node.expression)
  if (ts.isConditionalExpression(node)) {
    return `${collect(node.whenTrue)} ${collect(node.whenFalse)}`
  }
  if (ts.isBinaryExpression(node)) {
    const operator = node.operatorToken.kind
    return operator === ts.SyntaxKind.AmpersandAmpersandToken ||
      operator === ts.SyntaxKind.BarBarToken ||
      operator === ts.SyntaxKind.QuestionQuestionToken
      ? `${collect(node.left)} ${collect(node.right)}`
      : ''
  }
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(collect).join(' ')
  if (ts.isCallExpression(node)) return node.arguments.map(collect).join(' ')
  if (ts.isIdentifier(node)) {
    const initializer = constants.get(node.text)
    if (!initializer || active.has(node.text)) return ''
    return classText(initializer, constants, new Set([...active, node.text]))
  }
  return ''
}

// The class without its variants, `!important` mark and line-height modifier:
// "sm:text-sm/6" -> { prefixed: true, utility: "text-sm" }.
function parseClass(token: string): { prefixed: boolean; utility: string } {
  const colon = token.lastIndexOf(':')
  const utility = token
    .slice(colon + 1)
    .replace(/^!|!$/g, '')
    .replace(/\/.*$/, '')
  return { prefixed: colon !== -1, utility }
}

function isTooSmall(className: string): boolean {
  let hasSmall = false
  // The unprefixed size that applies on phones: the last one wins.
  let base: 'none' | 'small' | 'large' = 'none'
  for (const token of className.split(' ')) {
    const { prefixed, utility } = parseClass(token)
    if (SMALL_SIZE.test(utility)) {
      hasSmall = true
      if (!prefixed) base = 'small'
    } else if (LARGE_SIZE.test(utility) && !prefixed) {
      base = 'large'
    }
  }
  return hasSmall && base !== 'large'
}

// The value expression of an attribute: name="x" or name={x}.
function attributeValue(
  element: ts.JsxOpeningLikeElement,
  name: string,
  source: ts.SourceFile,
): ts.Expression | undefined {
  for (const attribute of element.attributes.properties) {
    if (!ts.isJsxAttribute(attribute) || attribute.name.getText(source) !== name) continue
    const value = attribute.initializer
    return value && ts.isJsxExpression(value) ? value.expression : value
  }
  return undefined
}

export function findSmallControlFonts(
  sourceText: string,
  fileName = 'inline.tsx',
): Array<SmallControlFont> {
  const source = ts.createSourceFile(
    fileName,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  )
  const constants = collectConstants(source)
  const found: Array<SmallControlFont> = []

  const check = (node: ts.JsxOpeningLikeElement) => {
    const element = node.tagName.getText(source)
    if (!CHECKED_ELEMENTS.has(element)) return
    const type = attributeValue(node, 'type', source)
    if (type && ts.isStringLiteral(type) && EXEMPT_TYPES.has(type.text)) return
    const value = attributeValue(node, 'className', source)
    if (!value) return
    const className = classText(value, constants).replace(/\s+/g, ' ').trim()
    if (!isTooSmall(className)) return
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source))
    found.push({ file: fileName, line: line + 1, element, className })
  }

  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) check(node)
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

function tsxFiles(dir: string): Array<string> {
  const out: Array<string> = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...tsxFiles(full))
    else if (entry.isFile() && entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx')) {
      out.push(full)
    }
  }
  return out
}

// Every .tsx file under rootDir except tests; src/components/ui is included.
// `file` is relative to rootDir.
export function scanSmallControlFonts(rootDir: string): Array<SmallControlFont> {
  return tsxFiles(rootDir)
    .sort()
    .flatMap((full) => findSmallControlFonts(readFileSync(full, 'utf8'), relative(rootDir, full)))
}
