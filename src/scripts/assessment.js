import { mountStage, layer } from './stage.js';

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const { concerns, names, clinics } = JSON.parse($('#c-data').textContent);
const form = $('#brief-form');
const titles = { l: 'Ligaments', v: 'Volume', i: 'Lift', skin: 'Skin' };
const vals = (n) => $$(`[name=${n}]:checked`).map((i) => i.value);
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const extraAsk = { natural: 'What is the smallest change that would make a difference?', downtime: 'What will I look like the next day, and the next week?', budget: 'If I could only do one thing this year, what should it be?', lasting: 'How long does this usually last, and what happens after?', reversible: 'Can this be dissolved or undone if I do not like it?', event: 'How many weeks before my event should this be finished?' };
const bringBy = { none: [], inject: ['What was injected, where and when. The product name helps.'], threads: ['When the threads were placed, and which type if you know it.'], skin: ['Any laser, peel or microneedling in the last few months.'], surgery: ['What surgery you had and roughly when.'] };

let head = null, yaw = 0.55;
const render = () => {
  const picked = vals('c').map((id) => concerns.find((c) => c.id === id)), full = picked.length > 0;
  $$('[name=c]').forEach((i) => { i.setAttribute('aria-disabled', picked.length >= 3 && !i.checked); });
  $('#limit').textContent = !full ? 'Choose what you have noticed.' : picked.length >= 3 ? '3 of 3 chosen. Your brief is ready.' : `${picked.length} of 3 chosen. Your brief is ready.`;
  $$('[data-full]').forEach((n) => { n.hidden = !full; }); $('[data-empty]').hidden = full;
  const clinic = clinics.find((c) => c.id === vals('clinic')[0]); $$('[data-city]').forEach((n) => { n.textContent = clinic.city; }); $('[data-where]').textContent = `AAA Clinics ${clinic.city}, ${clinic.street} ${clinic.rest}. ${clinic.phone}.`; $('[data-book]').href = `/book/${clinic.id}/`;
  if (head) {
    const ligs = [...new Set(picked.flatMap((c) => c.ligs))], zones = [...new Set(picked.flatMap((c) => c.zones))];
    if (full) yaw = picked.at(-1).yaw;
    head.focus(full ? { ligs, zones } : null);
    head.override(full ? { yaw, ...layer(ligs, zones), lift: !ligs.length && picked.some((c) => c.layers.includes('i')) ? 1 : 0 } : {});
  }
  if (!full) return null;

  const past = vals('past'), matter = vals('m');
  const say = picked.map((c) => `${c.say}.`);
  const check = ['l', 'v', 'i', 'skin'].map((k) => [titles[k], k, [...new Set(picked.filter((c) => c[k]).map((c) => c[k]))]]).filter(([, , q]) => q.length);
  const ask = [...picked.map((c) => c.ask), ...matter.map((m) => extraAsk[m]), 'Which layer would you start with, and why?', 'What happens if I do nothing for a year?', 'What are the risks, and who do I call if something feels wrong?'];
  const may = [...new Set(picked.flatMap((c) => c.may))];
  const bring = [...past.flatMap((p) => bringBy[p]), 'A list of your medicines, allergies and health conditions.', 'A photo of yourself from five to ten years ago, if you have one.', 'Tell us if you are pregnant or breastfeeding.'];

  $('[data-say]').innerHTML = say.map((s) => `<li>${esc(s)}</li>`).join('');
  $('[data-check]').innerHTML = check.map(([t, k, q]) => `<div><dt class="tag ${k}">${t}</dt><dd><ul>${q.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></dd></div>`).join('');
  $('[data-ask]').innerHTML = ask.map((s) => `<li>${esc(s)}</li>`).join('');
  $('[data-may-wrap]').hidden = !may.length;
  $('[data-may]').innerHTML = may.map((s) => `<a class="mark set" href="/treatments/${s}/">${esc(names[s])}</a>`).join('');
  $('[data-bring]').innerHTML = bring.map((s) => `<li>${esc(s)}</li>`).join('');
  return [`My assessment brief, AAA Clinics ${clinic.city}`, '', 'What I have noticed', ...say.map((s) => `- ${s}`), '', 'What to check', ...check.flatMap(([t, , q]) => q.map((x) => `- ${t}: ${x}`)), '', 'Questions to ask', ...ask.map((s) => `- ${s}`), '', ...(may.length ? ['Treatments that may come up (not recommendations)', `- ${may.map((s) => names[s]).join(', ')}`, ''] : []), 'Bring or mention', ...bring.map((s) => `- ${s}`), '', 'This is a conversation starter, not a diagnosis or medical advice.', `AAA Clinics ${clinic.city}, ${clinic.street} ${clinic.rest}. ${clinic.phone}`].join('\n');
};
form.addEventListener('change', (e) => {
  if (e.target.name === 'c' && vals('c').length > 3) { e.target.checked = false; const n = $('#limit'); n.textContent = 'Three is enough to start. Untick one to change it.'; n.classList.remove('nudge'); void n.offsetWidth; n.classList.add('nudge'); return; }
  if (e.target.name === 'past' && e.target.checked) $$('[name=past]').forEach((i) => { if (e.target.value === 'none' ? i.value !== 'none' : i.value === 'none') i.checked = false; });
  render();
});
form.addEventListener('submit', (e) => e.preventDefault());
$('[data-copy]').addEventListener('click', async (e) => { const b = e.currentTarget.querySelector('span'), old = 'Copy the brief'; try { await navigator.clipboard.writeText(render()); b.textContent = 'Copied'; } catch { b.textContent = 'Copy did not work. Try print.'; } setTimeout(() => { b.textContent = old; }, 2400); });
$('[data-print]').addEventListener('click', () => print());

const q = /^#c=([\w-]+)$/.exec(location.hash)?.[1]; // after the #, so the concern is never sent to the web host
 const pre = q && concerns.some((c) => c.id === q) && $(`[name=c][value="${q}"]`); if (pre) pre.checked = true;
render();

const S = { x: 0.27, y: -0.02, scale: 1.02, yaw: 0.55, halo: 1, hollow: 0.7, sag: 0.7 }, M = { x: 0.2, y: 0.02, scale: 0.9, opacity: 0.22, halo: 0.3 };
mountStage([{ el: '#ask', at: 0, s: S, m: M }, { el: '#ask', at: 1, s: S, m: M }]).then((h) => { head = h; render(); });
