// Face guidance for the photo step. It runs on this device: the library comes from this site's own bundle and its two small models from /app/models/.
// It only checks the framing (is a face there, in the middle, near enough, level, evenly lit, how far the head is turned) and gives the points for the overlay.
// It does not grade the face.
// It is an extra. loadDetector() gives null when it cannot load, and the photo step must work the same without it.
// advice() is guidance only: never switch the capture button off because of it. A side or looking-down photo often shows no frontal face, and that is fine.
const MODELS = '/app/models';
const none = (light = 'ok') => ({ found: false, box: null, centred: false, close: false, size: 'none', level: false, light, turn: 0, points: [] });

let loading = null;
// Resolves to { check } or to null. Never rejects. The library (about 1.3 MB) is only fetched when this is first called.
export function loadDetector() {
  loading ||= (async () => {
    try {
      if (typeof window === 'undefined' || typeof document === 'undefined') return null;
      const faceapi = await import('@vladmandic/face-api');
      const tf = faceapi.tf;
      // The graphics card when there is one, the processor when not. The wasm backend is never used: it would need files this site does not serve.
      let ok = false;
      for (const name of ['webgl', 'cpu']) { try { if (await tf.setBackend(name)) { await tf.ready(); ok = true; break; } } catch {} }
      if (!ok) return null;
      await Promise.all([faceapi.nets.tinyFaceDetector.loadFromUri(MODELS), faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODELS)]);
      const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 });
      // One run on a blank square, so the slow first run (the graphics card setting itself up) is over before the camera needs an answer.
      try { await faceapi.detectSingleFace(Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), options).withFaceLandmarks(true); } catch {}
      let busy = false, last = none();
      return {
        // Takes a <video>, <img> or <canvas>. Never rejects. While one check is running, a second call gets the last result.
        async check(input) {
          const [w, h] = sizeOf(input); if (!w || !h) return none();
          if (busy) return last; busy = true;
          try {
            const r = await faceapi.detectSingleFace(input, options).withFaceLandmarks(true);
            last = r ? measure(r, input, w, h) : none(lightOf(input, w, h, null));
          } catch { last = none(); } finally { busy = false; }
          return last;
        },
        // A still photo, once (the clinic lining the face map up with the front photo). A large photo can hide a face at the camera's small size, so larger sizes are tried after it.
        async still(input) {
          const [w, h] = sizeOf(input); if (!w || !h) return none();
          for (const inputSize of [320, 416, 608]) {
            try { const r = await faceapi.detectSingleFace(input, new faceapi.TinyFaceDetectorOptions({ inputSize, scoreThreshold: 0.4 })).withFaceLandmarks(true); if (r) return measure(r, input, w, h); } catch {}
          }
          return none();
        },
      };
    } catch { return null; }
  })();
  return loading;
}

const sizeOf = (el) => [el?.videoWidth || el?.naturalWidth || el?.width || 0, el?.videoHeight || el?.naturalHeight || el?.height || 0];
const clamp = (v) => Math.min(1, Math.max(0, v));
const mid = (pts) => pts.reduce((a, p) => [a[0] + p.x / pts.length, a[1] + p.y / pts.length], [0, 0]);

function measure(r, input, w, h) {
  const b = r.detection.box, box = { x: clamp(b.x / w), y: clamp(b.y / h), w: clamp(b.width / w), h: clamp(b.height / h) };
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  // The detector's box runs from about the brows to the chin, so a well framed face fills roughly a third to two thirds of the height.
  const size = box.h < 0.3 ? 'far' : box.h > 0.72 ? 'near' : 'ok';
  const a = mid(r.landmarks.getLeftEye()), c = mid(r.landmarks.getRightEye());
  const tilt = Math.abs(Math.atan2(c[1] - a[1], c[0] - a[0]) * 180 / Math.PI);
  // How far the head is turned: where the tip of the nose sits between the two edges of the jaw. 0 is straight on; toward -1 the person has turned
  // to their own left, toward 1 to their own right. The camera sees the face from the front, so their left is the right of the picture. A rough guide, not an angle.
  const P = r.landmarks.positions, span = P[16].x - P[0].x;
  const turn = span > 1 ? Math.max(-1, Math.min(1, -(((P[30].x - P[0].x) / span) * 2 - 1))) : 0;
  return { found: true, box, centred: Math.abs(cx - 0.5) < 0.12 && Math.abs(cy - 0.5) < 0.16, close: size === 'ok', size, level: tilt < 7, light: lightOf(input, w, h, box), turn,
    points: r.landmarks.positions.map((p) => [clamp(p.x / w), clamp(p.y / h)]) };
}

// Brightness from a 32 by 32 copy of the face (or of the middle of the frame when no face was found): too dark overall, or one half much brighter than the other.
let pad = null;
function lightOf(input, w, h, box) {
  try {
    pad ||= Object.assign(document.createElement('canvas'), { width: 32, height: 32 });
    const ctx = pad.getContext('2d', { willReadFrequently: true }), k = box || { x: 0.25, y: 0.2, w: 0.5, h: 0.6 };
    ctx.drawImage(input, k.x * w, k.y * h, k.w * w, k.h * h, 0, 0, 32, 32);
    const d = ctx.getImageData(0, 0, 32, 32).data; let left = 0, right = 0;
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const i = (y * 32 + x) * 4, l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; if (x < 16) left += l; else right += l; }
    left /= 512; right /= 512; const all = (left + right) / 2;
    if (all < 42) return 'dark'; // a low bar on purpose, so a darker skin tone in good light is never told it is too dark. Not validated.
    return box && Math.abs(left - right) / Math.max(left, right) > 0.35 ? 'uneven' : 'ok';
  } catch { return 'ok'; }
}

// One short sentence for the person, or '' when the frame is good or there is nothing useful to say.
// Only the front view asks for a face in the oval. The other three views only ever mention the light.
export function advice(result, viewId) {
  if (!result) return '';
  if (result.light === 'dark') return 'It is too dark. Face a window or a lamp.';
  if (viewId !== 'front') return '';
  if (!result.found) return 'Bring your face inside the oval.';
  if (result.size === 'far') return 'Come a little closer.';
  if (result.size === 'near') return 'Move back a little.';
  if (!result.centred) return 'Move your face to the middle of the oval.';
  if (!result.level) return 'Keep your head level.';
  if (result.light === 'uneven') return 'The light is stronger on one side. Turn to face it.';
  return '';
}

// THE SCAN: is the head where this view wants it? view is one of VIEWS (data/app.js): turn 0 is the front, -0.5 and 0.5 a half turn, -1 and 1 a profile.
// memo keeps the last turn that was seen, because at a full profile this detector (made for faces seen from the front) usually loses the face:
// a face that was turning the right way and then is lost counts as a profile. Gives { ok, say }. The thresholds are estimates, not measured on many faces.
export const TURN = { front: 0.2, halfFrom: 0.28, halfTo: 0.9, full: 0.8, lostAfter: 0.45 };
export function aim(result, view, memo = {}, now = Date.now()) {
  if (!result) return { ok: false, say: '' };
  if (result.light === 'dark') return { ok: false, say: 'It is too dark. Face a window or a lamp.' };
  if (!view.turn) {
    const a = advice(result, 'front'); if (a) return { ok: false, say: a };
    if (Math.abs(result.turn) > TURN.front) return { ok: false, say: 'Look straight at the camera.' };
    return { ok: true, say: 'Good. Hold still.' };
  }
  const want = Math.sign(view.turn), side = want < 0 ? 'left' : 'right', full = Math.abs(view.turn) >= 1;
  if (result.found) { memo.turn = result.turn; memo.at = now; }
  else {
    if (full && (memo.turn || 0) * want > TURN.lostAfter && now - (memo.at || 0) < 2500) return { ok: true, say: 'Good. Hold still.' };
    return { ok: false, say: full ? `Turn your head all the way to your ${side}.` : `Turn your head halfway to your ${side}.` };
  }
  const t = result.turn * want;
  if (full) return t >= TURN.full ? { ok: true, say: 'Good. Hold still.' } : { ok: false, say: `Keep turning to your ${side}.` };
  if (t < TURN.halfFrom) return { ok: false, say: `Turn a little more to your ${side}.` };
  if (t > TURN.halfTo) return { ok: false, say: 'A little less. Halfway is enough.' };
  return { ok: true, say: 'Good. Hold still.' };
}
