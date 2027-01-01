// @vitest-environment node
// No CONTRACT_GAPs: the table, function and view are specified in the Interface
// Contract (SQL) and PRD criteria 1-7. PGlite enforces roles, grants and RLS.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { expectPermissionDenied, startDb } from './harness'
import type { SqlTestDb } from './harness'

const FILE = 'supabase/migrations/20270101000000_client_errors.sql'
const migration = () => readFileSync(join(process.cwd(), FILE), 'utf8')

let ctx: SqlTestDb
let userId: string

beforeAll(async () => {
  ctx = await startDb()
  await ctx.db.exec(migration())
  await ctx.db.exec(migration())
  userId = await ctx.createUser()
}, 60_000)

afterAll(async () => {
  await ctx.close()
})

beforeEach(async () => {
  await ctx.admin('truncate public.client_errors')
})

type Item = Record<string, unknown>

function item(over: Item = {}): Item {
  return {
    source: 'query',
    name: 'TypeError',
    code: null,
    route: '/transactions',
    app_version: '1.0.0',
    build: 'abc1234',
    online: true,
    standalone: false,
    lang: 'en',
    browser: 'chrome',
    os: 'android',
    flags: ['sync'],
    frames: ['assets/index-abc.js:10:5'],
    ...over,
  }
}

function without(key: string): Item {
  const out = item()
  delete out[key]
  return out
}

const CALL = 'select public.report_client_errors($1::jsonb) as n'

async function report(batch: unknown): Promise<number> {
  const rows = await ctx.asAnon<{ n: number }>(CALL, [JSON.stringify(batch)])
  return rows[0].n
}

async function count(where = 'true'): Promise<number> {
  const rows = await ctx.admin<{ n: number }>(
    `select count(*)::int as n from public.client_errors where ${where}`,
  )
  return rows[0].n
}

async function seed(n: number, age: string): Promise<void> {
  await ctx.admin(
    `insert into public.client_errors
       (created_at, source, name, app_version, build, online, standalone, lang, browser, os, flags, frames)
     select now() - interval '${age}', 'query', 'Seeded', '1.0.0', 'dev', true, false,
            'en', 'chrome', 'ios', '{}', '{}'
       from generate_series(1, ${n})`,
  )
}

describe('schema and privileges', () => {
  it('has exactly the specified columns, none identifying anyone', async () => {
    const rows = await ctx.admin<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema = 'public' and table_name = 'client_errors'
        order by ordinal_position`,
    )
    expect(rows.map((r) => r.column_name)).toEqual([
      'id',
      'created_at',
      'source',
      'name',
      'code',
      'route',
      'app_version',
      'build',
      'online',
      'standalone',
      'lang',
      'browser',
      'os',
      'flags',
      'frames',
    ])
  })

  it('has RLS enabled with no policies and an index on created_at', async () => {
    const rls = await ctx.admin<{ relrowsecurity: boolean }>(
      `select relrowsecurity from pg_class where oid = 'public.client_errors'::regclass`,
    )
    expect(rls[0].relrowsecurity).toBe(true)
    const policies = await ctx.admin(
      `select 1 from pg_policies where schemaname = 'public' and tablename = 'client_errors'`,
    )
    expect(policies).toHaveLength(0)
    const indexes = await ctx.admin<{ indexdef: string }>(
      `select indexdef from pg_indexes where schemaname = 'public' and tablename = 'client_errors'`,
    )
    expect(indexes.some((i) => /\(created_at\)/.test(i.indexdef))).toBe(true)
  })

  it('the function is SECURITY DEFINER with an empty search_path and no PUBLIC execute', async () => {
    const rows = await ctx.admin<{ prosecdef: boolean; config: string }>(
      `select prosecdef, array_to_string(proconfig, ',') as config from pg_proc
        where oid = 'public.report_client_errors(jsonb)'::regprocedure`,
    )
    expect(rows[0].prosecdef).toBe(true)
    expect(rows[0].config).toBe('search_path=""')
    await ctx.admin(`do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'nobody_role') then
        create role nobody_role nologin;
      end if;
    end $$`)
    const priv = await ctx.admin<{ ok: boolean }>(
      `select has_function_privilege('nobody_role', 'public.report_client_errors(jsonb)', 'execute') as ok`,
    )
    expect(priv[0].ok).toBe(false)
  })

  it('anon and authenticated can both call it', async () => {
    expect(await report([item()])).toBe(1)
    const rows = await ctx.asUser<{ n: number }>(userId, CALL, [
      JSON.stringify([item(), item()]),
    ])
    expect(rows[0].n).toBe(2)
    expect(await count()).toBe(3)
  })

  it('neither role can select from or insert into the table or the view', async () => {
    const insert = `insert into public.client_errors
      (source, name, app_version, build, online, standalone, lang, browser, os, flags, frames)
      values ('query', 'X', '1', 'dev', true, false, 'en', 'chrome', 'ios', '{}', '{}')`
    const asRoles = [
      (sql: string) => ctx.asAnon(sql),
      (sql: string) => ctx.asUser(userId, sql),
    ]
    for (const as of asRoles) {
      await expectPermissionDenied(as('select * from public.client_errors'))
      await expectPermissionDenied(as(insert))
      await expectPermissionDenied(as('select * from public.client_error_summary'))
      await expect(
        as(`insert into public.client_error_summary (source) values ('query')`),
      ).rejects.toThrow()
    }
    expect(await count()).toBe(0)
  })

  it('is safe to run again and keeps the rows', async () => {
    await report([item()])
    await ctx.db.exec(migration())
    expect(await count()).toBe(1)
    await expectPermissionDenied(ctx.asAnon('select * from public.client_errors'))
  })
})

describe('inserting', () => {
  it('stores every field of a valid item, arrays in order', async () => {
    const sent = item({
      code: 'MINIMA:quota_exceeded',
      online: false,
      standalone: true,
      lang: 'uk',
      browser: 'samsung',
      os: 'ios',
      flags: ['passkey', 'accounts'],
      frames: ['assets/b.js:2:3', 'assets/a.js:1'],
    })
    expect(await report([sent])).toBe(1)
    const rows = await ctx.admin<Item>(
      `select source, name, code, route, app_version, build, online, standalone, lang,
              browser, os, flags, frames from public.client_errors`,
    )
    expect(rows[0]).toEqual(sent)
  })

  it.each([
    ['code null', item({ code: null })],
    ['code absent', without('code')],
    ['route null', item({ route: null })],
    ['route absent', without('route')],
    ['empty flags and frames', item({ flags: [], frames: [] })],
    ['all four flags', item({ flags: ['accounts', 'sync', 'spaces', 'passkey'] })],
    ['five frames', item({ frames: Array<string>(5).fill('assets/a.js:1:2') })],
    ['40 character name', item({ name: 'N'.repeat(40) })],
    ['64 character code', item({ code: 'c'.repeat(64) })],
    ['81 character route', item({ route: `/${'r'.repeat(80)}` })],
    ['service-worker source', item({ source: 'service-worker' })],
  ])('accepts %s', async (_label, value) => {
    expect(await report([value])).toBe(1)
  })

  it.each<[string, unknown]>([
    ['an unknown key', item({ user_id: 'u1' })],
    ['a bad source', item({ source: 'console' })],
    ['a missing source', without('source')],
    ['a numeric source', item({ source: 5 })],
    ['a name starting with a digit', item({ name: '1Error' })],
    ['a name with a space', item({ name: 'My Error' })],
    ['a 41 character name', item({ name: 'N'.repeat(41) })],
    ['a missing name', without('name')],
    ['a code with a space', item({ code: 'no way' })],
    ['a 65 character code', item({ code: 'c'.repeat(65) })],
    ['a numeric code', item({ code: 7 })],
    ['a route without a slash', item({ route: 'transactions' })],
    ['a route with a query', item({ route: '/transactions?x=1' })],
    ['an 82 character route', item({ route: `/${'r'.repeat(81)}` })],
    ['a numeric route', item({ route: 3 })],
    ['a 21 character app_version', item({ app_version: '1'.repeat(21) })],
    ['a missing app_version', without('app_version')],
    ['an uppercase build', item({ build: 'ABC' })],
    ['a 13 character build', item({ build: 'a'.repeat(13) })],
    ['another lang', item({ lang: 'de' })],
    ['another browser', item({ browser: 'opera' })],
    ['another os', item({ os: 'chromeos' })],
    ['an unknown flag', item({ flags: ['sync', 'admin'] })],
    ['a numeric flag', item({ flags: [1] })],
    ['flags that are not an array', item({ flags: 'sync' })],
    ['missing flags', without('flags')],
    ['six frames', item({ frames: Array<string>(6).fill('assets/a.js:1:2') })],
    ['a URL frame', item({ frames: ['https://evil.example/a.js:1:2'] })],
    ['a frame without a line', item({ frames: ['assets/a.js'] })],
    ['a numeric frame', item({ frames: [12] })],
    ['frames that are not an array', item({ frames: {} })],
    ['a string for online', item({ online: 'true' })],
    ['a missing online', without('online')],
    ['a null standalone', item({ standalone: null })],
    ['null', null],
    ['a string', 'TypeError'],
    ['an array', [item()]],
  ])('drops only the item with %s', async (_label, bad) => {
    expect(await report([item({ name: 'First' }), bad, item({ name: 'Last' })])).toBe(2)
    const rows = await ctx.admin<{ name: string }>(
      'select name from public.client_errors order by id',
    )
    expect(rows.map((r) => r.name)).toEqual(['First', 'Last'])
  })

  it('considers only the first 20 elements', async () => {
    const batch = Array.from({ length: 25 }, (_, i) => item({ name: `E${i}` }))
    expect(await report(batch)).toBe(20)
    const rows = await ctx.admin<{ name: string }>(
      'select name from public.client_errors order by id',
    )
    expect(rows.map((r) => r.name)).toEqual(
      Array.from({ length: 20 }, (_, i) => `E${i}`),
    )
  })

  it('does not look past 20 invalid elements', async () => {
    const batch = [...Array<null>(20).fill(null), item()]
    expect(await report(batch)).toBe(0)
    expect(await count()).toBe(0)
  })

  it.each([
    ['an object', JSON.stringify(item())],
    ['a string', '"x"'],
    ['a number', '5'],
    ['SQL null', null],
  ])('returns 0 without raising for %s', async (_label, raw) => {
    const rows = await ctx.asAnon<{ n: number }>(CALL, [raw])
    expect(rows[0].n).toBe(0)
    expect(await count()).toBe(0)
  })
})

describe('retention and cap', () => {
  it('deletes rows older than 30 days on the next call and keeps younger ones', async () => {
    await seed(2, '31 days')
    await seed(3, '29 days')
    await report([item()])
    expect(await count(`created_at < now() - interval '30 days'`)).toBe(0)
    expect(await count()).toBe(4)
  })

  it('deletes at most 1,000 rows per call', async () => {
    await seed(1001, '31 days')
    await report([item()])
    expect(await count(`name = 'Seeded'`)).toBe(1)
    await report([item()])
    expect(await count(`name = 'Seeded'`)).toBe(0)
  })

  it('returns 0 and inserts nothing above 50,000 rows in 24 hours', async () => {
    await seed(50_001, '1 hour')
    expect(await report([item()])).toBe(0)
    expect(await count()).toBe(50_001)
  }, 60_000)

  it('still inserts at exactly 50,000 rows', async () => {
    await seed(50_000, '1 hour')
    expect(await report([item()])).toBe(1)
  }, 60_000)

  it('rows older than 24 hours do not count toward the cap', async () => {
    await seed(50_001, '2 days')
    expect(await report([item()])).toBe(1)
  }, 60_000)
})

describe('client_error_summary', () => {
  it('groups by day, source, name, code, app_version and build, newest and largest first', async () => {
    await report([
      item({ name: 'Rare' }),
      item({ name: 'Common' }),
      item({ name: 'Common', route: '/analytics', os: 'ios' }),
      item({ name: 'Common', build: 'zzz' }),
    ])
    await seed(5, '3 days')
    const cols = await ctx.admin<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_name = 'client_error_summary' order by ordinal_position`,
    )
    expect(cols.map((c) => c.column_name)).toEqual([
      'day',
      'source',
      'name',
      'code',
      'app_version',
      'build',
      'count',
    ])
    const rows = await ctx.admin<{ name: string; build: string; n: number }>(
      'select name, build, count::int as n from public.client_error_summary',
    )
    expect(rows).toHaveLength(4)
    expect(rows[0]).toEqual({ name: 'Common', build: 'abc1234', n: 2 })
    // The five older rows are the largest group but the oldest day.
    expect(rows[3]).toEqual({ name: 'Seeded', build: 'dev', n: 5 })
  })
})
