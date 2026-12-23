// The LVL app, patient side: the order of the check-in, the saved progress and the words for a record's status.
// Plain data and pure functions, no page and no browser, so it is tested on its own: node tests/patient.test.mjs
// The questions and their scoring stay in data/lvl-check.js and data/app.js; nothing here changes a rule.
import { about } from '../../data/selfcheck.js';
import { checkIds } from '../../data/lvl-check.js';
import { AGES, SAFETY_PATIENT, VIEWS } from '../../data/app.js';
import { clinics } from '../../data/site.js';

const viewIds = VIEWS.map((v) => v.id);

// The check-in, one screen each, in the order they are shown. Groups are what the review screen lets a person go back into.
export const GROUPS = { photos: ['photos'], about: ['age', 'focus', 'prior', 'weight'], checks: checkIds, safety: ['safety'], review: ['review'] };
export const STEPS = [...GROUPS.photos, ...GROUPS.about, ...GROUPS.checks, ...GROUPS.safety, ...GROUPS.review];
export const isStep = (id) => STEPS.includes(id);
export const isCheck = (id) => checkIds.includes(id);
export const groupOf = (id) => Object.keys(GROUPS).find((g) => GROUPS[g].includes(id)) || null;
export const nextStep = (id) => { const i = STEPS.indexOf(id); return i >= 0 && i < STEPS.length - 1 ? STEPS[i + 1] : null; };
export const prevStep = (id) => { const i = STEPS.indexOf(id); return i > 0 ? STEPS[i - 1] : null; };
// How far along a screen is, 0 to 1, for the line under the top bar. The first screen already shows a little.
export const fraction = (id) => { const i = STEPS.indexOf(id); return i < 0 ? 0 : (i + 1) / STEPS.length; };

// THE SAVED PROGRESS (the draft). It belongs to one account; `id` becomes the record's id when it is sent, and names its photos until then.
export const blankDraft = (id, accountId = '') => ({ v: 2, id, accountId, started: false, step: 'photos', view: 'front', concern: '', priorNone: false, safetyNone: false, answers: { age: null, focus: null, prior: [], weight: null, signs: Object.fromEntries(checkIds.map((c) => [c, null])) }, safety: [] });
// What came back from storage is checked field by field, so a damaged draft can never break the page. A draft from another account is dropped.
export function mendDraft(saved, accountId, freshId) {
  const b = blankDraft(freshId, accountId), s = saved;
  if (!s || typeof s !== 'object' || s.v !== 2 || s.accountId !== accountId) return b;
  const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : ''), sign = (v) => ([0, 1, 2, 3, 'unsure'].includes(v) ? v : null);
  if (typeof s.id === 'string' && /^[\w-]{6,64}$/.test(s.id)) b.id = s.id;
  b.started = s.started === true;
  if (isStep(s.step)) b.step = s.step;
  if (viewIds.includes(s.view)) b.view = s.view;
  b.concern = str(s.concern, 400); b.priorNone = s.priorNone === true;
  const a = s.answers || {}, has = (g, v) => about.find((x) => x.id === g).options.some((o) => o[0] === v);
  b.answers.age = AGES.includes(a.age) ? a.age : null; b.answers.focus = has('focus', a.focus) ? a.focus : null; b.answers.weight = has('weight', a.weight) ? a.weight : null;
  b.answers.prior = (Array.isArray(a.prior) ? a.prior : []).filter((p) => p !== 'none' && has('prior', p));
  if (b.answers.prior.length) b.priorNone = false;
  for (const c of checkIds) b.answers.signs[c] = sign(a.signs?.[c]);
  b.safety = (Array.isArray(s.safety) ? s.safety : []).filter((id) => SAFETY_PATIENT.some((x) => x[0] === id));
  b.safetyNone = s.safetyNone === true && !b.safety.length; // "None of these" never stands beside a tick
  return b;
}
export const answered = (d, id) => [0, 1, 2, 3, 'unsure'].includes(d?.answers?.signs?.[id]);
export const answeredCount = (d) => checkIds.filter((id) => answered(d, id)).length;
export const firstUnanswered = (d) => checkIds.find((id) => !answered(d, id)) || null;
// The share of the check-in that is done, 0 to 1, for the ring on the home screen: the six angles and the questions about the face, each counted once.
export const draftProgress = (d, photoCount = 0) => (Math.min(viewIds.length, Math.max(0, photoCount)) + answeredCount(d)) / (viewIds.length + checkIds.length);

// A RECORD'S STATUS, as the patient sees it. The clinic's level is shown only when the clinic chose to share it.
export const dayWords = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)).toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }) : ''; };
export const timeWords = (t) => { const m = /^(\d{2}):(\d{2})$/.exec(t || ''); if (!m) return ''; const h = +m[1]; return `${h % 12 || 12}:${m[2]} ${h >= 12 ? 'p.m.' : 'a.m.'}`; };
export const whenWords = (iso) => { const t = new Date(iso); return Number.isNaN(t.getTime()) ? '' : t.toLocaleString('en-CA', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(/[\s\u202f\u00a0]*([ap])\.?m\.?$/i, (_, c) => ` ${c.toLowerCase()}.m.`); }; // phones say PM and browsers say p.m.: one way here, the same as timeWords
// Date and time at a clinic, 'YYYY-MM-DD HH:MM', whatever time zone the phone is in. Toronto when the clinic is not known, as in the database.
const zones = new Map();
export function clinicNow(clinicId, now = Date.now()) {
  const tz = (clinics.find((c) => c.id === clinicId) || clinics.find((c) => c.id === 'toronto')).tz;
  if (!zones.has(tz)) zones.set(tz, new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
  const p = Object.fromEntries(zones.get(tz).formatToParts(now).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}
// True from an hour after a consultation starts (they take half an hour). It says the time has passed, not that the person came.
export const visitOver = (bk, now = Date.now()) => !!(bk && dayWords(bk.date)) && clinicNow(bk.clinic, now - 3600000) > `${bk.date} ${timeWords(bk.time) ? bk.time : '23:59'}`;
export function statusOf(rec, now = Date.now()) {
  const rv = rec?.review && typeof rec.review === 'object' ? rec.review : {}, bk = rec?.booking && typeof rec.booking === 'object' ? rec.booking : null;
  const dated = !!(bk && dayWords(bk.date)), past = dated && visitOver(bk, now), booked = dated && !past;
  const reviewed = rec?.status === 'reviewed' || (rec?.status === 'booked' && (rv.level != null || !!rv.by || Object.keys(rv.grades || {}).length > 0));
  const shared = rv.share === true && Number.isInteger(rv.level) && rv.level >= 0 && rv.level <= 4;
  const clinic = dated ? clinics.find((c) => c.id === bk.clinic) || null : null;
  return { status: booked ? 'booked' : past ? 'past' : reviewed ? 'reviewed' : 'new', reviewed, booked, past, shared, level: shared ? rv.level : null,
    when: dated ? `${dayWords(bk.date)}${timeWords(bk.time) ? ` at ${timeWords(bk.time)}` : ''}` : '', where: clinic ? `${clinic.city}, ${clinic.street}` : '' };
}
// WHAT TO SHOW WHEN THERE IS MORE THAN ONE CHECK-IN (list: newest first). A booking and a plan belong to the check-in they were made on, so a
// newer check-in must not hide them. rec: the newest check-in. visit: the one a booking is made, changed or cancelled on (the soonest visit still
// ahead, or the newest check-in). plan: the newest one with a shared plan. shown: the newest check-in with that visit's booking, for the status words.
export function overview(list, now = Date.now()) {
  const rec = list?.[0] || null; if (!rec) return { rec: null, visit: null, plan: null, shown: null };
  const start = (r) => `${r.booking.date} ${r.booking.time}`;
  const visit = list.filter((r) => statusOf(r, now).booked).sort((a, b) => (start(a) < start(b) ? -1 : 1))[0] || rec;
  return { rec, visit, plan: list.find((r) => r.plan) || null, shown: visit === rec ? rec : { ...rec, booking: visit.booking } };
}
// The three lines of the timeline: [{ state: 'done' | 'now' | 'todo', title, lines: [] }].
export function timelineOf(rec, now = Date.now()) {
  const s = statusOf(rec, now);
  return [
    { state: 'done', title: 'Received', lines: [whenWords(rec?.created)].filter(Boolean) },
    { state: s.reviewed ? 'done' : 'now', title: 'Reviewed', lines: [s.reviewed ? 'A clinician has looked at it.' : 'The clinic is looking at it.'] },
    s.past ? { state: 'done', title: 'Consultation', lines: [s.when, s.where].filter(Boolean) } : { state: s.booked ? 'done' : 'now', title: s.booked ? 'Consultation booked' : 'Book your consultation', lines: s.booked ? [s.when, s.where, 'The clinic will contact you to confirm it.'].filter(Boolean) : ['Book a time in the app, or the clinic books it with you.'] },
  ];
}
// One line for the result screen: where the check-in is now. The full timeline is on Home.
export function statusLine(rec, now = Date.now()) {
  const s = statusOf(rec, now);
  if (s.past) return `Your consultation was on ${dayWords(rec.booking.date)}.`;
  if (s.booked) return `${`Consultation booked for ${s.when}`.replace(/\.$/, '')}.`;
  return s.reviewed ? 'Reviewed. Book your consultation next.' : 'Received. You can book your consultation now.';
}
// The line under the headline of the Home card once a check-in is sent (shown where the timeline sits beside the card, not inside it).
export function nextWords(rec, now = Date.now()) {
  const s = statusOf(rec, now);
  if (s.past) return 'If you need another visit, you can book a new time.';
  if (s.booked) return [s.when, s.where].filter(Boolean).join(', ');
  return s.reviewed ? 'Book your consultation next.' : 'A clinician looks at your scan and answers. You can book your consultation now.';
}

// A SECOND TAP. The main button sits in the same place on every screen, so the second tap of a double tap would land on the next screen's
// button (Send, then Done: the result would never be seen). For a short time after a screen arrives its main buttons do nothing.
// The result screen holds until its reveal has played (the rings, the number, then the words), so the result is always seen.
// still: nothing is being revealed (reduce motion), so the short hold is enough there too.
export const HOLD_MS = { result: 1700 };
export const holdFor = (id, still = false) => (still ? 450 : HOLD_MS[id] ?? 450);
export const tooSoon = (id, msSinceShown, still = false) => !(msSinceShown >= holdFor(id, still));
