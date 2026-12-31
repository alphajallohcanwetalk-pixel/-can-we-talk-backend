-- 022: Team roles the Founder and Director makes himself. Run once in the Supabase SQL editor; safe to run again.
-- Everything here adds; nothing existing is removed.
--
-- 1. team_roles: each role is a name and a list of permissions (the list is in backend/lib/staff.js).
-- 2. profiles.staff_roles: the roles a person holds. Several are allowed, and what they allow adds up.
-- 3. Picture uploads: whoever may change something with pictures.
-- profiles.staff_role (one role, migration 018) is copied and no longer read.
begin;

create table if not exists public.team_roles (
  key          text primary key check (key ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  name         text not null check (char_length(btrim(name)) between 2 and 60),
  description  text not null default '' check (char_length(description) <= 300),
  permissions  text[] not null check (cardinality(permissions) > 0 and permissions <@ array['essays', 'posts', 'events', 'gallery',
                 'books', 'prices', 'audio', 'orders', 'figures', 'messages', 'newsletter', 'comments', 'social', 'site', 'visits', 'technical']),
  sort_order   integer not null default 100,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists team_roles_name on public.team_roles (lower(btrim(name)));
alter table public.team_roles enable row level security;
revoke all on public.team_roles from anon, authenticated;
grant select, insert, update, delete on public.team_roles to service_role;

-- A start; every one can be changed or removed in the dashboard. Only on the first run.
insert into public.team_roles (key, name, description, permissions, sort_order)
select * from (values
  ('events', 'Events Manager', 'Plans events and looks after the people who register.', array['events', 'gallery'], 10),
  ('media', 'Social Media and Publications', 'Publishes articles, press and pictures, and writes to the newsletter.', array['essays', 'posts', 'gallery', 'newsletter', 'comments', 'social', 'visits'], 20),
  ('secretariat', 'Secretariat', 'Answers the public and keeps programmes, events and registrations in order.', array['messages', 'events', 'posts', 'newsletter'], 30),
  ('it', 'Website and IT', 'Keeps the website healthy, its pages current and its backups made.', array['technical', 'site', 'social', 'gallery', 'visits'], 40),
  ('sales', 'Sales Manager', 'Sets prices and postage, sends out orders and follows the sales.', array['orders', 'prices', 'figures', 'visits'], 50),
  ('editor', 'Books and Articles Editor', 'Looks after the books, the articles, the audio and what readers write.', array['books', 'essays', 'audio', 'gallery', 'comments'], 60),
  ('finance', 'Finance', 'Sees the sales figures. Changes nothing.', array['figures'], 70),
  ('community', 'Readers and Community', 'Welcomes readers: messages, comments and the newsletter.', array['messages', 'comments', 'newsletter'], 80)
) as r where not exists (select 1 from public.team_roles);

alter table public.profiles add column if not exists staff_roles text[] not null default '{}';
update public.profiles set staff_roles = array[case staff_role when 'communications' then 'secretariat' else staff_role end], staff_role = null
 where staff_role is not null;

-- Picture uploads go straight to Storage, whose policies ask this function (migration 013). The name stays,
-- so the policies need no change.
create or replace function public.current_user_is_author()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
     where p.id = (select auth.uid())
       and (p.is_author = true or exists (
         select 1 from public.team_roles r
          where r.key = any (p.staff_roles)
            and r.permissions && array['essays', 'posts', 'events', 'gallery', 'books', 'audio', 'site']))
  );
$$;
revoke all on function public.current_user_is_author() from public, anon;
grant execute on function public.current_user_is_author() to authenticated, service_role;

commit;

-- Verify (8 roles; the second must say false for anon):
--   select key, name, permissions from public.team_roles order by sort_order;
--   select has_table_privilege('anon', 'public.team_roles', 'select');
