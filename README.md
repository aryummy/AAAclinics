# AAA Clinics website

A static site built with Astro. One 3D head (three.js) runs through the home, LVL, consultation and assessment pages. On the LVL parts the skin turns clear to show muscles, tendons and ligaments.

## Run it

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:4321. `npm run build` writes the finished site to `dist/`. Any static host can serve that folder.

## Change things

| To change | Edit |
|---|---|
| Phones, addresses, hours, holiday dates, booking links, member prices | `src/data/site.js` |
| Booking pages | `src/pages/book/index.astro` (choose a clinic) and `src/pages/book/[clinic].astro` (Toronto and Vancouver) |
| What happens at a consultation | `src/pages/consultation.astro` |
| LVL wording (its own page, `/lvl/`), the 8 ligament areas, the 5 volume areas | `src/data/lvl.js` |
| Concerns, and the layers and treatments each one points to | `src/data/concerns.js` |
| Treatment pages | `src/data/treatments.js` |
| Before and after photos | `src/data/results.js`, then `node tools/build_images.mjs` |
| Team | `src/data/team.js` |
| Articles | `src/data/posts.js` |
| Colours, type, buttons | `src/styles/global.css` |

Scripts: `src/scripts/head.js` draws the head, `skin.js` the skin, `tissue.js` the muscles and ligaments, `stage.js` ties it to scrolling, `home.js` and `assessment.js` run those pages, `base.js` runs the header and menu. The front page follows the sections of aaaclinics.com.

Add `?nogl` to any address to see the version people get without 3D. People who ask their device for less motion get the same pages without the movement.

## Change the anatomy

Every muscle, tendon and ligament is a short list of points in `tools/face/anatomy_data.py`. To rebuild the models you need Python with numpy and Pillow, and a copy of ICT-FaceKit:

```bash
cd tools/face && ICT=/path/to/ict CACHE=/path/to/cache python3 build_head.py && ICT=/path/to/ict CACHE=/path/to/cache python3 build_anatomy.py
```

The files in `public/models` are compressed, and the browser unpacks them.

## Before it goes live

1. Work through `OWNER-CHECKLIST.md`.
2. Old Shopify addresses must keep working, or search rankings drop. The build writes permanent redirects to `dist/_redirects` (Netlify, Cloudflare Pages) and `vercel.json` (Vercel). On any other host, set them up from the list in `astro.config.mjs`.
3. Nothing here collects analytics. Add your own if you want it, and update the privacy page.

## Where things came from

- Text, photos and prices: aaaclinics.com, December 2026. A copy of the text is in `research/pages`.
- LVL: the three films where Dr. Akef explains it, from the portfolio repository. No published paper or page on LVL turned up, so the films are the only source.
- 3D head: ICT-FaceKit, (c) 2020 USC Institute for Creative Technologies, MIT License (`public/models/LICENSE.txt`). The ageing, the marks, the arrows and everything under the skin were added for this site. Anatomy sources are in `research/anatomy-sources.md`.
- Product pictures (front page's signature treatments, every treatment page, the treatments overview): six are the clinic's own pictures from aaaclinics.com; the other ten are unbranded still lifes, computer generated with Higgsfield (originals in `research/products`). `tools/build_products.py` makes all of them into `public/img/products`, `src/data/products.js` lists them, and `src/components/Disc.astro` draws the round sand disc. The two prescription pages have no picture on purpose.
- Page change: a night-coloured sheet with the clinic's mark rises and lifts (`src/scripts/transit.js`, the inline script in `src/layouts/Base.astro`, the last block of `src/styles/global.css`). It is off for reduced motion, reloads and the back button.
- Model pictures on the front page and on the three LVL cards (a different woman on each card): computer generated with Higgsfield. Originals in `research/models`, framed by `tools/build_model.py`.
- Typefaces: Mona Sans and Bellefair, SIL Open Font License. Libraries: Astro, three.js, Lenis, all MIT.

- Team page: each person's photo runs off the page edge and fades into the page with CSS masks; the gold arcs follow the lit sign in the photo. The photos themselves are not edited. Layouts are per person in `src/pages/team.astro`; a person added to `src/data/team.js` gets a plain layout until one is drawn.
- LVL page: the "Bigger is not the same as higher" section is tall, and scrolling steps through its three options (the options can still be tapped). Without 3D or scripts it is a short ordinary section.

## The review copy on Vercel

The GitHub repository is linked to a Vercel project, so every push to `main` publishes a new copy. `vercel.json` (written by the build) marks every `*.vercel.app` address "noindex", so search engines do not list the review copy. The mark does not apply on the clinic's own domain.

Left out of the repository on purpose, because it is public: `OWNER-CHECKLIST.md` (private notes for the owner), `research/` (licensed stock originals, the films, copies of the old site, picture originals) and `unused/`. They stay in the project folder on the Mac. The site builds without them; only the scripts in `tools/` that rebuild pictures need `research/`.

`research/` and `tools/` are working material. They are not part of the published site.
