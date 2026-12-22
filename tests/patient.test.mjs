// Tests for the patient side's own helpers (scripts/app/patient-flow.js). Run: node tests/patient.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STEPS, GROUPS, isStep, isCheck, groupOf, nextStep, prevStep, fraction, blankDraft, mendDraft, answered, answeredCount, firstUnanswered, draftProgress, statusOf, timelineOf, statusLine, nextWords, HOLD_MS, holdFor, tooSoon, dayWords, timeWords, clinicNow, visitOver, overview } from '../src/scripts/app/patient-flow.js';
import { checks } from '../src/data/selfcheck.js';
import { makeRecord } from '../src/data/app.js';

let n = 0; const t = (name, fn) => { fn(); n++; console.log(`ok  ${name}`); };

t('the check-in is photos, three about-you screens, nine checks, safety, review', () => {
  assert.equal(STEPS.length, 1 + 4 + 9 + 1 + 1);
  assert.equal(STEPS[0], 'photos'); assert.equal(STEPS.at(-1), 'review');
  assert.deepEqual(GROUPS.checks, checks.map((c) => c.id));
  assert.equal(new Set(STEPS).size, STEPS.length);
});
t('next and previous step', () => {
  assert.equal(nextStep('photos'), 'age'); assert.equal(nextStep('age'), 'focus'); assert.equal(prevStep('photos'), null);
  assert.equal(nextStep('weight'), checks[0].id); assert.equal(prevStep(checks[0].id), 'weight');
  assert.equal(nextStep(checks.at(-1).id), 'safety'); assert.equal(nextStep('safety'), 'review'); assert.equal(nextStep('review'), null);
  assert.equal(nextStep('home'), null); assert.equal(prevStep('nope'), null);
});
t('groups and kinds', () => {
  assert.equal(groupOf('prior'), 'about'); assert.equal(groupOf(checks[4].id), 'checks'); assert.equal(groupOf('home'), null);
  assert.ok(isStep('safety')); assert.ok(!isStep('home')); assert.ok(isCheck('s-jaw')); assert.ok(!isCheck('focus'));
});
t('progress fraction rises from above 0 to 1', () => {
  assert.equal(fraction('home'), 0); assert.ok(fraction('photos') > 0); assert.equal(fraction('review'), 1);
  for (let i = 1; i < STEPS.length; i++) assert.ok(fraction(STEPS[i]) > fraction(STEPS[i - 1]));
});

t('a blank draft', () => {
  const d = blankDraft('abc123', 'acc-1');
  assert.equal(d.started, false); assert.equal(d.accountId, 'acc-1'); assert.equal(answeredCount(d), 0); assert.equal(firstUnanswered(d), checks[0].id);
  assert.equal(draftProgress(d, 0), 0);
});
t('mending keeps what is valid', () => {
  const d = blankDraft('draft-0001', 'acc-1'); d.started = true; d.step = 'v-eye'; d.view = 'left'; d.concern = 'My jaw'; d.answers.focus = 'shape'; d.answers.prior = ['filler']; d.answers.weight = 'lost'; d.answers.signs['s-jaw'] = 2; d.answers.signs['s-down'] = 'unsure'; d.safety = ['hsv'];
  const m = mendDraft(JSON.parse(JSON.stringify(d)), 'acc-1', 'fresh-0001');
  assert.deepEqual(m, d);
  assert.ok(answered(m, 's-jaw')); assert.ok(answered(m, 's-down')); assert.ok(!answered(m, 's-back')); assert.equal(answeredCount(m), 2); assert.equal(firstUnanswered(m), 's-back');
  assert.equal(draftProgress(m, 4), (4 + 2) / 15); assert.equal(draftProgress(m, 99), (6 + 2) / 15);
});
t('mending drops what is not', () => {
  const bad = { v: 2, accountId: 'acc-1', id: '<script>', started: 'yes', step: 'sent', view: 'top', concern: 5, priorNone: true, answers: { focus: 'x', prior: ['filler', 'none', 'zzz'], weight: 7, signs: { 's-jaw': 3, 's-down': '1', bogus: 1 } }, safety: ['hsv', 'nope'] };
  const m = mendDraft(bad, 'acc-1', 'fresh-0001');
  assert.equal(m.id, 'fresh-0001'); assert.equal(m.started, false); assert.equal(m.step, 'photos'); assert.equal(m.view, 'front'); assert.equal(m.concern, '');
  assert.equal(m.answers.focus, null); assert.equal(m.answers.weight, null); assert.deepEqual(m.answers.prior, ['filler']); assert.equal(m.priorNone, false);
  assert.equal(m.answers.signs['s-jaw'], null); assert.equal(m.answers.signs['s-down'], null); assert.ok(!('bogus' in m.answers.signs)); assert.deepEqual(m.safety, ['hsv']);
});
t('a draft from another account, an old draft, or nothing gives a blank one', () => {
  const d = blankDraft('draft-0001', 'acc-1'); d.started = true;
  for (const s of [null, 'x', 7, { ...d, v: 1 }, { ...d, accountId: 'acc-2' }]) { const m = mendDraft(s, 'acc-1', 'fresh-0001'); assert.equal(m.id, 'fresh-0001'); assert.equal(m.started, false); assert.equal(m.accountId, 'acc-1'); }
  assert.equal(mendDraft({ ...d, concern: 'x'.repeat(900) }, 'acc-1', 'f').concern.length, 400);
});

const rec = (over = {}) => ({ ...makeRecord({ id: 'rec-1', accountId: 'acc-1', contact: { name: 'Sam Example', email: 'sam@example.com' }, clinic: 'toronto', answers: { signs: {} }, photos: ['front'], now: Date.UTC(2026, 11, 19, 15) }), ...over });
const NOW = Date.UTC(2026, 11, 21, 17); // noon in Toronto on December 21, so the bookings below are still ahead whenever this runs
t('status: new, reviewed, booked', () => {
  assert.equal(statusOf(rec()).status, 'new'); assert.equal(statusOf(null).status, 'new'); assert.equal(statusOf(rec()).shared, false);
  const r = statusOf(rec({ status: 'reviewed', review: { grades: {}, level: 2, share: false } })); assert.equal(r.status, 'reviewed'); assert.equal(r.level, null);
  const s = statusOf(rec({ status: 'reviewed', review: { grades: {}, level: 2, share: true } })); assert.equal(s.shared, true); assert.equal(s.level, 2);
  assert.equal(statusOf(rec({ status: 'reviewed', review: { level: 9, share: true } })).shared, false);
  const b = statusOf(rec({ status: 'booked', review: { grades: { jaw: 2 }, level: 3 }, booking: { clinic: 'vancouver', date: '2027-01-06', time: '13:30' } }), NOW);
  assert.equal(b.status, 'booked'); assert.ok(b.reviewed); assert.match(b.when, /January 6/); assert.match(b.when, /1:30 p\.m\./); assert.match(b.where, /^Vancouver, /);
  const direct = statusOf(rec({ status: 'booked', booking: { clinic: 'toronto', date: '2027-01-06', time: '12:00' } }), NOW); assert.equal(direct.status, 'booked'); assert.equal(direct.reviewed, false);
  assert.equal(statusOf(rec({ status: 'booked', booking: { clinic: 'toronto', date: 'soon' } })).status, 'new');
});
t('timeline states follow the status', () => {
  assert.deepEqual(timelineOf(rec()).map((x) => x.state), ['done', 'now', 'now'], 'booking is open from the start');
  assert.deepEqual(timelineOf(rec({ status: 'reviewed' })).map((x) => x.state), ['done', 'done', 'now']);
  const tl = timelineOf(rec({ status: 'booked', review: { by: 'A' }, booking: { clinic: 'toronto', date: '2027-01-06', time: '12:00' } }), NOW);
  assert.deepEqual(tl.map((x) => x.state), ['done', 'done', 'done']); assert.ok(tl[2].lines.some((l) => /contact you to confirm/.test(l)));
  assert.deepEqual(timelineOf(rec()).map((x) => x.title), ['Received', 'Reviewed', 'Book your consultation']);
});
t('one line says where a sent check-in is now', () => {
  assert.equal(statusLine(rec()), 'Received. You can book your consultation now.'); assert.equal(statusLine(null), 'Received. You can book your consultation now.');
  assert.equal(statusLine(rec({ status: 'reviewed', review: { grades: {}, level: 2, share: false } })), 'Reviewed. Book your consultation next.');
  const booked = rec({ status: 'booked', booking: { clinic: 'toronto', date: '2027-01-06', time: '13:30' } });
  assert.match(statusLine(booked, NOW), /^Consultation booked for .*January 6.*1:30 p\.m\.$/); assert.doesNotMatch(statusLine(booked, NOW), /\.\.$/);
  assert.equal(nextWords(rec()), 'A clinician looks at your scan and answers. You can book your consultation now.');
  assert.equal(nextWords(rec({ status: 'reviewed', review: { grades: {}, level: 1, share: true } })), 'Book your consultation next.');
  assert.match(nextWords(booked, NOW), /January 6.*, Toronto, /);
  // never a level, a price or a diagnosis in these lines, and no em dash
  for (const r of [rec(), rec({ status: 'reviewed', review: { grades: {}, level: 4, share: true } }), booked]) for (const line of [statusLine(r, NOW), nextWords(r, NOW), statusLine(r, Date.UTC(2027, 1, 1)), nextWords(r, Date.UTC(2027, 1, 1))]) assert.doesNotMatch(line, /level|\$|diagnos|\u2014/i);
});
t('the clinic\'s own day, whatever the phone or the server says', () => {
  const evening = Date.UTC(2026, 11, 22, 1); // 8 p.m. in Toronto and 5 p.m. in Vancouver on the 21st
  assert.equal(clinicNow('toronto', evening), '2026-12-21 20:00'); assert.equal(clinicNow('vancouver', evening), '2026-12-21 17:00');
  assert.equal(clinicNow('toronto', Date.UTC(2026, 11, 22, 5)), '2026-12-22 00:00'); assert.equal(clinicNow('vancouver', Date.UTC(2026, 11, 22, 5)), '2026-12-21 21:00');
  assert.equal(clinicNow('', evening), '2026-12-21 20:00');
});
t('a consultation is over an hour after it starts, at that clinic', () => {
  const at = (clinic) => ({ clinic, date: '2026-12-21', time: '12:00' });
  assert.equal(visitOver(at('toronto'), Date.UTC(2026, 11, 21, 17, 59)), false); assert.equal(visitOver(at('toronto'), Date.UTC(2026, 11, 21, 18, 1)), true);
  assert.equal(visitOver(at('vancouver'), Date.UTC(2026, 11, 21, 18, 1)), false); assert.equal(visitOver(null, NOW), false); assert.equal(visitOver({ clinic: 'toronto', date: 'soon' }, NOW), false);
});
t('after the visit, nothing says it is booked', () => {
  const r = rec({ status: 'booked', review: { by: 'A' }, booking: { clinic: 'toronto', date: '2026-12-11', time: '10:00' } }), s = statusOf(r, NOW);
  assert.equal(s.status, 'past'); assert.equal(s.booked, false); assert.equal(s.past, true); assert.ok(s.reviewed); assert.match(s.when, /December 11/);
  assert.equal(statusLine(r, NOW), 'Your consultation was on Friday, December 11.'); assert.equal(nextWords(r, NOW), 'If you need another visit, you can book a new time.');
  const last = timelineOf(r, NOW).at(-1); assert.equal(last.title, 'Consultation'); assert.equal(last.state, 'done'); assert.doesNotMatch(last.lines.join(' '), /booked|confirm/i);
});
t('a new check-in never hides an earlier booking or plan', () => {
  const plan = { level: 2 }, first = rec({ id: 'rec-1', status: 'booked', plan, booking: { clinic: 'toronto', date: '2027-01-06', time: '12:00' } }), second = rec({ id: 'rec-2' });
  const v = overview([second, first], NOW);
  assert.equal(v.rec.id, 'rec-2'); assert.equal(v.visit.id, 'rec-1'); assert.equal(v.plan.id, 'rec-1'); assert.equal(v.shown.id, 'rec-2'); assert.equal(statusOf(v.shown, NOW).status, 'booked');
  assert.equal(second.booking ?? null, null, 'the check-in itself is not changed');
  // the soonest of two; a visit that is over on an older check-in is left alone; the newest check-in's own past visit is shown
  const sooner = rec({ id: 'rec-0', status: 'booked', booking: { clinic: 'toronto', date: '2026-12-30', time: '12:00' } }); assert.equal(overview([second, first, sooner], NOW).visit.id, 'rec-0');
  const over = rec({ id: 'rec-3', status: 'booked', booking: { clinic: 'toronto', date: '2026-12-11', time: '12:00' } });
  const w = overview([second, over], NOW); assert.equal(w.visit.id, 'rec-2'); assert.equal(statusOf(w.shown, NOW).status, 'new'); assert.equal(statusOf(overview([over], NOW).shown, NOW).status, 'past');
  assert.deepEqual(overview([], NOW), { rec: null, visit: null, plan: null, shown: null });
});
t('a second tap just after a screen arrives is not taken', () => {
  assert.equal(holdFor('review'), 450); assert.equal(holdFor('nope'), 450); assert.equal(holdFor('result'), HOLD_MS.result); assert.ok(HOLD_MS.result >= 1500);
  assert.equal(tooSoon('review', 0), true); assert.equal(tooSoon('review', 449), true); assert.equal(tooSoon('review', 450), false);
  assert.equal(tooSoon('result', 600), true); assert.equal(tooSoon('result', HOLD_MS.result), false);
  assert.equal(tooSoon('result', 600, true), false); assert.equal(tooSoon('result', 200, true), true); // reduce motion: the short hold only
  assert.equal(tooSoon('result', NaN), true); assert.equal(tooSoon('result', undefined), true); // no time known: hold
});
t('"None of these" on the safety screen is kept, and never together with a tick', () => {
  assert.equal(blankDraft('d', 'a').safetyNone, false);
  const d = blankDraft('draft-0001', 'acc-1'); d.started = true;
  assert.equal(mendDraft({ ...d, safetyNone: true }, 'acc-1', 'f').safetyNone, true);
  assert.equal(mendDraft({ ...d, safetyNone: 'yes' }, 'acc-1', 'f').safetyNone, false);
  const both = mendDraft({ ...d, safetyNone: true, safety: ['hsv'] }, 'acc-1', 'f'); assert.equal(both.safetyNone, false); assert.deepEqual(both.safety, ['hsv']);
});
t('date and time words', () => {
  assert.equal(dayWords('nope'), ''); assert.match(dayWords('2027-01-06'), /Wednesday, January 6/);
  assert.equal(timeWords('09:05'), '9:05 a.m.'); assert.equal(timeWords('12:00'), '12:00 p.m.'); assert.equal(timeWords('00:30'), '12:30 a.m.'); assert.equal(timeWords('x'), '');
});
// patient.js imports motion.js's helpers by name. A variable of the same name hides one of them, and the camera stops moving on by itself
// (this happened on 2026-12-21 with a countdown called 'wait').
t('the patient screens do not hide the helpers they import', () => {
  const src = readFileSync(new URL('../src/scripts/app/patient.js', import.meta.url), 'utf8');
  const names = [...src.matchAll(/^import \{([^}]*)\} from '\.\/motion\.js'/gm)].flatMap((m) => m[1].split(',').map((x) => x.trim().split(/\s+as\s+/).pop()));
  assert.ok(names.includes('wait'));
  for (const name of names) assert.doesNotMatch(src, new RegExp(`(?:let|const|var)\\s+(?:[\\w$]+\\s*=[^;,]*,\\s*)*${name}\\s*=`), `patient.js declares its own '${name}'`);
});
console.log(`\n${n} groups passed`);
