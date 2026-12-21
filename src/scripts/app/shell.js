// What the LVL app pages need when they run as an app. Loaded by components/app/AppBar.astro on both sides.
//   1. Keeps <html data-app> in step (AppHead.astro sets it before the first paint; this follows a later change of display mode).
//   2. Inside the iPhone app: links are fixed so the web view never goes to a page that is not in the app (see below).
//   3. In a browser or a home screen app: registers the service worker for /app/ (https or localhost only, never inside the iPhone app).
//   4. The top bar (AppBar.astro): the Test pill and any [data-sheet-open="id"] button open their sheet; the avatar shows who is signed in;
//      and `bar` lets a page set the title, the Back button and the progress line.
//   5. The Show button inside a password field.
import { openSheet, calm, EASE } from './motion.js';
import * as store from './store.js';
import { initials } from '../../data/app.js';
const root = document.documentElement;
const native = !!window.Capacitor?.isNativePlatform?.();
const SITE = 'https://aaaclinics.com';

const standalone = matchMedia('(display-mode: standalone)');
const setMode = () => { const m = native ? 'native' : standalone.matches || navigator.standalone === true ? 'standalone' : ''; if (m) root.dataset.app = m; else delete root.dataset.app; };
standalone.addEventListener?.('change', setMode); setMode();

// The top inset (the clock and camera area). iOS reports 0 for a moment when a page first shows and while the keyboard comes and goes,
// which slides the app bar under the clock. The largest inset seen for this way up is kept (and remembered for the next page) and used instead.
// styles/app.css reads it as --sat; AppHead.astro sets the remembered value before the first paint.
if (root.dataset.app) {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none';
  root.appendChild(probe);
  const key = () => `aaa-sat-${innerWidth > innerHeight ? 'l' : 'p'}`;
  const read = () => {
    let kept = 0; try { kept = Number(localStorage.getItem(key())) || 0; } catch {}
    const now = probe.offsetHeight;
    if (now > kept) { kept = now; try { localStorage.setItem(key(), String(now)); } catch {} }
    if (kept > 0) root.style.setProperty('--sat', `${kept}px`); else root.style.removeProperty('--sat');
  };
  try { new ResizeObserver(read).observe(probe); } catch {}
  addEventListener('resize', read); addEventListener('pageshow', read); read();
}

if (native) {
  // The iPhone app holds only the app pages. Its web view answers any address without a file extension with the first page,
  // so "/app/clinic/" would not open the clinic side: app links are pointed at the file itself (/app/clinic/index.html).
  // A link to the rest of the website (Book, Privacy) is pointed at aaaclinics.com and opened outside the app, as are links to
  // other sites (the live booking calendar). tel: and mailto: links are left alone; iOS hands them to Phone and Mail.
  const fix = (a) => {
    const raw = a.getAttribute('href');
    if (!raw || raw.startsWith('#')) return;
    let u; try { u = new URL(raw, location.href); } catch { return; }
    const ours = u.protocol === location.protocol && u.host === location.host;
    if (ours && u.pathname.startsWith('/app/')) { if (u.pathname.endsWith('/')) a.setAttribute('href', `${u.pathname}index.html${u.search}${u.hash}`); return; }
    if (ours) a.setAttribute('href', `${SITE}${u.pathname}${u.search}${u.hash}`);
    if (ours || u.protocol === 'https:' || u.protocol === 'http:') { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
  };
  document.querySelectorAll('a[href]').forEach(fix);
  addEventListener('click', (e) => { const a = e.target.closest?.('a[href]'); if (a) fix(a); }, true); // links made later by a script, fixed before anything follows them
}

const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
if (!native && 'serviceWorker' in navigator && (location.protocol === 'https:' || (location.protocol === 'http:' && local))) {
  const register = () => navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).catch(() => {});
  if (document.readyState === 'complete') register(); else addEventListener('load', register, { once: true });
}

// THE TOP BAR
// Any button with data-sheet-open="id" opens the <dialog class="app-sheet" id="id"> (the Test pill is one). Buttons with data-sheet-close inside a sheet close it (motion.js).
addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-sheet-open]'); if (!b) return;
  const sheet = document.getElementById(b.dataset.sheetOpen);
  if (sheet) { e.preventDefault(); openSheet(sheet, { opener: b }); }
});

// A password field's Show button: <div class="app-field secret"><input type="password" /><label /><button type="button" data-show-secret>Show</button></div>
addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-show-secret]'); if (!b) return;
  const input = b.parentElement.querySelector('input'), on = input.type === 'password';
  input.type = on ? 'text' : 'password'; b.textContent = on ? 'Hide' : 'Show'; b.setAttribute('aria-pressed', String(on));
});
addEventListener('reset', (e) => { for (const b of e.target.querySelectorAll?.('[data-show-secret][aria-pressed="true"]') || []) b.click(); });

const titleEl = document.querySelector('[data-app-title]'), backEl = document.querySelector('[data-app-back]'), progEl = document.querySelector('[data-app-progress]');
let onBack = null;
backEl?.addEventListener('click', () => onBack?.());
// What a page uses to drive the bar:
//   bar.title(text)        the screen's name ('' for none); the change fades in
//   bar.back(fn)           shows Back and calls fn when it is pressed; bar.back(null) hides it
//   bar.progress(fraction) shows the thin line under the bar, filled 0 to 1; bar.progress(null) hides it
export const bar = {
  title(text = '') {
    if (!titleEl || titleEl.textContent === text) return;
    titleEl.textContent = text;
    if (!calm()) try { titleEl.animate([{ opacity: 0, transform: 'translate3d(0, 6px, 0)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE.out }); } catch {}
  },
  back(fn) { onBack = typeof fn === 'function' ? fn : null; if (backEl) backEl.hidden = !onBack; },
  progress(fraction) {
    if (!progEl) return;
    if (fraction === null || fraction === undefined) { progEl.hidden = true; return; }
    const p = Math.min(1, Math.max(0, Number(fraction) || 0));
    progEl.hidden = false; progEl.style.setProperty('--p', String(p)); progEl.setAttribute('aria-valuenow', String(Math.round(p * 100)));
  },
};

// The avatar (AppBar account): the signed-in person's initials. Hidden while nobody is signed in. A tap tells the page with the event 'app:account' on document.
const avatar = document.querySelector('[data-app-account]');
if (avatar) {
  const letters = avatar.querySelector('[data-app-initials]');
  const show = async () => {
    let acc = null; try { acc = await store.account(); } catch {}
    avatar.hidden = !acc;
    if (acc) { letters.textContent = initials(acc.name) || '?'; avatar.setAttribute('aria-label', `Your account, ${acc.name}`); }
  };
  avatar.addEventListener('click', () => document.dispatchEvent(new CustomEvent('app:account')));
  store.onChange((c) => { if (c.type === 'account') show(); });
  show();
}
