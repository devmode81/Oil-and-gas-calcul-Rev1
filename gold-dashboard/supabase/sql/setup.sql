-- Gold Macro Intelligence: everything lives in its own `gold` schema plus `gold-*` cron jobs.
-- Safe to re-run. Remove everything with teardown.sql (or `npm run teardown`).

create schema if not exists gold;
revoke all on schema gold from public, anon, authenticated;

create table if not exists gold.cache (
  key        text primary key,
  fetched_at timestamptz not null default now(),
  payload    jsonb not null
);

create table if not exists gold.snapshots (
  taken_at     timestamptz primary key,
  gold_price   numeric,
  silver_price numeric,
  gold_score   numeric not null,
  gold_bias    text not null,
  gold_conf    numeric not null,
  silver_score numeric,
  silver_bias  text,
  silver_conf  numeric,
  tech_score   numeric,
  event_risk   text,
  detail       jsonb
);

create table if not exists gold.runs (
  id     bigint generated always as identity primary key,
  ran_at timestamptz not null default now(),
  task   text not null,
  ok     boolean not null,
  ms     integer,
  errors jsonb
);
create index if not exists runs_ran_at on gold.runs (ran_at);

-- market ticks for release-reaction checks: the seven core indicators plus gold, silver and S&P futures, every 2 minutes
-- src: c = live quote feed, y = intraday bars backfilled after a gap
create table if not exists gold.ticks (
  t      timestamptz primary key,
  src    text not null default 'c',
  gold   real, silver real, dxy real, us10y real, us2y real, real10 real, spx real, es real, vix real
);

-- one row per official release: the reading as first published, and the market's reaction
create table if not exists gold.releases (
  report      text not null,
  sig         text not null,
  period      text not null,
  released_at timestamptz,
  detected_at timestamptz not null default now(),
  score       real not null,
  stance      text not null,
  analysis    jsonb not null,
  reaction    jsonb,
  final       boolean not null default false,
  primary key (report, sig)
);
create index if not exists releases_released_at on gold.releases (released_at);

-- function URL and shared key (written by scripts/deploy.mjs, never committed)
create table if not exists gold.settings (key text primary key, value text not null);

revoke all on all tables in schema gold from public, anon, authenticated;
alter default privileges in schema gold revoke all on tables from public, anon, authenticated;

create or replace function gold.invoke(task text) returns bigint
language sql security definer set search_path = gold, net, pg_temp as $$
  select net.http_post(
    url := (select value from gold.settings where key = 'url') || '?task=' || task,
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-gold-key', (select value from gold.settings where key = 'key')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
$$;
revoke all on function gold.invoke(text) from public, anon, authenticated;

select cron.schedule('gold-live',  '*/2 * * * *',  $$select gold.invoke('live')$$);
select cron.schedule('gold-daily', '7,37 * * * *', $$select gold.invoke('daily')$$);
select cron.schedule('gold-macro', '13 */6 * * *', $$select gold.invoke('macro')$$);
select cron.schedule('gold-reports', '1-59/5 * * * *', $$select gold.invoke('reports')$$);
select cron.schedule('gold-schedule', '19 * * * *', $$select gold.invoke('schedule')$$);
select cron.schedule('gold-prune', '41 3 * * *',
  $$delete from gold.runs where ran_at < now() - interval '7 days';
    delete from gold.snapshots where taken_at < now() - interval '3 years';
    delete from gold.ticks where t < now() - interval '120 days'$$);
