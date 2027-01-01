// No CONTRACT_GAPs: the guard, the wiring checks and the docs lines are
// specified in plan "Notes for the Tester" and PRD criteria 17 and 32.
//
// Repo-structure guard: reads sources and docs from disk, nothing else.

import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

import { describe, expect, it } from 'vitest'

const root = process.cwd()
const src = join(root, 'src')
const RPC = ['report', 'client', 'errors'].join('_')

const read = (path: string) => readFileSync(join(root, path), 'utf8')

function walk(dir: string): Array<string> {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) return walk(full)
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
      ? [full]
      : []
  })
}

const occurrences = (text: string, needle: string) =>
  text.split(needle).length - 1

describe('only the reporter talks to the report function', () => {
  it(`only src/lib/errorReport.ts references the rpc`, () => {
    const found = walk(src)
      .map((file) => relative(src, file).split(sep).join('/'))
      .filter((file) => !file.startsWith('test/'))
      .filter((file) => read(`src/${file}`).includes(RPC))

    expect(found).toEqual(['lib/errorReport.ts'])
  })

  it('the reporter has no static import of the storage modules', () => {
    const source = read('src/lib/errorReport.ts')

    expect(source).not.toMatch(
      /from\s+['"](?:[^'"]*\/)?(?:appSettings|backup|localDb)['"]/,
    )
  })

  it('the reporter does not use the cloud api', () => {
    expect(read('src/lib/errorReport.ts')).not.toContain('createCloudApi')
  })
})

describe('wiring', () => {
  it('the client entry passes handleCaughtRenderError as onCaughtError', () => {
    const source = read('src/client.tsx')

    expect(source).toMatch(/onCaughtError:\s*handleCaughtRenderError\b/)
    expect(source).toContain('hydrateRoot(')
  })

  it('RootDocument starts the listeners and registers the service worker once', () => {
    const source = read('src/routes/__root.tsx')

    expect(occurrences(source, 'startErrorListeners()')).toBe(1)
    expect(occurrences(source, 'registerServiceWorker()')).toBe(1)
    expect(source).not.toContain('serviceWorker.register(')
    // The effect hands the cleanup back to React and runs only on mount.
    expect(source).toMatch(
      /useEffect\(\s*\(\)\s*=>\s*(?:startErrorListeners\(\)|\{\s*return startErrorListeners\(\);?\s*\})\s*,\s*\[\]\s*,?\s*\)/,
    )
  })

  it('the router gives the reporter its current route id', () => {
    const source = read('src/router.tsx')

    // The deepest match: the first one is always the root route.
    expect(source).toMatch(
      /setErrorReportRoute\(\s*\(\)\s*=>\s*router\.state\.matches\.at\(-1\)\?\.routeId/,
    )
    expect(source).not.toMatch(/location\.(href|pathname|search)/)
  })

  it('the build id is injected from the commit sha', () => {
    const source = read('vite.config.ts')

    expect(source).toContain('__BUILD_ID__')
    expect(source).toContain('VERCEL_GIT_COMMIT_SHA')
    // Seven characters (the server rejects more than 12), 'dev' without a sha.
    expect(source).toMatch(/VERCEL_GIT_COMMIT_SHA[\s\S]{0,40}\.slice\(0,\s*7\)/)
    expect(source).toMatch(/\.slice\(0,\s*7\)\s*\|\|\s*['"]dev['"]/)
  })

  it('backup still exports APP_VERSION from the light module', () => {
    const source = read('src/lib/backup.ts')

    expect(source).toMatch(/from\s+['"][^'"]*appVersion['"]/)
    expect(source).toMatch(/export \{[^}]*\bAPP_VERSION\b[^}]*\}/)
  })

  it.each(['src/lib/sync/engine.ts', 'src/lib/sync/familyStream.ts'])(
    '%s keeps no console.log, info or debug',
    (file) => {
      expect(read(file)).not.toMatch(/console\.(log|info|debug)\b/)
    },
  )
})

describe('docs', () => {
  it('the go-live checklist names the view and the migration step', () => {
    const text = read('docs/release/accounts-sync-family-checklist.md').replace(
      /`/g,
      '',
    )

    expect(text).toContain('the client_error_summary view in Supabase')
    expect(text).not.toContain('the client error reports')
    expect(text).toContain(
      'Apply supabase/migrations/20270101000000_client_errors.sql in production.',
    )
  })

  it('docs/db.md describes the table, function, view and the manual step', () => {
    const text = read('docs/db.md')

    for (const term of ['client_errors', RPC, 'client_error_summary']) {
      expect(text).toContain(term)
    }
    expect(text).toMatch(/30[ -]days?/)
    expect(text).toMatch(/SQL editor/i)
  })

  it('CLAUDE.md has an Error reports section', () => {
    expect(read('CLAUDE.md')).toMatch(/^###? Error reports/m)
  })

  it('review item 7 is marked Done', () => {
    const text = read('docs/project-review-2026-11-13.md')
    const start = text.indexOf('### 7. No error reporting')
    const section = text.slice(start, text.indexOf('### 8.', start))

    expect(start).toBeGreaterThan(-1)
    expect(section).toContain('**Done**')
    expect(section).toMatch(/PR #(TBD|\d+)/)
  })
})
