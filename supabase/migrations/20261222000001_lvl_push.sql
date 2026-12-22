-- Notifications on the patient's iPhone when the clinic books, changes or cancels their visit (supabase/functions/notify-visit).
-- A device is the address Apple gives one copy of the app on one phone. It is kept only while the person has notifications on, and goes with the account.
-- Nobody can read or write the table through the app. Everything goes through the four functions below:
--   a patient   save_my_device, forget_my_device: their own phone only
--   staff       visit_devices, drop_devices: used by notify-visit with the staff member's own sign-in, both steps (private.is_staff)
create table public.push_devices (
  token text primary key check (token ~ '^[0-9a-f]+$' and char_length(token) between 32 and 400),
  user_id uuid not null references auth.users (id) on delete cascade,
  app text not null check (app in ('com.aaaclinics.lvl', 'com.aaaclinics.lvl.dev')),
  sandbox boolean not null, -- true for a copy put on a phone from Xcode: Apple has a separate address for those
  updated_at timestamptz not null default now()
);
create index push_devices_user on public.push_devices (user_id);
alter table public.push_devices enable row level security;
revoke all on public.push_devices from public, anon, authenticated;

-- The phone belongs to whoever is signed in on it now, so a phone that changes hands stops telling the last person. Ten phones each, the newest kept.
create function public.save_my_device(p_token text, p_app text, p_sandbox boolean) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.push_devices (token, user_id, app, sandbox) values (lower(p_token), me, p_app, p_sandbox)
    on conflict (token) do update set user_id = excluded.user_id, app = excluded.app, sandbox = excluded.sandbox, updated_at = now();
  delete from public.push_devices where user_id = me and token not in (select token from public.push_devices where user_id = me order by updated_at desc, token limit 10);
end $$;
create function public.forget_my_device(p_token text) returns void language sql security definer set search_path = ''
  as $$ delete from public.push_devices where token = lower(p_token) and user_id = (select auth.uid()) $$;

-- The phones of the patient a check-in is from.
create function public.visit_devices(p_id uuid) returns table (token text, app text, sandbox boolean) language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query select d.token, d.app, d.sandbox from public.push_devices d join public.checkins c on c.patient_id = d.user_id where c.id = p_id;
end $$;
-- Addresses Apple says are no longer in use (the app was deleted).
create function public.drop_devices(p_tokens text[]) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'not allowed' using errcode = '42501'; end if;
  delete from public.push_devices where token = any (p_tokens);
end $$;
revoke all on function public.save_my_device(text, text, boolean), public.forget_my_device(text), public.visit_devices(uuid), public.drop_devices(text[]) from public, anon;
grant execute on function public.save_my_device(text, text, boolean), public.forget_my_device(text), public.visit_devices(uuid), public.drop_devices(text[]) to authenticated;
