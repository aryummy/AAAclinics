-- LVL app: consent for an account made with Sign in with Apple.
-- An email sign-up ticks the consent box on the form, and the new-user trigger stamps profiles.consent_at from it. An Apple sign-in has no form,
-- so the app asks for the tick on a short screen afterwards and calls this. It only ever stamps the caller's own row, only once, and never clears it.
-- consent_at stays out of the columns a person may update directly (see 20261220000001_lvl_live.sql), so this is the only way to set it later.
create function public.give_my_consent() returns timestamptz language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); at timestamptz;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  update public.profiles set consent_at = coalesce(consent_at, now()) where id = uid returning consent_at into at;
  return at;
end $$;
revoke all on function public.give_my_consent() from public, anon;
grant execute on function public.give_my_consent() to authenticated;
