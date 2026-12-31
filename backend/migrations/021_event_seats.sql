-- 021_event_seats.sql
-- An event cannot be filled past its number of seats, even when two people take the last one in the
-- same second: each registration waits for the event's row, counts again, and goes to the waiting
-- list when there is no room. Staff can still confirm anyone from the dashboard.
-- Safe to run more than once.
create or replace function public.event_seat_check() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  room integer;
  taken integer;
begin
  select capacity into room from public.events where id = new.event_id for update;
  if room is null then return new; end if;
  select coalesce(sum(seats), 0) into taken from public.event_registrations
    where event_id = new.event_id and id <> new.id and status in ('new', 'confirmed');
  if taken + new.seats > room then new.status := 'waitlist'; end if;
  return new;
end $$;
revoke all on function public.event_seat_check() from public, anon, authenticated;
grant execute on function public.event_seat_check() to service_role;

drop trigger if exists event_seat_check_new on public.event_registrations;
create trigger event_seat_check_new before insert on public.event_registrations
  for each row when (new.status = 'new') execute function public.event_seat_check();
-- Someone who cancelled and registers again.
drop trigger if exists event_seat_check_again on public.event_registrations;
create trigger event_seat_check_again before update on public.event_registrations
  for each row when (old.status = 'cancelled' and new.status = 'new') execute function public.event_seat_check();

-- Verify (must be 2):
--   select count(*) from pg_trigger where tgname in ('event_seat_check_new', 'event_seat_check_again');
