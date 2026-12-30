// The Quick pre-consult's rules (data/pre-consult.js) and the estimate a patient sees (data/plan-idea.js). node tests/pre-consult.test.mjs
// Every expected number here was worked out by hand from the clinic's LVL Assessment file of 30 December 2026.
import assert from 'node:assert/strict';
import { QUICK_LAYERS, QUICK_IDS, CONCERNS, GUIDE, quickScore, quickLevel, quickEstimate, quickFindings, quickPackage, quickRecord, quickText, quickSheet, estLine, goldPlus, structural, dollars } from '../src/data/pre-consult.js';
let n = 0; const t = (name, fn) => { fn(); n++; console.log(`ok ${n} ${name}`); };
// Made-up packages: the clinic's real prices and contents are only in its storage, never in this repository.
const PK = [
  { level: 1, pkg: 'Essence', name: 'Prevent and refresh', sessions: 'Over a few months', price: '$1,200', value: '$2,000', includes: ['1 HA filler syringe', 'neurotoxin 1 treatment', '1 PN, PDRN or skin booster session', '1 microneedling session', 'SkinCeuticals kit'] },
  { level: 3, pkg: 'Couture', name: 'Rebuild, tighten and lift', sessions: 'Over many months', price: '$9,000', value: '$12,000', includes: ['4 HA filler syringes', '1 Sculptra vial', '1 Radiesse syringe', 'Aptos threads, 1 area', '2 PN or PDRN sessions', '1 microneedling session', 'neurotoxin 1 treatment', 'SkinCeuticals kit'] },
];

t('three layers, fifteen areas, ten concerns, and a guide for each layer', () => {
  assert.deepEqual(QUICK_LAYERS.map((l) => l.id), ['lig', 'vol', 'lift']); assert.equal(QUICK_IDS.length, 15); assert.equal(CONCERNS.length, 10);
  for (const l of QUICK_LAYERS) { const G = GUIDE[l.id]; assert.ok(G.setup && G.test); assert.equal(G.grades.length, 4); assert.equal(G.items.length, l.items.length); }
});
t('the score of a layer', () => {
  assert.deepEqual(quickScore({ temple: 2, chin: 3, tear: 1 }, 'vol'), { pct: 33, peak: 3, sum: 6, mod: 2 });
  assert.deepEqual(quickScore({}, 'lig'), { pct: 0, peak: 0, sum: 0, mod: 0 }); assert.equal(quickScore({ brow: 9, neck: -1, jaw: 'x' }, 'lift').sum, 3, 'a grade is 0 to 3');
});
t('the suggested package', () => {
  assert.equal(quickLevel({}), 0); assert.equal(quickLevel({ t_cheek: 3 }), 0, 'tension is not part of the quick look');
  assert.equal(quickLevel({ orbital: 1 }), 1); assert.equal(quickLevel({ orbital: 3 }), 1); assert.equal(quickLevel({ tear: 1 }), 1, 'one mild hollow');
  assert.equal(quickLevel({ orbital: 1, tear: 2 }), 2); assert.equal(quickLevel({ orbital: 1, temple: 1, latcheek: 1, medcheek: 1, tear: 1, chin: 1 }), 2, 'five mild areas: 28%');
  assert.equal(quickLevel({ orbital: 1, temple: 1, latcheek: 1, medcheek: 1, tear: 1 }), 1, 'four mild areas: 22%');
  assert.equal(quickLevel({ tear: 2 }), 4, 'volume without a ligament finding: Bespoke'); assert.equal(quickLevel({ orbital: 1, jaw: 2 }), 3); assert.equal(quickLevel({ jaw: 2 }), 4); assert.equal(quickLevel({ orbital: 1, jaw: 1 }), 1);
});
t('the estimate: HA, Radiesse, Sculptra and threads', () => {
  assert.deepEqual(quickEstimate({}), { ligmL: [0, 0], volmL: [0, 0], radmL: [0, 0], ha: '0', rad: '0', scu: '0', scuText: '', thr: 'No', thra: '', threads: '' });
  const e = quickEstimate({ zygomatic: 2, masseteric: 1, latcheek: 2, medcheek: 2, tear: 1, prejowl: 1, jaw: 2, midface: 1 });
  assert.deepEqual([e.ha, e.rad, e.scu, e.thr, e.thra, e.threads], ['2 to 4', '1 to 2', '0', 'Yes', 'jawline', '4 to 6 per side']);
  assert.deepEqual(e.radmL.map((x) => Math.round(x * 10) / 10), [1.4, 2.6]); assert.deepEqual(e.volmL.map((x) => Math.round(x * 10) / 10), [1.4, 2.6], 'HA takes the medial cheek and the tear trough');
  assert.equal(quickEstimate({ latcheek: 1 }).rad, '0', 'one point in its areas: HA takes it'); assert.equal(quickEstimate({ latcheek: 1 }).ha, '1');
  assert.equal(quickEstimate({ chin: 2 }).rad, '1 to 2', 'the chin is counted once: 1 to 2 mL, in 1.5 mL syringes'); assert.equal(quickEstimate({ chin: 2 }).ha, '0');
  const s = quickEstimate({ temple: 2, latcheek: 2, medcheek: 2 }); assert.equal(s.scu, '3 to 4'); assert.equal(s.scuText, '3 to 4 vials over 2 to 3 sessions');
  assert.equal(quickEstimate({ temple: 3 }).scu, '2 to 3', 'one marked area'); assert.equal(quickEstimate({ temple: 2, medcheek: 2 }).scu, '0', 'two moderate areas: no Sculptra');
  assert.equal(quickEstimate({ brow: 1 }).thr, 'Maybe'); assert.equal(quickEstimate({ brow: 1 }).threads, '1 to 2 per side');
  assert.equal(quickEstimate({ midface: 2, jaw: 3, neck: 2 }).thra, 'midface, jawline, neck'); assert.equal(quickEstimate({ midface: 2, jaw: 3, neck: 2 }).threads, '8 to 11 per side');
});
t('what shows under each layer', () => {
  const f = quickFindings({ zygomatic: 2, masseteric: 3, tear: 1, jaw: 1 });
  assert.deepEqual(f[0].found.map((x) => `${x.name}: ${x.word}`), ['Masseteric ligament: marked laxity', 'Zygomatic ligament: moderate laxity'], 'most changed first');
  assert.deepEqual(f[0].lines, ['High-G\u2032 HA filler at the anchor points, about 1 to 1.6 mL']); assert.deepEqual(f[1].lines, ['HA filler, about 0.4 to 0.6 mL']);
  assert.deepEqual(f[2].lines, ['Threads not needed now; recheck at the full assessment']); assert.deepEqual(quickFindings({})[2], { id: 'lift', name: 'Lift', verb: 'Reposition', found: [], lines: [] });
  assert.match(quickFindings({ jaw: 2 })[2].lines[0], /^Aptos thread lift: jawline, about 3 to 4 per side, after the volume is in place$/);
});
t('the package, its price from the clinic, and Gold Plus', () => {
  assert.deepEqual(goldPlus('$9,000'), { pre: 7500, credit: 9000 });
  assert.deepEqual(goldPlus('$6,010'), { pre: 5000, credit: 6000 }, 'rounded to the nearest $50'); assert.equal(goldPlus('$1,200'), null, 'under $5,000'); assert.equal(goldPlus(''), null);
  assert.equal(dollars(7500), '$7,500');
  assert.deepEqual(structural(PK[1].includes), ['4 HA filler syringes', '1 Sculptra vial', '1 Radiesse syringe', 'Aptos threads, 1 area']); assert.deepEqual(structural('2 HA filler syringes; neurotoxin 2 treatments; SkinCeuticals starter kit'), ['2 HA filler syringes']);
  const p = quickPackage(3, PK); assert.equal(p.label, 'LVL 3 \u00b7 Couture'); assert.equal(p.title, 'Couture \u00b7 Rebuild, tighten and lift'); assert.equal(p.price, '$9,000'); assert.equal(p.gold.pre, 7500);
  assert.equal(quickPackage(2, []).label, 'LVL 2 \u00b7 Signature', 'the name is known without the clinic\u2019s rows'); assert.equal(quickPackage(2, []).price, '');
  assert.equal(quickPackage(4, PK).label, 'LVL Bespoke'); assert.equal(quickPackage(0, PK).label, 'No package for now');
});
t('one patient, as copied for the nurse', () => {
  const grades = { zygomatic: 2, masseteric: 1, latcheek: 2, medcheek: 2, tear: 1, prejowl: 1, jaw: 2, midface: 1 };
  const r = quickRecord({ name: '  Mira Test ', phone: '416 555 0100', age: '45 to 54', concerns: ['Chin', 'bogus', 'Looks tired'], grades, packages: PK, time: '10:05 a.m.', summary: 'Start with cheeks' });
  assert.equal(r.name, 'Mira Test'); assert.deepEqual(r.concerns, ['Looks tired', 'Chin']); assert.equal(r.lvl, 3); assert.equal(r.pkg, 'LVL 3 \u00b7 Couture'); assert.equal(r.price, '$9,000');
  assert.equal(estLine(r.est), 'HA filler: 2 to 4 syringes \u00b7 Radiesse: 1 to 2 syringes \u00b7 Sculptra: 0 vials \u00b7 Thread lift: Yes (jawline)');
  const text = quickText(r, '2026-12-30');
  assert.match(text, /^PRE-CONSULT ESTIMATE \u00b7 LVL \u00b7 2026-12-30 10:05 a\.m\.\nPatient: Mira Test \u00b7 416 555 0100 \u00b7 45 to 54\nConcerns: Looks tired, Chin\n\nESTIMATE: HA filler: 2 to 4 syringes/);
  assert.match(text, /Package: LVL 3 \u00b7 Couture \u00b7 \$9,000 \(value \$12,000\)\nGold Plus option: prepay \$7,500, receive \$9,000 credit\nClinician's summary: Start with cheeks\n/);
  assert.match(text, / {2}- Lift: Jawline \(moderate descent\), Midface \(mild descent\)\n\nEstimate only: final plan and price are set at the full LVL assessment\.\nNURSE: book full LVL assessment/);
  const typed = quickRecord({ grades, level: 2, n: { ha: '3', thr: 'Maybe', thra: 'jawline in spring' }, count: 4 });
  assert.equal(typed.name, 'Patient 5'); assert.equal(typed.lvl, 2); assert.equal(typed.price, 'set at assessment', 'no price without the clinic\u2019s rows'); assert.deepEqual(typed.est, { ha: '3', rad: '1 to 2', scu: '0', thr: 'Maybe', thra: 'jawline in spring' });
  assert.equal(quickRecord({ grades, level: 0 }).pkg, 'No package for now'); assert.equal(quickRecord({ grades, level: 0 }).price, '');
  assert.equal(quickRecord({ grades, n: { thr: 'Certainly' } }).est.thr, 'Yes', 'only Yes, Maybe or No');
});
t('the nurse sheet lists every patient, and nothing about skin or history', () => {
  const a = quickRecord({ name: 'Ada Test', grades: { orbital: 1 }, packages: PK }), b = quickRecord({ name: 'Ben Test', grades: { jaw: 2, orbital: 2 }, packages: PK, notes: 'wedding in March' });
  const sheet = quickSheet([a, b], 'Today\u2019s pre-consults (2)', '2026-12-30'), all = sheet.map((x) => x.t || '').join('\n');
  assert.equal(sheet[0].t, 'Today\u2019s pre-consults (2)'); assert.match(all, /Ada Test/); assert.match(all, /Ben Test/); assert.match(all, /Notes: wedding in March/); assert.match(all, /LVL 1 \u00b7 Essence {3}\u00b7 {3}\$1,200 {3}\(value \$2,000\)/);
  assert.equal(sheet.filter((x) => x.rule).length, 2); assert.doesNotMatch(all, /Akef/);
});
console.log(`${n} passed`);
