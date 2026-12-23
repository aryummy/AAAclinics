// Makes the clinic's HighLevel calendar match one booking. Plain JavaScript, with the network passed in, so the tests can run it in Node (tests/calendar-visit.test.mjs).
// HighLevel's published API definitions (github.com/GoHighLevel/highlevel-api-docs, read 2026-12-23), version 2021-07-28.
const API = 'https://services.leadconnectorhq.com', VERSION = '2021-07-28', DAY = 86400000;
// The calendars the website's Book buttons open (src/data/site.js; the test checks they are the same).
export const CALENDARS = { toronto: { id: 'rcWYwp0iVYTNjvdYSQJw', tz: 'America/Toronto' }, vancouver: { id: 'E4z0wk4HZkWO56nrSTNP', tz: 'America/Vancouver' } };

// The key and sub-account for a clinic: its own pair if there is one, else the shared pair. null when either half is missing.
export function keyFor(clinic, env) {
  const up = String(clinic).toUpperCase(), own = env[`HIGHLEVEL_TOKEN_${up}`] ? up : '', at = own ? `_${own}` : '';
  const token = (env[`HIGHLEVEL_TOKEN${at}`] || '').trim(), location = (env[`HIGHLEVEL_LOCATION_ID${at}`] || '').trim();
  return token && location ? { token, location } : null;
}
// +14165550123 from what the patient typed; '' when it is not clearly a phone number.
export function phoneOf(raw) {
  const s = String(raw || '').trim(), d = s.replace(/\D/g, '');
  if (s.startsWith('+')) return d.length >= 8 && d.length <= 15 ? `+${d}` : '';
  return d.length === 10 ? `+1${d}` : d.length === 11 && d[0] === '1' ? `+${d}` : '';
}
// HighLevel's own words for a refusal, for the log, without anything that could say who the patient is.
export const plain = (m) => String(Array.isArray(m) ? m.join('; ') : m || '').replace(/\S+@\S+/g, '[email]').replace(/\+?\d[\d\s().-]{6,}/g, '[number]').slice(0, 160);

class Stop extends Error { constructor(state, step = '', status = 0, said = '') { super(state); Object.assign(this, { state, step, status, said }); } }

function client(key, fetcher) {
  return async (step, method, path, body, okay = []) => {
    let res; try {
      res = await fetcher(API + path, { method, signal: AbortSignal.timeout(12000), headers: { Authorization: `Bearer ${key.token}`, Version: VERSION, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    } catch (e) { throw new Stop('failed', step, 0, e?.name); }
    const data = await res.json().catch(() => null);
    if (res.ok || okay.includes(res.status)) return { ok: res.ok, status: res.status, data };
    throw new Stop(res.status === 401 || res.status === 403 ? 'refused' : 'failed', step, res.status, plain(data?.message));
  };
}

const enc = encodeURIComponent, same = (a, b) => !!a && !!b && ['clinic', 'date', 'time'].every((k) => a[k] === b[k]);
const live = (ev) => ev && ev.deleted !== true && !['cancelled', 'invalid'].includes(ev.appointmentStatus);

// The open times on a day, exactly as HighLevel writes them ('2027-01-05T10:00:00-05:00'), so the time sent back is always one it offered.
async function openTimes(call, { clinic, date }) {
  const cal = CALENDARS[clinic], noon = Date.parse(`${date}T12:00:00Z`);
  const { data } = await call('times', 'GET', `/calendars/${cal.id}/free-slots?startDate=${noon - 2 * DAY}&endDate=${noon + 2 * DAY}&timezone=${enc(cal.tz)}`);
  return (data?.[date]?.slots || []).map(String);
}
const wall = (at, tz) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; };

// The people in HighLevel who are this patient: by email, then by phone.
async function peopleLike(call, key, { email, phone }) {
  const look = async (q) => (await call('find-contact', 'GET', `/contacts/search/duplicate?locationId=${enc(key.location)}&${q}`)).data?.contact || null;
  return { mail: email ? await look(`email=${enc(email)}`) : null, tel: phone ? await look(`number=${enc(phone)}`) : null };
}
const first = (s) => String(s || '').trim().toLowerCase().split(/\s+/)[0] || '';
const nameOf = (c) => c?.firstName || c?.name || c?.contactName || '';
// Whether the person with this phone number is this patient, not someone they share the phone with.
const isThem = (c, patient) => !!c && (!patient.email || (first(nameOf(c)) !== '' && first(nameOf(c)) === first(patient.name)));

// The patient's appointment at a visit's time. Only an appointment of theirs, in that calendar, at that very time, counts.
async function findVisit(call, key, visit, who, open) {
  const ids = [who.mail, isThem(who.tel, who.patient) ? who.tel : null].filter(Boolean).map((c) => c.id); if (!ids.length) return null;
  const cal = CALENDARS[visit.clinic], noon = Date.parse(`${visit.date}T12:00:00Z`), offset = open[0]?.slice(19) || '';
  const { data } = await call('find-visit', 'GET', `/calendars/events?locationId=${enc(key.location)}&calendarId=${cal.id}&startTime=${noon - 2 * DAY}&endTime=${noon + 2 * DAY}`);
  const at = (ev) => { const ms = new Date(ev.startTime).getTime(); return Number.isFinite(ms) && (offset ? ms === Date.parse(`${visit.date}T${visit.time}:00${offset}`) : wall(ms, cal.tz) === `${visit.date}T${visit.time}`); };
  return (data?.events || []).find((ev) => live(ev) && ids.includes(ev.contactId) && at(ev)) || null;
}

async function contactId(call, key, who) {
  const p = who.patient; if (who.mail) return who.mail.id; if (isThem(who.tel, p)) return who.tel.id;
  if (!p.email && !p.phone) throw new Stop('no-contact', 'contact');
  // Someone else has this phone number in HighLevel: leave their record alone, and add the patient by email only.
  const body = { locationId: key.location, name: p.name || 'AAA Clinics LVL patient', ...(p.email ? { email: p.email } : {}), ...(p.phone && !who.tel ? { phone: p.phone } : {}), source: 'AAA Clinics LVL app' };
  const { data } = await call('add-contact', 'POST', '/contacts/upsert', body);
  if (!data?.contact?.id) throw new Stop('failed', 'add-contact', 0, 'no id'); return data.contact.id;
}
// Calendars shared by several people may need to be told whose appointment it is; with one person on the team there is no question.
const hostOf = (cal) => { const team = cal?.teamMembers || []; return team.length === 1 ? team[0].userId : ''; };
const endOf = (start, cal) => {
  const n = Number(cal?.slotDuration), mins = cal?.slotDurationUnit === 'hours' ? n * 60 : n; if (!(mins > 0)) return '';
  const off = start.slice(19), ms = off === 'Z' ? 0 : (off[0] === '-' ? -1 : 1) * (+off.slice(1, 3) * 60 + +off.slice(4, 6)) * 60000;
  return new Date(Date.parse(start) + mins * 60000 + ms).toISOString().slice(0, 19) + off;
};
const taken = (e) => e.state === 'failed' && [400, 409, 422].includes(e.status) && /slot|no longer|not available|unavailable/i.test(e.said);

// visit: the booking as the app has it now ({ clinic, date, time, by }), or null. held: what HighLevel holds ({ event, clinic, date, time }), or null.
// Resolves to { state, held }, where held is what to remember (undefined: nothing changed):
//   added, moved, cancelled, same   HighLevel matches the booking
//   added-old-left                  the new time is in HighLevel, but the patient's earlier appointment was not found or could not be cancelled
//   taken                           HighLevel says that time is no longer free; nothing was changed there
//   not-found                       the appointment to cancel was not found in HighLevel
//   not-set-up, refused, no-contact, failed   no key yet; the key was not accepted; nothing to reach the patient by; no answer or an error
// It can be run again after a failure: it looks for an appointment made by a try whose answer was lost before it makes one.
export async function matchVisit({ visit, held, patient, env, fetcher = fetch, log = () => {} }) {
  try { return await match({ visit, held, env, fetcher, log, patient: { name: String(patient?.name || '').trim(), email: String(patient?.email || '').trim().toLowerCase(), phone: phoneOf(patient?.phone) } }); }
  catch (e) { if (!(e instanceof Stop)) { log('error', 0, e?.name); return { state: 'failed' }; } if (e.step) log(e.step, e.status, e.said); return { state: e.state }; }
}
async function match({ visit, held, patient, env, fetcher, log }) {
  if (!visit && !held) return { state: 'same' };
  if (visit?.by === 'patient') return { state: 'same' }; // booked on HighLevel's own page, so it is already there
  if (visit && held?.event && same(visit, held)) return { state: 'same' };
  const key = visit && keyFor(visit.clinic, env), oldKey = held && keyFor(held.clinic, env);
  if ((visit && !key) || (held && !oldKey)) return { state: 'not-set-up' };
  const call = visit && client(key, fetcher), oldCall = held && client(oldKey, fetcher);

  // The appointment HighLevel holds now.
  let old = held?.event || '', who = null, oldGone = false;
  if (held && !old) {
    who = { patient, ...(await peopleLike(oldCall, oldKey, patient)) };
    old = (await findVisit(oldCall, oldKey, held, who, await openTimes(oldCall, held)))?.id || ''; oldGone = !old;
  }
  const cancel = async () => { if (old) await oldCall('cancel', 'PUT', `/calendars/events/appointments/${enc(old)}`, { appointmentStatus: 'cancelled', toNotify: true }, [404]); };

  if (!visit) { if (!old) return { state: 'not-found' }; await cancel(); return { state: 'cancelled', held: null }; }
  if (same(visit, held) && old) return { state: 'same', held: { event: old, ...pick(visit) } };

  const open = await openTimes(call, visit), start = open.find((s) => s.startsWith(`${visit.date}T${visit.time}`));
  if (!who || key.location !== oldKey?.location) who = { patient, ...(await peopleLike(call, key, patient)) };
  if (!start) {
    // Not free: either someone has it, or an earlier try put this patient there and the answer was lost.
    const mine = await findVisit(call, key, visit, who, open); if (!mine) return { state: 'taken' };
    if (old && old !== mine.id) { try { await cancel(); } catch (e) { log(e.step, e.status, e.said); return { state: 'added-old-left', held: { event: mine.id, ...pick(visit) } }; } }
    return { state: old ? 'moved' : 'added', held: { event: mine.id, ...pick(visit) } };
  }
  try {
    if (old && key.location === oldKey.location) {
      const moved = await call('move', 'PUT', `/calendars/events/appointments/${enc(old)}`, { ...(held.clinic === visit.clinic ? {} : { calendarId: CALENDARS[visit.clinic].id }), startTime: start, appointmentStatus: 'confirmed', toNotify: true }, [404]);
      if (moved.ok) return { state: 'moved', held: { event: old, ...pick(visit) } };
      old = ''; // staff deleted it in HighLevel: add it again below
    }
    const cal = (await call('calendar', 'GET', `/calendars/${CALENDARS[visit.clinic].id}`)).data?.calendar, host = hostOf(cal), end = endOf(start, cal);
    const { data } = await call('add', 'POST', '/calendars/events/appointments', {
      calendarId: CALENDARS[visit.clinic].id, locationId: key.location, contactId: await contactId(call, key, who), startTime: start, ...(end ? { endTime: end } : {}), ...(host ? { assignedUserId: host } : {}),
      title: `${patient.name || 'Patient'}: LVL consultation (booked by the clinic)`, appointmentStatus: 'confirmed', toNotify: true });
    if (!data?.id) throw new Stop('failed', 'add', 0, 'no id');
    const now = { event: data.id, ...pick(visit) };
    if (oldGone) return { state: 'added-old-left', held: now };
    if (old) { try { await cancel(); } catch (e) { log(e.step, e.status, e.said); return { state: 'added-old-left', held: now }; } return { state: 'moved', held: now }; }
    return { state: 'added', held: now };
  } catch (e) { if (e instanceof Stop && taken(e)) { log(e.step, e.status, e.said); return { state: 'taken' }; } throw e; }
}
const pick = ({ clinic, date, time }) => ({ clinic, date, time });
