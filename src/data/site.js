// Facts taken from aaaclinics.com in December 2026. Change them here and every page follows.
export const clinics = [
  {
    id: 'toronto', city: 'Toronto', area: 'North York', street: 'Unit 5F, 4773 Yonge St.', rest: 'North York, ON M2N\u00a00G2',
    phone: '+1 647-931-3185', tel: '+16479313185', whatsapp: 'https://wa.me/16473763761', tz: 'America/Toronto',
    booking: 'https://api.leadconnectorhq.com/widget/booking/rcWYwp0iVYTNjvdYSQJw', paysOnline: true,
    map: 'https://www.google.com/maps/search/?api=1&query=4773+Yonge+St+Unit+5F+North+York+ON+M2N+0G2',
    who: 'hailey', consultant: 'Hailey Mirsoltani', first: 'Hailey', role: 'Aesthetic Consultation Nurse', photo: '/img/team/hailey.webp', memberUnit: '$3.99',
  },
  {
    id: 'vancouver', city: 'Vancouver', area: 'North Vancouver', street: 'Unit 201, 126 East 15th St.', rest: 'North Vancouver, BC V7L\u00a02P9',
    phone: '+1 604-757-7557', tel: '+16047577557', whatsapp: 'https://wa.me/16047577557', tz: 'America/Vancouver',
    booking: 'https://api.leadconnectorhq.com/widget/booking/E4z0wk4HZkWO56nrSTNP', paysOnline: true,
    map: 'https://www.google.com/maps/search/?api=1&query=126+East+15th+St+Unit+201+North+Vancouver+BC+V7L+2P9',
    who: 'azita', consultant: 'Azita Sharifyian', first: 'Azita', role: 'Medical Aesthetician and Skin Specialist', photo: '/img/team/azita.webp', memberUnit: '$4.99',
  },
];
// THE CONSULTATION DEPOSIT, in Canadian dollars (the owner's rule, 2026-12-23). It is taken by the booking calendar (HighLevel, with Stripe), so the
// amount must match what each clinic's calendar charges. It comes off a treatment booked at the consultation; otherwise it is kept, unless the
// clinic cancels (pages/refunds.astro). `paysOnline` is on for a clinic whose calendar takes the deposit itself (Vancouver's
// since 2026-12-23). A clinic with it off, or with no free times, asks people in the app to call.
export const deposit = 50;
export const depositLine = `A $${deposit} deposit books it, and comes off your treatment if you book one at the consultation.`;
export const email = 'info@aaaclinics.com';
// 0 is Sunday. Hours are the same at both clinics, by appointment.
export const hours = { 0: [10, 17], 1: null, 2: null, 3: [12, 18], 4: [12, 18], 5: [12, 18], 6: [10, 17] };
// On these dates (month-day) the site says "please call" instead of "open now". Add the clinic's own holidays here.
export const askDates = ['12-24', '12-25', '12-26', '12-31', '01-01', '07-01'];
export const hoursText = [['Wednesday to Friday', '12 to 6'], ['Saturday and Sunday', '10 to 5'], ['Monday and Tuesday', 'Closed']];
export const nav = [
  ['The LVL method', '/lvl/'], ['Concerns', '/concerns/'], ['Treatments', '/treatments/'], ['Results', '/results/'], ['Team', '/team/'],
];
export const navMore = [['Book in Toronto', '/book/toronto/'], ['Book in Vancouver', '/book/vancouver/'], ['Your assessment brief', '/assessment/'], ['Membership', '/membership/'], ['Journal', '/journal/']];
