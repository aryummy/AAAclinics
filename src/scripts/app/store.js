// THE PATIENT SIDE'S STORAGE. A patient signs up with an email and a password; their check-ins and photos go to the clinic's online storage (live.js).
// On the device itself: the sign-in, a copy of the person's own details (so the app opens without a connection), the check-in in progress and its
// photos, until it is sent, started over, or the person signs out. Once it is sent the photos are only online, where the person and the clinic's staff can open them.
// When something cannot be done the promise rejects with an Error whose `code` is 'storage' and whose message can be shown.
import { checkAccount, checkPassword, emailKey, looksLikePhone, phoneKey } from '../../data/app.js';
import { LIVE } from '../../data/live.js';
import { FAILED_MESSAGE, ask, connect, fail, photoPath, safeStorage, toRecord, toVisit, viewIds, watcher } from './live.js';

export const STORAGE_MESSAGE = FAILED_MESSAGE;
const DRAFT = 'aaa-lvl-draft', PAID = 'aaa-lvl-paid', ME = 'aaa-lvl-me', KNOWN = 'aaa-lvl-known', COLUMNS = 'id, patient_id, created_at, updated_at, clinic, concern, answers, likely, code, safety, photos, reviewed_at, shared_level, shared_plan, booking_clinic, booking_date, booking_time, booking_by, status';
const keep = safeStorage('localStorage');

// Made the first time it is needed: the clinic page loads this file too (shell.js), and must not start a patient's sign-in.
let made = null, leaving = false;
function db() {
  if (made) return made;
  made = connect('aaa-lvl-patient', keep);
  // Signed out somewhere else (another tab), or the sign-in is no longer good: the page is told.
  made.auth.onAuthStateChange((event) => { if (event !== 'SIGNED_OUT' || leaving) return; const id = session(); setMe(null); if (id) setTimeout(() => emit({ type: 'account', action: 'signout', id }), 0); });
  return made;
}

const listeners = new Set();
const emit = (change) => { for (const fn of [...listeners]) try { fn(change); } catch (e) { console.error(e); } };
// fn({ type: 'put' | 'remove', id }) when a check-in of this person changed (the clinic reviewed or booked it), and
// fn({ type: 'account', action: 'signup' | 'signin' | 'signout' | 'update' | 'delete', id }). Returns a function that stops listening.
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
// The visit the clinic confirmed for this person before their scan was sent (booked by phone or on the website), or null. mine() reads it with the check-ins.
let visit = null;
export const confirmed = () => visit;
const askVisit = (id) => ask(db().from('confirmed_visits').select('clinic, day, at, deposit, updated_at').eq('patient_id', id).maybeSingle()).then(toVisit);
const watched = (v) => (v ? [{ id: 'visit', updated_at: v.updated, updated: v.updated }] : []); // watched like a check-in, so a confirmed visit shows by itself
const watch = watcher(async () => {
  const id = session(); if (!id) return null;
  const [rows, v] = await Promise.all([ask(db().from('checkins').select('id, updated_at').eq('patient_id', id)), askVisit(id)]); return [...rows, ...watched(v)];
}, emit);

export async function ready() { db(); return true; }

// WHO IS SIGNED IN. The copy of their details is only for showing; what they may do is decided online.
function setMe(acc) { if (acc) { keep.setItem(ME, JSON.stringify(acc)); keep.setItem(KNOWN, '1'); } else { keep.removeItem(ME); visit = null; watch.stop(); } }
function me() { try { const v = JSON.parse(keep.getItem(ME)); return typeof v?.id === 'string' ? v : null; } catch { return null; } }
export const session = () => me()?.id ?? null;
const toAccount = (p) => ({ id: p.id, name: p.name, email: p.email, phone: p.phone, clinic: p.clinic, created: p.created_at, consent: p.consent_at });
async function loadAccount() {
  const { data, error } = await db().auth.getSession().catch((e) => ({ data: null, error: e })), user = data?.session?.user, old = me();
  if (!user) { if (error && old && fail(error).kind === 'offline') return old; setMe(null); return null; }
  let p; try { p = await ask(db().from('profiles').select('*').eq('id', user.id).maybeSingle()); } catch (e) { if (e.kind === 'offline' && old?.id === user.id) return old; throw e; }
  if (!p) { await leave(); return null; } // the account was deleted on another device
  const acc = toAccount(p); setMe(acc); return acc;
}
let loading = null;
// The account that is signed in, or null.
export function account() { return (loading ||= loadAccount().finally(() => { loading = null; })); }
async function leave() { leaving = true; try { await db().auth.signOut({ scope: 'local' }); } catch {} finally { leaving = false; } setMe(null); await draft.clear(); }
// More than 0 when someone has signed in on this device before, so the app opens on Sign in and not on the introduction.
export async function accountCount() { return keep.getItem(KNOWN) ? 1 : 0; }

const TAKEN = 'There is already an account with this email. Sign in instead.', MAIL = 'This email cannot be used. Please check it, or try another one.';
const TAKEN_PHONE = 'There is already an account with this number. Sign in instead.', NO_TEXT = 'Texts cannot be sent to this number. Please check it, or use your email.';
// MAKING AN ACCOUNT takes a 6-digit code, sent to the email or by text to the mobile number, so nobody can make one with an address or number
// that is not theirs, and a program cannot make accounts in bulk. The password is chosen first and is the sign-in from then on.
// fields: { name, email, phone, clinic, consent, password, via: 'email' | 'phone' }. Resolves to { ok: true, account } (when the service asks for no
// code), { ok: false, errors } (by field), or { ok: false, code: { via, to } } when a code was sent: then verifyCode.
export async function signUp(fields = {}) {
  const via = fields.via === 'phone' ? 'phone' : 'email';
  const errors = { ...checkAccount({ ...fields, via }).errors, ...checkPassword(fields.password) };
  if (Object.keys(errors).length) return { ok: false, errors };
  const to = via === 'phone' ? phoneKey(fields.phone) : emailKey(fields.email);
  const data = { name: fields.name.trim(), phone: via === 'phone' ? to : (fields.phone || '').trim(), clinic: fields.clinic, consent: true };
  let res;
  try { res = await db().auth.signUp({ [via]: to, password: fields.password, options: { data } }); } catch (e) { throw fail(e); }
  const { data: got, error } = res, code = error?.code || '';
  const field = via === 'phone' ? 'phone' : 'email', taken = via === 'phone' ? TAKEN_PHONE : TAKEN;
  if (/^(user_already_exists|email_exists|phone_exists)$/.test(code) || (!error && got.user && !got.session && got.user.identities?.length === 0)) return { ok: false, errors: { [field]: taken }, taken: true };
  if (code === 'weak_password') return { ok: false, errors: { password: 'That password is too easy to guess. Try a longer one.' } };
  if (/^(email_address_invalid|email_address_not_authorized|validation_failed)$/.test(code)) return { ok: false, errors: { [field]: via === 'phone' ? NO_TEXT : MAIL } };
  if (/^(sms_send_failed|phone_provider_disabled)$/.test(code)) return { ok: false, errors: { phone: NO_TEXT } };
  if (/^over_(email|sms)_send_rate_limit$/.test(code)) return { ok: false, errors: { [field]: 'Too many codes were asked for just now. Please wait a minute and try again.' } };
  if (error) throw fail(error);
  if (!got.session) return { ok: false, code: { via, to } };
  return welcome('signup');
}
// The code from the email or the text. Resolves to { ok: true, account } or { ok: false, error }.
export async function verifyCode({ via, to }, code) {
  const token = String(code ?? '').replace(/\D/g, '');
  if (token.length < 6) return { ok: false, error: 'Please type the whole code.' };
  let res; try { res = await db().auth.verifyOtp(via === 'phone' ? { phone: to, token, type: 'sms' } : { email: to, token, type: 'email' }); } catch (e) { throw fail(e); }
  if (res.error?.code === 'otp_expired' || res.error?.status === 403 || res.error?.code === 'validation_failed') return { ok: false, error: 'That code is not right, or it has run out. Check it, or send a new one.' };
  if (res.error) throw fail(res.error);
  if (!res.data?.session) return { ok: false, error: 'That code is not right, or it has run out. Check it, or send a new one.' };
  return welcome('signup');
}
// A new code, for when the first did not come or ran out. Resolves to { ok: true } or { ok: false, error }.
export async function resendCode({ via, to }) {
  let res; try { res = await db().auth.resend(via === 'phone' ? { type: 'sms', phone: to } : { type: 'signup', email: to }); } catch (e) { throw fail(e); }
  if (/^over_(email|sms)_send_rate_limit$/.test(res.error?.code || '') || res.error?.status === 429) return { ok: false, error: 'A code was sent a moment ago. Please wait a minute before asking again.' };
  if (res.error) throw fail(res.error);
  return { ok: true };
}
async function welcome(action) {
  const acc = await account(); if (!acc) throw fail(new Error('no profile'));
  emit({ type: 'account', action, id: acc.id });
  return { ok: true, account: acc };
}
// WHAT THE SERVICE OFFERS, from its public settings, read once: whether it sends texts (phone accounts are offered only then), and whether
// the clinic's email is set up (it asks for a code to make an account: Confirm email). Password reset goes by email, so it is offered only then.
let shown = null;
const settings = () => (shown ||= fetch(`${LIVE.url}/auth/v1/settings`, { headers: { apikey: LIVE.key } }).then((r) => (r.ok ? r.json() : null), () => null));
export const phoneReady = () => settings().then((j) => j?.external?.phone === true);
export const emailReady = () => settings().then((j) => j?.mailer_autoconfirm === false);

// FORGOT PASSWORD. A 6-digit code goes to the email (Supabase's "Reset password" email, showing {{ .Token }}), then the person picks a new password.
// The service answers the same whether or not the email has an account, so nobody can use this to learn who is a patient.
const RESET_BAD = 'That code is not right, or it has run out. Check it, or send a new one.';
const looksLikeEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
// Resolves to { ok: true, to } or { ok: false, error }.
export async function sendReset(email) {
  const to = emailKey(email);
  if (!to) return { ok: false, error: 'Please add your email.' };
  if (!looksLikeEmail(to)) return { ok: false, error: 'That email does not look right. Please check it.' };
  let res; try { res = await db().auth.resetPasswordForEmail(to); } catch (e) { throw fail(e); }
  const code = res.error?.code || '';
  if (code === 'over_email_send_rate_limit' || res.error?.status === 429) return { ok: false, error: 'A code was sent a moment ago. Please wait a minute before asking again.' };
  if (code === 'email_address_not_authorized') return { ok: false, error: 'Password reset is not working yet. Please contact the clinic.' };
  if (code === 'email_address_invalid' || code === 'validation_failed') return { ok: false, error: 'That email does not look right. Please check it.' };
  if (res.error) throw fail(res.error);
  return { ok: true, to };
}
// The code and the new password. The code is used once (it signs the person in), so when the service then refuses the password, it can be tried
// again without a new code: pass verified: true. Resolves to { ok: true, account } or { ok: false, field: 'code' | 'password', error, verified }.
export async function resetPassword(to, code, password, verified = false) {
  const weak = checkPassword(password).password;
  if (weak) return { ok: false, field: 'password', error: weak, verified };
  if (!verified) {
    const token = String(code ?? '').replace(/\D/g, '');
    if (token.length < 6) return { ok: false, field: 'code', error: 'Please type the whole code.', verified };
    let v; try { v = await db().auth.verifyOtp({ email: to, token, type: 'recovery' }); } catch (e) { throw fail(e); }
    if (v.error?.code === 'otp_expired' || v.error?.status === 403 || v.error?.code === 'validation_failed' || (!v.error && !v.data?.session)) return { ok: false, field: 'code', error: RESET_BAD, verified };
    if (v.error) throw fail(v.error);
  }
  const no = await setPassword(password);
  if (no) return { ok: false, field: 'password', error: no, verified: true };
  return welcome('signin');
}
async function setPassword(password) {
  let res; try { res = await db().auth.updateUser({ password }); } catch (e) { throw fail(e); }
  if (res.error?.code === 'same_password') return 'That is your current password. Please choose a new one.';
  if (res.error?.code === 'weak_password') return 'That password is too easy to guess. Try a longer one.';
  if (res.error) throw fail(res.error);
  return '';
}
// CHANGE PASSWORD, from the account: the current password first (checked by signing in with it again), then the new one.
// Resolves to { ok: true } or { ok: false, field: 'current' | 'password', error }.
export async function changePassword(current, password) {
  if (!current) return { ok: false, field: 'current', error: 'Please type your current password.' };
  const weak = checkPassword(password).password;
  if (weak) return { ok: false, field: 'password', error: weak };
  if (current === password) return { ok: false, field: 'password', error: 'That is your current password. Please choose a new one.' };
  const { data } = await db().auth.getSession().catch(() => ({ data: null })), user = data?.session?.user;
  if (!user) return { ok: false, field: 'current', error: 'You are signed out. Please sign in again.' };
  let res; try { res = await db().auth.signInWithPassword({ ...(user.email ? { email: user.email } : { phone: user.phone }), password: current }); } catch (e) { throw fail(e); }
  if (res.error?.code === 'invalid_credentials') return { ok: false, field: 'current', error: 'That is not your current password.' };
  if (res.error) throw fail(res.error);
  const no = await setPassword(password);
  return no ? { ok: false, field: 'password', error: no } : { ok: true };
}
// Whether this account has a password to change (one made with Sign in with Apple has none).
export async function hasPassword() {
  const { data } = await db().auth.getSession().catch(() => ({ data: null })), user = data?.session?.user;
  if (!user) return false;
  const ways = user.app_metadata?.providers;
  return !Array.isArray(ways) || ways.some((w) => w === 'email' || w === 'phone');
}
// SIGNING IN: the email or the mobile number, and the password. Resolves to { ok: true, account }, { ok: false, error } with what to tell the person
// (a wrong email or number and a wrong password look the same on purpose), or { ok: false, code: { via, to } } for an account whose code was never
// typed: a new code is sent, and the app asks for it.
export async function signIn(who, password) {
  const via = looksLikePhone(who) ? 'phone' : 'email', to = via === 'phone' ? phoneKey(who) : emailKey(who);
  const nope = via === 'phone' ? 'That number and password do not match.' : 'That email and password do not match.';
  if (!to) return { ok: false, error: nope };
  let res; try { res = await db().auth.signInWithPassword({ [via]: to, password }); } catch (e) { throw fail(e); }
  if (/^(email|phone)_not_confirmed$/.test(res.error?.code || '')) { try { await resendCode({ via, to }); } catch {} return { ok: false, code: { via, to } }; }
  if (res.error?.code === 'invalid_credentials' || res.error?.code === 'validation_failed') return { ok: false, error: nope };
  if (res.error) throw fail(res.error);
  return welcome('signin');
}
// SIGN IN WITH APPLE. Only inside the iPhone app, and only in a build that is allowed to use it (see AppleSignInPlugin in ios/App/App/AppDelegate.swift).
const apple = () => (globalThis.Capacitor?.isNativePlatform?.() && globalThis.Capacitor.isPluginAvailable?.('AppleSignIn') ? globalThis.Capacitor : null);
let appleOn = null;
export function appleReady() {
  const cap = apple(); if (!cap) return Promise.resolve(false);
  return (appleOn ||= Promise.resolve(cap.nativePromise('AppleSignIn', 'available', {})).then((r) => !!r?.available, () => false));
}
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
// Resolves to { ok: true, account } (account.consent and account.clinic may still be missing: the app then asks for them), { ok: false, canceled: true }
// when the person closed Apple's sheet, or { ok: false, error } with what to tell them. The one-time code stops a token from being used twice.
export async function signInWithApple() {
  const cap = apple(); if (!cap) return { ok: false, error: 'Sign in with Apple only works in the iPhone app.' };
  const raw = hex(crypto.getRandomValues(new Uint8Array(32))), hashed = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)));
  let got;
  try { got = await cap.nativePromise('AppleSignIn', 'authorize', { nonce: hashed }); }
  catch (e) { return e?.code === 'CANCELED' || /cancel|1001/i.test(e?.message || '') ? { ok: false, canceled: true } : { ok: false, error: 'Apple sign-in did not finish. Try again, or use your email.' }; }
  if (!got?.identityToken) return { ok: false, error: 'Apple sign-in did not finish. Try again, or use your email.' };
  let res; try { res = await db().auth.signInWithIdToken({ provider: 'apple', token: got.identityToken, nonce: raw }); } catch (e) { throw fail(e); }
  if (res.error) { if (fail(res.error).kind === 'offline') throw fail(res.error); return { ok: false, error: 'Apple sign-in did not finish. Try again, or use your email.' }; }
  let acc = await account(); if (!acc) throw fail(new Error('no profile'));
  // Apple gives the name only the first time this Apple ID signs in to the app, so it is kept straight away.
  const name = [got.givenName, got.familyName].map((s) => (s || '').trim()).filter(Boolean).join(' ').slice(0, 80);
  if (name && !acc.name) { try { acc = toAccount(await ask(db().from('profiles').update({ name }).eq('id', acc.id).select('*').single())); setMe(acc); } catch {} }
  emit({ type: 'account', action: 'signin', id: acc.id });
  return { ok: true, account: acc };
}
// True when the account still needs its name, clinic or consent tick: an Apple sign-in brings none of them from a form.
export const unfinished = (acc) => !!acc && (!acc.consent || !acc.clinic || !(acc.name || '').trim());
// The short screen after a first Apple sign-in. fields: { name, phone, clinic, consent }. Resolves like updateAccount.
export async function finishAccount(fields = {}) {
  const cur = await account(); if (!cur) return { ok: false, errors: { account: 'You are signed out.' } };
  const want = { name: (fields.name ?? '').trim(), phone: (fields.phone ?? cur.phone ?? '').trim(), clinic: fields.clinic };
  const { errors } = checkAccount({ ...want, email: cur.email, consent: fields.consent === true }); delete errors.email; // the email is Apple's, not typed here
  if (Object.keys(errors).length) return { ok: false, errors };
  await ask(db().from('profiles').update(want).eq('id', cur.id));
  if (!cur.consent) await ask(db().rpc('give_my_consent'));
  const acc = toAccount(await ask(db().from('profiles').select('*').eq('id', cur.id).single()));
  setMe(acc); emit({ type: 'account', action: 'update', id: acc.id });
  return { ok: true, account: acc };
}
// The phone's address for notifications (push.js): { token, app, sandbox }, as Apple gave it. Kept with this account until it is forgotten.
export const saveDevice = ({ token, app, sandbox }) => ask(db().rpc('save_my_device', { p_token: token, p_app: app, p_sandbox: sandbox === true }));
export const forgetDevice = (token) => ask(db().rpc('forget_my_device', { p_token: token }));
// Signs out on this device. Everything that was sent stays with the clinic.
export async function signOut() { const id = session(); await leave(); if (id) emit({ type: 'account', action: 'signout', id }); }
// Changes the name, phone or clinic. The email is the sign-in and stays as it is.
export async function updateAccount(fields = {}) {
  const cur = await account(); if (!cur) return { ok: false, errors: { account: 'You are signed out.' } };
  const want = { name: (fields.name ?? cur.name).trim(), phone: (fields.phone ?? cur.phone).trim(), clinic: fields.clinic ?? cur.clinic };
  const check = checkAccount({ ...want, email: cur.email, consent: true, via: cur.email ? 'email' : 'phone' }); if (!check.ok) return { ok: false, errors: check.errors }; // an account made with a mobile number has no email, and keeps a number
  const acc = toAccount(await ask(db().from('profiles').update(want).eq('id', cur.id).select('*').single()));
  setMe(acc); emit({ type: 'account', action: 'update', id: acc.id });
  return { ok: true, account: acc };
}
// True when this account signs in with Apple. Read from the sign-in kept on this device, so it needs no connection.
export async function usesApple() {
  try { const u = (await db().auth.getSession()).data?.session?.user; return !!(u?.app_metadata?.providers?.includes('apple') || u?.identities?.some((i) => i?.provider === 'apple')); }
  catch { return false; }
}
// Apple asks apps with Sign in with Apple to revoke their access when the account is deleted. Apple's sheet gives a fresh one-time code, and the
// apple-revoke function (supabase/functions) swaps it for a token and revokes it. Resolves to true (revoked), false (could not: the person is told
// how to do it themselves) or 'canceled' (they closed Apple's sheet: nothing is deleted).
async function revokeApple() {
  const cap = apple(); if (!cap) return false;
  let got;
  try { got = await cap.nativePromise('AppleSignIn', 'authorize', {}); }
  catch (e) { return e?.code === 'CANCELED' || /cancel|1001/i.test(e?.message || '') ? 'canceled' : false; }
  if (!got?.authorizationCode) return false;
  try { const { data, error } = await db().functions.invoke('apple-revoke', { body: { code: got.authorizationCode } }); return !error && data?.revoked === true; }
  catch { return false; }
}
// Deletes the account, every check-in and every photo, online and on this device. It cannot be undone. Photos go first, so none is left without an owner.
// Resolves to { ok: true, apple } (apple: true revoked, false not revoked, null not an Apple account), or { ok: false, canceled: true } when the person
// closed Apple's sheet, in which case nothing was deleted.
export async function deleteAccount() {
  const id = session(); if (!id) return { ok: false };
  const appleGone = (await usesApple()) ? await revokeApple() : null;
  if (appleGone === 'canceled') return { ok: false, canceled: true };
  const files = db().storage.from(LIVE.bucket);
  for (let round = 0; round < 20; round++) { // a hundred check-ins at a time
    const folders = (await ask(files.list(id, { limit: 100 }))) || []; if (!folders.length) break;
    const paths = (await Promise.all(folders.map(async (f) => ((await ask(files.list(`${id}/${f.name}`, { limit: 100 }))) || []).map((x) => `${id}/${f.name}/${x.name}`)))).flat();
    if (!paths.length) break;
    await ask(files.remove(paths));
  }
  await ask(db().rpc('delete_my_account'));
  await leave(); keep.removeItem(KNOWN); keep.removeItem(PAID); await wipeLocal(() => true);
  emit({ type: 'account', action: 'delete', id });
  return { ok: true, apple: appleGone };
}

// THE PERSON'S OWN CHECK-INS, newest first ([] when nobody is signed in).
export async function mine() {
  const id = session(); if (!id) return [];
  const [got, v] = await Promise.all([ask(db().from('checkins').select(COLUMNS).eq('patient_id', id).order('created_at', { ascending: false }).limit(100)), askVisit(id).catch(() => visit)]), rows = (got || []).map(toRecord);
  visit = v; watch.seen([...rows, ...watched(v)]); return rows;
}
// SENDS A CHECK-IN (makeRecord in data/app.js): the photos first, then the answers, so the clinic never sees one without the other.
// Sending the same one again, after the connection dropped half way, is safe. Resolves to the check-in as the clinic has it.
const tried = new Set();
export async function put(record) {
  const { data, error } = await db().auth.getSession().catch((e) => ({ data: null, error: e })), uid = data?.session?.user.id; if (!uid) throw fail(error || { status: 401 });
  const sent = async () => { const row = await ask(db().from('checkins').select(COLUMNS).eq('id', record.id).maybeSingle()); return row ? toRecord(row) : null; };
  let rec = await sent();
  if (!rec) {
    tried.add(record.id); const files = db().storage.from(LIVE.bucket);
    await Promise.all(record.photos.map(async (view) => {
      const blob = await localPhoto(record.id, view); if (!blob) throw fail(new Error(`The ${view} photo is missing.`));
      const path = photoPath(uid, record.id, view), up = () => files.upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      let res = await up().catch((e) => ({ error: e }));
      if (res.error && (String(res.error.statusCode) === '409' || /exists/i.test(res.error.message || ''))) { await ask(files.remove([path])); res = await up().catch((e) => ({ error: e })); } // an earlier try got this far
      if (res.error) throw fail(res.error);
    }));
    const { id, clinic, concern, answers, likely, code, safety, photos } = record;
    try { rec = toRecord(await ask(db().from('checkins').insert({ id, clinic, concern, answers, likely, code, safety, photos }).select(COLUMNS).single())); } catch (e) { rec = await sent().catch(() => null); if (!rec) throw e; } // it may have arrived and only the answer was lost
  }
  tried.delete(rec.id); watch.one(rec); if (visit && rec.booking) { visit = null; watch.gone('visit'); } // the database moved the confirmed visit onto it
  await wipeLocal((id) => id === rec.id).catch(() => {});
  return rec;
}

// BOOKING THE CONSULTATION, by the patient: their own check-in, a time the clinic is open, and one nobody else has (the database checks all three).
// booking: { clinic, date, time }, or null to cancel. Resolves to the check-in as it is now.
const TAKEN_MESSAGE = 'Someone has just booked that time. Please choose another.', CLOSED_MESSAGE = 'That time cannot be booked. Please choose another.';
const takenError = () => { const e = new Error(TAKEN_MESSAGE); e.code = 'storage'; e.kind = 'slot'; return e; };
export async function book(id, booking) {
  const b = booking || {}, res = await Promise.resolve(db().rpc('book_my_visit', { p_id: id, p_clinic: b.clinic || null, p_date: b.date || null, p_time: b.time || null })).catch((e) => ({ error: e })); // the request is only "then"-able, so it is made a real promise first
  if (res.error?.code === 'LV002' || res.error?.code === 'LV001') { const e = new Error(res.error.code === 'LV002' ? TAKEN_MESSAGE : CLOSED_MESSAGE); e.code = 'storage'; e.kind = 'slot'; throw e; }
  if (res.error) throw fail(res.error);
  const row = await ask(db().from('checkins').select(COLUMNS).eq('id', id).single());
  const rec = toRecord(row); watch.one(rec); return rec;
}
// An address for one of the photos of a check-in that was sent (the person's own), for 10 minutes. null when there is none.
export async function sentPhotoUrl(rec, view) {
  const uid = session(); if (!uid || !rec?.photos?.includes(view)) return null;
  const res = await db().storage.from(LIVE.bucket).createSignedUrl(photoPath(uid, rec.id, view), 600).catch(() => null);
  return res?.data?.signedUrl || null;
}

// PHOTOS OF A CHECK-IN THAT IS NOT SENT YET. On this device only (IndexedDB), so they survive a reload. If the browser refuses, they are kept until the page closes.
const mem = new Map(); let opening = null;
const open = () => (opening ||= new Promise((ok, no) => {
  const req = indexedDB.open('aaa-lvl-live', 1);
  req.onupgradeneeded = () => { req.result.createObjectStore('photos'); };
  req.onsuccess = () => { const d = req.result; d.onversionchange = () => { d.close(); opening = null; }; d.onclose = () => { opening = null; }; ok(d); };
  req.onerror = () => no(req.error); req.onblocked = () => no(new Error('blocked'));
}).catch((e) => { opening = null; throw e; }));
async function tx(mode, work) {
  const d = await open();
  return new Promise((ok, no) => { const t = d.transaction('photos', mode), out = work(t.objectStore('photos')); t.oncomplete = () => ok(out?.result); t.onerror = t.onabort = () => no(t.error); });
}
const idOf = (key) => key.slice(0, key.lastIndexOf(':'));
const keys = async () => { let k = []; try { k = await tx('readonly', (s) => s.getAllKeys()); } catch {} return [...new Set([...mem.keys(), ...k])]; };
async function localPhoto(id, view) {
  const key = `${id}:${view}`; if (mem.has(key)) return mem.get(key);
  try { const row = await tx('readonly', (s) => s.get(key)); return row ? new Blob([row.bytes], { type: row.type }) : null; } catch { return null; }
}
async function wipeLocal(which) {
  const gone = (await keys()).filter((k) => which(idOf(k)));
  for (const k of gone) { mem.delete(k); forget(k); }
  if (gone.length) try { await tx('readwrite', (s) => { for (const k of gone) s.delete(k); }); } catch {}
  return new Set(gone.map(idOf)).size;
}
export async function putPhoto(id, view, blob) {
  if (!id || !viewIds.includes(view) || !(blob instanceof Blob)) throw fail(new Error('A photo needs an id, a view and a picture.'));
  const key = `${id}:${view}`; mem.set(key, blob); forget(key);
  // Stored as bytes and a type, not as a Blob: some browsers lose Blobs kept in IndexedDB.
  try { const bytes = await blob.arrayBuffer(); await tx('readwrite', (s) => { s.put({ type: 'image/jpeg', bytes }, key); }); } catch {}
}
export async function removePhoto(id, view) {
  await wipeLocal((x) => x === id && !view); if (view) { const key = `${id}:${view}`; mem.delete(key); forget(key); try { await tx('readwrite', (s) => { s.delete(key); }); } catch {} }
  const uid = session(); // a try at sending that stopped half way may have left photos online
  if (!view && uid && tried.delete(id)) db().storage.from(LIVE.bucket).remove(viewIds.map((v) => photoPath(uid, id, v))).catch(() => {});
}
// The views that have a photo waiting, in the order of VIEWS.
export async function photoViews(id) { const all = await keys(); return viewIds.filter((v) => all.includes(`${id}:${v}`)); }
// Clears photos left behind by a check-in that was never sent. `keepId` is the one in progress.
export async function prune(keepId) { return wipeLocal((id) => id !== keepId); }
// An address for <img src> for a photo that is waiting on this device, or null.
const urls = new Map();
function forget(key) { if (urls.has(key)) { URL.revokeObjectURL(urls.get(key)); urls.delete(key); } }
export async function photoUrl(id, view) {
  const key = `${id}:${view}`; if (urls.has(key)) return urls.get(key);
  const blob = await localPhoto(id, view); if (!blob) return null;
  if (!urls.has(key)) urls.set(key, URL.createObjectURL(blob));
  return urls.get(key);
}

// The patient's progress, kept on this device through a reload and when the phone closes the app, like its photos. It carries its account's id and is
// dropped for anyone else (mendDraft), when it is sent, on Start over and on signing out. These never reject.
// THE NOTE THAT A VISIT IS BOOKED AND PAID but the clinic does not have the check-in, or its time, yet (patient.js): { id: the account, clinic, date, time, free }.
export const paid = {
  load(id) { try { const v = JSON.parse(keep.getItem(PAID)); return v && v.id === id && typeof v.clinic === 'string' ? v : null; } catch { return null; } },
  save(note) { try { keep.setItem(PAID, JSON.stringify(note)); return true; } catch { return false; } },
  clear() { try { keep.removeItem(PAID); } catch {} },
};
export const draft = {
  async load() { try { const v = JSON.parse(keep.getItem(DRAFT)); return v && typeof v === 'object' ? v : null; } catch { return null; } },
  async save(obj) { try { keep.setItem(DRAFT, JSON.stringify(obj)); return true; } catch { return false; } },
  async clear() { try { keep.removeItem(DRAFT); } catch {} },
};
