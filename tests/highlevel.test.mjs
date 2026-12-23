// Tests for what the app understands of the clinic's booking page (scripts/app/highlevel.js), with made-up messages. Run: node tests/highlevel.test.mjs
import assert from 'node:assert/strict';
import { calendarOf, otherZone, readMessage, slotOf } from '../src/scripts/app/highlevel.js';
import { clinics } from '../src/data/site.js';

let n = 0; const t = (name, fn) => { fn(); n++; console.log(`ok  ${name}`); };
const tor = clinics.find((c) => c.id === 'toronto'), at = 'https://api.leadconnectorhq.com', sent = (a) => ['set-sticky-contacts', '_ud', JSON.stringify({ name: 'A', appointment: a }), 'loc'];

t('the finished message counts only from the clinic\'s own page and calendar', () => {
  const done = ['msgsndr-booking-complete', { fingerprint: 'x', calendarId: calendarOf(tor) }];
  assert.deepEqual(readMessage(tor, at, done), { done: true });
  assert.equal(readMessage(tor, 'https://example.com', done), null); assert.equal(readMessage(tor, '', done), null);
  assert.equal(readMessage(tor, at, ['msgsndr-booking-complete', { calendarId: 'another' }]), null);
});
t('other messages are ignored', () => { for (const m of [null, 'x', {}, [], ['highlevel.setHeight', { height: 5 }], ['modify-parent-url', 'x']]) assert.equal(readMessage(tor, at, m), null); });
t('the booked time is read, and only with its time zone', () => {
  for (const k of ['startTime', 'start_time', 'selectedSlot', 'selected_slot']) assert.equal(readMessage(tor, at, sent({ [k]: '2026-12-29T09:30:00-05:00' })).start.toISOString(), '2026-12-29T14:30:00.000Z');
  for (const a of [undefined, {}, { startTime: '2026-12-29 09:30' }, { startTime: '2026-12-29T09:30:00' }, { startTime: 5 }, []]) assert.equal(readMessage(tor, at, sent(a)).start, null);
  assert.deepEqual(readMessage(tor, at, ['set-sticky-contacts', '_ud', '{bad']), { sent: true, start: null });
});
t('a time counts only when it was free at that clinic', () => {
  const free = { '2026-12-29': ['09:00', '09:30'] }, s = (x) => new Date(x);
  assert.deepEqual(slotOf('toronto', s('2026-12-29T14:30:00Z'), free), { date: '2026-12-29', time: '09:30' });
  assert.equal(slotOf('vancouver', s('2026-12-29T14:30:00Z'), free), null, 'half past six in Vancouver');
  assert.equal(slotOf('toronto', s('2026-12-29T15:30:00Z'), free), null); assert.equal(slotOf('toronto', null, free), null); assert.equal(slotOf('toronto', s('2026-12-29T14:30:00Z'), undefined), null);
});
t('both clinics take the deposit in their own calendar', () => { assert.ok(clinics.every((c) => c.paysOnline === true)); });
console.log(`${n} tests ok`);
