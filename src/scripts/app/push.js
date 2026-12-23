// NOTIFICATIONS ON THE IPHONE. What happened to the appointment and its time, when the clinic books, changes or cancels a visit (supabase/functions/notify-visit).
// Only inside the iPhone app, in a build that may use them (PushPlugin in ios/App/App/AppDelegate.swift). On the website everything here says 'none'.
// Two yeses are needed: the person's here, kept on this device for the account that is signed in, and iOS's own. Signing out forgets both the
// yes and the phone's address, so the next person on this phone is asked for themselves.
import * as store from './store.js';
import { safeStorage } from './live.js';

const WANT = 'aaa-lvl-push', TOKEN = 'aaa-lvl-push-token', ASKED = 'aaa-lvl-push-asked', keep = safeStorage('localStorage');
const cap = () => (globalThis.Capacitor?.isNativePlatform?.() && globalThis.Capacitor.isPluginAvailable?.('Push') ? globalThis.Capacitor : null);
const native = (method, options = {}) => cap().nativePromise('Push', method, options);
const within = (ms, work) => { let t; return Promise.race([work, new Promise((_, no) => { t = setTimeout(() => no(new Error('timed out')), ms); })]).finally(() => clearTimeout(t)); };

// 'none' (not here), 'off', 'on', or 'blocked': the person said no to iOS, and only the Settings app can change that.
export async function state() {
  if (!cap()) return 'none';
  const s = await native('state').catch(() => null);
  if (!s?.available) return 'none';
  return s.permission === 'off' ? 'blocked' : s.permission === 'on' && keep.getItem(WANT) === 'on' ? 'on' : 'off';
}
// True once for each account on this device, while they are off: the moment to offer them.
export async function shouldOffer() { return !!cap() && keep.getItem(ASKED) !== '1' && (await state()) === 'off'; }
export const offered = () => keep.setItem(ASKED, '1');

// Gets this phone's address from Apple and gives it to the clinic's storage. Rejects when either does not answer.
async function register() {
  const d = await within(15000, native('register'));
  if (!d?.token) throw new Error('no address');
  await store.saveDevice(d); keep.setItem(TOKEN, d.token);
}
// Asks iOS when it has not been asked yet. Resolves to the new state: 'on' or 'blocked'. Rejects when it could not be set up, and then stays off.
export async function turnOn() {
  offered();
  let { permission } = await native('state');
  if (permission === 'ask') ({ permission } = await native('ask'));
  if (permission !== 'on') return 'blocked';
  await register(); keep.setItem(WANT, 'on'); return 'on';
}
// Apple may give a phone a new address at any time, so it is sent again each time the app starts. No answer now is no harm: the next start tries again.
export async function refresh() { if ((await state()) === 'on') await register().catch(() => {}); }

// Off on this device. iOS is told first, so nothing more arrives even when the clinic's storage cannot be reached to forget the address.
export async function turnOff() {
  const token = keep.getItem(TOKEN); keep.setItem(WANT, 'off'); keep.removeItem(TOKEN);
  if (cap()) await native('stop').catch(() => {});
  if (token) await within(4000, store.forgetDevice(token)).catch(() => {});
}
// Before signing out (the address can only be forgotten while signed in), and after an account has ended some other way.
export async function release() { if (cap()) await turnOff(); for (const k of [WANT, TOKEN, ASKED]) keep.removeItem(k); }

export const settings = () => native('settings').catch(() => {});
// Calls fn when a notification is tapped, also when that tap is what started the app.
export function onOpened(fn) {
  const c = cap(); if (!c) return;
  const look = () => native('opened').then((r) => { if (r?.opened) fn(); }, () => {});
  c.addListener?.('Push', 'opened', look); look();
}
