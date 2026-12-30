-- 018: The Misfit Voice Foundation. Run once (Supabase SQL editor or the pooler); safe to run again.
-- Take a database backup first. Everything here adds; nothing existing is changed or removed.
--
-- 1. essays: section of The Misfit Voice, and scheduled publishing.
-- 2. foundation_posts: campaigns, reports, statements, press releases, podcasts and partnerships, shown on
--    the Human Rights, Peacebuilding, Arts and Culture, Media Centre and Support pages.
-- 3. events and event_registrations: the International Events page.
-- 4. Team roles: profiles.staff_role, and staff_activity (who changed what).
-- 5. page_views: visits per page per day. No visitor is identified: no address, cookie or device is stored.

begin;

-- 1. Essays ------------------------------------------------------------------
alter table public.essays add column if not exists section text;
alter table public.essays add column if not exists publish_at timestamptz;
-- When readers were told about it. Everything already published counts as told.
do $$ begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'essays' and column_name = 'announced_at') then
    alter table public.essays add column announced_at timestamptz;
    update public.essays set announced_at = coalesce(created_at, now()) where published;
  end if;
end $$;

-- 2. Foundation posts --------------------------------------------------------
create table if not exists public.foundation_posts (
  id          uuid primary key default gen_random_uuid(),
  area        text not null check (area in ('rights', 'peace', 'culture', 'media', 'support')),
  kind        text not null check (kind in ('campaign', 'report', 'statement', 'initiative', 'press_release', 'interview', 'podcast', 'partnership')),
  title       text not null check (char_length(title) between 1 and 300),
  summary     text check (summary is null or char_length(summary) <= 2000),
  body        text check (body is null or char_length(body) <= 60000),
  image_url   text,
  link_url    text,
  item_date   date,
  published   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists foundation_posts_area_idx on public.foundation_posts (area, item_date desc);
alter table public.foundation_posts enable row level security;
revoke all on public.foundation_posts from anon, authenticated;
grant select, insert, update, delete on public.foundation_posts to service_role;

-- 3. Events ------------------------------------------------------------------
create table if not exists public.events (
  id                 uuid primary key default gen_random_uuid(),
  title              text not null check (char_length(title) between 1 and 300),
  summary            text check (summary is null or char_length(summary) <= 4000),
  starts_on          date,
  ends_on            date,
  time_text          text check (time_text is null or char_length(time_text) <= 120),
  venue              text check (venue is null or char_length(venue) <= 300),
  city               text check (city is null or char_length(city) <= 120),
  country            text check (country is null or char_length(country) <= 120),
  programme          text[] not null default '{}',
  poster_url         text,
  link_url           text,
  registration_open  boolean not null default false,
  capacity           integer check (capacity is null or capacity between 1 and 100000),
  featured           boolean not null default false,
  published          boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
create index if not exists events_starts_idx on public.events (starts_on);
alter table public.events enable row level security;
revoke all on public.events from anon, authenticated;
grant select, insert, update, delete on public.events to service_role;

create table if not exists public.event_registrations (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.events(id) on delete restrict,
  name        text not null check (char_length(name) between 1 and 120),
  email       text not null check (char_length(email) between 3 and 200),
  country     text check (country is null or char_length(country) <= 120),
  seats       integer not null default 1 check (seats between 1 and 10),
  note        text check (note is null or char_length(note) <= 1000),
  status      text not null default 'new' check (status in ('new', 'confirmed', 'waitlist', 'cancelled')),
  created_at  timestamptz not null default now()
);
create unique index if not exists event_registrations_once on public.event_registrations (event_id, lower(email));
alter table public.event_registrations enable row level security;
revoke all on public.event_registrations from anon, authenticated;
grant select, insert, update, delete on public.event_registrations to service_role;

-- The first event, from the Foundation's brief. Venue and time are still to be confirmed.
insert into public.events (title, summary, starts_on, city, country, programme, featured, registration_open)
select 'New York literary and cultural programme',
       'A literary and book engagement around Monopoly of Happiness and Mr. President, Can We Talk?, with a Fulbe Cultural Evening and time to meet readers, writers and partners from around the world.',
       date '2027-05-22', 'New York', 'United States',
       array['International literary and book engagement', 'Discussions on Monopoly of Happiness and Mr. President, Can We Talk?', 'Fulbe Cultural Evening', 'Cultural storytelling and heritage', 'International networking and community engagement'],
       true, true
where not exists (select 1 from public.events);

-- 4. Team --------------------------------------------------------------------
-- The Founder and Director keeps is_author (everything). Other people get one role:
--   editor: articles, programmes and press, books, audio, gallery, reader comments
--   events: events, registrations, gallery
--   communications: messages, newsletter, programmes and press
alter table public.profiles add column if not exists staff_role text;
do $$ begin
  alter table public.profiles add constraint profiles_staff_role check (staff_role is null or staff_role in ('editor', 'events', 'communications'));
exception when duplicate_object then null; end $$;

create table if not exists public.staff_activity (
  id          bigint generated always as identity primary key,
  user_id     uuid references public.profiles(id) on delete set null,
  email       text,
  action      text not null,
  created_at  timestamptz not null default now()
);
create index if not exists staff_activity_recent on public.staff_activity (created_at desc);
alter table public.staff_activity enable row level security;
revoke all on public.staff_activity from anon, authenticated;
grant select, insert on public.staff_activity to service_role;

-- Picture uploads go straight to Storage, whose policies ask this function (migration 013).
-- Editors and event staff may upload too. The name stays, so the policies need no change.
create or replace function public.current_user_is_author()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
     where profiles.id = (select auth.uid())
       and (profiles.is_author = true or profiles.staff_role in ('editor', 'events', 'communications'))
  );
$$;
revoke all on function public.current_user_is_author() from public, anon;
grant execute on function public.current_user_is_author() to authenticated, service_role;

-- 5. Visits ------------------------------------------------------------------
create table if not exists public.page_views (
  day    date not null default current_date,
  page   text not null check (char_length(page) between 1 and 80),
  views  integer not null default 0,
  primary key (day, page)
);
alter table public.page_views enable row level security;
revoke all on public.page_views from anon, authenticated;
grant select, insert, update on public.page_views to service_role;

create or replace function public.count_page_view(p_page text)
returns void language sql security definer set search_path = ''
as $$
  insert into public.page_views (day, page, views) values (current_date, left(p_page, 80), 1)
  on conflict (day, page) do update set views = public.page_views.views + 1;
$$;
revoke all on function public.count_page_view(text) from public, anon, authenticated;
grant execute on function public.count_page_view(text) to service_role;

commit;
