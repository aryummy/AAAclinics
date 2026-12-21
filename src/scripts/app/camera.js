// The camera for the photo step of the LVL app. It shows a live view in a <video> and hands back one still frame as a canvas.
// Nothing is recorded and nothing leaves the device: the stream only ever goes to the <video> element on this page.
// The camera is an extra. When it is refused, missing or unsupported, start() rejects with an Error whose `code` says why, and the page offers
// "Choose a photo instead". The patient must always be able to finish without it.
export const CAMERA_WORDS = {
  // Inside the iPhone app there are no browser settings: the switch is in the Settings app, under the app's own name.
  denied: globalThis.Capacitor?.isNativePlatform?.() ? 'The camera is turned off for this app. Turn it on in Settings, under AAA Clinics LVL, and try again, or choose photos you already have.' : 'The camera is blocked for this page. Allow it in your browser settings and try again, or choose photos you already have.',
  none: 'No camera was found on this device. Choose photos you already have.',
  busy: 'Another app is using the camera. Close it and try again, or choose photos you already have.',
  unsupported: 'This browser cannot open the camera on this page. Choose photos you already have.',
  other: 'The camera did not start. Try again, or choose photos you already have.',
  ended: 'The camera stopped. Try again, or choose photos you already have.',
};
// True when this browser can be asked for a camera at all. In-app browsers and pages not served over https often cannot.
export const hasCamera = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && (typeof isSecureContext === 'undefined' || isSecureContext);

const fail = (code, cause) => { const e = new Error(CAMERA_WORDS[code] || CAMERA_WORDS.other); e.code = code; e.cause = cause; return e; };
const codeOf = (e) => {
  const n = e?.name || '';
  if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') return 'denied';
  if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError') return 'none';
  if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError') return 'busy';
  return 'other';
};

// createCamera(video, onEnd) gives { start, stop, flip, grab, live, mirrored, canFlip }.
// onEnd() is called when the camera stops by itself (unplugged, permission taken away, another app took it), never after stop().
// start(), stop() and flip() are safe to call in any order: a start that finishes after a stop is thrown away.
export function createCamera(video, onEnd) {
  let stream = null, facing = 'user', actual = 'user', cameras = 1, turn = 0;
  video.muted = true; video.playsInline = true; video.setAttribute('playsinline', ''); video.setAttribute('muted', '');

  const release = (s) => { try { for (const t of s?.getTracks?.() || []) t.stop(); } catch {} };
  function stop() { turn++; release(stream); stream = null; try { video.pause(); } catch {} try { video.srcObject = null; } catch {} }

  async function open(want) {
    if (!hasCamera()) throw fail('unsupported');
    const my = ++turn; release(stream); stream = null;
    let s;
    try { s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: want }, width: { ideal: 1920 }, height: { ideal: 1440 } } }); }
    catch (e) {
      if (codeOf(e) !== 'none') throw fail(codeOf(e), e);
      // No camera fits what was asked for: ask for any camera at all.
      try { s = await navigator.mediaDevices.getUserMedia({ audio: false, video: true }); } catch (e2) { throw fail(codeOf(e2), e2); }
    }
    if (my !== turn) { release(s); return false; } // stopped, or started again, while the browser was asking
    stream = s; facing = want;
    const track = s.getVideoTracks()[0];
    // A laptop camera often does not say which way it faces. It faces the person, so it is shown as a mirror.
    actual = track?.getSettings?.().facingMode === 'environment' ? 'environment' : 'user';
    if (track) track.addEventListener('ended', () => { if (stream !== s) return; stop(); try { onEnd?.(); } catch (e) { console.error(e); } });
    try { video.srcObject = s; await video.play(); } catch (e) { if (my !== turn) return false; if (e?.name !== 'AbortError') { stop(); throw fail('other', e); } }
    try { cameras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput').length || 1; } catch { cameras = 1; }
    return my === turn;
  }

  return {
    // Resolves to true when the live view is showing. Rejects with code 'denied', 'none', 'busy', 'unsupported' or 'other'.
    start: () => open(facing),
    stop,
    // The other camera (front or back). If it will not open, the first one comes back.
    async flip() { const was = facing; try { return await open(was === 'user' ? 'environment' : 'user'); } catch { return open(was); } },
    // One still frame as a canvas, cut to the same shape the person sees (aspect = width / height), at the camera's own sharpness.
    // It is never mirrored: the saved photo shows the face the way the clinic would see it. Gives null when there is no picture yet.
    grab(aspect = 3 / 4) {
      const vw = video.videoWidth, vh = video.videoHeight; if (!stream || !vw || !vh) return null;
      const a = aspect > 0 && Number.isFinite(aspect) ? aspect : 3 / 4;
      let w = vw, h = vh; if (vw / vh > a) w = Math.round(vh * a); else h = Math.round(vw / a);
      const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d'); if (!ctx) return null;
      ctx.drawImage(video, Math.round((vw - w) / 2), Math.round((vh - h) / 2), w, h, 0, 0, w, h);
      return canvas;
    },
    get live() { return !!stream; },
    get mirrored() { return actual === 'user'; },
    get canFlip() { return cameras > 1; },
  };
}
