// @vitest-environment node
// No CONTRACT_GAPs: the five removed identifiers are listed in the Interface
// Contract (Test-only notes). This file is the only one in src allowed to
// contain them, so it builds them from parts and skips itself.
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

import { describe, expect, it } from 'vitest'

const root = process.cwd()
const srcDir = join(root, 'src')

const REMOVED = [
  ['getServer', 'UserProfile'].join(''),
  ['User', 'Profile'].join(''),
  ['nav', 'profile'].join('.'),
  ['profile', 'signOut'].join('.'),
  ['profile', 'avatarAlt'].join('.'),
]

function walk(dir: string): Array<string> {
  const files: Array<string> = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...walk(full))
    else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full)
  }
  return files
}

const files = walk(srcDir).filter(
  (f) => relative(root, f) !== relative(root, join(__dirname, 'removedProfileRefs.test.ts')),
)

describe('removed Profile page identifiers', () => {
  it('scans the whole src tree (non-vacuous)', () => {
    expect(files.length).toBeGreaterThan(100)
    expect(files.some((f) => f.endsWith('routes/profile.tsx'))).toBe(true)
  })

  it('builds five distinct forbidden strings', () => {
    expect(new Set(REMOVED).size).toBe(5)
  })

  it.each(REMOVED)('no file under src mentions %s', (needle) => {
    const offenders = files
      .filter((f) => readFileSync(f, 'utf8').includes(needle))
      .map((f) => relative(root, f))
    expect(offenders).toEqual([])
  })
})
