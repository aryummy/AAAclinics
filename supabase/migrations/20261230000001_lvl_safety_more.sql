-- More safety flags (2026-12-30), from the clinic's updated LVL Assessment file.
--   recent   filler or toxin in the last 2 weeks: the patient can tick it in the app, and the clinic can flag it
--   melasma  melasma suspected: the clinic's flag only
--   none     "None of the above", the screen was done and nothing found: the clinic's flag only
-- Both lists only grow, so every check-in and review saved before this still passes, and older copies of the app keep working.
alter table public.checkins drop constraint checkins_safety_check,
  add constraint checkins_safety_check check (safety <@ array['preg', 'thin', 'hsv', 'auto', 'perm', 'iso', 'keloid', 'infect', 'recent']);
alter table public.reviews drop constraint reviews_flags_check,
  add constraint reviews_flags_check check (flags <@ array['preg', 'thin', 'hsv', 'auto', 'perm', 'iso', 'keloid', 'infect', 'recent', 'melasma', 'none']);
