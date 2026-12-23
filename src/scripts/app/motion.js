// Motion for the LVL app. Small helpers on the Web Animations API, with no library and nothing from the network.
// Movement is transform and opacity only. Every helper honours "reduce motion": screens cross-fade, and the rest simply lands where it ends.
// The look of each piece is in styles/app.css; /app/kit/ shows them all working.
//
//   go(from, to, dir)            one screen leaves, the next arrives ('forward' | 'back' | 'up' | 'down' | 'fade'); resolves when done
//   stagger(container, opts)     the children come in one after another
//   countUp(el, to, opts)        a number counts in
//   progress(el, fraction)       a .app-progress bar
//   ring(el, fraction, opts)     a .app-ring progress ring
//   result(el, opts)             the three LVL rings and the level
//   slideIndicator(group)        moves the piece under the chosen item of a .app-seg or .app-tabs
//   bindIndicator(group)         keeps it in step from then on
//   tabs(tablist, opts)          tabs with arrow keys, panels and the sliding indicator
//   openSheet(dialog) closeSheet(dialog, value)   a <dialog class="app-sheet">; focus stays inside while it is open
//   toast(text, opts)            a short message under the top bar, one at a time
//   pager(el, opts)              swipeable pages with dots
//   splash(el, opts)             holds the splash, then lets it go
//   replay(el, cls)  shake(el)  draw(el)  flash(el)   play a CSS animation once more

const reduce = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
// True when the person has asked for less motion.
export const calm = () => reduce.matches;

const hasLinear = typeof CSS !== 'undefined' && CSS.supports?.('transition-timing-function', 'linear(0, 1)');
export const EASE = {
  out: 'cubic-bezier(.22, 1, .36, 1)', in: 'cubic-bezier(.5, 0, .9, .4)', inOut: 'cubic-bezier(.65, 0, .35, 1)',
  spring: hasLinear ? 'linear(0, .073, .245, .46, .674, .857, .996, 1.087, 1.135, 1.148, 1.136, 1.11, 1.078, 1.047, 1.02, 1, .987, .98, .978, .98, .984, .989, .993, .997, 1, 1.002, 1.003, 1.003, 1)' : 'cubic-bezier(.34, 1.56, .64, 1)',
};
export const TIME = { fast: 120, base: 220, slow: 380, slower: 640 };

const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const done = (a) => (a ? a.finished.catch(() => {}) : Promise.resolve());
const play = (el, frames, opts) => { try { return el.animate(frames, opts); } catch { return null; } };

// SCREENS
// go(from, to, dir): hides `from`, shows `to`, and resolves when the change has finished. Both are .app-screen elements inside one .app-screens.
//   dir 'forward' (the default) brings the new screen in from the right, 'back' from the left, 'up' from below, 'down' sends the old one down, 'fade' only fades.
//   A .app-screen.cover (the camera) always fades: it is fixed to the window and must not be moved.
//   opts.focus (default true): moves focus to [data-focus], or the screen's first heading, or the screen itself. opts.scroll (default true): back to the top.
// The old screen is gone before the new one starts to show, so the two are never seen on top of each other.
// A second call while one is running ends the first at once. With reduced motion the two screens cross-fade.
let cur = null; // the change that is running: { from, to, anims }
function settle() {
  if (!cur) return;
  const c = cur; cur = null;
  if (c.from) { c.from.hidden = true; c.from.inert = false; }
  for (const a of c.anims) try { a.cancel(); } catch {}
}
export async function go(from, to, dir = 'forward', { focus = true, scroll = true } = {}) {
  settle();
  if (!to || from === to) { if (to) to.hidden = false; return; }
  const cover = (el) => !!el?.classList?.contains('cover');
  const fade = dir === 'fade' || calm() || cover(from) || cover(to);
  const dx = dir === 'back' ? -1 : dir === 'forward' ? 1 : 0;
  const leaving = from && !from.hidden;
  to.hidden = false; to.inert = false;
  if (from) from.inert = true;
  if (scroll) try { scrollTo(0, 0); } catch {}
  const outMs = calm() ? 110 : 130, inMs = calm() ? 140 : 420, gap = calm() ? 0 : outMs; // not calm: the new screen waits until the old one has gone
  const shift = (x, y) => (fade ? 'none' : `translate3d(${x}px, ${y}px, 0)`);
  const out = leaving ? play(from, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: shift(dx * -36, dir === 'down' ? 40 : 0) }], { duration: outMs, easing: 'ease-out', fill: 'forwards' }) : null;
  const inn = play(to, [{ opacity: 0, transform: shift(dx * 56, dir === 'up' ? 48 : 0) }, { opacity: 1, transform: 'none' }], { duration: inMs, delay: out ? gap : 0, easing: EASE.out, fill: 'backwards' });
  const mine = { from, to, anims: [out, inn].filter(Boolean) }; cur = mine;
  if (out) done(out).then(() => { if (cur === mine) from.hidden = true; });
  else if (from) from.hidden = true;
  if (focus) { const t = to.querySelector('[data-focus]') || to.querySelector('h1, h2, .app-title') || to; if (!t.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) t.setAttribute('tabindex', '-1'); try { t.focus({ preventScroll: true }); } catch {} }
  await Promise.all(mine.anims.map(done));
  if (cur === mine) settle();
}

// stagger(container, { selector, step, delay, y }): the children (or the matches of `selector`) rise in, `step` ms apart. For lists made by a script;
// a fixed screen can use the class .app-stagger instead. Resolves when the last has landed.
export function stagger(container, { selector = null, step = 55, delay = 0, y = 16, max = 12 } = {}) {
  if (!container) return Promise.resolve();
  const items = selector ? [...container.querySelectorAll(selector)] : [...container.children];
  if (calm() || !items.length) return Promise.resolve();
  return Promise.all(items.map((el, i) => done(play(el, [{ opacity: 0, transform: `translate3d(0, ${y}px, 0)` }, { opacity: 1, transform: 'none' }], { duration: TIME.slower, delay: delay + Math.min(i, max) * step, easing: EASE.out, fill: 'backwards' }))));
}

// countUp(el, to, { from, ms, format }): writes the number into el, counting from `from` (0) to `to`. Resolves at the end.
export function countUp(el, to, { from = 0, ms = 900, delay = 0, format = (n) => String(Math.round(n)) } = {}) {
  if (!el) return Promise.resolve();
  const end = Number(to) || 0;
  if (calm() || ms <= 0 || end === from) { el.textContent = format(end); return Promise.resolve(); }
  el.textContent = format(from);
  return new Promise((resolve) => {
    let t0 = 0;
    const tick = (now) => {
      t0 ||= now + delay;
      const k = Math.min(1, Math.max(0, (now - t0) / ms)), e = 1 - (1 - k) ** 3;
      el.textContent = format(from + (end - from) * e);
      if (k < 1) requestAnimationFrame(tick); else { el.textContent = format(end); resolve(); }
    };
    requestAnimationFrame(tick);
  });
}

const clamp01 = (n) => Math.min(1, Math.max(0, Number(n) || 0));
// progress(el, fraction): a .app-progress bar, 0 to 1. Sets the width (CSS animates it) and the value a screen reader hears.
export function progress(el, fraction) {
  if (!el) return;
  const p = clamp01(fraction);
  el.hidden = false; el.style.setProperty('--p', String(p));
  if (el.getAttribute('role') === 'progressbar') el.setAttribute('aria-valuenow', String(Math.round(p * 100)));
}

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
// ring(el, fraction, { label }): a .app-ring. Draws the ring the first time, then fills it to `fraction` (0 to 1). `label` is the text in the middle.
// Markup needed: <div class="app-ring"></div> (add .s or .l for size; set color or --pc for the colour).
export function ring(el, fraction, { label } = {}) {
  if (!el) return el;
  if (!el.querySelector('svg')) {
    const s = svg('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' });
    s.append(svg('circle', { class: 't', cx: 50, cy: 50, r: 44 }), svg('circle', { class: 'v', cx: 50, cy: 50, r: 44, pathLength: 100 }));
    el.prepend(s);
    if (!el.querySelector('span')) el.append(document.createElement('span'));
    el.style.setProperty('--p', '0'); void el.getBoundingClientRect(); // so the first fill is animated from empty
  }
  const p = clamp01(fraction);
  if (label !== undefined) el.querySelector('span').textContent = label;
  requestAnimationFrame(() => el.style.setProperty('--p', String(p)));
  return el;
}

// result(el, { layers, value, caption, words, label }): the reveal of a level. `el` is an empty <div class="app-result">.
//   layers   [{ id: 'ligaments' | 'volume' | 'lift', level: 0..3 | null }] in that order (outside ring first). null draws a dotted ring: not enough to say. pct (0 to 100), when given, fills the ring instead of the level.
//   value    the number in the middle (it counts in), or null to show `words` instead (for example 'Not sure yet')
//   caption  the small line over the number; label: what a screen reader hears for the whole picture
//   wait     ms before anything starts, so a screen that is still arriving does not hide the beginning
// Resolves when the rings are full and the number has counted in. REVEAL_MS is about how long that takes (without `wait`).
export const REVEAL_MS = 1500;
export function result(el, { layers = [], value = null, caption = 'Likely level', words = '', label = '', max = 3, wait: hold = 0 } = {}) {
  if (!el) return Promise.resolve();
  const radii = layers.length > 3 ? [94, 80, 66, 52] : [92, 75, 58]; // the inside ring leaves room for the caption and the number
  el.classList.toggle('four', layers.length > 3);
  el.style.setProperty('--wait', `${calm() ? 0 : hold}ms`);
  el.textContent = '';
  const s = svg('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true' });
  const arcs = layers.slice(0, 4).map((l, i) => {
    const none = l.level === null || l.level === undefined;
    s.append(svg('circle', { class: none ? 't none' : 't', cx: 100, cy: 100, r: radii[i] }));
    const v = svg('circle', { class: 'v', cx: 100, cy: 100, r: radii[i], pathLength: 100, 'data-layer': l.id });
    v.style.setProperty('--p', '0'); v.style.setProperty('--i', String(i));
    s.append(v);
    return [v, none ? 0 : clamp01(Number.isInteger(l.pct) ? l.pct / 100 : l.level / max)];
  });
  const mid = document.createElement('div'); mid.className = 'app-result-mid';
  const small = document.createElement('small'); small.textContent = caption;
  const b = document.createElement('b');
  mid.append(small, b); el.append(s, mid);
  el.setAttribute('role', 'img'); el.setAttribute('aria-label', label || `${caption}: ${value === null ? words : value}`);
  void el.getBoundingClientRect();
  requestAnimationFrame(() => { for (const [v, p] of arcs) v.style.setProperty('--p', String(p)); });
  if (value === null) { b.classList.add('words'); b.textContent = words; } else { b.textContent = '0'; }
  if (calm()) { if (value !== null) b.textContent = String(value); return Promise.resolve(); }
  play(mid, [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], { duration: 700, delay: hold + 150, easing: EASE.spring, fill: 'backwards' });
  const counted = value === null ? Promise.resolve() : countUp(b, value, { ms: 900, delay: hold + 350 });
  return Promise.all([counted, wait(hold + 1300 + Math.max(0, arcs.length - 1) * 160)]).then(() => {});
}

// SEGMENTED CONTROLS AND TABS
const chosen = (group) => group.querySelector('input:checked')?.closest('label') || group.querySelector('[aria-selected="true"], [aria-pressed="true"], [aria-current="true"], [aria-current="page"]');
// slideIndicator(group, animate): puts the moving piece (.app-ind, made here if it is missing) under the chosen item of a .app-seg or .app-tabs.
// The chosen item is the label of the checked radio, or the button with aria-pressed, aria-selected or aria-current set to true.
export function slideIndicator(group, animate = true) {
  if (!group) return;
  let ind = group.querySelector(':scope > .app-ind');
  if (!ind) { ind = document.createElement('i'); ind.className = 'app-ind'; ind.setAttribute('aria-hidden', 'true'); group.prepend(ind); }
  group.dataset.ind = '';
  const item = chosen(group);
  if (!item || !item.offsetWidth) { ind.style.opacity = '0'; delete ind.dataset.at; return; }
  const x = item.offsetLeft, w = item.offsetWidth, was = ind.dataset.at ? ind.dataset.at.split(',').map(Number) : null;
  ind.style.opacity = '1'; ind.style.width = `${w}px`; ind.style.transform = `translate3d(${x}px, 0, 0)`; ind.dataset.at = `${x},${w}`;
  if (group.scrollWidth > group.clientWidth + 1) { const lo = x - 16, hi = x + w + 16 - group.clientWidth; if (group.scrollLeft > lo) group.scrollLeft = Math.max(0, lo); else if (group.scrollLeft < hi) group.scrollLeft = hi; }
  if (!animate || calm() || !was || (was[0] === x && was[1] === w)) return;
  for (const a of ind.getAnimations?.() || []) a.cancel();
  play(ind, [{ transform: `translate3d(${was[0]}px, 0, 0) scaleX(${was[1] / w})` }, { transform: `translate3d(${x}px, 0, 0) scaleX(1)` }], { duration: 420, easing: EASE.spring });
}
// bindIndicator(group): places the piece now and keeps it in step: when a radio changes, when aria-pressed or aria-selected changes, and when the size changes.
// Returns { update(), stop() }.
export function bindIndicator(group) {
  if (!group) return { update() {}, stop() {} };
  const move = () => slideIndicator(group, true), place = () => slideIndicator(group, false);
  place();
  group.addEventListener('change', move);
  const mo = new MutationObserver((list) => { if (list.some((m) => !m.target.classList?.contains('app-ind'))) move(); });
  mo.observe(group, { subtree: true, attributes: true, attributeFilter: ['aria-selected', 'aria-pressed', 'aria-current'] });
  let ro = null; try { ro = new ResizeObserver(place); ro.observe(group); for (const c of group.children) if (!c.classList.contains('app-ind')) ro.observe(c); } catch {}
  document.fonts?.ready?.then(place).catch(() => {});
  return { update: move, stop() { group.removeEventListener('change', move); mo.disconnect(); ro?.disconnect(); } };
}

// tabs(tablist, { onChange }): wires a .app-tabs[role=tablist] whose buttons are .app-tab[role=tab][aria-controls=panelId].
// Click or arrow keys choose a tab; its panel is shown (it slides in from the side the tab is on) and the others are hidden.
// Returns { select(idOrIndex, { focus, silent }), current() }. onChange(tab, panel, index) runs after each change, not for the first placing.
export function tabs(tablist, { onChange } = {}) {
  const list = [...tablist.querySelectorAll('[role="tab"]')];
  const panelOf = (t) => document.getElementById(t.getAttribute('aria-controls'));
  let at = Math.max(0, list.findIndex((t) => t.getAttribute('aria-selected') === 'true'));
  const set = (i, { focus = false, silent = false, animate = true } = {}) => {
    const was = at; at = i;
    list.forEach((t, k) => { t.setAttribute('aria-selected', String(k === i)); t.tabIndex = k === i ? 0 : -1; const p = panelOf(t); if (p) p.hidden = k !== i; });
    const p = panelOf(list[i]);
    if (p && animate && !calm() && was !== i) play(p, [{ opacity: 0, transform: `translate3d(${i > was ? 24 : -24}px, 0, 0)` }, { opacity: 1, transform: 'none' }], { duration: TIME.slow, easing: EASE.out });
    if (focus) list[i].focus();
    if (!silent && was !== i) onChange?.(list[i], p, i);
  };
  tablist.addEventListener('click', (e) => { const t = e.target.closest?.('[role="tab"]'); const i = list.indexOf(t); if (i >= 0) set(i); });
  tablist.addEventListener('keydown', (e) => {
    const move = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    const i = move ? (at + move + list.length) % list.length : e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : -1;
    if (i >= 0) { e.preventDefault(); set(i, { focus: true }); }
  });
  set(at, { silent: true, animate: false });
  bindIndicator(tablist);
  return { select(which, o = {}) { const i = typeof which === 'number' ? which : list.findIndex((t) => t.id === which || t.getAttribute('aria-controls') === which); if (i >= 0) set(i, o); }, current: () => list[at] };
}

// SHEETS
// A sheet is <dialog class="app-sheet" id="..." aria-labelledby="...">. openSheet shows it as a modal: the page behind cannot be reached, focus stays
// inside, Escape or a tap outside closes it, and focus goes back to where it was. A button with data-sheet-close inside closes it; its value (or
// data-sheet-close="value") becomes the answer.
//   openSheet(dialog, { opener })  resolves, when the sheet has closed, to that answer ('' when it was dismissed); focus returns to `opener`, or to what had it
//   closeSheet(dialog, value)  plays the way out, then closes; resolves when it is gone
const wired = new WeakSet();
let open = 0;
const lock = (on) => { open = Math.max(0, open + (on ? 1 : -1)); document.documentElement.classList.toggle('app-locked', open > 0); };
export function closeSheet(dialog, value = '') {
  if (!dialog || !dialog.open) return Promise.resolve();
  if (dialog.classList.contains('closing')) return new Promise((r) => dialog.addEventListener('close', () => r(), { once: true }));
  return new Promise((resolve) => {
    let over = false;
    const end = () => { if (over) return; over = true; dialog.removeEventListener('animationend', onEnd); dialog.classList.remove('closing'); try { dialog.close(String(value ?? '')); } catch { dialog.removeAttribute('open'); dialog.dispatchEvent(new Event('close')); } resolve(); };
    const onEnd = (e) => { if (e.target === dialog) end(); };
    dialog.addEventListener('animationend', onEnd);
    dialog.classList.add('closing');
    setTimeout(end, calm() ? 30 : 320);
  });
}
export function openSheet(dialog, { opener = null } = {}) {
  if (!dialog) return Promise.resolve('');
  if (dialog.open) return new Promise((r) => dialog.addEventListener('close', () => r(dialog.returnValue || ''), { once: true }));
  const back = opener || document.activeElement; // where focus goes when it closes (Safari does not focus a button that is tapped, so the opener can be given)
  if (!wired.has(dialog)) {
    wired.add(dialog);
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); closeSheet(dialog); }); // Escape, and the back gesture on some devices
    dialog.addEventListener('click', (e) => {
      const b = e.target.closest?.('[data-sheet-close]');
      if (b && dialog.contains(b)) { closeSheet(dialog, b.dataset.sheetClose || b.value || ''); return; }
      if (e.target !== dialog) return; // a tap on the dark area lands on the dialog itself, outside its box
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeSheet(dialog);
    });
    dialog.addEventListener('keydown', (e) => { // only needed where showModal is missing: keeps Tab inside
      if (e.key !== 'Tab' || dialog.matches(':modal')) return;
      const f = [...dialog.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter((n) => n.offsetParent !== null);
      if (!f.length) { e.preventDefault(); return; }
      const first = f[0], last = f.at(-1);
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  }
  dialog.classList.remove('closing'); dialog.returnValue = '';
  try { dialog.showModal(); } catch { dialog.setAttribute('open', ''); }
  lock(true);
  const first = dialog.querySelector('[data-sheet-focus]'); if (first) try { first.focus({ preventScroll: true }); } catch {}
  dialog.scrollTop = 0;
  return new Promise((resolve) => dialog.addEventListener('close', () => { lock(false); try { if (back && back.isConnected) back.focus({ preventScroll: true }); } catch {} resolve(dialog.returnValue || ''); }, { once: true }));
}

// toast(text, { tone, ms }): a short message that slides down from under the top bar (where nothing is pressed), read out politely.
// Only one shows at a time: a new one takes the place of the one that is there. tone: 'good' | 'warn' | ''. Resolves when it has gone.
let tray = null;
export function toast(text, { tone = '', ms = 2800 } = {}) {
  if (!tray || !tray.isConnected) { tray = document.createElement('div'); tray.className = 'app-toasts'; tray.setAttribute('role', 'status'); tray.setAttribute('aria-live', 'polite'); document.body.append(tray); }
  const top = document.querySelector('dialog.app-sheet[open]'); // a modal sheet hides everything outside it, so the message goes inside
  if (top ? tray.parentNode !== top : tray.parentNode !== document.body) (top || document.body).append(tray);
  tray.replaceChildren();
  const t = document.createElement('p'); t.className = `app-toast ${tone}`.trim(); t.textContent = String(text ?? '');
  tray.append(t);
  if (!calm()) play(t, [{ opacity: 0, transform: 'translate3d(0, -22px, 0) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 460, easing: EASE.spring });
  return wait(ms).then(() => done(calm() || !t.isConnected ? null : play(t, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translate3d(0, -14px, 0)' }], { duration: TIME.base, easing: EASE.in, fill: 'forwards' }))).then(() => { t.remove(); });
}

// pager(el, { dots, onChange }): el is a .app-pager whose children are .app-page. Swipe, arrow keys or the dots move between pages.
// `dots` is an empty .app-dots (buttons are made for it). The page in view gets the class .on and the others aria-hidden, so a page's own arrival can be keyed to them (the intro art's is: styles/app-patient.css).
// Returns { go(i), next(), prev(), index(), count }.
export function pager(el, { dots = null, onChange } = {}) {
  const pages = [...el.children];
  let at = 0;
  const marks = [];
  if (dots) { dots.textContent = ''; pages.forEach((p, i) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', `Page ${i + 1} of ${pages.length}`); b.addEventListener('click', () => to(i)); dots.append(b); marks.push(b); }); }
  const show = (i, tell = true) => { const was = at; at = i; pages.forEach((p, k) => { p.classList.toggle('on', k === i); p.setAttribute('aria-hidden', String(k !== i)); }); marks.forEach((m, k) => m.setAttribute('aria-current', String(k === i))); if (tell && was !== i) onChange?.(i, pages[i]); };
  const to = (i, smooth = true) => { const k = Math.min(pages.length - 1, Math.max(0, i)); el.scrollTo({ left: k * el.clientWidth, behavior: smooth && !calm() ? 'smooth' : 'auto' }); if (calm() || !smooth) show(k); };
  try { const io = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) show(pages.indexOf(e.target)); }, { root: el, threshold: .6 }); pages.forEach((p) => io.observe(p)); } catch { el.addEventListener('scroll', () => show(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)))); }
  if (!el.hasAttribute('tabindex')) el.tabIndex = 0;
  el.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); to(at + 1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); to(at - 1); } });
  show(0, false);
  return { go: to, next: () => to(at + 1), prev: () => to(at - 1), index: () => at, count: pages.length };
}

// splash(el, { hold }): el is a .app-splash. Lets its entrance play, holds for `hold` ms in all, fades it out, and resolves. Then call go().
export async function splash(el, { hold = 1700 } = {}) {
  if (!el) return;
  await wait(calm() ? Math.min(hold, 600) : hold);
  if (calm()) return;
  el.classList.add('out');
  await wait(TIME.slow);
}

// Plays a CSS animation class once more (the class is taken off, then put back on the next frame).
export function replay(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
// A short side-to-side shake, for a field or a form that was not accepted.
export function shake(el) { if (!el || calm()) return; replay(el, 'app-shake'); el.addEventListener('animationend', () => el.classList.remove('app-shake'), { once: true }); }
// Draws a .app-draw line drawing again.
export function draw(el) { replay(el, 'app-draw'); }
// The camera's white blink when a photo is taken. el is the .app-cam-flash.
export function flash(el) { if (!el || calm()) return; replay(el, 'go'); }
export { frame, wait };
