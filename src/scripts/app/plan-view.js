// THE LVL PLAN DOCUMENT, as the clinic's plan PDF lays it out: the face map, what the assessment found, the treatment plan, the schedule,
// the package, the facial shape, the SkinCeuticals routine and the skin treatments. The patient sees it once the clinic shares it, and the
// clinic sees the same thing before sharing. doc is planDocument() from data/plan.js. Everything is put on the page as text, never as HTML.
import { FINDINGS } from '../../data/app.js';
import { MAP, REF, MAP_KEY, affine, goodAlign, FOOT, NEXT_STEPS, CONTACT, ROUTINE_TIP, TAGLINE } from '../../data/plan.js';
import { makePdf, wrap, PAGE } from './pdf.js';

const KIND = Object.fromEntries(FINDINGS.flatMap((l) => l.items.map((it) => [it.id, l.id])));
const COLORS = { lig: '#c8963e', vol: [74, 143, 214], ten: '#9b6bd6', lift: '#d9534f' };
const dayWords = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }) : ''; };

// THE FACE MAP on a canvas: the patient's front photo with the marks lined up on it (doc.align: their eyes and chin), or, without a photo
// or a sure line-up, a drawn outline of a face. Each mark is stronger for a higher grade. Gives the canvas.
export function drawMap(canvas, doc, img = null, tall = 640) {
  const photo = img && img.naturalWidth && goodAlign(doc.align);
  const W = photo ? Math.round(tall * img.naturalWidth / img.naturalHeight) : Math.round(tall * 0.75), H = tall;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, W, H);
  let m;
  if (photo) { ctx.drawImage(img, 0, 0, W, H); ctx.fillStyle = 'rgb(255 255 255 / .08)'; ctx.fillRect(0, 0, W, H); m = affine(REF, doc.align.map(([x, y]) => [x * W, y * H])); }
  if (!m) { const k = H / 400; m = [k, 0, 0, k, (W - 300 * k) / 2, 0]; ctx.fillStyle = '#f6efe6'; ctx.fillRect(0, 0, W, H); outline(ctx, m); }
  const P = ([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]], sc = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])), rot = Math.atan2(m[1], m[0]), lw = Math.max(1, H / 400);
  const order = ['vol', 'ten', 'lift', 'lig']; // shading first, dots on top
  for (const kind of order) for (const [id, grade] of Object.entries(doc.map || {})) {
    if (KIND[id] !== kind || !MAP[id]) continue;
    const g = Math.min(3, Math.max(1, grade));
    for (const it of MAP[id]) {
      ctx.save();
      if (kind === 'lig') { const [x, y] = P(it); ctx.beginPath(); ctx.arc(x, y, (3 + g * 1.6) * sc, 0, Math.PI * 2); ctx.fillStyle = COLORS.lig; ctx.fill(); ctx.lineWidth = 1.5 * lw; ctx.strokeStyle = '#fff'; ctx.stroke(); }
      else if (kind === 'vol' || kind === 'ten') {
        const [x, y] = P(it); ctx.beginPath(); ctx.ellipse(x, y, it[2] * sc, it[3] * sc, rot, 0, Math.PI * 2);
        if (kind === 'vol') { ctx.fillStyle = `rgb(${COLORS.vol.join(' ')} / ${0.16 + g * 0.13})`; ctx.fill(); }
        else { ctx.setLineDash([6 * lw, 5 * lw]); ctx.lineWidth = (1.2 + g * 0.5) * lw; ctx.strokeStyle = COLORS.ten; ctx.globalAlpha = 0.55 + g * 0.15; ctx.stroke(); }
      } else {
        const [x1, y1] = P([it[0], it[1]]), [x2, y2] = P([it[2], it[3]]), a = Math.atan2(y2 - y1, x2 - x1), hl = (6 + g * 2) * lw;
        ctx.strokeStyle = ctx.fillStyle = COLORS.lift; ctx.lineWidth = (1.4 + g * 0.6) * lw; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2 - Math.cos(a) * hl * 0.6, y2 - Math.sin(a) * hl * 0.6); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(x2 - hl * Math.cos(a - 0.45), y2 - hl * Math.sin(a - 0.45)); ctx.lineTo(x2 - hl * Math.cos(a + 0.45), y2 - hl * Math.sin(a + 0.45)); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
  }
  return canvas;
}
// A plain drawing of a face, in the map's own 300 by 400 frame, for when there is no photo to draw on.
function outline(ctx, m) {
  ctx.save(); ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
  ctx.strokeStyle = '#b9a48a'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
  const path = (d) => ctx.stroke(new Path2D(d));
  path('M150 52 C 86 52 58 104 60 170 C 62 236 76 292 112 330 C 128 347 140 356 150 356 C 160 356 172 347 188 330 C 224 292 238 236 240 170 C 242 104 214 52 150 52 Z');
  path('M104 160 Q 121 150 138 160 Q 121 168 104 160 Z'); path('M162 160 Q 179 150 196 160 Q 179 168 162 160 Z');
  path('M98 140 Q 120 128 140 136'); path('M160 136 Q 180 128 202 140');
  path('M150 170 L 146 236 Q 150 244 158 238'); path('M128 282 Q 150 292 172 282');
  path('M118 340 L 112 400'); path('M182 340 L 188 400');
  ctx.restore();
}

// THE DOCUMENT ON THE PAGE. container is emptied and filled. img: the front photo (loaded), or null.
export function renderPlan(container, doc, img = null) {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const list = (items) => { const ul = el('ul', 'lvl-doc-list'); for (const t of items) ul.append(el('li', '', t)); return ul; };
  const section = (title, ...kids) => { const s = el('section', 'lvl-doc-sec'); s.append(el('h3', '', title), ...kids.filter(Boolean)); return s; };
  const top = el('header', 'lvl-doc-head');
  top.append(el('p', 'lvl-doc-kicker', 'LVL Assessment'), el('p', 'lvl-doc-tag', `${TAGLINE} \u00b7 AAA Clinics`), el('h2', 'lvl-doc-title', 'Your LVL treatment plan'));
  const facts = el('dl', 'lvl-doc-facts');
  for (const [k, v] of [['Patient', doc.name], ['Age group', doc.age], ['Clinic', doc.clinic], ['Date', dayWords(doc.date)], ['Assessed by', doc.by]]) if (v) facts.append(el('dt', '', k), el('dd', '', v));
  const level = el('div', 'lvl-doc-level'); level.append(el('strong', '', doc.title), el('span', '', [doc.tagline, doc.price].filter(Boolean).join(' \u00b7 ')));
  const fig = el('figure', 'lvl-doc-map'); const cv = drawMap(el('canvas'), doc, img); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', `Face map. ${MAP_KEY}.`); fig.append(cv, el('figcaption', '', MAP_KEY));
  const intro = el('div', 'lvl-doc-intro'); const left = el('div'); left.append(facts, level); intro.append(left, fig);
  const found = el('div', 'lvl-doc-found');
  for (const f of doc.findings || []) { const row = el('div'); row.append(el('h4', '', `${f.name} \u00b7 ${f.verb}`), el('p', f.items.length ? '' : 'muted', f.items.length ? f.items.join('; ') : 'No changes found')); found.append(row); }
  const tx = el('div', 'lvl-doc-found');
  for (const t of doc.tx || []) { const row = el('div'); row.append(el('h4', '', `${t.name} \u00b7 ${t.verb}`), list(t.lines)); tx.append(row); }
  let pkg = null;
  if (doc.pkg) { pkg = el('div'); pkg.append(el('p', 'lvl-doc-strong', [doc.pkg.title, doc.pkg.price].filter(Boolean).join(' \u00b7 ') + (doc.pkg.value ? ` (regular value ${doc.pkg.value})` : '')), list(doc.pkg.items), el('p', 'muted', `Payment: ${doc.pkg.pay}`)); }
  const routine = el('div'); routine.append(el('p', '', `Morning: ${(doc.am || []).join(', ')}`), el('p', '', `Evening: ${(doc.pm || []).join(', ')}`), el('p', 'muted', ROUTINE_TIP));
  const foot = el('footer', 'lvl-doc-foot'); foot.append(el('p', '', NEXT_STEPS), el('p', '', `Questions or booking: ${CONTACT}`), el('p', 'muted', FOOT));
  container.replaceChildren(el('article', 'lvl-doc'));
  container.firstChild.append(top, intro, section('What the assessment found', found),
    doc.tx?.length ? section('Treatment plan', tx) : section('Treatment plan', el('p', '', 'No structural treatment is needed right now. Skin care and a review in 6 to 12 months are recommended.')),
    doc.schedule?.length ? section('Schedule', list(doc.schedule)) : null, pkg ? section('Your package', pkg) : null,
    doc.shape?.length ? section('Your facial shape', list(doc.shape)) : null, section('Your SkinCeuticals routine', routine),
    doc.skinTx?.length ? section('Skin treatments in the clinic', list(doc.skinTx)) : null, foot);
}

// THE SAME DOCUMENT AS A PDF (letter), the way the clinic's own plan PDF is laid out. Resolves to a Blob.
const INK = [27, 25, 34], MUTED = [92, 88, 103];
export async function planPdf(doc, img = null) {
  const pdf = makePdf(), M = 50, W = PAGE.W, H = PAGE.H; let y = M;
  const need = (h) => { if (y + h > H - 64) { pdf.page(); y = M; } };
  const text = (s, size, { bold = false, color = INK, indent = 0, w = W - 2 * M - indent, after = 2 } = {}) => {
    const lines = wrap(s, size, w, bold), lh = size * 1.3; need(lines.length * lh);
    for (const l of lines) { pdf.text(l, M + indent, y + size, { size, bold, color }); y += lh; }
    y += after;
  };
  const rule = () => { need(14); pdf.line(M, y + 4, W - M, y + 4); y += 14; };
  const heading = (s) => { y += 5; need(40); text(s, 12.5, { bold: true, after: 4 }); };
  const bullets = (items) => { for (const x of items) text(`-  ${x}`, 10, { indent: 10, after: 1 }); y += 4; };

  text('LVL Assessment', 24, { bold: true, after: 0 });
  text(`${TAGLINE}  \u00b7  AAA Clinics`, 10, { color: MUTED });
  text('Your LVL treatment plan', 10, { bold: true, color: MUTED, after: 4 });
  rule();
  // The face map at the right of the top block.
  const cv = drawMap(document.createElement('canvas'), doc, img, 720), ar = cv.height / cv.width, mapH = Math.min(196, 150 * ar), mapW = mapH / ar, topY = y, colW = W - 2 * M - 180;
  const jpeg = await new Promise((ok) => cv.toBlob((b) => ok(b), 'image/jpeg', 0.88));
  if (jpeg) pdf.image(new Uint8Array(await jpeg.arrayBuffer()), cv.width, cv.height, W - M - mapW, topY, mapW, mapH);
  text(`Patient: ${doc.name || '-'}`, 10.5, { w: colW });
  if (doc.age || doc.clinic) text([doc.age && `Age group: ${doc.age}`, doc.clinic && `Clinic: ${doc.clinic}`].filter(Boolean).join('   \u00b7   '), 10.5, { w: colW });
  if (doc.by) text(`Assessed by: ${doc.by}`, 10.5, { w: colW });
  text(`Date: ${doc.date}`, 10.5, { w: colW, after: 12 });
  text(doc.title, 24, { bold: true, w: colW, after: 0 });
  text([doc.tagline, doc.price].filter(Boolean).join('  \u00b7  '), 12, { w: colW, color: MUTED, after: 6 });
  pdf.text(MAP_KEY, W - M, topY + mapH + 11, { size: 7.5, color: MUTED, align: 'right' });
  y = Math.max(y, topY + mapH + 16);
  rule();
  heading('What the assessment found');
  for (const f of doc.findings || []) { text(`${f.name}  \u00b7  ${f.verb}`, 10.5, { bold: true, after: 1 }); text(f.items.length ? f.items.join(';  ') : 'No changes found', 10, { indent: 10, color: f.items.length ? INK : MUTED, after: 6 }); }
  heading('Treatment plan');
  if (!doc.tx?.length) text('No structural treatment is needed right now. Skin care and a review in 6 to 12 months are recommended.', 10.5);
  for (const t of doc.tx || []) { text(`${t.name}  \u00b7  ${t.verb}`, 10.5, { bold: true, after: 1 }); bullets(t.lines); }
  if (doc.schedule?.length) { heading('Schedule'); bullets(doc.schedule); }
  if (doc.pkg) { heading('Your package'); text([doc.pkg.title, doc.pkg.price].filter(Boolean).join('  \u00b7  ') + (doc.pkg.value ? `  (regular value ${doc.pkg.value})` : ''), 10.5, { bold: true, after: 3 }); bullets(doc.pkg.items); text(`Payment: ${doc.pkg.pay}`, 10, { indent: 10, after: 4 }); }
  if (doc.shape?.length) { heading('Your facial shape'); bullets(doc.shape); }
  heading('Your SkinCeuticals routine');
  text(`Morning: ${(doc.am || []).join(', ')}`, 10, { indent: 10, after: 3 });
  text(`Evening: ${(doc.pm || []).join(', ')}`, 10, { indent: 10, after: 3 });
  text(ROUTINE_TIP, 9.5, { color: MUTED, indent: 10 });
  if (doc.skinTx?.length) { heading('Skin treatments in the clinic'); bullets(doc.skinTx); }
  heading('Next steps');
  text(NEXT_STEPS, 10.5, { after: 6 });
  text(`Questions or booking: ${CONTACT}`, 10.5);
  const pages = pdf.pages();
  for (let i = 0; i < pages; i++) {
    pdf.setPage(i);
    pdf.text(FOOT, M, H - 30, { size: 7.5, color: MUTED });
    pdf.text(`LVL Assessment  \u00b7  ${doc.date}  \u00b7  Page ${i + 1} of ${pages}`, W - M, H - 30, { size: 7.5, color: MUTED, align: 'right' });
  }
  return new Blob([pdf.bytes()], { type: 'application/pdf' });
}
export const pdfName = (doc) => `LVL plan - ${(doc.name || 'patient').split(/\s+/)[0].replace(/[\\/:*?"<>|]/g, '')} - ${doc.date || 'plan'}.pdf`;

// Hands the PDF to the person: on a phone or tablet the share sheet (save to Files, print, send), on a computer a download.
export async function givePdf(blob, name) {
  const file = typeof File === 'function' ? new File([blob], name, { type: 'application/pdf' }) : null;
  try { if (file && matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: name }); return 'shared'; } } catch (e) { if (e?.name === 'AbortError') return 'cancelled'; }
  const url = URL.createObjectURL(blob), a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'downloaded';
}
// A photo from an address, as an <img> the canvas may read (fetched as a file first, so it is never "tainted"). null when it cannot be had.
export async function loadImage(url) {
  if (!url) return null;
  try {
    const blob = await (await fetch(url)).blob(), local = URL.createObjectURL(blob), img = new Image();
    img.src = local; await img.decode(); return img;
  } catch { return null; }
}
