// THE LIKELY PLAN a patient sees with their likely level: first the clinic's own treatments they would likely get, each named once, then the
// steps behind them. Never a prescription. The steps and the thresholds are the clinic's (suggestTreatments in plan.js), on areas read from the answers (lvl-check.js).
// Every treatment named is one the website sells (data/treatments.js, by slug). No prices. The prescription ones are never named.
// AMOUNTS: syringes, vials and threads are shown as an estimate, worked out from the answers by the clinic's Quick pre-consult rules
// (pre-consult.js). The clinic chose to show them (30 December 2026). They are confirmed or changed at the assessment, and the screen says so.
// Pure functions: node tests/lvl-check.test.mjs
import { FINDINGS } from './app.js';
import { VERSION, estimate } from './lvl-check.js';
import { suggestTreatments } from './plan.js';
import { quickEstimate } from './pre-consult.js';

export const IDEA_NOTE = 'This is an idea based on your own answers, not a prescription. The clinic decides the plan with you, in person.';
export const AMOUNT_NOTE = 'The amounts are an estimate. Treatments and amounts are confirmed or changed at your LVL assessment.';
const some = (n, one, many) => `About ${n} ${n === '1' ? one : many}`;
// How long each level usually takes, from the clinic's LVL Assessment file.
const OVER = { 1: 'Usually over 2 to 3 months', 2: 'Usually over 3 to 6 months', 3: 'Usually over 6 to 9 months' };
const DOES = { lig: 'Support at the points that hold the face up', vol: 'Give back what has been lost, and only that', ten: 'Firm the skin', lift: 'Move tissue back toward where it sat' };
// The clinic's plan line (TX in plan.js) -> the treatment on the website.
const SLUG = { ha_hg: 'dermal-fillers', caha_l: 'radiesse', ha_v: 'dermal-fillers', plla: 'sculptra', rf: 'microneedling', caha_d: 'radiesse', threads: 'aptos-threads' };
export const PLAN_SLUGS = [...new Set([...Object.values(SLUG), 'medical-skincare'])];
const AREA = { medcheek: 'cheeks', tear: 'under the eyes', t_cheek: 'cheeks', midface: 'cheeks', jaw: 'jawline' };
const list = (a) => { const s = a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`; return s ? s[0].toUpperCase() + s.slice(1) : ''; };

// null when there is nothing to show (an older check-in, no level, level 0, or no sign in the answers at all). Otherwise:
// { level, over, treatments: [{ slug, where, amount, steps: [{ id, verb }], maybe }], steps: [{ id, verb, does, areas, products: [slug], maybe }], notes: [] }.
// treatments: what the screen leads with, in the clinic's order. maybe: outside this level, but it shows in the answers.
// amount: '' or 'About 2 to 3 syringes', only on a treatment inside the level, and only where the estimate gives one.
export function planIdea(rec) {
  if (rec?.answers?.v !== VERSION) return null;
  const { likely, grades, surface } = estimate(rec.answers), flags = Array.isArray(rec.safety) ? rec.safety : [];
  if (!likely) return null;
  const tx = suggestTreatments(grades, likely), steps = []; // the flags are handled below, so a step that would wait is still named
  for (const l of FINDINGS) {
    const seen = l.items.filter((it) => grades[it.id] > 0).sort((a, b) => grades[b.id] - grades[a.id]);
    if (!seen.length || !tx[l.id]) continue;
    const products = [...new Set(tx[l.id].lines.map((x) => SLUG[x.id]).filter(Boolean))];
    if (!products.length && l.id === 'lift' && likely === 3) products.push(SLUG.threads); // level 3 always ends with repositioning
    if (!products.length) continue; // an early sign the clinic's rules do not treat yet
    steps.push({ id: l.id, verb: l.verb, does: DOES[l.id], areas: l.id === 'lig' ? [] : seen.map((it) => AREA[it.id]).filter(Boolean), products, maybe: tx[l.id].optional });
  }
  if (!steps.length) return null;
  // The file adds this when the skin's surface is graded 2 or 3.
  if (surface >= 2) steps.push({ id: 'skin', verb: 'Skin care', does: 'Care for the surface at home, matched at your assessment', areas: ['at home'], products: ['medical-skincare'], maybe: false });
  const notes = [];
  if (flags.includes('preg')) notes.push('You told us you are pregnant or breastfeeding. Treatment like this usually waits, and the clinic will talk through timing with you.');
  else {
    if (flags.includes('iso') && steps.some((s) => s.id === 'lift')) notes.push('You told us about isotretinoin. Threads usually wait until 6 months after stopping it.');
    if (flags.some((f) => f !== 'iso') || (flags.includes('iso') && !notes.length)) notes.push('Some of your safety answers may change this plan. The clinic goes through them with you first.');
  }
  const est = quickEstimate(grades), per = est.threads.replace(/ per side$/, '');
  const amount = {
    'dermal-fillers': est.ha !== '0' ? some(est.ha, 'syringe', 'syringes') : '', radiesse: est.rad !== '0' ? some(est.rad, 'syringe', 'syringes') : '',
    sculptra: est.scu !== '0' ? some(est.scu, 'vial', 'vials') : '', 'aptos-threads': est.thr === 'Yes' && per ? `${some(per, 'thread', 'threads')} per side` : '',
  };
  const treatments = [...new Set(steps.flatMap((s) => s.products))].map((slug) => {
    const of = steps.filter((s) => s.products.includes(slug));
    const maybe = of.every((s) => s.maybe);
    return { slug, where: list([...new Set(of.flatMap((s) => s.areas))]), amount: maybe ? '' : amount[slug] || '', steps: of.map(({ id, verb }) => ({ id, verb })), maybe };
  });
  return { level: likely, over: OVER[likely], treatments, steps, notes };
}
