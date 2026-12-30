// THE LVL PLAN: the skin assessment, the treatments the grades suggest, the skin routine, and the plan document a patient is given.
// Plain data and pure functions, no page and no browser: node tests/plan.test.mjs
// Copied from the clinic's LVL Assessment file (the protocol, the skin groups, the SkinCeuticals rules), without its prices. The packages, with
// their prices, live in the clinic's online storage (table plan_packages), which only staff can read; this repository is public.
// Nothing here has been validated. Every line is a suggestion that the clinician changes before the plan is shared.
import { AGES, FINDINGS, layerSummary } from './app.js';

export { AGES };
export const SKIN_SCALE = ['None', 'Mild', 'Moderate', 'Marked'];
export const SKIN_TYPES = ['Normal', 'Dry', 'Oily', 'Combination', 'Sensitive'];
export const FITZ = ['I', 'II', 'III', 'IV', 'V', 'VI'];
export const SKIN_GROUPS = [
  { g: 'Pigment', items: [{ id: 's_sun', name: 'Sun spots', note: 'Lentigines, freckling' }, { id: 's_mel', name: 'Melasma', note: 'Symmetric brown patches' }, { id: 's_pih', name: 'Marks after acne or injury', note: 'Post-inflammatory pigment' }, { id: 's_tone', name: 'Uneven tone and dullness', note: 'Sallow, lacks glow' }] },
  { g: 'Redness', items: [{ id: 's_red', name: 'Diffuse redness', note: 'Background redness' }, { id: 's_tel', name: 'Broken capillaries', note: 'Visible fine vessels' }, { id: 's_flush', name: 'Flushing', note: 'Rosacea-like, triggered redness' }] },
  { g: 'Texture', items: [{ id: 's_pores', name: 'Enlarged pores', note: 'T-zone and cheeks' }, { id: 's_rough', name: 'Roughness', note: 'Uneven surface, small bumps' }, { id: 's_scars', name: 'Acne scars', note: 'Pitted or rolling scars' }] },
  { g: 'Lines', items: [{ id: 's_lines', name: 'Fine lines at rest', note: 'Static fine lines' }, { id: 's_fore', name: 'Forehead lines', note: 'With movement' }, { id: 's_frown', name: 'Frown lines', note: 'Between the brows' }, { id: 's_crow', name: 'Crow\u2019s feet', note: 'Around the eyes' }] },
  { g: 'Oil and breakouts', items: [{ id: 's_oil', name: 'Oiliness', note: 'Shine, sebum' }, { id: 's_cong', name: 'Congestion', note: 'Blackheads, whiteheads' }, { id: 's_acne', name: 'Active breakouts', note: 'Red spots or pustules' }] },
  { g: 'Hydration and barrier', items: [{ id: 's_dehyd', name: 'Dehydration', note: 'Tight, fine crinkling' }, { id: 's_dry', name: 'Dryness and flaking', note: 'Rough, flaky patches' }, { id: 's_sens', name: 'Sensitivity', note: 'Stings or reacts to products' }] },
];
export const SKIN = SKIN_GROUPS.flatMap((g) => g.items);
export const SKIN_LAYER = { id: 'skin', name: 'Skin', verb: 'Surface' };
// Every graded id, the four layers and the skin: what a review's grades may hold.
export const GRADE_IDS = [...FINDINGS.flatMap((l) => l.items.map((it) => it.id)), ...SKIN.map((s) => s.id)];

const g = (grades, id) => { const v = Math.round(Number(grades?.[id])); return v >= 0 ? Math.min(3, v) : 0; };
export function skinSummary(grades) { let sum = 0, peak = 0; for (const s of SKIN) { const v = g(grades, s.id); sum += v; if (v > peak) peak = v; } return { pct: Math.round(sum / (SKIN.length * 3) * 100), peak, sum }; }

// THE TREATMENTS, per layer. when: always | marked (a 3 in the layer) | moderate (a 2 or more) | heavy (a 3, or three 2s) | areas (its own areas add up to
// 2 or more) | never (only when the clinician adds it). A syringe product with its own `areas` (Radiesse in Volume) takes those areas; HA takes the rest.
// q: millilitres per side at grades 1, 2 and 3 (from the file), for the clinic's own estimate of syringes. The patient's copy never shows an amount.
const Q = { lig: [[0.1, 0.2], [0.2, 0.3], [0.3, 0.5]], cheek: [[0.3, 0.5], [0.5, 1], [1, 1.5]], tear: [[0.2, 0.3], [0.3, 0.5], [0.5, 0.7]], prejowl: [[0.2, 0.3], [0.3, 0.5], [0.5, 1]], chin: [[0.5, 1], [1, 2], [2, 3]] };
export const ML = { temporal: Q.lig, orbital: Q.lig, zygomatic: Q.lig, masseteric: Q.lig, mandibular: Q.lig, temple: Q.cheek, latcheek: Q.cheek, medcheek: Q.cheek, tear: Q.tear, prejowl: Q.prejowl, chin: Q.chin };
export const MIDLINE = new Set(['chin']);
export const THREADS = { brow: [[1, 2], [2, 2], [2, 3]], midface: [[1, 2], [2, 3], [3, 4]], jaw: [[1, 3], [3, 4], [4, 5]], neck: [[1, 2], [2, 3], [3, 5]] };
export const TX = {
  lig: [
    { id: 'ha_hg', name: 'High-G\u2032 HA filler', kind: 'syringe', size: 1, when: 'always' },
    { id: 'caha_l', name: 'CaHA (Radiesse)', kind: 'syringe', size: 1.5, when: 'marked' },
  ],
  vol: [
    { id: 'ha_v', name: 'HA filler', kind: 'syringe', size: 1, when: 'always' },
    { id: 'plla', name: 'PLLA (Sculptra)', kind: 'course_vol', when: 'heavy' },
    { id: 'caha_v', name: 'CaHA (Radiesse)', kind: 'syringe', size: 1.5, when: 'areas', areas: ['latcheek', 'prejowl', 'chin'] },
  ],
  ten: [
    { id: 'rf', name: 'Microneedling', kind: 'course_rf', when: 'always' },
    { id: 'caha_d', name: 'Hyperdiluted Radiesse', kind: 'course_bio', when: 'moderate' },
    { id: 'plla_t', name: 'Sculptra', kind: 'course_bio', when: 'never' },
  ],
  lift: [{ id: 'threads', name: 'Lifting threads (Aptos)', kind: 'threads', when: 'moderate' }],
};
const COURSE_VOL = [[4, '2 to 3 vials over 2 sessions'], [8, '3 to 4 vials over 2 to 3 sessions'], [12, '4 to 6 vials over 3 sessions'], [99, '6 to 8 vials over 3 to 4 sessions']];
const COURSE_BIO = [[3, '1 syringe or vial per session, 2 sessions'], [7, '1 to 2 per session, 2 to 3 sessions'], [99, '2 per session, 3 sessions']];
const COURSE_RF = [[3, '3 sessions, 4 to 6 weeks apart'], [7, '3 to 4 sessions, 4 to 6 weeks apart'], [99, '4 to 5 sessions, 4 to 6 weeks apart']];
const band = (table, s) => (table.find(([upTo]) => s <= upTo) || table.at(-1))[1];
const split = (t) => { let i = t.indexOf(' over '); if (i > -1) return [t.slice(0, i), t.slice(i + 6)]; i = t.lastIndexOf(', '); return i > -1 ? [t.slice(0, i), t.slice(i + 2)] : [t, '']; };
export const r1 = (x) => Math.round(x * 10) / 10;
// The Sculptra course for a total volume grade: ['3 to 4 vials', '2 to 3 sessions'].
export const volCourse = (sum) => split(band(COURSE_VOL, sum));
// The layers a level's plan covers. Bespoke (4) covers whichever layers have a finding.
const LEVEL_LAYERS = { 0: [], 1: ['lig'], 2: ['lig', 'vol', 'ten'], 3: ['lig', 'vol', 'ten', 'lift'] };
const layerOf = (id) => FINDINGS.find((l) => l.id === id);
const peakOf = (grades, l) => Math.max(0, ...l.items.map((it) => g(grades, it.id)));

function suggests(grades, l, o) {
  const vals = l.items.map((it) => g(grades, it.id)), peak = Math.max(0, ...vals);
  if (o.when === 'areas') return (o.areas || []).reduce((t, id) => t + g(grades, id), 0) >= 2;
  return o.when === 'always' ? true : o.when === 'marked' ? peak >= 3 : o.when === 'moderate' ? peak >= 2 : o.when === 'heavy' ? peak >= 3 || vals.filter((v) => v >= 2).length >= 3 : false;
}
// { amount (the clinic's estimate), sessions } for one treatment, from the grades.
export function dose(grades, layerId, o) {
  const l = layerOf(layerId), sums = Object.fromEntries(layerSummary(grades).map((s) => [s.id, s.sum]));
  if (o.kind === 'syringe') {
    let lo = 0, hi = 0;
    const own = o.areas?.length ? o.areas : null, taken = own ? [] : TX[layerId].filter((x) => x.id !== o.id && x.kind === 'syringe' && x.areas?.length && suggests(grades, l, x)).flatMap((x) => x.areas);
    for (const it of l.items) { const v = g(grades, it.id), q = ML[it.id]?.[v - 1]; if (!v || !q || (own ? !own.includes(it.id) : taken.includes(it.id))) continue; const m = MIDLINE.has(it.id) ? 1 : 2; lo += q[0] * m; hi += q[1] * m; }
    if (!hi) return { amount: '', sessions: '1 session' };
    const size = o.size || 1, a = Math.max(1, Math.ceil(lo / size - 0.15)), b = Math.max(a, Math.ceil(hi / size - 0.15));
    return { amount: `${a === b ? a : `${a} to ${b}`} syringe${b === 1 ? '' : 's'} (${size} mL), ${r1(lo)} to ${r1(hi)} mL`, sessions: '1 session' };
  }
  if (o.kind === 'course_vol') { if (!sums.vol) return { amount: '', sessions: '' }; const [amount, sessions] = split(band(COURSE_VOL, sums.vol)); return { amount, sessions }; }
  if (o.kind === 'course_bio') { if (!sums.ten) return { amount: '', sessions: '' }; const [amount, sessions] = split(band(COURSE_BIO, sums.ten)); return { amount, sessions }; }
  if (o.kind === 'course_rf') return { amount: 'Full face and neck as graded', sessions: sums.ten ? band(COURSE_RF, sums.ten) : '' };
  if (o.kind === 'threads') {
    let lo = 0, hi = 0; for (const [id, q] of Object.entries(THREADS)) { const v = g(grades, id); if (v) { lo += q[v - 1][0]; hi += q[v - 1][1]; } }
    return { amount: hi ? `${lo === hi ? lo : `${lo} to ${hi}`} threads per side` : '', sessions: '1 session' };
  }
  return { amount: '', sessions: '' };
}
export const lineOf = (name, sessions) => [name, sessions].filter(Boolean).join(' - ');
// The suggested treatments for a level: { lig: [{ id, name, amount, sessions, line }], ... } for each layer in the plan. Pregnancy defers all of them;
// recent isotretinoin defers threads. A layer outside the level that still has a finding is included as optional.
export function suggestTreatments(grades, level, flags = []) {
  const inLvl = level === 4 ? FINDINGS.filter((l) => peakOf(grades, l) > 0).map((l) => l.id) : LEVEL_LAYERS[level] || [];
  const out = {};
  for (const l of FINDINGS) {
    if (!inLvl.includes(l.id) && !(peakOf(grades, l) > 0)) continue;
    out[l.id] = { optional: !inLvl.includes(l.id), lines: TX[l.id].filter((o) => suggests(grades, l, o) && !flags.includes('preg') && !(o.kind === 'threads' && flags.includes('iso'))).map((o) => { const d = dose(grades, l.id, o); return { id: o.id, name: o.name, ...d, line: lineOf(o.name, d.sessions) }; }) };
  }
  return out;
}
// The treatments a clinician can add to a layer by hand: every one the protocol has, with its sessions from the grades.
export const addable = (grades, layerId) => TX[layerId].map((o) => { const d = dose(grades, layerId, o); return { id: o.id, name: o.name, ...d, line: lineOf(o.name, d.sessions) }; });

// THE SKIN ROUTINE AND SKIN TREATMENTS (SkinCeuticals), from the skin grades, skin type, Fitzpatrick type, flags and current care.
// skin: { type, fitz (1 to 6, 0 when not chosen), ret (already uses a retinoid) }.
export function skinPlan(grades, skin = {}, flags = []) {
  const v = (id) => g(grades, id), mx = (...ids) => Math.max(0, ...ids.map(v));
  const st = skin.type || '', oily = st === 'Oily' || st === 'Combination' || v('s_oil') >= 2, dry = st === 'Dry' || v('s_dry') >= 2, sens = st === 'Sensitive' || v('s_sens') >= 2;
  const pig = mx('s_sun', 's_mel', 's_pih', 's_tone'), red = mx('s_red', 's_tel', 's_flush'), tex = mx('s_pores', 's_rough'), cong = mx('s_cong', 's_acne');
  const dark = (+skin.fitz || 0) >= 4, preg = flags.includes('preg'), mel = v('s_mel') >= 1 || flags.includes('melasma');
  const am = [], pm = [], tx = [], notes = [];
  const cleanser = sens ? 'Soothing Cleanser' : red >= 2 || dry ? 'Gentle Cleanser' : oily || cong >= 1 || tex >= 1 ? 'LHA Cleanser' : 'Gentle Cleanser';
  am.push(cleanser); pm.push(cleanser);
  am.push(oily || cong >= 2 ? 'Silymarin CF' : 'C E Ferulic');
  if (pig >= 1 || dark) { am.push('TNXA-Shot'); pm.push('TNXA-Shot'); }
  if (red >= 1 || sens) { am.push('Phyto Corrective PDRN Serum'); pm.push('Phyto Corrective PDRN Serum'); }
  if (v('s_dehyd') >= 1 || red >= 2 || sens) am.push('Hydrating B5 Gel');
  am.push('Physical Fusion UV Defense SPF 50');
  if (cong >= 1 || v('s_pores') >= 2 || (oily && tex >= 1)) pm.push(`Blemish + Age Defense${sens ? ', 2 to 3 nights a week' : ', alternate nights'}`);
  if (!preg && !skin.ret && (v('s_lines') >= 1 || tex >= 1 || v('s_sun') >= 1)) pm.push('Retinol 0.3, 2 to 3 nights a week to start');
  if (pig >= 1 || red >= 1) pm.push('Phyto A+ Brightening Treatment');
  pm.push(dry || v('s_dry') >= 1 ? 'Triple Lipid Restore 2:4:2' : 'Daily Moisture');
  if (!preg) {
    if (pig >= 2 && !mel) tx.push({ name: 'Superficial brightening peels', amount: '4 to 6 peels', sessions: 'Every 2 to 4 weeks' });
    if (mel) tx.push({ name: 'Gentle superficial peels', amount: '4 to 6 peels', sessions: 'Every 3 to 4 weeks' });
    if (cong >= 2) tx.push({ name: 'Salicylic acid peels', amount: '4 to 6 peels', sessions: 'Every 2 to 4 weeks' });
    let u = [0, 20, 20, 25][v('s_frown')] + [0, 20, 24, 24][v('s_crow')] + [0, 10, 15, 20][v('s_fore')]; u = Math.round(u / 10) * 10; // units by grade, to the nearest ten
    if (u) tx.push({ name: 'Neurotoxin', amount: `About ${u} units (Botox-equivalent)`, sessions: '1 session, review at 2 weeks; repeat every 4 to 6 months' });
    if (v('s_lines') >= 2 || v('s_dehyd') >= 2) tx.push({ name: 'Skin booster', amount: '1 syringe per session', sessions: '3 sessions, 4 weeks apart' });
    if (tex >= 2 || v('s_scars') >= 1) tx.push({ name: 'Microneedling for texture', amount: 'Full face', sessions: '3 sessions, 4 to 6 weeks apart' });
  }
  if (v('s_acne') >= 2) notes.push('Active breakouts: control acne before microneedling or peels.');
  if (v('s_scars') >= 2) notes.push('Acne scars: grade with the acne scar protocol; subcision or TCA CROSS may be needed.');
  if (mx('s_tel', 's_red') >= 3) notes.push('Marked redness or broken capillaries: refer for vascular laser (not offered here).');
  if (v('s_flush') >= 2) notes.push('Flushing: consider rosacea; gentle routine and physician review.');
  if (dark) notes.push('Fitzpatrick IV to VI: prime 2 to 4 weeks with TNXA-Shot and daily SPF before microneedling or peels; conservative settings.');
  if (mel) notes.push('Melasma: TNXA-Shot, strict SPF, avoid heat-heavy treatments.');
  if (preg) notes.push('Pregnancy or breastfeeding: no retinol, peels or neurotoxin; physician approves the routine.');
  if (skin.ret) notes.push('Already uses a retinoid: SkinCeuticals Retinol left out.');
  if (sens) notes.push('Sensitive skin: start one product at a time; patch test.');
  return { am, pm, tx: tx.map((t) => ({ ...t, line: lineOf(t.name, t.sessions) })), notes };
}

export const REVIEWS_LINE = 'Reviews at week 2, week 6 and month 3, with progress photos';
export const MAINTENANCE_LINE = 'Maintenance review at 6 to 12 months';
export const PAY = ['Pay in full', 'Deposit today, balance at first treatment', 'Gold Plus (prepay $5,000 or more for 20% extra credit)', 'Not decided yet'];
export const ROUTINE_TIP = 'Start one new product every 1 to 2 weeks, and use sunscreen every morning.';
export const NEXT_STEPS = 'Your package and plan were set at your LVL assessment. Exact amounts and timing are confirmed at each treatment, and results build gradually over several weeks.';
export const TAGLINE = 'Anchor. Restore. Lift.';
export const CONTACT = 'Toronto 647-931-3185 \u00b7 North Vancouver 604-757-7557 \u00b7 info@aaaclinics.com';
export const FOOT = 'This plan is based on an in-person medical assessment. Individual results vary.';

// A package as it comes from the clinic's storage: { level, pkg, name, sessions, price, value, includes: [] }. Missing ones become blanks.
export const packageOf = (packages, level) => (Array.isArray(packages) ? packages : []).find((p) => p && p.level === level) || null;
export const levelLabel = (level, packages) => (!level ? 'No structural treatment now' : level === 4 ? 'LVL Bespoke' : `LVL ${level} \u00b7 ${packageOf(packages, level)?.pkg || ['', 'Essence', 'Signature', 'Couture'][level]}`);

// THE PLAN THE CLINICIAN WORKS ON. Text, one line per item, so it reads the way it prints. Built from the grades and then edited by hand.
const lines = (v, max = 30) => (Array.isArray(v) ? v : String(v ?? '').split('\n')).map((x) => String(x ?? '').trim().slice(0, 200)).filter(Boolean).slice(0, max);
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export function suggestPlan({ grades = {}, level = 0, flags = [], skin = {}, age = '', packages = [] } = {}) {
  const tx = suggestTreatments(grades, level, flags), sp = skinPlan(grades, skin, flags), p = packageOf(packages, level);
  return {
    v: 1, age: AGES.includes(age) ? age : '', skin: { type: SKIN_TYPES.includes(skin.type) ? skin.type : '', fitz: Math.min(6, Math.max(0, Math.round(+skin.fitz) || 0)), ret: skin.ret === true },
    tx: Object.fromEntries(FINDINGS.map((l) => [l.id, tx[l.id] ? tx[l.id].lines.map((x) => x.line) : []])),
    schedule: level ? lines([p?.sessions || (level === 4 ? 'Set at the consultation' : ''), REVIEWS_LINE, MAINTENANCE_LINE]) : [],
    price: level ? text(p?.price, 40) : '', value: level ? text(p?.value, 40) : '', includes: level ? lines(p?.includes) : [], pay: PAY[0],
    shape: [], am: sp.am, pm: sp.pm, skinTx: sp.tx.map((t) => t.line),
  };
}
// A plan as it came back from storage or the form, checked field by field. Anything unknown is dropped.
export function cleanPlan(p) {
  const s = p && typeof p === 'object' ? p : {}, sk = s.skin && typeof s.skin === 'object' ? s.skin : {};
  return {
    v: 1, age: AGES.includes(s.age) ? s.age : '', skin: { type: SKIN_TYPES.includes(sk.type) ? sk.type : '', fitz: Math.min(6, Math.max(0, Math.round(+sk.fitz) || 0)), ret: sk.ret === true },
    tx: Object.fromEntries(FINDINGS.map((l) => [l.id, lines(s.tx?.[l.id], 12)])), schedule: lines(s.schedule, 8), price: text(s.price, 40), value: text(s.value, 40), includes: lines(s.includes, 20),
    pay: PAY.includes(s.pay) ? s.pay : PAY[0], shape: lines(s.shape, 12), am: lines(s.am, 12), pm: lines(s.pm, 12), skinTx: lines(s.skinTx, 12),
    align: goodAlign(s.align) ? s.align.map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]) : null, // where the eyes and chin are on the front photo
  };
}

// THE FACE MAP: where each finding sits on a face 300 wide and 400 high, from the file. Ligaments are dots, volume is shading, tension is a dashed
// outline and lift is an arrow. REF: the two eyes (left and right as seen in the photo) and the bottom of the chin, which line the map up with a photo.
export const MAP = {
  temporal: [[70, 118], [230, 118]], orbital: [[104, 158], [196, 158]], zygomatic: [[86, 196], [214, 196]], masseteric: [[92, 262], [208, 262]], mandibular: [[116, 318], [184, 318]],
  temple: [[66, 128, 16, 26], [234, 128, 16, 26]], latcheek: [[84, 220, 20, 24], [216, 220, 20, 24]], medcheek: [[118, 208, 18, 18], [182, 208, 18, 18]],
  tear: [[122, 172, 17, 6], [178, 172, 17, 6]], prejowl: [[112, 322, 11, 13], [188, 322, 11, 13]], chin: [[150, 342, 22, 12]],
  t_under: [[121, 180, 22, 8], [179, 180, 22, 8]], t_cheek: [[100, 244, 22, 20], [200, 244, 22, 20]], t_lower: [[150, 304, 52, 18]], t_neck: [[150, 380, 40, 13]],
  brow: [[96, 128, 76, 104], [204, 128, 224, 104]], midface: [[118, 236, 80, 186], [182, 236, 220, 186]], jaw: [[122, 304, 80, 258], [178, 304, 220, 258]], neck: [[128, 392, 96, 362], [172, 392, 204, 362]],
};
export const REF = [[121, 160], [179, 160], [150, 352]];
export const MAP_KEY = 'Dots: ligaments \u00b7 Blue: volume \u00b7 Dashes: tension \u00b7 Arrows: lift';
// The matrix [a, b, c, d, e, f] that takes the map's three reference points to three points on a photo (in the photo's own pixels), or null.
export function affine(src, dst) {
  const [[x1, y1], [x2, y2], [x3, y3]] = src, D = x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2);
  if (Math.abs(D) < 1e-6) return null;
  const solve = (v1, v2, v3) => [(v1 * (y2 - y3) + v2 * (y3 - y1) + v3 * (y1 - y2)) / D, (x1 * (v2 - v3) + x2 * (v3 - v1) + x3 * (v1 - v2)) / D, (x1 * (y2 * v3 - y3 * v2) + x2 * (y3 * v1 - y1 * v3) + x3 * (y1 * v2 - y2 * v1)) / D];
  const X = solve(dst[0][0], dst[1][0], dst[2][0]), Y = solve(dst[0][1], dst[1][1], dst[2][1]), m = [X[0], Y[0], X[1], Y[1], X[2], Y[2]];
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) > 0.05 ? m : null;
}
// Three points (each [x, y] from 0 to 1 across the photo) that are sensible: inside the photo, the eyes level enough and apart, the chin below them.
export function goodAlign(a) {
  if (!Array.isArray(a) || a.length !== 3 || !a.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => Number.isFinite(n) && n >= 0 && n <= 1))) return false;
  const [l, r, c] = a, eyes = Math.hypot(r[0] - l[0], r[1] - l[1]);
  return r[0] > l[0] && eyes > 0.08 && Math.abs(r[1] - l[1]) < eyes * 0.5 && c[1] > Math.max(l[1], r[1]) + eyes * 0.8;
}

// THE PLAN DOCUMENT the patient receives when the clinic shares it, and the one the clinic prints. Only what it shows, already in words.
// rec: the check-in; review: { grades, level, flags }; plan: cleanPlan(); packages: from storage; date: 'YYYY-MM-DD'; align: three points or null.
export function planDocument({ rec, review, plan, packages = [], date, align = null, clinicName = '' }) {
  // name: the patient's full name, as on the clinic's plan. by: the clinician's name as they typed it on the review (it may be empty).
  const p = cleanPlan(plan); align = align ?? p.align; const level = Number.isInteger(review?.level) && review.level >= 0 && review.level <= 4 ? review.level : 0, grades = review?.grades || {}, pk = packageOf(packages, level);
  const findings = FINDINGS.map((l) => ({ name: l.name, verb: l.verb, items: l.items.filter((it) => g(grades, it.id) > 0).sort((a, b) => g(grades, b.id) - g(grades, a.id)).map((it) => `${it.name}: ${l.scale[g(grades, it.id)].toLowerCase()}`) }));
  findings.push({ name: SKIN_LAYER.name, verb: SKIN_LAYER.verb, items: SKIN.filter((s) => g(grades, s.id) > 0).sort((a, b) => g(grades, b.id) - g(grades, a.id)).map((s) => `${s.name}: ${SKIN_SCALE[g(grades, s.id)].toLowerCase()}`) });
  const map = Object.fromEntries(Object.keys(MAP).map((id) => [id, g(grades, id)]).filter(([, v]) => v > 0));
  const skinPct = skinSummary(grades);
  return {
    v: 1, date: /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : '', name: text(rec?.contact?.name, 80), by: text(review?.by, 80), age: p.age, clinic: text(clinicName, 40),
    level, title: levelLabel(level, packages), tagline: level ? text(pk?.name, 80) : 'Skin care focus', price: p.price,
    findings, tx: FINDINGS.map((l) => ({ name: l.name, verb: l.verb, lines: p.tx[l.id] })).filter((x) => x.lines.length),
    schedule: p.schedule, pkg: level && (p.includes.length || p.price) ? { title: levelLabel(level, packages), price: p.price, value: p.value, items: p.includes, pay: p.pay } : null,
    shape: p.shape, am: p.am, pm: p.pm, skinTx: p.skinTx, map, skinLabel: skinPct.peak ? `skin ${skinPct.pct}%` : '', align: goodAlign(align) ? align : null,
  };
}
