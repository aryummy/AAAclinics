-- The two ways a patient's booking is refused get the clinic's own error codes. P0004 is the code Postgres keeps for a failed
-- assertion, which ordinary error handling does not catch (found by supabase/tests/rules.sql). LV001: that time cannot be booked. LV002: it was just taken. A booking with no clinic is refused too.
create or replace function public.book_my_visit(p_id uuid, p_clinic text, p_date date, p_time text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null then raise exception 'signed out' using errcode = '28000'; end if;
  if not exists (select 1 from public.checkins c where c.id = p_id and c.patient_id = me) then raise exception 'no such check-in' using errcode = 'P0002'; end if;
  if p_date is null then update public.checkins set booking_clinic = null, booking_date = null, booking_time = null, booking_by = null where id = p_id; return; end if;
  if coalesce(p_clinic, '') not in ('toronto', 'vancouver') or p_date < current_date + 1 or p_date > current_date + 90 or not private.open_slot(p_date, p_time) then
    raise exception 'that time cannot be booked' using errcode = 'LV001'; end if;
  perform pg_advisory_xact_lock(hashtext(p_clinic || p_date::text || p_time));
  if exists (select 1 from public.checkins c where c.booking_clinic = p_clinic and c.booking_date = p_date and c.booking_time = p_time and c.id <> p_id) then
    raise exception 'that time was just taken' using errcode = 'LV002'; end if;
  update public.checkins set booking_clinic = p_clinic, booking_date = p_date, booking_time = p_time, booking_by = 'patient' where id = p_id;
end $$;
