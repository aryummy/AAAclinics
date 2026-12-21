// THE CLINIC SIDE'S STORAGE: staff sign-in, every check-in with its photos, the review and the booking (live.js, supabase/migrations/).
// A person is staff when they are in the `staff` table, which nobody can write to from the app, and signed in with both steps (password, then app code). For anyone else the database answers as if there were nothing.
// The sign-in is kept for this tab only: it ends when the tab or the app is closed, because this side shows every patient.
import { checkPassword, emailKey, looksLikePhone, phoneKey } from '../../data/app.js';
import { LIVE } from '../../data/live.js';
import { ask, connect, fail, photoPath, safeStorage, toRecord, viewIds, watcher } from './live.js';

const ROW = '*, profiles(name, email, phone), reviews(*)', NEWEST = 500;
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
// who: the mobile number the account was made with, or the email of an account made before staff signed up by text.
export async function signIn(who, password) {
  const phone = looksLikePhone(who), to = phone ? phoneKey(who) : emailKey(who), nope = phone ? 'That number and password do not match.' : 'That email and password do not match.';
  if (!to) return { ok: false, error: nope };
  let res; try { res = await db().auth.signInWithPassword({ [phone ? 'phone' : 'email']: to, password }); } catch (e) { throw fail(e); }
  if (/^(invalid_credentials|validation_failed)$/.test(res.error?.code || '')) return { ok: false, error: nope };
  if (res.error?.code === 'phone_not_confirmed') { try { await resendJoin(to); } catch {} return { ok: false, code: to }; }
  if (res.error?.code === 'email_not_confirmed') return { ok: false, error: 'This account still needs its email confirmed. Please ask the clinic.' };
  if (res.error) throw fail(res.error);
  try {
    if (!(await isStaff(res.data.user.id))) { await signOut(); return { ok: false, error: 'This account is not on the clinic\u2019s staff list.' }; }
    return { ok: true, next: (await level()).nextLevel === 'aal2' ? 'code' : 'setup' };
  } catch (e) { await signOut(); throw e; }
}
// NEW STAFF make their own account here: name, mobile number (Canada or US), password. A 6-digit code is texted to the number once, to confirm
// it (Supabase: Phone provider with a text service, and Confirm phone). It opens nothing by itself: the clinic adds the account to the staff list
// (see the README), and only then does the sign-in above let it in. Every outcome ends signed out, so the door is where they go next.
// Resolves to { ok: true }, { ok: false, field, error } (the first thing to fix), or { ok: false, code: '+1…' } when a text was sent: then confirmJoin.
const BAD_CODE = 'That code is not right, or it has run out. Check it, or send a new one.';
const NO_TEXTS = 'Text messages are not set up yet, so staff accounts cannot be made. Please ask the clinic.';
export async function join({ name, phone, password } = {}) {
  const errors = { ...checkPassword(password) };
  if (!String(name ?? '').trim()) errors.name = 'Please add your name.';
  if (!String(phone ?? '').trim()) errors.phone = 'Please add your mobile number.';
  else if (!phoneKey(phone)) errors.phone = 'Please use a Canadian or US mobile number, like 416 555 0100.';
  const field = ['name', 'phone', 'password'].find((k) => errors[k]);
  if (field) return { ok: false, field, error: errors[field] };
  const to = phoneKey(phone);
  let res; try { res = await db().auth.signUp({ phone: to, password, options: { data: { name: name.trim(), phone: to } } }); } catch (e) { throw fail(e); }
  const { data, error } = res, code = error?.code || '';
  if (/^(user_already_exists|phone_exists)$/.test(code) || (!error && data.user && !data.session && data.user.identities?.length === 0)) return { ok: false, field: 'phone', error: 'There is already an account with this number. Sign in instead.' };
  if (code === 'weak_password') return { ok: false, field: 'password', error: 'That password is too easy to guess. Try a longer one.' };
  if (/^(phone_provider_disabled|sms_send_failed|signup_disabled)$/.test(code)) return { ok: false, field: 'phone', error: NO_TEXTS };
  if (code === 'validation_failed') return { ok: false, field: 'phone', error: 'Texts cannot be sent to this number. Please check it.' };
  if (code === 'over_sms_send_rate_limit') return { ok: false, field: 'phone', error: 'Too many codes were asked for just now. Please wait a minute and try again.' };
  if (error) throw fail(error);
  if (!data.session) return { ok: false, code: to };
  await signOut(); return { ok: true };
}
// The 6-digit code from the text. Resolves to { ok: true } (the account is made; signed out again) or { ok: false, error }.
export async function confirmJoin(to, code) {
  const token = String(code ?? '').replace(/\D/g, '');
  if (token.length < 6) return { ok: false, error: 'Please type the whole code.' };
  let res; try { res = await db().auth.verifyOtp({ phone: to, token, type: 'sms' }); } catch (e) { throw fail(e); }
  if (res.error?.code === 'otp_expired' || res.error?.status === 403 || res.error?.code === 'validation_failed') return { ok: false, error: BAD_CODE };
  if (res.error) throw fail(res.error);
  if (!res.data?.session) return { ok: false, error: BAD_CODE };
  await signOut(); return { ok: true };
}
// A new text for an account still waiting for its code. Resolves to { ok: true } or { ok: false, error }.
export async function resendJoin(to) {
  let res; try { res = await db().auth.resend({ type: 'sms', phone: to }); } catch (e) { throw fail(e); }
  if (res.error?.code === 'over_sms_send_rate_limit' || res.error?.status === 429) return { ok: false, error: 'A code was sent a moment ago. Please wait a minute before asking again.' };
  if (res.error) throw fail(res.error);
  return { ok: true };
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
export async function saveBooking(id, b) { await ask(db().rpc('save_booking', { p_id: id, p_clinic: b?.clinic ?? null, p_date: b?.date ?? null, p_time: b?.time ?? null })); return fresh(id); }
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
