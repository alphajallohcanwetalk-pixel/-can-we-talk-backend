-- 019_audit_hardening.sql
begin;

-- 1. Only the API may empty the error log. 007 took the right from anon and authenticated, but every
--    role still had it through PUBLIC.
revoke all on function public.prune_error_logs(integer) from public, anon, authenticated;
grant execute on function public.prune_error_logs(integer) to service_role;

-- 2. The site only uploads. Changing and deleting stored files goes through the API or the Supabase
--    dashboard, so an events or communications login cannot wipe every cover and film.
drop policy if exists "Authors can update cover images" on storage.objects;
drop policy if exists "Authors can delete cover images" on storage.objects;
drop policy if exists "Authors can update media" on storage.objects;
drop policy if exists "Authors can delete media" on storage.objects;

-- 3. A chapter that people bought cannot disappear: deleting it, or its book, is refused.
alter table public.chapter_purchases drop constraint if exists chapter_purchases_chapter_id_fkey;
alter table public.chapter_purchases add constraint chapter_purchases_chapter_id_fkey
  foreign key (chapter_id) references public.audiobook_chapters (id);

-- 4. No negative prices. NOT VALID: only new and changed rows are checked.
alter table public.book_formats drop constraint if exists book_formats_price_not_negative;
alter table public.book_formats add constraint book_formats_price_not_negative check (price_cents >= 0) not valid;

-- 5. When an article was emailed to the newsletter, so it can go out only once.
alter table public.essays add column if not exists newsletter_sent_at timestamptz;

commit;

-- Verify (must be false):
--   select has_function_privilege('anon', 'public.prune_error_logs(integer)', 'execute');
-- Undo: 2 = the four "create policy" statements in 013 and 014; 3 = the same constraint with
--   "on delete cascade"; 4 = drop constraint book_formats_price_not_negative.
