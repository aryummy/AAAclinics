// The link to the booking calendar waits for the tick. The tick is not stored.
const gate = document.querySelector('#cal-gate'), tick = gate.querySelector('input'), err = gate.querySelector('[data-err]');
tick.addEventListener('change', () => { if (tick.checked) { err.hidden = true; tick.removeAttribute('aria-invalid'); } });
gate.querySelector('[data-go]').addEventListener('click', (e) => { if (tick.checked) return; e.preventDefault(); err.hidden = false; tick.setAttribute('aria-invalid', 'true'); tick.focus(); });
