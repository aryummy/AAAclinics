// Staff bookings in HighLevel (supabase/functions/calendar-visit/highlevel.js), against a made-up sub-account. node tests/calendar-visit.test.mjs
import assert from 'node:assert/strict';
import { CALENDARS, keyFor, matchVisit, phoneOf, plain } from '../supabase/functions/calendar-visit/highlevel.js';
import { clinics } from '../src/data/site.js';
import { fakeHighLevel } from './fake-highlevel.mjs';
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log(`ok ${n} ${name}`); };
const T = CALENDARS.toronto.id, V = CALENDARS.vancouver.id, pat = { name: 'Mira Hart', email: 'Mira.Hart@example.com', phone: '(416) 555-0123' };
const at = (time, clinic = 'toronto', date = '2027-01-05', by = 'clinic') => ({ clinic, date, time, by }), hold = (time, event = null, clinic = 'toronto') => ({ event, clinic, date: '2027-01-05', time });
const go = (hl, visit, held = null, more = {}) => { const said = []; return matchVisit({ visit, held, patient: pat, env: hl.env, fetcher: hl.fetch, log: (...a) => said.push(a.join(' ')), ...more }).then((r) => ({ ...r, said })); };
const booked = (hl) => hl.events.filter((e) => e.appointmentStatus !== 'cancelled'), writes = (hl) => hl.calls.filter((c) => c.m !== 'GET').length;
const paid = (hl, more = {}) => { hl.contacts.push({ id: 'ctP', email: 'mira.hart@example.com', phone: '+14165550123', firstName: 'Mira' }); return hl.add({ calendarId: T, contactId: 'ctP', startTime: '2027-01-05T10:00:00-05:00', ...more }); };

await t('the calendars are the ones the website books into', () => { for (const c of clinics) { assert.ok(c.booking.includes(CALENDARS[c.id].id)); assert.equal(CALENDARS[c.id].tz, c.tz); } });
await t('a new visit is added with the time HighLevel offered, a length, a host, the patient, and messages on', async () => {
  const hl = fakeHighLevel(), r = await go(hl, at('10:30')); assert.equal(r.state, 'added');
  const e = hl.events[0]; assert.deepEqual(r.held, { event: e.id, clinic: 'toronto', date: '2027-01-05', time: '10:30' });
  assert.equal(e.startTime, '2027-01-05T10:30:00-05:00'); assert.equal(e.endTime, '2027-01-05T11:00:00-05:00'); assert.equal(e.calendarId, T); assert.equal(e.assignedUserId, 'host1'); assert.equal(e.toNotify, true); assert.equal(e.appointmentStatus, 'confirmed');
  assert.equal(hl.contacts[0].email, 'mira.hart@example.com'); assert.equal(hl.contacts[0].phone, '+14165550123'); assert.equal('ignoreFreeSlotValidation' in e, false);
});
await t('with several people on the calendar, HighLevel chooses the host', async () => { const hl = fakeHighLevel(); hl.team = [{ userId: 'a' }, { userId: 'b' }]; await go(hl, at('10:30')); assert.equal('assignedUserId' in hl.events[0], false); });
await t('running it again changes nothing', async () => { const hl = fakeHighLevel(), a = await go(hl, at('10:30')), before = hl.calls.length, b = await go(hl, at('10:30'), a.held); assert.equal(b.state, 'same'); assert.equal(hl.calls.length, before); });
await t('moving and cancelling change the same appointment', async () => {
  const hl = fakeHighLevel(), a = await go(hl, at('10:30')), b = await go(hl, at('14:00'), a.held); assert.equal(b.state, 'moved'); assert.equal(b.held.event, a.held.event); assert.equal(hl.events.length, 1); assert.equal(hl.events[0].startTime, '2027-01-05T14:00:00-05:00');
  const c = await go(hl, null, b.held); assert.equal(c.state, 'cancelled'); assert.equal(c.held, null); assert.equal(booked(hl).length, 0); assert.deepEqual(hl.sent.map((s) => s.split(' ')[0]), ['booked', 'moved', 'cancelled']);
});
await t('moving to the other clinic: same account moves it, separate accounts add it there and cancel it here', async () => {
  const hl = fakeHighLevel(), a = await go(hl, at('10:30')), b = await go(hl, at('11:00', 'vancouver'), a.held); assert.equal(b.state, 'moved'); assert.equal(hl.events[0].calendarId, V); assert.equal(hl.events.length, 1);
  const east = fakeHighLevel({ token: 'te', location: 'le' }), west = fakeHighLevel({ token: 'tw', location: 'lw' }), env = { HIGHLEVEL_TOKEN_TORONTO: 'te', HIGHLEVEL_LOCATION_ID_TORONTO: 'le', HIGHLEVEL_TOKEN_VANCOUVER: 'tw', HIGHLEVEL_LOCATION_ID_VANCOUVER: 'lw' };
  const both = { env, fetcher: (u, i) => (i.headers.Authorization === 'Bearer tw' ? west : east).fetch(u, i) };
  const c = await go(east, at('10:30'), null, both), d = await go(east, at('11:00', 'vancouver'), c.held, both); assert.equal(d.state, 'moved'); assert.equal(booked(east).length, 0); assert.equal(booked(west).length, 1);
});
await t('a visit the patient booked and paid for online is found and moved, not booked twice', async () => {
  const hl = fakeHighLevel(), e = paid(hl), r = await go(hl, at('15:00'), hold('10:00')); assert.equal(r.state, 'moved'); assert.equal(r.held.event, e.id); assert.equal(hl.events.length, 1);
  const h2 = fakeHighLevel(); paid(h2); assert.equal((await go(h2, null, hold('10:00'))).state, 'cancelled'); assert.equal(booked(h2).length, 0);
});
await t('a visit still as the patient booked it is left alone', async () => { const hl = fakeHighLevel(); paid(hl); assert.equal((await go(hl, at('10:00', 'toronto', '2027-01-05', 'patient'))).state, 'same'); assert.equal(hl.calls.length, 0); });
await t('someone else\u2019s appointment at that time is never moved or cancelled', async () => {
  const hl = fakeHighLevel(); hl.contacts.push({ id: 'other', email: 'someone@example.com', phone: '+14165550123', firstName: 'Omar' }); hl.add({ calendarId: T, contactId: 'other', startTime: '2027-01-05T10:00:00-05:00' });
  assert.equal((await go(hl, null, hold('10:00'))).state, 'not-found'); const r = await go(hl, at('15:00'), hold('10:00')); assert.equal(r.state, 'added-old-left');
  assert.equal(hl.events[0].appointmentStatus, 'confirmed'); assert.equal(hl.events[0].startTime, '2027-01-05T10:00:00-05:00'); assert.equal(hl.contacts[0].firstName, 'Omar'); assert.equal(hl.contacts[0].email, 'someone@example.com'); assert.equal(hl.contacts[1].phone, undefined);
});
await t('a time that is taken is refused, and nothing is written', async () => {
  const hl = fakeHighLevel(); hl.add({ calendarId: T, contactId: 'x', startTime: '2027-01-05T10:30:00-05:00' }); assert.equal((await go(hl, at('10:30'))).state, 'taken'); assert.equal(writes(hl), 0);
  const h2 = fakeHighLevel(), a = await go(h2, at('09:00')); h2.fail = ({ m, b }) => m === 'PUT' && b.startTime && { status: 400, message: 'The slot you have selected is no longer available.' }; const r = await go(h2, at('10:30'), a.held); assert.equal(r.state, 'taken'); assert.equal(r.held, undefined);
});
await t('a booking whose answer was lost is found on the next try, not made twice', async () => {
  const hl = fakeHighLevel(); hl.fail = ({ m, p }) => (m === 'POST' && p.endsWith('/appointments') ? 'lost-after' : null); assert.equal((await go(hl, at('10:30'))).state, 'failed'); hl.fail = null;
  const r = await go(hl, at('10:30')); assert.equal(r.state, 'added'); assert.equal(r.held.event, hl.events[0].id); assert.equal(hl.events.length, 1);
});
await t('an appointment staff deleted in HighLevel is added again when it is moved', async () => { const hl = fakeHighLevel(), r = await go(hl, at('10:30'), hold('09:00', 'gone')); assert.equal(r.state, 'added'); assert.equal(booked(hl).length, 1); assert.equal((await go(hl, null, hold('09:00', 'gone'))).state, 'cancelled'); });
await t('no key, a wrong key, no answer and nobody to reach each say so', async () => {
  const hl = fakeHighLevel(); assert.equal((await go(hl, at('10:30'), null, { env: {} })).state, 'not-set-up'); assert.equal((await go(hl, at('10:30'), null, { env: { HIGHLEVEL_TOKEN: 'x' } })).state, 'not-set-up'); assert.equal(hl.calls.length, 0);
  assert.equal((await go(hl, at('10:30'), null, { env: { ...hl.env, HIGHLEVEL_TOKEN: 'wrong' } })).state, 'refused');
  assert.equal((await go(hl, at('10:30'), null, { patient: { name: 'X' } })).state, 'no-contact'); assert.equal(hl.events.length, 0);
  hl.fail = () => 'lost-before'; assert.equal((await go(hl, at('10:30'))).state, 'failed');
});
await t('the log never holds an email or a phone number', async () => {
  const hl = fakeHighLevel(); hl.fail = ({ p }) => p === '/contacts/upsert' && { status: 422, message: 'mira.hart@example.com / +1 (416) 555-0123 is not valid' }; const r = await go(hl, at('10:30')); assert.equal(r.state, 'failed'); assert.equal(r.said.length, 1); assert.doesNotMatch(r.said[0], /mira|555/i); assert.equal(plain(['a', 'b']), 'a; b');
});
await t('phone numbers and keys', () => {
  assert.deepEqual(['416-555-0123', '1 416 555 0123', '+44 20 7946 0000', '555-0123', ''].map(phoneOf), ['+14165550123', '+14165550123', '+442079460000', '', '']);
  assert.deepEqual(keyFor('toronto', { HIGHLEVEL_TOKEN: ' a ', HIGHLEVEL_LOCATION_ID: 'l' }), { token: 'a', location: 'l' }); assert.equal(keyFor('toronto', { HIGHLEVEL_TOKEN_TORONTO: 'a', HIGHLEVEL_LOCATION_ID: 'l' }), null);
});
console.log(`${n} passed`);
