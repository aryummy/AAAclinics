// Draws the LVL app's icons from the clinic's own mark (the first path in src/components/Logo.astro, the same drawing as public/favicon.svg):
// the dark brown mark on the site's cream. Run again after the mark or the colours change:  node tools/build_app_icons.mjs
//   public/app/icons/icon-192.png, icon-512.png     the home screen icon (manifest)
//   public/app/icons/icon-maskable-512.png           the same with a smaller mark, for Android's cut-out shapes
//   public/app/icons/apple-touch-icon.png            180px, the iPhone and iPad home screen icon
//   public/app/icons/icon-1024.png                   the App Store icon: 1024px, square, no transparency
// When the iPhone project is there (ios/, made by `npx cap add ios`) it also fills in the app icon and the launch picture:
//   ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png and Splash.imageset/*.png (the mark alone on cream, 144 points across, at 1x, 2x and 3x)
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const CREAM = '#f0e6da', INK = '#1a110a'; // --mist and --night in src/styles/global.css
const BOX = { x: 176, y: 234, w: 420, h: 188 }; // the mark's own box, as in Logo.astro (word={false})

const logo = readFileSync(join(root, 'src', 'components', 'Logo.astro'), 'utf8');
const mark = logo.match(/<path d="([^"]+)"/)?.[1];
if (!mark) throw new Error('Could not find the mark in src/components/Logo.astro');

// A square of `size` pixels in cream with the mark in the middle, `share` of the width across.
const picture = (size, share) => {
  const k = (size * share) / BOX.w, tx = (size - BOX.w * k) / 2, ty = (size - BOX.h * k) / 2;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${CREAM}"/><path transform="translate(${tx} ${ty}) scale(${k}) translate(${-BOX.x} ${-BOX.y})" fill="${INK}" fill-rule="evenodd" d="${mark}"/></svg>`);
};
async function write(file, size, share) {
  mkdirSync(dirname(file), { recursive: true });
  const info = await sharp(picture(size, share)).flatten({ background: CREAM }).removeAlpha().png({ compressionLevel: 9 }).toFile(file);
  if (info.width !== size || info.height !== size || info.channels !== 3) throw new Error(`${file} came out wrong: ${info.width}x${info.height}, ${info.channels} channels`);
  console.log(`  ${file.slice(root.length + 1)}  ${size}px  ${info.size} bytes`);
}

// The mark alone on cream, as wide as the picture: `w` by `h` pixels. For the launch picture.
const SPLASH = { w: 144, h: 66 }; // in points: the mark is 144 across, as in styles/app-patient.css and LaunchScreen.storyboard
async function writeMark(file, w, h) {
  const k = w / BOX.w, ty = (h - BOX.h * k) / 2;
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${CREAM}"/><path transform="translate(0 ${ty}) scale(${k}) translate(${-BOX.x} ${-BOX.y})" fill="${INK}" fill-rule="evenodd" d="${mark}"/></svg>`);
  const info = await sharp(svg).flatten({ background: CREAM }).removeAlpha().png({ compressionLevel: 9 }).toFile(file);
  if (info.width !== w || info.height !== h) throw new Error(`${file} came out wrong: ${info.width}x${info.height}`);
  console.log(`  ${file.slice(root.length + 1)}  ${w}x${h}px  ${info.size} bytes`);
}

const icons = join(root, 'public', 'app', 'icons');
await write(join(icons, 'icon-192.png'), 192, 0.74);
await write(join(icons, 'icon-512.png'), 512, 0.74);
await write(join(icons, 'icon-maskable-512.png'), 512, 0.56); // the mark stays inside the middle 80% that every mask keeps
await write(join(icons, 'apple-touch-icon.png'), 180, 0.74);
await write(join(icons, 'icon-1024.png'), 1024, 0.74);

const assets = join(root, 'ios', 'App', 'App', 'Assets.xcassets');
if (existsSync(assets)) {
  await write(join(assets, 'AppIcon.appiconset', 'AppIcon-512@2x.png'), 1024, 0.74);
  // The launch picture is the mark alone, at its size on screen (LaunchScreen.storyboard centres it on the cream). Keep it small: the phone
  // refuses a launch picture that unpacks to more than 25 MB, which the old 2732px square did, so nothing was drawn at launch.
  // The same size and place are used by the app's cover (SceneDelegate.swift) and the page's own mark (styles/app-patient.css), so one hands over to the next.
  const splash = join(assets, 'Splash.imageset');
  if (existsSync(splash)) {
    for (const f of readdirSync(splash).filter((n) => n.endsWith('.png'))) rmSync(join(splash, f));
    for (const k of [1, 2, 3]) await writeMark(join(splash, `splash-mark${k > 1 ? `@${k}x` : ''}.png`), SPLASH.w * k, SPLASH.h * k);
    writeFileSync(join(splash, 'Contents.json'), JSON.stringify({ images: [1, 2, 3].map((k) => ({ idiom: 'universal', filename: `splash-mark${k > 1 ? `@${k}x` : ''}.png`, scale: `${k}x` })), info: { version: 1, author: 'xcode' } }, null, 2) + '\n');
  }
} else console.log('  (no ios/ folder yet: the app icon and launch picture are filled in when this runs after `npx cap add ios`)');
