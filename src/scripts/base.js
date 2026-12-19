import Lenis from 'lenis';
import './transit.js';
import './consent.js';
import { askDates, clinics, hours } from '../data/site.js';

const root = document.documentElement; root.dataset.ready = '';
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// Smooth wheel scrolling, desktop only, never for people who asked for less motion.
if (!calm.matches && matchMedia('(hover: hover) and (pointer: fine)').matches) {
  const lenis = new Lenis({ lerp: 0.11, anchors: true, prevent: (n) => n.closest?.('dialog, .menu') });
  const loop = (t) => { lenis.raf(t); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  window.__lenis = lenis;
}

// Header: hides going down, returns going up, and takes the tone of whatever is under it.
const top = document.querySelector('.top');
const toned = [...document.querySelectorAll('[data-tone]')].filter((n) => n !== root);
const toneAt = (y) => { let t = root.dataset.pageTone; for (const n of toned) { const r = n.getBoundingClientRect(); if (r.top <= y && r.bottom > y) t = n.dataset.tone; } return t; };
let lastY = scrollY;
const plate = document.querySelector('[data-plate]'); // a picture that runs under the header: the band takes its colour as far as the picture goes
const onScroll = () => {
  const y = scrollY;
  if (Math.abs(y - lastY) > 6) { top.classList.toggle('away', y > lastY && y > 200 && !root.classList.contains('menu-open') && !top.contains(document.activeElement)); lastY = y; }
  top.classList.toggle('solid', y > (innerWidth < 981 || innerHeight < 521 ? 8 : 120));
  const ht = toneAt(38); top.classList.toggle('night', ht === 'night'); top.classList.toggle('day', ht !== 'night');
  if (plate) { const r = plate.getBoundingClientRect(), on = r.top <= 38 && r.bottom > 38; top.classList.toggle('plated', on); if (on) top.style.setProperty('--plate', `${Math.round(r.right)}px`); }
  const st = toneAt(innerHeight * 0.5); if (root.dataset.tone !== st) root.dataset.tone = st;
};
addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll); onScroll();
top.addEventListener('focusin', () => top.classList.remove('away'));

// Menu
const burger = document.querySelector('.burger'), menu = document.querySelector('.menu');
const setMenu = (open) => { root.classList.toggle('menu-open', open); burger.setAttribute('aria-expanded', open); menu.inert = !open; document.querySelectorAll('main, .foot').forEach((n) => { n.inert = open; }); window.__lenis?.[open ? 'stop' : 'start'](); if (open) menu.querySelector('a').focus({ preventScroll: true }); };
burger.addEventListener('click', () => setMenu(!root.classList.contains('menu-open')));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('menu-open')) { setMenu(false); burger.focus(); } });
addEventListener('pagehide', () => setMenu(false)); // so going back does not return to an open menu
matchMedia('(min-width: 981px)').addEventListener('change', (e) => e.matches && setMenu(false));

// Reveals
const io = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; e.target.classList.add('in'); io.unobserve(e.target); if (e.target.hasAttribute('data-blind')) setTimeout(() => e.target.classList.add('done'), 1500); }), { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
document.querySelectorAll('[data-in], [data-blind]').forEach((n) => io.observe(n));

// Open or closed right now, in the clinic's own time zone
const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const clock = (h) => `${h > 12 ? h - 12 : h} ${h >= 12 ? 'pm' : 'am'}`;
document.querySelectorAll('[data-open]').forEach((n) => {
  const c = clinics.find((x) => x.id === n.dataset.open);
  const parts = (o, ahead = 0) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: c.tz, ...o }).formatToParts(Date.now() + ahead * 864e5).map((x) => [x.type, x.value]));
  const p = parts({ weekday: 'long', hour: 'numeric', hourCycle: 'h23', minute: 'numeric' }), ask = (i) => { const x = parts({ month: '2-digit', day: '2-digit' }, i); return askDates.includes(`${x.month}-${x.day}`); };
  const call = () => { n.textContent = 'Holiday hours: please call'; }; if (ask(0)) return call();
  const d = names.indexOf(p.weekday), h = +p.hour + +p.minute / 60, t = hours[d];
  if (t && h >= t[0] && h < t[1]) { n.textContent = `Open now, until ${clock(t[1])}`; n.classList.add('is-open'); return; }
  if (t && h < t[0]) { n.textContent = `Opens today at ${clock(t[0])}`; return; }
  for (let i = 1; i < 8; i++) { const x = hours[(d + i) % 7]; if (x) { if (ask(i)) return call(); n.textContent = `Opens ${i === 1 ? 'tomorrow' : names[(d + i) % 7]} at ${clock(x[0])}`; return; } }
});

// Scroll-linked motion. Any element marked data-sp gets --sp, its own progress through the screen: -1 as its top edge
// comes in at the bottom, 0 when it is centred, 1 as its bottom edge leaves at the top. The stylesheets turn that number
// into small transforms (always var(--sp, 0), so with no script, with reduced motion and in print everything is at rest).
// Positions are measured once (and again when the page changes size), never per frame; only elements near the screen are
// updated, once per frame, from Lenis's own scroll where it runs and from a passive scroll listener everywhere else.
const movers = [...document.querySelectorAll('[data-sp]')];
if (movers.length && !calm.matches && 'IntersectionObserver' in window && 'ResizeObserver' in window) {
  const near = new Set(), at = new Map(); let vh = innerHeight, queued = false;
  const paint = () => {
    queued = false; const mid = (window.__lenis ? window.__lenis.scroll : scrollY) + vh / 2;
    for (const n of near) { const m = at.get(n); if (!m) continue; const v = Math.max(-1, Math.min(1, (mid - m.mid) / m.reach)).toFixed(3); if (v !== m.v) n.style.setProperty('--sp', m.v = v); }
  };
  const measure = () => {
    vh = innerHeight;
    for (const n of movers) { let y = 0; for (let e = n; e; e = e.offsetParent) y += e.offsetTop; const h = n.offsetHeight; at.set(n, { mid: y + h / 2, reach: (vh + h) / 2, v: at.get(n)?.v }); }
    paint();
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(paint); } };
  const seen = new IntersectionObserver((es) => { es.forEach((e) => (e.isIntersecting ? near.add(e.target) : near.delete(e.target))); ask(); }, { rootMargin: '30% 0px' });
  movers.forEach((n) => seen.observe(n));
  document.documentElement.classList.add('sp'); // lets a rule that has a resting value other than none apply only while this is running
  if (window.__lenis) window.__lenis.on('scroll', paint); else addEventListener('scroll', ask, { passive: true });
  let again = 0; const remeasure = () => { cancelAnimationFrame(again); again = requestAnimationFrame(measure); };
  new ResizeObserver(remeasure).observe(document.querySelector('main')); addEventListener('resize', remeasure); addEventListener('load', remeasure);
  measure();
}
