// The no-network parts of the notify-visit function (supabase/functions/notify-visit/push.js). node tests/push.test.mjs
// A throwaway key made here stands in for the clinic's real push key, which never leaves Supabase's secrets.
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { TITLE, isId, keyFor, message, outcome, pass, summary, when, words } from '../supabase/functions/notify-visit/push.js';
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log(`ok ${n} ${name}`); };
const { subtle } = webcrypto;
const unb64 = (s) => Buffer.from(s, 'base64url');
const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const der = Buffer.from(await subtle.exportKey('pkcs8', pair.privateKey)).toString('base64');
const pem = `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----\n`;
const id = '0b9f2c1e-1111-4222-8333-444455556666';

await t('the pass is an ES256 token with the key, the team and the time, and nothing else', async () => {
  for (const p of [pem, der, pem.replace(/\n/g, '\\n')]) {
    const [h, b, sig] = (await pass({ team: '8QJ23WPDAU', keyId: 'ABC123DEFG', pem: p, now: 1_800_000_000 })).split('.');
    assert.deepEqual(JSON.parse(unb64(h)), { alg: 'ES256', kid: 'ABC123DEFG' });
    assert.deepEqual(JSON.parse(unb64(b)), { iss: '8QJ23WPDAU', iat: 1_800_000_000 });
    assert.ok(await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, unb64(sig), new TextEncoder().encode(`${h}.${b}`)));
  }
  await assert.rejects(pass({ team: 'T', keyId: 'K', pem: 'not a key' }));
});

await t('the App Store app and a test copy go to their own Apple address, under their own app name', () => {
  const real = message({ token: 'ab12', app: 'com.aaaclinics.lvl', sandbox: false }, id, 'tok', 'Hi', 1_800_000_000), test = message({ token: 'cd34', app: 'com.aaaclinics.lvl.dev', sandbox: true }, id, 'tok', 'Hi');
  assert.equal(real.url, 'https://api.push.apple.com/3/device/ab12'); assert.equal(test.url, 'https://api.sandbox.push.apple.com/3/device/cd34');
  const h = real.init.headers;
  assert.equal(h['apns-topic'], 'com.aaaclinics.lvl'); assert.equal(test.init.headers['apns-topic'], 'com.aaaclinics.lvl.dev');
  assert.equal(h.authorization, 'bearer tok'); assert.equal(h['apns-push-type'], 'alert'); assert.equal(h['apns-expiration'], '1800172800');
  assert.ok(Buffer.byteLength(h['apns-collapse-id']) <= 64, 'Apple allows 64 bytes');
});

const visit = { booking_clinic: 'toronto', booking_date: '2026-12-24', booking_time: '10:00' }, none = { booking_clinic: null, booking_date: null, booking_time: null };
await t('it says booked, changed to a time, or cancelled by the clinic', () => {
  assert.equal(words('booked', visit), 'Your appointment was booked for Thursday, December 24 at 10:00 a.m. in Toronto.');
  assert.equal(words('changed', { booking_clinic: 'vancouver', booking_date: '2027-01-04', booking_time: '12:30' }), 'Your appointment was changed to Monday, January 4 at 12:30 p.m. in Vancouver.');
  assert.equal(words('cancelled', none), 'Your appointment was cancelled by the clinic. Open the app to book a new time.');
  assert.match(when({ ...visit, booking_time: '00:05' }), /12:05 a\.m\./); assert.match(when({ ...visit, booking_time: '17:00' }), /5:00 p\.m\./);
});
await t('a booking confirmed before the scan asks for the scan, and one taken back says cancelled', () => {
  const w = words('confirmed', visit); assert.equal(w, 'Your booking for Thursday, December 24 at 10:00 a.m. in Toronto is confirmed. Please send your scan.');
  assert.ok(!/level|LVL|face|filler|botox|Akef|consult/i.test(w)); assert.match(words('cancelled', {}), /cancelled by the clinic/); assert.match(words('confirmed', {}), /cancelled by the clinic/);
});
await t('the database wins over what the page said, and an unread booking names no time', () => {
  assert.match(words('cancelled', visit), /booked for Thursday/); assert.match(words('changed', none), /cancelled by the clinic/);
  for (const w of [undefined, 'junk', '<b>']) assert.equal(words(w, visit), words('booked', visit), 'an older staff page sends no word');
  for (const v of [null, undefined, { booking_date: 'soon', booking_time: '10:00' }]) assert.equal(words('booked', v), 'Your appointment was updated. Open the app to see it.');
});
await t('a locked phone never shows a name, level or treatment, and nothing else is sent with it', () => {
  for (const b of [words('booked', visit), words('changed', visit), words('cancelled', none)]) {
    assert.deepEqual(JSON.parse(message({ token: 'ab', app: 'a', sandbox: true }, id, 't', b).init.body), { aps: { alert: { title: TITLE, body: b }, sound: 'default' }, open: 'book' });
    assert.ok(!/level|LVL|face|filler|botox|Akef|consult/i.test(TITLE + b)); assert.ok(b.length < 110, 'fits the locked screen');
  }
});

await t('a test copy uses the test key when there is one, and the main key when there is not', () => {
  const main = { APNS_KEY_ID: 'MAIN', APNS_PRIVATE_KEY: 'm' }, both = { ...main, APNS_TEST_KEY_ID: ' TEST\n', APNS_TEST_PRIVATE_KEY: 't' };
  assert.equal(keyFor(true, both).keyId, 'TEST'); assert.equal(keyFor(false, both).keyId, 'MAIN'); assert.equal(keyFor(true, main).keyId, 'MAIN');
  assert.equal(keyFor(false, { APNS_TEST_KEY_ID: 'TEST', APNS_TEST_PRIVATE_KEY: 't' }), null, 'the test key is never used for the real app');
  assert.equal(keyFor(false, {}), null); assert.equal(keyFor(false, { APNS_KEY_ID: 'MAIN' }), null);
});

await t('a phone Apple no longer knows is dropped; a refused key or a busy service is not the phone\'s fault', () => {
  assert.equal(outcome(200, ''), 'sent');
  for (const [s, r] of [[410, 'Unregistered'], [410, 'ExpiredToken'], [400, 'BadDeviceToken'], [400, 'DeviceTokenNotForTopic']]) assert.equal(outcome(s, r), 'gone');
  for (const [s, r] of [[403, 'InvalidProviderToken'], [403, 'BadEnvironmentKeyIdInToken'], [429, 'TooManyRequests'], [500, ''], [503, 'Shutdown'], [400, 'BadTopic']]) assert.equal(outcome(s, r), 'failed');
});

await t('staff are told it was sent only when a phone took it', () => {
  assert.deepEqual(summary(['gone', 'sent', 'failed']), { sent: true });
  assert.deepEqual(summary(['failed', 'gone']), { sent: false, reason: 'failed' });
  assert.deepEqual(summary(['gone']), { sent: false, reason: 'no-device' });
});

await t('only a real check-in id is accepted', () => { assert.ok(isId(id)); for (const bad of [null, 5, '', 'x', `${id}'`, `${id}\n`]) assert.ok(!isId(bad)); });
console.log(`${n} passed`);
