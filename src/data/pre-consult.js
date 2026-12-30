// THE QUICK PRE-CONSULT: a short LVL look, for an event or a first chat. The clinician grades three layers (ligaments, volume, lift), and it gives an
// estimated package and an estimate of syringes, vials and threads for the nurse, before the full LVL assessment. Plain data and pure functions:
// node tests/pre-consult.test.mjs
// Copied from the "Quick pre-consult" part of the clinic's LVL Assessment file (30 December 2026): its areas, its concerns, its guide, its sums and
// its cut-offs. The millilitres, the thread counts and the Sculptra course are the full assessment's (plan.js). Prices are never in this file: they
// come from the clinic's storage (plan_packages), which only staff can read.
// Nothing here has been validated. Every number is an estimate that the clinician changes before handing over.
import { FINDINGS, PACKAGES } from './app.js';
import { ML, MIDLINE, THREADS, volCourse, r1 } from './plan.js';

export const QUICK_LAYERS = FINDINGS.filter((l) => ['lig', 'vol', 'lift'].includes(l.id)); // no tension and no skin here
export const QUICK_IDS = QUICK_LAYERS.flatMap((l) => l.items.map((it) => it.id));
export const CONCERNS = ['Looks tired', 'Under-eye hollows', 'Flat or hollow cheeks', 'Temples', 'Nose-to-mouth folds', 'Jowls and jawline', 'Chin', 'Neck', 'Brow', 'Prevention'];
export const QUICK_NOTE = ['This is an estimate.', 'Treatments, amounts and price are confirmed or changed at the full LVL assessment.'];
export const QUICK_LIMITS = { name: 80, phone: 120, summary: 600, notes: 300, n: 40 };
// How to assess each layer, in the clinician's words.
export const GUIDE = {
  lig: {
    setup: 'Patient upright, face relaxed, neutral expression, light from above. Look from the front and at 45\u00b0, then ask for a smile.',
    test: 'Finger-lift test: place a fingertip on the ligament point and lift gently up and out. If the groove or fold below softens, the ligament has lost support. Compare lying down with sitting up: a groove that improves when lying down shows laxity.',
    grades: ['Smooth transitions, no groove at rest or on smiling.', 'Groove only on expression or in certain light.', 'Groove visible at rest; softens clearly with the finger lift.', 'Deep groove at rest, tissue overhangs, little change with the finger lift.'],
    items: [['Temporal ligament', 'Lateral brow heavy or dropping; tail of the brow below the orbital rim.'], ['Orbital retaining ligament', 'Lid-cheek junction visible; long tear trough or a V-shaped shadow under the eye.'], ['Zygomatic ligament', 'Groove across the midcheek, malar mound or festoons.'], ['Masseteric ligament', 'Cheek tissue bulging forward of the masseter; early jowl above the jaw.'], ['Mandibular ligament', 'Pre-jowl hollow; jowl separated from the chin; marionette shadow.']],
  },
  vol: {
    setup: 'Look at 45\u00b0 and in profile with light from above, so hollows show as shadows. Ask for a photo from 10 years ago if possible. Feel the orbital rim, cheekbone and chin for bone loss.',
    test: 'Ogee curve at 45\u00b0: one smooth convex curve from the lower eyelid over the cheek. Flattening or a dip shows volume loss.',
    grades: ['Full and convex, no shadow.', 'Slight flattening, seen at 45\u00b0 or in side light.', 'Clear hollow or shadow at rest from the front.', 'Deep hollow; bony edges show (orbital rim, cheekbone, temple).'],
    items: [['Temple', 'Concavity behind the lateral brow; temporal crest visible.'], ['Lateral cheek', 'Flat side of the face below the cheekbone at 45\u00b0.'], ['Medial cheek', 'Flat front cheek; deepens the nose-mouth fold from above.'], ['Tear trough', 'Hollow under the inner eye; dark shadow under overhead light.'], ['Pre-jowl sulcus', 'Dip in front of the jowl that breaks the jawline.'], ['Chin', 'Short or retruded chin; mentalis strain when the lips close.']],
  },
  lift: {
    setup: 'Patient upright, head level (Frankfort plane), neutral expression. Compare with lying down: descent improves when lying flat.',
    test: 'Manual lift test: place your fingers at the temple or in front of the ear and lift gently up and back. The more the brow, cheek or jowl improves, the more a lift (threads) will help.',
    grades: ['Tissue in its youthful position.', 'Slight descent, seen mainly in profile or on the manual lift test.', 'Descent visible at rest; corrects well with a gentle manual lift.', 'Heavy descent or overhang; little correction with a manual lift. Consider a surgical opinion.'],
    items: [['Brow', 'Lateral brow at or below the orbital rim; upper lid hooding.'], ['Midface', 'Cheek fullness has moved down; deep nose-mouth fold, flat upper cheek.'], ['Jawline', 'Jowl hangs below the jaw border; broken jawline from the front.'], ['Neck', 'Fullness or laxity under the chin; neck-jaw angle over about 120\u00b0; bands.']],
  },
};

const g = (grades, id) => { const v = Math.round(Number(grades?.[id])); return v >= 0 ? Math.min(3, v) : 0; };
const layer = (id) => QUICK_LAYERS.find((l) => l.id === id);
const RAD_AREAS = ['latcheek', 'prejowl', 'chin']; // Radiesse takes these once they add up to 2; HA takes the other areas
const rng = (a, b) => (a === b ? String(a) : `${a} to ${b}`);

// One layer: its share of the most it could score, its highest grade, the sum, and how many areas are moderate or more.
export function quickScore(grades, layerId) {
  const l = layer(layerId), v = l.items.map((it) => g(grades, it.id)), sum = v.reduce((a, b) => a + b, 0);
  return { pct: Math.round(sum / (l.items.length * 3) * 100), peak: Math.max(0, ...v), sum, mod: v.filter((x) => x >= 2).length };
}
// THE SUGGESTED PACKAGE, 0 to 4 (4 is Bespoke: a need without the ligament finding that every package starts from).
//   nothing graded 1 or more                            -> 0
//   lift has a 2 or more                                -> 3, or 4 when the ligaments are all 0
//   volume has a 2 or more, or is at 25% or more        -> 2, or 4 when the ligaments are all 0
//   otherwise                                           -> 1
export function quickLevel(grades) {
  const L = quickScore(grades, 'lig'), V = quickScore(grades, 'vol'), S = quickScore(grades, 'lift');
  if (!(L.peak || V.peak || S.peak)) return 0;
  if (S.peak >= 2) return L.peak ? 3 : 4;
  if (V.peak >= 2 || V.pct >= 25) return L.peak ? 2 : 4;
  return 1;
}
// Millilitres, low and high, for a layer's graded areas (both sides, the chin once). ids: only these areas.
function mL(grades, layerId, ids = null) {
  let lo = 0, hi = 0;
  for (const it of layer(layerId).items) { const v = g(grades, it.id), q = ML[it.id]?.[v - 1]; if (!v || !q || (ids && !ids.includes(it.id))) continue; const m = MIDLINE.has(it.id) ? 1 : 2; lo += q[0] * m; hi += q[1] * m; }
  return [lo, hi];
}
const syringes = (ml, size) => { if (!ml[1]) return null; const a = Math.max(1, Math.ceil(ml[0] / size - 0.15)); return [a, Math.max(a, Math.ceil(ml[1] / size - 0.15))]; };
// THE ESTIMATE, from the grades. ha, rad and scu are text ('2 to 3', or '0'); thr is Yes, Maybe or No; thra the areas for threads; threads the
// count per side; ligmL, volmL and radmL the millilitres behind the syringes; scuText the whole Sculptra course.
export function quickEstimate(grades) {
  const vs = quickScore(grades, 'vol'), radOn = RAD_AREAS.reduce((t, id) => t + g(grades, id), 0) >= 2;
  const haIds = layer('vol').items.map((it) => it.id).filter((id) => !radOn || !RAD_AREAS.includes(id));
  const ligmL = mL(grades, 'lig'), volmL = mL(grades, 'vol', haIds), radmL = radOn ? mL(grades, 'vol', RAD_AREAS) : [0, 0];
  const haS = syringes([ligmL[0] + volmL[0], ligmL[1] + volmL[1]], 1), radS = syringes(radmL, 1.5);
  const course = vs.peak >= 3 || vs.mod >= 3 ? volCourse(vs.sum) : null;
  const S = layer('lift'), areas = S.items.filter((it) => g(grades, it.id) >= 2); let tl = 0, th = 0;
  for (const it of S.items) { const v = g(grades, it.id), q = THREADS[it.id]?.[v - 1]; if (v && q) { tl += q[0]; th += q[1]; } }
  return {
    ligmL, volmL, radmL, ha: haS ? rng(...haS) : '0', rad: radS ? rng(...radS) : '0', scu: course ? course[0].replace(/ vials?$/, '') : '0', scuText: course ? course.filter(Boolean).join(' over ') : '',
    thr: areas.length ? 'Yes' : quickScore(grades, 'lift').peak ? 'Maybe' : 'No', thra: areas.map((it) => it.name.toLowerCase()).join(', '), threads: th ? `${rng(tl, th)} per side` : '',
  };
}
// What each layer shows under the package: its findings, most changed first, and the treatment lines the estimate gives.
export function quickFindings(grades) {
  const p = quickEstimate(grades), mls = (x) => `about ${r1(x[0])} to ${r1(x[1])} mL`;
  return QUICK_LAYERS.map((l) => {
    const found = l.items.filter((it) => g(grades, it.id) > 0).sort((a, b) => g(grades, b.id) - g(grades, a.id)).map((it) => ({ id: it.id, name: it.name, word: l.scale[g(grades, it.id)].toLowerCase() })), lines = [];
    if (found.length) {
      if (l.id === 'lig') lines.push(`High-G\u2032 HA filler at the anchor points, ${mls(p.ligmL)}`);
      if (l.id === 'vol') { if (p.volmL[1]) lines.push(`HA filler, ${mls(p.volmL)}`); if (p.radmL[1]) lines.push(`Radiesse for the lateral cheek, pre-jowl and chin, ${mls(p.radmL)}`); if (p.scuText) lines.push(`Sculptra, ${p.scuText}`); }
      if (l.id === 'lift') lines.push(p.thr === 'Yes' ? `Aptos thread lift: ${p.thra}${p.threads ? `, about ${p.threads}` : ''}, after the volume is in place` : 'Threads not needed now; recheck at the full assessment');
    }
    return { id: l.id, name: l.name, verb: l.verb, found, lines };
  });
}

// THE PACKAGE as the nurse reads it. packages: the clinic's rows (level, pkg, name, sessions, price, value, includes), or nothing when they did not load.
const money = (v) => { const n = parseFloat(String(v ?? '').replace(/[^0-9.]/g, '')); return Number.isNaN(n) ? null : n; };
export const dollars = (n) => `$${Math.round(n).toLocaleString('en-CA')}`;
// Gold Plus: prepay a package and receive 20% more in credit, offered from $5,000. { pre, credit } or null.
export function goldPlus(price) { const p = money(price); if (!p) return null; const pre = Math.round(p / 1.2 / 50) * 50; return pre >= 5000 ? { pre, credit: Math.round(pre * 1.2) } : null; }
// What a package includes, without the skin care, the skin sessions and the neurotoxin: this estimate is about the three layers only.
export const structural = (includes) => (Array.isArray(includes) ? includes : String(includes ?? '').split(';')).map((x) => String(x).trim()).filter((x) => x && !/skinceuticals|microneedl|\bPN\b|PDRN|booster|neurotoxin|toxin/i.test(x));
export function quickPackage(level, packages = []) {
  if (!level) return { level: 0, label: 'No package for now', title: 'No package for now', price: '', value: '', includes: [], sessions: '', gold: null };
  const row = (Array.isArray(packages) ? packages : []).find((x) => x && x.level === level) || {}, base = PACKAGES[level] || {}, pkg = row.pkg || base.pkg || '', price = typeof row.price === 'string' ? row.price.trim() : '';
  return { level, label: level === 4 ? 'LVL Bespoke' : `LVL ${level} \u00b7 ${pkg}`, title: `${pkg} \u00b7 ${row.name || base.name || ''}`, price, value: typeof row.value === 'string' ? row.value.trim() : '', includes: structural(row.includes), sessions: row.sessions || '', gold: goldPlus(price) };
}

// ONE PATIENT'S PRE-CONSULT, as it is copied, printed and kept in today's list. Nothing here is stored anywhere but the open page.
// n: the numbers the clinician typed over the estimate ({ ha, rad, scu, thr, thra }); level: the package chosen by hand, or null for the suggested one.
const cut = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export function quickRecord({ name = '', phone = '', age = '', concerns = [], grades = {}, level = null, n = {}, summary = '', notes = '', time = '', count = 0, packages = [] } = {}) {
  const est = quickEstimate(grades), lvl = [0, 1, 2, 3, 4].includes(level) ? level : quickLevel(grades), pk = quickPackage(lvl, packages), pick = (k) => (typeof n?.[k] === 'string' ? cut(n[k], QUICK_LIMITS.n) : est[k]);
  return {
    name: cut(name, QUICK_LIMITS.name) || `Patient ${count + 1}`, phone: cut(phone, QUICK_LIMITS.phone), age: cut(age, 20), concerns: CONCERNS.filter((c) => concerns.includes(c)),
    findings: quickFindings(grades).map((l) => `${l.name}: ${l.found.length ? l.found.map((f) => `${f.name} (${f.word})`).join(', ') : 'none'}`),
    lvl, pkg: pk.label, price: lvl ? pk.price || 'set at assessment' : '', value: pk.value, gold: pk.gold,
    est: { ha: pick('ha'), rad: pick('rad'), scu: pick('scu'), thr: ['Yes', 'Maybe', 'No'].includes(pick('thr')) ? pick('thr') : est.thr, thra: pick('thra') },
    summary: cut(summary, QUICK_LIMITS.summary), notes: cut(notes, QUICK_LIMITS.notes), time: cut(time, 20),
  };
}
export const estLine = (e) => `HA filler: ${e.ha || '0'} syringes \u00b7 Radiesse: ${e.rad || '0'} syringes \u00b7 Sculptra: ${e.scu || '0'} vials \u00b7 Thread lift: ${e.thr || 'No'}${e.thr !== 'No' && e.thra ? ` (${e.thra})` : ''}`;
const goldLine = (gp) => `Gold Plus option: prepay ${dollars(gp.pre)}, receive ${dollars(gp.credit)} credit`;
// The text that is copied for the nurse. date: 'YYYY-MM-DD'.
export function quickText(r, date = '') {
  const out = [`PRE-CONSULT ESTIMATE \u00b7 LVL \u00b7 ${[date, r.time].filter(Boolean).join(' ')}`, `Patient: ${r.name}${r.phone ? ` \u00b7 ${r.phone}` : ''}${r.age ? ` \u00b7 ${r.age}` : ''}`];
  if (r.concerns.length) out.push(`Concerns: ${r.concerns.join(', ')}`);
  out.push('', `ESTIMATE: ${estLine(r.est)}`, `Package: ${r.pkg}${r.price ? ` \u00b7 ${r.price}` : ''}${r.value ? ` (value ${r.value})` : ''}`);
  if (r.gold) out.push(goldLine(r.gold));
  if (r.summary) out.push(`Clinician's summary: ${r.summary}`);
  if (r.notes) out.push(`Notes: ${r.notes}`);
  out.push('', 'LVL findings:', ...r.findings.map((x) => `  - ${x}`), '', 'Estimate only: final plan and price are set at the full LVL assessment.', 'NURSE: book full LVL assessment \u00b7 Deposit/paid: ______ \u00b7 Assessment date: ______');
  return out.join('\n');
}
// The nurse sheet, as lines for the PDF: [{ t, size, bold, muted, indent, after }], one patient after another. rule: a line across the page.
export function quickSheet(list, title, date = '') {
  const out = [{ t: title, size: 22, bold: true, after: 0 }, { t: `LVL pre-consult estimate  \u00b7  AAA Clinics  \u00b7  ${date}`, size: 10, muted: true, after: 4 }, { rule: true }];
  list.forEach((r, i) => {
    if (i) out.push({ gap: 6, keep: 150 }, { rule: true });
    out.push({ t: [r.name, r.phone, r.age, r.time].filter(Boolean).join('   \u00b7   '), size: 12, bold: true, after: 3 });
    if (r.concerns.length) out.push({ t: `Concerns: ${r.concerns.join(', ')}`, size: 10, indent: 10, after: 4 });
    out.push({ t: `HA filler: ${r.est.ha || '0'} syringes     Radiesse: ${r.est.rad || '0'} syringes     Sculptra: ${r.est.scu || '0'} vials     Threads: ${r.est.thr || 'No'}${r.est.thr !== 'No' && r.est.thra ? ` (${r.est.thra})` : ''}`, size: 11.5, bold: true, indent: 10, after: 4 });
    out.push({ t: `${r.pkg}${r.price ? `   \u00b7   ${r.price}` : ''}${r.value ? `   (value ${r.value})` : ''}`, size: 11, indent: 10, after: 2 });
    if (r.gold) out.push({ t: goldLine(r.gold), size: 10, indent: 10 });
    if (r.summary) out.push({ t: `Clinician's summary: ${r.summary}`, size: 10.5, indent: 10, after: 3 });
    if (r.notes) out.push({ t: `Notes: ${r.notes}`, size: 10, indent: 10 });
    for (const x of r.findings) out.push({ t: x, size: 9, indent: 10, muted: true, after: 1 });
    out.push({ gap: 4 }, { t: 'Booked assessment: ______________     Deposit / paid: ______________     Nurse: __________', size: 10, indent: 10, muted: true });
  });
  return out;
}
export const SHEET_FOOT = 'Estimate only. Final plan, amounts and price are set at the full LVL assessment.';
