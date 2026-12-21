// Makes a photo small enough to keep: longest side 1600 px, JPEG. A phone photo of 12 megapixels or more becomes a few hundred kilobytes.
// Takes a File or Blob (a chosen photo), or a canvas (a frame from the camera). The photo's own rotation (EXIF) is respected.
// Rejects with an Error whose `code` is 'photo' when the file is not a picture this browser can read.
export const PHOTO_MESSAGE = 'That file could not be read as a photo. Please try another one.';
const fail = (cause) => { const e = new Error(PHOTO_MESSAGE); e.code = 'photo'; e.cause = cause; return e; };

async function decode(blob) {
  if (typeof createImageBitmap === 'function') {
    try { const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' }); return { src: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close?.() }; } catch {}
  }
  // Fallback: an <img>. Current browsers turn it the right way up by themselves.
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image(); img.decoding = 'async'; img.src = url;
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('not a picture')); });
    return { src: img, w: img.naturalWidth, h: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
  } catch (e) { URL.revokeObjectURL(url); throw e; }
}

export async function shrink(source, max = 1600) {
  let pic;
  try {
    if (typeof HTMLCanvasElement !== 'undefined' && source instanceof HTMLCanvasElement) pic = { src: source, w: source.width, h: source.height, done() {} };
    else if (source instanceof Blob) pic = await decode(source);
    else throw new Error('not a file or a canvas');
    if (!pic.w || !pic.h) throw new Error('empty picture');
  } catch (e) { pic?.done(); throw fail(e); }
  try {
    const limit = Math.max(16, Math.round(Number(max)) || 1600), k = Math.min(1, limit / Math.max(pic.w, pic.h));
    const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(pic.w * k)); canvas.height = Math.max(1, Math.round(pic.h * k));
    const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('no canvas');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); // a see-through picture gets a white ground, not black
    ctx.imageSmoothingQuality = 'high'; ctx.drawImage(pic.src, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.86));
    canvas.width = canvas.height = 0; // gives the memory back at once on phones
    if (!blob) throw new Error('could not save the picture');
    return blob;
  } catch (e) { throw fail(e); } finally { pic.done(); }
}
