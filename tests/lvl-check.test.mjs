// The app's LVL questions: their scoring, the likely plan, and older check-ins. Run: node tests/lvl-check.test.mjs
import assert from 'node:assert/strict';
import { AGE_Q, VERSION, checks, checkIds, estimate, gradesOf, readAnswers, readNew, selfScore, total } from '../src/data/lvl-check.js';
import { AGES, FINDINGS, LIKELY_WORDS, SAFETY, makeRecord } from '../src/data/app.js';
import { IDEA_NOTE, AMOUNT_NOTE, PLAN_SLUGS, planIdea } from '../src/data/plan-idea.js';
import { treatments } from '../src/data/treatments.js';
import { products } from '../src/data/products.js';
import { read } from '../src/data/selfcheck.js';
import { existsSync } from 'node:fs';

let n = 0; const t = (name, fn) => { fn(); n++; console.log(`ok  ${name}`); };
const signs = (o = {}, base = 0) => ({ ...Object.fromEntries(checkIds.map((id) => [id, base])), ...Object.fromEntries(Object.entries(o).map(([k, v]) => [`q-${k}`, v])) });
const person = (o, age = '45 to 54', base = 0) => ({ v: VERSION, age, signs: signs(o, base) });
const lv = (...a) => estimate(person(...a)).likely;

// The clinic's LVL Assessment file, its patient self-check, word for word.
const FILE = [
  ['Do people tell you that you look tired, even when you\u2019re rested?', 'Never', 'Sometimes', 'Often', 'Almost always'],
  ['Compared with photos from 10 years ago, your cheeks look:', 'The same', 'Slightly flatter', 'Noticeably flatter', 'Hollow'],
  ['Under your eyes, you notice:', 'Nothing in particular', 'A mild hollow', 'A clear hollow or shadow', 'A deep groove into the cheek'],
  ['Look in a mirror and gently lift your cheeks toward your ears. How much does your face change?', 'Hardly at all', 'A little', 'Quite a lot', 'Dramatically'],
  ['Your jawline is:', 'Sharp and defined', 'Slightly softer', 'Softer with early jowls', 'Clearly jowled'],
  ['The lines from your nose to the corners of your mouth are:', 'Barely visible', 'Visible when I smile', 'Visible at rest', 'Deep'],
  ['Gently pinch the skin on your cheek and let go. It springs back:', 'Straight away', 'After a moment', 'Slowly', 'It stays creased for a while'],
  ['Your skin feels:', 'Firm and thick', 'A little thinner', 'Thin or crepey in places', 'Loose and crepey'],
  ['The surface of your skin is:', 'Even and smooth', 'A little dull or uneven', 'Spots, redness or rough patches', 'Many spots, lines and dryness'],
];
t('only the file\u2019s ten questions, in its order and its words', () => {
  assert.equal(total, 10); assert.equal(AGE_Q, 'How old are you?'); assert.deepEqual(checks.map((c) => [c.q, ...c.opts]), FILE);
  assert.deepEqual(checks.filter((c) => c.touch).map((c) => c.id), ['q-lifttest', 'q-pinch'], 'the two tests that can be skipped');
  for (const c of checks) { assert.ok(c.look && c.name, c.id); assert.doesNotMatch(JSON.stringify(c), /Akef|diagnos|\u2014/i); for (const x of ['mp4', 'webp']) assert.ok(existsSync(new URL(`../public/img/guide/${c.id}.${x}`, import.meta.url)), `${c.id}.${x}`); }
});
t('the file\u2019s points and cut-offs decide the level, and nothing else', () => {
  assert.equal(selfScore(signs(), 'Under 35').level, 0); assert.equal(lv({}, 'Under 35'), 0); assert.equal(lv({}, '45 to 54'), 1, 'as in the file'); assert.equal(lv({ surface: 3 }, 'Under 35'), 0, 'the surface gives no points');
  assert.deepEqual(selfScore(signs({}, 3), '55 to 64').pct, { lig: 100, vol: 100, ten: 100, lift: 100 }); assert.deepEqual(selfScore(signs({}, 3), '45 to 54').pct, { lig: 91, vol: 100, ten: 88, lift: 90 });
  assert.deepEqual(selfScore(signs({ jaw: 3, lifttest: 1 }), '45 to 54'), { level: 3, pct: { lig: 27, vol: 11, ten: 13, lift: 50 } });
  assert.equal(lv({ pinch: 2, skin: 2 }), 2); assert.equal(lv({ eyes: 2 }, 'Under 35'), 1); assert.equal(lv({ eyes: 3, cheeks: 1 }, 'Under 35'), 2); assert.equal(lv({}, '55 to 64', 3), 3);
  for (const a of AGES) assert.ok(selfScore(signs(), a));
});
t('a skipped test is left out of the score; more than two gaps give no level', () => {
  assert.equal(estimate({}).likely, null); assert.equal(estimate(undefined).likely, null); assert.equal(lv({}, '45 to 54', 'unsure'), null);
  const s = selfScore(signs({ pinch: 'unsure', skin: 3 }), 'Under 35'); assert.equal(s.pct.ten, 60); assert.equal(s.level, 2);
  assert.ok(selfScore(signs({ pinch: 'unsure', lifttest: 'unsure' }), '45 to 54')); assert.equal(selfScore(signs({ pinch: 'unsure', lifttest: 'unsure', jaw: 'unsure' }), '45 to 54'), null);
  assert.equal(readNew(person({}, '45 to 54', 'unsure')).layers[1].level, null); assert.deepEqual(gradesOf({}), {});
});
t('one step more in one answer never lowers the likely level (every combination)', () => {
  const ids = checkIds.filter((i) => i !== 'q-surface'), s = signs(); let seen = 0;
  for (let i = 0; i < 4 ** ids.length; i += 7) { let x = i; for (const id of ids) { s[id] = x % 4; x = x >> 2; } const a = selfScore(s, '45 to 54').level; seen++;
    const id = ids[i % ids.length]; if (s[id] < 3) { s[id]++; assert.ok(selfScore(s, '45 to 54').level >= a, `${id} ${i}`); } }
  assert.ok(seen > 9000);
});
t('new and older check-ins both open, in one shape', () => {
  const r = readAnswers(person({ jaw: 2 })); assert.deepEqual(r.layers.map((l) => l.id), ['ligaments', 'volume', 'ten', 'lift']); assert.equal(r.extra.length, 1); assert.equal(r.layers.reduce((a, l) => a + l.rows.length, 0) + r.extra.length, 9);
  for (const l of r.layers) assert.ok(l.level >= 0 && l.level <= 3 && Number.isInteger(l.pct)); assert.deepEqual(readNew(person({}, '55 to 64', 3)).layers.map((l) => l.level), [3, 3, 3, 3]);
  const old = { focus: 'shape', prior: [], weight: 'same', signs: { 's-jaw': 2, 's-down': 1, 's-back': 0, 'v-temple': 0, 'v-eye': 2, 'v-cheek': 1, 'f-cheek': 0, 'f-jaw': 0, 'f-brow': 0 } }, o = readAnswers(old);
  assert.deepEqual(o.layers, read(old).layers); assert.deepEqual(o.extra, []); assert.equal(planIdea({ answers: old, safety: [] }), null); assert.equal(readAnswers(undefined).layers.length, 3);
});
t('the likely plan names only what the website sells, never a prescription product or a price', () => {
  for (const s of PLAN_SLUGS) { const x = treatments.find((y) => y.slug === s); assert.ok(x, `${s} is on the website`); assert.ok(!x.rx, `${s} is not a prescription`); assert.ok(products[s], `${s} has a picture`); assert.ok(existsSync(new URL(`../public/img/products/${s}.webp`, import.meta.url))); }
  for (const b of [1, 2, 3]) for (const f of [[], ['preg'], ['iso'], SAFETY.map((s) => s[0])]) { const p = planIdea({ answers: person({}, '', b), safety: f }); for (const s of p.steps) for (const x of s.products) assert.ok(PLAN_SLUGS.includes(x)); assert.doesNotMatch(JSON.stringify([p, IDEA_NOTE, AMOUNT_NOTE]), /\$|\bmL\b|\bunits?\b|Botox|Akef|\u2014|undefined/i); for (const x of p.treatments) assert.match(x.amount, /^$|^About \d+( to \d+)? (syringes?|vials?|threads? per side)$/); }
});
t('the likely plan: the right steps and products for each level', () => {
  const idea = (o, safety = [], age, base) => planIdea({ answers: person(o, age, base), safety }), P = (p) => p.steps.map((s) => `${s.verb}: ${s.products.join(', ')}${s.maybe ? '?' : ''}`);
  assert.deepEqual(P(idea({}, [], '55 to 64', 3)), ['Anchor: dermal-fillers', 'Restore: dermal-fillers, sculptra', 'Tighten: microneedling, radiesse', 'Reposition: aptos-threads', 'Skin care: medical-skincare']);
  assert.deepEqual(P(idea({ tired: 1 }, [], '35 to 44')), ['Anchor: dermal-fillers']); assert.equal(idea({ jaw: 2 }, [], 'Under 35').steps.at(-1).maybe, true, 'outside the level shown');
  const top = idea({}, [], '55 to 64', 3).treatments; assert.deepEqual(top.map((x) => x.slug), ['dermal-fillers', 'sculptra', 'microneedling', 'radiesse', 'aptos-threads', 'medical-skincare'], 'each treatment once, in the clinic\u2019s order');
  assert.deepEqual(top[0], { slug: 'dermal-fillers', where: 'Cheeks and under the eyes', amount: top[0].amount, steps: [{ id: 'lig', verb: 'Anchor' }, { id: 'vol', verb: 'Restore' }], maybe: false }); assert.equal(idea({ jaw: 2 }, [], 'Under 35').treatments.at(-1).maybe, true);
  // The amounts: the Quick pre-consult's estimate on the areas read from the answers. Only on a treatment inside the level; never a price.
  // Every answer 3, aged 55 to 64, reads as: ligaments 1, 2, 2, 2 (1.4 to 2.2 mL, both sides), medial cheek 3 and tear trough 3 (3 to 4.4 mL), midface 3 and jawline 3.
  // HA: 4.4 to 6.6 mL in 1 mL syringes -> 5 to 7. Sculptra: a volume sum of 6 -> 3 to 4 vials. Threads: 3 to 4 and 4 to 5 -> 7 to 9 per side.
  const AMOUNTS_3 = { 'dermal-fillers': 'About 5 to 7 syringes', sculptra: 'About 3 to 4 vials', microneedling: '', radiesse: '', 'aptos-threads': 'About 7 to 9 threads per side', 'medical-skincare': '' };
  const A = (p) => Object.fromEntries(p.treatments.map((x) => [x.slug, x.amount]));
  assert.deepEqual(A(idea({}, [], '55 to 64', 3)), AMOUNTS_3); assert.deepEqual(A(idea({ tired: 1 }, [], '35 to 44')), { 'dermal-fillers': 'About 1 syringe' });
  assert.equal(idea({ jaw: 2 }, [], 'Under 35').treatments.at(-1).amount, '', 'a possible treatment shows no amount');
  assert.equal(idea({}), null, 'no sign in the answers, so no treatment is named'); assert.equal(planIdea(null), null); assert.equal(planIdea({}), null);
  assert.match(idea({}, ['preg'], '', 3).notes[0], /pregnant/); assert.match(idea({}, ['iso'], '', 3).notes[0], /Threads usually wait/); assert.equal(idea({}, ['hsv'], '', 3).notes.length, 1); assert.equal(idea({ pinch: 2 }, ['iso']).notes.length, 1);
  // level 3 always has its repositioning step, however it was reached
  const s = signs(); for (let i = 0; i < 4 ** 8; i += 11) { let x = i; for (const id of checkIds.slice(0, 8)) { s[id] = x % 4; x = x >> 2; } const p = planIdea({ answers: { v: 2, age: '55 to 64', signs: s }, safety: [] }); if (p?.level === 3) assert.ok(p.steps.some((y) => y.id === 'lift'), JSON.stringify(s)); }
});
t('a record carries the version, the level and nothing unknown', () => {
  const r = makeRecord({ answers: { ...person({ jaw: 3, lifttest: 1, eyes: 7, chin: 2 }), junk: 1 }, safety: [] });
  assert.equal(r.answers.v, 2); assert.equal(r.answers.signs['q-eyes'], null); assert.ok(!('q-chin' in r.answers.signs)); assert.ok(!('junk' in r.answers)); assert.equal(r.likely, 3); assert.equal(r.answers.age, '45 to 54');
  for (const k of [null, 0, 1, 2, 3]) assert.ok(LIKELY_WORDS[k].title && LIKELY_WORDS[k].text); assert.equal(FINDINGS.length, 4);
});
console.log(`\n${n} groups passed`);
