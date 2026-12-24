// NOTIFY-VISIT. The staff page calls this after it books, changes or cancels a patient's visit. It asks Apple to say on that
// patient's iPhone, if they turned notifications on, that the appointment was booked, changed to a new time, or cancelled (words() in push.js). It answers { sent: true }, or { sent: false, reason } so staff know to call instead:
//   no-device    the patient has no phone with notifications on
//   not-set-up   the clinic's Apple push key is not in Supabase yet
//   failed       Apple or the database did not answer, or Apple refused (Apple's own word for why is in this function's log, never a name or an address)
//
// Who may use it: the database decides. This holds no master key; it asks for the patient's phones with the caller's own sign-in, and visit_devices
// answers only staff who passed both sign-in steps (migrations/20261222000001_lvl_push.sql).
//
// Needs two secrets, set in Supabase (Edge Functions > Secrets), never in the app or this repo:
//   APNS_KEY_ID        the 10-character id of a key made in Apple Developer > Keys with Apple Push Notifications service ticked
//   APNS_PRIVATE_KEY   the whole text of that key's .p8 file
// Test copies of the app put on a phone from Xcode may need a second key (Apple's newer keys do one kind only): APNS_TEST_KEY_ID, APNS_TEST_PRIVATE_KEY.
import { isId, keyFor, message, outcome, pass, summary, words } from './push.js';

const TEAM = Deno.env.get('APPLE_TEAM_ID') || '8QJ23WPDAU';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
type Device = { token: string; app: string; sandbox: boolean };

// Apple wants the same pass used for a while (at least 20 minutes, at most an hour), so it is kept while this copy of the function is awake.
const passes = new Map<string, { at: number; token: string }>();
async function passFor(key: { keyId: string; pem: string }) {
  const now = Math.floor(Date.now() / 1000), had = passes.get(key.keyId);
  if (had && now - had.at < 2400) return had.token;
  const token = await pass({ team: TEAM, ...key, now });
  passes.set(key.keyId, { at: now, token });
  return token;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ sent: false, reason: 'method' }, 405);
  // id: a check-in. patient, without id: a visit staff confirmed for someone whose scan has not arrived (confirmed_visits).
  let id: unknown = null, what: unknown = null, patient: unknown = null;
  try { ({ id, what, patient } = await req.json()); } catch { /* no body */ }
  const waiting = id == null && isId(patient); if (waiting) id = patient;
  if (!isId(id)) return reply({ sent: false, reason: 'no-visit' }, 400);

  const rest = `${Deno.env.get('SUPABASE_URL')}/rest/v1`;
  const headers = { Authorization: req.headers.get('Authorization') || '', apikey: req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || '', 'Content-Type': 'application/json' };
  const rpc = (name: string, body: unknown) => fetch(`${rest}/rpc/${name}`, { method: 'POST', signal: AbortSignal.timeout(8000), body: JSON.stringify(body), headers }).catch(() => null);
  // The booking as it is now, read with the staff member's own sign-in. null when it could not be read: the message then names no time.
  const visitNow = () => fetch(waiting ? `${rest}/confirmed_visits?patient_id=eq.${id}&select=booking_clinic:clinic,booking_date:day,booking_time:at` : `${rest}/checkins?id=eq.${id}&select=booking_clinic,booking_date,booking_time`, { headers, signal: AbortSignal.timeout(8000) })
    .then(async (r) => (r.ok ? (await r.json())?.[0] ?? (waiting ? {} : null) : (await r.body?.cancel(), null))).catch(() => null);

  const [found, visit] = await Promise.all([waiting ? rpc('patient_devices', { p_patient: id }) : rpc('visit_devices', { p_id: id }), visitNow()]);
  if (!found) return reply({ sent: false, reason: 'failed' });
  if (found.status === 401 || found.status === 403) return reply({ sent: false, reason: 'not-staff' }, 403);
  if (!found.ok) { console.error('visit_devices', found.status); return reply({ sent: false, reason: 'failed' }); }
  const devices: Device[] = await found.json().catch(() => []);
  if (!devices.length) return reply({ sent: false, reason: 'no-device' });

  const env = Deno.env.toObject();
  const ready = devices.filter((d) => keyFor(d.sandbox, env));
  if (!ready.length) return reply({ sent: false, reason: 'not-set-up' });

  const text = words(what, visit);
  const results = await Promise.all(ready.map(async (d) => {
    try {
      const { url, init } = message(d, id as string, await passFor(keyFor(d.sandbox, env)!), text);
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(8000) });
      const reason = res.ok ? '' : (await res.json().catch(() => ({})))?.reason || '';
      if (res.ok) await res.body?.cancel(); else console.error('apple', res.status, reason, d.sandbox ? 'test copy' : 'app');
      return outcome(res.status, reason);
    } catch (e) { console.error('apple', (e as Error)?.name); return 'failed'; }
  }));
  const gone = ready.filter((_, i) => results[i] === 'gone').map((d) => d.token);
  if (gone.length) { const r = await rpc('drop_devices', { p_tokens: gone }); await r?.body?.cancel(); }
  return reply(summary(results));
});
