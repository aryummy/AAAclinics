// Dr. Akef's three videos in the LVL stage (components/LvlTalk.astro). Pressing play opens the niche; the video pauses and the niche closes when its letter leaves the screen.
const lvl = document.querySelector('#lvl-sig');
lvl.classList.add('talks');
const pinned = () => lvl.hasAttribute('data-step');
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const spoken = (s) => `${Math.floor(s / 60)} min ${Math.floor(s % 60)} s`;

const talks = [...lvl.querySelectorAll('.sig-sc')].map((sc, i) => {
  const $ = (s) => sc.querySelector(s), box = $('.niche'), video = $('video'), ask = $('.ask'), slot = $('.slot'), lead = $('.sig-lead'), toggle = $('[data-toggle]'), range = $('input'), time = $('.time'), fail = $('.fail');
  video.controls = false; box.classList.add('ready');
  const show = (t) => { const d = video.duration || +range.max; range.value = t; range.style.setProperty('--at', t / d); range.setAttribute('aria-valuetext', `${spoken(t)} of ${spoken(d)}`); time.textContent = clock(Math.max(0, d - t)); };
  const open = () => {
    talks.forEach((t) => t !== me && t.shut());
    const fresh = !box.classList.contains('open'); box.classList.add('open'); lvl.dataset.talk = i; fail.hidden = true; if (video.error) video.load(); // a second press tries again
    video.play().catch(() => {}); if (fresh) toggle.focus({ preventScroll: true });
  };
  const shut = (back) => { if (!box.classList.contains('open')) return; video.pause(); box.classList.remove('open', 'wait'); if (lvl.dataset.talk === String(i)) delete lvl.dataset.talk; if (back) ask.focus({ preventScroll: true }); else if (box.contains(document.activeElement)) document.activeElement.blur(); };
  const flip = () => (video.paused ? open() : video.pause());
  ask.addEventListener('click', open); $('[data-hit]').addEventListener('click', flip); toggle.addEventListener('click', flip); $('[data-shut]').addEventListener('click', () => shut(true));
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape') shut(true); });
  range.addEventListener('input', () => { video.currentTime = +range.value; show(+range.value); });
  video.addEventListener('timeupdate', () => show(video.currentTime));
  video.addEventListener('loadedmetadata', () => { range.max = Math.floor(video.duration); show(video.currentTime); });
  for (const e of ['play', 'pause']) video.addEventListener(e, () => { box.classList.toggle('playing', !video.paused); toggle.setAttribute('aria-label', video.paused ? 'Play' : 'Pause'); });
  video.addEventListener('waiting', () => box.classList.add('wait')); for (const e of ['playing', 'pause', 'error']) video.addEventListener(e, () => box.classList.remove('wait'));
  video.addEventListener('ended', () => { video.currentTime = 0; shut(box.contains(document.activeElement)); });
  video.addEventListener('error', () => { fail.hidden = false; box.classList.remove('playing'); });
  // Tab can reach a letter that is not on screen yet: bring the page to it
  ask.addEventListener('focus', () => { if (!pinned() || lvl.dataset.step === String(i + 1)) return; const r = lvl.getBoundingClientRect(); scrollTo({ top: scrollY + r.top + (r.height - innerHeight) * [0.21, 0.43, 0.65][i], behavior: 'instant' }); });
  // at rest the open niche is only scaled down into its slot, so opening it moves nothing else and scrolling never lays it out again
  const fit = () => { if (!pinned()) return box.removeAttribute('style'); const k = slot.offsetWidth / box.offsetWidth; box.style.cssText = `--k:${k.toFixed(4)};--nx:${lead.offsetLeft + slot.offsetLeft - box.offsetLeft}px;--ny:${lead.offsetTop + slot.offsetTop - box.offsetTop}px`; };
  const me = { box, video, shut, fit, i }; return me;
});

const fitAll = () => talks.forEach((t) => t.fit());
const sizes = new ResizeObserver(fitAll); sizes.observe(lvl.querySelector('.sig-stage')); lvl.querySelectorAll('.sig-lead').forEach((n) => sizes.observe(n));
new MutationObserver(() => { if (pinned()) talks.forEach((t) => lvl.dataset.step !== String(t.i + 1) && t.shut()); }).observe(lvl, { attributes: true, attributeFilter: ['data-step'] });
// out of sight, in either version, it stops
const seen = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) talks.find((t) => t.box === e.target).shut(); })); talks.forEach((t) => seen.observe(t.box));
