-- SAME-DAY BOOKINGS (2026-12-23). A visit is now booked, and its deposit paid, on the clinic's own HighLevel page, which also offers times later today.
-- book_my_visit only accepted tomorrow onwards, so it would refuse to note a visit that is already booked and paid. It now accepts the clinic's today.
-- Everything else is as it was in 20261221000002: the person's own check-in, a real time of day, at most 90 days ahead, one check-in per time.
create or replace function public.book_my_visit(p_id uuid, p_clinic text, p_date date, p_time text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); today date := private.clinic_today(p_clinic, now());
begin
  if me is null then raise exception 'signed out' using errcode = '28000'; end if;
  if not exists (select 1 from public.checkins c where c.id = p_id and c.patient_id = me) then raise exception 'no such check-in' using errcode = 'P0002'; end if;
  if p_date is null then update public.checkins set booking_clinic = null, booking_date = null, booking_time = null, booking_by = null where id = p_id; return; end if;
  if coalesce(p_clinic, '') not in ('toronto', 'vancouver') or p_date < today or p_date > today + 90 or not private.open_slot(p_date, p_time) then
    raise exception 'that time cannot be booked' using errcode = 'LV001'; end if;
  perform pg_advisory_xact_lock(hashtext(p_clinic || p_date::text || p_time));
  if exists (select 1 from public.checkins c where c.booking_clinic = p_clinic and c.booking_date = p_date and c.booking_time = p_time and c.id <> p_id) then
    raise exception 'that time was just taken' using errcode = 'LV002'; end if;
  update public.checkins set booking_clinic = p_clinic, booking_date = p_date, booking_time = p_time, booking_by = 'patient' where id = p_id;
end $$;
