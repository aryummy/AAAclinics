// The scoring test for the LVL self-check. Run: node tests/selfcheck.test.mjs  (it prints every case and stops on the first wrong one)
import assert from 'node:assert/strict';
import { read, levelOf, checks, asText, levelNames } from '../src/data/selfcheck.js';
const ids = checks.map((c) => c.id);
const mk = (str, extra = {}) => ({ signs: Object.fromEntries(ids.map((id, i) => [id, str[i] === 'x' ? 'unsure' : str[i] === '-' ? undefined : +str[i]])), prior: [], focus: 'shape', weight: 'same', ...extra });
const rows = [];
const t = (name, str, extra, want, more) => { const r = read(mk(str, extra)); rows.push({ case: name, answers: str, code: r.code, first: r.first, most: r.most.join('+'), clear: r.clear, rel: r.reliability, start: r.start.title.slice(0, 46) }); if (want) assert.equal(r.code, want, name); more?.(r); return r; };
// levelOf table
console.log('levelOf: answered points -> level');
for (const n of [3, 2, 1, 0]) { const line = []; for (let s = 0; s <= n * 2; s++) { const pts = []; let left = s; for (let i = 0; i < n; i++) { const v = Math.min(2, left); pts.push(v); left -= v; } line.push(`${s}/${n * 2}:${levelOf(pts) ?? 'none'}`); } console.log(` ${n} answered  ${line.join('  ')}`); }
assert.deepEqual([0,1,2,3,4,5,6].map((s) => levelOf([Math.min(2,s), Math.min(2,Math.max(0,s-2)), Math.max(0,s-4)])), [0,1,1,2,2,3,3]);
assert.equal(levelOf([1]), null); assert.equal(levelOf([]), null); assert.deepEqual([levelOf([0,0]), levelOf([1,0]), levelOf([1,1]), levelOf([2,1]), levelOf([2,2]), levelOf([2,0])], [0,1,2,2,3,2]);

t('all zero', '000000000', {}, 'L0 V0 L0', (r) => { assert.equal(r.clear, true); assert.equal(r.first, null); assert.match(r.start.title, /Nothing here points/); assert.equal(r.ask.length, 3); });
t('all zero, surface', '000000000', { focus: 'surface' }, 'L0 V0 L0', (r) => assert.match(r.start.why, /surface/));
t('all max', '222222222', {}, 'L3 V3 L3', (r) => { assert.equal(r.first, 'ligaments'); assert.equal(r.most.length, 3); assert.ok(r.notes.some((n) => /moved|sits lower/.test(n))); assert.equal(r.ask.length, 3); });
t('mixed', '110021100', {}, 'L1 V2 L1', (r) => { assert.equal(r.first, 'ligaments'); assert.deepEqual(r.most, ['volume']); assert.match(r.start.why, /Volume shows more/); });
t('ligaments dominant', '222100000', {}, 'L3 V1 L0', (r) => assert.deepEqual(r.most, ['ligaments']));
t('volume dominant', '000222000', {}, 'L0 V3 L0', (r) => { assert.equal(r.first, 'volume'); assert.match(r.start.title, /start with volume/); });
t('lift dominant', '000000222', {}, 'L0 V0 L3', (r) => { assert.equal(r.first, 'lift'); assert.match(r.start.title, /straight to position/); });
t('volume then lift more', '000100222', {}, 'L0 V1 L3', (r) => { assert.equal(r.first, 'volume'); assert.match(r.start.why, /Lift shows more/); });
t('one not sure in L', '2x1000000', {}, 'L2 V0 L0', (r) => { assert.equal(r.layers[0].basis, 'Based on 2 of 3 checks.'); assert.equal(r.reliability, 'lower'); assert.equal(r.unsureCount, 1); });
t('not sure is not zero', 'x10000000', {}, 'L1 V0 L0');
t('same with zero instead', '010000000', {}, 'L1 V0 L0');
t('two not sure in L', 'xx2000000', {}, 'L? V0 L0', (r) => { assert.equal(r.layers[0].level, null); assert.match(r.start.title, /always starts with ligaments/); assert.equal(r.clear, false); });
t('all not sure', 'xxxxxxxxx', {}, 'L? V? L?', (r) => assert.match(r.start.title, /not enough/));
t('blank = not sure', '---------', {}, 'L? V? L?');
t('V unknown, rest zero', '000xxx000', {}, 'L0 V? L0', (r) => { assert.match(r.start.title, /Nothing clear so far/); assert.equal(r.clear, false); });
t('V unknown, lift shows', '000xx0220', {}, 'L0 V? L2', (r) => assert.match(r.start.title, /volume has no reading/));
t('prior filler', '110021100', { prior: ['filler'] }, 'L1 V2 L1', (r) => { assert.ok(r.prior); assert.match(r.prior.title, /filler/); assert.match(r.prior.why.join(' '), /hide a hollow/); assert.equal(r.reliability, 'lower'); assert.match(r.tell[0], /product name/); });
t('prior threads+surgery+relax', '110021100', { prior: ['threads', 'surgery', 'relax', 'bogus'] }, 'L1 V2 L1', (r) => { assert.equal(r.prior.why.length, 2); assert.match(r.prior.title, /threads, facial surgery and expression line injections/); });
t('weight lost', '000220000', { weight: 'lost' }, 'L0 V2 L0', (r) => assert.ok(r.notes.some((n) => /Losing weight/.test(n))));
t('lost or moved', '002220000', {}, 'L1 V2 L0', (r) => { assert.ok(r.notes[0].includes('sits lower')); assert.ok(r.ask.includes('Did I lose volume here, or did it move?')); });
t('garbage input', '000000000', { signs: { 's-jaw': 7, 'v-eye': 'yes', nope: 2 }, prior: 'filler', focus: 5, weight: null }, 'L? V? L?');
assert.deepEqual(read(mk('121012210')), read(mk('121012210')), 'deterministic');
assert.equal(read(undefined).code, 'L? V? L?');
// areas come from data/lvl.js names
const r = read(mk('222222222')); assert.deepEqual(r.layers.map((l) => l.areas), [['Jawline', 'Jaw angle', 'Middle of the face', 'Corner of the mouth'], ['Temples', 'Under the eyes', 'Around the nose', 'Side of the face'], ['Cheek', 'Jawline', 'Brow']]);
// every combination: never throws, always 3 questions or fewer, never names a treatment or a drug
let n = 0; const bad = /botox|dysport|xeomin|filler[s]? (will|would|is recommended)|sculptra|radiesse|we recommend|you need|you should have|guarantee|\u2014/i;
const all = (i, str) => { if (i === 9) { const x = read(mk(str)); n++; assert.ok(x.ask.length >= 2 && x.ask.length <= 3, str); const txt = JSON.stringify(x); assert.ok(!bad.test(txt), `${str}: ${txt.match(bad)}`); assert.ok(x.start.title && x.start.why); return; } for (const c of '012x') all(i + 1, str + c); };
all(0, ''); console.log(`\nall ${n} answer combinations read without error; 2 to 3 questions each; no treatment, drug name, promise or em dash in any result\n`);
console.table(rows);
console.log('\n' + asText(mk('2x1021120', { prior: ['filler'], weight: 'lost', focus: 'both' }), '19 December 2026'));
console.log('\nlevels:', levelNames.join(' / '));
