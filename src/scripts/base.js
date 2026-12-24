import './transit.js';
import { askDates, clinics, hours } from '../data/site.js';

const root = document.documentElement; root.dataset.ready = '';
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// Header: hides going down, returns going up, and takes the tone of whatever is under it.
const top = document.querySelector('.top');
const toned = [...document.querySelectorAll('[data-tone]')].filter((n) => n !== root);
const toneAt = (y) => { let t = root.dataset.pageTone; for (const n of toned) { const r = n.getBoundingClientRect(); if (r.top <= y && r.bottom > y) t = n.dataset.tone; } return t; };
let lastY = scrollY;
const plate = document.querySelector('[data-plate]'); // a picture that runs under the header: the band takes its colour as far as the picture goes
let edge = -1;
// Scrolling is the browser's own. Everything here measures in the scroll event, while the page is still clean, and changes
// the page in the next frame. Mixing the two makes the browser work the styles out again several times per frame.
const onScroll = () => {
  const y = scrollY, moved = Math.abs(y - lastY) > 6, down = y > lastY, h = innerHeight, solid = y > (innerWidth < 981 || h < 521 ? 8 : 120);
  const night = toneAt(38) === 'night', st = toneAt(h * 0.5), r = plate?.getBoundingClientRect(), on = !!r && r.top <= 38 && r.bottom > 38;
  if (moved) lastY = y;
  requestAnimationFrame(() => {
    if (moved) top.classList.toggle('away', down && y > 200 && !root.classList.contains('menu-open') && !top.contains(document.activeElement));
    top.classList.toggle('solid', solid); top.classList.toggle('night', night); top.classList.toggle('day', !night);
    if (r) { top.classList.toggle('plated', on); const x = Math.round(r.right); if (on && x !== edge) top.style.setProperty('--plate', `${edge = x}px`); }
    if (root.dataset.tone !== st) root.dataset.tone = st;
  });
};
addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll); onScroll();
top.addEventListener('focusin', () => top.classList.remove('away'));

// Menu
const burger = document.querySelector('.burger'), menu = document.querySelector('.menu');
const setMenu = (open) => { root.classList.toggle('menu-open', open); burger.setAttribute('aria-expanded', open); menu.inert = !open; document.querySelectorAll('main, .foot').forEach((n) => { n.inert = open; }); if (open) menu.querySelector('a').focus({ preventScroll: true }); };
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
// updated, once per frame. data-sp="h2, .disc" gives the number to those elements inside it and not to the whole section:
// every element under the one that gets it has its styles worked out again, so it goes as close to what moves as it can.
const movers = [...document.querySelectorAll('[data-sp]')];
if (movers.length && !calm.matches && 'IntersectionObserver' in window && 'ResizeObserver' in window) {
  const near = new Set(), at = new Map(), to = new Map(movers.map((n) => [n, n.dataset.sp ? [...n.querySelectorAll(n.dataset.sp)] : [n]])); let vh = innerHeight, y = scrollY, queued = false;
  const paint = () => {
    queued = false; const mid = y + vh / 2;
    for (const n of near) { const m = at.get(n); if (!m) continue; const v = Math.max(-1, Math.min(1, (mid - m.mid) / m.reach)).toFixed(3); if (v !== m.v) { m.v = v; for (const e of to.get(n)) e.style.setProperty('--sp', v); } }
  };
  const measure = () => {
    vh = innerHeight; y = scrollY;
    for (const n of movers) { let t = 0; for (let e = n; e; e = e.offsetParent) t += e.offsetTop; const h = n.offsetHeight; at.set(n, { mid: t + h / 2, reach: (vh + h) / 2, v: at.get(n)?.v }); }
    paint();
  };
  const ask = () => { y = scrollY; if (!queued) { queued = true; requestAnimationFrame(paint); } };
  const seen = new IntersectionObserver((es) => { es.forEach((e) => (e.isIntersecting ? near.add(e.target) : near.delete(e.target))); ask(); }, { rootMargin: '30% 0px' });
  movers.forEach((n) => seen.observe(n));
  document.documentElement.classList.add('sp'); // lets a rule that has a resting value other than none apply only while this is running
  addEventListener('scroll', ask, { passive: true });
  let again = 0; const remeasure = () => { cancelAnimationFrame(again); again = requestAnimationFrame(measure); };
  new ResizeObserver(remeasure).observe(document.querySelector('main')); addEventListener('resize', remeasure); addEventListener('load', remeasure);
  measure();
}
