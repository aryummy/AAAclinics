// A stand-in for the clinic's online storage, for trying the app with invented people. It runs on this computer only and forgets everything when it stops.
//   node tests/standin.mjs                                             listens on http://localhost:54399
//   PUBLIC_LVL_URL=http://localhost:54399 npx astro dev --port 4399    the app, pointed at it
// It answers the same requests as the real service and keeps the same main rules (who may see what, no change after sending), so the screens can be tested.
// It is not the proof that the real rules hold: that is supabase/tests/rules.sql, which runs on the real database.
// Codes when making an account (as Supabase with Confirm email / Confirm phone on): CODES=1 node tests/standin.mjs; PHONE=1 also offers phone
// accounts. GET /test/codes shows the codes that would have been sent, by email or number, so a test can type them.
// POST /test/staff {email} or {phone} puts an account on the staff list (staff powers still need the app code: aal2), /test/fail {on:true} refuses every request as if the connection were down, /test/state shows what is held.
import { words } from '../supabase/functions/notify-visit/push.js';
import { matchVisit } from '../supabase/functions/calendar-visit/highlevel.js';
import { fakeHighLevel } from './fake-highlevel.mjs';
import { createServer } from 'node:http';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { clinicNow } from '../src/scripts/app/patient-flow.js';
const CODES = process.env.CODES === '1', PHONE = process.env.PHONE === '1', sent = new Map(); // to -> the latest code
const PORT = Number(process.env.PORT) || 54399, users = new Map(), tokens = new Map(), aals = new Map(), staff = new Set(), checkins = new Map(), reviews = new Map(), files = new Map(), devices = new Map(), notices = []; let down = false, pushSays = '', hlSays = '';
const waiting = new Map(); // confirmed_visits: patient id -> row
let owner = null; const staffLog = []; // private.owner and private.staff_log (migrations/20261229000001_lvl_owner.sql); POST /test/owner {email} names the owner
const hl = fakeHighLevel(), held = new Map(); // a made-up HighLevel account; /test/highlevel {answer} makes the calendar function say something else, {close: 'YYYY-MM-DDTHH:MM', clinic} takes a time there
// The packages are made up here: the real ones, with the clinic's prices, are only in the database.
const PACKAGES = [1, 2, 3, 4].map((level) => ({ level, pkg: ['', 'Essence', 'Signature', 'Couture', 'Bespoke'][level], name: 'Test package', sessions: 'Over a few months', price: level < 4 ? `$${level},000` : '', value: level < 4 ? `$${level + 1},000` : '', includes: level < 4 ? ['Test item one', 'Test item two'] : [] }));
const now = () => new Date().toISOString(), b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const body = async (req) => { const c = []; for await (const x of req) c.push(x); return Buffer.concat(c); };
const factorOut = (f) => ({ id: f.id, factor_type: 'totp', status: f.status, friendly_name: f.friendly_name, created_at: f.created_at, updated_at: f.created_at });
const userOut = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email || '', phone: u.phone || '', user_metadata: {}, app_metadata: {}, identities: [{ id: u.id }], factors: (u.factors || []).map(factorOut), created_at: u.created_at });
// A sign-in is aal1 after the password and aal2 after an authenticator code, as in Supabase Auth; staff powers need aal2 (migrations/20261220000005_lvl_staff_two_step.sql).
const grant = (u, aal = 'aal1') => { const exp = Math.floor(Date.now() / 1000) + 3600, access_token = `${b64({ alg: 'none' })}.${b64({ sub: u.id, role: 'authenticated', aal, amr: [{ method: aal === 'aal2' ? 'totp' : 'password', timestamp: exp - 3600 }], exp, n: randomUUID() })}.c2ln`, refresh_token = randomUUID(); for (const t of [access_token, refresh_token]) { tokens.set(t, u.id); aals.set(t, aal); } return { access_token, refresh_token, token_type: 'bearer', expires_in: 3600, expires_at: exp, user: userOut(u) }; };
// The real 6-digit codes an authenticator app shows (RFC 6238: SHA-1, 30 seconds), so a test can type the code for the key on the screen.
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const fromB32 = (s) => { let bits = ''; for (const c of s.replace(/=+$/, '').toUpperCase()) bits += B32.indexOf(c).toString(2).padStart(5, '0'); return Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2))); };
const totp = (secret, at = Date.now()) => { const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(Math.floor(at / 30000))); const h = createHmac('sha1', fromB32(secret)).update(msg).digest(), o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); };
const rowOf = (c, wide) => ({ ...c, status: c.booking_date ? 'booked' : c.reviewed_at ? 'reviewed' : 'new', ...(wide ? { profiles: users.get(c.patient_id)?.profile, reviews: reviews.get(c.id) || null, visit_calendar: held.get(c.id) || null } : {}) });
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), p = url.pathname, q = url.searchParams, raw = await body(req);
  const send = (code, data) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(data === undefined ? '' : JSON.stringify(data)); };
  res.setHeader('access-control-allow-origin', '*'); res.setHeader('access-control-allow-headers', '*, authorization, apikey, content-type, x-client-info, x-supabase-api-version, prefer, accept-profile, content-profile, x-upsert, cache-control, x-retry-count'); res.setHeader('access-control-allow-methods', '*');
  if (req.method === 'OPTIONS') return send(200);
  let j = {}; try { if (/json/.test(req.headers['content-type'] || '')) j = JSON.parse(raw.toString() || '{}'); } catch {}
  if (p === '/test/staff') { const u = [...users.values()].find((x) => (j.email && x.email === j.email) || (j.phone && x.phone === j.phone)); if (u) staff.add(u.id); return send(u ? 200 : 404, {}); }
  if (p === '/test/owner') { const u = [...users.values()].find((x) => j.email && x.email === j.email); if (u) { owner = u.id; staff.add(u.id); } return send(u ? 200 : 404, {}); }
  if (p === '/test/fail') { down = !!j.on; return send(200, {}); }
  if (p === '/test/push') { pushSays = j.answer || ''; return send(200, {}); }
  if (p === '/test/highlevel') { if ('answer' in j) hlSays = j.answer; if (j.close) hl.closed.add(`${j.calendar} ${j.close}`); return send(200, { events: hl.events, contacts: hl.contacts }); }
  if (p === '/test/codes') return send(200, Object.fromEntries(sent));
  if (p === '/auth/v1/settings') return send(200, { external: { email: true, phone: PHONE }, disable_signup: false, mailer_autoconfirm: !CODES, phone_autoconfirm: !CODES });
  if (p === '/test/state') return send(200, { users: users.size, checkins: [...checkins.values()].map((c) => rowOf(c)), reviews: [...reviews.values()], files: [...files].map(([k, v]) => [k, v.length]), devices: [...devices].map(([token, d]) => ({ token, ...d })), notices });
  if (down) return req.socket.destroy();
  const tok = (req.headers.authorization || '').replace('Bearer ', ''), uid = tokens.get(tok), me = users.get(uid), aal = aals.get(tok), onList = staff.has(uid), isStaff = onList && aal === 'aal2', isOwner = !!me && owner === uid && aal === 'aal2' && me.confirmed;
  // Signing up: with CODES on, the account waits for its code (no sign-in yet), as in Supabase. A second sign-up with a taken email gets back a user
  // with no identities and no code (Supabase does this so nobody can learn which emails have accounts); a taken number is refused.
  const code6 = (to) => { const c = String(100000 + (randomBytes(4).readUInt32BE() % 900000)); sent.set(to, c); return c; };
  const byKey = (j) => [...users.values()].find((u) => (j.email && u.email === j.email) || (j.phone && u.phone === j.phone));
  if (p === '/auth/v1/signup') {
    if (j.phone && !PHONE) return send(400, { code: 'phone_provider_disabled', error_code: 'phone_provider_disabled', msg: 'Phone signups are disabled' });
    const old = byKey(j);
    if (old && (old.confirmed || !CODES)) {
      if (j.phone) return send(422, { code: 'phone_exists', error_code: 'phone_exists', msg: 'Phone number already registered' });
      return CODES ? send(200, { id: randomUUID(), aud: 'authenticated', email: j.email, identities: [] }) : send(422, { code: 'user_already_exists', error_code: 'user_already_exists', msg: 'User already registered' });
    }
    if (old) users.delete(old.id);
    const id = randomUUID(), m = j.data || {}, t = now(), u = { id, email: j.email || '', phone: j.phone || '', confirmed: !CODES, secret: j.password, created_at: t, profile: { id, name: m.name || '', email: j.email || '', phone: m.phone || '', clinic: m.clinic || '', consent_at: m.consent ? t : null, created_at: t, updated_at: t } };
    users.set(id, u);
    if (!CODES) return send(200, grant(u));
    code6(j.email || j.phone); return send(200, { ...userOut(u), identities: [{ id, provider: j.phone ? 'phone' : 'email' }] });
  }
  if (p === '/auth/v1/verify') {
    const to = j.email || j.phone, u = byKey(j);
    if (!u || !sent.has(to) || sent.get(to) !== String(j.token)) return send(403, { code: 'otp_expired', error_code: 'otp_expired', msg: 'Token has expired or is invalid' });
    sent.delete(to); u.confirmed = true; return send(200, { ...grant(u), user: userOut(u) });
  }
  // Forgot password: a code to the email when it has an account (the answer is the same either way), checked by /verify with type recovery.
  if (p === '/auth/v1/recover') { const u = byKey(j); if (u) code6(j.email); return send(200, {}); }
  if (p === '/auth/v1/resend') {
    const to = j.email || j.phone, u = byKey(j);
    if (u && !u.confirmed) code6(to);
    return send(200, {});
  }
  if (p === '/auth/v1/token') {
    const refresh = q.get('grant_type') === 'refresh_token', u = refresh ? users.get(tokens.get(j.refresh_token)) : [...users.values()].find((x) => ((j.email && x.email === j.email) || (j.phone && x.phone === j.phone)) && x.secret === j.password);
    if (u && !refresh && !u.confirmed) return send(400, { code: u.phone && !u.email ? 'phone_not_confirmed' : 'email_not_confirmed', error_code: u.phone && !u.email ? 'phone_not_confirmed' : 'email_not_confirmed', msg: 'Not confirmed' });
    return u ? send(200, grant(u, refresh ? aals.get(j.refresh_token) : 'aal1')) : send(400, { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
  }
  if (p === '/auth/v1/logout') return send(204);
  if (p.startsWith('/storage/v1/object/sign/') && req.method === 'GET') { const f = files.get(decodeURIComponent(p.split('/checkin-photos/')[1])); if (!f) return send(404, {}); res.writeHead(200, { 'content-type': 'image/jpeg' }); return res.end(f); }
  if (!me) return send(401, { code: '42501', message: 'permission denied' });
  if (p === '/auth/v1/user' && req.method === 'PUT' && j.password) {
    if ((me.factors || []).some((x) => x.status === 'verified') && aal !== 'aal2') return send(403, { code: 'insufficient_aal', error_code: 'insufficient_aal', msg: 'AAL2 session is required to update email or password when MFA is enabled.' }); // as Supabase Auth is believed to do
    if (j.password === me.secret) return send(422, { code: 'same_password', error_code: 'same_password', msg: 'New password should be different from the old password.' });
    me.secret = j.password; return send(200, userOut(me));
  }
  if (p === '/auth/v1/user') return send(200, userOut(me));
  // Authenticator app (TOTP): add one (a second needs aal2), drop one, then challenge and verify a code, which turns the sign-in into aal2.
  const fm = /^\/auth\/v1\/factors(?:\/([^/]+))?(?:\/(challenge|verify))?$/.exec(p);
  if (fm) {
    me.factors ||= []; const f = fm[1] && me.factors.find((x) => x.id === fm[1]);
    if (!fm[1] && req.method === 'POST') {
      if (me.factors.some((x) => x.status === 'verified') && aal !== 'aal2') return send(422, { code: 'mfa_verified_factor_exists', error_code: 'mfa_verified_factor_exists', msg: 'A verified factor already exists' });
      if (me.factors.some((x) => x.friendly_name === j.friendly_name)) return send(422, { code: 'mfa_factor_name_conflict', error_code: 'mfa_factor_name_conflict', msg: 'Name taken' });
      const secret = [...randomBytes(20)].map((b) => B32[b & 31]).join(''), uri = `otpauth://totp/${encodeURIComponent(j.issuer)}:${encodeURIComponent(me.email)}?secret=${secret}&issuer=${encodeURIComponent(j.issuer)}`;
      const nf = { id: randomUUID(), status: 'unverified', friendly_name: j.friendly_name, secret, created_at: now() }; me.factors.push(nf);
      return send(200, { id: nf.id, type: 'totp', friendly_name: nf.friendly_name, totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#fff"/><path d="M1 1h2v2H1zM5 1h2v2H5zM1 5h2v2H1zM4 4h1v1H4z" fill="#000"/></svg>', secret, uri } });
    }
    if (!f) return send(404, { code: 'mfa_factor_not_found', error_code: 'mfa_factor_not_found', msg: 'Factor not found' });
    if (!fm[2] && req.method === 'DELETE') { if (f.status === 'verified' && aal !== 'aal2') return send(403, { code: 'insufficient_aal', error_code: 'insufficient_aal', msg: 'AAL2 required' }); me.factors = me.factors.filter((x) => x !== f); return send(200, { id: f.id }); }
    if (fm[2] === 'challenge') { f.challenge = randomUUID(); return send(200, { id: f.challenge, type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 }); }
    if (fm[2] === 'verify') {
      if (!f.challenge || j.challenge_id !== f.challenge) return send(422, { code: 'mfa_challenge_expired', error_code: 'mfa_challenge_expired', msg: 'Challenge expired' });
      f.challenge = null;
      if (![-1, 0, 1].some((k) => totp(f.secret, Date.now() + k * 30000) === String(j.code))) return send(422, { code: 'mfa_verification_failed', error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' });
      f.status = 'verified'; return send(200, grant(me, 'aal2'));
    }
  }
  const one = /vnd\.pgrst\.object/.test(req.headers.accept || ''), eq = (k) => q.get(k)?.replace(/^eq\./, '');
  const out = (rows) => (one ? (rows.length ? send(200, rows[0]) : send(406, { code: 'PGRST116', message: 'no rows', details: 'The result contains 0 rows' })) : send(200, rows));
  if (p === '/rest/v1/profiles') { const u = users.get(eq('id')); if (req.method === 'PATCH') { if (u !== me) return out([]); Object.assign(me.profile, { name: j.name, phone: j.phone, clinic: j.clinic, updated_at: now() }); } return out(u && (u === me || isStaff) ? [u.profile] : []); }
  if (p === '/rest/v1/staff') return out(onList && eq('user_id') === uid ? [{ user_id: uid }] : []);
  if (p === '/rest/v1/confirmed_visits') return out([...waiting.values()].filter((v) => (v.patient_id === uid || isStaff) && (!q.has('patient_id') || v.patient_id === eq('patient_id'))).map((v) => ({ ...v, profiles: users.get(v.patient_id)?.profile })));
  if (p === '/rest/v1/plan_packages') return out(isStaff ? PACKAGES : []);
  if (p === '/rest/v1/checkins') {
    if (req.method === 'POST') { if (checkins.has(j.id)) return send(409, { code: '23505', message: 'duplicate key' }); const t = now(), c = { ...j, patient_id: uid, created_at: t, updated_at: t, reviewed_at: null, shared_level: null, shared_plan: null, booking_clinic: null, booking_date: null, booking_time: null, booking_by: null }, v = waiting.get(uid); if (v && v.day >= clinicNow(v.clinic).slice(0, 10) && ![...checkins.values()].some((x) => x.booking_clinic === v.clinic && x.booking_date === v.day && x.booking_time === v.at)) { Object.assign(c, { booking_clinic: v.clinic, booking_date: v.day, booking_time: v.at, booking_by: 'clinic' }); waiting.delete(uid); held.set(c.id, { event_id: null, clinic: v.clinic, day: v.day, at: v.at, online: v.deposit }); } checkins.set(c.id, c); return out([rowOf(c)]); }
    if (req.method === 'DELETE') { if (isStaff) checkins.delete(eq('id')); return send(204); }
    return out([...checkins.values()].filter((c) => (c.patient_id === uid || isStaff) && (!q.has('id') || c.id === eq('id')) && (!q.has('patient_id') || c.patient_id === eq('patient_id'))).reverse().map((c) => rowOf(c, /profiles/.test(q.get('select')))));
  }
  // The real function's own steps, on the made-up HighLevel account.
  if (p === '/functions/v1/calendar-visit') {
    const c = checkins.get(j.id); if (!isStaff || !c) return send(403, { state: 'not-staff' }); if (hlSays) return send(200, { state: hlSays });
    const h = held.get(c.id), who = users.get(c.patient_id).profile, r = await matchVisit({ visit: c.booking_date ? { clinic: c.booking_clinic, date: c.booking_date, time: c.booking_time, by: c.booking_by } : null, held: h ? { event: h.event_id, clinic: h.clinic, date: h.day, time: h.at } : null, patient: who, env: hl.env, fetcher: hl.fetch, log: (...a) => console.error('highlevel', ...a) });
    if (r.held === null) held.delete(c.id); else if (r.held) held.set(c.id, { online: h?.online || false, event_id: r.held.event, clinic: r.held.clinic, day: r.held.date, at: r.held.time });
    return send(200, { state: r.state });
  }
  // The real one asks Apple (supabase/functions/notify-visit). Here it only notes who would have been told; /test/push {answer} makes it say something else.
  if (p === '/functions/v1/notify-visit') {
    if (!j.id && j.patient && isStaff) { const v = waiting.get(j.patient), to = [...devices].filter(([, d]) => d.user === j.patient).map(([token]) => token); if (to.length) notices.push({ patient: j.patient, to, what: j.what, text: words(j.what, v ? { booking_clinic: v.clinic, booking_date: v.day, booking_time: v.at } : {}) }); return send(200, to.length ? { sent: true } : { sent: false, reason: pushSays || 'no-device' }); }
    const c = checkins.get(j.id); if (!isStaff || !c) return send(403, { sent: false, reason: 'not-staff' });
    if (pushSays) return send(200, { sent: false, reason: pushSays });
    const to = [...devices].filter(([, d]) => d.user === c.patient_id).map(([token]) => token); if (to.length) notices.push({ id: j.id, to, booked: !!c.booking_date, what: j.what, text: words(j.what, c) });
    return send(200, to.length ? { sent: true } : { sent: false, reason: 'no-device' });
  }
  if (p.startsWith('/rest/v1/rpc/')) {
    const fn = p.split('/').pop(), c = checkins.get(j.p_id);
    if (fn === 'give_my_consent') { if (!me) return send(401, { code: '42501', message: 'not signed in' }); me.profile.consent_at ||= now(); return send(200, me.profile.consent_at); }
    if (fn === 'taken_slots') return send(200, [...checkins.values()].filter((x) => x.booking_clinic === j.p_clinic && x.booking_date >= j.p_from && x.booking_date <= j.p_to).map((x) => ({ day: x.booking_date, at: x.booking_time })));
    if (fn === 'book_my_visit') {
      if (!c || c.patient_id !== uid) return send(400, { code: 'P0002', message: 'no such check-in' });
      if (!j.p_date) Object.assign(c, { booking_clinic: null, booking_date: null, booking_time: null, booking_by: null });
      else {
        const today = clinicNow(j.p_clinic).slice(0, 10); // the clinic's own day, as in the database
        if (!['toronto', 'vancouver'].includes(j.p_clinic) || j.p_date < today || !(/^([01]\d|2[0-3]):(00|15|30|45)$/.test(j.p_time || '') && j.p_time >= '06:00' && j.p_time <= '21:45')) return send(400, { code: 'LV001', message: 'that time cannot be booked' });
        if ([...checkins.values()].some((x) => x.id !== c.id && x.booking_clinic === j.p_clinic && x.booking_date === j.p_date && x.booking_time === j.p_time)) return send(400, { code: 'LV002', message: 'that time was just taken' });
        Object.assign(c, { booking_clinic: j.p_clinic, booking_date: j.p_date, booking_time: j.p_time, booking_by: 'patient' });
      }
      c.updated_at = now(); return send(204);
    }
    if (fn === 'delete_my_account') { for (const [id, x] of checkins) if (x.patient_id === uid) checkins.delete(id); if ([...files.keys()].some((k) => k.startsWith(`${uid}/`))) return send(400, { code: 'P0003', message: 'photos first' }); users.delete(uid); staff.delete(uid); return send(204); }
    if (fn === 'save_my_device') { if (!me || !/^[0-9a-f]{32,400}$/.test(j.p_token || '')) return send(400, { code: '23514', message: 'bad device' }); devices.set(j.p_token, { user: uid, app: j.p_app, sandbox: j.p_sandbox }); return send(204); }
    if (fn === 'forget_my_device') { if (devices.get(j.p_token)?.user === uid) devices.delete(j.p_token); return send(204); }
    // The owner decides who is staff: am_owner, staff_people, set_staff, staff_changes.
    if (fn === 'am_owner') return send(200, isOwner);
    if (['staff_people', 'set_staff', 'staff_changes'].includes(fn) && !isOwner) return send(403, { code: '42501', message: 'not allowed' });
    if (fn === 'staff_people') {
      const s = String(j.p_q || '').trim().toLowerCase(), n = s.replace(/\D/g, ''), row = (u, on) => ({ id: u.id, name: u.profile.name, email: u.email, phone: u.profile.phone || u.phone, staff: on, owner: u.id === owner, two_step: (u.factors || []).some((x) => x.status === 'verified'), added_at: on ? u.created_at : null });
      const others = s.length < 2 ? [] : [...users.values()].filter((u) => !staff.has(u.id) && u.confirmed && (u.profile.name.toLowerCase().includes(s) || u.email.toLowerCase().includes(s) || (n.length >= 4 && !/[a-z]/.test(s) && (u.profile.phone || u.phone).replace(/\D/g, '').includes(n)))).slice(0, 8);
      return send(200, [...[...staff].map((id) => users.get(id)).filter(Boolean).map((u) => row(u, true)), ...others.map((u) => row(u, false))]);
    }
    if (fn === 'set_staff') {
      const u = users.get(j.p_user); if (!j.p_user || typeof j.p_on !== 'boolean') return send(400, { code: '22023', message: 'who, and on or off' });
      if (!u) return send(404, { code: 'P0002', message: 'no such account' });
      if (j.p_on && !u.confirmed) return send(400, { code: '22023', message: 'account not confirmed' });
      if (!j.p_on && u.id === owner) return send(403, { code: '42501', message: 'the owner stays' });
      const changed = j.p_on ? !staff.has(u.id) : staff.has(u.id); if (j.p_on) staff.add(u.id); else staff.delete(u.id);
      if (changed) staffLog.push({ at: now(), action: j.p_on ? 'added' : 'removed', name: u.profile.name, contact: u.email || u.phone, actor: uid });
      return send(200, changed);
    }
    if (fn === 'staff_changes') return send(200, staffLog.slice(-30).reverse().map(({ at, action, name, contact }) => ({ at, action, name, contact })));
    if (fn === 'find_patients') { if (!isStaff) return send(403, { code: '42501', message: 'not allowed' }); const s = String(j.p_q || '').trim().toLowerCase(), n = s.replace(/\D/g, ''); return send(200, s.length < 2 ? [] : [...users.values()].filter((u) => !staff.has(u.id)).map((u) => u.profile).filter((x) => x.name.toLowerCase().includes(s) || x.email.toLowerCase().includes(s) || (n.length >= 4 && !/[a-z]/.test(s) && x.phone.replace(/\D/g, '').includes(n))).slice(0, 8).map(({ id, name, email, phone }) => ({ id, name, email, phone }))); }
    if (fn === 'confirm_visit') {
      if (!isStaff) return send(403, { code: '42501', message: 'not allowed' }); if (!j.p_date) { waiting.delete(j.p_patient); return send(204); }
      if (j.p_date < clinicNow(j.p_clinic).slice(0, 10)) return send(400, { code: 'LV001', message: 'that time cannot be booked' });
      if ([...checkins.values()].some((x) => x.patient_id === j.p_patient && x.booking_date >= clinicNow(x.booking_clinic).slice(0, 10))) return send(400, { code: 'LV003', message: 'this patient already has a visit' });
      if ([...checkins.values()].some((x) => x.booking_clinic === j.p_clinic && x.booking_date === j.p_date && x.booking_time === j.p_time) || [...waiting.values()].some((v) => v.patient_id !== j.p_patient && v.clinic === j.p_clinic && v.day === j.p_date && v.at === j.p_time)) return send(400, { code: 'LV002', message: 'that time was just taken' });
      waiting.set(j.p_patient, { patient_id: j.p_patient, clinic: j.p_clinic, day: j.p_date, at: j.p_time, deposit: !!j.p_deposit, updated_at: now() }); return send(204);
    }
    if (!isStaff || !c) return send(403, { code: '42501', message: 'row-level security' });
    if (fn === 'save_review') { reviews.set(c.id, { checkin_id: c.id, grades: j.p_grades, flags: j.p_flags, level: j.p_level, notes: j.p_notes, assessed_by: j.p_by, share: j.p_share, plan: j.p_plan || {} }); Object.assign(c, { reviewed_at: now(), shared_level: j.p_share ? j.p_level : null, shared_plan: j.p_share ? j.p_doc : null }); }
    else if (j.p_date && [...checkins.values()].some((x) => x.id !== c.id && x.booking_clinic === j.p_clinic && x.booking_date === j.p_date && x.booking_time === j.p_time)) return send(400, { code: 'LV002', message: 'that time was just taken' });
    else { if (c.booking_by === 'patient' && c.booking_date) held.set(c.id, { event_id: null, clinic: c.booking_clinic, day: c.booking_date, at: c.booking_time, online: true });
      Object.assign(c, { booking_clinic: j.p_clinic, booking_date: j.p_date, booking_time: j.p_time, booking_by: j.p_date ? 'clinic' : null }); }
    c.updated_at = now(); return send(204);
  }
  const may = (k) => isStaff || k.startsWith(`${uid}/`);
  if (p === '/storage/v1/object/list/checkin-photos') { const pre = `${j.prefix}/`; return send(200, [...new Set([...files.keys()].filter((k) => k.startsWith(pre) && may(k)).map((k) => k.slice(pre.length).split('/')[0]))].map((name) => ({ name }))); }
  if (p.startsWith('/storage/v1/object/sign/checkin-photos/') && req.method === 'POST') { const k = decodeURIComponent(p.split('/checkin-photos/')[1]); return files.has(k) && may(k) ? send(200, { signedURL: `/object/sign/checkin-photos/${k}?token=t` }) : send(400, { statusCode: '404', error: 'not_found', message: 'Object not found' }); }
  if (p === '/storage/v1/object/sign/checkin-photos') return send(200, j.paths.map((k) => (files.has(k) && may(k) ? { path: k, error: null, signedURL: `/object/sign/checkin-photos/${k}?token=t` } : { path: k, error: 'Either the object does not exist or you do not have access to it', signedURL: null })));
  if (p === '/storage/v1/object/checkin-photos' && req.method === 'DELETE') { for (const k of j.prefixes) if (may(k)) files.delete(k); return send(200, []); }
  if (p.startsWith('/storage/v1/object/checkin-photos/') && req.method === 'POST') {
    const k = decodeURIComponent(p.split('/checkin-photos/')[1]); if (!k.startsWith(`${uid}/`) || checkins.has(k.split('/')[1])) return send(400, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
    if (files.has(k)) return send(400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
    const a = raw.indexOf(Buffer.from([0xff, 0xd8, 0xff])), z = raw.lastIndexOf(Buffer.from([0xff, 0xd9])); if (a < 0) return send(400, { statusCode: '415', message: 'mime type not supported' });
    files.set(k, raw.subarray(a, z + 2)); return send(200, { Id: randomUUID(), Key: `checkin-photos/${k}`, path: k });
  }
  send(404, { message: `the stand-in has no ${req.method} ${p}` });
}).listen(PORT, 'localhost', () => console.log(`stand-in on http://localhost:${PORT}`));
