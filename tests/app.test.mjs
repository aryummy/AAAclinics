// The rules test for the LVL app. Run: node tests/app.test.mjs  (it stops on the first wrong case)
import { existsSync, readFileSync } from 'node:fs';
import { arrows } from '../src/data/intro-art.js';
import { heads, CSS, keyframesIn, restIn } from '../tools/intro_heads.mjs';
import assert from 'node:assert/strict';
import { checks } from '../src/data/lvl-check.js';
import { clinics } from '../src/data/site.js';
import { VIEWS, LIKELY_WORDS, FINDINGS, SAFETY, SAFETY_PATIENT, PACKAGES, suggestedLevel, layerSummary, slotsFor, STATUSES, makeRecord, checkContact, checkAccount, checkPassword, PASSWORD_MIN, emailKey, firstName, initials, isPrivateEmail, PRIVATE_EMAIL_NOTE } from '../src/data/app.js';

const ids = checks.map((c) => c.id);
const answers = (str) => ({ signs: Object.fromEntries(ids.map((id, i) => [id, str[i] === 'x' ? 'unsure' : +str[i]])), prior: [], focus: 'shape', weight: 'same' });

// VIEWS
assert.deepEqual(VIEWS.map((v) => v.id), ['front', 'left45', 'left', 'right45', 'right', 'down']);
for (const v of VIEWS) assert.ok(v.name && v.how, `view ${v.id} has a name and a how`);
for (const v of VIEWS) { assert.ok(v.pose.title && v.pose.steps.length === 2, `view ${v.id} has a guide with two steps`); for (const x of [v.pose.clip, v.pose.still]) assert.ok(existsSync(new URL(`../public${x}`, import.meta.url)), `${x} is there`); }
for (const v of VIEWS) if (v.turn) assert.equal(!!v.pose.flip, v.turn < 0, `${v.id}: the clip turns the way the person does in a mirror`);

// The likely level's words (its rule is tested in lvl-check.test.mjs)
for (const k of ['null', '0', '1', '2', '3']) { const w = LIKELY_WORDS[k]; assert.ok(w && w.title && w.text, `words for ${k}`); assert.doesNotMatch(`${w.title} ${w.text}`, /diagnos|Akef|\u2014/i); }
assert.equal(LIKELY_WORDS[null], LIKELY_WORDS.null); assert.equal(LIKELY_WORDS[2], LIKELY_WORDS['2']);

// FINDINGS, SAFETY, PACKAGES: the clinic's grading, with no quantities and no prices
assert.deepEqual(FINDINGS.map((l) => l.id), ['lig', 'vol', 'ten', 'lift']);
assert.deepEqual(FINDINGS.map((l) => l.items.length), [5, 6, 4, 4]);
const itemIds = FINDINGS.flatMap((l) => l.items.map((i) => i.id)); assert.equal(new Set(itemIds).size, 19);
for (const l of FINDINGS) { assert.ok(l.name && l.verb && l.sub); assert.equal(l.scale.length, 4); for (const it of l.items) { assert.deepEqual(Object.keys(it).sort(), ['id', 'name', 'note']); } }
assert.equal(SAFETY.length, 11); for (const s of SAFETY) assert.equal(s.length, 3);
assert.deepEqual(SAFETY.slice(8).map((s) => s[0]), ['recent', 'melasma', 'none'], 'added by the clinic on 2026-12-30');
assert.deepEqual(SAFETY_PATIENT.map((s) => s[0]), SAFETY.map((s) => s[0]).filter((id) => id !== 'melasma' && id !== 'none'), 'the patient is not asked to judge melasma'); for (const s of SAFETY_PATIENT) assert.equal(s.length, 2);
assert.deepEqual(Object.keys(PACKAGES), ['1', '2', '3', '4']); assert.equal(PACKAGES[1].pkg, 'Essence'); assert.equal(PACKAGES[4].pkg, 'Bespoke');
assert.doesNotMatch(JSON.stringify([PACKAGES, FINDINGS, SAFETY_PATIENT]), /\$|price|\bml\b/i);

// suggestedLevel: the same rule as the assessment file
assert.equal(suggestedLevel({}), 0, 'no grades');
assert.equal(suggestedLevel(undefined), 0);
assert.equal(suggestedLevel({ temporal: 1 }), 1, 'one ligament grade 1');
assert.equal(suggestedLevel({ temporal: 1, temple: 2 }), 2, 'volume flagged by peak, ligaments 1');
assert.equal(suggestedLevel({ temporal: 1, temple: 1, latcheek: 1, medcheek: 1, tear: 1, prejowl: 1 }), 2, 'volume flagged by share (28%)');
assert.equal(suggestedLevel({ temporal: 1, temple: 1, latcheek: 1, medcheek: 1, tear: 1 }), 1, 'volume at 22% is not flagged');
assert.equal(suggestedLevel({ temporal: 1, t_cheek: 2 }), 2, 'tension flagged, ligaments 1');
assert.equal(suggestedLevel({ temporal: 1, jaw: 2 }), 3, 'lift peak 2, ligaments 1');
assert.equal(suggestedLevel({ temporal: 1, jaw: 1 }), 1, 'lift peak 1 only');
assert.equal(suggestedLevel({ temple: 2 }), 4, 'ligaments 0, volume flagged');
assert.equal(suggestedLevel({ jaw: 3 }), 4, 'ligaments 0, lift moderate');
assert.equal(suggestedLevel({ temple: 1 }), 1, 'ligaments 0, volume not flagged');
assert.equal(suggestedLevel({ temporal: 9, bogus: 3, temple: 'x', jaw: -2 }), 1, 'grades are clamped to 0..3 and unknown ids ignored');
const sum = layerSummary({ temporal: 1, zygomatic: 3, temple: 2 });
assert.deepEqual(sum.map((s) => s.id), ['lig', 'vol', 'ten', 'lift']);
assert.deepEqual(sum[0], { id: 'lig', name: 'Ligaments', pct: 27, peak: 3, sum: 4 });
assert.deepEqual(sum[1], { id: 'vol', name: 'Volume', pct: 11, peak: 2, sum: 2 });
assert.deepEqual(sum[2], { id: 'ten', name: 'Tension', pct: 0, peak: 0, sum: 0 });

// slotsFor
const wed = slotsFor('toronto', '2027-01-06'); // a Wednesday
assert.equal(wed[0], '12:00'); assert.equal(wed.at(-1), '17:30'); assert.equal(wed.length, 12);
const sat = slotsFor('vancouver', '2027-01-09'); assert.equal(sat[0], '10:00'); assert.equal(sat.at(-1), '16:30'); assert.equal(sat.length, 14);
assert.deepEqual(slotsFor('toronto', '2027-01-04'), [], 'Monday is closed');
assert.deepEqual(slotsFor('toronto', '2026-12-25'), [], 'a please-call date');
assert.deepEqual(slotsFor('toronto', '2027-07-01'), []);
assert.deepEqual(slotsFor('nowhere', '2027-01-06'), [], 'unknown clinic');
for (const bad of ['', 'tomorrow', '2027-13-01', '2027-02-30', '2027-1-6', null, undefined, 20270106, '2027-01-06T12:00']) assert.deepEqual(slotsFor('toronto', bad), [], `bad date ${bad}`);
assert.deepEqual(slotsFor(undefined, undefined), []);

// makeRecord
assert.deepEqual(STATUSES, ['new', 'reviewed', 'booked']);
const evil = '<img src=x onerror=alert(1)>';
const rec = makeRecord({ contact: { name: `  ${evil}  `, email: ' A@B.co ', phone: ' 416 555 0100 ', admin: true }, clinic: 'toronto', concern: `  ${'c'.repeat(500)}  `,
  answers: { ...answers('110021101'), extra: 'no', signs: { ...answers('110021101').signs, nope: 2 } }, safety: ['hsv', 'bogus', 'hsv', 'preg'], photos: ['down', 'front', 'selfie', 'front'], now: Date.UTC(2026, 11, 19, 15), id: 'abc', status: 'booked', sample: true, review: { level: 3 }, booking: { x: 1 }, extra: 1 });
assert.deepEqual(Object.keys(rec), ['v', 'id', 'accountId', 'created', 'updated', 'status', 'contact', 'clinic', 'concern', 'answers', 'likely', 'code', 'safety', 'photos', 'review', 'booking']);
assert.equal(rec.v, 1); assert.equal(rec.id, 'abc'); assert.equal(rec.created, '2026-12-19T15:00:00.000Z'); assert.equal(rec.updated, rec.created);
assert.equal(rec.status, 'new'); assert.equal(rec.booking, null);
assert.deepEqual(rec.review, { grades: {}, flags: [], level: null, notes: '', by: '', share: false });
assert.deepEqual(rec.contact, { name: evil, email: 'A@B.co', phone: '416 555 0100' }, 'trimmed, unknown keys dropped, markup kept as plain data');
assert.equal(rec.concern.length, 400); assert.equal(rec.clinic, 'toronto');
assert.deepEqual(Object.keys(rec.answers), ['v', 'focus', 'prior', 'weight', 'signs']); assert.deepEqual(Object.keys(rec.answers.signs), ids);
assert.equal(rec.answers.v, 2); assert.match(rec.code, /^L\d V\d T\d F\d$/); assert.ok(JSON.stringify(rec.answers).length < 4000, 'the database takes 4000 bytes');
assert.deepEqual(rec.safety, ['preg', 'hsv'], 'known flags only, once each, in the list order'); assert.deepEqual(rec.photos, ['front', 'down']);
assert.equal(makeRecord({ contact: { name: 'n'.repeat(200) } }).contact.name.length, 80);
assert.equal(rec.accountId, '', 'no account given'); assert.equal(makeRecord({ accountId: ' acc-1 ' }).accountId, 'acc-1'); assert.equal(makeRecord({ accountId: 7 }).accountId, ''); assert.equal(makeRecord({ accountId: 'a'.repeat(99) }).accountId.length, 64);
const bare = makeRecord(); assert.equal(bare.clinic, ''); assert.equal(bare.code, 'L? V? T? F?'); assert.equal(bare.likely, null); assert.ok(bare.id.length >= 8); assert.notEqual(bare.id, makeRecord().id); assert.ok(!Number.isNaN(Date.parse(bare.created)));
assert.equal(makeRecord({ clinic: 'mars' }).clinic, ''); assert.equal(makeRecord({ contact: { name: 5, email: null } }).contact.name, '');
assert.equal(JSON.parse(JSON.stringify(rec)).contact.name, evil);

// checkContact
assert.deepEqual(checkContact({ name: 'Sam Lee', email: 'sam@example.com', phone: '' }), { ok: true, errors: {} });
assert.equal(checkContact({ name: 'Sam Lee', email: '', phone: '(416) 555-0100' }).ok, true);
assert.equal(checkContact({ name: 'Sam Lee', phone: '+1 604 555 0100' }).ok, true);
let c = checkContact({ name: '  ', email: 'sam@example.com' }); assert.equal(c.ok, false); assert.ok(c.errors.name); assert.equal(c.errors.email, undefined);
c = checkContact({ name: 'Sam', email: '', phone: '' }); assert.equal(c.ok, false); assert.ok(c.errors.email); assert.equal(c.errors.name, undefined);
c = checkContact({ name: 'Sam', email: 'sam@', phone: '' }); assert.equal(c.ok, false); assert.ok(c.errors.email);
c = checkContact({ name: 'Sam', email: 'sam@example.com', phone: '12' }); assert.equal(c.ok, false); assert.ok(c.errors.phone);
c = checkContact({ name: 'Sam', email: 'sam example.com', phone: '416 555 0100' }); assert.equal(c.ok, false); assert.ok(c.errors.email);
c = checkContact({ name: 'Sam', email: '', phone: 'call me' }); assert.equal(c.ok, false); assert.ok(c.errors.phone);
assert.equal(checkContact().ok, false); assert.equal(checkContact({ name: evil, email: 'a@b.co' }).ok, true, 'odd characters in a name are allowed; they are shown as text');
for (const m of Object.values(checkContact({}).errors)) assert.equal(typeof m, 'string');

// checkAccount: a name, an email, a clinic and the consent tick. A phone is optional. The password has its own check.
const good = { name: 'Sam Lee', email: 'sam@example.com', phone: '', clinic: 'toronto', consent: true };
assert.deepEqual(checkAccount(good), { ok: true, errors: {} });
assert.equal(checkAccount({ ...good, phone: '(416) 555-0100', clinic: 'vancouver' }).ok, true);
let k = checkAccount(); assert.equal(k.ok, false); assert.deepEqual(Object.keys(k.errors).sort(), ['clinic', 'consent', 'email', 'name']);
k = checkAccount({ ...good, name: '  ' }); assert.equal(k.ok, false); assert.deepEqual(Object.keys(k.errors), ['name']);
k = checkAccount({ ...good, email: '', phone: '416 555 0100' }); assert.equal(k.ok, false); assert.deepEqual(Object.keys(k.errors), ['email'], 'a phone does not stand in for the email');
k = checkAccount({ ...good, email: 'sam@' }); assert.equal(k.ok, false); assert.ok(k.errors.email);
k = checkAccount({ ...good, phone: '12' }); assert.equal(k.ok, false); assert.deepEqual(Object.keys(k.errors), ['phone']);
k = checkAccount({ ...good, clinic: 'mars' }); assert.equal(k.ok, false); assert.deepEqual(Object.keys(k.errors), ['clinic']);
for (const no of [false, undefined, 'yes', 1, 'true']) { k = checkAccount({ ...good, consent: no }); assert.equal(k.ok, false, `consent ${no}`); assert.deepEqual(Object.keys(k.errors), ['consent']); }
for (const m of Object.values(checkAccount({}).errors)) { assert.equal(typeof m, 'string'); assert.doesNotMatch(m, /password|\u2014/i); }

// isPrivateEmail: only Apple's relay addresses (Hide My Email), in any case and with stray spaces; an Apple relay address is still a valid email.
for (const yes of ['x7k2p9q4mz@privaterelay.appleid.com', ' AbC@PrivateRelay.AppleID.com ']) assert.equal(isPrivateEmail(yes), true, yes);
for (const no of ['sam@example.com', 'sam@appleid.com', 'privaterelay.appleid.com@example.com', 'sam@privaterelay.appleid.com.evil.test', '', null, undefined]) assert.equal(isPrivateEmail(no), false, String(no));
assert.equal(checkAccount({ ...good, email: 'x7k2p9q4mz@privaterelay.appleid.com' }).ok, true);
assert.equal(typeof PRIVATE_EMAIL_NOTE, 'string'); assert.doesNotMatch(PRIVATE_EMAIL_NOTE, /\u2014/);
assert.equal(checkAccount({ ...good, name: evil }).ok, true, 'odd characters in a name are allowed; they are shown as text');

// checkPassword: 8 characters or more, counted as people see them, and no more bytes than the sign-in service reads
assert.equal(PASSWORD_MIN, 8); for (const no of ['', null, undefined, 12345678, 'short 7', '\u{1F600}'.repeat(7), 'x'.repeat(73)]) assert.ok(checkPassword(no).password, `password ${String(no).slice(0, 12)}`);
for (const yes of ['eight ch', ' spaces are kept ', 'x'.repeat(72)]) assert.deepEqual(checkPassword(yes), {});

// emailKey, firstName, initials
assert.equal(emailKey('  Sam@Example.COM '), 'sam@example.com'); assert.equal(emailKey(null), ''); assert.equal(emailKey(5), '');
assert.equal(firstName('  Sam   Lee '), 'Sam'); assert.equal(firstName('Cher'), 'Cher'); assert.equal(firstName(''), ''); assert.equal(firstName(undefined), '');
assert.equal(initials('Sam Lee'), 'SL'); assert.equal(initials('sam van der lee'), 'SL'); assert.equal(initials('Cher'), 'C'); assert.equal(initials('  '), ''); assert.equal(initials(null), ''); assert.equal(initials('\u00c9lodie Roy'), '\u00c9R'); assert.equal(initials('<b> Sam'), 'S');

// INTRO ART: the arrow heads on the Lift card ride along the drawn lines, so their keyframes must come from the same curves (node tools/intro_heads.mjs --write).
const artCss = readFileSync(CSS, 'utf8');
assert.equal(arrows.length, 3);
for (const h of heads()) { assert.equal(keyframesIn(artCss, h.name), h.keyframes, `${h.name}: keyframes are out of date`); assert.equal(restIn(artCss, h.name), h.rest, `${h.name}: resting place is out of date`); }
for (const layer of ['ligaments', 'volume', 'lift']) assert.ok(existsSync(new URL(`../public/img/model/intro-${layer}.webp`, import.meta.url)), `${layer}: photo is missing`);

console.log('app rules: all cases pass');

// The age group, and the package a level belongs to.
assert.equal(makeRecord({ answers: { age: '45 to 54' } }).answers.age, '45 to 54');
assert.equal(makeRecord({ answers: { age: '46' } }).answers.age, undefined, 'only the listed age groups');
{ const { levelName } = await import('../src/data/app.js'); assert.equal(levelName(3), 'LVL 3 \u00b7 Couture'); assert.equal(levelName(0), 'LVL 0'); assert.equal(levelName(null), ''); assert.equal(levelName(9), ''); }
console.log('age and level names: ok');
