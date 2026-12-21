// LVL app, opening cards: makes the keyframes that carry each Lift arrow head along its curve, in step with the line being drawn.
// The curves are in src/data/intro-art.js (the one place; IntroArt.astro draws its lines from the same list). The keyframes (pt-art-jaw, -cheek,
// -brow) and the heads' resting transforms live in src/styles/app-patient.css. After changing a curve run:  node tools/intro_heads.mjs --write
// Without --write it only prints them. tests/app.test.mjs compares the stylesheet with what this makes, so a forgotten run is caught.
// The line's own easing, cubic-bezier(.65, 0, .35, 1) (--e-in-out), is worked into the stops, so the head's animation runs with "linear".
// The head stays hidden until its line has a visible length (the line also fades in from nothing at its tail), then grows to full size.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { arrows } from '../src/data/intro-art.js';
const ease = (p) => { const x1 = .65, y1 = 0, x2 = .35, y2 = 1; const bx = (t) => 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t; const by = (t) => 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t; let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (bx(m) < p) lo = m; else hi = m; } return by((lo + hi) / 2); };
const B = (P, u) => { const a = (1 - u) ** 3, b = 3 * (1 - u) ** 2 * u, c = 3 * (1 - u) * u * u, d = u ** 3; return [a * P[0][0] + b * P[1][0] + c * P[2][0] + d * P[3][0], a * P[0][1] + b * P[1][1] + c * P[2][1] + d * P[3][1]]; };
const T = (P, u) => { const a = 3 * (1 - u) ** 2, b = 6 * (1 - u) * u, c = 3 * u * u; return [a * (P[1][0] - P[0][0]) + b * (P[2][0] - P[1][0]) + c * (P[3][0] - P[2][0]), a * (P[1][1] - P[0][1]) + b * (P[2][1] - P[1][1]) + c * (P[3][1] - P[2][1])]; };
const f = (n) => +n.toFixed(1);
// heads(): for each arrow, its @keyframes rule, its head's resting transform, and the curve's length (in the photo's units).
export function heads() {
  return arrows.map(({ name, pts: P }) => {
    const N = 600, len = [0]; let prev = B(P, 0);
    for (let i = 1; i <= N; i++) { const q = B(P, i / N); len.push(len[i - 1] + Math.hypot(q[0] - prev[0], q[1] - prev[1])); prev = q; }
    const at = (frac) => { const want = frac * len[N]; let i = len.findIndex((l) => l >= want); if (i < 0) i = N; return i / N; };
    let keyframes = `@keyframes pt-art-${name} {`;
    for (const s of [0, 12, 24, 34, 42, 50, 58, 66, 76, 88, 100]) {
      const u = at(ease(s / 100)); const [x, y] = B(P, u); const [tx, ty] = T(P, Math.max(.001, u)); const ang = Math.atan2(ty, tx) * 180 / Math.PI;
      const extra = s === 0 || s === 34 ? 'opacity: 0; ' : s === 50 ? 'opacity: 1; ' : '';
      const sc = s <= 34 ? ' scale(.6)' : s === 42 ? ' scale(.85)' : '';
      keyframes += ` ${s}% { ${extra}transform: translate(${f(x)}px, ${f(y)}px) rotate(${f(ang)}deg)${sc}; }`;
    }
    keyframes += ' }';
    const [ex, ey] = B(P, 1), [tx, ty] = T(P, 1);
    return { name, keyframes, rest: `translate(${f(ex)}px, ${f(ey)}px) rotate(${f(Math.atan2(ty, tx) * 180 / Math.PI)}deg)`, length: f(len[N]) };
  });
}
// Where they go in the stylesheet: one line per @keyframes rule, and the head's resting transform in the rule ".pt-art-marks .head.<name>".
export const CSS = fileURLToPath(new URL('../src/styles/app-patient.css', import.meta.url));
export const keyframesIn = (css, name) => css.match(new RegExp(`^@keyframes pt-art-${name} \\{.*\\}$`, 'm'))?.[0] ?? null;
export const restIn = (css, name) => css.match(new RegExp(`\\.pt-art-marks \\.head\\.${name} \\{ transform: ([^;]+); \\}`))?.[1] ?? null;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const made = heads();
  if (process.argv.includes('--write')) {
    let css = readFileSync(CSS, 'utf8');
    for (const h of made) {
      if (!keyframesIn(css, h.name) || !restIn(css, h.name)) throw new Error(`app-patient.css has no place for the ${h.name} arrow`);
      css = css.replace(keyframesIn(css, h.name), h.keyframes).replace(`.pt-art-marks .head.${h.name} { transform: ${restIn(css, h.name)}; }`, `.pt-art-marks .head.${h.name} { transform: ${h.rest}; }`);
    }
    writeFileSync(CSS, css); console.log('app-patient.css: ' + made.map((h) => `${h.name} (${h.length} long)`).join(', '));
  } else for (const h of made) console.log(`${h.keyframes}\nREST ${h.name}: ${h.rest}   length ${h.length}`);
}
