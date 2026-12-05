// @vitest-environment node
// No CONTRACT_GAPs: the guard scope (every non-test file under
// src/components/analytics/**) comes from the plan. The old exemption of
// CategoryDonutChart.tsx and the DashboardStats.tsx entry are gone with those
// files: nothing is exempt any more. Mirrors themeColorGuard.test.ts.
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

import { describe, expect, it } from 'vitest'

const HEX = /#(?:[0-9a-fA-F]{3}){1,2}\b/
const PRIMARY = 'var(--primary)'

// No file is exempt: the redesigned charts use the shared tokens only, with no
// per-category palette.
const EXEMPT: Array<string> = []

function findChartColourViolations(source: string): Array<string> {
  const found: Array<string> = []
  const hex = source.match(new RegExp(HEX.source, 'g'))
  if (hex) found.push(...hex)
  if (source.includes(PRIMARY)) found.push(PRIMARY)
  return found
}

const root = process.cwd()
const analyticsDir = join(root, 'src', 'components', 'analytics')

function walk(dir: string): Array<string> {
  const out: Array<string> = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...walk(full))
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

const files = walk(analyticsDir).map((f) => relative(root, f).split(sep).join('/'))

const scanned = files.filter((f) => !EXEMPT.includes(f))

describe('findChartColourViolations', () => {
  it('flags a six-digit hex fill', () => {
    expect(findChartColourViolations('<Bar fill="#123456" />')).toEqual(['#123456'])
  })

  it('flags a three-digit hex fill', () => {
    expect(findChartColourViolations('<Bar fill="#abc" />')).toEqual(['#abc'])
  })

  it('flags var(--primary) used as a fill', () => {
    expect(findChartColourViolations('<Bar fill="var(--primary)" />')).toEqual([
      'var(--primary)',
    ])
  })

  it('flags var(--primary) in a style object', () => {
    expect(
      findChartColourViolations("itemStyle={{ color: 'var(--primary)' }}").length,
    ).toBe(1)
  })

  it('passes the shared tokens', () => {
    expect(findChartColourViolations('<Bar fill="var(--chart-accent)" />')).toEqual([])
    expect(findChartColourViolations("fill={x ? 'var(--chart-negative)' : 'var(--chart-positive)'}")).toEqual([])
  })

  it('passes other muted tokens and an anchor-like # without hex digits', () => {
    expect(findChartColourViolations('stroke="var(--muted-foreground)"')).toEqual([])
    expect(findChartColourViolations('href="#main-content"')).toEqual([])
  })
})

describe('chart colour guard', () => {
  it('actually scans the chart components (non-vacuous)', () => {
    expect(scanned.length).toBeGreaterThanOrEqual(3)
    expect(scanned).toContain('src/components/analytics/MonthlyChart.tsx')
    expect(scanned).toContain('src/components/analytics/PaceChart.tsx')
    expect(scanned).toContain('src/components/analytics/CategoryDetail.tsx')
  })

  it('scans every redesigned analytics component', () => {
    for (const name of [
      'PeriodBar',
      'ChangeIndicator',
      'SummaryCard',
      'CategoryList',
      'PaceChart',
      'MonthlyChart',
      'BudgetHistory',
      'LargestExpenses',
      'MembersCard',
      'MemberSegments',
      'CategoryDetail',
    ]) {
      expect(scanned, name).toContain(`src/components/analytics/${name}.tsx`)
    }
  })

  it('nothing is exempt any more and the removed components are gone', () => {
    expect(EXEMPT).toEqual([])
    expect(files).not.toContain('src/components/analytics/CategoryDonutChart.tsx')
    expect(files).not.toContain('src/components/analytics/TimelineBarChart.tsx')
    expect(files).not.toContain('src/components/analytics/BudgetVarianceBarChart.tsx')
    expect(files).not.toContain('src/components/analytics/MemberBreakdown.tsx')
    expect(files).not.toContain('src/components/analytics/AnalyticsFilters.tsx')
  })

  it('DashboardStats is no longer part of the guard', () => {
    expect(files).not.toContain('src/components/index/DashboardStats.tsx')
    expect(files.every((f) => f.startsWith('src/components/analytics/'))).toBe(true)
  })

  it('excludes test files from the scan', () => {
    expect(scanned.filter((f) => f.includes('.test.'))).toEqual([])
  })

  it('the charts really use the shared accent token', () => {
    for (const file of ['MonthlyChart', 'PaceChart', 'CategoryDetail']) {
      const source = readFileSync(join(root, `src/components/analytics/${file}.tsx`), 'utf8')
      expect(source, file).toContain('var(--chart-accent)')
    }
  })

  it.each(scanned)('%s has no hex literal and no var(--primary)', (file) => {
    const source = readFileSync(join(root, file), 'utf8')
    expect(findChartColourViolations(source)).toEqual([])
  })
})
