// The booking calendar loads only when the visitor has ticked the box and asked for it. The tick is not stored: it covers this visit to the page.
import { allowed, save } from './consent.js';
const gate = document.querySelector('#cal-gate'), slot = document.querySelector('#cal-slot'), tick = gate.querySelector('input'), err = gate.querySelector('[data-err]'), label = gate.querySelector('[data-go]'), alone = document.querySelector('[data-alone]');
const paint = () => {
  label.textContent = allowed() ? 'Show the calendar' : 'Allow cookies and show the calendar';
  if (!allowed() && slot.firstElementChild) { slot.replaceChildren(); gate.hidden = false; alone.hidden = true; tick.checked = false; } // a yes was taken back
};
tick.addEventListener('change', () => { if (tick.checked) { err.hidden = true; tick.removeAttribute('aria-invalid'); } });
gate.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!tick.checked) { err.hidden = false; tick.setAttribute('aria-invalid', 'true'); tick.focus(); return; }
  if (!allowed()) save(true);
  slot.replaceChildren(document.querySelector('#cal').content.cloneNode(true)); gate.hidden = true; alone.hidden = false; slot.firstElementChild.focus({ preventScroll: true });
});
addEventListener('aaa:consent', paint); paint();
