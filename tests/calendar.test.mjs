// Tests for reading the clinic's free times (scripts/app/calendar.js), with made-up calendar answers; nothing is fetched. Run: node tests/calendar.test.mjs
import assert from 'node:assert/strict';
import { freeTimes, readTimes } from '../src/scripts/app/calendar.js';

let n = 0; const t = async (name, fn) => { await fn(); n++; console.log(`ok  ${name}`); };
const answer = (body, status = 200) => async () => ({ ok: status < 300, status, json: async () => body });

await t('free times become days and HH:MM times in the clinic\'s own time', () => {
  const r = readTimes({ '2027-01-05': { slots: ['2027-01-05T17:30:00-05:00', '2027-01-05T17:00:00-05:00', '2027-01-05T17:00:00-05:00'] }, '2027-01-06': { slots: ['2027-01-06T09:00:00-05:00'] }, traceId: 'x' }, '2027-01-05', '2027-01-06');
  assert.equal(r.ok, true);
  assert.deepEqual([...r.times], [['2027-01-05', ['17:00', '17:30']], ['2027-01-06', ['09:00']]], 'sorted, each time once');
});
await t('days outside the ones asked for are dropped', () => {
  const r = readTimes({ '2027-01-04': { slots: ['2027-01-04T10:00:00-05:00'] }, '2027-01-05': { slots: ['2027-01-05T10:00:00-05:00'] } }, '2027-01-05', '2027-01-31');
  assert.deepEqual([...r.times.keys()], ['2027-01-05']);
});
await t('a calendar with nothing free is not a failure', () => {
  const r = readTimes({ traceId: 'abc' }, '2027-01-05', '2027-01-31');
  assert.equal(r.ok, true); assert.equal(r.times.size, 0);
});
await t('an answer that is not understood is a failure, never made-up times', () => {
  for (const bad of [null, 'nope', [], {}, { message: 'Date range cannot be more than 31 days', statusCode: 400 }]) assert.equal(readTimes(bad, '2027-01-05', '2027-01-31').ok, false);
  const odd = readTimes({ '2027-01-05': { slots: ['soon', 42, '2027-01-05T25:00:00-05:00', '2027-01-05T10:00:00-05:00'] } }, '2027-01-05', '2027-01-05');
  assert.deepEqual([...odd.times], [['2027-01-05', ['10:00']]], 'odd slots are skipped');
});
await t('six weeks are asked for in parts of 31 days or less, in the clinic\'s time zone', async () => {
  const asked = [];
  const r = await freeTimes('vancouver', '2027-01-01', '2027-02-11', { fetcher: async (url) => { asked.push(new URL(url)); return { ok: true, json: async () => ({ traceId: 'x' }) }; } });
  assert.equal(r.ok, true); assert.equal(asked.length, 2);
  for (const u of asked) {
    assert.match(u.pathname, /^\/calendars\/E4z0wk4HZkWO56nrSTNP\/free-slots$/);
    assert.equal(u.searchParams.get('timezone'), 'America/Vancouver');
    const days = (+u.searchParams.get('endDate') - +u.searchParams.get('startDate')) / 86400000; assert.ok(days <= 31, `${days} days`);
  }
});
await t('the parts are put together', async () => {
  const r = await freeTimes('toronto', '2027-01-01', '2027-02-11', { fetcher: async (url) => {
    const start = new Date(+new URL(url).searchParams.get('startDate') + 86400000).toISOString().slice(0, 10);
    return { ok: true, json: async () => ({ [start]: { slots: [`${start}T12:00:00-05:00`] } }) };
  } });
  assert.deepEqual([...r.times.keys()], ['2027-01-01', '2027-01-29']);
});
await t('a failed or refused request is a failure', async () => {
  assert.equal((await freeTimes('toronto', '2027-01-01', '2027-01-10', { fetcher: answer({ statusCode: 404 }, 404) })).ok, false);
  assert.equal((await freeTimes('toronto', '2027-01-01', '2027-01-10', { fetcher: async () => { throw new TypeError('offline'); } })).ok, false);
  assert.equal((await freeTimes('toronto', '2027-01-01', '2027-02-11', { fetcher: async (url) => (url.includes('startDate=1801094400000') ? { ok: false, json: async () => ({}) } : { ok: true, json: async () => ({ traceId: 'x' }) }) })).ok, false, 'one part failing fails the lot');
  assert.equal((await freeTimes('nowhere', '2027-01-01', '2027-01-10', { fetcher: answer({}) })).ok, false);
  assert.equal((await freeTimes('toronto', '2027-1-1', '2027-01-10', { fetcher: answer({}) })).ok, false);
  assert.equal((await freeTimes('toronto', '2027-01-10', '2027-01-01', { fetcher: answer({}) })).ok, false);
});
await t('a calendar that never answers is given up on', async () => {
  const r = await freeTimes('toronto', '2027-01-01', '2027-01-10', { timeoutMs: 50, fetcher: (url, { signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('aborted')))) });
  assert.equal(r.ok, false);
});
console.log(`\n${n} groups passed`);
