// A made-up HighLevel sub-account, for tests and the local stand-in (standin.mjs). It answers the requests calendar-visit makes, in the shapes HighLevel publishes,
// and refuses what the real one says it refuses. It is not the proof that the real one agrees: only a real booking is.
const OFF = '-05:00', json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
export function fakeHighLevel({ token = 'test-token', location = 'test-location' } = {}) {
  const hl = { token, location, contacts: [], events: [], calls: [], sent: [], fail: null, team: [{ userId: 'host1' }], closed: new Set(), n: 0 };
  const busy = (cal, start, but) => hl.events.some((e) => e.calendarId === cal && e.id !== but && e.appointmentStatus !== 'cancelled' && Date.parse(e.startTime) === Date.parse(start)) || hl.closed.has(`${cal} ${start.slice(0, 16)}`);
  hl.add = (e) => { const ev = { id: `ev${++hl.n}`, appointmentStatus: 'confirmed', ...e }; hl.events.push(ev); return ev; };
  hl.fetch = async (url, init = {}) => {
    const u = new URL(url), m = init.method || 'GET', q = u.searchParams, b = init.body ? JSON.parse(init.body) : null, p = u.pathname; hl.calls.push({ m, p, q: Object.fromEntries(q), b });
    if (u.origin !== 'https://services.leadconnectorhq.com') throw new TypeError('wrong address');
    const step = hl.fail && hl.fail({ m, p, b }); if (step === 'lost-before') throw new TypeError('network');
    if (typeof step === 'object' && step) return json(step.status, { message: step.message });
    const out = answer(); if (step === 'lost-after') throw new TypeError('network'); return out;
    function answer() {
      if (init.headers?.Authorization !== `Bearer ${hl.token}`) return json(401, { message: 'Invalid JWT' });
      if (init.headers.Version !== '2021-07-28') return json(400, { message: 'version header was not found' });
      if (p === '/contacts/search/duplicate') { if (q.get('locationId') !== hl.location) return json(403, {}); const c = hl.contacts.find((x) => (q.has('email') ? x.email === q.get('email') : x.phone === q.get('number'))); return json(200, { contact: c || null }); }
      if (p === '/contacts/upsert') { if (b.locationId !== hl.location) return json(403, {}); let c = hl.contacts.find((x) => (b.email && x.email === b.email) || (b.phone && x.phone === b.phone)); const isNew = !c; if (c) Object.assign(c, b); else hl.contacts.push(c = { id: `ct${++hl.n}`, ...b }); return json(201, { new: isNew, contact: c }); }
      const slots = /^\/calendars\/([^/]+)\/free-slots$/.exec(p);
      if (slots) {
        const days = {}; for (let t = +q.get('startDate'); t < +q.get('endDate'); t += 864e5) { const d = new Date(t).toISOString().slice(0, 10), list = []; for (let i = 24; i < 88; i++) { const s = `${d}T${String(i >> 2).padStart(2, '0')}:${String((i & 3) * 15).padStart(2, '0')}:00${OFF}`; if (!busy(slots[1], s)) list.push(s); } days[d] = { slots: list }; }
        return json(200, { ...days, traceId: 'x' });
      }
      if (p === '/calendars/events' && m === 'GET') { if (q.get('locationId') !== hl.location) return json(403, {}); return json(200, { events: hl.events.filter((e) => e.calendarId === q.get('calendarId') && Date.parse(e.startTime) >= +q.get('startTime') && Date.parse(e.startTime) <= +q.get('endTime')) }); }
      if (p === '/calendars/events/appointments' && m === 'POST') {
        for (const k of ['calendarId', 'locationId', 'contactId', 'startTime']) if (!b[k]) return json(422, { message: `${k} missing` });
        if (busy(b.calendarId, b.startTime)) return json(400, { message: 'The slot you have selected is no longer available.' });
        const ev = hl.add(b); hl.sent.push(`booked ${ev.id}`); return json(200, ev);
      }
      const one = /^\/calendars\/events\/appointments\/([^/]+)$/.exec(p);
      if (one && m === 'PUT') {
        const ev = hl.events.find((e) => e.id === one[1]); if (!ev) return json(404, { message: 'not found' });
        if (b.startTime && busy(b.calendarId || ev.calendarId, b.startTime, ev.id)) return json(400, { message: 'The slot you have selected is no longer available.' });
        Object.assign(ev, b); hl.sent.push(`${b.appointmentStatus === 'cancelled' ? 'cancelled' : 'moved'} ${ev.id}`); return json(200, ev);
      }
      if (/^\/calendars\/[^/]+$/.test(p) && m === 'GET') return json(200, { calendar: { id: p.split('/')[2], slotDuration: 30, slotDurationUnit: 'mins', teamMembers: hl.team } });
      return json(404, { message: 'no such address' });
    }
  };
  hl.env = { HIGHLEVEL_TOKEN: token, HIGHLEVEL_LOCATION_ID: location };
  return hl;
}
