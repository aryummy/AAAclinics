// What the LVL app pages need to run, worked out from the built site.
// Starts at the two app pages, reads every /_astro/, /img/, /app/ and /fonts/ address in them (and the icons at the top of the site),
// then reads the scripts and stylesheets those lead to, and so on. Two things use the answer:
//   astro.config.mjs  stamps the list into dist/app/sw.js, so the installed app opens with no connection (stampWorker).
//   tools/build_app.mjs  copies only these files into the iPhone app, then checks that none is missing (scanApp).
// Plain Node, no packages: the website build on Vercel runs this too.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const APP_PAGES = ['/app/clinic/']; // the website keeps only the staff page: the check-in itself is in the iPhone app (tools/build_app.mjs scans /app/)
const READ = /\.(html|js|mjs|css|webmanifest)$/; // files that can name other files
const ABSOLUTE = /(?<![\w.:/@-])\/(?:_astro|img|app|fonts)\/[^"'`()\s<>,;?#\\$*{}|]*/g; // "/_astro/x.js", url(/img/a.webp); not https://site/img/a.webp
const TOP = /(?:href|src)="(\/[\w.-]+\.(?:svg|png|ico|jpg|webp|webmanifest))"/g; // "/favicon.svg"
const BESIDE = /["'`(]\.\/([\w.@-]+\.(?:js|mjs|css|woff2?))(?=["'`)])/g; // "./store.abc.js" inside /_astro/
const MAPPED = /["'`](_astro\/[\w.@-]+)["'`]/g; // Vite's list of files to preload: "_astro/x.js"
const PREFIX = /^\/(?:_astro|img|app|fonts)\/$/; // the bare start of an address, as a script tests for it: startsWith('/img/')
const WORKER = '/app/sw.js'; // shipped, but not read: it names the same folders as rules, not as files
export const HASHED = /^\/_astro\/.+[.-][A-Za-z0-9_-]{8}\.\w+$/; // a name that changes when the file does

const fileOf = (root, url) => join(root, ...decodeURIComponent(url).split('/').filter(Boolean));
// Every file under a folder, as addresses.
function under(root, url) {
  const out = [];
  for (const d of readdirSync(fileOf(root, url), { withFileTypes: true })) {
    if (d.name.startsWith('.')) continue;
    const u = `${url.replace(/\/$/, '')}/${d.name}`;
    if (d.isDirectory()) out.push(...under(root, u)); else out.push(u);
  }
  return out;
}

// scanApp(root) reads the built site in `root` (dist, or the app bundle) and returns
//   refs     Map: address -> Set of the files that name it
//   missing  [[address, [files that name it]]] for addresses with no file behind them
//   files    every file the app pages lead to, as addresses ('/app/index.html', '/_astro/x.js', ...), sorted
export function scanApp(root, pages = APP_PAGES) {
  const refs = new Map(), files = new Set(), missing = new Map(), queue = [];
  const note = (url, from) => {
    if (!refs.has(url)) refs.set(url, new Set());
    refs.get(url).add(from);
    const at = fileOf(root, url);
    if (!existsSync(at)) { if (!PREFIX.test(url)) missing.set(url, refs.get(url)); return; }
    if (statSync(at).isDirectory()) {
      if (!url.endsWith('/')) for (const u of under(root, url)) take(u); // a folder a script reads from by name, such as /app/models
      else if (existsSync(join(at, 'index.html'))) take(`${url}index.html`); // a page
      return;
    }
    take(url);
  };
  const take = (url) => { if (files.has(url)) return; files.add(url); if (READ.test(url) && url !== WORKER) queue.push(url); };
  for (const p of pages) note(p, '(app page)');
  while (queue.length) {
    const url = queue.pop(), text = readFileSync(fileOf(root, url), 'utf8');
    for (const m of text.matchAll(ABSOLUTE)) note(m[0].replace(/[.:]+$/, ''), url); // a full stop after an address in a comment is not part of it
    if (url.endsWith('.html')) for (const m of text.matchAll(TOP)) note(m[1], url);
    if (url.startsWith('/_astro/')) { for (const m of text.matchAll(BESIDE)) note(`/_astro/${m[1]}`, url); for (const m of text.matchAll(MAPPED)) note(`/${m[1]}`, url); }
  }
  return { refs, files: [...files].sort(), missing: [...missing].map(([u, from]) => [u, [...from].sort()]).sort() };
}

// Called at the end of `astro build`. Puts the list of files, and a version made from them, into dist/app/sw.js.
// The file in public/app/sw.js works as it is (it keeps what it fetches); the list is what lets the app open offline after one visit.
export function stampWorker(dist) {
  const at = join(dist, 'app', 'sw.js');
  if (!existsSync(at)) return null;
  const { files, missing } = scanApp(dist);
  if (missing.length) throw new Error(`The app pages name files that are not in the build:\n${missing.map(([u, from]) => `  ${u}  (in ${from.join(', ')})`).join('\n')}`);
  const list = files.filter((u) => u !== WORKER).map((u) => u.replace(/\/index\.html$/, '/'));
  const hash = createHash('sha256');
  for (const u of list) { hash.update(u); if (!HASHED.test(u)) hash.update(readFileSync(fileOf(dist, u.endsWith('/') ? `${u}index.html` : u))); }
  const version = hash.digest('hex').slice(0, 12);
  const src = readFileSync(at, 'utf8');
  const out = src.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`).replace(/const PRECACHE = \[\];/, `const PRECACHE = ${JSON.stringify(list)};`);
  if (out === src || !out.includes(version)) throw new Error('public/app/sw.js has lost its VERSION or PRECACHE line, so the build could not fill them in.');
  writeFileSync(at, out);
  return { version, count: list.length };
}
