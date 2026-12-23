// THE CLINIC'S OWN BOOKING PAGE (HighLevel), opened over the app. The person picks the time and pays the deposit there, so the booking and the
// money are both in the clinic's HighLevel account, and card details never touch this app. The page tells the window around it what happens:
//   ['set-sticky-contacts', name, '{"appointment":{…}}', …]   the details were sent; it may hold the time that was picked
//   ['msgsndr-booking-complete', { calendarId }]                 the booking is finished, and the payment with it
// HighLevel does not document these messages, so they may change. Nothing here depends on the time being in them: when it is missing, or was not a
// free time when the page was opened, the app asks the person which time they booked. Only the time is read; the rest is left alone.
import { clinicNow } from './patient-flow.js';

export const calendarOf = (clinic) => clinic?.booking?.split('/').filter(Boolean).pop() || '';
const originOf = (clinic) => { try { return new URL(clinic.booking).origin; } catch { return ''; } };

// One message from the page: { done: true }, { sent: true, start: Date | null }, or null when it is not one of the two or not from this calendar.
export function readMessage(clinic, origin, data) {
  if (!Array.isArray(data) || !originOf(clinic) || origin !== originOf(clinic)) return null;
  if (data[0] === 'msgsndr-booking-complete') return data[1]?.calendarId && data[1].calendarId !== calendarOf(clinic) ? null : { done: true };
  if (data[0] !== 'set-sticky-contacts') return null;
  let body = data[2]; try { if (typeof body === 'string') body = JSON.parse(body); } catch { body = null; }
  return { sent: true, start: startOf(body?.appointment) };
}
// The start of an appointment. Only a moment with its time zone counts: '10:00' alone could be the phone's time or the clinic's.
const STARTS = ['startTime', 'start_time', 'selectedSlot', 'selected_slot'];
function startOf(a) {
  if (!a || typeof a !== 'object') return null;
  for (const k of STARTS) { const v = a[k]; if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(Z|[+-]\d{2}:?\d{2})$/.test(v)) continue; const t = new Date(v); if (!Number.isNaN(t.getTime())) return t; }
  return null;
}
// That moment as the clinic's own day and time, if it was one of the free times (free: { 'YYYY-MM-DD': ['HH:MM'] }); else null.
export function slotOf(clinicId, start, free) {
  if (!start) return null;
  const [date, time] = clinicNow(clinicId, start.getTime()).split(' ');
  return free?.[date]?.includes(time) ? { date, time } : null;
}
// True when the phone's clock is not on the clinic's time: the booking page shows times in the phone's own time zone.
export function otherZone(clinicId, now = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return clinicNow(clinicId, now.getTime()) !== `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}`;
}

// Shows the page in `frame` and listens until stop(). onSent: the details went in, so a booking may exist. onDone(start): it is finished.
export function openCalendar(frame, clinic, { onSent, onDone }) {
  let start = null, over = false;
  const hear = (e) => {
    if (over || e.source !== frame.contentWindow) return;
    const m = readMessage(clinic, e.origin, e.data); if (!m) return;
    if (m.sent) { start = m.start || start; onSent?.(); } else { over = true; onDone?.(start); }
  };
  addEventListener('message', hear); frame.src = clinic.booking;
  return { stop() { over = true; removeEventListener('message', hear); frame.src = 'about:blank'; } };
}
