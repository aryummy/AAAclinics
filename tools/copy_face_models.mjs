// Copies the two small face models the LVL app uses from the installed package into public/app/models/, so they are served by this site and never fetched from another company.
// Run after installing or updating the package: node tools/copy_face_models.mjs
// Tiny face detector (finds the face) and tiny 68-point landmarks (eyes, nose, mouth, jaw). About 280 KB together. The package's other models are left out on purpose.
import { copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = join(root, 'node_modules', '@vladmandic', 'face-api');
const out = join(root, 'public', 'app', 'models');
const models = ['tiny_face_detector_model', 'face_landmark_68_tiny_model'];

mkdirSync(out, { recursive: true });
let bytes = 0;
const copy = (from, name) => { copyFileSync(from, join(out, name)); const n = statSync(join(out, name)).size; bytes += n; console.log(`  ${name}  ${n} bytes`); };
for (const m of models) {
  const manifest = `${m}-weights_manifest.json`;
  copy(join(pkg, 'model', manifest), manifest);
  for (const group of JSON.parse(readFileSync(join(pkg, 'model', manifest), 'utf8'))) for (const p of group.paths) copy(join(pkg, 'model', p), p);
}
copy(join(pkg, 'LICENSE'), 'LICENSE.txt');
const { version } = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8'));
console.log(`Copied from @vladmandic/face-api ${version} to public/app/models (${bytes} bytes).`);
