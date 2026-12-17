-- =====================================================================
-- Fitness Tracker — Supabase schema (safe to run more than once)
-- Run in: Supabase Dashboard → SQL Editor → New query → paste → Run
-- This script NEVER drops or deletes your data.
-- =====================================================================

-- One generic table stores every record type (profile, measurements,
-- products, food entries, workouts, ...). The record body lives in `data`
-- (JSON), so future app versions can add fields without schema migrations.
create table if not exists public.records (
  user_id           uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  collection        text        not null,
  id                text        not null,
  date              text,                       -- 'YYYY-MM-DD' for date-based records
  data              jsonb       not null,
  updated_ms        bigint      not null,       -- client timestamp (last-write-wins)
  deleted           boolean     not null default false, -- soft delete so deletions sync
  server_updated_at timestamptz not null default now(),
  primary key (user_id, collection, id)
);

create index if not exists records_user_server_updated_idx on public.records (user_id, server_updated_at);
create index if not exists records_user_collection_date_idx on public.records (user_id, collection, date);

-- Keep server_updated_at current on every insert/update (used for incremental pulls)
create or replace function public.records_touch() returns trigger
language plpgsql as $$
begin
  new.server_updated_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
for each row execute function public.records_touch();

-- Row Level Security: each signed-in user can only see and change their own rows.
alter table public.records enable row level security;

drop policy if exists "records_select_own" on public.records;
drop policy if exists "records_insert_own" on public.records;
drop policy if exists "records_update_own" on public.records;
drop policy if exists "records_delete_own" on public.records;

create policy "records_select_own" on public.records for select to authenticated using ((select auth.uid()) = user_id);
create policy "records_insert_own" on public.records for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "records_update_own" on public.records for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "records_delete_own" on public.records for delete to authenticated using ((select auth.uid()) = user_id);

-- Anonymous (not signed-in) visitors get nothing.
revoke all on public.records from anon;
grant select, insert, update, delete on public.records to authenticated;
