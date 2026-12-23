-- Checks who can do what (migrations/20261220000001_lvl_live.sql, 20261220000002_lvl_plan.sql, 20261220000003_lvl_booking_codes.sql, 20261220000004_lvl_my_consent.sql, 20261220000005_lvl_staff_two_step.sql, 20261221000001_lvl_real_times.sql, 20261221000002_lvl_booking_fixes.sql, 20261222000001_lvl_push.sql and 20261223000001_lvl_same_day.sql). Run the whole block: it makes invented people, tries things as each of them, and then
-- raises an error on purpose, which undoes everything and carries the report. "RULES: n passed, 0 failed" is a pass.
do $t$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); s uuid := gen_random_uuid(); ca uuid := gen_random_uuid(); cb uuid := gen_random_uuid();
  ok int := 0; bad text := ''; n int; t text; r record; x record;
  td date := private.clinic_today('toronto', now()); -- today in Toronto
  d date := current_date + (7 - extract(dow from current_date)::int) + 14; -- a Sunday two to three weeks ahead. Since 20261221000001 any real time of day, 06:00 to 21:45 on the quarter hour, can be booked
begin
  insert into auth.users (id, aud, role, email, raw_user_meta_data) values
    (a, 'authenticated', 'authenticated', 'a-' || a || '@example.com', '{"name":" Pat A ","clinic":"toronto","consent":"true","email":"fake@example.com"}'),
    (b, 'authenticated', 'authenticated', 'b-' || b || '@example.com', '{"name":"Pat B","clinic":"mars"}'),
    (s, 'authenticated', 'authenticated', 's-' || s || '@example.com', null);
  insert into public.staff (user_id) values (s);
  select * into r from public.profiles where id = a;
  if r.name = 'Pat A' and r.clinic = 'toronto' and r.consent_at is not null and r.email like 'a-%' then ok := ok + 1; else bad := bad || ' [profile from sign-up]'; end if;
  select * into r from public.profiles where id = b;
  if r.clinic = '' and r.consent_at is null then ok := ok + 1; else bad := bad || ' [bad clinic and no consent]'; end if;

  -- 8 p.m. in Toronto on December 21 is already December 22 in UTC: the clinic's day is still the 21st. The same at 5 p.m. in Vancouver.
  if private.clinic_today('toronto', '2026-12-22 01:00+00') = '2026-12-21' and private.clinic_today('vancouver', '2026-12-22 01:00+00') = '2026-12-21'
    and private.clinic_today('toronto', '2026-12-22 05:30+00') = '2026-12-22' and private.clinic_today('vancouver', '2026-12-22 05:30+00') = '2026-12-21'
    then ok := ok + 1; else bad := bad || E'\n [the clinic''s own day]'; end if;

  -- Each row: who (a, b, s, or - for signed out), what is tried, and how it must end: rows=<n> touched, or error.
  for x in select * from (values
    ('S', 'select 1 from public.staff', 'rows=1'),
    ('a', 'insert into public.checkins (id, clinic, concern, answers, likely, photos) values (''' || ca || ''', ''toronto'', ''hello'', ''{}'', 2, ''{front}'')', 'rows=1'),
    ('b', 'insert into public.checkins (id, answers) values (''' || cb || ''', ''{}'')', 'rows=1'),
    ('a', 'insert into public.checkins (id, patient_id, answers) values (gen_random_uuid(), ''' || b || ''', ''{}'')', 'error'),
    ('a', 'insert into public.checkins (id, answers, shared_level) values (gen_random_uuid(), ''{}'', 4)', 'error'),
    ('a', 'insert into public.checkins (id, answers, photos) values (gen_random_uuid(), ''{}'', ''{passport}'')', 'error'),
    ('a', 'insert into public.checkins (id, answers) values (''' || cb || ''', ''{}'')', 'error'),
    ('a', 'select 1 from public.checkins', 'rows=1'),
    ('b', 'select 1 from public.checkins where id = ''' || ca || '''', 'rows=0'),
    ('s', 'select 1 from public.checkins where id in (''' || ca || ''', ''' || cb || ''')', 'rows=2'),
    ('S', 'select 1 from public.checkins where id in (''' || ca || ''', ''' || cb || ''')', 'rows=0'),
    ('S', 'select 1 from public.profiles where id in (''' || a || ''', ''' || b || ''')', 'rows=0'),
    ('-', 'select 1 from public.checkins', 'error'),
    ('-', 'select 1 from public.profiles', 'error'),
    ('-', 'select 1 from public.reviews', 'error'),
    ('-', 'select 1 from public.staff', 'error'),
    ('-', 'insert into public.checkins (id, answers) values (gen_random_uuid(), ''{}'')', 'error'),
    ('-', 'select public.delete_my_account()', 'error'),
    ('a', 'select 1 from public.profiles', 'rows=1'),
    ('s', 'select 1 from public.profiles where id in (''' || a || ''', ''' || b || ''')', 'rows=2'),
    ('a', 'update public.profiles set name = ''New'' where id = ''' || a || '''', 'rows=1'),
    ('a', 'update public.profiles set name = ''Hacked'' where id = ''' || b || '''', 'rows=0'),
    ('s', 'update public.profiles set name = ''Hacked'' where id = ''' || b || '''', 'rows=0'),
    ('a', 'update public.profiles set email = ''x@example.com'' where id = ''' || a || '''', 'error'),
    ('a', 'insert into public.staff (user_id) values (''' || a || ''')', 'error'),
    ('s', 'insert into public.staff (user_id) values (''' || b || ''')', 'error'),
    ('a', 'select 1 from public.staff', 'rows=0'),
    ('s', 'select 1 from public.staff', 'rows=1'),
    ('a', 'update public.checkins set shared_level = 4 where id = ''' || ca || '''', 'rows=0'),
    ('a', 'update public.checkins set concern = ''changed'' where id = ''' || ca || '''', 'error'),
    ('s', 'update public.checkins set concern = ''changed'' where id = ''' || ca || '''', 'error'),
    ('a', 'delete from public.checkins where id = ''' || ca || '''', 'rows=0'),
    ('a', 'select public.save_review(''' || ca || ''', ''{}'', ''{}'', 1::smallint, '''', '''', true, ''{}'', ''{}'')', 'error'),
    ('a', 'select public.save_booking(''' || ca || ''', ''toronto'', ''2027-01-05'', ''10:00'')', 'error'),
    ('-', 'select public.save_booking(''' || ca || ''', ''toronto'', ''2027-01-05'', ''10:00'')', 'error'),
    ('s', 'select public.save_review(''' || ca || ''', ''{"jaw":2}'', ''{hsv}'', 3::smallint, ''private note'', ''Tester'', false, ''{"am":["x"]}'', ''{"level":3}'')', 'rows=1'),
    ('a', 'select 1 from public.reviews', 'rows=0'),
    ('a', 'select 1 from public.checkins where status = ''reviewed'' and shared_level is null and shared_plan is null', 'rows=1'),
    ('s', 'select public.save_review(''' || ca || ''', ''{"jaw":2}'', ''{hsv}'', 3::smallint, ''private note'', ''Tester'', true, ''{"am":["x"]}'', ''{"level":3}'')', 'rows=1'),
    ('a', 'select 1 from public.checkins where shared_level = 3 and shared_plan->>''level'' = ''3''', 'rows=1'),
    ('b', 'select 1 from public.checkins where shared_plan is not null', 'rows=0'),
    ('s', 'select 1 from public.reviews where checkin_id = ''' || ca || ''' and plan->''am''->>0 = ''x''', 'rows=1'),
    ('S', 'select 1 from public.reviews', 'rows=0'),
    ('S', 'select public.save_review(''' || ca || ''', ''{}'', ''{}'', 1::smallint, '''', '''', true, ''{}'', ''{}'')', 'error'),
    ('S', 'select public.save_booking(''' || ca || ''', ''toronto'', ''2027-01-05'', ''10:00'')', 'error'),
    ('S', 'select 1 from public.plan_packages', 'rows=0'),
    ('S', 'update public.checkins set booking_by = null where id = ''' || ca || '''', 'rows=0'),
    ('S', 'delete from public.checkins where id = ''' || ca || '''', 'rows=0'),
    ('a', 'update public.checkins set shared_plan = ''{"level":4}'' where id = ''' || ca || '''', 'rows=0'),
    ('s', 'select public.save_review(''' || ca || ''', ''{"jaw":2}'', ''{hsv}'', 3::smallint, ''private note'', ''Tester'', false, ''{}'', ''{"level":3}'')', 'rows=1'),
    ('a', 'select 1 from public.checkins where shared_level is null and shared_plan is null', 'rows=1'),
    ('a', 'select 1 from public.plan_packages', 'rows=0'),
    ('-', 'select 1 from public.plan_packages', 'error'),
    ('s', 'select 1 from public.plan_packages', 'rows=4'),
    ('s', 'insert into public.plan_packages (level) values (0)', 'error'),
    ('s', 'select public.save_review(gen_random_uuid(), ''{}'', ''{}'', 3::smallint, '''', '''', true, ''{}'', ''{}'')', 'error'),
    ('s', 'select public.save_booking(''' || ca || ''', ''toronto'', ''2027-01-05'', null)', 'error'),
    ('s', 'select public.save_booking(''' || ca || ''', ''toronto'', ''2027-01-05'', ''10:30'')', 'rows=1'),
    ('a', 'select 1 from public.checkins where status = ''booked'' and booking_time = ''10:30'' and booking_by = ''clinic''', 'rows=1'),
    ('s', 'select public.save_booking(''' || ca || ''', null, null, null)', 'rows=1'),
    ('a', 'select 1 from public.checkins where status = ''reviewed'' and booking_by is null', 'rows=1'),
    ('a', 'select public.book_my_visit(''' || ca || ''', ''toronto'', ''' || d || ''', ''12:00'')', 'rows=1'),
    ('a', 'select 1 from public.checkins where status = ''booked'' and booking_by = ''patient'' and booking_date = ''' || d || '''', 'rows=1'),
    ('b', 'select public.book_my_visit(''' || cb || ''', ''toronto'', ''' || d || ''', ''12:00'')', 'error'),
    ('b', 'select public.book_my_visit(''' || ca || ''', ''toronto'', ''' || d || ''', ''12:30'')', 'error'),
    ('b', 'select public.book_my_visit(''' || cb || ''', ''toronto'', ''' || d || ''', ''05:30'')', 'error'),
    ('b', 'select public.book_my_visit(''' || cb || ''', ''toronto'', ''' || d || ''', ''12:10'')', 'error'),
    ('b', 'select public.book_my_visit(''' || cb || ''', ''toronto'', ''' || (d + 1) || ''', ''22:00'')', 'error'),
    ('b', 'select public.book_my_visit(''' || cb || ''', ''toronto'', ''' || (td - 1) || ''', ''12:00'')', 'error'),
    ('b', 'select public.book_my_visit(''' || cb || ''', ''toronto'', ''' || (td + 91) || ''', ''12:00'')', 'error'),
    ('b', 'select public.book_my_visit(''' || cb || ''', ''mars'', ''' || d || ''', ''12:30'')', 'error'),
    ('b', 'select public.book_my_visit(''' || cb || ''', null, ''' || d || ''', ''12:30'')', 'error'),
    ('-', 'select public.book_my_visit(''' || cb || ''', ''toronto'', ''' || d || ''', ''12:30'')', 'error'),
    ('b', 'select public.book_my_visit(''' || cb || ''', ''toronto'', ''' || d || ''', ''12:30'')', 'rows=1'),
    ('b', 'select * from public.taken_slots(''toronto'', ''' || d || ''', ''' || d || ''')', 'rows=2'),
    ('-', 'select * from public.taken_slots(''toronto'', ''' || d || ''', ''' || d || ''')', 'error'),
    ('b', 'select public.book_my_visit(''' || cb || ''', ''toronto'', ''' || (d + 1) || ''', ''17:00'')', 'rows=1'),
    ('s', 'select public.save_booking(''' || ca || ''', ''toronto'', ''' || (d + 1) || ''', ''17:00'')', 'error'),
    ('s', 'update public.checkins set booking_clinic = ''toronto'', booking_date = ''' || (d + 1) || ''', booking_time = ''17:00'' where id = ''' || ca || '''', 'error'),
    ('a', 'select 1 from public.checkins where booking_date = ''' || d || ''' and booking_time = ''12:00''', 'rows=1'),
    ('s', 'select public.save_booking(''' || cb || ''', ''toronto'', ''' || (d + 1) || ''', ''17:00'')', 'rows=1'),
    ('s', 'select public.save_booking(''' || ca || ''', ''vancouver'', ''' || (d + 1) || ''', ''17:00'')', 'rows=1'),
    ('b', 'select public.book_my_visit(''' || cb || ''', ''toronto'', ''' || td || ''', ''21:45'')', 'rows=1'),
    ('b', 'select public.book_my_visit(''' || cb || ''', ''toronto'', ''' || (td + 1) || ''', ''21:45'')', 'rows=1'),
    ('b', 'select public.book_my_visit(''' || cb || ''', ''toronto'', ''' || (td + 90) || ''', ''21:45'')', 'rows=1'),
    ('b', 'update public.checkins set booking_by = ''clinic'' where id = ''' || cb || '''', 'rows=0'),
    ('a', 'select public.book_my_visit(''' || ca || ''', null, null, null)', 'rows=1'),
    ('a', 'select 1 from public.checkins where booking_date is null and booking_by is null', 'rows=1'),
    ('a', 'insert into storage.objects (bucket_id, name) values (''checkin-photos'', ''' || a || '/' || gen_random_uuid() || '/front.jpg'')', 'rows=1'),
    ('a', 'insert into storage.objects (bucket_id, name) values (''checkin-photos'', ''' || a || '/' || ca || '/left.jpg'')', 'error'),
    ('a', 'insert into storage.objects (bucket_id, name) values (''checkin-photos'', ''' || b || '/' || gen_random_uuid() || '/front.jpg'')', 'error'),
    ('a', 'insert into storage.objects (bucket_id, name) values (''checkin-photos'', ''' || a || '/' || gen_random_uuid() || '/../x.jpg'')', 'error'),
    ('a', 'insert into storage.objects (bucket_id, name) values (''checkin-photos'', ''' || a || '/' || gen_random_uuid() || '/evil.html'')', 'error'),
    ('-', 'insert into storage.objects (bucket_id, name) values (''checkin-photos'', ''' || a || '/' || gen_random_uuid() || '/front.jpg'')', 'error'),
    ('a', 'select 1 from storage.objects where bucket_id = ''checkin-photos''', 'rows=1'),
    ('b', 'select 1 from storage.objects where bucket_id = ''checkin-photos''', 'rows=0'),
    ('-', 'select 1 from storage.objects where bucket_id = ''checkin-photos''', 'rows=0'),
    ('s', 'select 1 from storage.objects where bucket_id = ''checkin-photos'' and name like ''' || a || '%''', 'rows=1'),
    ('S', 'select 1 from storage.objects where bucket_id = ''checkin-photos'' and name like ''' || a || '%''', 'rows=0'),
    ('a', 'insert into storage.objects (bucket_id, name) values (''checkin-photos'', ''' || a || '/' || gen_random_uuid() || '/left45.jpg'')', 'rows=1'),
    ('a', 'insert into storage.objects (bucket_id, name) values (''checkin-photos'', ''' || a || '/' || gen_random_uuid() || '/down.jpg'')', 'rows=1'),
    ('a', 'insert into storage.objects (bucket_id, name) values (''checkin-photos'', ''' || a || '/' || gen_random_uuid() || '/side.jpg'')', 'error'),
    ('a', 'insert into public.checkins (id, answers, photos) values (gen_random_uuid(), ''{}'', ''{front,left45,left,right45,right,down}'')', 'rows=1'),
    ('-', 'select public.give_my_consent()', 'error'),
    ('b', 'update public.profiles set consent_at = now() where id = ''' || b || '''', 'error'),
    ('a', 'select public.give_my_consent()', 'rows=1'),
    ('s', 'select 1 from public.profiles where id = ''' || b || ''' and consent_at is null', 'rows=1'),
    ('b', 'select public.give_my_consent()', 'rows=1'),
    ('s', 'select 1 from public.profiles where id = ''' || b || ''' and consent_at is not null', 'rows=1'),
    -- Notifications (20261222000001_lvl_push.sql): a phone tells only the person signed in on it, and only two-step staff can reach it.
    ('a', 'select public.save_my_device(''AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'', ''com.aaaclinics.lvl'', false)', 'rows=1'),
    ('-', 'select public.save_my_device(''bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'', ''com.aaaclinics.lvl'', false)', 'error'),
    ('a', 'select public.save_my_device(''not a token'', ''com.aaaclinics.lvl'', false)', 'error'),
    ('a', 'select public.save_my_device(''bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'', ''com.other.app'', false)', 'error'),
    ('a', 'select 1 from public.push_devices', 'error'),
    ('s', 'select 1 from public.push_devices', 'error'),
    ('a', 'insert into public.push_devices (token, user_id, app, sandbox) values (''cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc'', auth.uid(), ''com.aaaclinics.lvl'', false)', 'error'),
    ('s', 'select 1 from public.visit_devices(''''' || ca || ''''') where token = ''aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa''', 'rows=1'),
    ('s', 'select 1 from public.visit_devices(''''' || cb || ''''')', 'rows=0'),
    ('S', 'select 1 from public.visit_devices(''''' || ca || ''''')', 'error'),
    ('a', 'select 1 from public.visit_devices(''''' || ca || ''''')', 'error'),
    ('-', 'select 1 from public.visit_devices(''''' || ca || ''''')', 'error'),
    ('a', 'select public.drop_devices(''{aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa}'')', 'error'),
    ('S', 'select public.drop_devices(''{aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa}'')', 'error'),
    ('b', 'select public.forget_my_device(''aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'')', 'rows=1'),
    ('s', 'select 1 from public.visit_devices(''''' || ca || ''''')', 'rows=1'),
    ('b', 'select public.save_my_device(''aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'', ''com.aaaclinics.lvl.dev'', true)', 'rows=1'),
    ('s', 'select 1 from public.visit_devices(''''' || ca || ''''')', 'rows=0'),
    ('s', 'select 1 from public.visit_devices(''''' || cb || ''''') where sandbox and app = ''com.aaaclinics.lvl.dev''', 'rows=1'),
    ('b', 'select public.forget_my_device(''aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'')', 'rows=1'),
    ('s', 'select 1 from public.visit_devices(''''' || cb || ''''')', 'rows=0'),
    ('b', 'select public.save_my_device(lpad(i::text, 64, ''0''), ''com.aaaclinics.lvl'', false) from generate_series(1, 12) i', 'rows=12'),
    ('s', 'select 1 from public.visit_devices(''''' || cb || ''''')', 'rows=10'),
    ('s', 'select public.drop_devices((select array_agg(token) from public.visit_devices(''''' || cb || ''''')))', 'rows=1'),
    ('s', 'select 1 from public.visit_devices(''''' || cb || ''''')', 'rows=0'),
    ('a', 'select public.delete_my_account()', 'error'),
    ('b', 'select public.delete_my_account()', 'rows=1'),
    ('s', 'select 1 from public.checkins where id = ''' || cb || '''', 'rows=0'),
    ('s', 'select 1 from public.profiles where id = ''' || b || '''', 'rows=0'),
    ('s', 'delete from public.checkins where id = ''' || ca || '''', 'rows=1')
  ) as v (who, what, want) loop
    -- s is staff after both sign-in steps (aal2); S is the same person after the password alone (aal1).
    perform set_config('request.jwt.claims', case x.who when '-' then '{"role":"anon"}' else json_build_object('role', 'authenticated', 'sub', case x.who when 'a' then a when 'b' then b else s end, 'aal', case when x.who = 's' then 'aal2' else 'aal1' end)::text end, true);
    perform set_config('role', case x.who when '-' then 'anon' else 'authenticated' end, true);
    begin execute x.what; get diagnostics n = row_count; t := 'rows=' || n;
    exception when others then t := 'error'; end;
    perform set_config('role', 'postgres', true);
    if t = x.want then ok := ok + 1; else bad := bad || format(E'\n  %s: %s -> %s, wanted %s', x.who, x.what, t, x.want); end if;
  end loop;
  raise exception E'RULES: % passed, % failed%', ok, (length(bad) - length(replace(bad, E'\n', ''))) , bad;
end $t$;
