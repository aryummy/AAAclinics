-- REAL TIMES (2026-12-21). The app now offers only times that are free in the clinic's own booking calendar (HighLevel; scripts/app/calendar.js),
-- and those are not the website's opening hours (Toronto has free times on Mondays and Tuesdays). So a patient's booking is no longer held to
-- the opening hours: it must be a real time of day between 06:00 and 21:45, on the quarter hour. book_my_visit still refuses today, more than
-- 90 days ahead, an unknown clinic, and a time another check-in already has. The clinic confirms each booking with the patient.
create or replace function private.open_slot(p_date date, p_time text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_date is not null and p_time ~ '^([01][0-9]|2[0-3]):(00|15|30|45)$' and p_time between '06:00' and '21:45', false)
$$;
revoke all on function private.open_slot(date, text) from public, anon;
