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
| LVL self-check (`/lvl/self-check/`): the nine checks, the wording, the four level names and how a level is worked out | `src/data/selfcheck.js`, then run `node tests/selfcheck.test.mjs` |
| Concerns, and the layers and treatments each one points to | `src/data/concerns.js` |
| Treatment pages | `src/data/treatments.js` |
| Before and after photos | `src/data/results.js`, then `node tools/build_images.mjs` |
| Team | `src/data/team.js` |
| Articles | `src/data/posts.js` |
| Colours, type, buttons | `src/styles/global.css` |

Scripts: `src/scripts/head.js` draws the head, `skin.js` the skin, `tissue.js` the muscles and ligaments, `stage.js` ties it to scrolling, `home.js` and `assessment.js` run those pages, `base.js` runs the header and menu. The front page follows the sections of aaaclinics.com.

The LVL self-check is `src/pages/lvl/self-check.astro` (the page and its look), `src/scripts/selfcheck.js` (moving between steps, the result) and `src/components/CheckFace.astro` (the line drawing). Its score is one plain function, `read()` in `src/data/selfcheck.js`, so change the wording or the rule there and run the test. Nothing validates the level as a test: the sources and the open questions for Dr. Akef are in `research/lvl-self-check-sources.md`. Answers stay in the browser tab (sessionStorage, dropped after 30 minutes) and are never sent. The page is not in `src/pages/sitemap.xml.js` or the menus yet.

Add `?nogl` to any address to see the version people get without 3D. People who ask their device for less motion get the same pages without the movement.

## Change the anatomy

Every muscle, tendon and ligament is a short list of points in `tools/face/anatomy_data.py`. To rebuild the models you need Python with numpy and Pillow, and a copy of ICT-FaceKit:

```bash
cd tools/face && export ICT=/path/to/ict CACHE=/path/to/cache && python3 build_head.py && python3 build_anatomy.py && python3 build_skin.py
```

The files in `public/models` are compressed, and the browser unpacks them.

## Before it goes live

1. Work through `OWNER-CHECKLIST.md`.
2. Old Shopify addresses must keep working, or search rankings drop. The build writes permanent redirects to `dist/_redirects` (Netlify, Cloudflare Pages) and `vercel.json` (Vercel). On any other host, set them up from the list in `astro.config.mjs`.
3. Nothing here collects analytics. Add your own if you want it, and update the privacy page.

## Where things came from

- Text, photos and prices: aaaclinics.com, December 2026. A copy of the text is in `research/pages`.
- LVL: the three films where Dr. Akef explains it, from the portfolio repository. No published paper or page on LVL turned up, so the films are the only source.
- 3D head: ICT-FaceKit, (c) 2020 USC Institute for Creative Technologies, MIT License (`public/models/LICENSE.txt`). The face shape was refined in `tools/face/mesh.py` (`shape`). Her skin, lips, brows, lashes and hair are painted by `tools/face/build_skin.py` from each point's place on the head, so no photo of a person is used; the fine hair strands, their shine and the bun are drawn in `src/scripts/skin.js` and `head.js`. The ageing, the marks, the arrows and everything under the skin were added for this site. After changing the head's look, redraw the pictures in `public/img/head/` with `tools/snap_head.mjs`. Anatomy sources are in `research/anatomy-sources.md`.
- Product pictures (front page's signature treatments, every treatment page, the treatments overview): six are the clinic's own pictures from aaaclinics.com; the other ten are unbranded still lifes, computer generated with Higgsfield (originals in `research/products`). `tools/build_products.py` makes all of them into `public/img/products`, `src/data/products.js` lists them, and `src/components/Disc.astro` draws the round sand disc. The two prescription pages have no picture on purpose.
- Page change: a night-coloured sheet with the clinic's mark rises and lifts (`src/scripts/transit.js`, the inline script in `src/layouts/Base.astro`, the last block of `src/styles/global.css`). It is off for reduced motion, reloads and the back button.
- Model pictures on the front page and on the three LVL cards (a different woman on each card): computer generated with Higgsfield. Originals in `research/models`, framed by `tools/build_model.py`.
- Typefaces: Mona Sans and Bellefair, SIL Open Font License. Libraries: Astro, three.js, Lenis, all MIT.

- Team page: each person's photo runs off the page edge and fades into the page with CSS masks; the gold arcs follow the lit sign in the photo. The photos themselves are not edited. Layouts are per person in `src/pages/team.astro`; a person added to `src/data/team.js` gets a plain layout until one is drawn.
- Policies: `src/pages/privacy.astro`, `terms.astro` and `refunds.astro`, on one shared sheet (`src/layouts/Legal.astro`). Change the date there when the wording changes.
- Cookies: the site sets none and loads nothing from other companies, so it needs no cookie banner. The booking calendar opens on the booking service's own website, after a tick (`src/scripts/calendar.js`). If you add analytics, a map, a video, a chat box or put the calendar back inside the page, it will need a consent banner first, and the Privacy page must say so.
- Links that carry a concern to the assessment brief use `/assessment/#c=...`. Keep it after the `#`: that part is never sent to the web host.
- Scroll motion: an element with `data-sp` gets a CSS variable `--sp` from `src/scripts/base.js` (-1 entering, 0 centred, 1 leaving). The moves themselves are in `src/styles/global.css` and `src/pages/team.astro`. It does nothing for people who ask for less motion.
- LVL page: the "Bigger is not the same as higher" section is tall, and scrolling steps through its three options (the options can still be tapped). Without 3D or scripts it is a short ordinary section.

## LVL app

The LVL app lives at `/app/` (patient side) and `/app/clinic/` (clinic side). A patient makes an account, has a guided face scan from six angles (front, 45° and full profile each way, and looking down: each photo is taken by itself once the head is held still), answers the ten questions of the clinic's LVL Assessment quiz and the safety questions, then sees a likely LVL level and an idea of the plan, naming treatments the website sells. Nothing is sent until they book: "Book and send to the clinic" books the consultation and sends the photos and answers in one step. Signed-in clinic staff see each check-in (an Overview with the level, the six angles, safety flags and the booking), grade the face and the skin, confirm the level, and build the treatment plan in the layout of the clinic's LVL plan PDF. When the clinic shares it, the patient sees the plan in the app and can save it as a PDF.

- **It is a test version.** Check-ins really travel online, but the app is not open to patients: use made-up details until the clinic has approved its privacy wording and consent. The "Test" pill on every screen says so (`src/components/app/TestBar.astro`, which lists what to take out on opening day). A booking shows in the patient's app only. It is not in the live calendar and sends no invite.
- The pages are marked "noindex" and are not in the menu or the sitemap.
- The questions and the likely level: `src/data/lvl-check.js`. The ten questions, answers, points and cut-offs are the patient quiz in the LVL Assessment file, word for word; only the "Skip this test" answer on the two touch tests and the line under each question are the app's. The likely plan is `src/data/plan-idea.js`; it may only name treatments that are in `src/data/treatments.js` (the tests check this). The guide above each question is `public/img/guide/<question id>.mp4` with a still of the same name: a computer-generated person, with the area drawn on. They play from `src/components/app/CheckGuide.astro`. Check-ins from the older questions still open (`answers.v` tells them apart). The website's self-check is separate. Tests: `node tests/lvl-check.test.mjs`.
- Rules and wording: `src/data/app.js` (the clinic's grading copied from the LVL Assessment file, booking times come from the clinic's HighLevel calendars, see Real consultation times below). Check them with `node tests/app.test.mjs`. Nothing in it has been validated; the level a patient sees is "likely", and only the clinic's is "confirmed".
- **Online storage:** a Supabase project, "AAA Clinics", in its Canada region. `src/data/live.js` holds its address and its public key, which are meant to be public. The secret ("service role") key must never be in this repository or in the app.
- **The plan:** `src/data/plan.js` holds the plan rules (what each grade suggests, the skin routine, the schedule, the face map) and `src/scripts/app/plan-view.js` draws the plan and makes the PDF (`pdf.js`, written here, with no extra library). The plan is only a starting point filled in from the grading: the clinician changes any line before sharing it. The suggested treatments and doses come from the example plan and have not been checked by a clinician. The patient's copy names the clinic, never Dr. Akef; the "Assessed by" line shows only what the clinician types. Check the rules with `node tests/plan.test.mjs`.
- **Prices** are kept in the database (`plan_packages`), which only staff can read, so they are not in this public repository. The rows were loaded from `supabase/private/packages.sql`, which is kept out of the repository; change prices there and in the database together.
- **Booking by the patient:** the database only accepts a time from 06:00 to 21:45 on the quarter hour, from today to 90 days ahead, and not already taken; the app offers only the calendar's free times. Bookings the patient makes are in the live calendar; ones staff make on the staff page are not.
- **Who may see what** is decided in the database: `supabase/migrations/`. Patients see only their own check-ins, can never change one after sending, and never receive the clinic's grades, notes or plan unless the clinic shares the plan. Staff see everything, but only after both sign-in steps. `supabase/tests/rules.sql` tries over a hundred things as each kind of person; run it in Supabase's SQL editor after any change there (it undoes itself and ends with an error on purpose, which carries the report).
- **Staff** are the people in the `staff` table. Nobody can add themselves from the app. The person makes an account in the app first, then someone with access to the Supabase project adds them there.
- **The face scan is in the iPhone app only** (decided 2026-12-21). On the website, `/app/` and `/app/kit/` send visitors to the LVL page (`appOnly` in `astro.config.mjs`, which writes `vercel.json`; not permanent, so `/app/` can later point to the App Store), and the staff page has no link to the patient side. The page is still built, because the app is made from it. New staff make their account on the staff page ("New staff? Create an account": name, work email, password, and the email code once Confirm email is on). It opens nothing until the account is added to the staff list. (Text codes were tried on 2026-12-21 and dropped: texts are never free.)
- **Staff work on the website only** (decided 2026-12-21). The iPhone and iPad app is for patients: it has no staff links, and `tools/build_app.mjs` leaves `/app/clinic/` out of it. Staff open `/app/clinic/` on the website, in a browser on a computer or iPad.
- **Staff sign in in two steps:** the password, then a 6-digit code from an authenticator app (Google Authenticator, 1Password, Apple Passwords and others; Supabase calls this TOTP, and it is free). The first sign-in shows a one-time setup with a picture to scan and the same key to type. The database holds them to it, not only the screens: `supabase/migrations/20261220000005_lvl_staff_two_step.sql` makes a person count as staff only in a sign-in that passed both steps. A member of staff who loses their phone cannot get in until someone with access to the Supabase project removes their authenticator factor (their row in `auth.mfa_factors`); they then set it up again at the next sign-in. Patients do not use it.
- **Staff "Forgot password?"** (added 2026-12-25) on the staff sign-in page emails a 6-digit code, then they choose a new password. Staff who already have an authenticator app type its code too before the password changes, so the email alone cannot open a staff account. It shows only once the clinic's email is set up. A lost authenticator app is still reset as described above.
- **The owner decides who is staff** (added 2026-12-29). One account is the owner. Signed in on the staff page with both steps, it sees "Staff access" in the menu: the staff list, a search for an account to add, and a record of every change. Staff access is the only kind there is: every check-in, photo, review and booking. The database enforces it (`supabase/migrations/20261229000001_lvl_owner.sql`): the functions refuse anyone but the owner, the owner cannot remove themself, and nobody can make themself the owner, because the owner is one row in `private.owner` that is only ever set by hand in the Supabase SQL editor (`insert into private.owner (user_id) values ('<the account id>')`). The owner's address is deliberately not in this repository. If the owner's account is deleted there is no owner until that row is set again.
- **Quick pre-consult** (added 2026-12-30): `src/data/pre-consult.js`, `src/scripts/app/clinic-quick.js`, at `/app/clinic/#quick` (the menu, or the button on the inbox). A short LVL look for an event or a first chat, copied from the "Quick pre-consult" part of the clinic's LVL Assessment file: staff grade three layers (ligaments, volume, lift) and get an estimated package and an estimate for the nurse (HA and Radiesse syringes, Sculptra vials, threads), which they can change by hand, copy, or save as a PDF, one patient or the day's list. **Nothing typed there is sent or stored**: it lives on the open page and goes when the page is closed or signed out of. Prices come from `plan_packages` and are never in this repository.
- **Estimated amounts in the patient's likely plan** (added 2026-12-30): the same Quick pre-consult sums, run on the areas read from the patient's ten answers (`src/data/plan-idea.js`). Shown only on a treatment inside the likely level, as "About 2 to 3 syringes", with a line saying they are confirmed or changed at the assessment. No prices. Not validated, and not yet approved by the clinician.
- **More safety flags** (added 2026-12-30, `supabase/migrations/20261230000001_lvl_safety_more.sql`): "filler or toxin in the last 2 weeks" (patient and staff), "melasma suspected" and "None of the above" (staff only). Apply the migration before publishing pages that send them.
- **Home shows LVL** (2026-12-30, `src/components/app/HomeLvl.astro`): laid out like a magazine cover. LVL across the top in bronze, one of the website's cut-out models below and in front of it, and the three words beside her. The letters rise in, a light crosses them now and then; with less motion it is still. It is a strip once a check-in is waiting or sent. The user chose this over a first version (stacked words, marks on the skin, one layer lit at a time), which they did not find appealing.
- **The camera comes on before the face detector is set up** (2026-12-30, `startCamera` in `src/scripts/app/patient.js`): setting the detector up keeps the page busy, and a camera asked for in that time came on seconds late. The detector is now first asked for once the live picture has been drawn. Timed in desktop Chrome, not on an iPhone.
- Code: `src/scripts/app/store.js` (patient side), `clinic-store.js` (clinic side), `live.js` (shared). The patient's sign-in lasts between visits; the staff sign-in ends when the tab or the app closes.
- **Trying it without the real storage:** `node tests/standin.mjs` runs a stand-in on this computer, and `PUBLIC_LVL_URL=http://localhost:54399 npx astro build --outDir <a folder outside the project>` makes a copy of the app that uses it.
- **Real consultation times** (added 2026-12-21). The app's booking shows only times that are free in the clinic's own HighLevel calendar (the calendars the website's Book buttons open), read by `src/scripts/app/calendar.js` from the address HighLevel's own booking page uses. It needs no key but is not documented by HighLevel, so it may change: when it fails, the app asks the person to call and never shows made-up times. The person books the time itself on HighLevel's page (see the next point). The server accepts any time of day from 06:00 to 21:45 on the quarter hour (migration `20261221000001_lvl_real_times.sql`). In December 2026 the Vancouver calendar had no free times at all, so the app tells Vancouver patients to call. The staff page's Book tab offers the same real free times (kept 2 minutes per clinic), plus the check-in's current booking so it can be kept.
- **Booking and the $50 deposit** (added 2026-12-23). The app opens the clinic's HighLevel booking page over the app (`src/scripts/app/highlevel.js`), where the person picks the time and pays; the app never sees the card. The page tells the app when it is finished, and the app then sends the check-in with the time. Those messages are not documented by HighLevel: if one does not come, the app asks whether the person finished and which time they booked, and never asks them to pay twice. To move or cancel, patients call the clinic. `deposit` and each clinic's `paysOnline` are in `src/data/site.js`: both are on since 2026-12-23. A clinic with no free times shows its phone number instead. Check with `node tests/highlevel.test.mjs`.
- **Visits booked by phone or on the website** (added 2026-12-23). Patients cannot say in the app that they have booked. Staff press Confirm a booking on the staff page, find the patient's app account by name, email or phone, and enter the visit (`confirmed_visits`, `supabase/migrations/20261223000003_lvl_confirmed_visits.sql`). The app then says the booking is confirmed and asks for the scan, and the scan arrives with the visit on it. This does not change HighLevel, where the visit already is.
- **Staff bookings in HighLevel** (added 2026-12-23). When staff book, move or cancel on the staff page, the `calendar-visit` Edge Function (`supabase/functions/calendar-visit`) does the same in the clinic's HighLevel calendar, with the patient's name, email and phone, and HighLevel sends its usual messages. No deposit is taken. It uses HighLevel's documented API and needs two secrets in Supabase (Edge Functions > Secrets), never in the app or this repo: `HIGHLEVEL_TOKEN` (a Private Integration token with calendars.readonly, calendars/events.readonly, calendars/events.write, contacts.readonly, contacts.write) and `HIGHLEVEL_LOCATION_ID`; clinics in separate sub-accounts use `_TORONTO` and `_VANCOUVER` pairs. What HighLevel holds is kept in `visit_calendar`, so the Book tab can say when the two do not match and offer to try again. Not yet tried on the real account. Check with `node tests/calendar-visit.test.mjs`, which runs against a made-up account (`tests/fake-highlevel.mjs`).
- **Forgot password and Change password** (added 2026-12-21). "Forgot password?" on Sign in emails a 6-digit code, then the person picks a new password and is signed in. It shows only once the clinic's email is set up (Confirm email on), and needs the "Reset password" email template in Supabase to show `{{ .Token }}` too. "Change password" in the account asks for the current password first; accounts made with Apple have none, so the row is hidden for them.
- **A code to make an account** (added 2026-12-21). People choose a password, then type a 6-digit code sent to their email, or by text when they sign up with a mobile number (Canadian and US numbers only, so nobody can run up the text bill with numbers abroad). After that they sign in with their email or number and the password; there is no code at sign-in. The app asks for the code only when Supabase does: "Confirm email" on, and the "Confirm signup" email template showing `{{ .Token }}` instead of the link. The Email / Mobile number choice appears by itself once the Phone provider is switched on in Supabase with a text service (such as Twilio) and "Confirm phone" on; texts cost money per message. Tried on the stand-in with `CODES=1 PHONE=1 node tests/standin.mjs` (`GET /test/codes` shows the codes it would have sent).
- **The code emails** (written 2026-12-23) are sent by Resend from `mail.aaaclinics.com`, through Supabase's custom SMTP; the clinic's own Google email is untouched. Their text is in `supabase/emails`: paste `confirm-sign-up.html` into the "Confirm sign up" template and `reset-password.html` into "Reset password" (Authentication, Emails). They have no links on purpose: a link would confirm the account without the code. The app expects 6 digits. The order matters: sending first, then the templates, then "Confirm email" on; without the templates nobody could finish an account. Check with `node tests/emails.test.mjs`.
- **Addresses.** The app links to the privacy and refund pages on `www.aaaclinics.com`. Builds 4 to 7 use `aaaclinics.vercel.app`, so that address must keep working.
- **Still to do before patients use it:** the privacy policy and consent wording, and how long photos are kept. ("Confirm email" is back on and the code emails go out through Resend, checked 2026-12-25; one test email landed in iCloud's Junk folder, so delivery still needs watching.)
- Photos are made smaller before they are kept (`src/scripts/app/photo.js`).
- Face guidance: `src/scripts/app/scan.js` uses the open-source library `@vladmandic/face-api` (MIT) with two small models, served from this site at `public/app/models/` and never from another company. It checks that the face is in frame, level and lit, and how far the head is turned, for each of the six angles. The turn limits (`TURN` in that file) are first guesses that have not been tried on many real faces; the shutter button always works when the guidance gets it wrong. It does not grade the face. The clinic side also uses it once on the front photo, to line the face map up with the patient's eyes and chin. After updating the library, run `node tools/copy_face_models.mjs` to copy the models again.
- Look: `src/styles/app.css` and `src/components/app/AppBar.astro` (the bar on every app screen).
- Design and plan are in `research/` (`lvl-app-design.md`, `lvl-app-plan.md`), with the questions that still need Dr. Akef's answer.

## The app

The LVL app is one set of pages used three ways: in a browser tab, as a home screen app, and inside an iPhone and iPad app. All three run the same code in `src/pages/app/`.

**App mode.** When the pages are opened from the home screen or inside the iPhone app, the website's header, menu and footer are hidden and a small app bar takes their place: the clinic's mark, the screen name, and a switch between Patient and Clinic. In an ordinary browser tab the pages look as before. `src/components/app/AppHead.astro` decides this before the first paint and sets `data-app` on `<html>`; the look is the last block of `src/styles/app.css`; the bar is `src/components/app/AppBar.astro`.

**Home screen install.** On an iPhone or iPad, open `/app/` in Safari, tap Share, then "Add to Home Screen". On Android or desktop Chrome, use "Install app" in the browser menu. It needs the https site (or `localhost`).

- Only `/app/` can be installed. The manifest is `public/app/manifest.webmanifest`, linked from the app pages alone, with the scope `/app/`. The rest of the website is not affected.
- `public/app/sw.js` is the service worker, also limited to `/app/`. Pages always come from the network when there is one, so an old page is never shown while online. Files whose names change when they change (`/_astro/`) and the face models are kept on the device. After one visit the app opens with no connection. The build fills in the list of files to keep (`tools/app_assets.mjs`, called from `astro.config.mjs`).
- Icons: `node tools/build_app_icons.mjs` (or `npm run app:icons`) draws them from the mark in `src/components/Logo.astro` into `public/app/icons/`, with the 1024 pixel App Store icon. Run it again if the mark or the colours change.

**The iPhone and iPad app.** The same pages inside a native shell made with Capacitor 8. The Xcode project is in `ios/`.

```bash
npm run app:ios
```

This builds the website, copies only what the app pages need into `app-web/` (about 3 MB, not the whole site), checks that nothing they name is missing, and copies it into the Xcode project. `npm run app:web` does the first part only. Then build from the command line:

```bash
xcodebuild -workspace ios/App/App.xcworkspace -scheme App -sdk iphonesimulator -configuration Debug -destination 'generic/platform=iOS Simulator' -derivedDataPath ios/build build
```

Do not add `CODE_SIGNING_ALLOWED=NO`: an unsigned build runs, but the simulator refuses to draw its launch picture and then remembers the app as having a bad one.

The finished app is `ios/build/Build/Products/Debug-iphonesimulator/App.app`. Or open `ios/App/App.xcworkspace` in Xcode and press Run.

On a real iPhone, plugged in by cable with Developer Mode on (after `npm run app:ios`; the team and device ids are in Xcode):

```
xcodebuild -workspace ios/App/App.xcworkspace -scheme App -configuration Debug -destination "id=<device>" -derivedDataPath ios/build-phone -allowProvisioningUpdates -allowProvisioningDeviceRegistration DEVELOPMENT_TEAM=<team> LVL_ID_SUFFIX=.test build
xcrun devicectl device install app --device <device> ios/build-phone/Build/Products/Debug-iphoneos/App.app
```

`LVL_ID_SUFFIX=.test` gives the test copy its own id, so a personal Apple account never claims `com.aaaclinics.lvl`, which the clinic's App Store account will need. With a free Apple account the app stops opening after 7 days and has to be installed again.

**Sign in with Apple** needs a paid Apple Developer team: a free personal team cannot use it, so on such a build the button simply does not show. On a paid team, register the app id (for testing `com.aaaclinics.lvl.dev`) with Sign in with Apple ticked, list the same id under Client IDs in Supabase's Apple provider (no secret key is needed for the iPhone app), and build with three more settings:

```
... DEVELOPMENT_TEAM=<paid team> LVL_ID_SUFFIX=.dev LVL_APPLE_SIGNIN=YES CODE_SIGN_ENTITLEMENTS=App/AppleSignIn.entitlements build
```

- The sheet itself is `AppleSignInPlugin` in `ios/App/App/AppDelegate.swift`, registered by the app's screen (`AppViewController` in `SceneDelegate.swift`; the storyboard is not used); the page calls it through `store.signInWithApple()`. Apple's token goes to Supabase with a one-time code (nonce), so it cannot be replayed.
- An Apple sign-in brings no clinic and no consent tick, so a first one goes to a short **One more step** screen (name, clinic, consent) before anything else. Consent is stamped by `give_my_consent()` (`supabase/migrations/20261220000004_lvl_my_consent.sql`); nobody can set it directly.
- **Hide My Email.** A person may hide their email from the app; the account then holds an address ending in `@privaterelay.appleid.com` (`isPrivateEmail` in `src/data/app.js`). It works like any email, but Apple forwards only mail from senders registered under Sign in with Apple for Email Communication in the clinic's Apple Developer account: register the sending domain there when an email service is chosen. The One more step screen asks for an optional phone and says why when the email is hidden; the clinic sees the relay address with a short note.
- **Deleting an Apple account.** Apple asks apps with Sign in with Apple to revoke their access when someone deletes their account (App Review Guideline 5.1.1(v)). On Delete my data, an Apple account sees Apple's sheet once more; its one-time code goes to the `apple-revoke` Edge Function (`supabase/functions/apple-revoke`, deployed 2026-12-21), which swaps it for Apple's token and revokes it. Nothing is stored. Closing Apple's sheet deletes nothing. If the revoke cannot be done the data is still deleted and the person is told where to remove AAA Clinics in Settings. The function needs two secrets set in Supabase (Edge Functions > Secrets), never in the app or this repo: `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY` (the text of a .p8 key made in Apple Developer > Keys with Sign in with Apple ticked). Until they are set it answers `not-set-up`. Tests: `node tests/apple.test.mjs`.

**Notifications.** When staff book, change or cancel a visit, the patient's iPhone can say "Your appointment was updated". Never more than that: it can show on a locked screen.
- **The app** (`src/scripts/app/push.js`, `PushPlugin` in `ios/App/App/AppDelegate.swift`) offers them once, after a booking or on Home when a check-in is with the clinic, with one button that leads to iOS's own question. **Account > Appointment notifications** changes it later. Signing out forgets the phone. They need the same kind of build as Sign in with Apple: `App/AppleSignIn.entitlements` holds both.
- **The phones** are in `push_devices` (`supabase/migrations/20261222000001_lvl_push.sql`), which nobody can read through the app. Staff reach them only through `visit_devices`, with both sign-in steps.
- **Sending** is the `notify-visit` Edge Function (`supabase/functions/notify-visit`, first deployed 2026-12-22), called by the staff page after it saves with `booked`, `changed` or `cancelled`, or `confirmed` for a visit still waiting for its scan. It reads the booking and says what happened with the day, time and city (`words()` in `push.js`). It holds no master key: it asks the database with the staff member's own sign-in. The staff page then says whether the patient was notified or needs a call. A patient's own change, and removing a check-in, send nothing.
- **The key.** Two secrets in Supabase (Edge Functions > Secrets), never in the app or this repo: `APNS_KEY_ID` and `APNS_PRIVATE_KEY` (the text of a .p8 key made in Apple Developer > Keys with Apple Push Notifications service). Apple's newer keys work for one environment: Production is the App Store and TestFlight app. Test copies put on a phone from Xcode need a Sandbox key in `APNS_TEST_KEY_ID` and `APNS_TEST_PRIVATE_KEY`, unless the main key does both. Until a key is there the function answers `not-set-up` and staff are told to call.
- Tests: `node tests/push.test.mjs`, and the notification rows in `supabase/tests/rules.sql`.

- It needs a Mac with Xcode 26 or newer, Node 22 or newer and CocoaPods. Capacitor 9 is newer but needs Xcode 27, which this Mac does not have; move up when Xcode does.
- Inside the app the pages are served from the app's own files at `capacitor://localhost`. The pages come from the app itself; only the sign-in, the check-ins and the photos go over the internet. Photos that are not sent yet (IndexedDB) and the half-finished form (localStorage) are kept under that address, inside the app's own storage, apart from Safari's.
- The camera works through the web view. `ios/App/App/Info.plist` holds the sentence iOS shows when it asks for the camera. "Choose a photo instead" uses the iOS photo picker and needs no permission.
- Links that leave the app (the live booking calendar, any website page) open in Safari, not inside the app. Phone and email links go to Phone and Mail. This is in `src/scripts/app/shell.js`.
- The app icon and the launch screen (cream with the mark, no words) are filled in by `node tools/build_app_icons.mjs`.
- `app-web/`, `ios/build/`, `ios/App/Pods/` and the copied web files are not kept in git; `npm run app:ios` makes them again. The website build on Vercel does not use Xcode or Capacitor.

**TestFlight.** The test version for the clinics is `com.aaaclinics.lvl` on Dr. Akef's team (8QJ23WPDAU), with Sign in with Apple, in App Store Connect since 2026-12-20 (version 1.0; build 1 expired, build 2 uploaded the same day with the result-screen button fix). The app id is registered with Sign in with Apple ticked and is listed under Client IDs in Supabase's Apple provider. To send a new build: raise `CURRENT_PROJECT_VERSION` in the Xcode project (each upload needs a higher build number), run `npm run app:ios` and `LANG=en_US.UTF-8 npx cap sync ios`, then from the project folder:

```
xcodebuild -workspace ios/App/App.xcworkspace -scheme App -configuration Release -destination 'generic/platform=iOS' -archivePath ios/build-release/App.xcarchive -allowProvisioningUpdates DEVELOPMENT_TEAM=8QJ23WPDAU LVL_ID_SUFFIX= LVL_APPLE_SIGNIN=YES CODE_SIGN_ENTITLEMENTS=App/AppleSignIn.entitlements archive
xcodebuild -exportArchive -archivePath ios/build-release/App.xcarchive -exportOptionsPlist <ExportOptions.plist> -exportPath ios/build-release/export -allowProvisioningUpdates
```

`ExportOptions.plist` says method `app-store-connect`, destination `upload`, teamID `8QJ23WPDAU`, signing automatic. Apple then processes the build before it appears under TestFlight. Apple warned on the first upload that from April 2027 uploads must be built with Xcode 27 or newer.

**What the App Store needs that only the clinic can do.**

- An Apple Developer Program membership in the clinic's name (a yearly fee, paid to Apple).
- The bundle id. `com.aaaclinics.lvl` is a placeholder. Choose the real one before the first upload, because it cannot be changed after. It is set in `capacitor.config.json` and in the Xcode project.
- A signing team. None is set in the project. In Xcode: the App target, "Signing & Capabilities", choose the clinic's team.
- A privacy policy on the clinic's own website that covers the app, and the privacy answers in App Store Connect. A real version that sends photos to the clinic collects health-related information, so this needs the clinic's privacy lawyer, not only a form.
- Screenshots for iPhone and iPad, the app's name, description, category and age rating.
- A finished version. Apple is unlikely to accept an app that calls itself a test. Before it can be submitted, it needs the items under "Still to do" above, and the answers Dr. Akef still owes in `research/lvl-app-design.md`.

## The review copy on Vercel

The GitHub repository is linked to a Vercel project, so every push to `main` publishes a new copy. `vercel.json` (written by the build) marks every `*.vercel.app` address "noindex", so search engines do not list the review copy. The mark does not apply on the clinic's own domain.

Left out of the repository on purpose, because it is public: `OWNER-CHECKLIST.md` (private notes for the owner), `research/` (licensed stock originals, the films, copies of the old site, picture originals) and `unused/`. They stay in the project folder on the Mac. The site builds without them; only the scripts in `tools/` that rebuild pictures need `research/`.

`research/` and `tools/` are working material. They are not part of the published site.
