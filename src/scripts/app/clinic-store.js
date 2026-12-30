// THE CLINIC SIDE'S STORAGE: staff sign-in, every check-in with its photos, the review and the booking (live.js, supabase/migrations/).
// A person is staff when they are in the `staff` table, which nobody can write to from the app, and signed in with both steps (password, then app code). For anyone else the database answers as if there were nothing.
// The sign-in is kept for this tab only: it ends when the tab or the app is closed, because this side shows every patient.
import { checkContact, checkPassword, emailKey } from '../../data/app.js';
import { LIVE } from '../../data/live.js';
import { ask, connect, fail, photoPath, safeStorage, toRecord, toVisit, viewIds, watcher } from './live.js';

const ROW = '*, profiles(name, email, phone), reviews(*), visit_calendar(event_id, clinic, day, at, online)', NEWEST = 500;
let made = null, leaving = false, signedIn = false;
function db() {
  if (made) return made;
  made = connect('aaa-lvl-staff', safeStorage('sessionStorage'));
  made.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT' && signedIn && !leaving) { done(); setTimeout(() => emit({ type: 'signout' }), 0); } });
  return made;
}
const listeners = new Set();
const emit = (change) => { for (const fn of [...listeners]) try { fn(change); } catch (e) { console.error(e); } };
// fn({ type: 'put' | 'remove', id }) when a check-in arrived, changed or went; fn({ type: 'signout' }) when the sign-in ended by itself.
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const watch = watcher(async () => (signedIn ? ask(db().from('checkins').select('id, updated_at').order('created_at', { ascending: false }).limit(NEWEST)) : null), emit);
function done() { signedIn = false; links.clear(); watch.stop(); }

const isStaff = async (userId) => !!(await ask(db().from('staff').select('user_id').eq('user_id', userId).maybeSingle()));
// TWO STEPS. Staff sign in with their password and then a 6-digit code from an authenticator app (Supabase Auth's TOTP).
// The database only treats someone as staff in a sign-in that passed both (migrations/20261220000005_lvl_staff_two_step.sql); after the password alone it
// still says whether they are on the staff list, so this side knows to ask for the code. The first time, they add the clinic to their app (setup).
const level = async () => { const { data, error } = await db().auth.mfa.getAuthenticatorAssuranceLevel(); if (error) throw fail(error); return data; };
const appFactor = async () => { const { data, error } = await db().auth.mfa.listFactors(); if (error) throw fail(error); return data.totp[0] || null; };
const WRONG_CODE = 'That code is not right. Check the app and try the newest one.';

// True when a member of staff is signed in here with both steps. A sign-in left halfway (a reload during the code) is ended: they start again.
export async function staff() {
  const { data, error } = await db().auth.getSession().catch((e) => ({ data: null, error: e })), user = data?.session?.user;
  if (!user) { if (error && fail(error).kind === 'offline') throw fail(error); return (signedIn = false); }
  if ((await level()).currentLevel !== 'aal2') { await signOut(); return false; }
  return (signedIn = await isStaff(user.id));
}
// The password step. Resolves to { ok: false, error } with what to show, or { ok: true, next: 'code' | 'setup' } for the step that follows.
export async function signIn(email, password) {
  let res; try { res = await db().auth.signInWithPassword({ email: emailKey(email), password }); } catch (e) { throw fail(e); }
  if (/^(invalid_credentials|validation_failed)$/.test(res.error?.code || '')) return { ok: false, error: 'That email and password do not match.' };
  if (res.error?.code === 'email_not_confirmed') { const to = emailKey(email); try { await resendJoin(to); } catch {} return { ok: false, code: to }; }
  if (res.error) throw fail(res.error);
  try {
    if (!(await isStaff(res.data.user.id))) { await signOut(); return { ok: false, error: 'This account is not on the clinic\u2019s staff list.' }; }
    return { ok: true, next: (await level()).nextLevel === 'aal2' ? 'code' : 'setup' };
  } catch (e) { await signOut(); throw e; }
}
// NEW STAFF make their own account here: name, work email, password. It opens nothing by itself: the account is added to the staff list by
// the clinic (see the README), and only then does the sign-in above let it in. When Supabase asks for a code to make an account (Confirm email),
// it is sent to the email and typed on the next screen. Every outcome ends signed out, so the door is where they go next.
// Resolves to { ok: true }, { ok: false, field, error } (the first thing to fix), or { ok: false, code: email } when a code was sent: then confirmJoin.
const BAD_CODE = 'That code is not right, or it has run out. Check it, or send a new one.';
export async function join({ name, email, password } = {}) {
  const errors = { ...checkContact({ name, email }).errors, ...checkPassword(password) };
  if (!String(email ?? '').trim()) errors.email = 'Please add your work email.';
  const field = ['name', 'email', 'password'].find((k) => errors[k]);
  if (field) return { ok: false, field, error: errors[field] };
  const to = emailKey(email);
  let res; try { res = await db().auth.signUp({ email: to, password, options: { data: { name: name.trim() } } }); } catch (e) { throw fail(e); }
  const { data, error } = res, code = error?.code || '';
  if (/^(user_already_exists|email_exists)$/.test(code) || (!error && data.user && !data.session && data.user.identities?.length === 0)) return { ok: false, field: 'email', error: 'There is already an account with this email. Sign in instead.' };
  if (code === 'weak_password') return { ok: false, field: 'password', error: 'That password is too easy to guess. Try a longer one.' };
  if (/^(email_address_invalid|email_address_not_authorized|validation_failed)$/.test(code)) return { ok: false, field: 'email', error: 'This email cannot be used. Please check it, or try another one.' };
  if (code === 'over_email_send_rate_limit') return { ok: false, field: 'email', error: 'Too many codes were asked for just now. Please wait a minute and try again.' };
  if (error) throw fail(error);
  if (!data.session) return { ok: false, code: to };
  await signOut(); return { ok: true };
}
// The 6-digit code from the email. Resolves to { ok: true } (the account is made; signed out again) or { ok: false, error }.
export async function confirmJoin(to, code) {
  const token = String(code ?? '').replace(/\D/g, '');
  if (token.length < 6) return { ok: false, error: 'Please type the whole code.' };
  let res; try { res = await db().auth.verifyOtp({ email: to, token, type: 'email' }); } catch (e) { throw fail(e); }
  if (res.error?.code === 'otp_expired' || res.error?.status === 403 || res.error?.code === 'validation_failed') return { ok: false, error: BAD_CODE };
  if (res.error) throw fail(res.error);
  if (!res.data?.session) return { ok: false, error: BAD_CODE };
  await signOut(); return { ok: true };
}
// A new code for an account still waiting for one. Resolves to { ok: true } or { ok: false, error }.
export async function resendJoin(to) {
  let res; try { res = await db().auth.resend({ type: 'signup', email: to }); } catch (e) { throw fail(e); }
  if (res.error?.code === 'over_email_send_rate_limit' || res.error?.status === 429) return { ok: false, error: 'A code was sent a moment ago. Please wait a minute before asking again.' };
  if (res.error) throw fail(res.error);
  return { ok: true };
}
// FORGOT PASSWORD. A 6-digit code goes to the email (Supabase's "Reset password" email), then the new password. The emailed code alone is not enough
// for an account that has an authenticator app: that code is asked for too (checkCode), and only then does the password change (finishReset).
// The service answers the same whether or not the email has an account, so nobody can use this to learn who is staff.
const settings = () => fetch(`${LIVE.url}/auth/v1/settings`, { headers: { apikey: LIVE.key } }).then((r) => (r.ok ? r.json() : null), () => null);
export const emailReady = () => settings().then((j) => j?.mailer_autoconfirm === false);
const looksLikeEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
// Resolves to { ok: true, to } or { ok: false, error }.
export async function sendReset(email) {
  const to = emailKey(email);
  if (!to) return { ok: false, error: 'Please add your staff email.' };
  if (!looksLikeEmail(to)) return { ok: false, error: 'That email does not look right. Please check it.' };
  let res; try { res = await db().auth.resetPasswordForEmail(to); } catch (e) { throw fail(e); }
  const code = res.error?.code || '';
  if (code === 'over_email_send_rate_limit' || res.error?.status === 429) return { ok: false, error: 'A code was sent a moment ago. Please wait a minute before asking again.' };
  if (code === 'email_address_not_authorized') return { ok: false, error: 'Password reset is not working yet. Please ask the clinic.' };
  if (code === 'email_address_invalid' || code === 'validation_failed') return { ok: false, error: 'That email does not look right. Please check it.' };
  if (res.error) throw fail(res.error);
  return { ok: true, to };
}
// The emailed code and the new password. The code is used once (it signs the person in with one step), so after it pass verified: true.
// Resolves to { ok: false, field: 'code' | 'password', error, verified }, { ok: true, next: 'code' } when the authenticator code is needed first
// (then checkCode, then finishReset), or what finishReset resolves to.
export async function resetPassword(to, code, password, verified = false) {
  const weak = checkPassword(password).password;
  if (weak) return { ok: false, field: 'password', error: weak, verified };
  if (!verified) {
    const token = String(code ?? '').replace(/\D/g, '');
    if (token.length < 6) return { ok: false, field: 'code', error: 'Please type the whole code.', verified };
    let v; try { v = await db().auth.verifyOtp({ email: to, token, type: 'recovery' }); } catch (e) { throw fail(e); }
    if (v.error?.code === 'otp_expired' || v.error?.status === 403 || v.error?.code === 'validation_failed' || (!v.error && !v.data?.session)) return { ok: false, field: 'code', error: BAD_CODE, verified };
    if (v.error) throw fail(v.error);
  }
  try {
    const lv = await level();
    if (lv.nextLevel === 'aal2' && lv.currentLevel !== 'aal2') return { ok: true, next: 'code' };
  } catch (e) { await signOut(); throw e; }
  return finishReset(password);
}
// Changes the password of whoever is signed in by the reset. Resolves to { ok: false, field: 'password', error, verified: true } or
// { ok: true, next }: 'desk' (staff, both steps done), 'setup' (staff with no authenticator app yet), 'door' (not on the staff list: signed out).
export async function finishReset(password) {
  try {
    let res; try { res = await db().auth.updateUser({ password }); } catch (e) { throw fail(e); }
    const no = res.error?.code === 'same_password' ? 'That is your current password. Please choose a new one.' : res.error?.code === 'weak_password' ? 'That password is too easy to guess. Try a longer one.' : '';
    if (no) return { ok: false, field: 'password', error: no, verified: true };
    if (res.error) throw fail(res.error);
    if (!(await isStaff(res.data.user.id))) { await signOut(); return { ok: true, next: 'door' }; }
    if ((await level()).currentLevel === 'aal2') { signedIn = true; return { ok: true, next: 'desk' }; }
    signedIn = false; return { ok: true, next: 'setup' };
  } catch (e) { await signOut(); throw e; }
}
// First time only: makes a new key for the authenticator app. Resolves to { id, qr, key, link }: the picture to scan, the same key to type, and an
// otpauth:// link that opens an authenticator app on this device. A setup left unfinished before is dropped first, so there is only ever one.
export async function startSetup() {
  const { data: list, error: listError } = await db().auth.mfa.listFactors(); if (listError) throw fail(listError);
  for (const f of list.all) if (f.factor_type === 'totp' && f.status !== 'verified') await db().auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await db().auth.mfa.enroll({ factorType: 'totp', friendlyName: 'AAA Clinics staff', issuer: 'AAA Clinics' });
  if (error) throw fail(error);
  // The picture comes as raw SVG behind "data:image/svg+xml;utf-8,"; it is encoded again so a # in it cannot cut the address short.
  const svg = String(data.totp.qr_code || '').replace(/^data:image\/svg\+xml;[^,]*,/, '');
  return { id: data.id, qr: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, key: data.totp.secret, link: data.totp.uri };
}
// The code step, for setup (pass the id startSetup gave) or for every sign-in after. Resolves to { ok: true } or { ok: false, error }.
export async function checkCode(code, factorId = null) {
  const digits = String(code ?? '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(digits)) return { ok: false, error: 'Please type the 6 digits from the app.' };
  const id = factorId || (await appFactor())?.id;
  if (!id) return { ok: false, error: 'This account has no authenticator app yet. Please sign in again.' };
  const { error } = await db().auth.mfa.challengeAndVerify({ factorId: id, code: digits });
  if (/^(mfa_verification_failed|mfa_verification_rejected|mfa_challenge_expired)$/.test(error?.code || '')) return { ok: false, error: WRONG_CODE };
  if (error) throw fail(error);
  if ((await level()).currentLevel !== 'aal2') throw fail(new Error('two-step sign-in did not finish'));
  signedIn = true; return { ok: true };
}
export async function signOut() { leaving = true; try { await db().auth.signOut({ scope: 'local' }); } catch {} finally { leaving = false; done(); } }

// Every check-in, newest first.
export async function list() {
  const all = ((await ask(db().from('checkins').select(ROW).order('created_at', { ascending: false }).limit(NEWEST))) || []).map(toRecord);
  watch.seen(all); return all;
}
export async function get(id) {
  if (!/^[0-9a-f-]{36}$/i.test(id || '')) return null;
  const row = await ask(db().from('checkins').select(ROW).eq('id', id).maybeSingle()); return row ? toRecord(row) : null;
}
const fresh = async (id) => { const rec = await get(id); if (!rec) throw fail(new Error('gone')); watch.one(rec); return rec; };
export async function saveReview(id, r) {
  await ask(db().rpc('save_review', { p_id: id, p_grades: r.grades, p_flags: r.flags, p_level: r.level, p_notes: r.notes, p_by: r.by, p_share: r.share, p_plan: r.plan || {}, p_doc: r.share ? r.doc || null : null })); return fresh(id);
}
// The packages with their prices (staff only): [{ level, pkg, name, sessions, price, value, includes }]. Asked once per page.
let pkgs = null;
export async function packages() {
  pkgs ||= ask(db().from('plan_packages').select('*').order('level')).then((rows) => rows || []).catch((e) => { pkgs = null; throw e; });
  return pkgs;
}
// booking: { clinic, date, time }, or null to cancel it.
// A time another check-in already has is refused by the database: the error's `kind` is then 'slot'.
export async function saveBooking(id, b) {
  try { await ask(db().rpc('save_booking', { p_id: id, p_clinic: b?.clinic ?? null, p_date: b?.date ?? null, p_time: b?.time ?? null })); }
  catch (e) { if (e?.cause?.code !== 'LV002') throw e; const no = new Error('Another patient already has that time. Please choose another.'); no.code = 'storage'; no.kind = 'slot'; throw no; }
  return fresh(id);
}
// THE OWNER DECIDES WHO IS STAFF (migrations/20261229000001_lvl_owner.sql). One account, named in the database and nowhere here, can give staff
// access to an account or take it away. The database checks it on every call: for anyone else these answer "not allowed", whatever this page shows.
// True when the owner is signed in here with both steps. Any trouble reads as no.
export const amOwner = async () => { try { return (await ask(db().rpc('am_owner'))) === true; } catch { return false; } };
// Everyone on the staff list, then (with two or more letters) up to eight other accounts: [{ id, name, email, phone, staff, owner, two_step, added_at }].
export const staffPeople = async (q = '') => (await ask(db().rpc('staff_people', { p_q: q }))) || [];
// Gives (on) or takes away staff access. { ok: true, changed } or { ok: false, error }.
export async function setStaff(id, on) {
  try { return { ok: true, changed: (await ask(db().rpc('set_staff', { p_user: id, p_on: !!on }))) === true }; }
  catch (e) {
    const m = String(e?.cause?.message || e?.message || '');
    if (/the owner stays/.test(m)) return { ok: false, error: 'Your own access stays, so the clinic always has an owner.' };
    if (/not confirmed/.test(m)) return { ok: false, error: 'This account has not confirmed its email or phone yet.' };
    if (/no such account/.test(m)) return { ok: false, error: 'This account is gone. Close this and open it again.' };
    if (/not allowed/.test(m)) return { ok: false, error: 'Only the owner can change this. Sign out and in again.' };
    throw e;
  }
}
// The last thirty changes, newest first: [{ at, action: 'added' | 'removed', name, contact }].
export const staffChanges = async () => (await ask(db().rpc('staff_changes'))) || [];

// VISITS CONFIRMED BEFORE THE SCAN (confirmed_visits). Someone who booked by phone or on the website: staff find their account and save the visit, the
// app then asks for the scan, and the scan arrives with the visit on it.
// Up to eight accounts by part of a name, email or phone number: [{ id, name, email, phone }].
export const findPatients = async (q) => (await ask(db().rpc('find_patients', { p_q: q }))) || [];
// The visits still waiting for a scan, soonest first: [{ id, name, clinic, date, time, deposit }]. id is the patient's.
export async function waitingVisits() {
  const rows = (await ask(db().from('confirmed_visits').select('patient_id, clinic, day, at, deposit, updated_at, profiles(name)').order('day').order('at'))) || [];
  return rows.map((r) => ({ id: r.patient_id, name: r.profiles?.name || '', ...toVisit(r) }));
}
// v: { clinic, date, time, deposit }, or null to take it back. When refused, the error's `kind` is 'slot' and its message says why.
const NO_VISIT = { LV001: 'That day or time cannot be used. Please check it.', LV002: 'Another patient already has that time. Please check it.', LV003: 'This patient already has a visit booked. Open their check-in to change it.' };
export async function confirmVisit(patient, v) {
  try { await ask(db().rpc('confirm_visit', { p_patient: patient, p_clinic: v?.clinic ?? null, p_date: v?.date ?? null, p_time: v?.time ?? null, p_deposit: v?.deposit ?? false })); }
  catch (e) { const text = NO_VISIT[e?.cause?.code]; if (!text) throw e; throw Object.assign(new Error(text), { code: 'storage', kind: 'slot' }); }
}
// Makes the clinic's HighLevel calendar match the booking just saved (supabase/functions/calendar-visit). Resolves to one word, listed in that
// function's highlevel.js ('added', 'moved', 'cancelled', 'taken', 'not-set-up', ...). Never rejects, and can be run again.
export async function matchCalendar(id) {
  try { const { data, error } = await db().functions.invoke('calendar-visit', { body: { id } }); return (!error && typeof data?.state === 'string' && data.state) || 'failed'; } catch { return 'failed'; }
}
// Tells the patient's iPhone that the visit was 'booked', 'changed' or 'cancelled' (supabase/functions/notify-visit, which adds the time). Never rejects: the visit is already saved.
// { sent: true }, or { sent: false, reason: 'no-device' | 'not-set-up' | 'failed' }.
export const tellConfirmed = (patient, what) => tellPatient(null, what, patient); // the same, for a visit still waiting for its scan: 'confirmed' or 'cancelled'
export async function tellPatient(id, what, patient = null) {
  try { const { data, error } = await db().functions.invoke('notify-visit', { body: patient ? { patient, what } : { id, what } }); if (!error && data?.sent === true) return { sent: true }; return { sent: false, reason: (!error && data?.reason) || 'failed' }; }
  catch { return { sent: false, reason: 'failed' }; }
}
// The times already booked in the app at a clinic between two days ('YYYY-MM-DD'): a Set of 'YYYY-MM-DD HH:MM'.
export async function taken(clinic, from, to) { return new Set(((await ask(db().rpc('taken_slots', { p_clinic: clinic, p_from: from, p_to: to }))) || []).map((r) => `${r.day} ${r.at}`)); }
// Removes a check-in and its photos for good, for the patient too.
export async function remove(rec) {
  await ask(db().storage.from(LIVE.bucket).remove(viewIds.map((v) => photoPath(rec.accountId, rec.id, v))));
  await ask(db().from('checkins').delete().eq('id', rec.id)); watch.gone(rec.id);
}

// PHOTO ADDRESSES. The photos are private: each address is made for this sign-in and works for an hour. Those asked for at the same moment go in one request.
const HOUR = 3600, links = new Map(); let queue = null;
function sign(path) {
  queue ||= { paths: new Set(), done: Promise.resolve().then(async () => { const { paths } = queue; queue = null; const rows = await ask(db().storage.from(LIVE.bucket).createSignedUrls([...paths], HOUR)); return new Map((rows || []).map((r) => [r.path, r.error ? null : r.signedUrl])); }) };
  queue.paths.add(path); return queue.done;
}
export async function photoUrl(rec, view) {
  if (!rec?.photos?.includes(view)) return null;
  const path = photoPath(rec.accountId, rec.id, view), kept = links.get(path);
  if (kept && kept.until > Date.now()) return kept.url;
  const url = (await sign(path)).get(path) || null;
  if (url) links.set(path, { url, until: Date.now() + (HOUR - 900) * 1000 });
  return url;
}
