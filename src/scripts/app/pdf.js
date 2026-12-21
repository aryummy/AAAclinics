// A small PDF maker: letter pages, Helvetica text, lines and JPEG pictures. Enough for the LVL plan, with no library to download.
// Text is written in the PDF's own Helvetica (WinAnsi), so letters outside Western European ones are replaced with the nearest plain one.
// widthOf(text, size, bold) measures text; in a browser it asks a canvas, elsewhere (the tests) it estimates.
export const PAGE = { W: 612, H: 792 };
const MAP = { '\u2032': "'", '\u2019': "'", '\u2018': "'", '\u201c': '"', '\u201d': '"', '\u2013': '-', '\u2014': '-', '\u2026': '...', '\u00a0': ' ', '\u202f': ' ', '\u2212': '-' };
// Text as the PDF holds it: one byte per letter, in the Latin-1 range (WinAnsi agrees with it for these letters).
export const latin = (s) => String(s ?? '').replace(/[\u2032\u2019\u2018\u201c\u201d\u2013\u2014\u2026\u00a0\u202f\u2212]/g, (c) => MAP[c]).normalize('NFC')
  .replace(/[^\x20-\x7e\xa0-\xff]/g, (c) => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '') || '?');
const esc = (s) => latin(s).replace(/[\\()]/g, (c) => `\\${c}`);
let pad = null;
export function widthOf(text, size, bold = false) {
  try {
    pad ||= document.createElement('canvas').getContext('2d');
    pad.font = `${bold ? 'bold ' : ''}${size}px Helvetica, Arial, sans-serif`;
    return pad.measureText(latin(text)).width;
  } catch { return latin(text).length * size * (bold ? 0.56 : 0.52); }
}
// The lines a text breaks into at a width.
export function wrap(text, size, width, bold = false) {
  const out = [];
  for (const para of latin(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const t = line ? `${line} ${word}` : word;
      if (line && widthOf(t, size, bold) > width) { out.push(line); line = word; } else line = t;
    }
    out.push(line);
  }
  return out;
}
const rgb = (c) => c.map((v) => (v / 255).toFixed(3)).join(' ');
const n = (v) => (Math.round(v * 100) / 100).toString();

export function makePdf() {
  const pages = [], images = [];
  let ops = null;
  const page = () => { ops = []; pages.push(ops); };
  page();
  const api = {
    page,
    pages: () => pages.length,
    setPage(i) { ops = pages[i]; },
    // y is from the top of the page, at the text's baseline.
    text(s, x, y, { size = 10, bold = false, color = [27, 25, 34], align = 'left' } = {}) {
      const w = align === 'left' ? 0 : widthOf(s, size, bold), x0 = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
      ops.push(`BT /${bold ? 'F2' : 'F1'} ${n(size)} Tf ${rgb(color)} rg ${n(x0)} ${n(PAGE.H - y)} Td (${esc(s)}) Tj ET`);
    },
    line(x1, y1, x2, y2, { color = [220, 217, 226], width = 0.8 } = {}) {
      ops.push(`${rgb(color)} RG ${n(width)} w ${n(x1)} ${n(PAGE.H - y1)} m ${n(x2)} ${n(PAGE.H - y2)} l S`);
    },
    // A JPEG (its bytes, a Uint8Array) of w by h pixels, drawn at x, y (top left) and dw by dh points.
    image(bytes, w, h, x, y, dw, dh) {
      const id = images.length; images.push({ bytes, w, h });
      ops.push(`q ${n(dw)} 0 0 ${n(dh)} ${n(x)} ${n(PAGE.H - y - dh)} cm /Im${id} Do Q`);
    },
    bytes() {
      // Objects: 1 catalog, 2 pages, 3 and 4 the fonts, then each picture, then each page and its content.
      const objs = [];
      const add = (body) => { objs.push(body); return objs.length; };
      add(null); add(null);
      const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
      const imgIds = images.map((im) => add({ head: `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>`, bytes: im.bytes }));
      const xo = imgIds.length ? `/XObject << ${imgIds.map((id, i) => `/Im${i} ${id} 0 R`).join(' ')} >>` : '';
      const kids = pages.map((p) => {
        const body = p.join('\n'), content = add({ head: `<< /Length ${body.length} >>`, text: body });
        return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.W} ${PAGE.H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> ${xo} >> /Contents ${content} 0 R >>`);
      });
      objs[0] = '<< /Type /Catalog /Pages 2 0 R >>';
      objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
      // Everything is written as bytes 0 to 255. Text was made Latin-1 above, so one letter is one byte.
      const parts = [], push = (s) => parts.push(Uint8Array.from(s, (c) => c.charCodeAt(0) & 255));
      let at = 0; const offsets = [];
      const put = (s) => { push(s); at += s.length; };
      put('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
      objs.forEach((o, i) => {
        offsets.push(at);
        if (typeof o === 'string') { put(`${i + 1} 0 obj\n${o}\nendobj\n`); return; }
        put(`${i + 1} 0 obj\n${o.head}\nstream\n`);
        if (o.bytes) { parts.push(o.bytes); at += o.bytes.length; } else put(o.text);
        put('\nendstream\nendobj\n');
      });
      const xref = at;
      put(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
      put(`trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
      const out = new Uint8Array(at); let k = 0; for (const p of parts) { out.set(p, k); k += p.length; }
      return out;
    },
  };
  return api;
}
