-- The LVL plan, matching the clinic's plan document (LVL plan - <name> - <date>.pdf):
--   six photos instead of four (front, both 45-degree turns, both profiles, looking down),
--   the clinic's working plan on its review (staff only), and the plan document the patient sees once the clinic shares it,
--   the packages with their prices (staff only; the rows are added from supabase/private/packages.sql, kept off the public repository),
--   and the patient booking their own consultation into a free slot.

-- SIX PHOTOS
alter table public.checkins drop constraint checkins_photos_check;
alter table public.checkins add constraint checkins_photos_check check (photos <@ array['front', 'left45', 'left', 'right45', 'right', 'down']);
drop policy "add own photos before sending" on storage.objects;
create policy "add own photos before sending" on storage.objects for insert to authenticated with check (bucket_id = 'checkin-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/(front|left45|left|right45|right|down)\.jpg$' and private.unsent((storage.foldername(name))[2]));

-- THE PLAN. reviews.plan is the clinician's working copy (staff only, like the rest of the review).
-- checkins.shared_plan is the finished document, copied there only when the clinician shares it; the patient can read it.
alter table public.reviews add column plan jsonb not null default '{}' check (jsonb_typeof(plan) = 'object' and octet_length(plan::text) <= 20000);
alter table public.checkins add column shared_plan jsonb check (shared_plan is null or (jsonb_typeof(shared_plan) = 'object' and octet_length(shared_plan::text) <= 20000));
alter table public.checkins add column booking_by text check (booking_by in ('patient', 'clinic'));
grant update (shared_plan, booking_by) on public.checkins to authenticated;

-- THE PACKAGES, with prices. Staff read them; nobody changes them through the app.
create table public.plan_packages (
  level smallint primary key check (level between 1 and 4),
  pkg text not null default '' check (char_length(pkg) <= 40),
  name text not null default '' check (char_length(name) <= 80),
  sessions text not null default '' check (char_length(sessions) <= 80),
  price text not null default '' check (char_length(price) <= 40),
  value text not null default '' check (char_length(value) <= 40),
  includes text[] not null default '{}' check (cardinality(includes) <= 20)
);
revoke all on public.plan_packages from public, anon, authenticated;
grant select on public.plan_packages to authenticated;
alter table public.plan_packages enable row level security;
create policy "staff read packages" on public.plan_packages for select to authenticated using ((select private.is_staff()));

-- Saving a review now also saves the plan, and the document when it is shared. A review that is not shared takes the document away again.
drop function public.save_review(uuid, jsonb, text[], smallint, text, text, boolean);
create function public.save_review(p_id uuid, p_grades jsonb, p_flags text[], p_level smallint, p_notes text, p_by text, p_share boolean, p_plan jsonb, p_doc jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.reviews (checkin_id, grades, flags, level, notes, assessed_by, share, plan, saved_by, saved_at)
  values (p_id, p_grades, p_flags, p_level, p_notes, p_by, p_share, coalesce(p_plan, '{}'), (select auth.uid()), now())
  on conflict (checkin_id) do update set grades = excluded.grades, flags = excluded.flags, level = excluded.level, notes = excluded.notes,
    assessed_by = excluded.assessed_by, share = excluded.share, plan = excluded.plan, saved_by = excluded.saved_by, saved_at = excluded.saved_at;
  update public.checkins set reviewed_at = now(), shared_level = case when p_share then p_level end, shared_plan = case when p_share then p_doc end where id = p_id;
  if not found then raise exception 'no such check-in' using errcode = 'P0002'; end if;
end $$;
-- The clinic's booking says it was the clinic's.
create or replace function public.save_booking(p_id uuid, p_clinic text, p_date date, p_time text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.checkins set booking_clinic = p_clinic, booking_date = p_date, booking_time = p_time, booking_by = case when p_date is not null then 'clinic' end where id = p_id;
  if not found then raise exception 'no such check-in' using errcode = 'P0002'; end if;
end $$;

-- BOOKING BY THE PATIENT. A slot is open when the clinic is open then (the same hours as the website: data/site.js), it is from tomorrow
-- to 90 days ahead, and nobody else has it. Only the patient's own check-in, and only a time on the half hour.
create function private.open_slot(p_date date, p_time text) returns boolean language sql immutable set search_path = '' as $$
  -- Closed days give null, which counts as closed. The last slot starts half an hour before closing.
  select coalesce(p_time ~ '^([01][0-9]|2[0-3]):(00|30)$' and to_char(p_date, 'MM-DD') <> all (array['12-24', '12-25', '12-26', '12-31', '01-01', '07-01'])
    and case extract(dow from p_date)::int when 0 then '10:00' when 3 then '12:00' when 4 then '12:00' when 5 then '12:00' when 6 then '10:00' end <= p_time
    and p_time <= case extract(dow from p_date)::int when 0 then '16:30' when 3 then '17:30' when 4 then '17:30' when 5 then '17:30' when 6 then '16:30' end, false)
$$;
revoke all on function private.open_slot(date, text) from public, anon;
create function public.book_my_visit(p_id uuid, p_clinic text, p_date date, p_time text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null then raise exception 'signed out' using errcode = '28000'; end if;
  if not exists (select 1 from public.checkins c where c.id = p_id and c.patient_id = me) then raise exception 'no such check-in' using errcode = 'P0002'; end if;
  if p_date is null then update public.checkins set booking_clinic = null, booking_date = null, booking_time = null, booking_by = null where id = p_id; return; end if;
  if p_clinic not in ('toronto', 'vancouver') or p_date < current_date + 1 or p_date > current_date + 90 or not private.open_slot(p_date, p_time) then
    raise exception 'that time cannot be booked' using errcode = 'P0004'; end if;
  perform pg_advisory_xact_lock(hashtext(p_clinic || p_date::text || p_time));
  if exists (select 1 from public.checkins c where c.booking_clinic = p_clinic and c.booking_date = p_date and c.booking_time = p_time and c.id <> p_id) then
    raise exception 'that time was just taken' using errcode = 'P0005'; end if;
  update public.checkins set booking_clinic = p_clinic, booking_date = p_date, booking_time = p_time, booking_by = 'patient' where id = p_id;
end $$;
-- The times already taken at a clinic, without saying by whom: what the patient's calendar greys out.
create function public.taken_slots(p_clinic text, p_from date, p_to date) returns table (day date, at text)
language sql stable security definer set search_path = '' as $$
  select c.booking_date, c.booking_time from public.checkins c
  where (select auth.uid()) is not null and c.booking_clinic = p_clinic and c.booking_date between p_from and least(p_to, p_from + 120)
$$;
revoke all on function public.save_review(uuid, jsonb, text[], smallint, text, text, boolean, jsonb, jsonb), public.book_my_visit(uuid, text, date, text), public.taken_slots(text, date, date) from public, anon;
grant execute on function public.save_review(uuid, jsonb, text[], smallint, text, text, boolean, jsonb, jsonb), public.book_my_visit(uuid, text, date, text), public.taken_slots(text, date, date) to authenticated;
