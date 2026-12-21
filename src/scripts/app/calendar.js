// THE CLINIC'S REAL FREE TIMES, read from its booking calendar (HighLevel, the same calendars the website's Book buttons open: data/site.js).
// This is the address HighLevel's own booking page reads; it needs no key, but HighLevel does not document it, so it may change. When it fails,
// freeTimes() says so and the app asks the person to call; it never falls back to made-up times. Reading the times does not hold one:
// the clinic confirms each booking and puts it in its calendar.
import { clinics } from '../../data/site.js';

const BASE = 'https://backend.leadconnectorhq.com/calendars';
const DAY = 86400000;
const calendarOf = (clinic) => clinic?.booking?.split('/').filter(Boolean).pop() || '';

// Free times at a clinic from one day to another ('YYYY-MM-DD', both included), in the clinic's own time zone.
// Resolves to { ok: true, times: Map('YYYY-MM-DD' => ['HH:MM', …]) } or { ok: false } when the calendar could not be read.
// A calendar with no free times gives ok: true and an empty Map.
export async function freeTimes(clinicId, from, to, { fetcher = globalThis.fetch, timeoutMs = 12000 } = {}) {
  const clinic = clinics.find((c) => c.id === clinicId), id = calendarOf(clinic);
  if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) return { ok: false };
  // The calendar answers for 31 days at most, so the days are asked for 28 at a time, side by side.
  const parts = []; for (let t = Date.parse(`${from}T00:00:00Z`), last = Date.parse(`${to}T00:00:00Z`); t <= last; t += 28 * DAY) parts.push([iso(t), iso(Math.min(t + 27 * DAY, last))]);
  const got = await Promise.all(parts.map(([a, b]) => onePart(clinic, id, a, b, fetcher, timeoutMs)));
  if (got.some((g) => !g.ok)) return { ok: false };
  return { ok: true, times: new Map(got.flatMap((g) => [...g.times])) };
}
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
async function onePart(clinic, id, from, to, fetcher, timeoutMs) {
  // A day early and a day late, so no time zone can cut off the first or the last day; only the days asked for are kept.
  const start = Date.parse(`${from}T00:00:00Z`) - DAY, end = Date.parse(`${to}T23:59:59Z`) + DAY;
  const url = `${BASE}/${encodeURIComponent(id)}/free-slots?startDate=${start}&endDate=${end}&timezone=${encodeURIComponent(clinic.tz)}`;
  let body;
  try {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null, timer = ctl && setTimeout(() => ctl.abort(), timeoutMs);
    const res = await fetcher(url, { signal: ctl?.signal, credentials: 'omit' }).finally(() => clearTimeout(timer));
    if (!res.ok) return { ok: false };
    body = await res.json();
  } catch { return { ok: false }; }
  return readTimes(body, from, to);
}

// The calendar's answer: { 'YYYY-MM-DD': { slots: ['2026-12-21T17:00:00-05:00', …] }, traceId }. A calendar with nothing free answers with
// only a traceId. Anything else is not understood, and counts as a failure.
export function readTimes(body, from, to) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false };
  const days = Object.keys(body).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k));
  if (!days.length && !('traceId' in body)) return { ok: false };
  const times = new Map();
  for (const day of days) {
    const slots = Array.isArray(body[day]?.slots) ? body[day].slots : [];
    for (const s of slots) {
      const m = typeof s === 'string' && /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)/.exec(s);
      if (!m || m[1] < from || m[1] > to) continue;
      const list = times.get(m[1]) || []; const at = `${m[2]}:${m[3]}`;
      if (!list.includes(at)) list.push(at);
      times.set(m[1], list.sort());
    }
  }
  return { ok: true, times };
}
