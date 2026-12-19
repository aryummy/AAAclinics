// The LVL self-check: its questions, its wording and how a result is worked out.
// Nothing here has been validated as a test. It is a guide for a first visit. Sources and open questions: research/lvl-self-check-sources.md.
// Everything is plain data and pure functions (no page, no browser), so the scoring can be tested on its own: read(answers) gives the whole result.
import { layers, ligaments, zones, lifts } from './lvl.js';

export const levelNames = ['No clear sign', 'Early', 'Moderate', 'Marked'];
export const noLevel = 'Not enough to say';
// The three steps every check is answered on, then "not sure". Points: 0, 1, 2. "Not sure" has no points and is left out of the sum.
export const steps = ['Not at all', 'A little', 'Clearly'];
export const unsure = { label: 'Not sure', text: 'Or I cannot check this now.' };

export const setup = [
  ['A mirror you can hold', 'Your phone\u2019s front camera works too.'],
  ['Light from in front of you', 'A window is best. Light from above draws shadows that are not there.'],
  ['Hair back, face relaxed', 'Sit upright to begin.'],
  ['An older photo of yourself', 'Five to ten years old, if you have one.'],
];
export const caution = 'If you have had filler, threads or surgery on your face in the last month, leave out the fingertip checks and answer \u201cNot sure\u201d.';
export const care = 'Gently, with clean hands. Leave this one out if you have had filler, threads or surgery here in the last month.';
export const guide = 'This is a guide for your first visit. It is not a diagnosis, and it does not replace an assessment in person.';
export const safety = 'A sudden change, drooping on one side, pain, a new lump, or anything that worries you about your health is a question for a doctor, not for this page. If your face droops suddenly, call 911.';

// Three things about the person. None of them adds points. They change how the result is worded and how far it can be trusted.
export const about = [
  { id: 'focus', kind: 'one', q: 'What do you notice most?', options: [
    ['shape', 'Shape', 'Something sits lower, looks hollow or feels heavier.'],
    ['surface', 'Surface', 'Lines, texture, tone or dryness.'],
    ['both', 'Both', ''],
    ['none', 'Nothing yet', 'I would like to stay ahead of it.'],
  ] },
  { id: 'prior', kind: 'many', q: 'Have you had any of these on your face?', options: [
    ['filler', 'Filler or other volume treatment', ''],
    ['threads', 'Threads', ''],
    ['surgery', 'Facial surgery', ''],
    ['relax', 'Expression line injections in the last few months', ''],
    ['none', 'None of these', ''],
  ] },
  { id: 'weight', kind: 'one', q: 'Has your weight changed noticeably in the last two years?', options: [
    ['same', 'About the same', ''],
    ['lost', 'I lost weight', ''],
    ['gained', 'I gained weight', ''],
  ] },
];

// The nine checks, three for each layer, in the order they are asked (the LVL order). `opts` describes the three steps in the patient's words.
// `areas` are ids from data/lvl.js: ligament areas for a ligaments check, volume areas for a volume check, lift directions (by name) for a lift check.
export const checks = [
  { id: 's-jaw', layer: 'ligaments', name: 'Jawline', short: 'Jawline softening',
    q: 'Has the edge of your jaw started to soften beside the chin?',
    how: 'Sit upright and look straight into the mirror, then turn a little to each side. Follow the edge of the jaw from the ear to the chin.',
    opts: ['One clean line from ear to chin.', 'A slight softness beside the chin, or a faint line running down from the corner of the mouth.', 'A soft bulge breaks the line of the jaw, or a line runs from the corner of the mouth to the chin.'],
    areas: ['jawline', 'jaw-angle'] },
  { id: 's-down', layer: 'ligaments', name: 'Looking down', short: 'Falls forward looking down',
    q: 'Do your cheeks and jawline fall forward when you look down?',
    how: 'Hold the mirror flat at waist height and look down into it. Compare what you see with looking straight ahead.',
    opts: ['My face looks much the same.', 'Slightly fuller or heavier around the mouth and jaw.', 'The cheeks and jawline hang forward, and I look quite different.'],
    areas: ['middle', 'jawline'] },
  { id: 's-back', layer: 'ligaments', name: 'Lying back', short: 'Smooths out lying back',
    q: 'Do the folds beside your mouth and your jawline smooth out when you lie back?',
    how: 'Lie on your back, or lean right back in a chair, and hold the mirror above your face. Compare what you see with sitting upright.',
    opts: ['I look the same lying back as sitting up.', 'Slightly smoother.', 'The folds and the jawline look much smoother lying back.'],
    areas: ['mouth', 'jawline'] },
  { id: 'v-temple', layer: 'volume', name: 'Temples', short: 'Temples dip inward',
    q: 'Do your temples dip inward?',
    how: 'Look straight on. The temple is the area beside the outer end of each eyebrow, in front of the hairline.',
    opts: ['Flat or gently full.', 'A slight dip.', 'A hollow, and the edge of the bone beside the eye shows.'],
    areas: ['temple'] },
  { id: 'v-eye', layer: 'volume', name: 'Under the eyes', short: 'Hollow under the eyes',
    q: 'Is there a hollow under your eyes?',
    how: 'Face the light so that nothing casts a shadow. Look for a groove running from the inner corner of the eye toward the cheek. Dark colour and puffiness do not count.',
    opts: ['Smooth from the eyelid to the cheek.', 'A shallow groove.', 'A hollow I can see in any light.'],
    areas: ['under-eye'] },
  { id: 'v-cheek', layer: 'volume', name: 'Cheeks', short: 'Cheeks flatter than before',
    q: 'Are your cheeks flatter than they were?',
    how: 'Compare with your older photo if you have one. Look at the cheek below the eye, from beside the nose out toward the ear.',
    opts: ['As full as before.', 'Slightly flatter.', 'Flatter or thinner, and my face looks more drawn.'],
    areas: ['nose', 'side'] },
  { id: 'f-cheek', layer: 'lift', name: 'Lifting the cheek', short: 'Cheek lift softens the fold', touch: true,
    q: 'Does lifting your cheek soften the fold beside your mouth?',
    how: 'Rest a clean fingertip on the cheekbone, in front of the ear. Slide the skin gently up and back toward the top of the ear, about a centimetre. Watch the fold from the nose to the corner of the mouth.',
    opts: ['There is no fold, or nothing changes.', 'The fold softens slightly.', 'The fold softens, and the cheek sits where it used to.'],
    areas: ['Cheek'] },
  { id: 'f-jaw', layer: 'lift', name: 'Lifting the jawline', short: 'Lift tidies the jawline', touch: true,
    q: 'Does lifting in front of your ear tidy the jawline?',
    how: 'Rest a fingertip just in front of the earlobe. Slide the skin gently up and back, about a centimetre. Watch the edge of the jaw.',
    opts: ['The jawline is already clean, or nothing changes.', 'Slightly cleaner.', 'The jawline looks the way it used to.'],
    areas: ['Jawline'] },
  { id: 'f-brow', layer: 'lift', name: 'Lifting the brow', short: 'Brow lift opens the eye', touch: true,
    q: 'Does lifting the outer end of your eyebrow bring it back to where it was?',
    how: 'Rest a fingertip above the outer end of one eyebrow and lift it a few millimetres. Compare with your older photo if you have one. Do not press on the eye itself.',
    opts: ['The brow sits where it always did.', 'The eye looks slightly more open, more like before.', 'Lifted, the eye looks the way it used to. Without it, the outer lid looks heavy.'],
    areas: ['Brow'] },
];

// One sentence for each layer at each level, then the sentence for "not enough to say".
export const says = {
  ligaments: [
    'Your face changes little with gravity, and the jawline holds its line. Support looks to be doing its job.',
    'A first sign or two that support is easing: the face shifts a little with gravity, or the jawline has started to soften.',
    'Your answers point to support that has loosened: the face shifts with gravity, or the jawline has softened.',
    'Your answers point to support that has clearly loosened. Your face changes a lot with gravity, and the jawline shows it.',
    'You were not sure about most of these checks, so there is no reading here. Ask us to show you at your assessment.',
  ],
  volume: [
    'You found no hollows at the temples, under the eyes or in the cheeks. Where nothing is missing, nothing needs adding.',
    'Volume loss is showing in one or two places, not across the face.',
    'Hollows are showing in more than one place. Some volume looks to have gone.',
    'Clear hollows at the temples, under the eyes or in the cheeks. Volume looks to have gone in several places.',
    'You were not sure about most of these checks, so there is no reading here. An older photo helps. Bring one if you can.',
  ],
  lift: [
    'Lifting with a fingertip changes little. Nothing here suggests tissue has moved far from where it sat.',
    'Lifting helps in one or two places. Some tissue may have started to sit lower.',
    'Lifting puts things back in more than one place. That points to tissue that has moved, not gone.',
    'Lifting clearly puts things back where they were. That points to tissue that has dropped.',
    'You were not sure about most of these checks, so there is no reading here. Ask us to show you at your assessment.',
  ],
};

const byLayer = (id) => checks.filter((c) => c.layer === id);
const areaName = (layer, id) => (layer === 'ligaments' ? ligaments.find((x) => x[0] === id)?.[1] : layer === 'volume' ? zones.find((x) => x[0] === id)?.[1] : lifts.find((x) => x === id)) || id;
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);

// THE SCORING RULE
// Each check is answered 0 (not at all), 1 (a little), 2 (clearly) or "not sure". A layer has three checks, so up to 6 points.
// "Not sure" (and a check left blank) is left out. It never counts as 0.
//   Three checks answered: the points are added up.
//   Two answered: the missing check is given the average of the other two, and the total is rounded down (points x 1.5, rounded down).
//   One or none answered: the layer has no level ("Not enough to say").
// The total out of 6 gives the level:
//   0        level 0  No clear sign
//   1 or 2   level 1  Early
//   3 or 4   level 2  Moderate
//   5 or 6   level 3  Marked
export function levelOf(points) {
  const n = points.length; if (n < 2) return null;
  const total = Math.floor(points.reduce((a, b) => a + b, 0) * 3 / n);
  return total === 0 ? 0 : total <= 2 ? 1 : total <= 4 ? 2 : 3;
}

const clean = (a = {}) => {
  const signs = {}; for (const c of checks) { const v = a.signs?.[c.id]; signs[c.id] = v === 0 || v === 1 || v === 2 ? v : v === 'unsure' ? 'unsure' : null; }
  const prior = [...new Set((Array.isArray(a.prior) ? a.prior : []).filter((p) => ['filler', 'threads', 'surgery', 'relax'].includes(p)))];
  return { signs, prior, focus: ['shape', 'surface', 'both', 'none'].includes(a.focus) ? a.focus : null, weight: ['same', 'lost', 'gained'].includes(a.weight) ? a.weight : null };
};

// answers: { focus, prior: [], weight, signs: { 's-jaw': 0 | 1 | 2 | 'unsure', ... } }. Returns everything the result shows. Same answers, same result.
export function read(answers) {
  const a = clean(answers);
  const out = layers.map((l) => {
    const mine = byLayer(l.id), rows = mine.map((c) => ({ id: c.id, name: c.short, value: a.signs[c.id], label: typeof a.signs[c.id] === 'number' ? steps[a.signs[c.id]] : unsure.label }));
    const pts = mine.map((c) => a.signs[c.id]).filter((v) => typeof v === 'number'), level = levelOf(pts);
    const areaIds = [...new Set(mine.filter((c) => a.signs[c.id] > 0).flatMap((c) => c.areas))], areas = areaIds.map((id) => areaName(l.id, id));
    return { id: l.id, letter: l.letter, name: l.name, verb: l.verb, colour: l.colour, level, word: level === null ? noLevel : levelNames[level], points: pts.reduce((x, y) => x + y, 0), answered: pts.length, of: mine.length,
      basis: pts.length === mine.length ? '' : pts.length >= 2 ? `Based on ${pts.length} of ${mine.length} checks.` : '', says: says[l.id][level ?? 4], areas, areaIds, rows };
  });
  const [L, V, F] = out, lv = (x) => x.level ?? 0;
  const code = out.map((x) => `${x.letter}${x.level ?? '?'}`).join(' ');
  const flagged = out.filter((x) => lv(x) > 0), unknown = out.filter((x) => x.level === null);
  const clear = !flagged.length && !unknown.length, top = Math.max(...out.map(lv)), most = flagged.filter((x) => lv(x) === top);
  const first = L.level === null ? L : flagged[0] || null; // the LVL order: support, then volume, then position

  // Which layer the method would read first, and why. The reasons are the LVL page's own.
  let start;
  const more = (x) => (most.length === 1 && most[0] !== x ? `${most[0].name} shows more in your answers, but the order does not change. ` : '');
  if (clear) start = { title: 'Nothing here points to the three layers.', why: a.focus === 'surface' || a.focus === 'both' ? 'What you notice is on the surface. Skin sits alongside the three layers, and sometimes it is the whole answer. Skin and prevention are the conversation for your first visit.' : 'That is a good place to be. Skin and prevention are the conversation for your first visit.' };
  else if (unknown.length === 3) start = { title: 'There is not enough here for a reading.', why: 'You were not sure about most of the checks. That is fine. The assessment looks at all three layers with you.' };
  else if (L.level === null) start = { title: 'The method always starts with ligaments.', why: 'You were not sure about those checks, so support is the first thing to ask us to look at. If it has gone, anything added on top has less to rest on.' };
  else if (!first) start = { title: 'Nothing clear so far.', why: `What you could check shows no clear sign. ${list(unknown.map((x) => x.name))} ${unknown.length > 1 ? 'have' : 'has'} no reading yet, because you were not sure about those checks. We can do them with you.` };
  else if (first === L) start = { title: 'The method would start with ligaments.', why: `${more(L)}Support comes first. If it has gone, anything added on top has less to rest on.` };
  else if (first === V) start = { title: 'Support looks sound, so the method would start with volume.', why: `${more(V)}Only what has been lost is restored. Where nothing is missing, nothing is added.` };
  else start = { title: V.level === null ? 'Support looks sound and volume has no reading yet, so position is what shows.' : 'Support and volume look sound, so the method would go straight to position.', why: 'Tissue that has dropped needs moving. Filling it makes it bigger, not higher.' };

  // Lost, or moved? Lying back and lifting both change the face clearly, and hollows are showing too.
  const moved = lv(V) >= 2 && (a.signs['s-back'] === 2 || lv(F) >= 2);
  const notes = [];
  if (moved) notes.push('Some of what looks like lost volume may be tissue that now sits lower. Lying back or lifting changed your face clearly. An assessment tells the two apart.');
  if ((a.focus === 'surface' || a.focus === 'both') && !clear) notes.push('You also notice the surface of your skin. Skin sits alongside the three layers and is looked at separately.');
  if (a.weight === 'lost') notes.push('Losing weight takes volume from the face too. Your volume level may reflect that as much as age.');
  if (a.weight === 'gained') notes.push('Gaining weight can hide lost volume and add heaviness to the lower face, so these levels may shift if your weight does.');

  // What the person has had done changes how far the reading can be trusted.
  const had = { filler: 'filler', threads: 'threads', surgery: 'facial surgery', relax: 'expression line injections' };
  const why = [];
  if (a.prior.includes('filler')) why.push('Filler can hide a hollow, so volume may read lower than it is.');
  if (a.prior.includes('threads') || a.prior.includes('surgery')) why.push('Threads and surgery change where tissue sits, so support and lift may read lower than they are.');
  if (a.prior.includes('relax')) why.push('Expression line injections can change how the brow sits, so the brow check is less certain.');
  const prior = a.prior.length ? { title: `You have had ${list(a.prior.map((p) => had[p]))}, so this reading is less reliable.`, why } : null;
  const unsureCount = checks.filter((c) => typeof a.signs[c.id] !== 'number').length;

  // Two or three questions to ask, never a treatment. With volume and lift both showing, the lift question covers the pair.
  const ask = [];
  if (clear) ask.push('What should I do now to keep things as they are?', 'Is there anything you see that I have missed?', 'Is this structure, or is it skin?');
  else {
    ask.push('Which layer would you start with for me, and why?');
    if (moved) ask.push('Did I lose volume here, or did it move?');
    if (lv(L) > 0) ask.push(`Is the support still holding at the ${list(L.areas.map((s) => s.toLowerCase()))}?`);
    else if (L.level === null) ask.push('Is my support still doing its job?');
    if (lv(V) > 0 && !moved && !lv(F)) ask.push('Where has volume gone, and where is it still fine?');
    if (lv(F) > 0) ask.push('Does this need filling, or does it need moving?');
    if (ask.length < 3) ask.push('What happens if I do nothing for a year?');
  }

  const tell = [];
  if (prior) tell.push(`What you have had done, where and when. ${a.prior.includes('filler') ? 'The product name helps.' : 'Any detail helps.'}`);
  if (a.weight === 'lost' || a.weight === 'gained') tell.push(`That your weight has changed, and by roughly how much.`);
  tell.push('Bring the older photo you compared with, if you used one.');
  if (unsureCount) tell.push(`${unsureCount === 1 ? 'The check' : `The ${unsureCount} checks`} you were not sure about. We can do ${unsureCount === 1 ? 'it' : 'them'} with you.`);

  const said = `Ligaments: ${L.word.toLowerCase()}. Volume: ${V.word.toLowerCase()}. Lift: ${F.word.toLowerCase()}.`;
  return { layers: out, code, clear, first: first?.id || null, most: most.map((x) => x.id), start, notes, prior, ask: ask.slice(0, 3), tell, unsureCount, said, reliability: prior || unknown.length || out.some((x) => x.basis) ? 'lower' : 'usual' };
}

// The result as plain text, for copying. The same words as the page.
export function asText(answers, date = '') {
  const r = read(answers);
  return [`My LVL self-check${date ? `, ${date}` : ''}`, `LVL level: ${r.code}`, '', ...r.layers.flatMap((l) => [`${l.name} (${l.verb.toLowerCase()}): ${l.word}${l.basis ? ` ${l.basis}` : ''}`, ...l.rows.map((x) => `- ${x.name}: ${x.label}`), ...(l.areas.length ? [`- Where: ${l.areas.join(', ')}`] : []), '']),
    r.start.title, r.start.why, '', ...(r.prior ? [r.prior.title, ...r.prior.why, ''] : []), ...(r.notes.length ? [...r.notes, ''] : []), 'Questions to ask', ...r.ask.map((s) => `- ${s}`), '', 'To tell us', ...r.tell.map((s) => `- ${s}`), '', guide].join('\n');
}
