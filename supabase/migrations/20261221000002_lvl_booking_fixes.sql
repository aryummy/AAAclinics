-- TWO BOOKING FIXES (2026-12-21).
-- 1. "Tomorrow" is the clinic's tomorrow. The database keeps UTC, where the next day starts at 7 or 8 p.m. in Toronto (4 or 5 p.m. in Vancouver),
--    so every evening the app offered the next day's free times and book_my_visit refused them.
-- 2. One person per time. book_my_visit refused a time another check-in already has, but save_booking (staff) did not. Now both do, with the
--    same code (LV002), and the index makes it impossible by any route.
create function private.clinic_today(p_clinic text, p_at timestamptz) returns date language sql stable set search_path = '' as $$
  select (p_at at time zone case p_clinic when 'vancouver' then 'America/Vancouver' else 'America/Toronto' end)::date
$$;
revoke all on function private.clinic_today(text, timestamptz) from public, anon, authenticated;

create unique index checkins_one_per_slot on public.checkins (booking_clinic, booking_date, booking_time) where booking_date is not null;

create or replace function public.book_my_visit(p_id uuid, p_clinic text, p_date date, p_time text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); today date := private.clinic_today(p_clinic, now());
begin
  if me is null then raise exception 'signed out' using errcode = '28000'; end if;
  if not exists (select 1 from public.checkins c where c.id = p_id and c.patient_id = me) then raise exception 'no such check-in' using errcode = 'P0002'; end if;
  if p_date is null then update public.checkins set booking_clinic = null, booking_date = null, booking_time = null, booking_by = null where id = p_id; return; end if;
  if coalesce(p_clinic, '') not in ('toronto', 'vancouver') or p_date < today + 1 or p_date > today + 90 or not private.open_slot(p_date, p_time) then
    raise exception 'that time cannot be booked' using errcode = 'LV001'; end if;
  perform pg_advisory_xact_lock(hashtext(p_clinic || p_date::text || p_time));
  if exists (select 1 from public.checkins c where c.booking_clinic = p_clinic and c.booking_date = p_date and c.booking_time = p_time and c.id <> p_id) then
    raise exception 'that time was just taken' using errcode = 'LV002'; end if;
  update public.checkins set booking_clinic = p_clinic, booking_date = p_date, booking_time = p_time, booking_by = 'patient' where id = p_id;
end $$;

-- Runs as the person asking, as before: anyone who is not staff finds no row to change.
create or replace function public.save_booking(p_id uuid, p_clinic text, p_date date, p_time text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if p_date is not null then
    perform pg_advisory_xact_lock(hashtext(coalesce(p_clinic, '') || p_date::text || coalesce(p_time, '')));
    if exists (select 1 from public.checkins c where c.booking_clinic = p_clinic and c.booking_date = p_date and c.booking_time = p_time and c.id <> p_id) then
      raise exception 'that time was just taken' using errcode = 'LV002'; end if;
  end if;
  update public.checkins set booking_clinic = p_clinic, booking_date = p_date, booking_time = p_time, booking_by = case when p_date is not null then 'clinic' end where id = p_id;
  if not found then raise exception 'no such check-in' using errcode = 'P0002'; end if;
end $$;
