// Where the LVL app's online storage is: the AAA Clinics project on Supabase, in Canada (region ca-central-1).
// Both values are meant to be public: they ship inside the app. They open nothing by themselves. What a person may see or change is decided
// by the rules in the database (supabase/migrations/), which go by who is signed in. The secret ("service role") key must never be put here.
// PUBLIC_LVL_URL points a development server at the stand-in instead (tests/standin.mjs). The builds for the website and the iPhone never set it.
export const LIVE = {
  url: import.meta.env.PUBLIC_LVL_URL || 'https://nvfkryxpswkneoggmkhi.supabase.co',
  key: 'sb_publishable_s_1Ykq8Dk-EDum76JMTWrw_mog-cTIX',
  bucket: 'checkin-photos',
};
