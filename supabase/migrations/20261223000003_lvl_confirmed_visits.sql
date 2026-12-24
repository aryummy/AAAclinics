-- A visit booked by phone or on the website, confirmed by staff before the patient has sent a scan (2026-12-23).
-- Staff find the patient's account and save the visit here. Only then does the app say the booking is confirmed and ask for the scan. When the scan
-- arrives, the visit moves onto it by itself (the two triggers below) and its row here goes. One waiting visit for each patient.
create table public.confirmed_visits (
  patient_id uuid primary key references public.profiles (id) on delete cascade,
  clinic text not null check (clinic in ('toronto', 'vancouver')),
  day date not null,
  at text not null check (at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  deposit boolean not null default false, -- staff saw that the deposit was paid online
  saved_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint confirmed_visits_slot unique (clinic, day, at)
);
create index confirmed_visits_saved_by on public.confirmed_visits (saved_by);
alter table public.confirmed_visits enable row level security;
revoke all on public.confirmed_visits from public, anon, authenticated;
grant select (patient_id, clinic, day, at, deposit, updated_at) on public.confirmed_visits to authenticated;
create policy "own visit, or staff" on public.confirmed_visits for select to authenticated using (patient_id = (select auth.uid()) or (select private.is_staff()));

-- Staff look a patient up by part of a name or email, or by at least four digits of a phone number. Eight at most; staff accounts are left out.
create function public.find_patients(p_q text) returns table (id uuid, name text, email text, phone text) language plpgsql stable security definer set search_path = '' as $$
declare q text := lower(btrim(coalesce(p_q, ''))); digits text := regexp_replace(q, '\D', '', 'g');
begin
  if not private.is_staff() then raise exception 'not allowed' using errcode = '42501'; end if;
  if char_length(q) < 2 or char_length(q) > 100 then return; end if;
  return query select p.id, p.name, p.email, p.phone from public.profiles p
    where not exists (select 1 from public.staff s where s.user_id = p.id)
      and (strpos(lower(p.name), q) > 0 or strpos(lower(p.email), q) > 0 or (char_length(digits) >= 4 and q !~ '[a-z]' and strpos(regexp_replace(p.phone, '\D', '', 'g'), digits) > 0))
    order by lower(p.name), p.id limit 8;
end $$;

-- Staff save, change or (with no day) take back a confirmed visit.
create function public.confirm_visit(p_patient uuid, p_clinic text, p_date date, p_time text, p_deposit boolean) returns void language plpgsql security definer set search_path = '' as $$
declare today date := private.clinic_today(p_clinic, now());
begin
  if not private.is_staff() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_date is null then delete from public.confirmed_visits where patient_id = p_patient; return; end if;
  if not exists (select 1 from public.profiles p where p.id = p_patient) then raise exception 'no such patient' using errcode = 'P0002'; end if;
  if coalesce(p_clinic, '') not in ('toronto', 'vancouver') or p_date < today or p_date > today + 180 or not coalesce(private.open_slot(p_date, p_time), false) then
    raise exception 'that time cannot be booked' using errcode = 'LV001'; end if;
  perform pg_advisory_xact_lock(hashtext(p_clinic || p_date::text || p_time));
  if exists (select 1 from public.checkins c where c.patient_id = p_patient and c.booking_date >= private.clinic_today(c.booking_clinic, now())) then
    raise exception 'this patient already has a visit' using errcode = 'LV003'; end if;
  if exists (select 1 from public.checkins c where c.booking_clinic = p_clinic and c.booking_date = p_date and c.booking_time = p_time)
    or exists (select 1 from public.confirmed_visits v where v.clinic = p_clinic and v.day = p_date and v.at = p_time and v.patient_id <> p_patient) then
    raise exception 'that time was just taken' using errcode = 'LV002'; end if;
  delete from public.confirmed_visits v where v.day < current_date - 30; -- visits long past, whose scan never came
  insert into public.confirmed_visits (patient_id, clinic, day, at, deposit, saved_by) values (p_patient, p_clinic, p_date, p_time, coalesce(p_deposit, false), (select auth.uid()))
    on conflict (patient_id) do update set clinic = excluded.clinic, day = excluded.day, at = excluded.at, deposit = excluded.deposit, saved_by = excluded.saved_by, updated_at = now();
end $$;

-- The scan arrives: it takes the confirmed visit with it. When another check-in has that time meanwhile, the scan still arrives and the visit stays here.
create function private.take_visit() returns trigger language plpgsql security definer set search_path = '' as $$
declare v public.confirmed_visits;
begin
  select * into v from public.confirmed_visits c where c.patient_id = new.patient_id and c.day >= private.clinic_today(c.clinic, now()) for update;
  if not found then return new; end if;
  perform pg_advisory_xact_lock(hashtext(v.clinic || v.day::text || v.at));
  if exists (select 1 from public.checkins c where c.booking_clinic = v.clinic and c.booking_date = v.day and c.booking_time = v.at) then return new; end if;
  new.booking_clinic := v.clinic; new.booking_date := v.day; new.booking_time := v.at; new.booking_by := 'clinic';
  return new;
end $$;
-- Then notes that HighLevel already holds it, so staff moving or cancelling it later change that appointment and do not add a second one.
create function private.took_visit() returns trigger language plpgsql security definer set search_path = '' as $$
declare v public.confirmed_visits;
begin
  delete from public.confirmed_visits c where c.patient_id = new.patient_id and c.clinic = new.booking_clinic and c.day = new.booking_date and c.at = new.booking_time returning * into v;
  if v.patient_id is not null then
    insert into public.visit_calendar (checkin_id, clinic, day, at, online) values (new.id, v.clinic, v.day, v.at, v.deposit) on conflict (checkin_id) do nothing; end if;
  return null;
end $$;
create trigger lvl_take_visit before insert on public.checkins for each row execute function private.take_visit();
create trigger lvl_took_visit after insert on public.checkins for each row when (new.booking_date is not null) execute function private.took_visit();

-- The phones to tell about a confirmed visit (notify-visit), as visit_devices does for a check-in.
create function public.patient_devices(p_patient uuid) returns table (token text, app text, sandbox boolean) language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query select d.token, d.app, d.sandbox from public.push_devices d where d.user_id = p_patient;
end $$;

-- A confirmed visit is a taken time too.
create or replace function public.taken_slots(p_clinic text, p_from date, p_to date) returns table (day date, at text)
language sql stable security definer set search_path = '' as $$
  select c.booking_date, c.booking_time from public.checkins c
  where (select auth.uid()) is not null and c.booking_clinic = p_clinic and c.booking_date between p_from and least(p_to, p_from + 120)
  union select v.day, v.at from public.confirmed_visits v
  where (select auth.uid()) is not null and v.clinic = p_clinic and v.day between p_from and least(p_to, p_from + 120)
$$;
revoke all on function private.take_visit(), private.took_visit() from public, anon, authenticated;
revoke all on function public.find_patients(text), public.confirm_visit(uuid, text, date, text, boolean), public.patient_devices(uuid) from public, anon;
grant execute on function public.find_patients(text), public.confirm_visit(uuid, text, date, text, boolean), public.patient_devices(uuid) to authenticated;
