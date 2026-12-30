// The LVL plan rules (data/plan.js), the PDF maker (scripts/app/pdf.js) and the scan's turn guide (scripts/app/scan.js). node tests/plan.test.mjs
import assert from 'node:assert/strict';
import { SKIN, GRADE_IDS, suggestTreatments, dose, skinPlan, suggestPlan, cleanPlan, planDocument, affine, goodAlign, REF, MAP, skinSummary, levelLabel } from '../src/data/plan.js';
import { FINDINGS, AGES } from '../src/data/app.js';
import { makePdf, latin, wrap } from '../src/scripts/app/pdf.js';
import { aim } from '../src/scripts/app/scan.js';
let n = 0; const t = (name, fn) => { fn(); n++; console.log(`ok ${n} ${name}`); };
const PK = [{ level: 3, pkg: 'Couture', name: 'Rebuild, tighten and lift', sessions: 'Over 6 to 9 months', price: '$7,495', value: '$11,740', includes: ['5 HA filler syringes', 'Aptos threads, 1 area'] }];

t('every finding and skin item can be graded, and each has a place on the face map or is skin', () => {
  assert.equal(SKIN.length, 20); assert.equal(new Set(GRADE_IDS).size, GRADE_IDS.length);
  for (const l of FINDINGS) for (const it of l.items) assert.ok(MAP[it.id], `${it.id} on the map`);
});
t('nothing graded: no treatments', () => { assert.deepEqual(suggestTreatments({}, 0), {}); assert.deepEqual(suggestPlan({}).tx, { lig: [], vol: [], ten: [], lift: [] }); });
t('level 1 is ligaments only, with optional layers that have a finding', () => {
  const s = suggestTreatments({ orbital: 1, temple: 1 }, 1);
  assert.deepEqual(Object.keys(s), ['lig', 'vol']); assert.equal(s.lig.optional, false); assert.equal(s.vol.optional, true);
  assert.deepEqual(s.lig.lines.map((x) => x.name), ['High-G\u2032 HA filler'], 'CaHA only when a ligament is marked');
  assert.deepEqual(suggestTreatments({ orbital: 3 }, 1).lig.lines.map((x) => x.name), ['High-G\u2032 HA filler', 'CaHA (Radiesse)']);
});
t('the courses follow the clinic file', () => {
  const g = { temple: 2, latcheek: 2, medcheek: 2 }; // three areas at moderate: Sculptra; sum 6
  assert.ok(suggestTreatments(g, 2).vol.lines.some((x) => x.name === 'PLLA (Sculptra)'));
  assert.deepEqual(dose(g, 'vol', { kind: 'course_vol' }), { amount: '3 to 4 vials', sessions: '2 to 3 sessions' });
  assert.deepEqual(dose({ t_cheek: 1 }, 'ten', { kind: 'course_rf' }).sessions, '3 sessions, 4 to 6 weeks apart');
  assert.deepEqual(dose({ t_cheek: 3, t_lower: 3, t_neck: 2 }, 'ten', { kind: 'course_rf' }).sessions, '4 to 5 sessions, 4 to 6 weeks apart');
  assert.equal(dose({ jaw: 3 }, 'lift', { kind: 'threads' }).amount, '4 to 5 threads per side');
  assert.equal(dose({ midface: 1 }, 'lift', { kind: 'threads' }).amount, '1 to 2 threads per side'); assert.equal(dose({ jaw: 1, neck: 3 }, 'lift', { kind: 'threads' }).amount, '4 to 8 threads per side');
});
t('Radiesse takes the lateral cheek, pre-jowl and chin once they add up to 2; HA takes the other areas', () => {
  const names = (g) => suggestTreatments(g, 2).vol.lines.map((x) => x.name), ha = { id: 'ha_v', kind: 'syringe', size: 1 }, rad = { id: 'caha_v', kind: 'syringe', size: 1.5, areas: ['latcheek', 'prejowl', 'chin'] };
  assert.deepEqual(names({ temple: 1, latcheek: 1 }), ['HA filler'], 'one point in its areas: HA only');
  assert.deepEqual(names({ temple: 1, latcheek: 1, chin: 1 }), ['HA filler', 'CaHA (Radiesse)']);
  assert.match(dose({ temple: 1, latcheek: 1 }, 'vol', ha).amount, /1\.2 to 2 mL$/, 'both areas, both sides');
  assert.match(dose({ temple: 1, latcheek: 1, chin: 1 }, 'vol', ha).amount, /0\.6 to 1 mL$/, 'the temple only');
  assert.match(dose({ temple: 1, latcheek: 1, chin: 1 }, 'vol', rad).amount, /^1 to 2 syringes \(1\.5 mL\), 1\.1 to 2 mL$/, 'lateral cheek both sides, chin once');
  assert.equal(dose({ latcheek: 2 }, 'vol', ha).amount, '', 'nothing left for HA');
});
t('safety holds treatments back', () => {
  assert.deepEqual(suggestTreatments({ orbital: 2 }, 1, ['preg']).lig.lines, [], 'pregnancy: none');
  assert.deepEqual(suggestTreatments({ jaw: 2 }, 3, ['iso']).lift.lines, [], 'isotretinoin: no threads');
  const sp = skinPlan({ s_lines: 2, s_frown: 1 }, {}, ['preg']); assert.ok(!sp.pm.some((x) => /Retinol/.test(x))); assert.deepEqual(sp.tx, []);
});
t('the skin routine', () => {
  const sp = skinPlan({ s_sun: 2, s_frown: 1, s_crow: 2, s_fore: 1 }, { type: 'Dry', fitz: 4 });
  assert.equal(sp.am.at(-1), 'Physical Fusion UV Defense SPF 50'); assert.ok(sp.am.includes('TNXA-Shot')); assert.ok(sp.pm.includes('Triple Lipid Restore 2:4:2'));
  assert.equal(sp.tx.find((x) => x.name === 'Neurotoxin').amount, 'About 50 units (Botox-equivalent)', '20 + 24 + 10, to the nearest ten');
  assert.equal(skinPlan({ s_frown: 3, s_crow: 3, s_fore: 3 }).tx[0].amount, 'About 70 units (Botox-equivalent)');
  assert.ok(skinPlan({}, {}, ['melasma']).tx.some((x) => x.name === 'Gentle superficial peels'), 'the melasma flag counts as melasma'); assert.ok(skinPlan({}, {}, ['melasma']).notes.some((x) => /^Melasma/.test(x)));
  assert.ok(sp.notes.some((x) => /Fitzpatrick IV/.test(x)));
  assert.ok(!skinPlan({ s_lines: 2 }, { ret: true }).pm.some((x) => /Retinol/.test(x)), 'already on a retinoid');
  assert.deepEqual(skinSummary({ s_sun: 3, s_red: 3 }), { pct: 10, peak: 3, sum: 6 });
});
t('a plan from the grades, with the package', () => {
  const p = suggestPlan({ grades: { orbital: 2, jaw: 3, t_lower: 2 }, level: 3, age: '45 to 54', packages: PK });
  assert.equal(p.price, '$7,495'); assert.equal(p.value, '$11,740'); assert.deepEqual(p.includes, PK[0].includes); assert.equal(p.schedule[0], 'Over 6 to 9 months');
  assert.ok(p.tx.lift[0].startsWith('Lifting threads (Aptos) - ')); assert.equal(p.age, '45 to 54');
  assert.equal(suggestPlan({ grades: {}, level: 0, packages: PK }).price, '', 'no price without a level');
});
t('a plan from storage is checked field by field', () => {
  const c = cleanPlan({ age: 'old', skin: { type: 'Oily', fitz: 9, ret: 'yes' }, tx: { lig: ['  a  ', '', 'b'.repeat(300)], bogus: ['x'] }, pay: 'cash', shape: 'HA for lips\nCheeks contouring\n', price: 5 });
  assert.equal(c.age, ''); assert.deepEqual(c.skin, { type: 'Oily', fitz: 6, ret: false }); assert.deepEqual(c.tx.lig, ['a', 'b'.repeat(200)]); assert.equal(c.tx.bogus, undefined);
  assert.equal(c.pay, 'Pay in full'); assert.deepEqual(c.shape, ['HA for lips', 'Cheeks contouring']); assert.equal(c.price, '');
  assert.deepEqual(Object.keys(cleanPlan(null)), Object.keys(c));
});
t('the plan document says only what it shows', () => {
  const doc = planDocument({ rec: { contact: { name: 'Reza Test', email: 'x@y.z' } }, review: { grades: { orbital: 2, s_sun: 1, jaw: 3 }, level: 3, by: 'A. Clinician', notes: 'private' }, plan: suggestPlan({ grades: { orbital: 2, jaw: 3 }, level: 3, packages: PK, age: AGES[2] }), packages: PK, date: '2026-12-20', clinicName: 'Toronto', align: [[0.4, 0.4], [0.6, 0.4], [0.5, 0.8]] });
  assert.equal(doc.title, 'LVL 3 \u00b7 Couture'); assert.equal(doc.name, 'Reza Test'); assert.equal(doc.by, 'A. Clinician'); assert.equal(doc.age, '45 to 54');
  assert.ok(!JSON.stringify(doc).includes('private'), 'clinic notes never go in'); assert.ok(!JSON.stringify(doc).includes('x@y.z'), 'no email');
  assert.deepEqual(doc.findings.find((f) => f.name === 'Ligaments').items, ['Orbital retaining ligament: moderate laxity']);
  assert.deepEqual(doc.findings.find((f) => f.name === 'Skin').items, ['Sun spots: mild']);
  assert.deepEqual(doc.map, { orbital: 2, jaw: 3 }); assert.equal(doc.pkg.price, '$7,495');
  assert.equal(planDocument({ rec: {}, review: { level: 3 }, plan: {}, align: [[0.6, 0.4], [0.4, 0.4], [0.5, 0.8]] }).align, null, 'eyes the wrong way round');
  assert.ok(JSON.stringify(doc).length < 20000, 'fits the database limit');
  assert.equal(levelLabel(4, PK), 'LVL Bespoke'); assert.equal(levelLabel(0, PK), 'No structural treatment now');
});
t('the face map lines up with three points', () => {
  const m = affine(REF, [[121, 160], [179, 160], [150, 352]]); assert.deepEqual(m.map((x) => Math.round(x * 1e6) / 1e6), [1, 0, 0, 1, 0, 0]);
  const k = affine(REF, REF.map(([x, y]) => [x * 2 + 10, y * 2 + 5])); assert.deepEqual(k.map((x) => Math.round(x * 1e6) / 1e6), [2, 0, 0, 2, 10, 5]);
  assert.equal(affine(REF, [[0, 0], [0, 0], [0, 0]]), null);
  assert.ok(goodAlign([[0.4, 0.4], [0.6, 0.41], [0.5, 0.8]])); assert.ok(!goodAlign([[0.4, 0.4], [0.6, 0.4], [0.5, 0.42]]), 'chin above the eyes'); assert.ok(!goodAlign([[0.4, 0.4], [0.6, 0.4]]));
});
t('the scan says where to turn', () => {
  const face = (turn, extra = {}) => ({ found: true, size: 'ok', centred: true, level: true, light: 'ok', turn, ...extra });
  const front = { turn: 0 }, half = { turn: -0.5 }, full = { turn: 1 }, now = 1000;
  assert.equal(aim(face(0), front).ok, true); assert.equal(aim(face(0.4), front).say, 'Look straight at the camera.');
  assert.equal(aim(face(0, { size: 'far' }), front).say, 'Come a little closer.');
  assert.equal(aim(face(-0.1), half).say, 'Turn a little more to your left.'); assert.equal(aim(face(-0.55), half).ok, true); assert.equal(aim(face(0.55), half).ok, false, 'the wrong way');
  const memo = {}; assert.equal(aim(face(0.6), full, memo, now).say, 'Keep turning to your right.');
  assert.equal(aim({ found: false, light: 'ok', turn: 0 }, full, memo, now + 500).ok, true, 'lost while turning right: a profile');
  assert.equal(aim({ found: false, light: 'ok', turn: 0 }, full, memo, now + 5000).ok, false, 'lost long ago: not');
  assert.equal(aim({ found: false, light: 'dark' }, full).say, 'It is too dark. Face a window or a lamp.');
});
t('the PDF maker writes a whole, readable file', () => {
  assert.equal(latin('High-G\u2032 \u2014 caf\u00e9 \u2192 \u4e2d'), "High-G' - caf\u00e9 ? ?");
  assert.deepEqual(wrap('one two three four', 10, 40), ['one two', 'three', 'four']);
  const pdf = makePdf(); pdf.text('Hello (world) \\ caf\u00e9', 50, 60, { size: 12, bold: true }); pdf.line(50, 70, 300, 70); pdf.page(); pdf.text('Page two', 50, 60);
  pdf.image(Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]), 1, 1, 50, 100, 10, 10);
  const b = pdf.bytes(), s = Buffer.from(b).toString('latin1');
  assert.ok(s.startsWith('%PDF-1.4')); assert.ok(s.trimEnd().endsWith('%%EOF')); assert.ok(s.includes('(Hello \\(world\\) \\\\ caf\u00e9) Tj'));
  const xref = +/startxref\n(\d+)/.exec(s)[1]; assert.equal(s.slice(xref, xref + 4), 'xref');
  const offs = [...s.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((x) => +x[1]);
  offs.forEach((o, i) => assert.equal(s.slice(o, o + `${i + 1} 0 obj`.length), `${i + 1} 0 obj`, `object ${i + 1} is where the table says`));
  assert.match(s, /\/Count 2/);
});
console.log(`${n} passed`);
