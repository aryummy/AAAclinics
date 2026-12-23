// The Concerns pages: one page per thing patients come in about, laid out like a good clinic's concern guide
// (what it is, why it happens, what helps at home, how we read it with LVL, treatments that may help).
// `id` joins each page to the assessment data in concerns.js. General education only: nothing here is a diagnosis or a promise,
// and it has no statistics on purpose. Dr. Akef should read it before it goes live.
// pic: an AI-generated illustrative photo in /img/concerns (see the note on each page and the Privacy credits).
export const concernPages = [
  {
    id: 'jawline', slug: 'jawline-and-jowls', name: 'Jawline & Jowls', short: 'A softer jaw, or fullness gathering along it.',
    sub: 'From a crisp line to a softer edge',
    intro: 'A defined jaw is one of the first things that softens with age. Sometimes the jaw itself has lost support or volume. Often, though, the change starts higher up: tissue from the cheek slides down and gathers along the jaw. Telling these apart is what decides the treatment.',
    turn: 'The jaw is often where the face shows a change that began somewhere else.',
    causes: [
      ['Support lets go', 'Retaining ligaments along the jaw and at its angle hold the soft tissue in place. As they loosen, the tissue in front of them can drift down and start to hang over the jawline.'],
      ['The cheek drops', 'When the middle of the face loses support, its fat and skin move lower. Some of that weight comes to rest along the jaw as jowls.'],
      ['Bone and volume change', 'The jaw and chin lose some bone and deep volume over time, so the frame under the skin gets smaller and the edge softens.'],
      ['Skin loses spring', 'Collagen and elastin decline, so the skin follows the tissue down instead of holding its shape.'],
    ],
    prevent: [
      ['Sun protection every day', 'Sunscreen on the face, jaw and neck protects the collagen that keeps skin firm.'],
      ['Keep your weight steady', 'Large or quick swings in weight change facial fat faster than skin can adapt.'],
      ['Treat early, and lightly', 'Small, well-placed support early on usually looks more natural than a lot of filler later.'],
    ],
  },
  {
    id: 'eyes', slug: 'tired-eyes-and-hollows', name: 'Tired Eyes & Hollows', short: 'Shadows, hollows or a tired look you do not feel.',
    sub: 'Looking tired when you are not',
    intro: 'The area under the eyes changes early. A hollow forms where the lower lid meets the cheek, the cheek below can drop, and the skin here is thin enough to show colour from underneath. Each of these needs a different answer, and some need none at all.',
    turn: 'A shadow, a hollow and thin skin can all look the same in the mirror.',
    causes: [
      ['A hollow at the lid', 'The groove between the lower lid and the cheek deepens as volume and support fade, which casts a shadow.'],
      ['The cheek below drops', 'If the cheek sits lower than it did, the hollow above it looks deeper even when little volume has gone.'],
      ['Thin, delicate skin', 'Under-eye skin is among the thinnest on the body, so blood vessels and pigment can show through as darker colour.'],
      ['Sleep, allergies and fluid', 'Puffiness that comes and goes is often fluid, not structure, and is best looked at before anything is treated.'],
    ],
    prevent: [
      ['Sunglasses and sunscreen', 'Squinting and sun both age this thin skin. Protect it daily.'],
      ['Sleep and hydration', 'They will not fill a hollow, but they reduce puffiness and help the skin look rested.'],
      ['A gentle eye product', 'Ask us which ingredients suit thin skin before using strong actives here.'],
    ],
  },
  {
    id: 'mouth', slug: 'smile-and-marionette-lines', name: 'Smile & Marionette Lines', short: 'Deeper folds beside the nose and the mouth.',
    sub: 'From the nose to the chin',
    intro: 'The folds that run from the nose to the mouth, and from the corners of the mouth toward the chin, are natural creases that deepen with time. Filling the line itself is tempting, but the cause usually sits above it: a cheek that has dropped or lost volume.',
    turn: 'The line is often the last place a change shows, not the first place it happens.',
    causes: [
      ['The cheek above has dropped', 'As the middle of the face descends, tissue gathers against the fold and makes it look deeper.'],
      ['Volume loss around the mouth', 'Deep volume around the nose and the chin thins with age, so the fold has less support beside it.'],
      ['Support at the corner of the mouth', 'A retaining ligament near the corner of the mouth anchors the fold. Tissue above it can hang against it.'],
      ['Movement and skin quality', 'Speaking and smiling fold the skin in the same places every day, and thinner skin holds that crease longer.'],
    ],
    prevent: [
      ['Protect your collagen', 'Daily sunscreen and not smoking keep the skin firmer around the mouth.'],
      ['Look at the whole face', 'Ask whether the cheek, not the line, is what needs attention.'],
      ['Avoid overfilling', 'Too much product in the fold can widen the lower face without making it look younger.'],
    ],
  },
  {
    id: 'cheeks', slug: 'flat-cheeks', name: 'Flat Cheeks & Volume Loss', short: 'Cheeks that look flatter or lower than they were.',
    sub: 'Lost, or only moved',
    intro: 'Full, high cheeks give the face its youthful shape. With age they can flatten, and the volume that was there can also slide lower. Whether it is missing or simply in a different place changes the plan completely.',
    turn: 'A flat cheek may need volume, a dropped cheek may need lifting, and many need a little of both.',
    causes: [
      ['Deep fat pads shrink', 'The cheek sits on several deep pads of fat that lose volume with time, so the front of the cheek flattens.'],
      ['Support in the middle of the face', 'Ligaments here hold the cheek up. As they loosen, the cheek drifts down and in.'],
      ['Bone changes', 'The bone under the cheek and eye socket slowly changes shape, leaving less for the soft tissue to rest on.'],
      ['Weight loss', 'Losing weight, especially quickly, often shows first in the cheeks.'],
    ],
    prevent: [
      ['Steady habits', 'Sleep, a balanced diet and a stable weight help keep facial volume.'],
      ['Sun protection', 'It protects the skin over the cheek, which helps the area keep its shape.'],
      ['A plan that restores, not inflates', 'Replace what is missing and no more, so the face keeps its own proportions.'],
    ],
  },
  {
    id: 'temples', slug: 'hollow-temples', name: 'Hollow Temples', short: 'A dip at the side of the forehead that changes the frame of the face.',
    sub: 'The frame of the upper face',
    intro: 'The temples are easy to overlook, yet a hollow here changes the outline of the whole face and can make the brow look heavier. It is a common place for volume to go, especially in slimmer faces and after weight loss.',
    turn: 'Restoring the frame can make the eyes and brow look lighter without touching them.',
    causes: [
      ['Volume loss', 'The fat and soft tissue at the temple thin over time, leaving a dip.'],
      ['Changes in the bone', 'The bony frame around the eye changes with age, which can deepen the hollow.'],
      ['Low body fat', 'Very active or slim people often show temple hollowing earlier.'],
      ['Upper face support', 'The anchor above the outer brow helps hold the brow up. When it weakens, the brow can sit lower next to the hollow.'],
    ],
    prevent: [
      ['Protect the skin', 'Sunscreen up to the hairline protects this thin skin.'],
      ['Notice it early', 'A mild hollow needs much less to restore than a deep one.'],
      ['Treat the frame with the face', 'Look at the temples with the brow and cheek, not on their own.'],
    ],
  },
  {
    id: 'lines', slug: 'expression-lines', name: 'Expression Lines', short: 'Lines on the forehead, between the brows and around the eyes.',
    sub: 'From moving lines to resting ones',
    intro: 'Lines on the forehead, between the brows and at the outer corners of the eyes start as movement: they appear when you frown, raise your brows or smile, and they fade when your face relaxes. The turning point is when they stay at rest.',
    turn: 'A line that shows only when you move is treated differently from one that shows all the time.',
    causes: [
      ['Repeated expression', 'The same muscles fold the skin in the same places thousands of times, and each fold leaves a little more behind.'],
      ['Collagen and elastin decline', 'As the skin’s support fibres thin, it springs back less well after each fold.'],
      ['Sun exposure', 'Ultraviolet light breaks down collagen and is one of the strongest causes of visible ageing.'],
      ['Dry skin', 'Dehydrated skin makes existing lines look deeper than they are.'],
    ],
    prevent: [
      ['Daily broad-spectrum sunscreen', 'The most effective habit for keeping skin resilient, in every season.'],
      ['Hydration and barrier care', 'Well-hydrated skin looks smoother and recovers from movement more easily.'],
      ['Collagen-supporting skincare', 'Ingredients such as retinoids and vitamin C, chosen with professional advice, help maintain the skin over time.'],
    ],
  },
  {
    id: 'skin', slug: 'dull-and-uneven-skin', name: 'Dull & Uneven Skin', short: 'Skin that lacks glow, or looks uneven in tone or texture.',
    sub: 'Glow, tone and texture',
    intro: 'Skin quality is the layer everyone sees first. Dullness, uneven tone, enlarged pores and rough texture come from how the skin renews itself, how much water it holds and how much sun it has seen. The good news is that this layer responds well to steady care.',
    turn: 'Healthy skin makes every other treatment look better.',
    causes: [
      ['Slower renewal', 'As skin cells turn over more slowly, a duller layer stays on the surface.'],
      ['Dehydration', 'Skin that holds less water reflects less light and shows texture more.'],
      ['Sun and pigment', 'Sun exposure and hormones can cause uneven patches of colour.'],
      ['Lifestyle', 'Little sleep, smoking, pollution and stress all show in the skin.'],
    ],
    prevent: [
      ['Sunscreen, every morning', 'It prevents new pigment and protects collagen.'],
      ['A simple, steady routine', 'Gentle cleansing, a suitable active and a moisturiser work better than many products used now and then.'],
      ['Professional guidance', 'Medical-grade products chosen for your skin avoid irritation and wasted money.'],
    ],
  },
  {
    id: 'lips', slug: 'thin-or-uneven-lips', name: 'Thin or Uneven Lips', short: 'Lips that look thinner, flatter or less defined.',
    sub: 'Shape before size',
    intro: 'Lips naturally lose some volume and definition with time, and many people are born with lips that are slightly uneven. A good result is about balance with the rest of the face, not size.',
    turn: 'The aim is your own lips, a little more defined, not a new mouth.',
    causes: [
      ['Volume loss', 'The lips thin as their volume and the support around the mouth decrease.'],
      ['A softer border', 'The edge of the lip becomes less crisp, so the shape looks less defined.'],
      ['Lines around the mouth', 'Fine vertical lines can form above the lip, made deeper by dryness and sun.'],
      ['Natural asymmetry', 'Most faces are slightly uneven, and lips are no exception.'],
    ],
    prevent: [
      ['Lip balm with sun protection', 'Lips burn easily and have little natural protection.'],
      ['Hydrate', 'Dry lips look thinner and show lines more.'],
      ['Small changes', 'If you treat your lips, subtle and gradual keeps them looking like yours.'],
    ],
  },
  {
    id: 'chin', slug: 'under-the-chin', name: 'Fullness Under the Chin', short: 'Fullness or loose skin under the chin and along the neck.',
    sub: 'Fat, skin or support',
    intro: 'Fullness under the chin can come from a small pocket of fat, from skin that has loosened, or from support along the jaw letting go. It often runs in families and can show at any weight. Which one it is decides what will help.',
    turn: 'Fat and loose skin look alike from the front and need different treatments.',
    causes: [
      ['A pocket of fat', 'Some people store fat under the chin regardless of their weight.'],
      ['Loose skin', 'With age the skin of the neck loses firmness and can hang.'],
      ['Jawline support', 'When the anchors along the jaw loosen, the line between the jaw and the neck softens.'],
      ['Posture and genetics', 'The shape of the chin and neck is partly inherited, and looking down often can make it look fuller.'],
    ],
    prevent: [
      ['Care for the neck too', 'Sunscreen and skincare should not stop at the jaw.'],
      ['Stable weight', 'Large weight changes stretch the skin under the chin.'],
      ['Get it assessed', 'An exam tells fat from loose skin, which avoids the wrong treatment.'],
    ],
  },
  {
    id: 'hair', slug: 'thinning-hair', name: 'Thinning Hair', short: 'Hair that is thinner, sheds more or grows back less.',
    sub: 'Health first, then treatment',
    intro: 'Thinning hair is common in women and men. It can be inherited, hormonal, linked to stress or illness, or a sign of something your doctor should check, such as iron or thyroid levels. That is why we start by asking why it is happening.',
    turn: 'Some causes of hair loss are medical, so the first step may be your own doctor.',
    causes: [
      ['Genetics and hormones', 'Inherited thinning develops gradually and often follows a pattern.'],
      ['Stress and illness', 'A shock to the body can push many hairs into shedding at once, often months later.'],
      ['Nutrition', 'Low iron, protein or other nutrients can affect hair growth.'],
      ['Styling', 'Tight styles and heat can damage hair and the scalp over time.'],
    ],
    prevent: [
      ['See your doctor if it is sudden', 'Rapid or patchy loss should be checked medically.'],
      ['Gentle care', 'Avoid very tight styles and too much heat.'],
      ['Start early', 'Treatments for thinning work best while there is still hair to support.'],
    ],
  },
  {
    id: 'hands', slug: 'ageing-hands', name: 'Ageing Hands', short: 'Hands that look older than the face.',
    sub: 'Volume and skin',
    intro: 'Hands are in the sun every day and rarely get the same care as the face. As the back of the hand loses volume, veins and tendons show more, and sun spots and thin skin add to the look of age.',
    turn: 'Hands can give away age even when the face does not.',
    causes: [
      ['Volume loss', 'The back of the hand loses fat, so veins and tendons stand out.'],
      ['Sun damage', 'Years of sun cause spots and thinner skin.'],
      ['Dryness', 'Frequent washing strips the skin of moisture.'],
      ['Thinner skin', 'The skin itself becomes thinner and more fragile with age.'],
    ],
    prevent: [
      ['Sunscreen on your hands', 'Apply it when you do your face, and again after washing.'],
      ['Moisturise often', 'A good hand cream after washing protects the skin barrier.'],
      ['Gloves', 'Use them for cleaning and in cold weather.'],
    ],
  },
];
export const concernBySlug = Object.fromEntries(concernPages.map((c) => [c.slug, c]));
