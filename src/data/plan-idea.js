// THE LIKELY PLAN a patient sees with their likely level: an idea of what each step usually involves, never a prescription.
// It follows the clinic's own rules (suggestTreatments in plan.js), on grades estimated from the answers (lvl-check.js), and says less than the
// clinic's plan on purpose: kinds of treatment, no product names, no amounts, no prices. Pure functions: node tests/lvl-check.test.mjs
import { FINDINGS } from './app.js';
import { VERSION, estimate } from './lvl-check.js';
import { suggestTreatments } from './plan.js';

export const IDEA_NOTE = 'This is an idea based on your own answers, not a prescription. The clinic decides the plan with you, in person.';
// How long each level usually takes, from the clinic's LVL Assessment file.
const OVER = { 1: 'Usually over 2 to 3 months', 2: 'Usually over 3 to 6 months', 3: 'Usually over 6 to 9 months' };
const DOES = { lig: 'Support at the points that hold the face up', vol: 'Give back what has been lost, and only that', ten: 'Firm the skin', lift: 'Move tissue back toward where it sat' };
const KIND = { ha_hg: 'Filler for support', caha_l: 'Collagen-building injections', ha_v: 'Filler for volume', plla: 'Collagen-building injections', rf: 'Microneedling', caha_d: 'Collagen-building injections', threads: 'Lifting threads' };
const AREA = { temple: 'temples', latcheek: 'sides of the face', medcheek: 'cheeks', tear: 'under the eyes', prejowl: 'beside the chin', chin: 'chin', t_under: 'under the eyes', t_cheek: 'cheeks', t_lower: 'around the mouth', t_neck: 'neck', brow: 'brows', midface: 'cheeks', jaw: 'jawline', neck: 'under the jaw' };
const list = (a) => { const s = a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`; return s ? s[0].toUpperCase() + s.slice(1) : ''; };

// null when there is nothing to show (an older check-in, no level, or level 0). Otherwise:
// { level, over, steps: [{ id, verb, does, where, kinds: [], maybe }], notes: [] }. maybe: outside this level, but it shows in the answers.
export function planIdea(rec) {
  if (rec?.answers?.v !== VERSION) return null;
  const { likely, grades } = estimate(rec.answers), flags = Array.isArray(rec.safety) ? rec.safety : [];
  if (!likely) return null;
  const tx = suggestTreatments(grades, likely), steps = []; // the flags are handled below, so a step that would wait is still named
  for (const l of FINDINGS) {
    const seen = l.items.filter((it) => grades[it.id] > 0).sort((a, b) => grades[b.id] - grades[a.id]);
    if (!seen.length || !tx[l.id]) continue;
    const kinds = [...new Set(tx[l.id].lines.map((x) => KIND[x.id]).filter(Boolean))];
    if (!kinds.length) continue; // an early sign the clinic's rules do not treat yet
    steps.push({ id: l.id, verb: l.verb, does: DOES[l.id], where: l.id === 'lig' ? '' : list(seen.slice(0, 3).map((it) => AREA[it.id])), kinds, maybe: tx[l.id].optional });
  }
  if (!steps.length) return null;
  const notes = [];
  if (flags.includes('preg')) notes.push('You told us you are pregnant or breastfeeding. Treatment like this usually waits, and the clinic will talk through timing with you.');
  else {
    if (flags.includes('iso') && steps.some((s) => s.id === 'lift')) notes.push('You told us about isotretinoin. Threads usually wait until 6 months after stopping it.');
    if (flags.some((f) => f !== 'iso') || (flags.includes('iso') && !notes.length)) notes.push('Some of your safety answers may change this plan. The clinic goes through them with you first.');
  }
  return { level: likely, over: OVER[likely], steps, notes };
}
