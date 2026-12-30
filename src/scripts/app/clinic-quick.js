// The Quick pre-consult screen of the clinic side (pages/app/clinic/, #quick): the clinician grades three layers and gets an estimated package and
// an estimate for the nurse. The rules are in data/pre-consult.js. NOTHING typed here is sent or stored anywhere: one patient and today's list live
// in this page's memory, and go when the page is closed, reloaded or signed out of. Copy and the PDF are how they leave.
import { QUICK_LAYERS, QUICK_IDS, CONCERNS, quickScore, quickLevel, quickEstimate, quickFindings, quickPackage, quickRecord, quickText, quickSheet, estLine, dollars, SHEET_FOOT } from '../../data/pre-consult.js';
import { makePdf, wrap, PAGE } from './pdf.js';
import { givePdf } from './plan-view.js';

const INK = [27, 25, 34], MUTED = [92, 88, 103];
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const two = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
const clock = () => new Date().toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });
const fileName = (s) => s.replace(/[^A-Za-z0-9 .'-]/g, '').trim();

// The nurse sheet as a PDF, from the lines quickSheet gives.
export function sheetPdf(lines) {
  const pdf = makePdf(), M = 50, W = PAGE.W, H = PAGE.H; let y = M;
  const need = (h) => { if (y + h > H - 60) { pdf.page(); y = M; } };
  for (const ln of lines) {
    if (ln.rule) { need(14); pdf.line(M, y + 4, W - M, y + 4); y += 14; continue; }
    if (ln.gap) { y += ln.gap; if (ln.keep) need(ln.keep); continue; }
    const indent = ln.indent || 0, rows = wrap(ln.t, ln.size, W - 2 * M - indent, !!ln.bold), lh = ln.size * 1.3; need(rows.length * lh);
    for (const r of rows) { pdf.text(r, M + indent, y + ln.size, { size: ln.size, bold: !!ln.bold, color: ln.muted ? MUTED : INK }); y += lh; }
    y += ln.after ?? 2;
  }
  const n = pdf.pages();
  for (let i = 0; i < n; i++) { pdf.setPage(i); pdf.text(SHEET_FOOT, M, H - 30, { size: 7.5, color: MUTED }); pdf.text(`Page ${i + 1} of ${n}`, W - M, H - 30, { size: 7.5, color: MUTED, align: 'right' }); }
  return new Blob([pdf.bytes()], { type: 'application/pdf' });
}

// packages(): the clinic's package rows, for the prices (a promise; an empty list when they cannot be read). Returns { enter, clear, busy }.
export function wireQuick({ root, packages }) {
  const box = root.querySelector('[data-screen="quick"]'), form = root.querySelector('#cl-quick'), q = (x) => box.querySelector(`[data-q="${x}"]`);
  const nFields = [...box.querySelectorAll('[data-qn]')], status = q('status');
  let grades = {}, typed = {}, day = [], rows = [], asked = false;
  const say = (t) => { status.textContent = t; };
  const level = () => { const pick = form.elements['q-level'].value; return pick === 'auto' ? null : +pick; };
  const record = () => quickRecord({
    name: form.elements['q-name'].value, phone: form.elements['q-phone'].value, age: form.elements['q-age'].value, concerns: [...form.querySelectorAll('input[name="q-concern"]:checked')].map((b) => b.value),
    grades, level: level(), n: typed, summary: form.elements['q-summary'].value, notes: form.elements['q-notes'].value, time: clock(), count: day.length, packages: rows,
  });

  function render() {
    for (const l of QUICK_LAYERS) for (const it of l.items) { const w = box.querySelector(`[data-q-word="${it.id}"]`), t = it.id in grades ? l.scale[grades[it.id]] : ''; if (w.textContent !== t) w.textContent = t; }
    const sug = quickLevel(grades), lvl = level() ?? sug, pk = quickPackage(lvl, rows), est = quickEstimate(grades);
    form.elements['q-level'].options[0].textContent = `Suggested: ${sug ? quickPackage(sug, rows).label : 'none for now'}`;
    q('kind').textContent = level() === null ? 'Estimated package' : 'Chosen package, an estimate';
    q('lvl').textContent = !lvl ? 'None yet' : lvl === 4 ? 'Bespoke' : `LVL ${lvl}`;
    q('pkg').textContent = lvl ? pk.title : 'No package for now';
    q('price').textContent = !lvl ? 'Review at the full assessment' : pk.price ? `${pk.price}${pk.value ? ` \u00b7 value ${pk.value}` : ''}` : 'Price set at the full assessment';
    q('bars').replaceChildren(...QUICK_LAYERS.map((l) => {
      const s = quickScore(grades, l.id), row = el('div', 'cl-bar'), track = el('span', 'cl-bar-track'), fill = el('i'); row.dataset.layer = l.id;
      fill.style.width = `${s.pct}%`; track.append(fill); row.append(el('span', '', l.name), track, el('b', '', `${s.pct}%`)); return row;
    }));
    const out = [];
    for (const l of quickFindings(grades)) {
      const part = el('div', 'app-stack tight'); part.dataset.layer = l.id; part.append(el('h3', 'cl-legend', `${l.name} \u00b7 ${l.verb}`));
      if (!l.found.length) part.append(el('p', 'app-fine', 'No changes graded.'));
      else {
        const ul = el('ul', 'cl-found'); ul.append(...l.found.map((f) => { const li = el('li', '', f.name); li.append(el('span', 'app-chip', f.word)); return li; })); part.append(ul);
        if (l.lines.length) { const tx = el('div', 'cl-qtx'); tx.append(...l.lines.map((t) => el('p', '', t))); part.append(tx); }
      }
      out.push(part);
    }
    if (lvl) {
      const part = el('div', 'app-stack tight'); part.append(el('h3', 'cl-legend', 'Package'), el('p', '', `${pk.label} \u00b7 ${pk.price || 'price set at the full assessment'}${pk.value ? ` (regular value ${pk.value})` : ''}`));
      if (pk.includes.length) part.append(el('p', 'app-fine', `Includes ${pk.includes.join(', ')}.${pk.sessions ? ` ${pk.sessions}.` : ''}`));
      if (pk.gold) part.append(el('p', 'app-fine', `Gold Plus: prepay ${dollars(pk.gold.pre)} and receive ${dollars(pk.gold.credit)} in credit.`));
      out.push(part);
    }
    q('out').replaceChildren(...out);
    for (const f of nFields) if (document.activeElement !== f) f.value = typeof typed[f.dataset.qn] === 'string' ? typed[f.dataset.qn] : est[f.dataset.qn];
    q('reset').hidden = !Object.keys(typed).length;
  }
  function drawDay() {
    q('none').hidden = !!day.length;
    q('day').replaceChildren(...day.map((r, i) => {
      const li = el('li', 'cl-day-row'), text = el('div', ''), copy = el('button', 'app-link', 'Copy'), drop = el('button', 'app-link', 'Remove');
      text.append(el('b', '', r.name), el('small', '', estLine(r.est)), el('small', '', `${r.pkg}${r.price ? ` \u00b7 ${r.price}` : ''}`));
      copy.type = drop.type = 'button'; copy.dataset.qCopy = drop.dataset.qDrop = String(i); drop.setAttribute('aria-label', `Remove ${r.name}`);
      li.append(text, copy, drop); return li;
    }));
  }
  // Copies text. Where the browser refuses, the text is shown, selected, to copy by hand.
  async function copy(text, done) {
    const area = q('text'); area.hidden = true;
    try { await navigator.clipboard.writeText(text); say(done); }
    catch { area.value = text; area.hidden = false; area.focus(); area.select(); say('Copy did not work here. The text is selected below: copy it by hand.'); }
  }
  async function save(list, title, name) {
    try { const how = await givePdf(sheetPdf(quickSheet(list, title, today())), name); say(how === 'cancelled' ? 'Nothing was saved.' : 'PDF saved.'); }
    catch (e) { console.error(e); say('The PDF could not be made. Use Copy instead.'); }
  }
  function blank() {
    grades = {}; typed = {}; form.reset(); q('text').value = ''; q('text').hidden = true; render();
  }

  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('change', (e) => {
    const t = e.target, m = /^q-(.+)$/.exec(t.name || '');
    if (t.type === 'radio' && m && QUICK_IDS.includes(m[1])) grades[m[1]] = +t.value;
    render();
  });
  // The estimate's own boxes sit outside the form's element (they belong to it by their form attribute), so they are listened to where they are.
  // They are marked data-qn, not data-n: the inbox writes its counts into every [data-n] on the page.
  for (const f of nFields) {
    f.addEventListener('input', () => { typed[f.dataset.qn] = f.value; q('reset').hidden = false; });
    f.addEventListener('change', () => { typed[f.dataset.qn] = f.value; render(); });
  }
  form.elements['q-level'].addEventListener('change', render);
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.qZero) { for (const it of QUICK_LAYERS.find((l) => l.id === b.dataset.qZero).items) if (!(it.id in grades)) { grades[it.id] = 0; form.elements[`q-${it.id}`].value = '0'; } render(); return; }
    if (b.dataset.qCopy) { const r = day[+b.dataset.qCopy]; copy(quickText(r, today()), `Copied ${r.name} for the nurse.`); return; }
    if (b.dataset.qDrop) { // the first press asks, the second removes
      if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Remove?'; return; }
      const [r] = day.splice(+b.dataset.qDrop, 1); drawDay(); say(`Removed ${r.name}.`); return;
    }
    const act = b.dataset.q;
    if (act === 'reset') { typed = {}; render(); }
    else if (act === 'copy') copy(quickText(record(), today()), 'Copied for the nurse. Paste it into chat, email or HighLevel.');
    else if (act === 'pdf') { const r = record(); save([r], 'Nurse hand-off', `LVL pre-consult - ${fileName(r.name)} - ${today()}.pdf`); }
    else if (act === 'next') {
      const r = record(); day.push(r); drawDay(); blank(); say(`${r.name} saved to today\u2019s list. Ready for the next patient.`);
      box.querySelector('.app-body').scrollTo?.({ top: 0 }); window.scrollTo({ top: 0 }); form.elements['q-name'].focus({ preventScroll: true });
    }
    else if (act === 'day-copy') { if (!day.length) say('No patients saved yet.'); else copy(day.map((r) => quickText(r, today())).join('\n\n------------------------------\n\n'), `Copied all ${day.length} patients for the nurse.`); }
    else if (act === 'day-pdf') { if (!day.length) say('No patients saved yet.'); else save(day, `Today\u2019s pre-consults (${day.length})`, `LVL pre-consults - ${today()}.pdf`); }
  });

  const started = () => Object.keys(grades).length > 0 || !!form.elements['q-name'].value.trim() || !!form.elements['q-phone'].value.trim();
  render(); drawDay();
  return {
    // Shown: the prices are asked for once, and the estimate drawn again when they arrive.
    enter() { if (!asked) { asked = true; Promise.resolve().then(packages).then((r) => { rows = Array.isArray(r) ? r : []; render(); }).catch(() => { asked = false; }); } render(); },
    // Signed out: nothing of any patient stays on the page.
    clear() { day = []; rows = []; asked = false; blank(); drawDay(); say('Nothing here is stored. Save each patient to today\u2019s list, and copy or download the list before you close this page.'); },
    // Something would be lost by closing the page: a patient being graded, or a list not yet handed over.
    busy: () => started() || day.length > 0,
    concerns: CONCERNS,
  };
}
