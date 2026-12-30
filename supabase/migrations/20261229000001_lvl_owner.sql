-- The owner decides who is staff (2026-12-29).
-- Until now a person was put on the staff list by hand in the database. Now one account, the owner, does it on the staff page:
-- it gives staff access to an account, or takes it away. Staff access is the only kind there is: every check-in, photo, review and booking.
--
-- Who the owner is lives in private.owner, one row at most, holding the account's id. Nothing in the app can write to it: the row is put there
-- by hand in the database (insert into private.owner (user_id) values ('<the account id>')), so no address or name is in this repository,
-- and nobody can make themselves the owner. With no row there is no owner and every function below refuses.
-- The owner counts only in a sign-in that passed both steps (password, then the authenticator code), with a confirmed email: private.is_owner().
-- The owner cannot take their own access away. Every change is written to private.staff_log, which only the owner can read, through staff_changes().

create table private.owner (
  one boolean primary key default true check (one), -- one row at most
  user_id uuid not null unique references auth.users (id) on delete cascade
);
create table private.staff_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  action text not null check (action in ('added', 'removed')),
  subject uuid not null,               -- no link to auth.users: the record stays when the account is deleted
  subject_name text not null default '',
  subject_contact text not null default '', -- their email or phone at the time
  actor uuid not null
);
revoke all on private.owner, private.staff_log from public, anon, authenticated;
alter table private.owner enable row level security;
alter table private.staff_log enable row level security;

create function private.is_owner() returns boolean language sql stable security definer set search_path = ''
  as $$ select coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
    and exists (select 1 from private.owner o join auth.users u on u.id = o.user_id where o.user_id = (select auth.uid()) and u.email_confirmed_at is not null) $$;
revoke all on function private.is_owner() from public, anon;
grant execute on function private.is_owner() to authenticated;

-- For the staff page: whether to show "Staff access" in its menu. It shows nothing to anyone else, and the functions below check again.
create function public.am_owner() returns boolean language sql stable security definer set search_path = ''
  as $$ select private.is_owner() $$;

-- The people on the staff list, and with two or more letters of a name, email or phone, up to eight other accounts that could be added.
create function public.staff_people(p_q text default '') returns table (id uuid, name text, email text, phone text, staff boolean, owner boolean, two_step boolean, added_at timestamptz)
  language plpgsql stable security definer set search_path = '' as $$
declare q text := lower(btrim(coalesce(p_q, ''))); digits text := regexp_replace(q, '\D', '', 'g');
begin
  if not private.is_owner() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select u.id, coalesce(p.name, ''), coalesce(u.email, '')::text, coalesce(nullif(p.phone, ''), u.phone, '')::text, true, exists (select 1 from private.owner o where o.user_id = u.id),
        exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'), s.added_at
      from public.staff s join auth.users u on u.id = s.user_id left join public.profiles p on p.id = u.id;
  if char_length(q) < 2 or char_length(q) > 100 then return; end if;
  return query
    select u.id, coalesce(p.name, ''), coalesce(u.email, '')::text, coalesce(nullif(p.phone, ''), u.phone, '')::text, false, false,
        exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'), null::timestamptz
      from auth.users u left join public.profiles p on p.id = u.id
      where not exists (select 1 from public.staff s where s.user_id = u.id)
        and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null)
        and (strpos(lower(coalesce(p.name, '')), q) > 0 or strpos(lower(coalesce(u.email, '')), q) > 0
          or (char_length(digits) >= 4 and q !~ '[a-z]' and strpos(regexp_replace(coalesce(nullif(p.phone, ''), u.phone, ''), '\D', '', 'g'), digits) > 0))
      order by 2, 1 limit 8;
end $$;

-- Gives staff access to an account (p_on true) or takes it away. True when something changed. The owner's own access stays.
create function public.set_staff(p_user uuid, p_on boolean) returns boolean language plpgsql security definer set search_path = '' as $$
declare u record; n integer;
begin
  if not private.is_owner() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_user is null or p_on is null then raise exception 'who, and on or off' using errcode = '22023'; end if;
  select a.id, coalesce(a.email, '') as email, coalesce(a.phone, '') as phone, (a.email_confirmed_at is not null or a.phone_confirmed_at is not null) as confirmed, coalesce(p.name, '') as name
    into u from auth.users a left join public.profiles p on p.id = a.id where a.id = p_user;
  if not found then raise exception 'no such account' using errcode = 'P0002'; end if;
  if p_on then
    if not u.confirmed then raise exception 'account not confirmed' using errcode = '22023'; end if;
    insert into public.staff (user_id) values (p_user) on conflict (user_id) do nothing;
  else
    if exists (select 1 from private.owner o where o.user_id = p_user) then raise exception 'the owner stays' using errcode = '42501'; end if;
    delete from public.staff where user_id = p_user;
  end if;
  get diagnostics n = row_count;
  if n > 0 then
    insert into private.staff_log (action, subject, subject_name, subject_contact, actor)
      values (case when p_on then 'added' else 'removed' end, p_user, left(u.name, 80), left(coalesce(nullif(u.email, ''), u.phone), 320), (select auth.uid()));
  end if;
  return n > 0;
end $$;

-- The last thirty changes, newest first.
create function public.staff_changes() returns table (at timestamptz, action text, name text, contact text) language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query select l.at, l.action, l.subject_name, l.subject_contact from private.staff_log l order by l.at desc, l.id desc limit 30;
end $$;

revoke all on function public.am_owner(), public.staff_people(text), public.set_staff(uuid, boolean), public.staff_changes() from public, anon;
grant execute on function public.am_owner(), public.staff_people(text), public.set_staff(uuid, boolean), public.staff_changes() to authenticated;
