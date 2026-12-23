import { mountStage, progress } from './stage.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const span = (p, a, b) => clamp((p - a) / (b - a));

// --- sections driven by their own progress, with or without 3D
const belief = $('#belief'), fill = $('.fill'), bits = $$('.fill span');
bits.forEach((w, i) => w.style.setProperty('--k', i)); fill.style.setProperty('--n', bits.length + 1);
const paint = () => {
  const p = progress(belief); fill.style.setProperty('--p', span(p, 0.04, 0.6));
};
addEventListener('scroll', () => requestAnimationFrame(paint), { passive: true }); addEventListener('resize', paint); paint();

const strip = $('.railx'); $$('[data-rail]').forEach((b) => b.addEventListener('click', () => strip.scrollBy({ left: b.dataset.rail * Math.min(innerWidth * 0.8, 900), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })));

// --- trust: the portrait drifts a little slower than the page. 0 as the section enters at the bottom, 1 as it leaves at the top.
const trust = $('#trust');
const drift = () => { const r = trust.getBoundingClientRect(); if (r.bottom > -80 && r.top < innerHeight + 80) trust.style.setProperty('--drift', clamp((innerHeight - r.top) / (innerHeight + r.height)).toFixed(4)); };
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) { addEventListener('scroll', () => requestAnimationFrame(drift), { passive: true }); addEventListener('resize', drift); drift(); }

// --- signature treatments: the product of the active row shows in the ring
const sig = $('#signature'), links = $$('.rows a'), packs = $$('.ring img'); let active = links[0].dataset.c;
const inside = () => { const r = sig.getBoundingClientRect(); return r.top < innerHeight * 0.55 && r.bottom > innerHeight * 0.5; };
const choose = (id) => { active = id; [...links, ...packs].forEach((n) => n.classList.toggle('on', n.dataset.c === id)); };
links.forEach((a) => { a.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && choose(a.dataset.c)); a.addEventListener('focus', () => choose(a.dataset.c)); });
// on touch there is no hover, so the row nearest the middle of the screen is the active one
if (!matchMedia('(hover: hover)').matches) addEventListener('scroll', () => { if (!inside()) return; let best, d = 1e9; links.forEach((a) => { const r = a.getBoundingClientRect(), x = Math.abs(r.top + 30 - innerHeight * 0.5); if (x < d) { d = x; best = a; } }); if (best.dataset.c !== active) choose(best.dataset.c); }, { passive: true });

// --- the head
const M = { x: 0, y: 0.2, scale: 0.66 }, B = { x: 0.21, y: -0.01, scale: 1.16 };
const keys = [
  // the face ages, then eases back and looks rested again; it fades out after the philosophy section. Anatomy is shown on the LVL page only.
  { el: '#belief', at: 0, off: -0.6, s: { ...B, yaw: -0.3, fog: 0.3 }, m: M },
  { el: '#belief', at: 0.04, s: { ...B, yaw: -0.3, fog: 0.2 }, m: M }, { el: '#belief', at: 0.24, s: { ...B, yaw: -0.4, hollow: 1, sag: 1 }, m: M }, { el: '#belief', at: 0.32, s: { ...B, yaw: -0.3, hollow: 1, sag: 1 }, m: M },
  { el: '#belief', at: 0.46, s: { ...B, yaw: 0.35, hollow: 0.55, sag: 0.55 }, m: M }, { el: '#belief', at: 0.64, s: { ...B, yaw: 0.45, hollow: 0.4, sag: 0.4 }, m: M },
  { el: '#belief', at: 0.8, s: { ...B, yaw: 0.1 }, m: M }, { el: '#belief', at: 1, s: { ...B, yaw: -0.25 }, m: M },
  { el: '#belief', at: 1, off: 0.35, s: { ...B, yaw: -0.25, opacity: 0 }, m: { ...M, opacity: 0 } },
];
const start = () => mountStage(keys);
(window.requestIdleCallback || ((f) => setTimeout(f, 120)))(start, { timeout: 900 });
