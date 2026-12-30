// The LVL app, patient side. The page is pages/app/index.astro; one .app-screen shows at a time and this file moves between them.
//   splash -> intro -> join (or signin) -> home -> photos, the ten questions, safety -> result -> idea (the likely plan) -> book;  account from the avatar.
// Nothing reaches the clinic before the booking: the check-in stays on this device until the clinic's own booking page (highlevel.js) says the visit is
// booked and the deposit paid; then it is sent with the time (finishBooking). Someone who booked by phone or on the website sends it once staff have
// confirmed that visit on the staff page (confirmed): the app then says so and asks for the scan. Nobody can say in the app that they have booked.
// Each screen has a name (data-screen) that is also the address (#home, #review ...), so the browser's Back and the app's Back both work.
// The questions and the scoring are in data/lvl-check.js, the likely plan in data/plan-idea.js; the record is in data/app.js; storage and the
// account are scripts/app/store.js; the order of the check-in and the saved progress are scripts/app/patient-flow.js.
// Only store.js talks to the clinic's online storage. Everything a person typed reaches the page through textContent only, never as HTML.
import { levelNames, noLevel } from '../../data/selfcheck.js';
import { checkIds, readAnswers } from '../../data/lvl-check.js';
import { planIdea } from '../../data/plan-idea.js';
import { clinics, deposit } from '../../data/site.js';
import { renderPlan, planPdf, pdfName, givePdf, loadImage } from './plan-view.js';
import { LIKELY_NOTE, LIKELY_WORDS, PACKAGES, SAFETY_PATIENT, VIEWS, firstName, initials, isPrivateEmail, looksLikePhone as looksLikePhoneText, makeRecord, levelName, phoneText } from '../../data/app.js';
import * as store from './store.js';
import * as notices from './push.js';
import { bar } from './shell.js';
import { go, calm, replay, ring, result as reveal, REVEAL_MS, EASE, bindIndicator, openSheet, closeSheet, toast, pager, splash, shake, flash, wait } from './motion.js';
import { GROUPS, isStep, isCheck, groupOf, nextStep, prevStep, fraction, blankDraft, mendDraft, answered, answeredCount, firstUnanswered, ready, safetyDone, draftProgress, statusOf, timelineOf, statusLine, nextWords, clinicNow, overview, visitOver, tooSoon, dayWords, timeWords } from './patient-flow.js';
import { shrink, PHOTO_MESSAGE } from './photo.js';
import { loadDetector, aim } from './scan.js';
import { createCamera, hasCamera, CAMERA_WORDS } from './camera.js';
import { freeTimes } from './calendar.js';
import { openCalendar, otherZone, slotOf } from './highlevel.js';

const root = document.getElementById('pt');
if (root) run();

function run() {
  const $ = (sel, from = root) => from.querySelector(sel), $$ = (sel, from = root) => [...from.querySelectorAll(sel)];
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
  const screens = new Map($$('[data-screen]').map((n) => [n.dataset.screen, n]));
  const PUBLIC = ['intro', 'join', 'signin', 'code', 'forgot', 'reset'];
  const viewIds = VIEWS.map((v) => v.id), viewOf = (id) => VIEWS.find((v) => v.id === id) || VIEWS[0];
  const storageNote = document.getElementById('pt-storage');
  const stepInputs = $$('[data-screen] :is(input, textarea)').filter((n) => (isStep(n.closest('[data-screen]').dataset.screen) || n.name === 'concern') && n.type !== 'file');

  let acc = null, d = blankDraft(newId()); // who is signed in, the check-in in progress
  // The check-ins that were sent, newest first, and what to show of them (overview in patient-flow.js): rec is the newest, visit the one its booking is
  // on, planRec the one with the plan, shown the newest with that booking. Only setSent changes them.
  let sent = [], rec = null, visit = null, planRec = null, shown = null;
  const setSent = (list) => { sent = list; ({ rec, visit, plan: planRec, shown } = overview(sent)); };
  const updateSent = (one) => setSent(sent.some((x) => x.id === one.id) ? sent.map((x) => (x.id === one.id ? one : x)) : [one, ...sent]);
  let pending = null; // an account waiting for its code: { via: 'email' | 'phone', to, from: 'join' | 'signin' }
  let resetting = null; // a forgotten password being reset: { to, verified } (verified: the emailed code was right and is used up)
  let at = null, depth = 0, editing = null, timer = 0, autoPending = false, busy = false, shownAt = 0; // shownAt: when the screen on show arrived
  // Photos: the pictures taken on this page are held here as well as on the device, so a storage problem never loses them while the page is open.
  const mem = new Map(), mine = new Map(); let stored = new Set();

  const storageDown = (e) => { storageNote.textContent = e?.code === 'storage' ? e.message : store.STORAGE_MESSAGE; storageNote.hidden = false; };
  const save = () => { if (!acc) return; if (isStep(at)) d.step = at; store.draft.save(d); };
  const isQuestion = (id) => id === 'age' || isCheck(id);
  const have = () => viewIds.filter((v) => mem.has(v) || stored.has(v));
  const ask = async (title, text, yes, no = 'Cancel', opener = null, danger = false) => {
    const sheet = document.getElementById('pt-ask');
    $('#pt-ask-h', sheet).textContent = title; $('[data-ask-text]', sheet).textContent = text; $('[data-ask-yes]', sheet).textContent = yes; $('[data-ask-yes]', sheet).classList.toggle('danger', danger); $('[data-ask-no]', sheet).textContent = no || ''; $('[data-ask-no]', sheet).hidden = !no;
    return (await openSheet(sheet, { opener })) === 'yes';
  };

  // ---- the check-in's inputs and the draft
  const one = (name) => stepInputs.find((n) => n.name === name && n.checked)?.value ?? null, many = (name) => stepInputs.filter((n) => n.name === name && n.checked).map((n) => n.value);
  function pull() {
    d.answers.age = one('age');
    for (const id of checkIds) { const v = one(id); d.answers.signs[id] = v === null ? null : v === 'unsure' ? 'unsure' : +v; }
    d.safety = many('safety'); d.safetyNone = !d.safety.length && stepInputs.some((n) => n.name === 'safety-none' && n.checked); d.concern = $('#pt-concern').value;
  }
  function push() {
    for (const n of stepInputs) {
      if (n.name === 'concern') n.value = d.concern;
      else if (n.name === 'safety') n.checked = d.safety.includes(n.value);
      else if (n.name === 'safety-none') n.checked = d.safetyNone && !d.safety.length;
      else if (n.name === 'age') n.checked = d.answers.age === n.value;
      else n.checked = String(d.answers.signs[n.name]) === n.value;
    }
  }

  // The check-in that is finished but not sent, as the clinic would get it (null when there is none), and the one the result and the plan show:
  // that one first, else the newest one sent.
  const unsent = (clinic = acc?.clinic) => (acc && ready(d) ? makeRecord({ id: d.id, contact: { name: acc.name, email: acc.email, phone: acc.phone }, clinic, concern: d.concern, answers: d.answers, safety: d.safety, photos: have(), now: Date.now() }) : null);
  const current = () => unsent() || rec;

  // ---- moving between screens
  // Which screen this person may see now. Anything else falls back to home (signed in) or the intro (signed out).
  function guard(id) {
    if (!screens.has(id) || id === 'splash') id = acc ? 'home' : 'intro';
    if (!acc) return id === 'code' && !pending ? 'signin' : id === 'reset' && !resetting ? 'forgot' : PUBLIC.includes(id) ? id : 'intro';
    // An account made with Apple has no clinic or consent tick yet: the short Finish screen comes first, and nothing else until it is done.
    if (store.unfinished(acc)) return 'finish';
    if (PUBLIC.includes(id) || id === 'finish') return 'home';
    if (isStep(id) && !d.started) return 'home';
    if ((id === 'result' || id === 'book') && !current()) return 'home';
    if (id === 'review' && !unsent()) return 'home';
    if (id === 'plan' && !planRec) return 'home';
    if (id === 'idea' && !ideaNow()) return 'home';
    return id;
  }
  // Where the app's own Back goes from a screen (null: no Back button).
  function parentOf(id) {
    if (id === 'join' || id === 'signin') return 'intro';
    if (id === 'code') return pending?.from || 'join';
    if (id === 'forgot') return 'signin';
    if (id === 'reset') return 'forgot';
    if (id === 'idea') return 'result';
    if (id === 'review') return 'book';
    if (id === 'result' || id === 'account' || id === 'book' || id === 'plan') return 'home';
    if (!isStep(id)) return null;
    const p = prevStep(id); if (!p) return editing ? 'review' : 'home';
    return editing && groupOf(p) !== editing ? 'review' : p;
  }
  async function show(id, dir = 'forward', { focus = true } = {}) {
    clearTimeout(timer); autoPending = false;
    const from = at ? screens.get(at) : null, to = screens.get(id);
    if (at === 'photos' && id !== 'photos') leavePhotos();
    at = id; root.dataset.at = id; shownAt = performance.now();
    if (!isStep(id)) editing = null;
    guide(to);
    if (id === 'home') paintHome(); else if (id === 'photos') enterPhotos(); else if (id === 'review') paintReview(); else if (id === 'result') paintResult(); else if (id === 'account') paintAccount(); else if (id === 'intro') warmIntro(); else if (id === 'book') paintBook(); else if (id === 'plan') paintPlan(); else if (id === 'idea') paintIdea(); else if (id === 'finish') paintFinish();
    if (isQuestion(id)) $('.app-actions', to).hidden = !answered(d, id);
    bar.title(to.dataset.title || ''); bar.back(parentOf(id) ? back : null); bar.progress(isStep(id) ? fraction(id) : null);
    if (isStep(id)) save();
    await go(from, to, dir, { focus });
    if (id === 'home' && rec) offerNotices();
  }
  // The clip above a question runs only while its screen shows. With less motion asked for, its still picture stays.
  function guide(to) {
    for (const v of $$('[data-guide]')) if (!to?.contains(v)) v.pause();
    const v = to && $('[data-guide]', to); if (!v || calm()) return;
    try { v.muted = true; v.currentTime = 0; v.play()?.catch(() => {}); } catch {}
  }
  function nav(id, { dir = 'forward', replace = false, focus = true } = {}) {
    id = guard(id); if (id === at) return Promise.resolve();
    const cur = history.state || {}, st = replace ? { s: id, n: cur.n ?? 0, prev: cur.prev ?? null } : { s: id, n: (cur.n ?? 0) + 1, prev: at };
    try { history[replace ? 'replaceState' : 'pushState'](st, '', `#${id}`); } catch {}
    depth = st.n; return show(id, dir, { focus });
  }
  function back() {
    if (busy) return;
    const want = parentOf(at), st = history.state || {}; if (!want) return;
    // When the entry behind this one is where Back should go, the browser's own history is used, so the two stay in step.
    if (st.n > 0 && st.prev && guard(st.prev) === st.prev && (st.prev === want || !isStep(at))) history.back();
    else nav(want, { dir: 'back', replace: true });
  }
  addEventListener('popstate', (e) => {
    if (!at || at === 'splash') return;
    for (const dlg of $$('dialog[open]', document)) closeSheet(dlg);
    const st = e.state, want = st?.s || location.hash.slice(1), id = guard(want), n = st?.n ?? 0;
    if (id !== want || !st) try { history.replaceState({ s: id, n, prev: st?.prev ?? null }, '', `#${id}`); } catch {}
    const dir = n < depth ? 'back' : 'forward'; depth = n;
    if (id !== at) show(id, dir);
  });

  function next() {
    if (busy) return;
    if (isQuestion(at) && !answered(d, at)) { shake($('.app-options', screens.get(at))); toast('Choose an answer.'); return; }
    pull();
    if (at === 'safety' && !safetyDone(d)) { shake($('.pt-flags', screens.get(at))); toast('Tick what applies, or None of these.'); return; }
    const to = nextStep(at);
    if (editing && (!to || groupOf(to) !== editing)) return void nav('review');
    if (to) return void nav(to);
    const gap = firstUnanswered(d); if (gap) { toast('One question still needs an answer.'); return void nav(gap, { dir: 'back' }); }
    nav('result');
  }

  // ---- the account: sign up, sign in, sign out
  async function load() {
    d = mendDraft(await store.draft.load(), acc.id, newId());
    mem.clear(); dropMine(); stored = new Set(); wantCam = false; camProblem = '';
    try { await store.prune(d.id); } catch {} // photos from a check-in that was never sent do not stay on the device
    try { stored = new Set(await store.photoViews(d.id)); } catch {}
    try { setSent(await store.mine()); } catch (e) { setSent([]); storageDown(e); }
    push();
  }
  async function enterAccount(account) { acc = account; storageNote.hidden = true; await load(); await nav('home', { replace: true }); }
  // NOTIFICATIONS (push.js). Offered once, when there is something to be told about: after booking, or on Home once a check-in is with the clinic.
  // One button that leads to iOS's own question, where the person says yes or no; the Account screen changes it later.
  async function offerNotices() {
    const from = at; await wait(1600);
    const quiet = () => at === from && !busy && acc && rec && !document.hidden && !document.querySelector('dialog[open]');
    if (!quiet() || !(await notices.shouldOffer().catch(() => false)) || !quiet()) return;
    notices.offered();
    if (await ask('Know when your visit changes.', 'If the clinic books, changes or cancels your visit, we can send you a notification with the day and time. It can show on your locked screen, and never says what the visit is for.', 'Continue', null)) await noticesOn();
  }
  async function noticesOn() {
    try { const now = await notices.turnOn(); toast(now === 'on' ? 'Notifications are on.' : 'Notifications are off. You can change this in Account.', { tone: now === 'on' ? 'good' : undefined, ms: 4200 }); }
    catch { toast('Notifications could not be turned on. You can try again in Account.', { tone: 'warn', ms: 5200 }); }
    paintNotices();
  }
  let toSettings = false; // the person went to the Settings app to allow them: coming back turns them on
  async function changeNotices(opener) {
    if (opener.hasAttribute('aria-busy')) return;
    const now = await notices.state();
    if (now === 'on') { if (await ask('Turn off notifications?', 'This device will no longer tell you when the clinic changes your visit.', 'Turn off', 'Keep them on', opener)) { await notices.turnOff(); paintNotices(); toast('Notifications are off.'); } return; }
    if (now === 'blocked') { if (await ask('Allow notifications in Settings.', 'They are turned off for this app. In Settings, tap Notifications, then Allow Notifications.', 'Open Settings', 'Not now', opener)) { toSettings = true; notices.settings(); } return; }
    if (now === 'off') { opener.setAttribute('aria-busy', 'true'); try { await noticesOn(); } finally { opener.removeAttribute('aria-busy'); } }
  }
  function paintNotices() { notices.state().then((now) => { $('[data-push-row]').hidden = now === 'none'; $('[data-a="push"]').textContent = now === 'on' ? 'On' : 'Off'; }); }
  // A notification was tapped: the newest details, then the visit. With no visit left the person is told what to do next.
  async function openVisit() {
    if (!acc || busy) return;
    await refresh(); if (!acc || busy || isStep(at)) return; // a check-in under way is not interrupted
    for (const dlg of $$('dialog[open]', document)) closeSheet(dlg);
    if (booking() && !confirmed()) await nav('book'); else { await nav('home'); if (rec && !confirmed()) toast('You have no visit booked right now. You can book another time, or call the clinic.', { ms: 6000 }); }
  }
  // Whatever ended the account here (signing out, deleting it, signing out in another tab), this device keeps none of its saved progress.
  function leaveAccount(to = 'signin') {
    notices.release(); acc = null; setSent([]); d = blankDraft(newId()); mem.clear(); dropMine(); stored = new Set(); push(); store.draft.clear();
    for (const f of [joinForm, inForm, finishForm, codeForm, forgotForm, resetForm]) { f.reset(); clearErrors(f); }
    pending = null; resetting = null; showVia();
    return nav(to, { dir: 'back', replace: true });
  }
  const msgOf = (input) => document.getElementById((input.getAttribute('aria-describedby') || '').split(' ')[0]);
  const setError = (input, text) => { if (!input) return; if (text) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); const m = msgOf(input); if (m) m.textContent = text || ''; };
  const clearErrors = (form) => { for (const n of $$('[aria-invalid]', form)) n.removeAttribute('aria-invalid'); for (const m of $$('.app-field-msg', form)) m.textContent = ''; };
  // Shows what is wrong, field by field, and puts the focus on the first one. Gives true when there was nothing to show.
  function showErrors(form, errors, order) {
    clearErrors(form); let first = null;
    for (const k of order) {
      if (!errors[k]) continue;
      if (k === 'clinic' && (form === joinForm || form === finishForm)) { document.getElementById(form === joinForm ? 'pt-clinic-msg' : 'pt-f-clinic-msg').textContent = errors[k]; first ||= $('input[name="clinic"]', form); continue; }
      const input = form.elements[k]; setError(input, errors[k]); first ||= input;
    }
    if (!first) return true;
    shake(first.closest('.app-field, .app-seg, .app-tick, .app-option') || first); first.focus();
    return false;
  }
  const joinForm = document.getElementById('pt-join'), inForm = document.getElementById('pt-signin'), codeForm = document.getElementById('pt-code'), forgotForm = document.getElementById('pt-forgot'), resetForm = document.getElementById('pt-reset'), pwForm = document.getElementById('pt-pw-form'), pwSheet = document.getElementById('pt-pw'), finishForm = document.getElementById('pt-finish'), editForm = document.getElementById('pt-edit-form'), editSheet = document.getElementById('pt-edit');
  // Making an account: the details and a password, then the 6-digit code sent to the email or by text (the code screen).
  // With email the phone box is optional contact; with a mobile number (offered once the service can send texts) it is the sign-in, and no email is asked.
  const via = () => (joinForm.elements.via?.value === 'phone' ? 'phone' : 'email');
  function showVia() {
    const phone = via() === 'phone';
    $('[data-via-email]', joinForm).hidden = phone;
    $('[data-phone-label]', joinForm).textContent = phone ? 'Mobile number' : 'Phone (optional)';
  }
  joinForm.addEventListener('change', (e) => { if (e.target.name === 'via') { clearErrors(joinForm); showVia(); } });
  joinForm.addEventListener('submit', async (e) => {
    e.preventDefault(); if (busy) return;
    const f = joinForm.elements, btn = $('[type="submit"]', joinForm);
    busy = true; btn.setAttribute('aria-busy', 'true');
    try {
      const res = await store.signUp({ via: via(), name: f.name.value, email: f.email.value, phone: f.phone.value, clinic: f.clinic.value, password: f.password.value, consent: f.consent.checked });
      if (res.code) { clearErrors(joinForm); busy = false; await askCode({ ...res.code, from: 'join' }); return; }
      if (!res.ok) { showErrors(joinForm, res.errors, ['name', 'email', 'phone', 'password', 'clinic', 'consent']); return; }
      joinForm.reset(); clearErrors(joinForm); showVia(); await enterAccount(res.account);
    } catch (err) { storageDown(err); } finally { busy = false; btn.removeAttribute('aria-busy'); }
  });
  inForm.addEventListener('submit', async (e) => {
    e.preventDefault(); if (busy) return;
    const { email, password } = inForm.elements, btn = $('[type="submit"]', inForm), gaps = {};
    if (!email.value.trim()) gaps.email = phoneOn ? 'Please add your email or mobile number.' : 'Please add your email.'; if (!password.value) gaps.password = 'Please add your password.';
    if (!showErrors(inForm, gaps, ['email', 'password'])) return;
    busy = true; btn.setAttribute('aria-busy', 'true');
    try {
      const res = await store.signIn(email.value, password.value);
      if (res.code) { clearErrors(inForm); busy = false; await askCode({ ...res.code, from: 'signin' }, true); return; }
      if (!res.ok) { showErrors(inForm, { password: res.error }, ['password']); return; }
      inForm.reset(); clearErrors(inForm); await enterAccount(res.account);
    } catch (err) { storageDown(err); } finally { busy = false; btn.removeAttribute('aria-busy'); }
  });
  // The code screen. A new code can be asked for once a minute (the service allows no more); the link under it goes back to where they came from.
  const cc = (k) => $(`[data-c="${k}"]`, codeForm), again = $('[data-act="code-again"]', codeForm);
  let codeWait = 0, waitTimer = 0; // not 'wait': that name is motion.js's timer, used by the camera
  function cooldown(sec = 60) {
    clearInterval(waitTimer); codeWait = sec;
    const tick = () => { again.disabled = codeWait > 0; again.textContent = codeWait > 0 ? `Send a new code (${codeWait})` : 'Send a new code'; if (codeWait-- <= 0) clearInterval(waitTimer); };
    tick(); waitTimer = setInterval(tick, 1000);
  }
  async function askCode(p, unfinished = false) {
    pending = p; codeForm.reset(); clearErrors(codeForm);
    const phone = p.via === 'phone', where = phone ? phoneText(p.to) : p.to;
    cc('title').textContent = phone ? 'Check your messages.' : 'Check your email.';
    cc('sub').textContent = `${unfinished ? 'This account still needs its code, so we sent a new one' : 'We sent a 6-digit code'} to ${where}. Type it here to finish making your account.`;
    cc('junk').hidden = phone; // a text message has no junk folder
    cc('back').textContent = p.from === 'signin' ? 'Back to sign in' : phone ? 'Change number' : 'Change email';
    cooldown();
    await nav('code');
  }
  codeForm.addEventListener('submit', async (e) => {
    e.preventDefault(); if (busy || !pending) return;
    const input = codeForm.elements.code, btn = $('[type="submit"]', codeForm);
    busy = true; btn.setAttribute('aria-busy', 'true');
    try {
      const res = await store.verifyCode(pending, input.value);
      if (!res.ok) { showErrors(codeForm, { code: res.error }, ['code']); return; }
      pending = null; clearInterval(waitTimer);
      for (const f of [joinForm, inForm, codeForm]) { f.reset(); clearErrors(f); } showVia();
      await enterAccount(res.account);
    } catch (err) { storageDown(err); } finally { busy = false; btn.removeAttribute('aria-busy'); }
  });
  async function sendAgain() {
    if (busy || !pending || codeWait > 0) return; busy = true;
    try { const res = await store.resendCode(pending); toast(res.ok ? 'A new code is on its way.' : res.error, res.ok ? { tone: 'good' } : { tone: 'warn', ms: 5200 }); cooldown(); }
    catch (err) { storageDown(err); } finally { busy = false; }
  }
  // FORGOT PASSWORD: the email (forgotForm), then the emailed code and a new password (resetForm), which signs the person in. Offered once the
  // clinic's email is set up (store.emailReady). A new code can be asked for once a minute.
  store.emailReady().then((on) => { for (const n of $$('[data-forgot]', document)) n.hidden = !on; });
  const resetAgain = $('[data-act="reset-again"]', resetForm);
  let resetWait = 0, resetTimer = 0;
  function resetCooldown(sec = 60) {
    clearInterval(resetTimer); resetWait = sec;
    const tick = () => { resetAgain.disabled = resetWait > 0; resetAgain.textContent = resetWait > 0 ? `Send a new code (${resetWait})` : 'Send a new code'; if (resetWait-- <= 0) clearInterval(resetTimer); };
    tick(); resetTimer = setInterval(tick, 1000);
  }
  const codeLocked = (on) => { const c = resetForm.elements.code; c.readOnly = on; c.closest('.app-field').hidden = on; $('[data-r="junk"]', resetForm).hidden = on; };
  forgotForm.addEventListener('submit', async (e) => {
    e.preventDefault(); if (busy) return;
    const email = forgotForm.elements.email, btn = $('[type="submit"]', forgotForm);
    busy = true; btn.setAttribute('aria-busy', 'true');
    try {
      const res = await store.sendReset(email.value);
      if (!res.ok) { showErrors(forgotForm, { email: res.error }, ['email']); return; }
      resetting = { to: res.to, verified: false }; resetForm.reset(); clearErrors(resetForm); codeLocked(false);
      $('[data-r="sub"]', resetForm).textContent = `If ${res.to} has an account, we just emailed it a 6-digit code. Type it here with your new password.`;
      resetCooldown(); busy = false; await nav('reset');
    } catch (err) { storageDown(err); } finally { busy = false; btn.removeAttribute('aria-busy'); }
  });
  resetForm.addEventListener('submit', async (e) => {
    e.preventDefault(); if (busy || !resetting) return;
    const f = resetForm.elements, btn = $('[type="submit"]', resetForm);
    busy = true; btn.setAttribute('aria-busy', 'true');
    try {
      const res = await store.resetPassword(resetting.to, f.code.value, f.password.value, resetting.verified);
      if (!res.ok) { resetting.verified = res.verified; codeLocked(res.verified); showErrors(resetForm, { [res.field]: res.error }, ['code', 'password']); return; }
      resetting = null; clearInterval(resetTimer); codeLocked(false);
      for (const form of [forgotForm, resetForm, inForm]) { form.reset(); clearErrors(form); }
      await enterAccount(res.account); toast('Your password is changed.', { tone: 'good' });
    } catch (err) { storageDown(err); } finally { busy = false; btn.removeAttribute('aria-busy'); }
  });
  async function resendReset() {
    if (busy || !resetting || resetWait > 0) return; busy = true;
    try { const res = await store.sendReset(resetting.to); toast(res.ok ? 'A new code is on its way.' : res.error, res.ok ? { tone: 'good' } : { tone: 'warn', ms: 5200 }); resetCooldown(); }
    catch (err) { storageDown(err); } finally { busy = false; }
  }
  // CHANGE PASSWORD, in the account (not for an account made with Apple, which has no password).
  async function changePassword(opener) { pwForm.reset(); clearErrors(pwForm); await openSheet(pwSheet, { opener }); }
  pwForm.addEventListener('submit', async (e) => {
    e.preventDefault(); if (busy) return;
    const f = pwForm.elements, btn = $('[type="submit"]', pwForm);
    busy = true; btn.setAttribute('aria-busy', 'true');
    try {
      const res = await store.changePassword(f.current.value, f.password.value);
      if (!res.ok) { showErrors(pwForm, { [res.field]: res.error }, ['current', 'password']); return; }
      pwForm.reset(); await closeSheet(pwSheet); toast('Your password is changed.', { tone: 'good' });
    } catch (err) { toast(err?.code === 'storage' ? err.message : store.STORAGE_MESSAGE, { tone: 'warn', ms: 5200 }); } finally { busy = false; btn.removeAttribute('aria-busy'); }
  });
  // Phone accounts are offered only when the service can send texts (switched on in Supabase): the choice appears, and the sign-in box takes either.
  let phoneOn = false;
  store.phoneReady().then((on) => {
    phoneOn = on; for (const n of $$('[data-phone-only]', document)) n.hidden = !on;
    if (on) { const i = inForm.elements.email; i.type = 'text'; i.setAttribute('inputmode', 'email'); $('[data-in-label]', inForm).textContent = 'Email or mobile number'; }
  });
  // Sign in with Apple: one button on the join and sign-in screens, shown only in an iPhone app build that may use it.
  // Closing Apple's sheet is not an error. A first sign-in goes on to the Finish screen (guard), a returning one straight home.
  async function appleSignIn(btn) {
    if (busy) return; busy = true; btn.setAttribute('aria-busy', 'true');
    try {
      const res = await store.signInWithApple();
      if (res.canceled) return;
      if (!res.ok) { toast(res.error, { tone: 'warn', ms: 5200 }); return; }
      for (const f of [joinForm, inForm]) { f.reset(); clearErrors(f); }
      await enterAccount(res.account);
    } catch (err) { storageDown(err); } finally { busy = false; btn.removeAttribute('aria-busy'); }
  }
  store.appleReady().then((on) => { for (const n of $$('[data-apple]', document)) n.hidden = !on; });
  function paintFinish() {
    if (!acc) return; const f = finishForm.elements;
    if (!f.name.value) f.name.value = acc.name || '';
    if (!f.phone.value) f.phone.value = acc.phone || '';
    document.getElementById('pt-f-hidden').hidden = !isPrivateEmail(acc.email);
    if (acc.clinic) for (const r of $$('input[name="clinic"]', finishForm)) r.checked = r.value === acc.clinic;
  }
  finishForm.addEventListener('submit', async (e) => {
    e.preventDefault(); if (busy) return;
    const f = finishForm.elements, btn = $('[type="submit"]', finishForm);
    busy = true; btn.setAttribute('aria-busy', 'true');
    try {
      const res = await store.finishAccount({ name: f.name.value, phone: f.phone.value, clinic: f.clinic.value, consent: f.consent.checked });
      if (!res.ok) { showErrors(finishForm, res.errors, ['name', 'phone', 'clinic', 'consent']); return; }
      finishForm.reset(); clearErrors(finishForm); acc = res.account; busy = false; await nav('home', { replace: true });
    } catch (err) { storageDown(err); } finally { busy = false; btn.removeAttribute('aria-busy'); }
  });
  for (const form of [joinForm, inForm, finishForm, editForm]) {
    form.addEventListener('input', (e) => { if (e.target.hasAttribute?.('aria-invalid')) setError(e.target, ''); });
    form.addEventListener('change', (e) => { if (e.target.name === 'clinic') { const m = document.getElementById(form === finishForm ? 'pt-f-clinic-msg' : 'pt-clinic-msg'); if (m) m.textContent = ''; } if (e.target.name === 'consent') setError(e.target, ''); });
  }
  bindIndicator(document.getElementById('pt-clinic')); bindIndicator(document.getElementById('pt-f-clinic'));

  // ---- intro
  // Each card's art (components/app/IntroArt.astro) plays by itself when the pager makes the card the current one: its animations are named
  // under .on in styles/app-patient.css, so nothing is started from here.
  const introNext = $('[data-act="intro-next"]'), introPhotos = $$('#pt-pager img');
  const pg = pager(document.getElementById('pt-pager'), { dots: document.getElementById('pt-dots'), onChange: (i) => { introNext.textContent = i === pg.count - 1 ? 'Get started' : 'Next'; } });
  // The first card's photo is fetched with the page and made ready here, while the splash shows, so the card does not arrive empty.
  // The other two wait in the markup (loading="lazy", so they do not hold the first one up) and are fetched as soon as the intro is shown,
  // before anyone can swipe to them. Without this they would still load, only later: when their card is nearly in view.
  introPhotos[0]?.decode?.().catch(() => {});
  // A card whose photo has not arrived yet holds its marks back (.wait), so they are never drawn on an empty arch and their arrival starts
  // when the photo is there. A photo that fails keeps them back: marks with no face under them mean nothing.
  for (const img of introPhotos) {
    if (img.complete && img.naturalWidth) continue;
    const art = img.closest('.pt-art'); art.classList.add('wait');
    img.addEventListener('load', () => art.classList.remove('wait'), { once: true });
  }
  let introWarm = false;
  function warmIntro() { if (introWarm) return; introWarm = true; for (const img of introPhotos.slice(1)) { img.loading = 'eager'; img.decode?.().catch(() => {}); } }

  // ---- home
  const h = (k) => $(`[data-h="${k}"]`);
  function timeline(ol, r) {
    ol.replaceChildren(...timelineOf(r).map((x) => { const li = el('li'); li.dataset.state = x.state; li.append(el('strong', '', x.title), ...x.lines.map((t) => el('small', '', t))); if (x.state === 'done') li.append(el('span', 'sr', 'Done.')); return li; }));
  }
  // The level a record shows: the clinic's own when it chose to share it, otherwise the likely level from the person's answers.
  function levelOf(r0) {
    const s = statusOf(r0), r = readAnswers(r0.answers), w = LIKELY_WORDS[r0.likely] || LIKELY_WORDS.null;
    if (s.shared) return { r, shared: true, value: s.level, of: 4, caption: 'Confirmed', title: levelName(s.level) || `Level ${s.level}`, text: `Confirmed by the clinic. ${PACKAGES[s.level] ? `${PACKAGES[s.level].name}. ` : ''}The clinic goes through this with you at your consultation.`, note: `Your own answers pointed to: ${w.title.toLowerCase()}.` };
    const likely = Number.isInteger(r0.likely) ? r0.likely : null;
    return { r, shared: false, value: likely, of: 3, caption: 'Likely level', title: likely ? `Likely ${levelName(likely)}` : w.title, text: w.text, note: LIKELY_NOTE };
  }
  const START_SUB = h('start-sub').textContent;
  // Home's LVL scene (components/app/HomeLvl.astro): one layer lit at a time, in the order of the method. It only changes while Home is showing,
  // and with less motion it stays on one. On a phone it sits above the greeting; on a tablet it takes the place beside the card.
  const scene = h('scene'), scenePics = $$('.pt-lvl-pic', scene), wideHome = matchMedia('(min-width: 900px)'); let sceneAt = 0, sceneTimer = 0;
  const lightLayer = (n) => { sceneAt = n; scene.dataset.on = String(n); scenePics.forEach((p, i) => p.classList.toggle('on', i === n)); };
  const placeScene = () => { const to = wideHome.matches ? h('steps').parentElement : h('name').closest('.app-stack'); if (scene.parentElement !== to) to.prepend(scene); };
  placeScene(); wideHome.addEventListener('change', placeScene);
  function runScene() {
    scene.classList.toggle('all', calm()); if (calm()) { clearInterval(sceneTimer); sceneTimer = 0; return lightLayer(1); }
    if (sceneTimer) return;
    sceneTimer = setInterval(() => { if (at !== 'home') { clearInterval(sceneTimer); sceneTimer = 0; return; } if (!document.hidden) lightLayer((sceneAt + 1) % scenePics.length); }, 4800);
  }
  function paintHome() {
    h('name').textContent = `${firstName(acc.name) || 'there'}.`;
    const mine = unsent(), now = mine || rec, mode = mine ? 'ready' : d.started ? 'going' : rec ? 'sent' : 'start';
    for (const k of ['start', 'going', 'ready']) h(k).hidden = k !== mode;
    // The clinic confirmed a visit booked by phone or on the website: the card says so and asks for the scan, also when an earlier check-in was sent.
    const conf = confirmed(), cw = conf && statusOf({ booking: conf }), at2 = conf && `Please send your scan before your consultation on ${cw.when} in ${clinicOf(conf.clinic)?.city}.`; if (conf && mode === 'sent') h('start').hidden = false;
    h('start-title').textContent = conf ? 'Your booking is confirmed.' : 'Find your likely LVL level.';
    h('start-sub').textContent = conf ? `${at2} It takes a face scan and ten quick questions.` : START_SUB; h('start-go').textContent = conf ? 'Start your scan' : 'Start check-in';
    h('going-title').textContent = conf ? 'Booking confirmed. Please finish your scan.' : 'Pick up where you left off.';
    h('ready-title').textContent = conf ? 'Your booking is confirmed.' : 'Your likely level is ready.';
    const showSent = !!rec && (mode === 'sent' || statusOf(shown).booked || !!planRec); h('sent').hidden = !showSent; // a new check-in under way does not hide a booking or a plan
    if (mode === 'going') { const p = draftProgress(d, have().length); ring(h('ring'), p, { label: `${Math.round(p * 100)}%` }); }
    if (mode === 'ready') { const b = booking(); h('ready-sub').textContent = conf ? at2 : b ? 'It is not sent yet. Send it to the clinic, to go with the consultation you have booked.' : 'It is not sent yet. Book your consultation and the clinic gets your scan, your answers and your level.'; h('ready-book').textContent = conf ? 'Send your scan' : b ? 'Send it to the clinic' : 'Book your consultation'; }
    if (showSent) { const s = statusOf(shown); h('sent-title').textContent = s.booked ? 'Your consultation is booked.' : s.past ? statusLine(shown) : s.reviewed ? 'The clinic has reviewed it.' : 'The clinic has it.'; h('sent-sub').textContent = nextWords(shown); timeline(h('timeline'), shown); h('plan').hidden = !planRec; h('plan').textContent = planRec && planRec !== rec ? 'See your earlier plan' : 'See your plan'; h('book').textContent = conf ? 'See your booking' : s.booked ? 'Change your booking' : s.past ? 'Book another visit' : 'Book your consultation'; }
    // Beside the card on a tablet: the LVL scene, large until something is sent, then small above the steps and the result.
    scene.classList.toggle('small', !!now); runScene(); h('steps').hidden = !rec; if (rec) timeline(h('timeline-wide'), shown);
    h('result').hidden = !now; h('again').hidden = !rec || d.started || !!conf;
    if (now) { const l = levelOf(now); h('result-title').textContent = l.title; ring(h('result-ring'), l.value === null ? 0 : l.value / l.of, { label: l.value === null ? '?' : String(l.value) }); }
  }
  async function refresh() {
    const was = rec ? statusOf(shown).status : null, wasId = rec?.id, planWas = planRec?.id, confWas = !!confirmed();
    let list; try { list = await store.mine(); } catch { return; }
    storageNote.hidden = true;
    if (!acc) return;
    setSent(list);
    if (rec && rec.id === wasId && planRec && planRec.id !== planWas) toast('Your LVL plan is ready. Open it from Home.', { tone: 'good', ms: 5200 });
    else if (confirmed() && !confWas) toast('Your booking is confirmed. Please send your scan.', { tone: 'good', ms: 5200 });
    else if (rec && rec.id === wasId) { const now = statusOf(shown); if (now.status !== was && now.status !== 'past') toast(now.status === 'booked' ? statusLine(shown) : now.status === 'reviewed' ? 'The clinic has reviewed your check-in.' : 'Your status changed.', { tone: 'good', ms: 4200 }); }
    if (at === 'home') paintHome(); else if (at === 'result') { if (current()) paintResult({ quiet: true }); else nav('home', { dir: 'back', replace: true }); }
    else if (at === 'idea') { if (ideaNow()) paintIdea(); else nav(current() ? 'result' : 'home', { dir: 'back', replace: true }); }
    else if (at === 'plan') { if (planRec) paintPlan(); else nav('home', { dir: 'back', replace: true }); }
    else if (at === 'book') { if (!current()) nav('home', { dir: 'back', replace: true }); else if (!hl.open && !busy && !paid()) paintBook({ quiet: true }); }
  }
  async function startOver(opener) {
    if (!(await ask('Start over?', 'Your photos and answers so far are removed.', 'Start over', 'Keep going', opener))) return;
    const old = d.id; d = blankDraft(newId(), acc.id); mem.clear(); dropMine(); stored = new Set(); push(); await store.draft.clear();
    store.removePhoto(old).catch(() => {});
    if (at === 'home') paintHome();
  }

  // ---- photos
  const camEl = document.getElementById('pt-cam'), c = (k) => $(`[data-c="${k}"]`, camEl);
  const view = c('view'), video = $('video', view), still = c('still'), oval = c('oval'), cue = c('cue'), sayEl = c('say'), sayText = c('say-text'), intro = c('intro'), adviceEl = c('advice'), file = c('file'), pose = c('pose'), poseClip = c('pose-clip'), mini = c('mini');
  const camOn = $('[data-act="cam-on"]', camEl), shoot = $('[data-act="shoot"]', camEl), flip = $('[data-act="flip"]', camEl), pick = $('[data-act="pick"]', camEl), camNext = $('[data-act="cam-next"]', camEl);
  let mode = 'off', retaking = false, wantCam = false, watching = 0, said = '', saidAt = 0, camProblem = '';
  // The camera stopped by itself: back to the start panel, with "Try again" and "Choose a photo".
  const camera = createCamera(video, () => { wantCam = false; camProblem = CAMERA_WORDS.ended; watching++; point(''); if (at === 'photos') showView(); });

  // An address for <img>. A picture taken on this page comes from memory; one from before a reload comes from the device.
  async function urlOf(v) {
    if (mem.has(v)) { if (!mine.has(v)) mine.set(v, URL.createObjectURL(mem.get(v))); return mine.get(v); }
    if (!stored.has(v)) return null;
    try { return await store.photoUrl(d.id, v); } catch { return null; }
  }
  function dropMine(v) { for (const [k, u] of mine) if (!v || k === v) { URL.revokeObjectURL(u); mine.delete(k); } }

  // The one line of guidance at the top of the camera. A new line fades in; the same line again does nothing.
  const tell = (text, good = false) => {
    const now = performance.now();
    adviceEl.classList.toggle('good', good); view.classList.toggle('good', good); shoot.classList.toggle('ready', good);
    if (text === said) return;
    if (now - saidAt < 900 && mode === 'live' && said) return; // the line does not flicker while the face moves
    said = text; saidAt = now; adviceEl.textContent = text;
    if (!calm()) replay(adviceEl, 'swap');
  };
  // The small arrow beside the oval: which way to turn ('left', 'right', 'down' or '' for none), on the screen as the person sees it.
  // The front camera is shown as a mirror, so the person's own left is the left of the screen; the back camera is not.
  const point = (dir) => { if (dir && dir !== 'down' && !camera.mirrored) dir = dir === 'left' ? 'right' : 'left'; if (cue.dataset.dir !== dir) cue.dataset.dir = dir; };
  const wayOf = (v, a) => {
    if (a.ok || !v.turn) return '';
    const side = v.turn < 0 ? 'left' : 'right';
    return /less/i.test(a.say || '') ? (side === 'left' ? 'right' : 'left') : side;
  };
  // THE GUIDE. Before the first try at each angle, a person shows how, with two short steps; the camera waits until "I'm ready". Then the clip
  // plays on, small, beside the oval. A tap on it opens the guide again. Each angle opens its guide once per check-in (a retake goes straight to the camera).
  const guided = new Set(); let posing = false;
  function setClip(box, v) {
    const n = $('video', box), { clip, still } = v.pose;
    if (n.getAttribute('src') !== clip) { n.poster = still; n.src = clip; }
    // The clip turns the way the person sees themselves turn: a mirror with the front camera, the other way round with the back one.
    n.classList.toggle('flip', !!v.turn && !!v.pose.flip === camera.mirrored); return n;
  }
  const play = (n) => { if (!calm()) n.play()?.catch(() => {}); };
  function closePose() { posing = false; camEl.dataset.pose = ''; pose.hidden = mini.hidden = true; for (const n of [$('video', pose), $('video', mini)]) n.pause(); }
  function openPose({ focus = true } = {}) {
    const v = viewOf(d.view); posing = true; watching++; setHold(0); point('');
    c('pose-h').textContent = v.pose.title; c('pose-steps').replaceChildren(...v.pose.steps.map((t) => el('li', '', t)));
    camEl.dataset.pose = 'on'; pose.hidden = false; mini.hidden = true; $('video', mini).pause(); shoot.disabled = true;
    const n = setClip(poseClip, v); try { n.currentTime = 0; } catch {} play(n);
    if (focus) $('[data-act="pose-go"]', pose).focus({ preventScroll: true });
  }
  // The small clip in the corner, then the camera starts looking.
  function startWatch() {
    posing = false; const v = viewOf(d.view); guided.add(v.id); const big = $('video', pose), from = pose.hidden ? null : poseClip.getBoundingClientRect(), small = setClip(mini, v);
    try { small.currentTime = pose.hidden ? 0 : big.currentTime; } catch {}
    camEl.dataset.pose = ''; pose.hidden = true; big.pause(); mini.hidden = false; play(small); shoot.disabled = false;
    if (from?.width && !calm() && mini.animate) {
      const to = mini.getBoundingClientRect(), k = from.width / to.width;
      mini.animate([{ transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${k})` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    }
    said = ''; tell(v.how); setHold(0); watch();
  }
  // THE SCAN. While the live view shows, the detector looks at it a few times a second and says where to turn. When the head is where this
  // angle wants it, the ring around the oval fills; held there for a moment, the photo takes itself, with a sound (the person may be looking away
  // from the screen). Looking down has no pose to find: a short count fills the ring instead. Without the detector, the button is the way.
  // The button always works.
  // The looking-down photo has no face to aim at: the words show for 4 seconds, so there is time to lower the phone, then it counts down 3, 2, 1.
  const HOLD_MS = 900, DOWN_MS = 7000;
  const setHold = (k) => { oval.style.setProperty('--hold', String(Math.max(0, Math.min(1, k)))); };
  async function watch() {
    const my = ++watching, v = viewOf(d.view), memo = {}, began = performance.now(); let since = 0;
    setHold(0); point(v.down ? 'down' : '');
    const det = await detectorOnceDrawn(); if (my !== watching) return;
    while (my === watching && mode === 'live') {
      if (video.readyState >= 2 && !document.hidden) {
        const r = det ? await det.check(video) : null; if (my !== watching || mode !== 'live') break;
        let ok = false, say = v.how;
        if (v.down) {
          const left = DOWN_MS - (performance.now() - began);
          if (r?.light === 'dark') { say = 'It is too dark. Face a window or a lamp.'; since = 0; }
          else { ok = left <= 3000; say = left > 3000 ? v.how : `Hold still. ${Math.max(1, Math.ceil(left / 1000))}`; }
          setHold(ok ? 1 - Math.max(0, left) / 3000 : 0); point(left > 3000 ? 'down' : '');
          tell(say, ok);
          if (ok && left <= 0) { await takePhoto(); break; }
        } else if (r) {
          const a = aim(r, v, memo); ok = a.ok; say = a.say || v.how;
          if (ok) since ||= performance.now(); else since = 0;
          const k = since ? (performance.now() - since) / HOLD_MS : 0; setHold(k); point(wayOf(v, a));
          tell(say, ok);
          if (k >= 1) { await takePhoto(); break; }
        } else { tell(v.how); }
      }
      await wait(det ? 120 : 250);
    }
  }
  // A short soft tone and a tap on the phones that have one, when a photo is taken. Made on a tap first (Start the scan), as phones require.
  let audio = null;
  const wakeSound = () => { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.(); } catch { audio = null; } };
  function chime() {
    try { navigator.vibrate?.(30); } catch {}
    if (!audio) return; // also with less motion: at a side angle the sound is how the person knows it is done
    try {
      const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(1320, t + 0.12);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.4);
    } catch {}
  }
  async function paintThumbs() {
    const got = have();
    for (const b of $$('[data-view]', camEl)) {
      const v = b.dataset.view, url = got.includes(v) ? await urlOf(v) : null; let img = $('img', b);
      if (url) { if (!img) { img = el('img'); img.alt = ''; b.prepend(img); } if (img.src !== url) img.src = url; } else img?.remove();
      b.classList.toggle('done', !!url); if (v === d.view) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      b.setAttribute('aria-label', `${viewOf(v).name}: ${url ? 'taken' : 'not taken yet'}`);
    }
    // Next (this angle has its photo) or Skip (it has none) moves on to the next angle still to take; on the last one it is Done.
    const taken = got.includes(d.view) && !retaking;
    camNext.textContent = otherMissing() ? (taken ? 'Next' : 'Skip') : taken ? 'Done' : 'Skip';
  }
  // The next angle without a photo, other than the one on show (after it in the row, else from the start), or null.
  const otherMissing = () => { const rest = viewIds.filter((x) => x !== d.view && !have().includes(x)); return rest.find((x) => viewIds.indexOf(x) > viewIds.indexOf(d.view)) || rest[0] || null; };
  // The button beside the shutter. Before any photo, with the camera not started, Skip leaves the photo step (it asks first).
  async function camForward(opener) {
    const to = otherMissing();
    if (!to || (mode === 'off' && !have().length)) return photosDone(opener);
    retaking = false; d.view = to; push();
    if (wantCam && !camera.live) await startCamera(); else await showView({ focus: true });
  }
  const missingAfter = (id) => { const rest = viewIds.filter((x) => !have().includes(x)); return rest.find((x) => viewIds.indexOf(x) > viewIds.indexOf(id)) || rest[0] || null; };
  // Puts the camera screen in one of three states for the view that is selected: the photo that was kept, the live camera, or the start panel.
  async function showView({ focus = false } = {}) {
    const v = viewOf(d.view), got = have(), kept = got.includes(v.id) && !retaking; let showHow = false; closePose();
    c('name').textContent = v.name; c('count').textContent = `${viewIds.indexOf(v.id) + 1} of ${viewIds.length}`; shoot.setAttribute('aria-label', `Take the photo: ${v.name}`);
    watching++; point(''); said = ''; tell('', false);
    if (kept) {
      mode = 'kept'; const url = await urlOf(v.id);
      if (url) still.src = url; still.alt = `Your photo: ${v.name}`;
      tell(got.length === viewIds.length ? `All ${viewIds.length} angles kept.` : 'Kept.', true);
      if (got.length === viewIds.length) stopCamera();
    } else if (camera.live) { mode = 'live'; showHow = !retaking && !guided.has(v.id); }
    else {
      mode = 'off'; tell(v.how);
      sayText.textContent = camProblem || (hasCamera() ? '' : CAMERA_WORDS.unsupported); sayText.hidden = !sayText.textContent; // nothing to say but the button, unless something is wrong
      camOn.hidden = !hasCamera(); camOn.textContent = camProblem ? 'Try again' : have().length ? 'Go on' : 'Start';
    }
    // The short guide shows before the first photo, while nothing is wrong. After a problem the panel says what happened instead.
    intro.hidden = mode !== 'off' || !!sayText.textContent; camEl.dataset.intro = intro.hidden ? '' : 'on';
    camEl.dataset.mode = mode; view.classList.toggle('mirror', mode === 'live' && camera.mirrored);
    video.hidden = mode !== 'live'; cue.hidden = mode !== 'live'; oval.hidden = mode !== 'live'; still.hidden = mode !== 'kept'; sayEl.hidden = mode !== 'off';
    flip.hidden = !(mode === 'live' && camera.canFlip); shoot.disabled = mode !== 'live';
    pick.textContent = mode === 'kept' ? 'Retake' : 'Choose a photo';
    d.view = v.id; if (mode === 'live') { if (showHow) openPose({ focus: false }); else startWatch(); }
    await paintThumbs(); save();
    if (focus) (posing ? $('[data-act="pose-go"]', pose) : mode === 'kept' ? camNext : mode === 'live' ? shoot : camOn.hidden ? pick : camOn).focus({ preventScroll: true });
  }
  // THE FACE DETECTOR NEVER STARTS BEFORE THE CAMERA IS SHOWING. Setting the detector up (scan.js) keeps this page's one thread busy for a second
  // or more, and a camera asked for in that time does not come on until it is over: measured, that made the camera seconds late. So the detector
  // is first asked for only once the live picture has been drawn. Do not warm it up earlier: a person can tap Start at any moment.
  let detAsked = false;
  const drawn = () => new Promise((done) => { const t = setTimeout(done, 1000); requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); done(); }, 200))); });
  const detectorOnceDrawn = async () => { if (!detAsked) { await drawn(); detAsked = true; } return loadDetector(); };
  async function startCamera({ focus = true } = {}) {
    if (!hasCamera()) { camProblem = CAMERA_WORDS.unsupported; return showView({ focus }); }
    wantCam = true; camProblem = ''; view.setAttribute('aria-busy', 'true'); said = ''; tell('Starting the camera.');
    // A camera that never answers (some phones, some web views) must not leave the person waiting: after 20 seconds it counts as not started.
    let slow; const late = new Promise((_, no) => { slow = setTimeout(() => no({ code: 'other' }), 20000); });
    const starting = camera.start(); starting.catch(() => {});
    wakeSound(); // after the camera has been asked for, so the sound never holds it up; still inside the tap, which the sound needs
    try { const on = await Promise.race([starting, late]); if (!on) return; if (at !== 'photos') { camera.stop(); return; } }
    catch (e) { wantCam = false; camera.stop(); camProblem = CAMERA_WORDS[e?.code] || CAMERA_WORDS.other; }
    finally { clearTimeout(slow); view.removeAttribute('aria-busy'); }
    await showView({ focus });
    if (camera.live) detectorOnceDrawn();
  }
  function stopCamera() { watching++; camera.stop(); point(''); }
  function enterPhotos() { retaking = false; if (!have().length) guided.clear(); if (!viewIds.includes(d.view)) d.view = 'front'; if (have().includes(d.view)) d.view = missingAfter(d.view) || d.view; if (wantCam && have().length < viewIds.length) startCamera({ focus: false }); else showView(); }
  function leavePhotos() { stopCamera(); closePose(); retaking = false; mode = 'off'; }

  // Keeps one photo: in memory for this page, and on the device so it survives a reload. A storage problem is said once and the photo stays in memory.
  async function keep(v, source) {
    let blob;
    try { blob = await shrink(source); } catch (e) { toast(e?.code === 'photo' ? e.message : PHOTO_MESSAGE, { tone: 'warn', ms: 4200 }); return false; }
    dropMine(v); mem.set(v, blob);
    try { await store.putPhoto(d.id, v, blob); stored.add(v); storageNote.hidden = true; } catch (e) { stored.delete(v); storageDown(e); }
    return true;
  }
  // After a photo is kept it shows for a moment, then the next one that is missing comes up by itself.
  async function kept(v) {
    retaking = false; await showView({ focus: true });
    const to = missingAfter(v); if (!to) return;
    await wait(calm() ? 500 : 850);
    if (at !== 'photos' || d.view !== v || mode !== 'kept') return;
    d.view = to; if (wantCam && !camera.live) await startCamera(); else await showView({ focus: true });
  }
  // The face in the oval shrinks into its place in the row of six at the top: a circle cut from the middle of the photo just taken.
  function flyTo(src, v) {
    const to = $(`[data-view="${v}"]`, camEl), box = view.getBoundingClientRect(), o = oval.getBoundingClientRect();
    if (!to || calm() || !to.animate || !o.width || !box.width) return;
    const end = to.getBoundingClientRect(); if (!end.width) return;
    const side = Math.round((o.width / box.width) * src.width), pic = document.createElement('canvas'); pic.width = pic.height = 200;
    const sx = (src.width - side) / 2, sy = Math.max(0, ((o.top + o.height / 2 - box.top) / box.height) * src.height - side / 2);
    try { pic.getContext('2d').drawImage(src, sx, Math.min(sy, src.height - side), side, side, 0, 0, 200, 200); } catch { return; }
    const size = o.width, x0 = o.left, y0 = o.top + (o.height - size) / 2, k = end.width / size;
    pic.className = 'pt-fly';
    Object.assign(pic.style, { left: `${x0}px`, top: `${y0}px`, width: `${size}px`, height: `${size}px` }); camEl.append(pic);
    const flipX = view.classList.contains('mirror') ? -1 : 1;
    pic.animate([
      { transform: `translate(0, 0) scale(${flipX}, 1)`, opacity: 1 },
      { transform: `translate(0, -8px) scale(${1.03 * flipX}, 1.03)`, opacity: 1, offset: 0.18 },
      { transform: `translate(${end.left + end.width / 2 - (x0 + size / 2)}px, ${end.top + end.height / 2 - (y0 + size / 2)}px) scale(${k * flipX}, ${k})`, opacity: 0.9 }, // origin: the middle (CSS)
    ], { duration: 640, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'forwards' }).finished.finally(() => pic.remove());
  }
  async function takePhoto() {
    if (mode !== 'live' || posing || shoot.disabled) return;
    const box = view.getBoundingClientRect(), shot = camera.grab(box.width / box.height);
    if (!shot) { said = ''; tell('The camera is not ready yet. Try again in a moment.'); return; }
    shoot.disabled = true; flash(c('flash')); chime(); setHold(0); replay(oval, 'snap'); flyTo(shot, d.view);
    const v = d.view, ok = await keep(v, shot);
    shot.width = shot.height = 0; shoot.disabled = mode !== 'live' || posing;
    if (ok && at === 'photos') await kept(v);
  }
  async function pickPhoto() {
    const f = file.files?.[0]; file.value = ''; if (!f) return;
    const v = d.view; view.setAttribute('aria-busy', 'true');
    const ok = await keep(v, f); view.removeAttribute('aria-busy');
    if (ok && at === 'photos') await kept(v);
  }
  async function photosDone(opener) {
    const n = have().length;
    if (n < viewIds.length && !(await ask(n ? `Go on with ${n} of ${viewIds.length} photos?` : 'Go on without photos?', `The clinic sees more with all ${viewIds.length}.`, 'Go on', 'Add photos', opener))) return;
    if (at === 'photos') next();
  }

  // ---- what will be sent
  const r = (k) => $(`[data-r="${k}"]`);
  async function paintReview() {
    pull(); const got = have(), thumbs = [];
    for (const v of VIEWS) { const url = got.includes(v.id) ? await urlOf(v.id) : null, t = el('div', `app-thumb${url ? ' done' : ''}`); if (url) { const img = el('img'); img.alt = `Your photo: ${v.name}`; img.src = url; t.append(img); } t.append(el('span', '', v.short)); thumbs.push(t); }
    r('photos').replaceChildren(...thumbs);
    r('n-photos').textContent = `${got.length} of ${viewIds.length}`;
    r('n-checks').textContent = `${answeredCount(d)} of ${GROUPS.checks.length}`; { const u = unsent(); r('n-level').textContent = u ? levelOf(u).title.replace(/^Likely /, '') : ''; }
    r('n-safety').textContent = d.safety.length ? `${d.safety.length} ticked` : 'None ticked';
  }
  // Sends the check-in: the photos, then the answers, so the clinic never sees one without the other. Only the booking screen calls it.
  // When it fails nothing is lost: the answers are still on this device and the photos too, and the same check-in is sent again (same id).
  async function sendCheckIn(clinic) {
    pull();
    for (const [v, blob] of mem) if (!stored.has(v)) { await store.putPhoto(d.id, v, blob); stored.add(v); }
    stored = new Set(await store.photoViews(d.id)); // what is really there, so the record never lists a photo that is not there
    updateSent(await store.put({ ...unsent(clinic), photos: viewIds.filter((v) => stored.has(v)) })); storageNote.hidden = true;
    await store.draft.clear();
    d = blankDraft(newId(), acc.id); mem.clear(); dropMine(); stored = new Set(); wantCam = false; push();
  }

  // ---- the result, in two beats: the rings fill to their level and the number counts in; only then do the words arrive, so the
  // headline never gives the number away. Read again whenever the clinic changes the record (quiet: nothing is played twice for the same level).
  const s = (k) => $(`[data-s="${k}"]`);
  function paintResult({ quiet = false } = {}) {
    const c = current(); if (!c) return; const mine = c !== rec, l = levelOf(c);
    s('title').textContent = l.title; s('text').textContent = l.text; s('note').textContent = l.note; s('status').textContent = mine ? (confirmed() ? 'Not sent yet. Your booking is confirmed, so you can send it now.' : 'Not sent yet. It goes with your booking.') : statusLine(shown);
    s('key').replaceChildren(...l.r.layers.map((x) => { const li = el('li'); li.dataset.layer = x.id; li.append(el('i'), el('span', '', x.name), el('b', '', x.level === null ? noLevel : levelNames[x.level])); return li; }));
    const sig = `${c.id}:${l.shared}:${l.value}:${l.r.code || ''}`; if (quiet && s('rings').dataset.sig === sig) return;
    s('rings').dataset.sig = sig;
    // One next step: the clinic's plan once it is shared, else the likely plan (which leads to booking), else booking.
    const idea = !c.plan && !!ideaNow(); s('plan-btn').hidden = !c.plan; s('idea-btn').hidden = !idea; s('book-btn').hidden = idea; s('book-btn').textContent = bookWords(); s('done-btn').hidden = mine;
    const hold = calm() ? 0 : 260; // the screen is still arriving
    reveal(s('rings'), { layers: l.r.layers.map((x) => ({ id: x.id, level: x.level, pct: x.pct })), value: l.value, caption: l.caption, words: 'Not sure yet', wait: hold, label: `${l.title}. ${l.r.layers.map((x) => `${x.name}: ${x.level === null ? noLevel : levelNames[x.level]}`).join('. ')}.` });
    if (calm()) return;
    const late = [s('key'), ...s('words').children, $('[data-screen="result"] .app-actions')]; // Done arrives with the words: nothing to press until the result has been shown
    late.forEach((n, i) => { for (const an of n.getAnimations()) an.cancel(); try { n.animate([{ opacity: 0, transform: 'translate3d(0, 14px, 0)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay: hold + REVEAL_MS - 150 + i * 90, easing: EASE.out, fill: 'backwards' }); } catch {} });
  }

  // ---- the likely plan, from the person's own answers. Gone once the clinic has shared its own level or plan: then only the clinic's counts.
  function ideaNow() { const c = current(); return c && !c.plan && !statusOf(c).shared ? planIdea(c) : null; }
  // What the button to the booking screen says.
  function bookWords() { return booking() ? (unsent() ? 'Send your scan' : 'See your booking') : statusOf(shown).past ? 'Book another visit' : 'Book your consultation'; }
  function paintIdea() {
    const p = ideaNow(), i = (x) => $(`[data-i="${x}"]`); if (!p) return;
    i('title').textContent = `Your likely treatment${p.treatments.length > 1 ? 's' : ''}`; i('over').textContent = `For ${levelName(p.level)}. ${p.over}. The clinic confirms it with you.`;
    const dot = (x) => { const n = el('span', 'pt-step', x.verb); n.dataset.layer = x.id; return n; }, card = (slug) => $(`template[data-product="${slug}"]`).content.cloneNode(true).firstElementChild;
    i('treatments').replaceChildren(...p.treatments.map((x) => {
      const li = card(x.slug), text = li.querySelector('.pt-idea-text'), steps = el('p', 'pt-idea-steps');
      if (x.maybe) text.prepend(el('span', 'app-chip', 'Possibly')); if (x.amount) text.append(el('p', 'pt-idea-amount', x.amount)); if (x.where) text.append(el('p', '', x.where));
      steps.append(...x.steps.filter((y) => y.id !== 'skin').map(dot)); if (steps.childElementCount) text.append(steps); return li;
    }));
    i('steps').replaceChildren(...p.steps.map((x) => { const li = el('li'); li.append(dot(x), el('p', '', `${x.does}.`), el('p', 'pt-why-with', x.products.map((y) => card(y).dataset.name).join(', '))); return li; }));
    $('.pt-why').open = false;
    i('amounts').hidden = !p.treatments.some((x) => x.amount);
    i('notes').hidden = !p.notes.length; i('notes').replaceChildren(...p.notes.map((t) => el('p', 'app-note', t)));
    i('book').textContent = bookWords(); i('done').hidden = !!unsent();
  }

  // ---- booking the consultation. The clinic's own HighLevel page opens over the app: the time is picked and the deposit paid there (highlevel.js).
  // paid is the note kept from the moment that page says it is booked until the clinic has the check-in with its time, so a lost connection or a
  // closed app never makes anyone pay twice: { clinic, date, time, free }. free: the times that were free just before, to ask which one they booked.
  const k = (x) => $(`[data-k="${x}"]`), bookForm = k('form'), bookSeg = bindIndicator(k('clinics')), hl = document.getElementById('pt-hl');
  let real = null, loadingFor = ''; // real: the clinic's free times, null while they load
  const two = (n) => String(n).padStart(2, '0'), isoOf = (t) => `${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())}`;
  const picked = (name) => $(`input[name="${name}"]:checked`, bookForm)?.value || '', kClinic = () => picked('k-clinic'), clinicOf = (id) => clinics.find((x) => x.id === id);
  // Six weeks from the clinic's own today: a phone in another time zone may already be on the next day, or still on the last one.
  function nextDays(clinic) { const [y, m, day] = clinicNow(clinic).slice(0, 10).split('-').map(Number); return Array.from({ length: 42 }, (_, i) => new Date(y, m - 1, day + i, 12)); }
  const confirmed = () => { const v = store.confirmed(); return v && !visitOver(v) && !statusOf(shown).booked ? v : null; }; // a visit staff confirmed that still waits for the scan
  const booking = () => (statusOf(shown).booked ? visit.booking : confirmed()); // the visit still ahead, on whichever check-in it was made
  // Booked and paid on the clinic's page, but not finished here. When only the time is missing and the clinic has booked or confirmed the visit meanwhile, that counts.
  const paid = () => { const p = acc && current() ? store.paid.load(acc.id) : null; return p && !p.time && booking() ? null : p; };
  const callLink = (id) => { const c = clinicOf(id), a = el('a', 'app-link', c?.phone || ''); a.href = `tel:${c?.tel || ''}`; return a; };
  async function loadTimes() {
    const clinic = kClinic(), days = nextDays(clinic); real = null; loadingFor = clinic; bookNote();
    const got = await freeTimes(clinic, isoOf(days[0]), isoOf(days.at(-1)));
    if (loadingFor === clinic && kClinic() === clinic) { real = got; bookNote(); } // else the person chose the other clinic meanwhile
  }
  // The line under the deposit: loading, a failure, nothing to book online (with the clinic's number), or the first free time.
  function bookNote() {
    const c = clinicOf(kClinic()), note = k('pick'), first = real?.ok ? [...real.times.keys()].sort()[0] : null, open = !!first && c.paysOnline;
    if (!real) note.replaceChildren('Looking for the next free time\u2026');
    else if (!real.ok) { const b = el('button', 'app-link', 'Try again'); b.type = 'button'; b.dataset.act = 'book-reload'; note.replaceChildren('The clinic\u2019s times could not be loaded. ', b, ' or call ', callLink(c.id), '.'); }
    else if (!open) note.replaceChildren(c.paysOnline ? `${c.city} has no free times online right now. Please call ` : `${c.city} does not take bookings online yet. Please call `, callLink(c.id), ' to book.');
    else note.replaceChildren('Next free time: ', el('b', '', `${dayWords(first)}, ${timeWords(real.times.get(first)[0])}`));
    if (k('start').hidden) return;
    k('send').disabled = !open; k('actions').hidden = !!real && !open;
  }
  function drawDays(p) {
    const days = nextDays(p.clinic), pads = Array.from({ length: days[0].getDay() }, () => { const i = el('i'); i.setAttribute('aria-hidden', 'true'); return i; });
    k('days').replaceChildren(...pads, ...days.map((t, i) => {
      const iso = isoOf(t), open = !!p.free?.[iso]?.length, lab = el('label'), inp = el('input'), sp = el('span');
      inp.type = 'radio'; inp.name = 'k-day'; inp.value = iso; inp.disabled = !open;
      inp.setAttribute('aria-label', `${t.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' })}${open ? '' : ', no times'}`);
      if (i === 0 || t.getDate() === 1) sp.append(el('small', '', t.toLocaleDateString('en-CA', { month: 'short' }).replace('.', '')));
      sp.append(String(t.getDate())); lab.append(inp, sp); return lab;
    }));
    k('times').replaceChildren();
  }
  function drawTimes(p) {
    k('times').replaceChildren(...(p?.free?.[picked('k-day')] || []).map((t) => { const lab = el('label'), inp = el('input'); inp.type = 'radio'; inp.name = 'k-time'; inp.value = t; lab.append(inp, el('span', '', timeWords(t))); return lab; }));
  }
  // Four faces: to book; booked and paid, but the time or the sending is still missing; booked; booked with a new check-in to send.
  async function paintBook({ quiet = false } = {}) { // quiet: the clinic the person picked on this screen stays
    const p = paid(), b = p ? null : booking(), conf = b && confirmed(), st = statusOf(conf ? { booking: conf } : shown), mine = !!unsent(), asks = !!p && !p.time;
    k('done').hidden = !b; bookForm.hidden = !!b; k('start').hidden = !!p || !!b; k('chooser').hidden = !asks; k('sending').hidden = !!p || !!b || !mine; k('err').textContent = '';
    k('h').textContent = conf ? 'Your booking is confirmed.' : b ? 'Your consultation.' : asks ? 'Which time did you book?' : p ? 'One last step.' : st.past ? 'Book another visit.' : 'Book your consultation.';
    k('sub').hidden = !!b; k('sub').textContent = asks ? `The time in ${clinicOf(p.clinic)?.city || 'the clinic'}, so your scan goes with your visit.` : p ? 'Your visit is booked. Your scan still has to reach the clinic.' : 'Thirty minutes, in person, to confirm your level and plan.';
    k('actions').hidden = false; k('send').disabled = false; k('send').hidden = !!b && !mine; k('leave').hidden = !b;
    k('send').textContent = conf ? 'Send your scan' : b || (p && !asks) ? 'Send to the clinic' : asks ? 'Save this time' : 'Choose a time and pay';
    if (b) {
      k('when').textContent = st.when; k('where').textContent = st.where;
      k('with').replaceChildren(conf ? (mine ? 'Please send your scan, so the clinic has it before your visit. ' : 'Please do your scan from Home, so the clinic has it before your visit. ') : mine ? 'Your new check-in is not sent yet. Send it to go with this visit. ' : 'The clinic has your check-in. ', 'To move or cancel your visit, call ', callLink(b.clinic), '.');
    } else if (asks) { drawDays(p); } else if (!p) {
      const id = (quiet && kClinic()) || (unsent() ? acc?.clinic : rec?.clinic) || acc?.clinic, c = clinicOf(id) || clinics[0];
      $(`input[name="k-clinic"][value="${c.id}"]`, bookForm).checked = true; bookSeg?.update?.(); await loadTimes();
    }
  }
  bookForm.addEventListener('change', (e) => { k('err').textContent = ''; if (e.target.name === 'k-clinic') loadTimes(); else if (e.target.name === 'k-day') drawTimes(paid()); });
  // Opens the clinic's page and waits until it says the visit is booked, or it is closed.
  async function openBooking(btn) {
    const c = clinicOf(kClinic()); if (!c?.paysOnline || !real?.ok || !real.times.size) return;
    const free = Object.fromEntries(real.times), view = $('.pt-hl-view', hl), frame = $('iframe', hl); let sentIn = false, done = false;
    $('[data-hl="note"]', hl).textContent = `This is the clinic\u2019s own booking page. Please leave health details out: your scan already has them.${otherZone(c.id) ? ' It shows times in your phone\u2019s time zone.' : ''}`;
    view.setAttribute('aria-busy', 'true'); frame.onload = () => view.removeAttribute('aria-busy');
    const page = openCalendar(frame, c, {
      onSent: () => { sentIn = true; },
      onDone: (start) => { done = true; store.paid.save({ id: acc.id, clinic: c.id, ...slotOf(c.id, start, free), free }); setTimeout(() => closeSheet(hl), 1600); }, // the page's own thank-you is seen first
    });
    await openSheet(hl, { opener: btn }); page.stop();
    if (done) return void (await finishBooking());
    // The page may have booked without saying so (it is not ours). The person's word is not enough: the clinic confirms it, and then the app asks for the scan.
    await loadTimes(); if (sentIn && !booking()) k('err').textContent = `If you paid the $${deposit}, your visit is booked. Please do not pay again. Once the clinic confirms it here, you can send your scan.`;
  }
  // Sends what is waiting, then puts the time on it. Run again after a failure it carries on where it stopped; the note goes only when all is done.
  async function finishBooking() {
    const p = paid(), btn = k('send'); if (busy || !p) return;
    busy = true; await paintBook(); btn.setAttribute('aria-busy', 'true'); let line = '';
    try {
      if (unsent()) await sendCheckIn(p.clinic);
      if (p.time) { updateSent(await store.book(visit.id, p)); store.paid.clear(); }
    } catch (e) {
      if (e?.kind === 'slot') { store.paid.save({ id: acc.id, clinic: p.clinic, free: p.free }); line = 'That time could not be saved here. Your booking with the clinic still stands. Choose the time again, or call the clinic.'; }
      else line = `Your visit is booked and paid, but the clinic does not have your scan yet. ${e?.code === 'storage' ? e.message : store.STORAGE_MESSAGE}`;
    } finally { busy = false; btn.removeAttribute('aria-busy'); }
    await paintBook(); k('err').textContent = line; focusTop();
    if (!paid()) { toast('Booked, and sent to the clinic.', { tone: 'good', ms: 4200 }); offerNotices(); }
  }
  // The one main button: book, save the time, or send.
  async function sendBooking(btn) {
    if (busy || !current()) return; const p = paid();
    if (p?.time) return finishBooking();
    if (p) {
      const date = picked('k-day'), time = picked('k-time'); if (!date || !time) { k('err').textContent = date ? 'Choose a time.' : 'Choose a day, then a time.'; shake(k(date ? 'times' : 'days')); return; }
      store.paid.save({ ...p, id: acc.id, date, time }); return finishBooking();
    }
    if (!booking()) return openBooking(btn);
    busy = true; btn.setAttribute('aria-busy', 'true');
    try { await sendCheckIn(booking().clinic); await paintBook(); focusTop(); toast('Sent to the clinic.', { tone: 'good', ms: 4200 }); }
    catch (e) { toast(e?.code === 'storage' ? e.message : store.STORAGE_MESSAGE, { tone: 'warn', ms: 5200 }); } finally { busy = false; btn.removeAttribute('aria-busy'); }
  }
  async function skipTime() {
    if (busy) return; const p = paid(); if (!p) return; if (unsent()) { await finishBooking(); if (unsent()) return; }
    store.paid.clear(); await nav('home', { dir: 'back' }); toast('The clinic has your scan. It will confirm your time with you.', { tone: 'good', ms: 5200 });
  }
  const focusTop = () => k('h').focus({ preventScroll: false });

  // ---- the plan the clinic shared: the document, and its PDF. The face map is drawn on the person's own front photo when the clinic lined it up.
  let planImg = null, planFor = '';
  async function paintPlan() {
    if (!planRec) return;
    if (planFor !== `${planRec.id}:${planRec.updated}`) { planFor = `${planRec.id}:${planRec.updated}`; planImg = null; if (planRec.plan.align) planImg = await loadImage(await store.sentPhotoUrl(planRec, 'front').catch(() => null)); }
    if (planRec) renderPlan($('[data-p="doc"]'), planRec.plan, planImg);
  }
  async function savePlanPdf(btn) {
    if (!planRec || btn.hasAttribute('aria-busy')) return;
    btn.setAttribute('aria-busy', 'true');
    try { const how = await givePdf(await planPdf(planRec.plan, planImg), pdfName(planRec.plan)); if (how === 'downloaded') toast('The PDF is saved.', { tone: 'good' }); }
    catch { toast('The PDF could not be made. Please try again.', { tone: 'warn', ms: 4200 }); } finally { btn.removeAttribute('aria-busy'); }
  }

  // ---- the account screen
  const a = (k) => $(`[data-a="${k}"]`);
  function paintAccount() {
    a('initials').textContent = initials(acc.name) || '?'; a('name').textContent = acc.name; a('email').textContent = isPrivateEmail(acc.email) ? 'Hidden with Apple' : acc.email || 'Not given'; a('phone').textContent = acc.phone ? phoneText(acc.phone) : 'Not given';
    a('clinic').textContent = clinics.find((x) => x.id === acc.clinic)?.city || 'Not chosen';
    store.hasPassword().then((on) => { $('[data-pw-row]').hidden = !on; }); paintNotices();
  }
  async function editAccount(opener) {
    const f = editForm.elements; clearErrors(editForm);
    f.name.value = acc.name; f.phone.value = acc.phone; f.clinic.value = acc.clinic;
    f.phone.readOnly = !acc.email && !!acc.phone; // an account made with a mobile number signs in with it, so it is not changed here
    await openSheet(editSheet, { opener });
  }
  editForm.addEventListener('submit', async (e) => {
    e.preventDefault(); if (busy) return;
    const f = editForm.elements, btn = $('[type="submit"]', editForm);
    busy = true; btn.setAttribute('aria-busy', 'true');
    try {
      const res = await store.updateAccount({ name: f.name.value, phone: f.phone.value, clinic: f.clinic.value });
      if (!res.ok) { if (res.errors.account) { await closeSheet(editSheet); leaveAccount(); } else showErrors(editForm, res.errors, ['name', 'phone']); return; }
      acc = res.account; try { setSent(await store.mine()); } catch {}
      paintAccount(); await closeSheet(editSheet); toast('Saved.', { tone: 'good' });
    } catch (err) { toast(err?.code === 'storage' ? err.message : store.STORAGE_MESSAGE, { tone: 'warn', ms: 5200 }); } finally { busy = false; btn.removeAttribute('aria-busy'); }
  });
  // Signing out drops a check-in that is under way (it is kept on this device only), so it asks first, as Start over does.
  async function signOut(opener) {
    if (d.started && !(await ask('Sign out?', 'Your check-in so far is removed from this device.', 'Sign out', 'Stay signed in', opener))) return;
    const old = d.started ? d.id : null;
    busy = true; try { await notices.release(); await store.signOut(); } finally { busy = false; }
    if (old) store.removePhoto(old).catch(() => {});
    await leaveAccount('signin');
  }
  // An account made with Apple also has its Apple access revoked: Apple's sheet opens once more to confirm, and closing it deletes nothing.
  async function deleteData(opener) {
    const withApple = await store.usesApple();
    const body = 'Your account, check-ins and photos are deleted, for the clinic too. This cannot be undone.' + (withApple ? ' Apple will ask you to confirm, so AAA Clinics is also removed from your Apple ID.' : '');
    if (!(await ask('Delete your data?', body, 'Delete my data', 'Keep it', opener, true))) return;
    busy = true; let res;
    try { res = await store.deleteAccount(); } catch (e) { toast(e?.code === 'storage' ? e.message : 'This could not be deleted. Try again.', { tone: 'warn', ms: 5200 }); return; } finally { busy = false; }
    if (res?.canceled) { toast('Nothing was deleted.', { ms: 3600 }); return; }
    if (!res?.ok) { toast('This could not be deleted. Try again.', { tone: 'warn', ms: 5200 }); return; }
    await leaveAccount('intro');
    if (res.apple === false) toast('Your account and your data were deleted. To also remove AAA Clinics from your Apple ID, open Settings, tap your name, then Sign in with Apple.', { tone: 'good', ms: 9000 });
    else toast('Your account and your data were deleted.', { tone: 'good', ms: 4200 });
  }

  // ---- events
  root.addEventListener('click', (e) => {
    // A tap on an answer card moves on by itself. Arrow keys and the space bar only choose (their click lands on the input, not on the card).
    const card = e.target.closest?.('.pt-auto label.app-option');
    if (card && !(e.target instanceof HTMLInputElement)) {
      const here = at, input = $('input', card); clearTimeout(timer); autoPending = true;
      timer = setTimeout(() => { autoPending = false; if (at === here && input.checked) next(); }, calm() ? 140 : 350);
      return;
    }
    const t = e.target.closest?.('button, a'); if (!t || !root.contains(t)) return;
    // The second tap of a double tap lands on the button that has just arrived in the same place (Send, then Done). It is not taken.
    if (t.closest('.app-actions') && tooSoon(at, performance.now() - shownAt, calm())) { e.preventDefault(); return; }
    if (t.dataset.nav) return void nav(t.dataset.nav, { dir: t.dataset.dir || 'forward' });
    if (t.dataset.edit) { editing = t.dataset.edit; return void nav(GROUPS[editing][0], { dir: 'back' }); }
    if (t.dataset.view && camEl.contains(t)) { retaking = false; d.view = t.dataset.view; return void (wantCam && !camera.live && !have().includes(d.view) ? startCamera({ focus: false }) : showView()); }
    switch (t.dataset.act) {
      case 'intro-skip': return void nav('join');
      case 'apple': return void appleSignIn(t);
      case 'code-again': return void sendAgain();
      case 'forgot': forgotForm.elements.email.value = looksLikePhoneText(inForm.elements.email.value) ? '' : inForm.elements.email.value.trim(); clearErrors(forgotForm); return void nav('forgot');
      case 'reset-again': return void resendReset();
      case 'password': return void changePassword(t);
      case 'code-back': return void nav(pending?.from || 'join', { dir: 'back' });
      case 'intro-next': return void (pg.index() >= pg.count - 1 ? nav('join') : pg.next());
      case 'start': case 'again': d.started = true; d.step = 'photos'; save(); return void nav('photos');
      case 'continue': return void nav(d.step);
      case 'restart': return void startOver(t);
      case 'next': return void next();
      case 'back': return void back();
      case 'cam-on': return void startCamera();
      case 'shoot': return void takePhoto();
      case 'flip': watching++; point(''); return void camera.flip().then(() => showView({ focus: true }), () => showView());
      case 'pick': if (mode !== 'kept') return void file.click(); retaking = true; if (camera.live) return void showView({ focus: true }); if (wantCam && hasCamera() && !camProblem) return void startCamera(); retaking = false; return void file.click();
      case 'pose-go': if (posing && mode === 'live') startWatch(); return void shoot.focus({ preventScroll: true });
      case 'pose-again': if (mode === 'live') openPose(); return;
      case 'cam-next': return void camForward(t);
      case 'edit': return void editAccount(t);
      case 'notify': return void changeNotices(t);
      case 'signout': return void signOut(t);
      case 'delete': return void deleteData(t);
      case 'book-reload': return void loadTimes();
      case 'book-send': return void sendBooking(t);
      case 'book-skip': return void skipTime();
      case 'plan-pdf': return void savePlanPdf(t);
    }
  });
  root.addEventListener('change', (e) => {
    const n = e.target; if (n === file) return void pickPhoto();
    if (!stepInputs.includes(n)) return;
    // "None of these" and the safety ticks take each other's place.
    if (n.name === 'safety-none' && n.checked) stepInputs.forEach((x) => { if (x.name === 'safety') x.checked = false; });
    if (n.name === 'safety' && n.checked) stepInputs.find((x) => x.name === 'safety-none').checked = false;
    pull(); save();
    if (isQuestion(at) && !autoPending) $('.app-actions', screens.get(at)).hidden = !answered(d, at); // chosen with the keyboard: Next appears
  });
  $('#pt-concern').addEventListener('input', () => { pull(); save(); });
  document.addEventListener('app:account', () => { if (acc && !busy) nav('account'); });
  // The camera never runs when the page is not being looked at.
  addEventListener('pagehide', stopCamera);
  document.addEventListener('visibilitychange', () => { if (at !== 'photos') return; if (document.hidden) { if (camera.live) { stopCamera(); showView(); } } else if (wantCam && mode === 'off' && !have().includes(d.view)) startCamera({ focus: false }); });

  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || !acc) return;
    if (toSettings) { toSettings = false; if ((await notices.state()) === 'off') return void noticesOn(); }
    if (at === 'account') paintNotices();
    guide(screens.get(at)); // the phone stops a clip when the app goes to the background
  });

  // What the clinic changed (the status), or another tab (the account).
  store.onChange(async (change) => {
    if (busy || !at || at === 'splash') return;
    if (change.type === 'account') {
      // Signed out in another tab: this tab follows (store.js keeps its own copy of the session, so it is told here).
      if (acc && change.action === 'signout' && change.id === acc.id) { busy = true; try { await store.signOut(); } catch {} finally { busy = false; } await leaveAccount('signin'); return; }
      // The device is asked who is signed in, not assumed: after a delete elsewhere the account is gone.
      let now = null; try { now = await store.account(); } catch {}
      if (acc && (!now || now.id !== acc.id)) { if (now) await enterAccount(now); else await leaveAccount('signin'); return; }
      if (!acc && now) { await enterAccount(now); return; }
      if (acc && now && change.action === 'update') { acc = now; if (at === 'home') paintHome(); else if (at === 'account') paintAccount(); }
      return;
    }
    if (acc && (change.type === 'put' || change.type === 'remove')) refresh();
  });

  // ---- start: home for someone who is signed in (or the screen in the address, when it is still allowed); otherwise the splash, then the intro
  (async () => {
    // The splash is already on show (it is in the page, not hidden), so the wait for storage is never a blank screen.
    at = 'splash'; root.dataset.at = 'splash';
    let ok = true; try { await store.ready(); } catch (e) { ok = false; storageDown(e); }
    if (ok) try { acc = await store.account(); } catch { acc = null; }
    const hash = location.hash.slice(1);
    let first;
    const SPLASH_MS = 1700, since = () => performance.now() - (window.lvlShown || 0); // counted from when the splash was first drawn (the page sets lvlShown), not from when this script got going
    if (acc) { await load(); first = guard(hash || 'home'); await wait(Math.max(0, 900 - since())); }
    else {
      first = PUBLIC.includes(hash) && hash !== 'intro' ? hash : null;
      if (!first) { await splash(document.getElementById('pt-splash'), { hold: Math.max(500, SPLASH_MS - since()) }); let n = 0; if (ok) try { n = await store.accountCount(); } catch {} first = acc ? 'home' : n ? 'signin' : 'intro'; if (acc) await load(); }
    }
    try { history.replaceState({ s: first, n: 0, prev: null }, '', `#${first}`); } catch {}
    depth = 0; await show(first, 'fade', { focus: at === 'splash' });
    if (acc) notices.refresh();
    notices.onOpened(openVisit);
  })();
}
