import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import { treatments } from './src/data/treatments.js';
import { posts } from './src/data/posts.js';
import { stampWorker } from './tools/app_assets.mjs';

// Old Shopify addresses keep working. The build also writes them as permanent (301) redirects for the host:
// dist/_redirects (Netlify, Cloudflare Pages) and vercel.json (Vercel).
// vercel.json also tells search engines not to index any *.vercel.app address, so a review copy never competes with aaaclinics.com.
const redirects = {
  ...Object.fromEntries(treatments.map((t) => [`/products/${decodeURIComponent(t.old)}`, `/treatments/${t.slug}/`])),
  '/products/botox': '/treatments/', // the product name must not lead straight to what it treats
  '/products/temple-forehead-filler': '/treatments/dermal-fillers/',
  ...Object.fromEntries(posts.map((p) => [`/blogs/news/${p.old}`, `/journal/${p.slug}/`])),
  '/blogs/news': '/journal/', '/pages/blog': '/journal/',
  '/pages/about-us': '/team/', '/pages/contact': '/book/', '/pages/book-now': '/book/', '/pages/toronto-consultation': '/book/toronto/', '/pages/vancouver-consultation': '/book/vancouver/',
  '/pages/membership': '/membership/', '/pages/botox-membership': '/membership/', '/pages/all-treatments': '/treatments/', '/pages/facial-treatments': '/treatments/facials/',
  '/pages/gallery': '/results/', '/pages/gallery-1': '/results/', '/pages/faq': '/book/', '/consultation': '/book/', '/pages/privacy-policy': '/privacy/',
  '/policies/privacy-policy': '/privacy/', '/policies/terms-of-service': '/terms/', '/policies/refund-policy': '/refunds/', '/cookies': '/privacy/',
};

// Temporary (307) redirects, exact addresses: the face scan happens only in the iPhone app (decided 2026-12-21), so the website's copy of the
// check-in and its design reference send visitors to the LVL page. The pages are still built, because the app is made from /app/. Not permanent,
// so /app/ can later point to the App Store.
const appOnly = ['/app/', '/app/index.html', '/app/kit/', '/app/kit/index.html'].map((from) => [from, '/lvl/']);

const hostRules = {
  name: 'host-redirects',
  hooks: {
    'astro:build:done': ({ dir }) => {
      stampWorker(fileURLToPath(dir)); // the LVL app's service worker (dist/app/sw.js) gets the list of files it keeps for offline use
      const all = Object.entries(redirects);
      writeFileSync(new URL('_redirects', dir), [...appOnly.map(([from, to]) => `${from} ${to} 302`), ...all.flatMap(([from, to]) => [`${encodeURI(from)} ${to} 301`, `${encodeURI(from)}/ ${to} 301`])].join('\n') + '\n');
      writeFileSync(new URL('./vercel.json', import.meta.url), JSON.stringify({ trailingSlash: true, headers: [{ source: '/(.*)', has: [{ type: 'host', value: '.*\\.vercel\\.app' }], headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] }], redirects: [...appOnly.map(([source, destination]) => ({ source, destination, permanent: false })), ...all.map(([from, to]) => ({ source: `${encodeURI(from)}/`, destination: to, permanent: true }))] }, null, 2) + '\n');
    },
  },
};

// cssTarget: the iPhone app runs on iOS 15 and up. Without it the build rewrites size rules into a newer form that iOS 15 does not read, and drops the older fallbacks.
export default defineConfig({ integrations: [hostRules], vite: { build: { cssTarget: 'safari15' } }, site: 'https://www.aaaclinics.com', trailingSlash: 'always', build: { format: 'directory' }, devToolbar: { enabled: false }, redirects });
