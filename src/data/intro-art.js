// The three arrows on the Lift card of the LVL app's opening (components/app/IntroArt.astro), in the 740 x 925 units of the card's photo.
// One place for them, because two things are made from each curve: the line that is drawn (IntroArt.astro), and the keyframes that carry
// its head along it (tools/intro_heads.mjs writes those into styles/app-patient.css). Change a curve here, then run: node tools/intro_heads.mjs --write
// (tests/app.test.mjs fails if the stylesheet was not made again).
//   pts  the four points of one cubic curve, tail first   t  when it starts   dur  how long it draws
// The brow arrow stops on the temple, well short of the hairline (which is near x 375 at its height), and its tail starts beside the bright
// patch at the outer corner of the eye, not on it: a pale line on a white highlight has nothing to show against.
export const arrows = [
  { name: 'jaw', pts: [[250, 592], [316, 592], [396, 556], [438, 476]], t: '0s', dur: '1.1s' },
  { name: 'cheek', pts: [[270, 480], [320, 462], [366, 408], [384, 332]], t: '.3s', dur: '1s' },
  { name: 'brow', pts: [[328, 322], [336, 292], [343, 256], [344, 222]], t: '.6s', dur: '.8s' },
];
export const curveOf = (pts) => `M${pts[0]} C${pts[1]} ${pts[2]} ${pts[3]}`;
