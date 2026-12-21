-- The LVL app's online storage: patients, staff, check-ins, the clinic's reviews, and the private photos.
-- Who can do what is decided here, in the database, not in the app:
--   signed out   nothing at all
--   a patient    their own details, their own check-ins and their own photos. They can send a check-in but never change one afterwards,
--                and they never see the clinic's grades, notes, or a level the clinic has not shared (those live in `reviews`, staff only).
--   staff        every check-in, photo and review. Staff are the people in `staff`; nobody can add themselves (no one has write access to it through the app).

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- THE PEOPLE
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 80),
  email text not null default '' check (char_length(email) <= 320),
  phone text not null default '' check (char_length(phone) <= 30),
  clinic text not null default '' check (clinic in ('', 'toronto', 'vancouver')),
  consent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);

-- True when the person asking is staff. Kept out of the public schema so it is not an address anyone can call.
create function private.is_staff() returns boolean language sql stable security definer set search_path = ''
  as $$ select exists (select 1 from public.staff s where s.user_id = (select auth.uid())) $$;
revoke all on function private.is_staff() from public, anon;
grant execute on function private.is_staff() to authenticated;

-- Every new sign-in gets a profile. The email always comes from the sign-in itself, never from what the app claims.
create function private.new_profile() returns trigger language plpgsql security definer set search_path = '' as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb); c text := coalesce(m ->> 'clinic', '');
begin
  insert into public.profiles (id, name, email, phone, clinic, consent_at)
  values (new.id, left(btrim(coalesce(m ->> 'name', '')), 80), left(coalesce(new.email, ''), 320), left(btrim(coalesce(m ->> 'phone', '')), 30),
    case when c in ('toronto', 'vancouver') then c else '' end, case when m ->> 'consent' = 'true' then now() end);
  return new;
end $$;
create trigger lvl_new_profile after insert on auth.users for each row execute function private.new_profile();
create function private.profile_email() returns trigger language plpgsql security definer set search_path = '' as $$
begin update public.profiles set email = left(coalesce(new.email, ''), 320) where id = new.id; return new; end $$;
create trigger lvl_profile_email after update of email on auth.users for each row when (old.email is distinct from new.email) execute function private.profile_email();
revoke all on function private.new_profile(), private.profile_email() from public, anon, authenticated;

-- THE CHECK-INS. The first block is what the patient sends. The second is what the clinic sets and the patient may see.
create table public.checkins (
  id uuid primary key,
  patient_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  clinic text not null default '' check (clinic in ('', 'toronto', 'vancouver')),
  concern text not null default '' check (char_length(concern) <= 400),
  answers jsonb not null check (jsonb_typeof(answers) = 'object' and octet_length(answers::text) <= 4000),
  likely smallint check (likely between 0 and 3),
  code text not null default '' check (char_length(code) <= 200),
  safety text[] not null default '{}' check (safety <@ array['preg', 'thin', 'hsv', 'auto', 'perm', 'iso', 'keloid', 'infect']),
  photos text[] not null default '{}' check (photos <@ array['front', 'left', 'right', 'down']),

  reviewed_at timestamptz,
  shared_level smallint check (shared_level between 0 and 4),
  booking_clinic text check (booking_clinic in ('toronto', 'vancouver')),
  booking_date date,
  booking_time text check (booking_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  status text not null generated always as (case when booking_date is not null then 'booked' when reviewed_at is not null then 'reviewed' else 'new' end) stored,
  constraint booking_whole check (num_nulls(booking_clinic, booking_date, booking_time) in (0, 3))
);
create index checkins_patient on public.checkins (patient_id, created_at desc);
create index checkins_newest on public.checkins (created_at desc);

-- THE CLINIC'S REVIEW: grades, flags, notes and the confirmed level. Staff only, always. A shared level is copied to checkins.shared_level.
create table public.reviews (
  checkin_id uuid primary key references public.checkins (id) on delete cascade,
  grades jsonb not null default '{}' check (jsonb_typeof(grades) = 'object' and octet_length(grades::text) <= 4000),
  flags text[] not null default '{}' check (flags <@ array['preg', 'thin', 'hsv', 'auto', 'perm', 'iso', 'keloid', 'infect']),
  level smallint not null check (level between 0 and 4),
  notes text not null default '' check (char_length(notes) <= 2000),
  assessed_by text not null default '' check (char_length(assessed_by) <= 80),
  share boolean not null default false,
  saved_by uuid references auth.users (id) on delete set null,
  saved_at timestamptz not null default now()
);
create index reviews_saved_by on public.reviews (saved_by);

create function private.touch() returns trigger language plpgsql set search_path = '' as $$ begin new.updated_at := now(); return new; end $$;
create trigger lvl_touch before update on public.profiles for each row execute function private.touch();
create trigger lvl_touch before update on public.checkins for each row execute function private.touch();

-- No more than 20 check-ins a day from one person.
create function private.checkin_limit() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.checkins c where c.patient_id = new.patient_id and c.created_at > now() - interval '1 day') >= 20 then raise exception 'too many check-ins today' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger lvl_limit before insert on public.checkins for each row execute function private.checkin_limit();
revoke all on function private.touch(), private.checkin_limit() from public, anon, authenticated;

-- WHO MAY TOUCH WHAT: first the columns, then the rows.
revoke all on public.profiles, public.staff, public.checkins, public.reviews from public, anon, authenticated;
grant select, update (name, phone, clinic) on public.profiles to authenticated;
grant select on public.staff to authenticated;
grant select, delete, insert (id, clinic, concern, answers, likely, code, safety, photos), update (reviewed_at, shared_level, booking_clinic, booking_date, booking_time) on public.checkins to authenticated;
grant select, insert, update on public.reviews to authenticated;

alter table public.profiles enable row level security;
alter table public.staff enable row level security;
alter table public.checkins enable row level security;
alter table public.reviews enable row level security;

create policy "own details, or staff" on public.profiles for select to authenticated using (id = (select auth.uid()) or (select private.is_staff()));
create policy "change own details" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "am I staff" on public.staff for select to authenticated using (user_id = (select auth.uid()));
create policy "own check-ins, or staff" on public.checkins for select to authenticated using (patient_id = (select auth.uid()) or (select private.is_staff()));
create policy "send own check-in" on public.checkins for insert to authenticated with check (patient_id = (select auth.uid()));
create policy "staff review and book" on public.checkins for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "staff remove" on public.checkins for delete to authenticated using ((select private.is_staff()));
create policy "staff read reviews" on public.reviews for select to authenticated using ((select private.is_staff()));
create policy "staff write reviews" on public.reviews for insert to authenticated with check ((select private.is_staff()));
create policy "staff change reviews" on public.reviews for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- WHAT THE CLINIC SIDE CALLS. They run as the person asking, so the rules above still decide.
create function public.save_review(p_id uuid, p_grades jsonb, p_flags text[], p_level smallint, p_notes text, p_by text, p_share boolean) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.reviews (checkin_id, grades, flags, level, notes, assessed_by, share, saved_by, saved_at)
  values (p_id, p_grades, p_flags, p_level, p_notes, p_by, p_share, (select auth.uid()), now())
  on conflict (checkin_id) do update set grades = excluded.grades, flags = excluded.flags, level = excluded.level, notes = excluded.notes,
    assessed_by = excluded.assessed_by, share = excluded.share, saved_by = excluded.saved_by, saved_at = excluded.saved_at;
  update public.checkins set reviewed_at = now(), shared_level = case when p_share then p_level end where id = p_id;
  if not found then raise exception 'no such check-in' using errcode = 'P0002'; end if;
end $$;
create function public.save_booking(p_id uuid, p_clinic text, p_date date, p_time text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.checkins set booking_clinic = p_clinic, booking_date = p_date, booking_time = p_time where id = p_id;
  if not found then raise exception 'no such check-in' using errcode = 'P0002'; end if;
end $$;
-- Deletes the person asking, and with them their details, check-ins and reviews. The app removes their photos first.
create function public.delete_my_account() returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'signed out' using errcode = '28000'; end if;
  if exists (select 1 from storage.objects o where o.bucket_id = 'checkin-photos' and (storage.foldername(o.name))[1] = (select auth.uid())::text) then raise exception 'photos first' using errcode = 'P0003'; end if;
  delete from auth.users where id = (select auth.uid());
end $$;
revoke all on function public.save_review(uuid, jsonb, text[], smallint, text, text, boolean), public.save_booking(uuid, text, date, text), public.delete_my_account() from public, anon;
grant execute on function public.save_review(uuid, jsonb, text[], smallint, text, text, boolean), public.save_booking(uuid, text, date, text), public.delete_my_account() to authenticated;

-- THE PHOTOS: a private bucket. Path: <patient>/<check-in>/<view>.jpg. JPEG only, 4 MB at most.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('checkin-photos', 'checkin-photos', false, 4194304, array['image/jpeg']);
-- A photo can be added only to a check-in that has not been sent yet, so what the clinic has seen cannot be swapped afterwards.
create function private.unsent(p_id text) returns boolean language sql stable security definer set search_path = ''
  as $$ select not exists (select 1 from public.checkins c where c.id::text = p_id) $$;
revoke all on function private.unsent(text) from public, anon;
grant execute on function private.unsent(text) to authenticated;
create policy "add own photos before sending" on storage.objects for insert to authenticated with check (bucket_id = 'checkin-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/(front|left|right|down)\.jpg$' and private.unsent((storage.foldername(name))[2]));
create policy "see own photos, or staff" on storage.objects for select to authenticated using (bucket_id = 'checkin-photos' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_staff())));
create policy "remove own photos, or staff" on storage.objects for delete to authenticated using (bucket_id = 'checkin-photos' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_staff())));
