// CALENDAR-VISIT. The staff page calls this after it saves, moves or cancels a consultation. It makes the clinic's HighLevel calendar match: it adds,
// moves or cancels the appointment, with the patient's name, email and phone (matchVisit in highlevel.js, which also lists the answers).
// HighLevel then sends whatever messages the clinic has set up there. No deposit is asked for on these bookings.
//
// Who may use it: the database decides. This holds no master key for the app's data; it reads the visit with the caller's own sign-in, and
// visit_for_calendar answers only staff who passed both sign-in steps (migrations/20261223000002_lvl_staff_calendar.sql).
//
// Needs two secrets, set in Supabase (Edge Functions > Secrets), never in the app or this repo:
//   HIGHLEVEL_TOKEN         a Private Integration token of the clinic's HighLevel sub-account, with calendars.readonly, calendars/events.readonly,
//                           calendars/events.write, contacts.readonly and contacts.write
//   HIGHLEVEL_LOCATION_ID   that sub-account's id
// A clinic in a sub-account of its own has its own pair: HIGHLEVEL_TOKEN_TORONTO and HIGHLEVEL_LOCATION_ID_TORONTO, or _VANCOUVER.
import { matchVisit } from './highlevel.js';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ state: 'failed' }, 405);
  let id: unknown = null; try { ({ id } = await req.json()); } catch { /* no body */ }
  if (typeof id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return reply({ state: 'failed' }, 400);

  const headers = { Authorization: req.headers.get('Authorization') || '', apikey: req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || '', 'Content-Type': 'application/json' };
  const rpc = (name: string, body: unknown) => fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/${name}`, { method: 'POST', signal: AbortSignal.timeout(8000), body: JSON.stringify(body), headers }).catch(() => null);

  const got = await rpc('visit_for_calendar', { p_id: id });
  if (got?.status === 401 || got?.status === 403) return reply({ state: 'not-staff' }, 403);
  const now = got?.ok ? await got.json().catch(() => null) : null;
  if (!now) { console.error('visit_for_calendar', got?.status ?? 0); return reply({ state: 'failed' }); }

  const { state, held } = await matchVisit({ ...now, env: Deno.env.toObject(), log: (step: string, status: number, said: string) => console.error('highlevel', step, status, said || '') });
  if (held !== undefined) {
    const kept = await rpc('visit_in_calendar', { p_id: id, p_event: held?.event ?? null, p_clinic: held?.clinic ?? null, p_date: held?.date ?? null, p_time: held?.time ?? null });
    if (!kept?.ok) { console.error('visit_in_calendar', kept?.status ?? 0); return reply({ state: 'failed' }); } // HighLevel is right; trying again finds it there
  }
  return reply({ state });
});
