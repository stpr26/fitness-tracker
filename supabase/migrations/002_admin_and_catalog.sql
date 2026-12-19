-- =====================================================================
-- Fitness Tracker — 002: admin role + shared food/meal catalog
-- Run AFTER 001_init.sql, in: Supabase → SQL Editor → New query → Run.
-- Safe to run more than once. It never deletes user data.
-- =====================================================================

-- ---------------------------------------------------------------- admins
-- A user is an admin when their id is listed here. Add yourself with:
--   insert into public.admins (user_id)
--   select id from auth.users where email = 'YOUR-EMAIL@example.com'
--   on conflict do nothing;
create table if not exists public.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
drop policy if exists "admins_select_self" on public.admins;
create policy "admins_select_self" on public.admins for select to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.admins from anon, authenticated;
grant select on public.admins to authenticated;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------- catalog
-- Shared foods/meals managed by admins. Every signed-in user can read it.
-- A user's own edits are stored as private copies in public.records
-- (collection 'products', same id), so the shared item never changes for others.
create table if not exists public.catalog (
  id         text primary key,
  data       jsonb not null,
  deleted    boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
create index if not exists catalog_updated_idx on public.catalog (updated_at);

create or replace function public.catalog_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists catalog_touch on public.catalog;
create trigger catalog_touch before insert or update on public.catalog
for each row execute function public.catalog_touch();

alter table public.catalog enable row level security;
drop policy if exists "catalog_read_all"     on public.catalog;
drop policy if exists "catalog_admin_insert" on public.catalog;
drop policy if exists "catalog_admin_update" on public.catalog;
drop policy if exists "catalog_admin_delete" on public.catalog;
create policy "catalog_read_all"     on public.catalog for select to authenticated using (true);
create policy "catalog_admin_insert" on public.catalog for insert to authenticated with check (public.is_admin());
create policy "catalog_admin_update" on public.catalog for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "catalog_admin_delete" on public.catalog for delete to authenticated using (public.is_admin());
revoke all on public.catalog from anon;
grant select, insert, update, delete on public.catalog to authenticated;

-- ---------------------------------------------------------------- admin functions
-- Users list for the admin page (e-mail, name from profile, activity). Passwords are never readable.
create or replace function public.admin_users()
returns table (
  id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz,
  email_confirmed boolean, name text, records bigint, last_activity timestamptz, is_admin boolean
)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  return query
  select u.id,
         u.email::text,
         u.created_at,
         u.last_sign_in_at,
         (u.email_confirmed_at is not null),
         (select r.data->>'name' from public.records r
           where r.user_id = u.id and r.collection = 'profile' and not r.deleted limit 1),
         (select count(*) from public.records r where r.user_id = u.id and not r.deleted),
         (select max(r.server_updated_at) from public.records r where r.user_id = u.id),
         exists (select 1 from public.admins a where a.user_id = u.id)
  from auth.users u
  order by u.created_at desc;
end $$;
revoke execute on function public.admin_users() from public, anon;
grant execute on function public.admin_users() to authenticated;

-- Totals for the admin dashboard.
create or replace function public.admin_stats()
returns json
language plpgsql stable security definer set search_path = public, auth as $$
declare result json;
begin
  if not public.is_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  select json_build_object(
    'users',            (select count(*) from auth.users),
    'new_7d',           (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'new_30d',          (select count(*) from auth.users where created_at > now() - interval '30 days'),
    'active_7d',        (select count(distinct user_id) from public.records where server_updated_at > now() - interval '7 days'),
    'active_30d',       (select count(distinct user_id) from public.records where server_updated_at > now() - interval '30 days'),
    'food_entries_7d',  (select count(*) from public.records where collection = 'foods' and not deleted and server_updated_at > now() - interval '7 days'),
    'workouts_7d',      (select count(*) from public.records where collection = 'workouts' and not deleted and server_updated_at > now() - interval '7 days'),
    'measurements',     (select count(*) from public.records where collection = 'measurements' and not deleted),
    'user_products',    (select count(*) from public.records where collection = 'products' and not deleted),
    'catalog_items',    (select count(*) from public.catalog where not deleted)
  ) into result;
  return result;
end $$;
revoke execute on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;

-- Delete a user account and all of its data (cascades to public.records). Admins cannot delete themselves here.
create or replace function public.admin_delete_user(target uuid)
returns void
language plpgsql volatile security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if target = auth.uid() then
    raise exception 'cannot delete your own account here';
  end if;
  delete from auth.users where id = target;
end $$;
revoke execute on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;
