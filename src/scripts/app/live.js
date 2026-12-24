// What the two sides of the LVL app share when they talk to the online storage (data/live.js): the connection, what went wrong in plain words,
// and how a row in the database becomes the record the screens use. The patient side is store.js, the clinic side is clinic-store.js.
import { createClient } from '@supabase/supabase-js';
import { LIVE } from '../../data/live.js';
import { VIEWS } from '../../data/app.js';

export const viewIds = VIEWS.map((v) => v.id);
export const OFFLINE_MESSAGE = 'There is no connection right now. Check your internet, then try again. Nothing you typed is lost while this page stays open.';
export const FAILED_MESSAGE = 'The clinic\u2019s system did not answer. Please try again in a moment.';
export const SIGNED_OUT_MESSAGE = 'You have been signed out. Please sign in again.';
export const BUSY_MESSAGE = 'Too many tries in a short time. Please wait a few minutes, then try again.';

// Every refusal the pages meet is an Error with `code` 'storage' and a message that can be shown as it is. `kind` says which one it was.
export function fail(cause) {
  if (cause?.code === 'storage') return cause;
  const text = `${cause?.name || ''} ${cause?.message || ''}`, status = Number(cause?.status ?? cause?.statusCode) || 0, code = String(cause?.code || '');
  const kind = globalThis.navigator?.onLine === false || /AuthRetryableFetchError|Failed to fetch|Load failed|NetworkError|network connection|AbortError|aborted|timed out/i.test(text) ? 'offline'
    : status === 429 || /^over_.*rate_limit$/.test(code) ? 'busy'
      : status === 401 || /^PGRST30[1-3]$/.test(code) || /JWT|session_not_found|AuthSessionMissing/i.test(`${code} ${text}`) ? 'signedout' : 'failed';
  const e = new Error({ offline: OFFLINE_MESSAGE, busy: BUSY_MESSAGE, signedout: SIGNED_OUT_MESSAGE, failed: FAILED_MESSAGE }[kind]);
  e.code = 'storage'; e.kind = kind; e.cause = cause; return e;
}
// Runs one request and gives its data, or throws fail().
export async function ask(request) {
  let res; try { res = await request; } catch (e) { throw fail(e); }
  if (res?.error) throw fail(res.error.status ? res.error : Object.assign(res.error, { status: res.status }));
  return res?.data ?? null;
}

// A request that gets no answer must not leave a person waiting: it counts as no connection after 30 seconds (photos: 90).
const patient = (url, init = {}) => {
  const stop = new AbortController(), late = setTimeout(() => stop.abort(), String(url?.url || url).includes('/storage/v1/object') ? 90000 : 30000);
  init.signal?.addEventListener('abort', () => stop.abort(), { once: true });
  return fetch(url, { ...init, signal: stop.signal }).finally(() => clearTimeout(late));
};
// storageKey: each side keeps its own sign-in, so a patient and a clinician can use the same device without being taken for each other.
export const connect = (storageKey, storage) => createClient(LIVE.url, LIVE.key, { global: { fetch: patient }, auth: { storageKey, storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });

// A place to keep the sign-in that never throws: a browser that refuses storage keeps it until the page closes.
export function safeStorage(name) {
  const mem = new Map(); let real = null; try { real = window[name]; real.setItem('aaa-lvl-try', '1'); real.removeItem('aaa-lvl-try'); } catch { real = null; }
  return {
    getItem: (k) => { try { return real ? real.getItem(k) : mem.get(k) ?? null; } catch { return mem.get(k) ?? null; } },
    setItem: (k, v) => { mem.set(k, v); try { real?.setItem(k, v); } catch {} },
    removeItem: (k) => { mem.delete(k); try { real?.removeItem(k); } catch {} },
  };
}

// FROM A ROW TO A RECORD. Named fields only. The patient never receives the clinic's grades or notes: the database does not send them.
const list = (v) => (Array.isArray(v) ? v : []);
export function toRecord(row) {
  const rv = row.reviews && !Array.isArray(row.reviews) ? row.reviews : list(row.reviews)[0] || null, who = row.profiles || {};
  const review = rv ? { grades: rv.grades || {}, flags: list(rv.flags), level: rv.level, notes: rv.notes || '', by: rv.assessed_by || '', share: rv.share === true, plan: rv.plan && typeof rv.plan === 'object' ? rv.plan : {} }
    : { grades: {}, flags: [], level: row.shared_level ?? null, notes: '', by: row.reviewed_at ? 'The clinic' : '', share: row.shared_level !== null && row.shared_level !== undefined };
  return {
    v: 1, id: row.id, accountId: row.patient_id, created: row.created_at, updated: row.updated_at, status: row.status, clinic: row.clinic || '', concern: row.concern || '',
    contact: { name: who.name || '', email: who.email || '', phone: who.phone || '' }, answers: row.answers || {}, likely: row.likely ?? null, code: row.code || '', safety: list(row.safety),
    photos: viewIds.filter((v) => list(row.photos).includes(v)), review, booking: row.booking_date ? { clinic: row.booking_clinic, date: row.booking_date, time: row.booking_time, by: row.booking_by || '' } : null,
    held: heldOf(row.visit_calendar), // staff only: what the clinic's HighLevel calendar holds for this check-in
    plan: row.shared_plan && typeof row.shared_plan === 'object' ? row.shared_plan : null, // the plan document, when the clinic has shared it
  };
}
const heldOf = (h) => (h?.day ? { clinic: h.clinic, date: h.day, time: h.at, online: h.online === true } : null);
// A visit staff confirmed for someone whose scan has not arrived yet (confirmed_visits).
export const toVisit = (v) => (v?.day ? { clinic: v.clinic, date: v.day, time: v.at, deposit: v.deposit === true, updated: v.updated_at } : null);
export const photoPath = (patientId, id, view) => `${patientId}/${id}/${view}.jpg`;

// WATCHING FOR CHANGES. Every few seconds while the page is being looked at, and at once when it comes back, asks for the ids and times of change
// and tells what is different: { type: 'put' | 'remove', id }. `rows()` gives [{ id, updated_at }], or null when there is nobody to ask for.
export function watcher(rows, emit, every = 12000) {
  let known = null, busy = false;
  const look = async () => {
    if (document.hidden || busy || !known) return;
    busy = true; const base = known;
    try {
      const now = await rows(); if (!now || known !== base) return;
      const next = new Map(now.map((r) => [r.id, r.updated_at])), news = [];
      for (const [id, at] of next) if (known.get(id) !== at) news.push({ type: 'put', id });
      for (const id of known.keys()) if (!next.has(id)) news.push({ type: 'remove', id });
      known = next; for (const c of news) emit(c);
    } catch {} finally { busy = false; } // no connection: the next look tries again
  };
  setInterval(look, every); addEventListener('online', look); addEventListener('focus', look);
  document.addEventListener('visibilitychange', look);
  return {
    look,
    seen(records) { known = new Map(records.map((r) => [r.id, r.updated])); },
    one(rec) { if (known) known = new Map(known).set(rec.id, rec.updated); },
    gone(id) { if (known) { known = new Map(known); known.delete(id); } },
    stop() { known = null; },
  };
}
