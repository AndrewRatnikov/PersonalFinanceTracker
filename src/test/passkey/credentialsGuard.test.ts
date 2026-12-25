// @vitest-environment node
// Only the WebAuthn port may reach the browser's credential API.
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

import { describe, expect, it } from 'vitest'

const srcDir = join(process.cwd(), 'src')
const PORT = 'src/lib/passkey/webauthn.ts'
// Built from parts so that a plain text search does not match this file.
const needle = new RegExp(['navigator\\s*\\??', 'credentials'].join('\\.\\s*'))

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

const files = walk(srcDir).map((f) => relative(process.cwd(), f).split(sep).join('/'))

describe('credential API guard', () => {
  it('scans the app sources, the port and the test fake included', () => {
    expect(files).toContain(PORT)
    expect(files).toContain('src/lib/vaultPasskey.ts')
    expect(files).toContain('src/test/passkey/fakeWebAuthn.ts')
    expect(files.filter((f) => f.includes('.test.'))).toEqual([])
  })

  it('only the port references it', () => {
    const offenders = files.filter((f) =>
      needle.test(readFileSync(join(process.cwd(), f), 'utf8')),
    )
    expect(offenders).toEqual([PORT])
  })
})
