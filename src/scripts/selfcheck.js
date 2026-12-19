// The LVL self-check page: one step at a time, then the result. All the wording and the scoring live in data/selfcheck.js.
// Answers are kept in sessionStorage (this tab only; gone when it closes, on "Start again", or 30 minutes after the last answer, so the next person at a shared
// tablet does not find them). Nothing is sent anywhere, and nothing goes in the address.
import { about, checks, read, asText } from '../data/selfcheck.js';

const sc = document.getElementById('sc'), form = document.getElementById('sc-form'), out = document.getElementById('sc-result'), live = document.getElementById('sc-live');
if (form && out) {
  const KEY = 'aaa-selfcheck', KEEP = 30 * 60 * 1000, order = ['start', 'about', ...checks.map((c) => c.id)];
  const steps = new Map([...form.querySelectorAll('[data-step]')].map((n) => [n.dataset.step, n]));
  const back = form.querySelector('[data-back]'), next = form.querySelector('[data-next]'), count = form.querySelector('.sc-count');
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const slot = (k) => out.querySelector(`[data-r="${k}"]`);
  const blank = () => ({ focus: null, prior: [], weight: null, signs: {} });
  let a = blank(), at = 'start', editing = false, timer = 0;

  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify({ v: 1, t: Date.now(), at, a })); } catch {} };
  const say = (t) => { live.textContent = ''; setTimeout(() => { live.textContent = t; }, 60); };
  const toTop = () => { const y = Math.max(0, sc.getBoundingClientRect().top + scrollY); if (Math.abs(scrollY - y) < 4) return; if (window.__lenis) window.__lenis.scrollTo(y, { immediate: calm.matches }); else scrollTo({ top: y, behavior: calm.matches ? 'auto' : 'smooth' }); };
  const answered = (id) => a.signs[id] === 0 || a.signs[id] === 1 || a.signs[id] === 2 || a.signs[id] === 'unsure';

  // read the form into the answers
  const pull = () => {
    const one = (name) => form.querySelector(`input[name="${name}"]:checked`)?.value ?? null;
    a.focus = one('focus'); a.weight = one('weight'); a.prior = [...form.querySelectorAll('input[name="prior"]:checked')].map((n) => n.value);
    for (const c of checks) { const v = one(c.id); a.signs[c.id] = v === null ? null : v === 'unsure' ? 'unsure' : +v; }
  };
  // and the answers back into the form (after a reload)
  const push = () => {
    for (const n of form.querySelectorAll('input')) { const v = n.name === 'prior' ? a.prior.includes(n.value) : n.name in a.signs ? String(a.signs[n.name]) === n.value : a[n.name] === n.value; n.checked = !!v; }
  };

  const rail = () => {
    const i = checks.findIndex((c) => c.id === at);
    for (const d of form.querySelectorAll('[data-dot]')) { d.classList.toggle('on', answered(d.dataset.dot)); d.classList.toggle('at', d.dataset.dot === at); }
    for (const li of form.querySelectorAll('.sc-rail [data-layer]')) { const mine = checks.filter((c) => c.layer === li.dataset.layer); li.classList.toggle('live', i >= 0 && checks[i].layer === li.dataset.layer); li.classList.toggle('done', mine.every((c) => answered(c.id))); }
    const last = at === order.at(-1), ok = i < 0 || answered(at);
    next.firstElementChild.textContent = editing && i >= 0 ? 'Back to my result' : last ? 'See my level' : 'Next';
    next.setAttribute('aria-disabled', ok ? 'false' : 'true');
    count.classList.remove('nudge'); count.textContent = at === 'about' ? 'About you' : i >= 0 ? `Check ${i + 1} of ${checks.length}` : '';
  };

  const go = (id, { focus = true, rev = false } = {}) => {
    clearTimeout(timer); at = id; out.hidden = true; sc.classList.remove('done');
    form.classList.toggle('rev', rev); void form.offsetWidth; // the new step comes in from the side it was left on
    form.dataset.at = id; for (const [k, n] of steps) n.classList.toggle('on', k === id);
    rail(); save();
    if (focus) { steps.get(id).querySelector('h2').focus({ preventScroll: true }); toTop(); const i = checks.findIndex((c) => c.id === id); say(i >= 0 ? `Check ${i + 1} of ${checks.length}.` : id === 'about' ? 'About you.' : ''); }
  };

  // ---- the result
  const letters = { ligaments: 'l', volume: 'v', lift: 'i' };
  const show = ({ focus = true } = {}) => {
    clearTimeout(timer); pull(); at = 'result'; editing = false; save();
    const r = read(a), date = new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
    slot('date').textContent = date; slot('code').textContent = r.code;
    slot('layers').replaceChildren(...r.layers.map((l) => {
      const li = el('li', l.colour);
      const h = el('h3', '', l.name); h.append(el('span', '', l.verb.toLowerCase()));
      const lev = el('p', 'sr-level'), pegs = el('span', `sr-pegs${l.level === null ? ' none' : ''}`); pegs.setAttribute('aria-hidden', 'true');
      for (let i = 1; i <= 3; i++) pegs.append(el('i', l.level !== null && i <= l.level ? 'on' : ''));
      lev.append(pegs, el('strong', '', l.word)); if (l.level !== null) lev.append(el('span', 'sr', `, level ${l.level} of 3`));
      const rows = el('ul', 'sr-rows');
      for (const x of l.rows) { const b = el('button'); b.type = 'button'; b.dataset.edit = x.id; b.append(el('span', '', x.name), el('em', '', x.label), el('span', 'sr', '. Change this answer')); const row = el('li'); row.append(b); rows.append(row); }
      const where = el('p', 'sr-where'); if (l.areas.length) where.append(el('b', '', 'Where '), l.areas.join(', ')); else where.textContent = l.level === null ? 'No reading yet.' : 'No area flagged.';
      const letter = el('p', 'sr-letter', l.letter); letter.setAttribute('aria-hidden', 'true');
      li.append(letter, h, lev, el('p', 'sr-says', `${l.says}${l.basis ? ` ${l.basis}` : ''}`), rows, where);
      return li;
    }));
    slot('start').replaceChildren(el('h3', '', r.start.title), el('p', '', r.start.why));
    const notes = [];
    if (r.prior) { const p = el('p', 'less'); p.append(el('strong', '', r.prior.title), ` ${r.prior.why.join(' ')}`); notes.push(p); }
    for (const n of r.notes) notes.push(el('p', '', n));
    slot('notes').replaceChildren(...notes);
    slot('ask').replaceChildren(...r.ask.map((s) => el('li', '', s)));
    slot('tell').replaceChildren(...r.tell.map((s) => el('li', '', s)));
    // the drawing: only the areas the answers flagged
    const on = new Set(r.layers.flatMap((l) => l.areaIds.map((id) => `${letters[l.id]}:${id}`)));
    const fig = out.querySelector('.sr-start figure'); fig.hidden = !on.size; out.querySelector('.sr-start').classList.toggle('solo', !on.size);
    for (const g of fig.querySelectorAll('[data-a]')) g.classList.toggle('on', on.has(g.dataset.a));
    slot('cap').textContent = 'Where your answers point. Rings are support, shaded areas are volume, arrows are lift. A sketch, not a measurement.';
    out.dataset.code = r.code; out.dataset.text = asText(a, date);
    sc.classList.add('done'); out.hidden = false;
    if (focus) { out.querySelector('#sr-h').focus({ preventScroll: true }); toTop(); say(`Your LVL level. ${r.said} ${r.start.title}`); }
  };

  // ---- moving about
  const forward = () => {
    pull(); const i = order.indexOf(at), isCheck = i > 1;
    if (isCheck && !answered(at)) { rail(); count.textContent = 'Choose an answer, or \u201cNot sure\u201d.'; void count.offsetWidth; count.classList.add('nudge'); say(count.textContent); return; }
    if ((editing && isCheck) || i === order.length - 1) show(); else go(order[i + 1]);
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); forward(); });
  form.querySelector('[data-start]').addEventListener('click', () => go('about'));
  back.addEventListener('click', () => { pull(); if (editing) return show(); go(order[Math.max(0, order.indexOf(at) - 1)], { rev: true }); });
  form.addEventListener('change', (e) => {
    const n = e.target;
    if (n.name === 'prior') { const none = form.querySelector('input[name="prior"][value="none"]'); if (n.value === 'none' && n.checked) form.querySelectorAll('input[name="prior"]').forEach((x) => { if (x !== n) x.checked = false; }); else if (n.checked) none.checked = false; }
    pull(); rail(); save();
  });
  // A tap or a mouse click on an answer moves on by itself. Arrow keys and the space bar only choose (their clicks carry detail 0), so a keyboard user is never moved before they are ready.
  form.addEventListener('click', (e) => {
    const n = e.target; if (!(n instanceof HTMLInputElement) || n.type !== 'radio' || !n.closest('.sc-q') || e.detail === 0) return;
    clearTimeout(timer); const here = at; timer = setTimeout(() => { if (at === here) forward(); }, calm.matches ? 140 : 380);
  });
  out.addEventListener('click', (e) => {
    const edit = e.target.closest('[data-edit]');
    if (edit) { editing = true; return go(edit.dataset.edit, { rev: true }); }
    if (e.target.closest('[data-change]')) return go('about', { rev: true });
    if (e.target.closest('[data-print]')) return print();
    if (e.target.closest('[data-again]')) { try { sessionStorage.removeItem(KEY); } catch {} a = blank(); editing = false; form.reset(); return go('start', { rev: true }); }
    const copy = e.target.closest('[data-copy]');
    if (copy) {
      const label = copy.firstElementChild, done = (ok) => { label.textContent = ok ? 'Copied' : 'Could not copy. Print instead.'; say(label.textContent); setTimeout(() => { label.textContent = 'Copy the summary'; }, 2600); };
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(out.dataset.text).then(() => done(true), () => done(false)); else done(false);
    }
  });

  // ---- where we left off, in this tab
  let kept = null; try { kept = JSON.parse(sessionStorage.getItem(KEY)); } catch {}
  if (kept && !(Date.now() - kept.t < KEEP)) { kept = null; try { sessionStorage.removeItem(KEY); } catch {} } // too old, or from before answers were dated
  if (kept?.v === 1 && kept.a && typeof kept.a === 'object') {
    const k = kept.a, ok = (g, v) => about.find((x) => x.id === g).options.some((o) => o[0] === v);
    a = { focus: ok('focus', k.focus) ? k.focus : null, weight: ok('weight', k.weight) ? k.weight : null, prior: (Array.isArray(k.prior) ? k.prior : []).filter((v) => ok('prior', v)), signs: {} };
    for (const c of checks) { const v = k.signs?.[c.id]; a.signs[c.id] = v === 0 || v === 1 || v === 2 || v === 'unsure' ? v : null; }
    push();
    if (kept.at === 'result' && checks.every((c) => answered(c.id))) show({ focus: false }); else go(order.includes(kept.at) ? kept.at : 'start', { focus: false });
  } else { pull(); go('start', { focus: false }); }
  addEventListener('pageshow', (e) => { if (e.persisted) { pull(); rail(); } }); // back from another page: the browser may have put the ticks back itself
}
