// Cuts and compresses the clinic's own photos into public/img. Run: node tools/build_images.mjs
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
const S = 'research/img-src/', O = 'public/img/';
for (const d of ['ba', 'team']) mkdirSync(O + d, { recursive: true });

// Before and after panels. Cropped out of the clinic's framed posts; the people are not edited.
const side = { a: [112, 143, 400, 792], b: [572, 143, 394, 792] }, stack = { a: [112, 143, 854, 358], b: [112, 577, 854, 358] };
// 9906 is cropped tighter so the patient's eye is not in the picture
const cheek = { a: [402, 265, 564, 236], b: [402, 699, 564, 236] };
const pairs = { '9689': side, '0015': side, '9716': stack, '9718': stack, '9714': stack, '9690': side, '0014': side, '9795': stack, '0016_2': side, '0017_2': side, '0018_2': side, '0019_2': side, '0013': side, '0026': stack, '9686': side, '0027': stack, '0028': stack, '0029': stack, '9906': cheek, '0033': side, '9836': stack, '9688': { a: [112, 110, 400, 825], b: [566, 110, 400, 825] }, '9790': side, '9794': side, '9720': side };
for (const [id, p] of Object.entries(pairs)) for (const k of ['a', 'b']) {
  const [left, top, width, height] = p[k];
  await sharp(`${S}IMG_${id}.png`).extract({ left, top, width, height }).webp({ quality: 80 }).toFile(`${O}ba/${id.replace('_2', '')}-${k}.webp`);
}

const team = {
  akef: ['IMG_4909.png', [60, 40, 1740, 1760]], hoss: ['IMG_9827.heic', [0, 250, 1500, 1520]], nosrati: ['3aad98bc-b4ee-48fb-9cfd-5c6bf1fc2deb.png', [240, 0, 1014, 1030]],
  hailey: ['IMG_9829.jpg', [0, 200, 1500, 1520]], azita: ['IMG_9856.png', [360, 20, 1440, 1460]], jaimie: ['1743fe92-b2a2-4cf0-ab90-20bf19dc3dd3.jpg', [380, 110, 900, 912]],
};
for (const [n, [f, [left, top, width, height]]] of Object.entries(team)) await sharp(S + f).extract({ left, top, width, height }).resize(1000).webp({ quality: 80 }).toFile(`${O}team/${n}.webp`);
await sharp(S + 'IMG_4909.png').resize(1600).webp({ quality: 82 }).toFile(O + 'akef.webp');
await sharp(S + 'IMG_9877.png').webp({ quality: 82 }).toFile(O + 'team.webp');
await sharp(S + '8737623f-385c-48c2-be90-a5d7b32f1bd5.jpg').resize(1800).webp({ quality: 80 }).toFile(O + 'clinic.webp');
console.log('images done');
