-- Staff bookings reach the clinic's HighLevel calendar (supabase/functions/calendar-visit).
-- visit_calendar is what HighLevel holds for a check-in, as far as this app knows: which appointment, and when. The staff page compares it with the
-- booking to say whether the calendar matches. `online` is true when the visit began as the patient's own booking on HighLevel's page, where the
-- deposit is paid: it stays true when staff move the visit, so the deposit is not forgotten.
-- Staff (both sign-in steps) can read it. Nobody writes to it directly: only the functions below do.
create table public.visit_calendar (
  checkin_id uuid primary key references public.checkins (id) on delete cascade,
  event_id text check (event_id ~ '^[A-Za-z0-9_-]{1,80}$'), -- empty for a visit booked on HighLevel's page, until it has been looked up
  clinic text not null check (clinic in ('toronto', 'vancouver')),
  day date not null,
  at text not null check (at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  online boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.visit_calendar enable row level security;
revoke all on public.visit_calendar from public, anon, authenticated;
grant select on public.visit_calendar to authenticated;
create policy "staff read" on public.visit_calendar for select to authenticated using (private.is_staff());

-- Before staff move or cancel a visit the patient booked on HighLevel's page, notes where it is, so that appointment can be found and changed.
create function private.hold_visit(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_staff() then return; end if;
  insert into public.visit_calendar (checkin_id, clinic, day, at, online)
    select c.id, c.booking_clinic, c.booking_date, c.booking_time, true from public.checkins c where c.id = p_id and c.booking_by = 'patient' and c.booking_date is not null
    on conflict (checkin_id) do update set event_id = null, clinic = excluded.clinic, day = excluded.day, at = excluded.at, online = true, updated_at = now();
end $$;
revoke all on function private.hold_visit(uuid) from public, anon;
grant execute on function private.hold_visit(uuid) to authenticated;

create or replace function public.save_booking(p_id uuid, p_clinic text, p_date date, p_time text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if p_date is not null then
    perform pg_advisory_xact_lock(hashtext(coalesce(p_clinic, '') || p_date::text || coalesce(p_time, '')));
    if exists (select 1 from public.checkins c where c.booking_clinic = p_clinic and c.booking_date = p_date and c.booking_time = p_time and c.id <> p_id) then
      raise exception 'that time was just taken' using errcode = 'LV002'; end if;
  end if;
  perform private.hold_visit(p_id);
  update public.checkins set booking_clinic = p_clinic, booking_date = p_date, booking_time = p_time, booking_by = case when p_date is not null then 'clinic' end where id = p_id;
  if not found then raise exception 'no such check-in' using errcode = 'P0002'; end if;
end $$;

-- For calendar-visit, with the staff member's own sign-in: the booking, who it is for, and what HighLevel holds.
create function public.visit_for_calendar(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not private.is_staff() then raise exception 'not allowed' using errcode = '42501'; end if;
  select jsonb_build_object(
    'visit', case when c.booking_date is not null then jsonb_build_object('clinic', c.booking_clinic, 'date', c.booking_date, 'time', c.booking_time, 'by', c.booking_by) end,
    'held', case when h.checkin_id is not null then jsonb_build_object('event', h.event_id, 'clinic', h.clinic, 'date', h.day, 'time', h.at) end,
    'patient', jsonb_build_object('name', p.name, 'email', p.email, 'phone', p.phone)) into v
    from public.checkins c join public.profiles p on p.id = c.patient_id left join public.visit_calendar h on h.checkin_id = c.id where c.id = p_id;
  return v;
end $$;
-- What HighLevel holds now. No clinic means it holds nothing for this check-in any more.
create function public.visit_in_calendar(p_id uuid, p_event text, p_clinic text, p_date date, p_time text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_clinic is null then delete from public.visit_calendar where checkin_id = p_id; return; end if;
  insert into public.visit_calendar (checkin_id, event_id, clinic, day, at) values (p_id, p_event, p_clinic, p_date, p_time)
    on conflict (checkin_id) do update set event_id = excluded.event_id, clinic = excluded.clinic, day = excluded.day, at = excluded.at, updated_at = now();
end $$;
revoke all on function public.visit_for_calendar(uuid), public.visit_in_calendar(uuid, text, text, date, text) from public, anon;
grant execute on function public.visit_for_calendar(uuid), public.visit_in_calendar(uuid, text, text, date, text) to authenticated;
