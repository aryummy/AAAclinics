import { treatments } from '../data/treatments.js';
import { clinics } from '../data/site.js';
import { posts } from '../data/posts.js';
const paths = ['/', '/lvl/', '/consultation/', '/assessment/', '/treatments/', '/treatments/facials/', ...treatments.map((t) => `/treatments/${t.slug}/`), '/results/', '/team/', '/membership/', '/book/', ...clinics.map((c) => `/book/${c.id}/`), '/journal/', ...posts.map((p) => `/journal/${p.slug}/`), '/privacy/', '/terms/', '/refunds/', '/cookies/'];
export const GET = ({ site }) => new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((p) => `<url><loc>${new URL(p, site)}</loc></url>`).join('')}</urlset>`, { headers: { 'Content-Type': 'application/xml' } });
