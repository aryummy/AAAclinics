const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));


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


// --- the LVL signature stage: how far the pinned section has scrolled sets which letter is lit (data-step) and how much of the line is drawn (--b)
const lvl = $('#lvl-sig');
if (lvl) {
  const stage = $('.sig-stage', lvl), pics = $$('.sig-pic', lvl); // each marked woman steps in with her letter
  const paint = () => {
    const r = lvl.getBoundingClientRect(), run = r.height - innerHeight; if (run < 40 || getComputedStyle(stage).position !== 'sticky') { pics.forEach((n) => n.classList.add('in')); lvl.removeAttribute('data-step'); lvl.style.removeProperty('--b'); return; }
    const p = clamp(-r.top / run);
    const step = p < 0.1 ? 0 : p < 0.32 ? 1 : p < 0.54 ? 2 : p < 0.76 ? 3 : 4;
    if (lvl.dataset.step !== String(step)) { lvl.dataset.step = step; pics.forEach((n, i) => n.classList.toggle('in', step > i)); }
    lvl.style.setProperty('--b', clamp((p - 0.1) / 0.66).toFixed(4));
  };
  addEventListener('scroll', () => requestAnimationFrame(paint), { passive: true }); addEventListener('resize', paint); paint();
}
