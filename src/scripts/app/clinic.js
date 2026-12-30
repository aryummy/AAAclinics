// The clinic side of the LVL app: the staff sign-in, the door, the inbox and one check-in (pages/app/clinic/index.astro).
// Everything it reads and writes goes through clinic-store.js, which talks to the clinic's online storage.
// Anything that comes from a record reaches the page as text (textContent) or through a property, never as HTML.
// The rules (suggested level, layer shares, slots) are data/app.js, unchanged; this file only shows them and saves what the clinician chose.
import { FINDINGS, SAFETY, SAFETY_NONE, PACKAGES, VIEWS, STATUSES, STATUS_WORDS, LIMITS, PRIVATE_EMAIL_NOTE, isPrivateEmail, suggestedLevel, layerSummary, initials, levelName } from '../../data/app.js';
import { SKIN, SKIN_SCALE, suggestPlan, cleanPlan, planDocument, skinPlan, skinSummary } from '../../data/plan.js';
import { renderPlan, planPdf, pdfName, givePdf, loadImage } from './plan-view.js';
import { loadDetector } from './scan.js';
import { freeTimes } from './calendar.js';
import { visitOver } from './patient-flow.js';
import { clinics } from '../../data/site.js';
import { about } from '../../data/selfcheck.js';
import { readAnswers } from '../../data/lvl-check.js';
import * as store from './clinic-store.js';
import { wireQuick } from './clinic-quick.js';
import { bar } from './shell.js';
import { go, stagger, ring, result, bindIndicator, tabs, openSheet, closeSheet, toast, calm, replay, shake, EASE, TIME } from './motion.js';

const root = document.getElementById('cl');
const $ = (sel, base = root) => base.querySelector(sel);
const $$ = (sel, base = root) => [...base.querySelectorAll(sel)];

// Builds an element. Text and children are always added as text nodes or elements.
function el(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k === 'data') Object.assign(n.dataset, v);
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k in n) n[k] = v; else n.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
const NS = 'http://www.w3.org/2000/svg';
function icon(d) {
  const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
  p.setAttribute('d', d); s.append(p); return s;
}

// Words and dates
const two = (n) => String(n).padStart(2, '0');
const fmt = (o) => new Intl.DateTimeFormat('en-CA', o);
const fClock = fmt({ hour: 'numeric', minute: '2-digit' }), fDay = fmt({ day: 'numeric', month: 'short' }), fDayYear = fmt({ day: 'numeric', month: 'short', year: 'numeric' });
const fLong = fmt({ weekday: 'long', day: 'numeric', month: 'long' }), fFull = fmt({ dateStyle: 'medium', timeStyle: 'short' }), fMonth = fmt({ month: 'short' });
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const isoOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const dateOf = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const clock = (hhmm) => { const m = /^(\d{2}):(\d{2})$/.exec(hhmm || ''); return m ? fClock.format(new Date(2000, 0, 1, +m[1], +m[2])) : ''; };
function sentText(iso) {
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return '';
  const now = new Date(), days = Math.round((midnight(now) - midnight(d)) / 86400000);
  if (days === 0) return `Today, ${fClock.format(d)}`; if (days === 1) return 'Yesterday';
  return (d.getFullYear() === now.getFullYear() ? fDay : fDayYear).format(d);
}
const fullText = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : fFull.format(d); };
const clinicOf = (id) => clinics.find((c) => c.id === id) || null;
const cityOf = (id) => clinicOf(id)?.city || 'No clinic chosen';
const nameOf = (rec) => (typeof rec?.contact?.name === 'string' && rec.contact.name) || 'No name given';
const statusOf = (rec) => (STATUSES.includes(rec?.status) ? rec.status : 'new');
const bookingText = (b) => { const d = dateOf(b?.date); return d ? `${fLong.format(d)} at ${clock(b.time)}` : ''; };
const levelWords = (n) => (PACKAGES[n] ? `${PACKAGES[n].pkg}. ${PACKAGES[n].name}` : 'No package');
const validLevel = (v) => Number.isInteger(v) && v >= 0 && v <= 4;
const likelyOf = (rec) => (validLevel(rec?.likely) && rec.likely <= 3 ? rec.likely : null);
const reviewed = (rec) => validLevel(rec?.review?.level);
const chip = (text, data, cls = '') => el('span', { class: `app-chip ${cls}`.trim(), data, text });
const statusChip = (rec) => chip(visitOver(rec?.booking) ? 'Visit date passed' : STATUS_WORDS[statusOf(rec)], { status: statusOf(rec) });
// One chip for the level, and it says whose it is: the clinic's own once it is saved, the patient's likely level until then.
function levelChip(rec) {
  if (reviewed(rec)) return chip(`Confirmed ${rec.review.level}`, { level: String(rec.review.level) }, 'confirmed');
  const likely = likelyOf(rec);
  return likely === null ? chip('Patient: not sure yet', { level: 'none' }) : chip(`Patient: likely ${likely}`, { level: String(likely) });
}

function toTop() { if (window.__lenis) window.__lenis.scrollTo(0, { immediate: true }); else scrollTo(0, 0); }
// Brings the top of the open tab back under the bar, when the page has scrolled past it (after a change of tab, or of part in the grading).
function toTabs() {
  const line = document.querySelector('[data-app-top]').getBoundingClientRect().bottom;
  const gap = $('[data-p="anchor"]').getBoundingClientRect().top - line;
  if (gap >= -1) return;
  if (window.__lenis) window.__lenis.scrollTo(scrollY + gap - 8, { immediate: calm() }); else scrollBy({ top: gap - 8, behavior: calm() ? 'auto' : 'smooth' });
}
const focusOn = (node) => { try { node?.focus({ preventScroll: true }); } catch {} };
const rise = (node, x = 0, y = 14) => { if (!node || calm()) return; try { node.animate([{ opacity: 0, transform: `translate3d(${x}px, ${y}px, 0)` }, { opacity: 1, transform: 'none' }], { duration: TIME.slow, easing: EASE.out }); } catch {} };

// What went wrong, in plain words. A storage refusal keeps the page up and what was typed in place.
const stop = $('[data-stop]');
function oops(e) { console.error(e); stop.textContent = e?.code === 'storage' ? e.message : 'Something went wrong. Reload the page and try again.'; stop.scrollIntoView?.({ block: 'nearest' }); }
const clearOops = () => { stop.textContent = ''; };

// A question before anything that cannot be undone. Resolves to true for yes.
const askBox = $('#cl-ask');
function ask({ title, text = '', yes, no = 'Keep', danger = false, opener = null }) {
  $('#cl-ask-h').textContent = title; $('[data-ask="text"]').textContent = text; $('[data-ask="text"]').hidden = !text;
  const y = $('[data-ask="yes"]'); y.textContent = yes; y.classList.toggle('danger', danger);
  $('[data-ask="no"]').textContent = no;
  return openSheet(askBox, { opener }).then((v) => v === 'yes');
}
// Runs after a sheet has fully closed and given the focus back, so a second sheet can open.
const afterClose = (dialog, fn) => dialog.addEventListener('close', () => { const v = dialog.returnValue; setTimeout(() => fn(v), 0); });

// WHICH SCREEN. Staff sign in once in a tab (clinic-store.js keeps it there; the mark below only avoids a flash of the door on a reload); after that the address decides: #p=<id> is a check-in, anything else the inbox.
// On a wide window the inbox and the check-in sit side by side; on a narrow one they take turns, like two screens.
const DOOR = 'aaa-lvl-clinic';
const door = $('[data-screen="door"]'), codeForm = $('[data-screen="code"]'), setupForm = $('[data-screen="setup"]'), joinForm = $('[data-screen="join"]'), mailForm = $('[data-screen="mail"]'), forgotForm = $('[data-screen="forgot"]'), resetForm = $('[data-screen="reset"]'), desk = $('[data-screen="desk"]'), quickBox = $('[data-screen="quick"]'), inboxPane = $('[data-pane="inbox"]'), chartPane = $('[data-pane="patient"]');
const menuBtn = $('[data-cl="menu"]'), blank = $('[data-p="blank"]'), chart = $('[data-p="chart"]');
const wideMq = matchMedia('(min-width: 900px)');
let ownerAsked = false, opened = false, trusted = false, screen = door.hidden ? null : 'door', doorAt = door, setupId = null, mailTo = '', paneAt = null, booted = null, at = location.hash, skipHash = false;
try { opened = sessionStorage.getItem(DOOR) === '1'; } catch {}
const wanted = () => { const m = /^#p=(.+)$/.exec(location.hash); if (!m) return null; try { return decodeURIComponent(m[1]); } catch { return null; } };
const toInbox = () => { location.hash = '#inbox'; };

// The sign-in has up to three screens: the password (door), then the app code (codeForm), or the first-time app setup (setupForm). doorAt is the one showing.
function showDoor() {
  const was = screen, from = was === 'desk' ? desk : was === 'quick' ? quickBox : doorAt !== door ? doorAt : null; screen = 'door'; paneAt = null; doorAt = door; setupId = null;
  menuBtn.hidden = true; bar.title(''); bar.back(null); clearOops();
  if (was !== 'door' || from) go(from, door, from || was ? 'back' : 'fade', { focus: !!from });
}
function showStep(to) { const from = doorAt; doorAt = to; go(from, to, 'forward'); }
// A forgotten password being reset: { to, verified (the emailed code was right and is used up), pass (the new password, held only while the authenticator code is typed) }.
let resetting = null;
const CODE_SUB = $('[data-cl="code-sub"]').textContent;
// The authenticator code screen says what the code is for: signing in, or saving the new password.
function codeWords(reset) { $('[data-cl="code-sub"]').textContent = reset ? 'One more step. Type the 6-digit code from your authenticator app to save your new password.' : CODE_SUB; $('[type="submit"]', codeForm).textContent = reset ? 'Save and sign in' : 'Sign in'; }
function codeLocked(on) { $('[data-cl="reset-code"]').hidden = on; $('[data-cl-act="reset-again"]').hidden = on; $('[data-cl="reset-junk"]').hidden = on; if (on) $('[data-cl="reset-to"]').textContent = 'Your code was right. Now choose a new password, 8 characters or more.'; }
function endReset() { resetting = null; codeWords(false); codeLocked(false); for (const f of [forgotForm, resetForm]) { f.reset(); $('.app-field-msg', f).textContent = ''; } }
// The password is changed: staff with both steps done go to the desk, staff without an authenticator app set one up, anyone else goes back to the door.
async function afterReset(res) {
  const to = resetting?.to || ''; endReset(); door.reset();
  if (res.next === 'desk') { opened = trusted = true; try { sessionStorage.setItem(DOOR, '1'); } catch {} toast('Your password is changed.', { tone: 'good' }); await route(); return; }
  if (res.next === 'setup') { await fillSetup(); showStep(setupForm); toast('Your password is changed. Now add the second step.', { tone: 'good' }); return; }
  showDoor(); door.elements.email.value = to; toast('Your password is changed. This account is not on the clinic\u2019s staff list yet.', { ms: 7000 });
}
// First-time setup: a fresh key for the authenticator app, as a picture to scan, a link for an app on this device, and the key itself to type.
async function fillSetup() {
  const s = await store.startSetup(), img = $('#cl-qr');
  setupId = s.id; img.hidden = false; img.src = s.qr; img.parentElement.removeAttribute('aria-busy');
  $('#cl-qr-link').href = s.link; $('#cl-qr-key').textContent = s.key.replace(/(.{4})(?=.)/g, '$1 ');
}
// pane: 'inbox' or 'patient'. dir: the way the panes change on a narrow window.
function showDesk(pane, dir = 'forward') {
  const wide = wideMq.matches, was = screen, wasPane = paneAt;
  screen = 'desk'; paneAt = pane;
  menuBtn.hidden = false; bar.title('Clinic'); bar.back(pane === 'patient' && !wide ? toInbox : null);
  const to = pane === 'patient' ? chartPane : inboxPane, from = pane === 'patient' ? inboxPane : chartPane;
  const head = pane === 'patient' ? $('#cl-h-patient') : $('#cl-h-inbox');
  if (was !== 'desk') {
    inboxPane.hidden = !wide && pane !== 'inbox'; chartPane.hidden = !wide && pane !== 'patient';
    go(was === 'door' ? doorAt : was === 'quick' ? quickBox : null, desk, was === 'quick' ? 'back' : was ? 'forward' : 'fade', { focus: false }); doorAt = door;
    if (was) focusOn(head);
  } else if (wide) {
    inboxPane.hidden = chartPane.hidden = false;
    if (wasPane !== pane) focusOn(head);
  } else if (wasPane !== pane || to.hidden) { go(from, to, dir, { focus: false }); focusOn(head); }
}
// The Quick pre-consult (clinic-quick.js): its own screen, reached from the menu and from the inbox, at #quick.
let quick = null;
function showQuick() {
  const was = screen; screen = 'quick'; paneAt = null;
  menuBtn.hidden = false; bar.title('Quick pre-consult'); bar.back(toInbox);
  if (was !== 'quick') { go(was === 'desk' ? desk : was === 'door' ? doorAt : null, quickBox, was ? 'forward' : 'fade', { focus: false }); doorAt = door; focusOn($('#cl-h-quick')); }
  quick?.enter();
}
// Turning an iPad, or dragging a window across the line: the panes go side by side or take turns again.
wideMq.addEventListener?.('change', () => {
  if (screen !== 'desk') return;
  const wide = wideMq.matches; paneAt = cur ? 'patient' : 'inbox';
  inboxPane.hidden = !wide && !!cur; chartPane.hidden = !wide && !cur;
  bar.back(!wide && cur ? toInbox : null);
});

// Asks once, the first time a screen needs it, whether a member of staff is signed in here.
const boot = () => (booted ||= (async () => { trusted ||= await store.staff(); })().catch((e) => { booted = null; throw e; }));
function lock() { quick?.clear(); opened = trusted = false; booted = null; ownerAsked = false; $('[data-cl="people"]').hidden = true; pp('staff').replaceChildren(); pp('found').replaceChildren(); pp('log-rows').replaceChildren(); cur = null; dirty = false; try { sessionStorage.removeItem(DOOR); } catch {} chart.hidden = true; $('[data-i="rows"]').replaceChildren(); v$('rows').replaceChildren(); v$('found').replaceChildren(); v$('waiting').hidden = true; }
async function route() {
  at = location.hash;
  if (!opened) { showDoor(); return; }
  const id = wanted();
  try { await boot(); clearOops(); } catch (e) { showDesk('inbox', 'back'); oops(e); return; }
  if (!trusted) { lock(); showDoor(); return; }
  if (!ownerAsked) { ownerAsked = true; store.amOwner().then((yes) => { if (trusted) $('[data-cl="people"]').hidden = !yes; }); } // the owner's menu row; the database checks again on every use
  if (location.hash === '#quick') { if (cur) { cur = null; dirty = false; chart.hidden = true; blank.hidden = false; } showQuick(); return; }
  if (id) await openPatient(id); else await openInbox();
}
function goInbox(note = '') { if (note) toast(note); dirty = false; if (wanted()) toInbox(); else route(); }

// THE INBOX
const filter = { status: 'all', clinic: 'all', q: '' };
let drawing = 0, statusSeg = null, everyone = []; // everyone: every check-in, as last loaded
async function openInbox() {
  const had = !!cur; cur = null; dirty = false;
  chart.hidden = true; blank.hidden = false;
  const fresh = screen !== 'desk';
  showDesk('inbox', 'back');
  if (had && wideMq.matches) rise(blank);
  await drawInbox({ animate: fresh });
}
async function drawInbox({ animate = false } = {}) {
  const mine = ++drawing; let all;
  try { all = await store.list(); } catch (e) { oops(e); return; }
  everyone = all; if (cur) drawOther(); drawWaiting();
  const q = filter.q.trim().toLowerCase();
  const shown = all.filter((r) => (filter.status === 'all' || statusOf(r) === filter.status) && (filter.clinic === 'all' || r.clinic === filter.clinic) && (!q || nameOf(r).toLowerCase().includes(q)));
  let faces;
  try { faces = await Promise.all(shown.map(async (r) => { for (const v of ['front', ...(Array.isArray(r.photos) ? r.photos : [])]) { const u = await store.photoUrl(r, v); if (u) return u; } return null; })); } catch (e) { oops(e); faces = shown.map(() => null); }
  if (mine !== drawing) return;
  for (const n of $$('[data-n]')) { const s = n.dataset.n; n.textContent = String(s === 'all' ? all.length : all.filter((r) => statusOf(r) === s).length); }
  $('[data-i="line"]').textContent = !all.length ? '' : shown.length === all.length ? `${all.length} ${all.length === 1 ? 'check-in' : 'check-ins'}, newest first.` : `${shown.length} of ${all.length} shown.`;
  $('[data-i="rows"]').replaceChildren(...shown.map((r, i) => el('li', null, el('button', { class: 'app-card tap cl-card', type: 'button', data: { id: r.id }, onclick: () => { location.hash = `#p=${encodeURIComponent(r.id)}`; }, 'aria-current': cur?.id === r.id ? 'true' : null },
    el('span', { class: 'app-media' },
      faces[i] ? el('img', { class: 'app-media-pic', src: faces[i], alt: '', width: 56, height: 72, loading: 'lazy', decoding: 'async' }) : el('span', { class: 'app-media-pic cl-nopic', 'aria-hidden': 'true', text: initials(nameOf(r)) }),
      el('span', { class: 'app-media-body' }, el('strong', { text: nameOf(r) }), el('small', { title: fullText(r.created), text: `${cityOf(r.clinic)} \u00b7 ${sentText(r.created)}` }), el('span', { class: 'app-chips' }, levelChip(r), statusChip(r))),
      icon('M9.5 5.5L16 12l-6.5 6.5'))))));
  $('[data-i="rows"]').hidden = !shown.length; $('[data-i="none"]').hidden = !!all.length; $('[data-i="nomatch"]').hidden = !all.length || !!shown.length;
  $('[data-i="tools"]').hidden = !all.length;
  statusSeg?.update();
  if (animate) stagger($('[data-i="rows"]'), { step: 60 });
}
const markCurrent = () => { for (const a of $$('.cl-card')) { if (a.dataset.id === cur?.id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); } };
function wireInbox() {
  statusSeg = bindIndicator($('[data-i="status"]'));
  for (const r of $$('input[name="cl-status"]')) r.addEventListener('change', () => { if (r.checked) { filter.status = r.value; drawInbox({ animate: true }); } });
  $('#cl-clinic').addEventListener('change', (e) => { filter.clinic = e.target.value; drawInbox({ animate: true }); });
  $('#cl-q').addEventListener('input', (e) => { filter.q = e.target.value; drawInbox(); });
  $('[data-clear]').addEventListener('click', () => { filter.status = 'all'; filter.clinic = 'all'; filter.q = ''; $('#cl-q').value = ''; $('#cl-clinic').value = 'all'; $('input[name="cl-status"][value="all"]').checked = true; statusSeg.update(); drawInbox({ animate: true }); focusOn($('#cl-h-inbox')); });
}

// VISITS CONFIRMED BEFORE THE SCAN. The patient booked by phone or on the website: staff find their account and enter the visit. Their app then asks
// for the scan, which arrives here with the visit on it. Someone whose scan is already here is booked on its Book tab instead.
const visitBox = $('#cl-visit'), v$ = (k) => $(`[data-cv="${k}"]`);
let waitingFor = [], whoFor = null, finding = 0, findTimer = 0; // whoFor: { id, name, had } the patient chosen in the sheet
async function drawWaiting() {
  let all; try { all = await store.waitingVisits(); } catch { return; } // the inbox says so when nothing can be read
  waitingFor = all.filter((x) => !visitOver(x)); v$('waiting').hidden = !waitingFor.length;
  v$('rows').replaceChildren(...waitingFor.map((x) => el('li', null, el('button', { class: 'app-list-row tap', type: 'button', onclick: (e) => openVisit(e.currentTarget, x) }, el('span', { class: 'cl-wait' }, el('strong', { text: x.name || 'No name given' }), el('small', { text: `${bookingText(x)}, ${cityOf(x.clinic)}` }))))));
}
function openVisit(opener, had = null) {
  $('#cl-v-q').value = ''; v$('found').hidden = true; v$('say').textContent = '';
  if (had) chooseFor({ id: had.id, name: had.name }, had); else showFind();
  openSheet(visitBox, { opener });
}
function showFind() { whoFor = null; $('#cl-visit-h').textContent = 'Confirm a booking'; v$('find').hidden = false; v$('form').hidden = true; }
function chooseFor(p, had = waitingFor.find((x) => x.id === p.id) || null) {
  whoFor = { id: p.id, name: p.name || 'No name given', had }; v$('find').hidden = true; v$('form').hidden = false; v$('err').textContent = '';
  $('#cl-visit-h').textContent = whoFor.name; v$('who').textContent = had ? 'Waiting for their scan. Change or cancel the visit here.' : 'Enter the visit they already have.';
  const today = new Date(), day = $('#cl-v-day'); day.min = isoOf(today); day.max = isoOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 180));
  $('#cl-v-clinic').value = had?.clinic || clinics[0].id; day.value = had?.date || ''; $('#cl-v-dep').checked = !!had?.deposit;
  $('#cl-v-time').value = had?.time || ''; v$('undo').hidden = !had; v$('back').hidden = !!had; $('[type="submit"]', v$('form')).textContent = had ? 'Save changes' : 'Confirm booking';
}
async function findNow() {
  const q = $('#cl-v-q').value.trim(), mineNow = ++finding; if (q.length < 2) { v$('found').hidden = true; v$('say').textContent = ''; return; }
  let got; try { got = await store.findPatients(q); } catch (e) { if (mineNow === finding) { v$('found').hidden = true; v$('say').textContent = e.message; } return; }
  if (mineNow !== finding) return;
  v$('say').textContent = got.length ? '' : 'No account found. They need to make one in the AAA Clinics LVL app first. Try their name too: an email can be hidden with Apple.';
  v$('found').hidden = !got.length;
  v$('found').replaceChildren(...got.map((p) => {
    const last = everyone.find((r) => r.accountId === p.id), here = last && !visitOver(last.booking) ? last : null; // everyone is newest first
    return el('button', { class: 'app-list-row tap', type: 'button', onclick: () => (here ? afterVisit(() => { location.hash = `#p=${encodeURIComponent(here.id)}`; }) : chooseFor(p)) },
      el('span', { class: 'cl-wait' }, el('strong', { text: p.name || 'No name given' }), el('small', { text: here ? (here.booking ? `Already booked for ${bookingText(here.booking)}. Open it.` : 'Their scan is here. Open it to book the visit.') : [isPrivateEmail(p.email) ? 'Email hidden with Apple' : p.email, p.phone].filter(Boolean).join(', ') || 'No email or phone' })));
  }));
}
async function afterVisit(fn) { await closeSheet(visitBox); fn?.(); }

// STAFF ACCESS (the owner only). The list of staff, a search for an account to add, one question before each change, and the record of changes.
const peopleBox = $('#cl-people'), pp = (k) => $(`[data-pp="${k}"]`);
let ppFinding = 0, ppTimer = 0, ppFor = null; // ppFor: { id, name, on } the change being asked about
const ppName = (p) => p.name || (isPrivateEmail(p.email) ? '' : p.email) || p.phone || 'No name given';
const ppLine = (p) => [isPrivateEmail(p.email) ? 'Email hidden with Apple' : p.email, p.phone, p.staff && !p.two_step ? 'no authenticator app yet' : ''].filter(Boolean).join(', ') || 'No email or phone';
const ppRow = (p) => (p.owner
  ? el('div', { class: 'app-list-row' }, el('span', { class: 'cl-wait' }, el('strong', { text: ppName(p) }), el('small', { text: ppLine(p) })), el('span', { class: 'cl-pp-you', text: 'You, the owner' }))
  : el('button', { class: 'app-list-row tap', type: 'button', onclick: () => ppAsk(p) }, el('span', { class: 'cl-wait' }, el('strong', { text: ppName(p) }), el('small', { text: ppLine(p) }))));
function ppShow(list) { pp('list').hidden = !list; pp('sure').hidden = list; if (list) { ppFor = null; $('#cl-people-h').textContent = 'Staff access'; } }
function ppAsk(p) {
  ppFor = { id: p.id, name: ppName(p), on: !p.staff }; pp('err').textContent = ''; $('#cl-people-h').textContent = ppFor.name;
  pp('sure-text').textContent = ppFor.on
    ? 'Give this person staff access? They will see every patient’s photos, answers and bookings, and can book visits. The first time they sign in, they set up an authenticator app.'
    : 'Remove this person’s staff access? They can no longer open the clinic side. Their account stays, and you can give access back later.';
  const y = pp('yes'); y.textContent = ppFor.on ? 'Give staff access' : 'Remove access'; y.classList.toggle('danger', !ppFor.on);
  ppShow(false); $('#cl-people-h').textContent = ppFor.name; $('#cl-people-h').focus();
}
async function ppDraw() {
  const q = $('#cl-pp-q').value.trim(), mineNow = ++ppFinding;
  let all, log; try { [all, log] = await Promise.all([store.staffPeople(q), store.staffChanges()]); } catch (e) { if (mineNow === ppFinding) { pp('wait').hidden = false; pp('wait').textContent = e.message; } return; }
  if (mineNow !== ppFinding) return;
  const on = all.filter((p) => p.staff).sort((a, b) => (b.owner - a.owner) || ppName(a).localeCompare(ppName(b))), off = all.filter((p) => !p.staff);
  pp('wait').hidden = true; pp('staff').hidden = false; pp('staff').replaceChildren(...on.map(ppRow));
  pp('found').hidden = !off.length; pp('found').replaceChildren(...off.map(ppRow));
  pp('say').textContent = q.length < 2 ? 'They need an account first. New staff make one with “New staff? Create an account” on the sign-in page.' : off.length ? '' : 'No other account found with a confirmed email or phone.';
  pp('log').hidden = !log.length;
  pp('log-rows').replaceChildren(...log.map((c) => el('li', { text: `${c.action === 'added' ? 'Access given to' : 'Access removed from'} ${c.name || c.contact || 'an account'}${c.name && c.contact && !isPrivateEmail(c.contact) ? ` (${c.contact})` : ''}, ${new Date(c.at).toLocaleString('en-CA', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}` })));
}
function openPeople(opener) { $('#cl-pp-q').value = ''; pp('wait').hidden = false; pp('wait').textContent = 'One moment.'; pp('staff').hidden = true; pp('found').hidden = true; pp('log').hidden = true; ppShow(true); openSheet(peopleBox, { opener }); ppDraw(); }
function wirePeople() {
  $('#cl-pp-q').addEventListener('input', () => { clearTimeout(ppTimer); ppTimer = setTimeout(ppDraw, 300); });
  pp('no').addEventListener('click', () => { ppShow(true); $('#cl-people-h').focus(); });
  pp('yes').addEventListener('click', async (e) => {
    const b = e.currentTarget, change = ppFor; if (!change || b.getAttribute('aria-busy')) return;
    b.setAttribute('aria-busy', 'true'); pp('err').textContent = '';
    try {
      const res = await store.setStaff(change.id, change.on);
      if (!res.ok) { pp('err').textContent = res.error; shake(b); return; }
      toast(change.on ? `${change.name} now has staff access.` : `${change.name} no longer has staff access.`);
      $('#cl-pp-q').value = ''; ppShow(true); $('#cl-people-h').focus(); await ppDraw();
    } catch (err) { pp('err').textContent = err?.code === 'storage' ? err.message : 'Something went wrong. Please try again.'; }
    finally { b.removeAttribute('aria-busy'); }
  });
}
// Saves or takes back the visit, tells the patient's phone, and says here whether that worked, so staff know when to call.
async function sendVisit(btn, v) {
  if (!whoFor || btn.hasAttribute('aria-busy')) return; const { id, had } = whoFor; btn.setAttribute('aria-busy', 'true'); v$('err').textContent = '';
  try {
    await store.confirmVisit(id, v); await drawWaiting(); await afterVisit();
    const r = await store.tellConfirmed(id, v ? 'confirmed' : 'cancelled');
    toast(`${v ? (had ? 'Saved.' : 'Booking confirmed. Their app now asks for the scan.') : 'Booking cancelled here. Cancel it in HighLevel too.'} ${r.sent ? 'Their phone was told.' : 'Their phone was not told, so please call them.'}`, { tone: 'good', ms: 6500 });
  } catch (e) { v$('err').textContent = e?.code === 'storage' ? e.message : 'That did not work. Please try again.'; } finally { btn.removeAttribute('aria-busy'); }
}
function wireVisits() {
  $('#cl-v-time').append(...HALVES.map((t) => el('option', { value: t, text: clock(t) })));
  v$('open').addEventListener('click', (e) => openVisit(e.currentTarget));
  $('#cl-v-q').addEventListener('input', () => { clearTimeout(findTimer); findTimer = setTimeout(findNow, 300); });
  v$('back').addEventListener('click', () => { showFind(); $('#cl-v-q').focus(); });
  v$('form').addEventListener('input', () => { v$('err').textContent = ''; });
  v$('undo').addEventListener('click', (e) => sendVisit(e.currentTarget, null));
  v$('form').addEventListener('submit', (e) => {
    e.preventDefault(); const day = $('#cl-v-day'), time = $('#cl-v-time').value;
    if (!day.value || !time || day.value < day.min || day.value > day.max) { v$('err').textContent = !day.value ? 'Choose the day.' : !time ? 'Choose the time.' : 'Choose a day from today to six months ahead.'; shake((day.value && !time ? $('#cl-v-time') : day).closest('.app-field')); return; }
    sendVisit($('[type="submit"]', v$('form')), { clinic: $('#cl-v-clinic').value, date: day.value, time, deposit: $('#cl-v-dep').checked });
  });
}

// ONE CHECK-IN
let cur = null, dirty = false, mine = false, photos = {}, viewAt = 'front', tabsCtl = null;
const form = $('#cl-review'), stale = $('[data-p="stale"]');
async function openPatient(id, keep = false) {
  let rec;
  try { rec = await store.get(id); } catch (e) { oops(e); return; }
  if (!rec) { goInbox('That check-in is no longer there.'); return; }
  try { photos = Object.fromEntries(await Promise.all(VIEWS.map(async (v) => [v.id, await store.photoUrl(rec, v.id)]))); } catch (e) { oops(e); photos = {}; }
  const same = keep && cur?.id === rec.id, swap = !same && screen === 'desk' && wideMq.matches;
  cur = rec; stale.hidden = true; if (!same) told = calSaid = null;
  drawHead(); drawSaid(!same);
  if (!same || !photos[viewAt]) viewAt = VIEWS.find((v) => photos[v.id])?.id || 'front';
  drawViewer();
  if (!same || !dirty) { fillReview(); dirty = false; }
  drawBooking(!same); sync(); drawOverview();
  if (!same) { tabsCtl.select(0, { silent: true }); markTab(); setStep(FINDINGS[0].id, { quiet: true }); frontImg = null; alignFor = ''; }
  if (tabsCtl.current()?.id === 'cl-t-plan') enterPlan();
  blank.hidden = true; chart.hidden = false;
  if (swap) { toTop(); rise(chart, 18, 0); }
  showDesk('patient', 'forward');
  if (swap) focusOn($('#cl-h-patient'));
  markCurrent(); drawInbox({ animate: !same && !$('.cl-card') });
}
function drawHead() {
  const c = cur.contact || {}, url = VIEWS.map((v) => photos[v.id]).find(Boolean);
  $('[data-p="name"]').textContent = nameOf(cur);
  $('[data-p="face"]').replaceChildren(url ? el('img', { src: url, alt: '', decoding: 'async' }) : initials(nameOf(cur)));
  $('[data-p="meta"]').textContent = `${cityOf(cur.clinic)} \u00b7 Sent ${sentText(cur.created)}`;
  $('[data-p="chips"]').replaceChildren(...[statusChip(cur), levelChip(cur)]);
  $('[data-s="booked"]').hidden = !cur.booking;
  const pair = (t, d) => el('div', { class: 'app-list-row' }, el('dt', { text: t }), el('dd', { text: d }));
  $('[data-m="name"]').textContent = nameOf(cur);
  // An email hidden with Apple is a real, working address, but a string of random letters: it says so under it.
  const email = isPrivateEmail(c.email) ? el('div', { class: 'app-list-row' }, el('dt', { text: 'Email' }), el('dd', {}, el('span', { class: 'cl-mail', text: c.email }), el('small', { class: 'cl-mail-note', text: PRIVATE_EMAIL_NOTE }))) : pair('Email', c.email || 'Not given');
  $('[data-m="facts"]').replaceChildren(email, pair('Phone', c.phone || 'Not given'), pair('Clinic', cityOf(cur.clinic)), pair('Sent', fullText(cur.created)));
}
// What the patient told us: the rings for their likely level, their words, their answers by layer, and the rest.
// A check-in from before the longer set of questions still opens, with the nine checks it had (readAnswers).
function drawResult() {
  const r = readAnswers(cur.answers || {}), likely = likelyOf(cur);
  result($('[data-p="result"]'), { layers: r.layers.map((l) => ({ id: l.id, level: l.level, pct: l.pct })), value: likely, caption: 'Likely level', words: 'Not enough to say',
    label: `${likely === null ? 'Not enough to say' : `Likely level ${likely}`}. ${r.layers.map((l) => `${l.name}: ${l.word}`).join('. ')}.` });
}
function drawSaid(play = true) {
  const a = cur.answers || {}, r = readAnswers(a);
  if (play) drawResult();
  $('[data-p="key"]').replaceChildren(...r.layers.map((l) => el('li', { data: { layer: l.id } }, el('i'), l.name, el('b', { text: l.word }))));
  const concern = $('[data-p="concern"]'); concern.textContent = cur.concern || 'The patient left no message.'; concern.classList.toggle('none', !cur.concern);
  $('[data-p="layers"]').replaceChildren(...r.layers.map((l) => el('section', { data: { layer: l.id } },
    el('h3', null, el('i'), l.name, el('small', { text: Number.isInteger(l.pct) ? `${l.word}, ${l.pct}%` : l.word })),
    el('div', { class: 'app-list' }, l.rows.map((x) => el('div', { class: 'app-list-row' }, el('span', { text: x.name }), el('b', { class: x.value === 0 || x.value === 'unsure' ? 'zero' : '', text: x.label })))))));
  const opt = (id, v) => about.find((g) => g.id === id)?.options.find((o) => o[0] === v)?.[1] || 'Not answered';
  const prior = (Array.isArray(a.prior) ? a.prior : []).map((p) => opt('prior', p)), told = SAFETY.filter(([id]) => (cur.safety || []).includes(id)).map((s) => s[1]);
  const pair = (t, d) => el('div', { class: 'app-list-row' }, el('dt', { text: t }), el('dd', { text: d }));
  $('[data-p="facts"]').replaceChildren(...r.extra.map((x) => pair(x.name, x.label)), ...(a.focus ? [pair('Notices most', opt('focus', a.focus))] : []), ...(prior.length ? [pair('Had before', prior.join('\n'))] : []), ...(a.weight ? [pair('Weight', opt('weight', a.weight))] : []), pair('Safety', told.length ? told.join('\n') : 'None ticked'));
}
// The photos: one large, four small. A tap on the large one opens it larger still.
const zoom = $('[data-z="box"]');
const have = () => VIEWS.filter((v) => photos[v.id]);
function drawViewer(moved = false) {
  const v = VIEWS.find((x) => x.id === viewAt) || VIEWS[0], url = photos[v.id] || null, img = $('[data-v="img"]'), any = have().length > 0;
  if (url) { img.src = url; img.alt = `${v.name} photo of ${nameOf(cur)}`; } else img.removeAttribute('src');
  img.hidden = !url; $('[data-v="say"]').hidden = !!url; $('[data-v="say"]').textContent = any ? 'No photo for this view.' : 'No photos came with this check-in.';
  $('[data-v="tag"]').textContent = v.name; $('[data-v="tag"]').hidden = !any; $('[data-v="open"]').disabled = !url;
  if (moved && url && !calm()) try { img.animate([{ opacity: 0, transform: 'scale(1.04)' }, { opacity: 1, transform: 'none' }], { duration: TIME.slow, easing: EASE.out }); } catch {}
  // Only the views that were sent get a small picture; a line says how many are missing.
  const sent = have();
  $('[data-v="thumbs"]').replaceChildren(...sent.map((x) => el('button', { class: 'app-thumb', type: 'button', 'aria-pressed': String(x.id === v.id), 'aria-label': `${x.name} photo`, onclick: () => { if (viewAt === x.id) return; viewAt = x.id; drawViewer(true); $('[data-v="thumbs"] [aria-pressed="true"]')?.focus(); } },
    el('img', { src: photos[x.id], alt: '', loading: 'lazy', decoding: 'async' }), el('span', { text: x.name }))));
  $('[data-v="thumbs"]').hidden = sent.length < 2; $('.cl-shots').classList.toggle('many', sent.length > 1);
  $('[data-v="count"]').textContent = sent.length && sent.length < VIEWS.length ? `${sent.length} of ${VIEWS.length} views sent.` : '';
  if (zoom.open) drawZoom();
}
function drawZoom() {
  const v = VIEWS.find((x) => x.id === viewAt), url = photos[viewAt];
  if (!v || !url) { zoom.close(); return; }
  $('[data-z="img"]').src = url; $('[data-z="img"]').alt = `${v.name} photo of ${nameOf(cur)}`; $('[data-z="cap"]').textContent = v.name;
  const many = have().length > 1; $('[data-z="prev"]').hidden = !many; $('[data-z="next"]').hidden = !many;
}
function step(by) { const list = have(); if (list.length < 2) return; const i = list.findIndex((v) => v.id === viewAt); viewAt = list[(i + by + list.length) % list.length].id; drawViewer(true); }
function wireViewer() {
  $('[data-v="open"]').addEventListener('click', () => { if (!photos[viewAt] || typeof zoom.showModal !== 'function') return; drawZoom(); zoom.showModal(); $('[data-z="close"]').focus(); });
  $('[data-z="close"]').addEventListener('click', () => zoom.close()); $('[data-z="prev"]').addEventListener('click', () => step(-1)); $('[data-z="next"]').addEventListener('click', () => step(1));
  zoom.addEventListener('click', (e) => { if (e.target === zoom || e.target.tagName === 'FIGURE') zoom.close(); });
  zoom.addEventListener('close', () => focusOn($('[data-v="open"]')));
  zoom.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); });
}

// THE REVIEW. The form on the page is the working copy; nothing is stored until Save.
// It is shown one part at a time: the four layers, then Confirm (the level, the safety flags, notes).
const itemIds = [...FINDINGS.flatMap((l) => l.items.map((it) => it.id)), ...SKIN.map((s) => s.id)];
const stepIds = [...FINDINGS.map((l) => l.id), 'skin', 'confirm'];
let stepAt = stepIds[0], levelSeg = null;
function setStep(id, { quiet = false, focus = false } = {}) {
  if (!stepIds.includes(id)) return;
  const was = stepIds.indexOf(stepAt), now = stepIds.indexOf(id); stepAt = id;
  for (const b of $$('[data-steps] button')) b.setAttribute('aria-pressed', String(b.dataset.stepTo === id));
  for (const s of $$('[data-step]', form)) s.hidden = s.dataset.step !== id;
  if (quiet) return;
  const panel = $(`[data-step="${id}"]`, form);
  if (was !== now) rise(panel, now > was ? 24 : -24, 0);
  toTabs();
  if (focus) focusOn($('h3, legend', panel));
  levelSeg?.update();
}
function fillReview() {
  const rv = cur.review || {}, grades = rv.grades || {}, saved = reviewed(cur);
  form.reset();
  for (const id of itemIds) { const v = grades[id]; if (Number.isInteger(v) && v >= 0 && v <= 3) form.elements[`g-${id}`].value = String(v); }
  const told = Array.isArray(cur.safety) ? cur.safety : [], has = saved ? (Array.isArray(rv.flags) ? rv.flags : []) : told, flags = has.some((f) => f !== SAFETY_NONE) ? has.filter((f) => f !== SAFETY_NONE) : has;
  for (const box of $$('input[name="flag"]', form)) box.checked = flags.includes(box.value);
  for (const n of $$('[data-told]', form)) n.hidden = !told.includes(n.dataset.told);
  form.elements.level.value = saved && rv.level !== suggestedLevel(grades) ? String(rv.level) : 'auto';
  form.elements.by.value = typeof rv.by === 'string' ? rv.by : ''; form.elements.notes.value = typeof rv.notes === 'string' ? rv.notes : ''; form.elements.share.checked = rv.share === true;
  // The plan: what was saved, or (nothing saved yet) filled in from the grading, and kept in step with it until a line is changed by hand.
  const plan = cleanPlan(rv.plan), empty = !Object.values(plan.tx).some((x) => x.length) && !plan.am.length && !plan.includes.length;
  form.elements['skin-type'].value = plan.skin.type; form.elements.fitz.value = String(plan.skin.fitz); form.elements.ret.checked = plan.skin.ret;
  planAuto = empty; planAlign = plan.align;
  if (empty) form.elements['p-age'].value = typeof cur.answers?.age === 'string' ? cur.answers.age : ''; else putPlan(plan);
  levelSeg?.update();
}
function readReview() {
  const grades = {}; for (const id of itemIds) { const v = form.elements[`g-${id}`].value; if (v !== '') grades[id] = +v; }
  const pick = form.elements.level.value, suggested = suggestedLevel(grades);
  return { grades, suggested, level: pick === 'auto' ? suggested : +pick, flags: $$('input[name="flag"]:checked', form).map((b) => b.value),
    notes: form.elements.notes.value.trim().slice(0, LIMITS.notes), by: form.elements.by.value.trim().slice(0, LIMITS.by), share: form.elements.share.checked,
    skin: { type: form.elements['skin-type'].value, fitz: +form.elements.fitz.value || 0, ret: form.elements.ret.checked } };
}
// Brings the rings, the words beside each grade, the suggested level and the summary at the bottom in line with the form.
function sync() {
  if (!cur) return;
  const now = readReview(), sums = layerSummary(now.grades);
  for (const s of sums) {
    const meter = $(`[data-meter="${s.id}"]`), line = s.peak ? `${s.pct}% of the most this layer can score. Highest grade ${s.peak}.` : 'Nothing graded 1 or more yet.';
    ring(meter, s.pct / 100, { label: `${s.pct}%` }); meter.setAttribute('aria-label', `${s.name}: ${line}`);
    $(`[data-score="${s.id}"]`).textContent = line;
    const b = $(`[data-steps] [data-step-to="${s.id}"]`); if (FINDINGS.find((l) => l.id === s.id).items.some((it) => it.id in now.grades)) b.dataset.has = ''; else delete b.dataset.has;
  }
  for (const l of FINDINGS) for (const it of l.items) { const w = $(`[data-word="${it.id}"]`), t = it.id in now.grades ? l.scale[now.grades[it.id]] : ''; if (w.textContent !== t) { w.textContent = t; if (t) replay(w, 'in'); } }
  for (const it of SKIN) { const w = $(`[data-word="${it.id}"]`), t = it.id in now.grades ? SKIN_SCALE[now.grades[it.id]] : ''; if (w.textContent !== t) { w.textContent = t; if (t) replay(w, 'in'); } }
  { const sk = skinSummary(now.grades), meter = $('[data-meter="skin"]'), line = sk.peak ? `${sk.pct}% of the most the skin can score. Highest grade ${sk.peak}.` : 'Nothing graded 1 or more yet.';
    ring(meter, sk.pct / 100, { label: `${sk.pct}%` }); meter.setAttribute('aria-label', `Skin: ${line}`); $('[data-score="skin"]').textContent = line;
    const b = $('[data-steps] [data-step-to="skin"]'); if (SKIN.some((it) => it.id in now.grades)) b.dataset.has = ''; else delete b.dataset.has; }
  if (planAuto) fillPlan(now);
  drawPlanSum(now); queuePreview();
  // No level is shown until there is one: a grade, a level chosen by hand, or a saved review. Until then the only number on the page is the patient's own.
  const saved = reviewed(cur), graded = Object.keys(now.grades).length > 0, has = graded || saved || form.elements.level.value !== 'auto', con = $('[data-s="con"]');
  $('[data-s="chip"]').textContent = graded ? String(now.suggested) : '';
  $('[data-s="words"]').textContent = has ? `Level ${now.level}. ${now.level ? levelWords(now.level) : 'Nothing graded 1 or more.'}` : 'Nothing graded yet.';
  con.textContent = has ? `Level ${now.level}` : 'Not graded yet'; con.classList.toggle('off', !has);
  const state = dirty ? 'Your grading, not saved yet' : saved ? (cur.review.share ? 'Your grading, saved and shared' : 'Your grading, saved') : 'Your grading', k = $('[data-s="con-k"]');
  if (k.textContent !== state) k.textContent = state;
  // Save says it has saved, in the button itself, until something changes again. The Grade tab carries a dot while there is work not saved.
  $('[data-s="save"]').textContent = saved && !dirty ? 'Saved' : 'Save'; $('[data-s="unsaved"]').hidden = !dirty;
  $('[data-l="save"]').textContent = saved && !dirty ? 'Saved' : 'Save';
}
async function saveReview(e) {
  e.preventDefault(); if (!cur) return;
  const now = readReview(), btn = e.submitter?.matches?.('[data-l="save"]') ? e.submitter : $('[data-s="save"]');
  btn.setAttribute('aria-busy', 'true'); mine = true;
  try {
    let pk = []; try { pk = await store.packages(); } catch {}
    const plan = readPlan(now), doc = now.share ? docOf(now, plan, pk) : null;
    cur = await store.saveReview(cur.id, { ...now, plan, doc });
    dirty = false; clearOops(); stale.hidden = true; drawHead(); drawBooking(false); sync(); drawInbox(); drawOverview();
    replay(btn, 'done');
  } catch (err) { oops(err); shake($('.cl-sum')); toast('Not saved.', { tone: 'warn' }); } finally { mine = false; btn.removeAttribute('aria-busy'); }
}
function wireReview() {
  levelSeg = bindIndicator($('[data-levels]')); bindIndicator($('[data-steps]'));
  const touched = () => { dirty = true; sync(); };
  // "None of the above" and the other safety flags take each other's place.
  form.addEventListener('change', (e) => { const b = e.target; if (b.name !== 'flag' || !b.checked) return; for (const x of $$('input[name="flag"]', form)) if (x !== b && (b.value === SAFETY_NONE || x.value === SAFETY_NONE)) x.checked = false; });
  form.addEventListener('change', touched); form.addEventListener('input', (e) => { if (e.target.matches('input[type="text"], textarea')) touched(); });
  // The plan's fields belong to the same form (form="cl-review") but sit on the Plan tab. A change by hand there stops the filling in from the grading.
  const planBox = $('[data-l="form"]');
  planBox.addEventListener('input', (e) => { planAuto = false; dirty = true; if (e.target.tagName === 'TEXTAREA') fit(e.target); sync(); });
  planBox.addEventListener('change', () => { planAuto = false; dirty = true; sync(); });
  $('[data-l="refill"]').addEventListener('click', () => { planAuto = true; dirty = true; sync(); toast('Filled in again from the grading.'); });
  $('[data-l="pdf"]').addEventListener('click', (e) => savePdf(e.currentTarget));
  for (const [k, tab] of [['grade', 'cl-t-grade'], ['plan', 'cl-t-plan'], ['book', 'cl-t-book']]) $(`[data-o="${k}"]`).addEventListener('click', () => { tabsCtl.select(tab); toTabs(); });
  form.addEventListener('submit', saveReview);
  form.addEventListener('click', (e) => { const b = e.target.closest('[data-step-to]'); if (b) setStep(b.dataset.stepTo, { focus: !b.closest('[data-steps]') }); });
  // 0 to 3 on the keyboard grades the finding in focus and moves to the next one, into the next layer after the last.
  form.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || !/^[0-3]$/.test(e.key) || !e.target.matches?.('.app-grade input')) return;
    e.preventDefault();
    const groups = $$('.app-grade', form), i = groups.indexOf(e.target.closest('.app-grade')), radio = $(`input[value="${e.key}"]`, groups[i]);
    radio.checked = true; radio.dispatchEvent(new Event('change', { bubbles: true }));
    const next = groups[i + 1]; if (!next) { radio.focus(); return; }
    const layer = next.closest('[data-step]').dataset.step; if (layer !== stepAt) setStep(layer);
    ($('input:checked', next) || $('input', next)).focus();
  });
  $('[data-reload]').addEventListener('click', () => { dirty = false; openPatient(cur.id, true); });
}

// THE OVERVIEW: what a doctor needs at a glance. The level (the clinic's own once saved, the patient's likely one until then), the six angles,
// the age group, what they notice, the safety flags they ticked, the booking and where the plan stands.
function drawOverview() {
  if (!cur) return;
  const saved = reviewed(cur), likely = likelyOf(cur), rv = cur.review || {};
  $('[data-o="level"]').textContent = saved ? levelName(rv.level) : likely === null ? 'Not enough to say yet' : `Likely ${levelName(likely)}`;
  $('[data-o="words"]').textContent = saved ? `Confirmed by the clinic. ${PACKAGES[rv.level] ? `${PACKAGES[rv.level].name}. ` : ''}${rv.share ? 'Shared with the patient, with the plan.' : 'Not shared with the patient yet.'}${rv.by ? ` Assessed by ${rv.by}.` : ''}`
    : `From the patient\u2019s answers. ${likely && PACKAGES[likely] ? `${PACKAGES[likely].name}. ` : ''}Grade the face to confirm the level.`;
  $('[data-o="strip"]').replaceChildren(...VIEWS.map((v) => el('button', { class: `app-thumb${photos[v.id] ? ' done' : ''}`, type: 'button', disabled: !photos[v.id], 'aria-label': `${v.name}${photos[v.id] ? '' : ': not sent'}`, onclick: () => { viewAt = v.id; drawViewer(true); tabsCtl.select('cl-t-photos'); toTabs(); } },
    photos[v.id] ? el('img', { src: photos[v.id], alt: '', loading: 'lazy', decoding: 'async' }) : null, el('span', { text: v.short }))));
  const a = cur.answers || {}, opt = (id, val) => about.find((g) => g.id === id)?.options.find((o) => o[0] === val)?.[1] || 'Not answered';
  const told = SAFETY.filter(([id]) => (cur.safety || []).includes(id)).map((s) => s[1]), b = cur.booking && dateOf(cur.booking.date) ? cur.booking : null;
  const plan = cleanPlan(rv.plan), planWords = !saved ? 'Not started' : rv.share ? 'Shared with the patient' : Object.values(plan.tx).some((x) => x.length) || plan.am.length ? 'Saved, not shared' : 'Not started';
  const pair = (t, d, warn = false) => el('div', { class: 'app-list-row' }, el('dt', { text: t }), el('dd', { class: warn ? 'cl-warn' : '', text: d }));
  $('[data-o="facts"]').replaceChildren(pair('Age group', a.age || 'Not given'), ...(a.focus ? [pair('Notices most', opt('focus', a.focus))] : []), pair('Safety', told.length ? told.join('\n') : 'None ticked', told.length > 0),
    pair('Consultation', b ? `${bookingText(b)}, ${cityOf(b.clinic)}${b.by === 'patient' ? ' (booked by the patient)' : ''}` : 'Not booked'), pair('Plan', planWords), ...(saved && likely !== null ? [pair('App\u2019s estimate', `LVL ${likely}${likely === rv.level ? ', the same level' : ''}`)] : []), pair('Scan', `${have().length} of ${VIEWS.length} angles`));
}

// THE PLAN. Its fields are part of the review form. While planAuto is on, they follow the grading (suggestPlan in data/plan.js).
let planAuto = true, planAlign = null, frontImg = null, alignFor = '', previewTimer = 0, packagesCache = [];
const F = (n) => form.elements[n];
const linesOf = (n) => F(n).value.split('\n').map((x) => x.trim()).filter(Boolean);
function putPlan(p) {
  F('p-age').value = p.age; for (const l of FINDINGS) F(`p-tx-${l.id}`).value = p.tx[l.id].join('\n');
  F('p-schedule').value = p.schedule.join('\n'); F('p-price').value = p.price; F('p-value').value = p.value; F('p-includes').value = p.includes.join('\n'); F('p-pay').value = p.pay;
  F('p-shape').value = p.shape.join('\n'); F('p-am').value = p.am.join('\n'); F('p-pm').value = p.pm.join('\n'); F('p-skintx').value = p.skinTx.join('\n');
  fitAll();
}
// Each box of the plan grows with what is in it, so no line is hidden behind a scroll inside it.
const fit = (t) => { if (!t.offsetParent) return; t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; };
const fitAll = () => { for (const t of $$('[data-l="form"] textarea')) fit(t); };
function fillPlan(now) {
  const age = F('p-age').value || (typeof cur?.answers?.age === 'string' ? cur.answers.age : ''), shape = F('p-shape').value, pay = F('p-pay').value;
  const p = suggestPlan({ grades: now.grades, level: now.level, flags: now.flags, skin: now.skin, age, packages: packagesCache });
  putPlan({ ...p, shape: shape.split('\n').filter(Boolean), pay: pay || p.pay }); // the facial shape and the payment are only ever typed or chosen
}
function readPlan(now = readReview()) {
  return cleanPlan({ age: F('p-age').value, skin: now.skin, tx: Object.fromEntries(FINDINGS.map((l) => [l.id, linesOf(`p-tx-${l.id}`)])), schedule: linesOf('p-schedule'), price: F('p-price').value,
    value: F('p-value').value, includes: linesOf('p-includes'), pay: F('p-pay').value, shape: linesOf('p-shape'), am: linesOf('p-am'), pm: linesOf('p-pm'), skinTx: linesOf('p-skintx'), align: planAlign });
}
const today = () => isoOf(new Date());
const docOf = (now, plan, pk = packagesCache) => planDocument({ rec: cur, review: { grades: now.grades, level: now.level, by: now.by }, plan, packages: pk, date: today(), clinicName: cityOf(cur.booking?.clinic || cur.clinic) });
function drawPlanSum(now) {
  const has = reviewed(cur) || Object.keys(now.grades).length > 0 || form.elements.level.value !== 'auto';
  $('[data-l="con"]').textContent = has ? (levelName(now.level) || `Level ${now.level}`) : 'Not graded yet'; $('[data-l="con"]').classList.toggle('off', !has);
  $('[data-l="con-k"]').textContent = dirty ? 'The plan, not saved yet' : reviewed(cur) ? (cur.review.share ? 'The plan, saved and shared' : 'The plan, saved') : 'The plan';
  $('[data-l="line"]').textContent = planAuto ? 'Filled in from your grading, and kept in step with it. Change any line to make it yours: one item per line.' : 'Your own version. One item per line.';
  const notes = skinPlan(now.grades, now.skin, now.flags).notes;
  $('[data-l="notes"]').replaceChildren(...notes.map((t) => el('li', { text: t }))); $('[data-l="notes"]').hidden = !notes.length;
}
// The preview of what the patient will see, redrawn a moment after the last change.
function queuePreview() { clearTimeout(previewTimer); if (tabsCtl?.current()?.id !== 'cl-t-plan') return; previewTimer = setTimeout(drawPreview, 160); }
function drawPreview() { if (!cur) return; const now = readReview(); renderPlan($('[data-l="doc"]'), docOf(now, readPlan(now)), planAlign ? frontImg : null); }
// Opening the Plan tab: the packages (staff only), and the front photo, with the eyes and chin found on it so the face map lines up.
async function enterPlan() {
  if (!cur) return;
  const id = cur.id; requestAnimationFrame(fitAll);
  if (!packagesCache.length) { try { packagesCache = await store.packages(); } catch (e) { oops(e); } if (planAuto && cur?.id === id) { sync(); } }
  drawPreview();
  if (alignFor === id || !photos.front) return;
  alignFor = id; const img = await loadImage(photos.front); if (cur?.id !== id || !img) return;
  frontImg = img;
  if (!planAlign) {
    const det = await loadDetector(), r = det ? await det.still(img) : null;
    if (cur?.id !== id) return;
    if (r?.found && r.points.length >= 68) {
      const mid = (a, b) => { const pts = r.points.slice(a, b); return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]; };
      const found = [mid(36, 42), mid(42, 48), r.points[8]]; planAlign = cleanPlan({ align: found }).align;
    }
  }
  drawPreview();
}
async function savePdf(btn) {
  if (!cur || btn.hasAttribute('aria-busy')) return;
  btn.setAttribute('aria-busy', 'true');
  try { const now = readReview(), doc = docOf(now, readPlan(now)); await givePdf(await planPdf(doc, planAlign ? frontImg : null), pdfName(doc)); }
  catch (e) { oops(e); } finally { btn.removeAttribute('aria-busy'); }
}

// THE CONSULTATION. Clinic, then a day in the next 30, then a time that is free in the clinic's own calendar (calendar.js, the same times
// the patient app offers) and that no other check-in has. The check-in's current booking is always offered too, so it can be kept. Each clinic's times are kept 2 minutes.
// A visit booked on the website or by phone is no longer a free time, so for those (already) every half hour from 8 to 8 is offered, from today for 60 days.
const bform = $('[data-b="form"]');
let changing = false, already = false, clinicSeg = null;
const HALVES = Array.from({ length: 25 }, (_, i) => `${String(8 + (i >> 1)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const realCache = new Map(); let real = null; // real: { ok, times, taken } for the clinic on show, null while it loads
// The times already known for a clinic (from the last 2 minutes), so the days drawn before loading are never another clinic's.
const cached = (clinic) => { const hit = realCache.get(clinic); return hit && Date.now() - hit.at < 120000 ? hit.res : null; };
async function loadReal(clinic) {
  const hit = cached(clinic); if (hit) { real = hit; return true; }
  real = null; const days = nextDays(30, 1), from = isoOf(days[0]), to = isoOf(days.at(-1));
  const [cal, taken] = await Promise.all([freeTimes(clinic, from, to), store.taken(clinic, from, to).catch(() => new Set())]), res = { ...cal, taken }; // if taken fails, the database still refuses a taken time
  if (res.ok) realCache.set(clinic, { at: Date.now(), res });
  if (bClinic() !== clinic) return false; // another clinic was chosen meanwhile
  real = res; return true;
}
function slotsAt(clinic, iso) {
  const all = already ? HALVES : (real?.ok && real.times.get(iso)) || [], list = all.filter((t) => !real?.taken?.has(`${iso} ${t}`)), b = cur?.booking;
  if (b && b.clinic === clinic && b.date === iso && b.time && !list.includes(b.time)) list.push(b.time);
  return list.sort();
}
// Loads the clinic's free times, then draws the days again, keeping a day and time only if nothing else was chosen meanwhile.
async function refreshTimes(keepDay = '', keepTime = '') {
  const clinic = bClinic(); if (!clinic || !(await loadReal(clinic))) return;
  const day = bDay() || keepDay, time = bTime() || keepTime;
  drawDays(day); if (bDay()) drawTimes(time);
}
const nextDays = (n = already ? 60 : 30, from = already ? 0 : 1) => { const t = new Date(); return Array.from({ length: n }, (_, i) => new Date(t.getFullYear(), t.getMonth(), t.getDate() + i + from)); };
const bClinic = () => $('input[name="b-clinic"]:checked', bform)?.value || '';
const bDay = () => $('input[name="b-day"]:checked', bform)?.value || '';
const bTime = () => $('input[name="b-time"]:checked', bform)?.value || '';
function drawDays(keep = '') {
  const clinic = bClinic(), days = nextDays();
  $('[data-b="days"]').replaceChildren(...Array.from({ length: days[0].getDay() }, () => el('i', { 'aria-hidden': 'true' })), ...days.map((d, i) => {
    const iso = isoOf(d), open = slotsAt(clinic, iso).length > 0;
    return el('label', null, el('input', { type: 'radio', name: 'b-day', value: iso, disabled: !open, checked: open && iso === keep, 'aria-label': `${fLong.format(d)}${open ? '' : ', no free times'}` }),
      el('span', null, i === 0 || d.getDate() === 1 ? el('small', { text: fMonth.format(d).replace('.', '') }) : null, String(d.getDate())));
  }));
  for (const a of $$('[data-cal]')) a.hidden = a.dataset.cal !== clinic;
  drawTimes('');
}
function drawTimes(keep = '', play = false) {
  const slots = bDay() ? slotsAt(bClinic(), bDay()) : [];
  $('[data-b="times"]').replaceChildren(...slots.map((t) => el('label', null, el('input', { type: 'radio', name: 'b-time', value: t, checked: t === keep }), el('span', { text: clock(t) }))));
  const pick = $('[data-b="pick"]'), c = clinicOf(bClinic()), any = nextDays().some((d) => slotsAt(bClinic(), isoOf(d)).length > 0);
  pick.hidden = slots.length > 0; $('[data-b="err"]').textContent = '';
  pick.textContent = already ? 'Choose the day, then the time the patient already has.' : !real ? 'Loading the clinic\u2019s free times\u2026' : !real.ok ? `The ${c?.city || 'clinic'} calendar could not be loaded. Try again in a moment, or book in the live calendar (menu).` : !any ? `No free times in the ${c?.city || 'clinic'} calendar in the next 30 days. Open hours in the live calendar (menu), or book by phone there.` : 'Choose a day to see its times.';
  if (play) stagger($('[data-b="times"]'), { step: 22, y: 10 });
}
// fresh: start the form again from the record (another check-in, or a change from another tab). Otherwise leave what is being chosen alone.
function drawBooking(fresh) {
  const b = cur.booking && dateOf(cur.booking.date) ? cur.booking : null;
  if (fresh) { changing = false; setAlready(false); }
  $('[data-b="done"]').hidden = !b; bform.hidden = !!b && !changing; $('[data-b="keep"]').hidden = !b;
  $('[data-b="h"]').textContent = b ? 'Choose a new time.' : 'Book the consultation.';
  $('[data-s="booked"]').hidden = !b;
  for (const n of document.querySelectorAll('[data-b="deposit"], [data-l="deposit"]')) n.hidden = !b || !paidOnline(); // the patient paid it on the HighLevel page, even if staff moved the visit since; only HighLevel knows for sure
  const over = visitOver(b); $('[data-b="change"]').textContent = over ? 'Book another visit' : 'Change'; $('[data-b="cancel"]').hidden = over;
  drawOther(); drawTold(); drawCal();
  if (b) { const c = clinicOf(b.clinic); $('[data-b="when"]').textContent = bookingText(b); $('[data-b="where"]').textContent = `${over ? 'This date has passed. ' : ''}${c ? `AAA Clinics ${c.city}, ${c.street} ${c.rest}` : ''}`; }
  if (fresh || !bClinic()) {
    const clinic = clinicOf(b?.clinic || cur.clinic)?.id || clinics[0].id;
    $(`input[name="b-clinic"][value="${clinic}"]`, bform).checked = true; clinicSeg?.update();
    real = cached(clinic); drawDays(b?.date || ''); if (b && bDay()) drawTimes(b.time);
    refreshTimes(b?.date || '', b?.time || '');
  }
}
// Switches the form between free times and any time, for a visit that is already booked. The caller draws the days again.
function setAlready(on) {
  already = on; $('[data-b="had-note"]').hidden = !on;
  $('[data-b="had"]').textContent = on ? 'Show free times instead' : 'Already booked by phone or on the website?'; $('[type="submit"]', bform).textContent = on ? 'Save this visit' : 'Book consultation';
}
// A visit this patient has booked on another of their check-ins, so nobody books them twice by mistake.
function drawOther() {
  const note = $('[data-b="other"]'), o = cur && everyone.find((r) => r.id !== cur.id && r.accountId === cur.accountId && r.booking && !visitOver(r.booking));
  note.hidden = !o; note.textContent = o ? `This patient already has a consultation on ${bookingText(o.booking)} in ${cityOf(o.booking.clinic)}, from another check-in.` : '';
}
// Whether the patient's phone was told about the change just made here, so staff know when to call. Only for the check-in it was made on, until another is opened.
const TOLD = { wait: 'Sending the patient a notification.', sent: 'A notification was sent to the patient\u2019s phone.', 'no-device': 'This patient does not have notifications on. Please call them about this.',
  'not-set-up': 'Notifications are not set up yet. Please call the patient about this.', failed: 'The notification could not be sent. Please call the patient about this.' };
let told = null;
function drawTold() {
  const note = $('[data-b="told"]'), word = told && told.id === cur?.id ? told.word : '';
  note.hidden = !word; note.textContent = word ? TOLD[word] || TOLD.failed : ''; note.classList.toggle('good', word === 'sent');
}
async function tell(id, what) {
  const mineNow = told = { id, word: 'wait' }; drawTold();
  const r = await store.tellPatient(id, what); if (told !== mineNow) return; // a later change has its own answer
  told.word = r.sent ? 'sent' : r.reason; drawTold();
}
// WHETHER HIGHLEVEL MATCHES. Just after a change: what HighLevel answered. Any other time: what the app knows it holds. Trying again is always safe.
const paidOnline = () => cur?.booking?.by === 'patient' || cur?.held?.online === true;
const CAL = { wait: 'Updating the HighLevel calendar.', added: 'Added to the HighLevel calendar.', moved: 'Moved in the HighLevel calendar.', cancelled: 'Cancelled in the HighLevel calendar.', same: 'The HighLevel calendar matches.',
  'added-old-left': 'The new time is in HighLevel, but the earlier appointment was not found there or could not be cancelled. Please cancel it in HighLevel.',
  'not-found': 'The appointment was not found in HighLevel under this patient\u2019s email or phone. Please cancel it there yourself.',
  'not-set-up': 'HighLevel is not connected yet. Please make this change in HighLevel yourself.', refused: 'HighLevel did not accept the clinic\u2019s key. Please make this change in HighLevel yourself, and have the key checked.',
  check: 'The visit is saved here, but HighLevel does not show it under this patient\u2019s email or phone. Please check it in HighLevel.',
  'no-contact': 'This patient has no email or phone number, so HighLevel cannot take the booking. Please add it there yourself.', taken: 'HighLevel says this time is not free. Please choose another time.',
  failed: 'HighLevel did not confirm this change, so its calendar may not match. Try again, or check it in HighLevel.' };
const CAL_GOOD = ['added', 'moved', 'cancelled', 'same'], CAL_AGAIN = ['failed', 'refused', 'not-set-up', 'taken', 'lost', 'left'];
let calSaid = null;
function drawCal() {
  const box = $('[data-b="cal"]'), b = cur?.booking, h = cur?.held, over = visitOver(b), match = b && (b.by === 'patient' || (h && ['clinic', 'date', 'time'].every((x) => h[x] === b[x])));
  let word = calSaid && calSaid.id === cur?.id ? calSaid.word : '', text = CAL[word] || '';
  if (!word && b && !over && !match) { word = 'lost'; text = h ? `HighLevel still has this visit on ${bookingText(h)}, ${cityOf(h.clinic)}.` : 'This visit has not been added to HighLevel from here.'; }
  if (!word && !b && h && !visitOver(h)) { word = 'left'; text = `This visit was cancelled here, but HighLevel may still have it on ${bookingText(h)}, ${cityOf(h.clinic)}.`; }
  box.hidden = !word; box.classList.toggle('good', CAL_GOOD.includes(word)); $('[data-b="cal-say"]').textContent = text;
  const again = $('[data-b="cal-again"]'); again.hidden = !CAL_AGAIN.includes(word); again.textContent = word === 'lost' && !h ? 'Add it to HighLevel' : word === 'lost' || word === 'left' ? 'Update HighLevel' : 'Try again';
}
// Asks HighLevel to match the booking as saved, then reads back what it holds.
async function matchCalendar() {
  const id = cur.id, said = calSaid = { id, word: 'wait' }; drawCal();
  const word = await store.matchCalendar(id); if (calSaid !== said) return word;
  said.word = word; if (word === 'taken') return word;
  const now = await store.get(id).catch(() => null); if (now && cur?.id === id) { cur = now; drawHead(); drawBooking(false); sync(); }
  drawCal(); return word;
}
async function writeBooking(booking) {
  mine = true; const known = already && !!booking, had = cur.booking, same = had && booking && ['clinic', 'date', 'time'].every((x) => had[x] === booking[x]);
  try {
    cur = await store.saveBooking(cur.id, booking); const id = cur.id;
    const word = await matchCalendar();
    if (word === 'taken' && known) { if (calSaid?.id === id) calSaid.word = 'check'; } // most likely booked under other details: staff say the visit is theirs, so it stays
    else if (word === 'taken') { // someone took it in HighLevel since the times were loaded: put back what was there
      calSaid = null; const back = await store.saveBooking(id, had ? { clinic: had.clinic, date: had.date, time: had.time } : null); if (cur?.id !== id) { toast('That time was not free in HighLevel, so the visit was not booked.'); return false; }
      cur = back; drawCal(); throw Object.assign(new Error('HighLevel says that time is no longer free. Please choose another.'), { kind: 'slot' });
    }
    if (cur?.id !== id) { tell(id, !booking ? 'cancelled' : had && !same ? 'changed' : 'booked'); return false; } // another check-in was opened meanwhile
    changing = false; realCache.clear(); clearOops(); drawHead(); drawBooking(true); sync(); drawInbox(); tell(cur.id, !booking ? 'cancelled' : had && !same ? 'changed' : 'booked'); return true;
  } catch (e) {
    if (e?.kind !== 'slot') { oops(e); return false; }
    realCache.clear(); await refreshTimes(); $('[data-b="err"]').textContent = e.message; return false; // someone took it since the times were loaded
  } finally { mine = false; }
}
function wireBooking() {
  clinicSeg = bindIndicator($('[data-b="clinics"]'));
  bform.addEventListener('change', (e) => { if (e.target.name === 'b-clinic') { real = cached(bClinic()); drawDays(''); refreshTimes(); } else if (e.target.name === 'b-day') drawTimes(bTime(), true); else $('[data-b="err"]').textContent = ''; });
  bform.addEventListener('submit', async (e) => {
    e.preventDefault(); const btn = $('[type="submit"]', bform); if (!cur || btn.hasAttribute('aria-busy')) return;
    const booking = { clinic: bClinic(), date: bDay(), time: bTime() };
    if (!booking.date || !slotsAt(booking.clinic, booking.date).includes(booking.time)) { $('[data-b="err"]').textContent = booking.date ? 'Choose a time.' : 'Choose a day, then a time.'; shake($(booking.date ? '[data-b="times"]' : '[data-b="days"]')); return; }
    btn.setAttribute('aria-busy', 'true'); let ok; try { ok = await writeBooking(booking); } finally { btn.removeAttribute('aria-busy'); }
    if (ok) { const done = $('[data-b="done"]'); rise(done, 0, 18); toTabs(); focusOn(done); } // the card that takes the form's place says it is booked
  });
  $('[data-b="had"]').addEventListener('click', () => { const day = bDay(), time = bTime(); setAlready(!already); drawDays(day); if (bDay()) drawTimes(time); });
  $('[data-b="change"]').addEventListener('click', () => { changing = true; drawBooking(false); rise(bform); focusOn($('[data-b="h"]')); });
  $('[data-b="keep"]').addEventListener('click', () => { changing = false; drawBooking(true); focusOn($('[data-b="change"]')); });
  $('[data-b="cal-again"]').addEventListener('click', async (e) => { const btn = e.currentTarget; if (!cur || btn.hasAttribute('aria-busy')) return; btn.setAttribute('aria-busy', 'true'); try { await matchCalendar(); drawCal(); } finally { btn.removeAttribute('aria-busy'); } });
  $('[data-b="cancel"]').addEventListener('click', async (e) => {
    const btn = e.currentTarget; if (btn.hasAttribute('aria-busy')) return;
    if (!(await ask({ title: 'Cancel this consultation?', text: `${cur?.booking ? bookingText(cur.booking) : ''}${paidOnline() ? '. This patient booked online with a deposit. If the clinic is the one cancelling, refund it in HighLevel.' : ''}`, yes: 'Cancel the booking', no: 'Keep it', danger: true, opener: btn }))) return;
    btn.setAttribute('aria-busy', 'true'); let ok; try { ok = cur && await writeBooking(null); } finally { btn.removeAttribute('aria-busy'); }
    if (ok) { rise(bform); focusOn($('[data-b="h"]')); toast('Booking cancelled.'); }
  });
}

// THE MENU, AND THE THINGS BEHIND A QUESTION
async function closeSide(opener) {
  if (dirty && !(await ask({ title: 'Sign out without saving?', text: 'Your grading on this check-in is not saved yet.', yes: 'Sign out', no: 'Stay', opener }))) return;
  if (!dirty && quick?.busy() && !(await ask({ title: 'Sign out and clear the pre-consults?', text: 'The pre-consult patients on this page are not stored. Copy or download today\u2019s list first if the nurse needs it.', yes: 'Sign out', no: 'Stay', opener }))) return;
  await store.signOut(); lock();
  if (location.hash) { skipHash = false; try { history.replaceState(null, '', location.pathname + location.search); } catch {} }
  route();
}
async function removeThis(opener) {
  if (!cur || !(await ask({ title: 'Remove this check-in?', text: `It and its photos are deleted, for the patient too. This cannot be undone.${cur.booking && !visitOver(cur.booking) ? ' Its visit stays in HighLevel. If the visit is off, cancel the booking first.' : ''}`, yes: 'Remove', danger: true, opener }))) return;
  mine = true;
  try { await store.remove(cur); } catch (e) { oops(e); return; } finally { mine = false; }
  goInbox('The check-in was deleted.');
}

// Which tab is open, for the styles: the bar with Save sits flush to the bottom on Grade, and on a phone the patient's header is smaller once past Photos.
function markTab() { root.dataset.tab = (tabsCtl?.current()?.id || 'cl-t-overview').replace('cl-t-', ''); }

// START
function wire() {
  door.addEventListener('submit', async (e) => {
    e.preventDefault(); const { email, password } = door.elements, msg = $('#cl-in-msg'), btn = $('[type="submit"]', door);
    if (btn.hasAttribute('aria-busy')) return;
    const wrong = (text, field) => { msg.textContent = text; shake($('.cl-fields')); field.focus(); };
    msg.textContent = '';
    if (!email.value.trim()) return wrong('Please add your staff email.', email);
    if (!password.value) return wrong('Please add your password.', password);
    btn.setAttribute('aria-busy', 'true');
    try {
      const res = await store.signIn(email.value, password.value);
      if (res.code) { askMail(res.code, true); return; }
      if (!res.ok) return wrong(res.error, password);
      if (res.next === 'setup') await fillSetup();
      door.reset(); showStep(res.next === 'setup' ? setupForm : codeForm);
    } catch (err) { wrong(err?.code === 'storage' ? err.message : 'Something went wrong. Please try again.', password); } finally { btn.removeAttribute('aria-busy'); }
  });
  // The code, after the password (codeForm) or to finish the first-time setup (setupForm). Right: the desk opens. Wrong: say so and stay.
  for (const form of [codeForm, setupForm]) form.addEventListener('submit', async (e) => {
    e.preventDefault(); const input = form.elements.code, msg = $('.app-field-msg', form), btn = $('[type="submit"]', form);
    if (btn.hasAttribute('aria-busy')) return;
    const wrong = (text) => { msg.textContent = text; shake($('.cl-fields', form)); input.select(); input.focus(); };
    msg.textContent = ''; btn.setAttribute('aria-busy', 'true');
    try {
      const res = await store.checkCode(input.value, form === setupForm ? setupId : null);
      if (!res.ok) return wrong(res.error);
      if (form === codeForm && resetting) {
        form.reset(); const r = await store.finishReset(resetting.pass);
        if (!r.ok) { resetting.pass = ''; codeWords(false); codeLocked(true); resetForm.elements.password.value = ''; $('#cl-rs-msg').textContent = r.error; showStep(resetForm); return; }
        await afterReset(r); return;
      }
      form.reset(); setupId = null; opened = trusted = true; try { sessionStorage.setItem(DOOR, '1'); } catch {}
      if (form === setupForm) toast('Two-step sign-in is on.');
      await route();
    } catch (err) { wrong(err?.code === 'storage' ? err.message : 'Something went wrong. Please try again.'); } finally { btn.removeAttribute('aria-busy'); }
  });
  // Typing a code: digits only, shown as 123 456, and it sends itself at the sixth digit.
  for (const input of [codeForm.elements.code, setupForm.elements.code, mailForm.elements.code]) input.addEventListener('input', () => {
    const d = input.value.replace(/\D/g, '').slice(0, 6); input.value = d.length > 3 ? `${d.slice(0, 3)} ${d.slice(3)}` : d;
    if (d.length === 6) input.form.requestSubmit();
  });
  for (const b of $$('[data-cl-act="restart"]')) b.addEventListener('click', async () => {
    await store.signOut(); for (const f of [codeForm, setupForm, joinForm, mailForm]) { f.reset(); $('.app-field-msg', f).textContent = ''; } mailTo = ''; endReset(); showDoor();
  });
  // New staff: an account of their own (joinForm), then, only if Supabase sends one, the code from their email (mailForm). Then back to the door,
  // with the email filled in: they can sign in once the clinic has put them on the staff list.
  $('[data-cl-act="join"]').addEventListener('click', () => { $('#cl-in-msg').textContent = ''; showStep(joinForm); });
  const madeIt = async (email) => {
    for (const f of [joinForm, mailForm]) { f.reset(); $('.app-field-msg', f).textContent = ''; } mailTo = '';
    showDoor(); door.elements.email.value = email;
    toast('Your account is made. Ask the clinic to add you to the staff list, then sign in here.', { tone: 'good', ms: 7000 });
  };
  function askMail(to, unfinished = false) {
    mailTo = to; mailForm.reset(); $('#cl-mail-msg').textContent = '';
    $('[data-cl="mail-to"]').textContent = `${unfinished ? 'This account still needs its code, so we sent a new one' : 'We sent a 6-digit code'} to ${to}. Type it here to finish your account.`;
    showStep(mailForm);
  }
  joinForm.addEventListener('submit', async (e) => {
    e.preventDefault(); const f = joinForm.elements, msg = $('#cl-join-msg'), btn = $('[type="submit"]', joinForm);
    if (btn.hasAttribute('aria-busy')) return;
    msg.textContent = ''; btn.setAttribute('aria-busy', 'true');
    try {
      const res = await store.join({ name: f.name.value, email: f.email.value, password: f.password.value });
      if (res.code) return askMail(res.code);
      if (!res.ok) { msg.textContent = res.error; shake($('.cl-fields', joinForm)); f[res.field]?.focus(); return; }
      await madeIt(f.email.value.trim());
    } catch (err) { msg.textContent = err?.code === 'storage' ? err.message : 'Something went wrong. Please try again.'; } finally { btn.removeAttribute('aria-busy'); }
  });
  mailForm.addEventListener('submit', async (e) => {
    e.preventDefault(); const input = mailForm.elements.code, msg = $('#cl-mail-msg'), btn = $('[type="submit"]', mailForm);
    if (btn.hasAttribute('aria-busy') || !mailTo) return;
    msg.textContent = ''; btn.setAttribute('aria-busy', 'true');
    try {
      const res = await store.confirmJoin(mailTo, input.value);
      if (!res.ok) { msg.textContent = res.error; shake($('.cl-fields', mailForm)); input.select(); input.focus(); return; }
      await madeIt(mailTo);
    } catch (err) { msg.textContent = err?.code === 'storage' ? err.message : 'Something went wrong. Please try again.'; } finally { btn.removeAttribute('aria-busy'); }
  });
  $('[data-cl-act="mail-again"]').addEventListener('click', async (e) => {
    const b = e.currentTarget; if (!mailTo || b.hasAttribute('aria-busy')) return; b.setAttribute('aria-busy', 'true');
    try { const res = await store.resendJoin(mailTo); toast(res.ok ? 'A new code is on its way.' : res.error); }
    catch { toast('Something went wrong. Please try again.'); } finally { b.removeAttribute('aria-busy'); }
  });
  // FORGOT PASSWORD: the staff email (forgotForm), then the emailed code and a new password (resetForm). An account with an authenticator app
  // gives that code as well (codeForm) before the password changes. Offered once the clinic's email is set up.
  store.emailReady().then((on) => { $('[data-cl="forgot"]').hidden = !on; });
  $('[data-cl-act="forgot"]').addEventListener('click', () => { $('#cl-in-msg').textContent = ''; $('#cl-fg-msg').textContent = ''; forgotForm.elements.email.value = door.elements.email.value.trim(); showStep(forgotForm); });
  forgotForm.addEventListener('submit', async (e) => {
    e.preventDefault(); const email = forgotForm.elements.email, msg = $('#cl-fg-msg'), btn = $('[type="submit"]', forgotForm);
    if (btn.hasAttribute('aria-busy')) return;
    msg.textContent = ''; btn.setAttribute('aria-busy', 'true');
    try {
      const res = await store.sendReset(email.value);
      if (!res.ok) { msg.textContent = res.error; shake($('.cl-fields', forgotForm)); email.focus(); return; }
      resetting = { to: res.to, verified: false, pass: '' }; resetForm.reset(); $('#cl-rs-msg').textContent = ''; codeLocked(false);
      $('[data-cl="reset-to"]').textContent = `If ${res.to} has an account, we just emailed it a 6-digit code. Type it here with your new password, 8 characters or more.`;
      showStep(resetForm);
    } catch (err) { msg.textContent = err?.code === 'storage' ? err.message : 'Something went wrong. Please try again.'; } finally { btn.removeAttribute('aria-busy'); }
  });
  resetForm.elements.code.addEventListener('input', (e) => { const d = e.target.value.replace(/\D/g, '').slice(0, 6); e.target.value = d.length > 3 ? `${d.slice(0, 3)} ${d.slice(3)}` : d; });
  resetForm.addEventListener('submit', async (e) => {
    e.preventDefault(); const f = resetForm.elements, msg = $('#cl-rs-msg'), btn = $('[type="submit"]', resetForm);
    if (btn.hasAttribute('aria-busy') || !resetting) return;
    msg.textContent = ''; btn.setAttribute('aria-busy', 'true');
    try {
      const res = await store.resetPassword(resetting.to, f.code.value, f.password.value, resetting.verified);
      if (!res.ok) { resetting.verified = res.verified; codeLocked(res.verified); msg.textContent = res.error; shake($('.cl-fields', resetForm)); f[res.field]?.focus(); return; }
      if (res.next === 'code') { resetting.verified = true; resetting.pass = f.password.value; codeLocked(true); codeForm.reset(); $('#cl-code-msg').textContent = ''; codeWords(true); showStep(codeForm); return; }
      await afterReset(res);
    } catch (err) { msg.textContent = err?.code === 'storage' ? err.message : 'Something went wrong. Please start again from “Forgot password?”.'; } finally { btn.removeAttribute('aria-busy'); }
  });
  $('[data-cl-act="reset-again"]').addEventListener('click', async (e) => {
    const b = e.currentTarget; if (!resetting || resetting.verified || b.hasAttribute('aria-busy')) return; b.setAttribute('aria-busy', 'true');
    try { const res = await store.sendReset(resetting.to); toast(res.ok ? 'A new code is on its way.' : res.error); }
    catch { toast('Something went wrong. Please try again.'); } finally { b.removeAttribute('aria-busy'); }
  });
  $('[data-cl-act="copy-key"]').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(($('#cl-qr-key').textContent || '').replace(/\s+/g, '')); toast('Key copied.'); } catch { toast('Could not copy. Please type the key instead.'); }
  });
  afterClose($('#cl-menu'), (v) => { if (v === 'close') closeSide(menuBtn); if (v === 'people') openPeople(menuBtn); if (v === 'quick') location.hash = '#quick'; });
  $('[data-p="more"]').addEventListener('click', (e) => openSheet($('#cl-more'), { opener: e.currentTarget }));
  afterClose($('#cl-more'), (v) => { if (v === 'remove') removeThis($('[data-p="more"]')); });
  tabsCtl = tabs($('#cl-tabs'), { onChange: (tab) => { markTab(); toTabs(); if (tab.id === 'cl-t-answers' && cur) drawResult(); if (tab.id === 'cl-t-grade') levelSeg?.update(); if (tab.id === 'cl-t-plan') enterPlan(); if (tab.id === 'cl-t-overview') drawOverview(); } }); markTab();
  wireInbox(); wireVisits(); wirePeople(); wireViewer(); wireReview(); wireBooking();
  quick = wireQuick({ root: document, packages: async () => { if (!packagesCache.length) packagesCache = await store.packages(); return packagesCache; } });

  // Leaving a check-in with grading that is not saved asks first.
  addEventListener('hashchange', async () => {
    if (skipHash) { skipHash = false; at = location.hash; return; }
    if (cur && dirty && wanted() !== cur.id) {
      const target = location.hash || '#inbox';
      skipHash = true; location.hash = at; // stay here while the question is open
      if (await ask({ title: 'Leave without saving?', text: 'Your grading on this check-in is not saved yet.', yes: 'Leave', no: 'Stay' })) { dirty = false; location.hash = target; }
      return;
    }
    if (cur && wanted() !== cur.id) dirty = false;
    route();
  });
  addEventListener('beforeunload', (e) => { if ((dirty && cur) || quick?.busy()) { e.preventDefault(); e.returnValue = ''; } }); // the pre-consults are nowhere but this page

  // A check-in that arrives, or that someone else on staff changes, shows without a reload.
  let queued = false;
  store.onChange((c) => {
    if (c.type === 'signout') { if (opened) { lock(); showDoor(); $('#cl-in-msg').textContent = 'You have been signed out. Please sign in again.'; } return; }
    if (!opened || mine) return;
    if (!queued) { queued = true; setTimeout(() => { queued = false; if (screen === 'desk') drawInbox(); }, 40); }
    if (!cur) return;
    if (c.id !== cur.id) return;
    if (c.type === 'remove') { goInbox('That check-in was removed.'); return; }
    if (dirty && c.type === 'put') stale.hidden = false; else openPatient(cur.id, true);
  });
}

if (root) { wire(); route(); }
