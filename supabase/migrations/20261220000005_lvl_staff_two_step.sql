-- Staff sign in in two steps: the password, then a code from an authenticator app (Supabase Auth's TOTP, free and on by default).
-- The database holds them to it: a member of staff counts as staff only in a sign-in that passed both steps (aal2 in the sign-in token).
-- After the password alone they can still learn that they are on the staff list (the "am I staff" rule on public.staff is unchanged),
-- so the clinic page knows to ask for the code, but they see no patient, photo, review or package, and can save nothing.
-- Every staff power already goes through private.is_staff() (20261220000001_lvl_live.sql, 20261220000002_lvl_plan.sql), so this one change covers them all.
create or replace function private.is_staff() returns boolean language sql stable security definer set search_path = ''
  as $$ select coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2' and exists (select 1 from public.staff s where s.user_id = (select auth.uid())) $$;
revoke all on function private.is_staff() from public, anon;
grant execute on function private.is_staff() to authenticated;
