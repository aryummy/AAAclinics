// The parts of notify-visit that need no network, kept in plain JavaScript so the tests can run them in Node too (tests/push.test.mjs).

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const text64 = (s) => b64url(new TextEncoder().encode(s));

// What the phone shows: what happened to the appointment, and its day, time and city. It can be read on a locked screen, so it never says what the
// visit is for or whose it is. what: 'booked', 'changed' or 'cancelled', from the staff page, or 'confirmed' for a visit
// booked by phone or on the website whose scan has not been sent. visit: the booking as the database has it now
// ({ booking_clinic, booking_date, booking_time }, empty when there is none), or null when it could not be read. The database wins over `what`,
// so a message never names a time that is no longer booked.
export const TITLE = 'AAA Clinics';
const CITY = { toronto: 'Toronto', vancouver: 'Vancouver' };
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function when(visit) {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(visit?.booking_date || ''), t = /^(\d{2}):(\d{2})$/.exec(visit?.booking_time || '');
  if (!d || !t) return '';
  const day = new Date(Date.UTC(+d[1], +d[2] - 1, +d[3])), h = +t[1], city = CITY[visit.booking_clinic];
  return `${DAYS[day.getUTCDay()]}, ${MONTHS[day.getUTCMonth()]} ${day.getUTCDate()} at ${h % 12 || 12}:${t[2]} ${h < 12 ? 'a.m.' : 'p.m.'}${city ? ` in ${city}` : ''}`;
}
export function words(what, visit) {
  const at = when(visit);
  if (at && what === 'confirmed') return `Your booking for ${at} is confirmed. Please send your scan.`;
  if (at) return what === 'changed' ? `Your appointment was changed to ${at}.` : `Your appointment was booked for ${at}.`;
  if (visit && !visit.booking_date) return 'Your appointment was cancelled by the clinic. Open the app to book a new time.';
  return 'Your appointment was updated. Open the app to see it.';
}

// The signed pass Apple asks for with every notification (ES256). Apple takes one for up to an hour and wants it reused for at least 20 minutes.
// pem is the text of the .p8 file Apple gave, with or without its header lines.
export async function pass({ team, keyId, pem, now = Math.floor(Date.now() / 1000) }) {
  const der = Uint8Array.from(atob(String(pem).replace(/-----[^-]+-----/g, '').replace(/\\n/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const signed = `${text64(JSON.stringify({ alg: 'ES256', kid: keyId }))}.${text64(JSON.stringify({ iss: team, iat: now }))}`;
  return `${signed}.${b64url(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(signed)))}`;
}

// Which key a phone needs. Apple's newer keys work for only one kind: the App Store and TestFlight app, or test copies put on a phone from Xcode.
// The test key is optional: without it the main key is tried for both (Apple's older keys, and any made for both kinds, do both).
export function keyFor(sandbox, env) {
  const main = { keyId: (env.APNS_KEY_ID || '').trim(), pem: (env.APNS_PRIVATE_KEY || '').trim() }, test = { keyId: (env.APNS_TEST_KEY_ID || '').trim(), pem: (env.APNS_TEST_PRIVATE_KEY || '').trim() };
  const pick = sandbox && test.keyId && test.pem ? test : main;
  return pick.keyId && pick.pem ? pick : null;
}

// One notification, ready for fetch(). A newer one about the same visit takes the place of the last one on the phone, and Apple stops trying after two days.
export function message(device, id, token, body, now = Math.floor(Date.now() / 1000)) {
  return {
    url: `https://${device.sandbox ? 'api.sandbox.push.apple.com' : 'api.push.apple.com'}/3/device/${device.token}`,
    init: {
      method: 'POST',
      headers: { authorization: `bearer ${token}`, 'apns-topic': device.app, 'apns-push-type': 'alert', 'apns-priority': '10', 'apns-expiration': String(now + 172800), 'apns-collapse-id': `visit-${id}`, 'content-type': 'application/json' },
      body: JSON.stringify({ aps: { alert: { title: TITLE, body }, sound: 'default' }, open: 'book' }),
    },
  };
}

// Apple's answer for one phone: 'sent', 'gone' (the address will never work again, so it is dropped) or 'failed'.
export const outcome = (status, reason) => (status === 200 ? 'sent' : status === 410 || reason === 'BadDeviceToken' || reason === 'DeviceTokenNotForTopic' ? 'gone' : 'failed');

// What the staff page is told: sent when at least one phone took it.
export function summary(results) {
  if (results.includes('sent')) return { sent: true };
  return { sent: false, reason: results.includes('failed') ? 'failed' : 'no-device' };
}

export const isId = (v) => typeof v === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
