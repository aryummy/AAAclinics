// THE APP'S LVL QUESTIONS, and how the likely level is worked out from them. Plain data and pure functions: node tests/lvl-check.test.mjs
// Everything here is the patient self-check in the clinic's LVL Assessment file: its ten questions in its order, its words, its points and its
// cut-offs. Nothing is added to it. The first of the ten is the age group (AGES in app.js); the other nine are `checks`.
// `look` is the app's own caption for the guide above a question (components/app/CheckGuide.astro). The file's own hints are used where it has one.
// Nothing here has been validated. The level is a guide; the clinic confirms it in person.
// The website's self-check (data/selfcheck.js, /lvl/self-check/) is a separate, older set of nine. Check-ins sent with it still open:
// readAnswers() below tells the two apart by answers.v.
import { read, levelNames, noLevel } from './selfcheck.js';
import { FINDINGS } from './app.js'; // used inside functions only: app.js also imports this file

export const VERSION = 2;
export const AGE_Q = 'How old are you?';
export const skipLabel = 'Skip this test'; // only the two fingertip tests can be left out
const skipped = 'Skipped';
// opts: the four answers, least to most (0 to 3). touch: a fingertip test, with the filler and threads caution. part: the layer it is listed under.
export const checks = [
  { id: 'q-tired', part: 'lig', name: 'Looking tired', q: 'Do people tell you that you look tired, even when you\u2019re rested?', look: 'Think of the last few months.', opts: ['Never', 'Sometimes', 'Often', 'Almost always'] },
  { id: 'q-cheeks', part: 'vol', name: 'Cheeks', q: 'Compared with photos from 10 years ago, your cheeks look:', look: 'Look at the front of each cheek, below the eye.', opts: ['The same', 'Slightly flatter', 'Noticeably flatter', 'Hollow'] },
  { id: 'q-eyes', part: 'vol', name: 'Under the eyes', q: 'Under your eyes, you notice:', look: 'Look from the inner corner of the eye toward the cheek.', opts: ['Nothing in particular', 'A mild hollow', 'A clear hollow or shadow', 'A deep groove into the cheek'] },
  { id: 'q-lifttest', part: 'lift', name: 'Cheek lift test', touch: true, q: 'Look in a mirror and gently lift your cheeks toward your ears. How much does your face change?', look: 'This shows how much of your concern comes from tissue that has moved down.', opts: ['Hardly at all', 'A little', 'Quite a lot', 'Dramatically'] },
  { id: 'q-jaw', part: 'lift', name: 'Jawline', q: 'Your jawline is:', look: 'Turn your head and follow the edge from ear to chin.', opts: ['Sharp and defined', 'Slightly softer', 'Softer with early jowls', 'Clearly jowled'] },
  { id: 'q-folds', part: 'lig', name: 'Nose to mouth lines', q: 'The lines from your nose to the corners of your mouth are:', look: 'Look with your face relaxed, then smile.', opts: ['Barely visible', 'Visible when I smile', 'Visible at rest', 'Deep'] },
  { id: 'q-pinch', part: 'ten', name: 'Pinch test', touch: true, q: 'Gently pinch the skin on your cheek and let go. It springs back:', look: 'This checks your skin\u2019s tension.', opts: ['Straight away', 'After a moment', 'Slowly', 'It stays creased for a while'] },
  { id: 'q-skin', part: 'ten', name: 'Skin feel', q: 'Your skin feels:', look: 'Think of your face as a whole.', opts: ['Firm and thick', 'A little thinner', 'Thin or crepey in places', 'Loose and crepey'] },
  { id: 'q-surface', part: 'surface', name: 'Skin surface', q: 'The surface of your skin is:', look: 'Look closely, in daylight.', opts: ['Even and smooth', 'A little dull or uneven', 'Spots, redness or rough patches', 'Many spots, lines and dryness'] },
];
export const checkIds = checks.map((c) => c.id);
export const total = checks.length + 1; // with the age question

// THE SCORE. Points per answer, copied from the file. (Its last question, the skin's surface, gives no points to the level.)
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
// { level: 0 to 3, pct: { lig, vol, ten, lift } }, or null when more than two of its questions have no answer.
// The file needs every answer. OURS: the two fingertip tests may be left out; they then count neither in the points nor in the most there could be.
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

// WHERE THE ANSWERS POINT, on the clinic's own list of areas (FINDINGS in app.js), for the likely plan only: { [findingId]: 0 to 3 }. It never sets
// the level. OURS, for the clinic to approve: cheek skin takes the higher of the two skin answers; the middle of the face is the average (halves
// up) of the cheek lift test and the file's lift points for the nose to mouth lines; the ligaments are read from the file's ligament points.
export function gradesOf(signs = {}) {
  const via = (id, row = [0, 1, 2, 3]) => (isGrade(signs[id]) ? row[signs[id]] : null), known = (...a) => a.filter((x) => x !== null);
  const skin = known(via('q-pinch'), via('q-skin')), mid = known(via('q-lifttest'), via('q-folds', [0, 0, 1, 2]));
  const all = {
    temporal: via('q-tired', [0, 1, 1, 1]), orbital: via('q-eyes', [0, 0, 1, 2]), zygomatic: via('q-folds', [0, 1, 2, 2]), masseteric: via('q-jaw', [0, 1, 1, 2]),
    medcheek: via('q-cheeks'), tear: via('q-eyes'), t_cheek: skin.length ? Math.max(...skin) : null,
    midface: mid.length ? Math.round(mid.reduce((a, b) => a + b, 0) / mid.length) : null, jaw: via('q-jaw'),
  };
  return Object.fromEntries(Object.entries(all).filter(([, x]) => x !== null));
}

// THE LIKELY LEVEL: the file's score and nothing else. likely is null when there is not enough to say.
export function estimate(answers = {}) {
  const signs = answers?.signs || {}, s = selfScore(signs, answers?.age);
  return { likely: s ? s.level : null, pct: s ? s.pct : null, grades: gradesOf(signs), surface: isGrade(signs['q-surface']) ? signs['q-surface'] : null };
}

const LAYER_NAMES = { lig: ['ligaments', 'L'], vol: ['volume', 'V'], ten: ['ten', 'T'], lift: ['lift', 'F'] };
const rowOf = (c, signs) => { const v = signs[c.id]; return { id: c.id, name: c.name, value: isGrade(v) ? v : v === 'unsure' ? 'unsure' : null, label: isGrade(v) ? c.opts[v] : v === 'unsure' ? skipped : 'Not answered' }; };
// Everything a result shows: four layers with id, name, pct (the file's own percentage), level (that percentage in thirds, 0 to 3, for the word) and
// the rows of answers listed under it. extra: the answers that belong to no layer.
export function readNew(answers = {}) {
  const signs = answers?.signs || {}, e = estimate(answers);
  const layers = FINDINGS.map((l) => {
    const pct = e.pct ? e.pct[l.id] : null, level = pct === null ? null : Math.ceil(pct / 34);
    return { id: LAYER_NAMES[l.id][0], letter: LAYER_NAMES[l.id][1], name: l.name, verb: l.verb, pct, level, word: level === null ? noLevel : levelNames[level], rows: checks.filter((c) => c.part === l.id).map((c) => rowOf(c, signs)) };
  });
  return { v: VERSION, ...e, layers, code: layers.map((l) => `${l.letter}${l.level ?? '?'}`).join(' '), extra: checks.filter((c) => c.part === 'surface').map((c) => rowOf(c, signs)) };
}
// Any check-in's answers, new or old.
export const readAnswers = (answers) => (answers?.v === VERSION ? readNew(answers) : { v: 1, extra: [], ...read(answers) });
