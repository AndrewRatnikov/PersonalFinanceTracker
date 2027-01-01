-- MinimaSpend client error reports: an anonymous, write-only log of failures on
-- users' devices. One table nobody can read from the app, the SECURITY DEFINER
-- function the client posts to (src/lib/errorReport.ts), and a summary view for
-- the dashboard. See docs/db.md section 10.
--
-- Independent of 20261023000000_sync_server.sql and
-- 20261029000000_family_spaces.sql: it can be applied before or after them.
--
-- Safe to run more than once: the table and the index use IF NOT EXISTS, the
-- function and the view are replaced, and the privileges are set again. Stored
-- rows are kept.
--
-- Privacy: no user id, no IP address and no device id is stored, and no error
-- message. The anon key is public, so the function checks every field again and
-- silently drops an item that has an unknown key or a value outside the
-- allowed patterns. Rows older than 30 days are deleted when a later report
-- arrives (at most 1,000 per call), and nothing is inserted while more than
-- 50,000 rows are younger than 24 hours.

-- ── Table ───────────────────────────────────────────────────────────────────

create table if not exists public.client_errors (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  source text not null,
  name text not null,
  code text null,
  route text null,
  app_version text not null,
  build text not null,
  online boolean not null,
  standalone boolean not null,
  lang text not null,
  browser text not null,
  os text not null,
  flags text[] not null,
  frames text[] not null
);
create index if not exists client_errors_created_at_idx on public.client_errors (created_at);

-- No policies on purpose: only the function below writes, only the owner reads.
alter table public.client_errors enable row level security;
revoke all on table public.client_errors from public, anon, authenticated;
revoke all on sequence public.client_errors_id_seq from public, anon, authenticated;

-- ── Report function ─────────────────────────────────────────────────────────

-- Separate CONTINUE statements on purpose: SQL does not guarantee the order of
-- AND / OR, and jsonb_array_length() raises on a value that is not an array.
create or replace function public.report_client_errors(batch jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  item jsonb;
  inserted integer := 0;
begin
  delete from public.client_errors
   where id in (
     select e.id from public.client_errors e
      where e.created_at < now() - interval '30 days'
      order by e.created_at
      limit 1000
      for update skip locked
   );

  if batch is null or jsonb_typeof(batch) <> 'array' then
    return 0;
  end if;

  if (select count(*) from public.client_errors e
       where e.created_at > now() - interval '24 hours') > 50000 then
    return 0;
  end if;

  for i in 0 .. least(jsonb_array_length(batch), 20) - 1 loop
    item := batch -> i;
    continue when jsonb_typeof(item) <> 'object';
    continue when exists (
      select 1 from jsonb_object_keys(item) as k(key)
       where k.key <> all (array['source', 'name', 'code', 'route', 'app_version', 'build',
         'online', 'standalone', 'lang', 'browser', 'os', 'flags', 'frames']));
    continue when exists (
      select 1 from unnest(array['source', 'name', 'app_version', 'build', 'lang', 'browser', 'os']) as r(key)
       where jsonb_typeof(item -> r.key) is distinct from 'string');
    continue when coalesce(jsonb_typeof(item -> 'code'), 'null') not in ('string', 'null');
    continue when coalesce(jsonb_typeof(item -> 'route'), 'null') not in ('string', 'null');
    continue when jsonb_typeof(item -> 'online') is distinct from 'boolean';
    continue when jsonb_typeof(item -> 'standalone') is distinct from 'boolean';
    continue when jsonb_typeof(item -> 'flags') is distinct from 'array';
    continue when jsonb_typeof(item -> 'frames') is distinct from 'array';
    continue when (item ->> 'source') <> all (array['query', 'mutation', 'sync', 'family',
      'conversion', 'boundary', 'window', 'promise', 'service-worker']);
    continue when (item ->> 'name') !~ '^[A-Za-z][A-Za-z0-9_]{0,39}$';
    continue when (item ->> 'code') !~ '^[A-Za-z0-9_:.-]{1,64}$';
    continue when (item ->> 'route') !~ '^/[A-Za-z0-9/_$.-]{0,80}$';
    continue when (item ->> 'app_version') !~ '^[0-9A-Za-z.+-]{1,20}$';
    continue when (item ->> 'build') !~ '^[0-9a-z]{1,12}$';
    continue when (item ->> 'lang') <> all (array['en', 'uk']);
    continue when (item ->> 'browser') <> all (array['chrome', 'safari', 'firefox', 'edge', 'samsung', 'other']);
    continue when (item ->> 'os') <> all (array['ios', 'android', 'macos', 'windows', 'linux', 'other']);
    continue when jsonb_array_length(item -> 'flags') > 4;
    continue when exists (
      select 1 from jsonb_array_elements(item -> 'flags') as f(value)
       where jsonb_typeof(f.value) <> 'string'
          or (f.value #>> '{}') <> all (array['accounts', 'sync', 'spaces', 'passkey']));
    continue when jsonb_array_length(item -> 'frames') > 5;
    continue when exists (
      select 1 from jsonb_array_elements(item -> 'frames') as f(value)
       where jsonb_typeof(f.value) <> 'string'
          or (f.value #>> '{}') !~ '^[A-Za-z0-9_./-]{1,120}:[0-9]{1,7}(:[0-9]{1,7})?$');

    insert into public.client_errors
      (source, name, code, route, app_version, build, online, standalone, lang, browser, os, flags, frames)
    values (
      item ->> 'source', item ->> 'name', item ->> 'code', item ->> 'route',
      item ->> 'app_version', item ->> 'build',
      (item ->> 'online')::boolean, (item ->> 'standalone')::boolean,
      item ->> 'lang', item ->> 'browser', item ->> 'os',
      array(select f.value from jsonb_array_elements_text(item -> 'flags') with ordinality as f(value, n) order by f.n),
      array(select f.value from jsonb_array_elements_text(item -> 'frames') with ordinality as f(value, n) order by f.n)
    );
    inserted := inserted + 1;
  end loop;
  return inserted;
end;
$$;

revoke all on function public.report_client_errors(jsonb) from public, anon, authenticated;
grant execute on function public.report_client_errors(jsonb) to anon, authenticated;

-- ── Summary (dashboard / SQL editor only) ───────────────────────────────────

create or replace view public.client_error_summary
with (security_invoker = true) as
select (e.created_at at time zone 'utc')::date as day,
       e.source, e.name, e.code, e.app_version, e.build, count(*) as count
  from public.client_errors e
 group by 1, 2, 3, 4, 5, 6
 order by day desc, count desc;
revoke all on table public.client_error_summary from public, anon, authenticated;
