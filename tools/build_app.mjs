// Puts together the web part of the iPhone and iPad app in app-web/ (not kept in git): the LVL app pages and what they need, not the website.
//   node tools/build_app.mjs             runs `astro build`, then assembles app-web/
//   node tools/build_app.mjs --no-build  assembles from the dist/ that is already there
// What goes in: dist/app/** (the patient side, the face models, the icons; not the clinic side, which staff use on the website only), and only what the app pages name from the rest: their scripts,
// styles and fonts in /_astro/, the few pictures and icons (the sample patients' pictures, the favicons), and a first page that goes straight to /app/.
// Then it reads the app pages in app-web/ again, with every script and stylesheet they lead to, and stops with an error if any
// /img/, /_astro/, /app/ or icon address they name has no file behind it. capacitor.config.json points the iPhone app at app-web/.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanApp } from './app_assets.mjs';

// The iPhone and iPad app is for patients only. Clinic staff sign in on the website (/app/clinic/), so that page is left out of the app.
const APP_ONLY = ['/app/'];

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist'), out = join(root, 'app-web');
const at = (base, url) => join(base, ...url.split('/').filter(Boolean));
const stop = (text) => { console.error(`\nbuild_app: ${text}\n`); process.exit(1); };
const list = (missing) => missing.map(([u, from]) => `  ${u}   named in ${from.join(', ')}`).join('\n');

if (!process.argv.includes('--no-build')) {
  const r = spawnSync(join(root, 'node_modules', '.bin', 'astro'), ['build'], { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) stop('`astro build` failed, so the app was not assembled.');
}
if (!existsSync(join(dist, 'app', 'index.html'))) stop('dist/app/index.html is not there. Run without --no-build.');

const site = scanApp(dist, APP_ONLY);
if (site.missing.length) stop(`The app pages name files that the website build does not have:\n${list(site.missing)}`);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(dist, 'app'), join(out, 'app'), { recursive: true, filter: (src) => !src.startsWith(join(dist, 'app', 'clinic')) });
const extra = site.files.filter((u) => !u.startsWith('/app/') && !u.startsWith('/_astro/'));
for (const u of site.files.filter((u) => !u.startsWith('/app/'))) { mkdirSync(dirname(at(out, u)), { recursive: true }); cpSync(at(dist, u), at(out, u)); }

// The first page. The iPhone app starts at /app/index.html (capacitor.config.json), so this is only met when something asks for
// an address the app does not have: the web view answers those with this file, and it leads back into the app.
writeFileSync(join(out, 'index.html'), `<!doctype html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>AAA Clinics LVL</title>
<meta http-equiv="refresh" content="0; url=/app/index.html">
<style>html { background: #f0e6da; }</style>
<script>location.replace('/app/index.html');</script>
</head>
<body></body>
</html>
`);

const app = scanApp(out, APP_ONLY);
if (app.missing.length) stop(`These are named by the app pages but are not in app-web/:\n${list(app.missing)}`);
const lost = site.files.filter((u) => !existsSync(at(out, u)));
if (lost.length) stop(`These did not reach app-web/:\n${lost.map((u) => `  ${u}`).join('\n')}`);

const size = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((n, d) => n + (d.isDirectory() ? size(join(dir, d.name)) : statSync(join(dir, d.name)).size), 0);
const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
console.log(`\napp-web/ is ready: ${mb(size(out))} (the whole website in dist/ is ${mb(size(dist))}).`);
console.log(`  ${app.files.length} files are named by the app pages, and all of them are there.`);
console.log(`  From outside /app/ and /_astro/: ${extra.join(', ') || 'nothing'}`);
