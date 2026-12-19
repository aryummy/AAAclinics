// Ties the 3D head to the scroll position. A page gives a list of keys: "when this element has been
// scrolled this far, the head looks like this", and the states in between are blended.
import { REST } from './rest.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const small = matchMedia('(max-width: 900px) and (min-height: 521px), (max-width: 559px)');
const flat = matchMedia('(max-height: 520px) and (min-width: 560px)'); // a phone held sideways
const light = matchMedia('(max-width: 900px), (max-height: 520px)');
const smooth = (t) => t * t * (3 - 2 * t);

export const progress = (el) => { const r = el.getBoundingClientRect(), d = r.height - innerHeight; return d > 0 ? Math.min(1, Math.max(0, -r.top / d)) : (r.top <= 0 ? 1 : 0); };

// Anatomy and the red volume marks share the same part of the face: ligaments open the skin, volume alone is drawn on it.
export const layer = (ligs, zones) => (ligs.length ? { open: 1, lig: 1, vol: 0 } : { open: 0, lig: 0, vol: zones.length ? 1 : 0 });

export function hasWebGL() { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } }

export async function mountStage(keys, { intro = null, onUpdate = null } = {}) {
  const canvas = document.getElementById('stage'), root = document.documentElement;
  // on a slow connection the still picture stands in until the model arrives
  let slow = false; const wait = setTimeout(() => { slow = true; root.classList.add('slow'); }, 2500);
  // the picture version of the page has other heights, so keep the reader in the section they were in
  const fail = () => { const at = scrollY > 40 && [...document.querySelectorAll('main > section')].find((n) => n.getBoundingClientRect().bottom > 90); clearTimeout(wait); root.classList.remove('slow'); root.classList.add('no-gl'); if (at) at.scrollIntoView(); return null; };
  if (new URLSearchParams(location.search).has('nogl') || !hasWebGL()) return fail();
  let head;
  try { const late = new Promise((_, no) => setTimeout(() => no(new Error('took too long to load')), 14000)); head = await Promise.race([import('./head.js').then(({ createHead }) => createHead(canvas, { hi: !light.matches, calm: calm.matches })), late]); } catch (e) { console.warn('3D head not available', e); return fail(); }

  const covers = [...document.querySelectorAll('.cover, .foot')];
  let points = [];
  const measure = () => {
    points = keys.map((k) => { const el = document.querySelector(k.el), r = el.getBoundingClientRect(), y0 = r.top + scrollY; return { y: y0 + k.at * Math.max(1, r.height - innerHeight) + (k.off || 0) * innerHeight, s: { ...REST, ...k.s, ...(small.matches ? (typeof k.m === 'function' ? k.m(canvas.clientHeight || innerHeight) : k.m) : flat.matches ? k.l : null) } }; }).sort((a, b) => a.y - b.y);
  };
  const override = {};
  const update = (jump) => {
    const y = scrollY; let a = points[0], b = a;
    for (const p of points) { if (p.y <= y) a = p; else { b = p; break; } b = p; }
    const t = b === a || b.y <= a.y ? 0 : smooth(Math.min(1, Math.max(0, (y - a.y) / (b.y - a.y))));
    const s = {}; for (const k in REST) s[k] = a.s[k] + (b.s[k] - a.s[k]) * t;
    s.dark = root.dataset.tone === 'night' ? 1 : 0; Object.assign(s, override);
    let down = 0; for (const c of covers) { const r = c.getBoundingClientRect(); if (r.top <= down + 1 && r.bottom > down) down = r.bottom; }
    const hidden = down >= innerHeight; // sections that touch hide the head together
    canvas.classList.toggle('covered', hidden);
    if (hidden || document.hidden) head.stop(); else head.start();
    head.set(s, jump || calm.matches); onUpdate?.(s);
  };
  clearTimeout(wait); root.classList.remove('slow');
  measure();
  if (intro && !slow && scrollY < 40 && !calm.matches) { update(true); head.set(intro, true); requestAnimationFrame(() => update(false)); } else update(true);
  canvas.classList.add('ready');
  addEventListener('scroll', () => update(false), { passive: true });
  document.addEventListener('visibilitychange', () => update(false));
  new MutationObserver(() => update(false)).observe(root, { attributes: true, attributeFilter: ['data-tone'] });
  new ResizeObserver(() => { measure(); update(false); }).observe(document.body);
  addEventListener('resize', () => { measure(); update(false); });
  head.override = (o) => { for (const k in override) delete override[k]; Object.assign(override, o); update(false); };
  window.__head = head;
  return head;
}
