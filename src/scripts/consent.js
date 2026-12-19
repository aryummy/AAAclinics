// The one cookie choice: may the outside booking calendar load? Nothing optional loads until the answer is yes.
// The choice is kept on the device for 12 months. A Global Privacy Control signal counts as no, without asking.
const KEY = 'aaa-consent', YEAR = 365 * 864e5;
const box = document.querySelector('#consent');
let mem = null, opener = null; // mem: for browsers that refuse storage

const good = (c) => c && c.v === 1 && typeof c.calendar === 'boolean' && Date.now() - c.t < YEAR;
export const choice = () => {
  let c = null; try { c = JSON.parse(localStorage.getItem(KEY)); } catch {}
  if (c && !good(c)) { try { localStorage.removeItem(KEY); } catch {} c = null; }
  return c ?? mem;
};
export const allowed = () => choice()?.calendar === true;
export const save = (calendar) => { mem = { v: 1, calendar, t: Date.now() }; try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch {} close(); tell(); };

const tell = () => {
  const c = choice();
  document.querySelectorAll('[data-consent-state]').forEach((n) => { n.textContent = c ? `You said ${c.calendar ? 'yes' : 'no'} on ${new Intl.DateTimeFormat('en-CA', { dateStyle: 'long' }).format(c.t)}. The booking calendar is ${c.calendar ? 'allowed' : 'off'}.` : navigator.globalPrivacyControl ? 'Your browser asked us not to share your data, so the booking calendar is off.' : 'You have not made a choice yet, so the booking calendar is off.'; });
  box?.querySelectorAll('[data-consent]').forEach((b) => (c ? b.setAttribute('aria-pressed', c.calendar === (b.dataset.consent === '1')) : b.removeAttribute('aria-pressed')));
  dispatchEvent(new CustomEvent('aaa:consent'));
};
const close = () => { if (!box || box.hidden) return; const back = box.contains(document.activeElement) && opener; box.hidden = true; if (back) back.focus({ preventScroll: true }); opener = null; };

if (box) {
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-consent]'); if (b) save(b.dataset.consent === '1'); else if (e.target.closest('[data-consent-close]')) close(); });
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-consent-open]'); if (!b) return; opener = b; box.hidden = false; box.querySelector('[data-consent-close]').hidden = false; box.focus({ preventScroll: true }); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && opener) close(); });
  addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) { mem = null; if (choice()) close(); tell(); } }); // changed in another tab
  if (!choice() && !navigator.globalPrivacyControl) box.hidden = false;
  tell();
}
