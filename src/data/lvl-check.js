// THE APP'S LVL QUESTIONS, and how the likely level is worked out from them. Plain data and pure functions: node tests/lvl-check.test.mjs
// Two sources, both the clinic's LVL Assessment file:
//   its patient self-check (ten questions with points: `points` below, and the age group), and
//   its clinic grading (19 areas, 0 to 3, FINDINGS in app.js): every area a person can see for themselves has a question here (`grades`).
// The wording of the ten is the file's own. The other nine are written for the app, in the same four steps.
// Nothing here has been validated, and the clinic has not approved the parts marked OURS. The level is a guide; the clinic confirms it in person.
// The website's self-check (data/selfcheck.js, /lvl/self-check/) is a separate, older set of nine. Check-ins sent before this set still open:
// readAnswers() below tells the two apart by answers.v.
import { read, levelNames, noLevel } from './selfcheck.js';
import { FINDINGS, suggestedLevel } from './app.js'; // used inside functions only: app.js also imports this file

export const VERSION = 2;
export const unsureLabel = 'Not sure';
// The part of the face a question belongs to, in the order they are asked.
export const PARTS = { overall: 'Overall', vol: 'Volume', ten: 'Tension', lift: 'Lift', surface: 'Skin' };
// opts: the four answers, least to most (0 to 3). touch: a fingertip check, with the filler and threads caution.
export const checks = [
  { id: 'q-tired', part: 'overall', name: 'Looking tired', q: 'Do people tell you that you look tired, even when you\u2019re rested?', brief: 'Think of the last few months.', opts: ['Never', 'Sometimes', 'Often', 'Almost always'] },
  { id: 'q-temples', part: 'vol', name: 'Temples', q: 'Your temples look:', brief: 'Beside the outer end of each eyebrow.', how: 'Look straight on, in light that comes from in front of you. The temple is the area beside the outer end of each eyebrow, in front of the hairline.', opts: ['Flat or gently full', 'Slightly dipped', 'Clearly hollow', 'Deeply hollow, with the bone showing'] },
  { id: 'q-eyes', part: 'vol', name: 'Under the eyes', q: 'Under your eyes, you notice:', brief: 'Look for the shape. Dark colour and puffiness do not count.', how: 'Face a window so that nothing casts a shadow. Look for a groove running from the inner corner of the eye toward the cheek.', opts: ['Nothing in particular', 'A mild hollow', 'A clear hollow or shadow', 'A deep groove into the cheek'] },
  { id: 'q-cheeks', part: 'vol', name: 'Front of the cheeks', q: 'Compared with photos from 10 years ago, your cheeks look:', brief: 'The front of the cheek, below the eye.', how: 'Compare with an older photo if you have one. Look at the front of the cheek, below the eye and beside the nose.', opts: ['The same', 'Slightly flatter', 'Noticeably flatter', 'Hollow'] },
  { id: 'q-side', part: 'vol', name: 'Sides of the face', q: 'The sides of your face, in front of your ears, look:', brief: 'Turn your head halfway to each side.', how: 'Turn your head halfway to one side, then the other. Look below the cheekbone, between the cheek and the ear.', opts: ['Full or gently rounded', 'Slightly flatter than before', 'Noticeably flatter', 'Hollow'] },
  { id: 'q-notch', part: 'vol', name: 'Beside the chin', q: 'Beside your chin, along the jaw, there is:', brief: 'Follow the edge of your jaw toward the chin.', how: 'Look straight on, then turn a little to each side. Follow the edge of the jaw forward from the ear and look for a dip just before the chin.', opts: ['No dip', 'A slight dip', 'A clear dip', 'A deep notch'] },
  { id: 'q-chin', part: 'vol', name: 'Chin', q: 'Compared with photos from 10 years ago, your chin looks:', brief: 'Look from the front and from the side.', how: 'Compare with an older photo if you have one. A chin that has always been small counts as the same.', opts: ['The same', 'Slightly smaller or flatter', 'Noticeably smaller or flatter', 'Much smaller, or set back'] },
  { id: 'q-undereye', part: 'ten', name: 'Under-eye skin', q: 'The skin under your eyes is:', brief: 'The skin itself, not the hollow under it.', how: 'Face the light, first relaxed, then smiling. Crepey skin looks thin and finely crinkled, like tissue paper.', opts: ['Smooth', 'Finely lined when I smile', 'Finely lined or crepey at rest', 'Loose and crepey'] },
  { id: 'q-pinch', part: 'ten', name: 'Pinch test', touch: true, q: 'Gently pinch the skin on your cheek and let go. It springs back:', brief: 'This checks your skin\u2019s tension.', how: 'With clean fingers, lift a small fold of skin on the cheek for a second and let go. Watch how fast it goes flat.', opts: ['Straight away', 'After a moment', 'Slowly', 'It stays creased for a while'] },
  { id: 'q-skin', part: 'ten', name: 'Skin feel', q: 'Your skin feels:', brief: 'Your face as a whole.', opts: ['Firm and thick', 'A little thinner', 'Thin or crepey in places', 'Loose and crepey'] },
  { id: 'q-lower', part: 'ten', name: 'Lower face skin', q: 'The skin around your mouth and jaw is:', brief: 'Look with your face relaxed.', opts: ['Firm', 'A little loose', 'Loose in places', 'Clearly loose'] },
  { id: 'q-neckskin', part: 'ten', name: 'Neck skin', q: 'The skin on your neck is:', brief: 'Look straight ahead, chin level.', opts: ['Smooth and firm', 'A little loose or lined', 'Loose or crepey in places', 'Clearly loose and crepey'] },
  { id: 'q-brow', part: 'lift', name: 'Brows', q: 'Compared with older photos, the outer ends of your eyebrows sit:', brief: 'Relax your forehead first.', how: 'Close your eyes, let your forehead relax, then open them gently. Compare the outer end of each eyebrow with an older photo if you have one.', opts: ['Where they always did', 'Slightly lower', 'Lower, and the eyelid looks heavier', 'Much lower, resting on the eyelid'] },
  { id: 'q-lifttest', part: 'lift', name: 'Cheek lift test', touch: true, q: 'Gently lift your cheeks toward your ears. How much does your face change?', brief: 'Do this in a mirror.', how: 'Rest clean fingertips on your cheekbones and slide the skin gently up and back, about a centimetre. This shows how much of your concern comes from tissue that has moved down.', opts: ['Hardly at all', 'A little', 'Quite a lot', 'Dramatically'] },
  { id: 'q-folds', part: 'lift', name: 'Nose to mouth lines', q: 'The lines from your nose to the corners of your mouth are:', brief: 'Look with your face relaxed, then smile.', opts: ['Barely visible', 'Visible when I smile', 'Visible at rest', 'Deep'] },
  { id: 'q-jaw', part: 'lift', name: 'Jawline', q: 'Your jawline is:', brief: 'Sit upright and follow it from ear to chin.', how: 'Sit upright and look straight on, then turn a little to each side. Jowls are soft bulges that break the line of the jaw beside the chin.', opts: ['Sharp and defined', 'Slightly softer', 'Softer with early jowls', 'Clearly jowled'] },
  { id: 'q-neckline', part: 'lift', name: 'Under the jaw', q: 'From the side, the line from your chin to your neck is:', brief: 'Keep your chin level.', how: 'Look from the side with a second mirror, or take a photo. Keep your chin level: looking down changes this line.', opts: ['Clear and sharp', 'Slightly softer', 'Soft, with some fullness', 'Hard to see where the jaw ends'] },
  { id: 'q-surface', part: 'surface', name: 'Skin surface', q: 'The surface of your skin is:', brief: 'This shapes your skin care, not your level.', opts: ['Even and smooth', 'A little dull or uneven', 'Spots, redness or rough patches', 'Many spots, lines and dryness'] },
];
export const checkIds = checks.map((c) => c.id);

// SCORE ONE: THE FILE'S PATIENT SELF-CHECK. Points per answer, copied from the file. (Its tenth question, the skin's surface, gives no points to the level.)
const P = (lig, vol, ten, lift) => ({ lig, vol, ten, lift });
const AGE_POINTS = { 'Under 35': P(0, 0, 0, 0), '35 to 44': P(1, 0, 0, 0), '45 to 54': P(1, 1, 1, 1), '55 to 64': P(2, 1, 2, 2), '65 and over': P(2, 1, 2, 2) };
const POINTS = {
  'q-tired': [P(0, 0, 0, 0), P(1, 0, 0, 0), P(2, 1, 0, 0), P(3, 1, 0, 0)],
  'q-cheeks': [P(0, 0, 0, 0), P(0, 1, 0, 0), P(0, 2, 0, 0), P(0, 3, 0, 0)],
  'q-eyes': [P(0, 0, 0, 0), P(0, 1, 0, 0), P(1, 2, 0, 0), P(2, 3, 0, 0)],
  'q-lifttest': [P(0, 0, 0, 0), P(0, 0, 0, 1), P(0, 0, 0, 2), P(0, 0, 0, 3)],
  'q-jaw': [P(0, 0, 0, 0), P(1, 0, 0, 1), P(1, 0, 0, 2), P(2, 0, 0, 3)],
  'q-folds': [P(0, 0, 0, 0), P(1, 0, 0, 0), P(2, 0, 0, 1), P(2, 1, 0, 2)],
  'q-pinch': [P(0, 0, 0, 0), P(0, 0, 1, 0), P(0, 0, 2, 0), P(0, 0, 3, 0)],
  'q-skin': [P(0, 0, 0, 0), P(0, 0, 1, 0), P(0, 0, 2, 0), P(0, 0, 3, 0)],
};
const LAYERS = ['lig', 'vol', 'ten', 'lift'];
const isGrade = (v) => v === 0 || v === 1 || v === 2 || v === 3;
// { level: 1 to 3 (0 when nothing scored), pct: { lig, vol, ten, lift } }, or null when more than two of its questions have no answer.
// The file needs every answer. OURS: up to two may be "Not sure"; they are left out of the points and of the most the points could be.
export function selfScore(signs = {}, age = '') {
  const got = { lig: 0, vol: 0, ten: 0, lift: 0 }, most = { ...got }; let missing = 0;
  const add = (row, p) => { for (const k of LAYERS) { got[k] += p[k]; most[k] += Math.max(...row.map((o) => o[k])); } };
  if (AGE_POINTS[age]) add(Object.values(AGE_POINTS), AGE_POINTS[age]); else missing++;
  for (const [id, row] of Object.entries(POINTS)) { if (isGrade(signs[id])) add(row, row[signs[id]]); else missing++; }
  if (missing > 2) return null;
  const pct = Object.fromEntries(LAYERS.map((k) => [k, most[k] ? Math.round(got[k] / most[k] * 100) : 0]));
  const level = LAYERS.every((k) => pct[k] === 0) ? 0 : pct.lift >= 45 ? 3 : pct.vol >= 35 || pct.ten >= 35 ? 2 : 1;
  return { level, pct };
}

// SCORE TWO: THE CLINIC'S OWN RULE, on grades estimated from the answers. { [findingId]: 0 to 3 }; an area with no answer is left out.
// Twelve areas take their answer as it is. OURS, for the clinic to approve:
//   cheek skin       the pinch test, or how the skin feels when the pinch test has no answer
//   midface          the average (halves up) of the cheek lift test and the file's lift points for the nose to mouth lines: lifting changes most
//                    faces a little, so the test alone does not decide the level
//   five ligaments   nobody can see their own. Each is read from the sign nearest to it. Three use the ligament points the file gives that sign
//                    (under the eyes, nose to mouth lines, jawline); two use the same steps (brow, beside the chin).
const LIG_JAW = [0, 1, 1, 2];
export function gradesOf(signs = {}) {
  const v = (id) => (isGrade(signs[id]) ? signs[id] : null), via = (id, row) => (v(id) === null ? null : row[v(id)]);
  const both = [v('q-lifttest'), via('q-folds', [0, 0, 1, 2])].filter((x) => x !== null);
  const all = {
    temporal: via('q-brow', LIG_JAW), orbital: via('q-eyes', [0, 0, 1, 2]), zygomatic: via('q-folds', [0, 1, 2, 2]), masseteric: via('q-jaw', LIG_JAW), mandibular: via('q-notch', LIG_JAW),
    temple: v('q-temples'), latcheek: v('q-side'), medcheek: v('q-cheeks'), tear: v('q-eyes'), prejowl: v('q-notch'), chin: v('q-chin'),
    t_under: v('q-undereye'), t_cheek: v('q-pinch') ?? v('q-skin'), t_lower: v('q-lower'), t_neck: v('q-neckskin'),
    brow: v('q-brow'), midface: both.length ? Math.round(both.reduce((a, b) => a + b, 0) / both.length) : null, jaw: v('q-jaw'), neck: v('q-neckline'),
  };
  return Object.fromEntries(Object.entries(all).filter(([, x]) => x !== null));
}
// The clinic's rule calls it Bespoke (4) when no ligament is graded but something else shows. The ligament grades here are only read from other
// signs, so a missing one proves nothing: the same rule is then used as if support showed a first sign.
const ruleLevel = (grades) => { const n = suggestedLevel(grades); return n === 4 ? suggestedLevel({ ...grades, temporal: 1 }) : n; };

// THE LIKELY LEVEL: both scores together.
//   fewer than nine checks answered   -> none ("not enough to say")
//   nothing graded and no check shows anything -> 0 (age alone never makes a level)
//   both give the same level          -> that level
//   one apart                         -> the clinic's rule, shown as "between" the two
//   two apart (1 and 3)               -> 2, shown as between 1 and 3
// low and high: the two ends when the scores differ, otherwise both the level.
export function estimate(answers = {}) {
  const signs = answers?.signs || {}, grades = gradesOf(signs), known = checkIds.filter((id) => isGrade(signs[id]));
  const unsure = checks.length - known.length;
  if (known.length < checks.length / 2) return { likely: null, low: null, high: null, between: false, grades, unsure };
  if (!known.some((id) => id !== 'q-surface' && signs[id] > 0)) return { likely: 0, low: 0, high: 0, between: false, grades, unsure };
  const a = Math.max(1, ruleLevel(grades)), b = Math.max(1, selfScore(signs, answers?.age)?.level ?? a), low = Math.min(a, b), high = Math.max(a, b);
  return { likely: high - low === 2 ? 2 : a, low, high, between: low !== high, grades, unsure };
}

const LAYER_NAMES = { lig: ['ligaments', 'L'], vol: ['volume', 'V'], ten: ['ten', 'T'], lift: ['lift', 'F'] };
const rowOf = (c, signs) => ({ id: c.id, name: c.name, value: isGrade(signs[c.id]) ? signs[c.id] : signs[c.id] === 'unsure' ? 'unsure' : null, label: isGrade(signs[c.id]) ? c.opts[signs[c.id]] : signs[c.id] === 'unsure' ? unsureLabel : 'Not answered' });
// Everything a result shows, in the shape of the older read(): layers with id, name, level (the highest grade in the layer), word, areas and rows.
// Volume, tension and lift list their own questions. Ligaments list the estimated areas, because nobody was asked about them.
export function readNew(answers = {}) {
  const signs = answers?.signs || {}, e = estimate(answers);
  const layers = FINDINGS.map((l) => {
    const mine = l.items.filter((it) => it.id in e.grades), level = mine.length * 2 >= l.items.length ? Math.max(...mine.map((it) => e.grades[it.id])) : null;
    const rows = l.id === 'lig' ? l.items.map((it) => ({ id: it.id, name: it.name, value: e.grades[it.id] ?? 'unsure', label: it.id in e.grades ? l.scale[e.grades[it.id]] : unsureLabel })) : checks.filter((c) => c.part === l.id).map((c) => rowOf(c, signs));
    return { id: LAYER_NAMES[l.id][0], letter: LAYER_NAMES[l.id][1], name: l.name, verb: l.verb, level, word: level === null ? noLevel : levelNames[level], estimated: l.id === 'lig', rows };
  });
  return { v: VERSION, ...e, layers, code: layers.map((l) => `${l.letter}${l.level ?? '?'}`).join(' '), extra: checks.filter((c) => c.part === 'overall' || c.part === 'surface').map((c) => rowOf(c, signs)) };
}
// Any check-in's answers, new or old.
export const readAnswers = (answers) => (answers?.v === VERSION ? readNew(answers) : { v: 1, between: false, extra: [], ...read(answers) });
