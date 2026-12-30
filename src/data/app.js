// The LVL app: its rules and its words. Plain data and pure functions, no page and no browser, so it is tested on its own: node tests/app.test.mjs
// Nothing here has been validated. The likely level is a guide from the patient's own answers; only the clinic's level is "confirmed".
// The clinic grading (FINDINGS, SAFETY, PACKAGES, suggestedLevel) is copied from the clinic's LVL Assessment file, without quantities or prices.
import { VERSION, checkIds, readNew } from './lvl-check.js';
import { clinics, hours, askDates } from './site.js';

// The six angles of the face scan, in the order they are taken (the clinic's own views, and looking down).
// turn: which way the head turns, and how far (0 to 1, 1 is a full profile), for the guide that takes each photo by itself. short: a thumbnail's label.
// The front camera shows a mirror, so turning to your own left moves your nose to the left of the screen and shows the camera your right cheek.
// pose: the guide shown before each photo: a clip and its still (whole addresses, so tools/app_assets.mjs finds them for the app; flip: turned round), what to do, and two short steps.
export const VIEWS = [
  { id: 'front', name: 'Front', short: 'Front', turn: 0, how: 'Look straight at the camera.',
    pose: { clip: '/img/guide/s-front.mp4', still: '/img/guide/s-front.webp', title: 'Look straight ahead', steps: ['Hold the phone at eye level', 'Fit your face inside the oval'] } },
  { id: 'left45', name: 'Left, half turn', short: 'Left 45\u00b0', turn: -0.5, how: 'Turn your head halfway to your left.',
    pose: { clip: '/img/guide/s-half.mp4', still: '/img/guide/s-half.webp', flip: true, title: 'Turn halfway to your left', steps: ['Keep the phone where it is', 'Turn only your head, chin level'] } },
  { id: 'left', name: 'Turned left', short: 'Left', turn: -1, how: 'Turn your head all the way to your left.',
    pose: { clip: '/img/guide/s-side.mp4', still: '/img/guide/s-side.webp', flip: true, title: 'Turn all the way to your left', steps: ['Keep the phone where it is', 'Look at the wall beside you'] } },
  { id: 'right45', name: 'Right, half turn', short: 'Right 45\u00b0', turn: 0.5, how: 'Turn your head halfway to your right.',
    pose: { clip: '/img/guide/s-half.mp4', still: '/img/guide/s-half.webp', title: 'Now halfway to your right', steps: ['Keep the phone where it is', 'Turn only your head, chin level'] } },
  { id: 'right', name: 'Turned right', short: 'Right', turn: 1, how: 'Turn your head all the way to your right.',
    pose: { clip: '/img/guide/s-side.mp4', still: '/img/guide/s-side.webp', title: 'Turn all the way to your right', steps: ['Keep the phone where it is', 'Look at the wall beside you'] } },
  { id: 'down', name: 'Looking down', short: 'Down', turn: 0, down: true, how: 'Lower the phone and look down at it.',
    pose: { clip: '/img/guide/s-down.mp4', still: '/img/guide/s-down.webp', title: 'Lower the phone, look down', steps: ['Hold it flat at your waist, screen up', 'Look down at it and hold still'] } },
];
const viewIds = VIEWS.map((v) => v.id);
// The age groups on the clinic's plan.
// The app's own privacy policy (pages/privacy/app.astro), linked from the app (Apple asks for one inside the app). It is on the website, on the clinic's own domain since
// 2026-12-23. Builds 4 to 7 link to the same pages on aaaclinics.vercel.app, so that address has to keep working.
export const PRIVACY_URL = 'https://www.aaaclinics.com/privacy/app/';
export const REFUNDS_URL = 'https://www.aaaclinics.com/refunds/';
export const AGES = ['Under 35', '35 to 44', '45 to 54', '55 to 64', '65 and over'];

// THE LIKELY LEVEL is worked out in lvl-check.js (estimate), from the patient's own answers.
// Patient wording, from the clinic's LVL Assessment file. LIKELY_WORDS[level] works for null and 0 to 3.
export const LIKELY_WORDS = {
  null: { title: 'Not enough to say yet', text: 'Some answers are missing. That is fine. The clinic goes through them with you.' },
  0: { title: 'Few signs of aging in your answers', text: 'Your answers show few changes right now. An assessment can still help you plan prevention and skin care.' },
  1: { title: 'Likely level 1', text: 'Your answers point mainly to early changes in the anchors of your face. LVL 1 supports the ligaments for a subtle, fresh result.' },
  2: { title: 'Likely level 2', text: 'Your answers suggest your anchors have weakened, some support underneath has been lost, and your skin has lost some tension. LVL 2 anchors, restores and tightens.' },
  3: { title: 'Likely level 3', text: 'Your answers suggest changes in all layers, including tissue that has moved down. LVL 3 works through every layer in stages, ending with repositioning for a natural lift.' },
};
// The package a level belongs to, for the patient's result: "LVL 3 \u00b7 Couture". No prices here: they are the clinic's (plan_packages, staff only).
export const levelName = (level) => (level === 0 ? 'LVL 0' : PACKAGES[level] ? `LVL ${level} \u00b7 ${PACKAGES[level].pkg}` : '');
export const LIKELY_NOTE = 'This is a likely level, worked out from your own answers. Only the clinic can confirm a level, in person.';

// THE CLINIC'S GRADING. Four layers, 19 findings, each graded 0 to 3 with the layer's own scale words.
export const FINDINGS = [
  { id: 'lig', name: 'Ligaments', verb: 'Anchor', sub: 'Support of the retaining ligaments that hold the face in place.', scale: ['Strong', 'Mild laxity', 'Moderate laxity', 'Marked laxity'], items: [
    { id: 'temporal', name: 'Temporal ligament', note: 'Lateral brow and temple support' },
    { id: 'orbital', name: 'Orbital retaining ligament', note: 'Lid-cheek junction' },
    { id: 'zygomatic', name: 'Zygomatic ligament', note: 'Cheek anchor' },
    { id: 'masseteric', name: 'Masseteric ligament', note: 'Lower cheek, early jowl' },
    { id: 'mandibular', name: 'Mandibular ligament', note: 'Pre-jowl anchor' },
  ] },
  { id: 'vol', name: 'Volume', verb: 'Restore', sub: 'Fat and bone support that has been lost underneath.', scale: ['No loss', 'Mild loss', 'Moderate loss', 'Marked loss'], items: [
    { id: 'temple', name: 'Temple', note: 'Hollowing' },
    { id: 'latcheek', name: 'Lateral cheek', note: 'Flattening' },
    { id: 'medcheek', name: 'Medial cheek', note: 'Midface deflation' },
    { id: 'tear', name: 'Tear trough', note: 'Under-eye hollow' },
    { id: 'prejowl', name: 'Pre-jowl sulcus', note: 'Notch beside the chin' },
    { id: 'chin', name: 'Chin', note: 'Projection and support' },
  ] },
  { id: 'ten', name: 'Tension', verb: 'Tighten', sub: 'First part of Lift: skin laxity and lost elasticity. Use the pinch test: slow snap-back means more laxity.', scale: ['Firm', 'Mild laxity', 'Moderate laxity', 'Marked laxity'], items: [
    { id: 't_under', name: 'Under-eye skin', note: 'Crepey, fine wrinkling' },
    { id: 't_cheek', name: 'Cheek skin', note: 'Crepey, loose when smiling' },
    { id: 't_lower', name: 'Lower face skin', note: 'Laxity around mouth and jaw' },
    { id: 't_neck', name: 'Neck skin', note: 'Loose, crepey neck skin' },
  ] },
  { id: 'lift', name: 'Lift', verb: 'Reposition', sub: 'Second part of Lift: tissue that has moved down.', scale: ['No descent', 'Mild descent', 'Moderate descent', 'Marked descent'], items: [
    { id: 'brow', name: 'Brow tail', note: 'Lateral brow descent' },
    { id: 'midface', name: 'Midface', note: 'Cheek descent, nasolabial fold' },
    { id: 'jaw', name: 'Jawline', note: 'Jowling, loss of contour' },
    { id: 'neck', name: 'Neck', note: 'Descent below the jaw' },
  ] },
];
// id, label for the clinic, the clinic's note.
export const SAFETY = [
  ['preg', 'Pregnant or breastfeeding', 'Defer injectables, threads and microneedling; no retinol'],
  ['thin', 'Blood thinners or bleeding problems', 'Bruising risk with filler and threads'],
  ['hsv', 'Cold sores (HSV)', 'Antiviral before needling near the mouth'],
  ['auto', 'Autoimmune disease or poor healing', 'Physician review first'],
  ['perm', 'Permanent filler in the face', 'Review before threads or more filler'],
  ['iso', 'Isotretinoin now or < 6 months', 'Defer threads; conservative microneedling'],
  ['keloid', 'Keloid or raised scars', 'Test spot; caution with threads and microneedling'],
  ['infect', 'Active infection or open skin', 'Defer treatment in that area'],
  ['recent', 'Filler or toxin in the last 2 weeks', 'Wait until 2 weeks have passed before treating that area'],
  ['melasma', 'Melasma suspected', 'No heat-heavy settings; gentle peels only'],
  ['none', 'None of the above', 'Screen completed, nothing found'],
];
// "None of the above" stands alone: ticking it clears the others, and ticking another clears it.
export const SAFETY_NONE = 'none';
// What a patient is asked, in the patient's words. No clinic note. Melasma is the clinic's to judge, and "None of these" is its own button.
// OURS, for the clinic to approve: the wording, and asking the patient about recent filler or toxin at all.
export const SAFETY_PATIENT = [
  ['preg', 'I am pregnant or breastfeeding'],
  ['thin', 'I take blood thinners, or I bleed or bruise easily'],
  ['hsv', 'I get cold sores'],
  ['auto', 'I have an autoimmune condition, or I heal slowly'],
  ['perm', 'I have permanent filler in my face'],
  ['iso', 'I take isotretinoin, or I stopped it less than 6 months ago'],
  ['keloid', 'I get keloids or raised scars'],
  ['infect', 'I have an infection or broken skin on my face now'],
  ['recent', 'I had filler or Botox in the last 2 weeks'],
];
const safetyIds = SAFETY_PATIENT.map((s) => s[0]); // what a check-in may carry
export const PACKAGES = {
  1: { pkg: 'Essence', name: 'Prevent and refresh' },
  2: { pkg: 'Signature', name: 'Restore and tighten' },
  3: { pkg: 'Couture', name: 'Rebuild, tighten and lift' },
  4: { pkg: 'Bespoke', name: 'Custom plan from the assessment' },
};

const grade = (grades, id) => { const v = Math.round(Number(grades?.[id])); return v >= 0 ? Math.min(3, v) : 0; };
// For each layer: sum of its grades, the highest grade, and the share of the most it could score (rounded per cent).
export function layerSummary(grades) {
  return FINDINGS.map((l) => { let sum = 0, peak = 0; for (const it of l.items) { const v = grade(grades, it.id); sum += v; if (v > peak) peak = v; } return { id: l.id, name: l.name, pct: Math.round(sum / (l.items.length * 3) * 100), peak, sum }; });
}
// THE SUGGESTED LEVEL, from the clinician's grades ({ [findingId]: 0..3 }). A layer is "flagged" when its highest grade is 2 or more, or its share is 25% or more.
//   nothing graded 1 or more                                             -> 0
//   ligaments all 0, and volume or tension flagged or lift at 2 or more  -> 4 (Bespoke)
//   lift has a 2 or more                                                 -> 3
//   volume or tension flagged                                            -> 2
//   otherwise                                                            -> 1
export function suggestedLevel(grades) {
  const s = Object.fromEntries(layerSummary(grades).map((x) => [x.id, x])), flagged = (x) => x.peak >= 2 || x.pct >= 25;
  if (!Object.values(s).some((x) => x.peak >= 1)) return 0;
  if (s.lig.peak === 0 && (flagged(s.vol) || flagged(s.ten) || s.lift.peak >= 2)) return 4;
  if (s.lift.peak >= 2) return 3;
  if (flagged(s.vol) || flagged(s.ten)) return 2;
  return 1;
}

// Start times for a 30-minute consultation at a clinic on a day ('YYYY-MM-DD'), inside the opening hours in site.js. The last one ends at closing.
// Empty when the clinic is closed that day, on a "please call" date, or when the clinic or the date is not a real one.
const realDate = (iso) => {
  const m = typeof iso === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null; if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? d : null;
};
const two = (n) => String(n).padStart(2, '0');
export function slotsFor(clinicId, isoDate) {
  const d = realDate(isoDate); if (!d || !clinics.some((c) => c.id === clinicId)) return [];
  const open = hours[d.getUTCDay()]; if (!open || askDates.includes(isoDate.slice(5))) return [];
  const out = []; for (let m = open[0] * 60; m + 30 <= open[1] * 60; m += 30) out.push(`${two(Math.floor(m / 60))}:${two(m % 60)}`);
  return out;
}

export const STATUSES = ['new', 'reviewed', 'booked'];
export const STATUS_WORDS = { new: 'New', reviewed: 'Reviewed', booked: 'Booked' };

// THE RECORD. Built from named fields only, so nothing unknown is ever copied in. Text is kept exactly as typed (trimmed and capped): pages show it with textContent.
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const pick = (list, known) => { const a = Array.isArray(list) ? list : []; return known.filter((id) => a.includes(id)); };
const newId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
const stamp = (now) => { const d = new Date(now ?? Date.now()); return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString(); };
export const LIMITS = { name: 80, email: 120, phone: 30, concern: 400, notes: 2000, by: 80 };
export function makeRecord({ contact, clinic, concern, answers, safety, photos, now, id, accountId } = {}) {
  const when = stamp(now), sign = (v) => ([0, 1, 2, 3, 'unsure'].includes(v) ? v : null);
  const clean = { v: VERSION, focus: null, prior: [], weight: null, signs: Object.fromEntries(checkIds.map((k) => [k, sign(answers?.signs?.[k])])) };
  if (['shape', 'surface', 'both', 'none'].includes(answers?.focus)) clean.focus = answers.focus;
  if (['same', 'lost', 'gained'].includes(answers?.weight)) clean.weight = answers.weight;
  clean.prior = pick(answers?.prior, ['filler', 'threads', 'surgery', 'relax']);
  if (AGES.includes(answers?.age)) clean.age = answers.age;
  const r = readNew(clean);
  return {
    v: 1, id: text(id, 64) || newId(), accountId: text(accountId, 64), created: when, updated: when, status: 'new', // accountId: whose it is
    contact: { name: text(contact?.name, LIMITS.name), email: text(contact?.email, LIMITS.email), phone: text(contact?.phone, LIMITS.phone) },
    clinic: clinics.some((c) => c.id === clinic) ? clinic : '', concern: text(concern, LIMITS.concern),
    answers: clean, likely: r.likely, code: r.code, safety: pick(safety, safetyIds), photos: pick(photos, viewIds),
    review: { grades: {}, flags: [], level: null, notes: '', by: '', share: false }, booking: null,
  };
}

// A name, and one way to reach the person. The checks are loose on purpose: they catch slips, they do not prove an address is real.
export function checkContact({ name, email, phone } = {}) {
  const n = text(name, 200), e = text(email, 200), p = text(phone, 200), errors = {};
  if (!n) errors.name = 'Please add your name.';
  if (!e && !p) errors.email = 'Please add an email or a phone number.';
  if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) errors.email = 'That email does not look right. Please check it.';
  if (p) { const digits = p.replace(/\D/g, ''); if (!/^[\d\s()+.\-]+$/.test(p) || digits.length < 7 || digits.length > 15) errors.phone = 'That phone number does not look right. Please check it.'; }
  return { ok: !Object.keys(errors).length, errors };
}

// ACCOUNTS. What a person fills in to sign up. scripts/app/store.js sends it; these are the rules the form checks first.
//   name     needed
//   email    needed, and it has to look like an email (it is what signs the person in)
//   phone    optional; checked when given
//   clinic   one of the clinics in site.js
//   consent  the one tick at sign-up; it has to be true
//   password its own check, checkPassword: 8 characters or more. It is sent to the sign-in service and never kept by the app.
// via: 'email' (the default) or 'phone', what the person signs in with. A phone account needs a Canadian or US mobile number (phoneKey) and no email.
export function checkAccount({ name, email, phone, clinic, consent, via = 'email' } = {}) {
  const { errors } = checkContact({ name, email: via === 'phone' ? '' : email, phone });
  if (via === 'phone') { delete errors.email; if (!text(phone, 200)) errors.phone = 'Please add your mobile number.'; else if (!phoneKey(phone)) errors.phone = 'Please use a Canadian or US mobile number, like 416 555 0100.'; }
  else if (!text(email, 200)) errors.email = 'Please add your email.';
  if (!clinics.some((c) => c.id === clinic)) errors.clinic = 'Please choose a clinic.';
  if (consent !== true) errors.consent = 'Please tick the box to go on.';
  return { ok: !Object.keys(errors).length, errors };
}
// Sign in with Apple lets a person hide their email: the account then gets an address like abc123@privaterelay.appleid.com, which Apple
// forwards to their real inbox, but only from senders the clinic has registered with Apple (Apple Developer: Sign in with Apple for Email Communication).
export const isPrivateEmail = (email) => /@privaterelay\.appleid\.com$/i.test(String(email ?? '').trim());
export const PRIVATE_EMAIL_NOTE = 'Hidden with Apple. Mail to it is forwarded to the patient.';
export const PASSWORD_MIN = 8;
// { password: what is wrong } or {}. The longest is 72 bytes: the sign-in service reads no further.
export function checkPassword(v) {
  if (typeof v !== 'string' || !v) return { password: 'Please choose a password.' };
  if ([...v].length < PASSWORD_MIN) return { password: `Use at least ${PASSWORD_MIN} characters.` };
  return new TextEncoder().encode(v).length > 72 ? { password: 'That password is too long. Please shorten it.' } : {};
}
// How a mobile number is sent when signing up or in: +1 and ten digits (Canada and the US share +1), or '' when it is not one.
// Codes go by text only to these numbers, so nobody can run up the clinic's text bill with numbers abroad.
export function phoneKey(v) {
  let d = String(v ?? '').trim();
  if (!/^\+?[\d\s().-]{10,20}$/.test(d)) return '';
  d = d.replace(/\D/g, ''); if (d.length === 11 && d[0] === '1') d = d.slice(1);
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(d) ? `+1${d}` : '';
}
// What the sign-in box holds: a mobile number (only digits and + ( ) . - and spaces, with ten or more digits) or else an email.
export const looksLikePhone = (v) => /^\+?[\d\s().-]+$/.test(String(v ?? '').trim()) && String(v).replace(/\D/g, '').length >= 10;
// "+14165550100" as "416 555 0100", for showing.
export const phoneText = (v) => { const k = phoneKey(v); return k ? `${k.slice(2, 5)} ${k.slice(5, 8)} ${k.slice(8)}` : String(v ?? ''); };
// How an email is sent when signing up or in: without spaces around it, and without regard to capitals.
export const emailKey = (email) => (typeof email === 'string' ? email.trim().toLowerCase().slice(0, LIMITS.email) : '');
// "Hello, <first name>" and the letters on the avatar. Both give '' for no name.
export const firstName = (name) => text(name, LIMITS.name).split(/\s+/)[0] || '';
export function initials(name) {
  const words = text(name, LIMITS.name).split(/\s+/).filter(Boolean).map((w) => [...w][0]).filter((ch) => /\p{L}|\p{N}/u.test(ch));
  if (!words.length) return '';
  return (words.length === 1 ? words[0] : words[0] + words.at(-1)).toUpperCase();
}
