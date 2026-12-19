// The product picture for each treatment, shown in a sand disc (components/Disc.astro).
// cut: [width, height] marks the clinic's own cut-out pack pictures (from aaaclinics.com). The others are unbranded
// still lifes, computer generated, 1200 by 1200; at: [x%, y%, zoom] moves in on the object. Prescription treatments have no picture on purpose.
export const products = {
  'dermal-fillers': { at: [56, 50, 1.45], alt: 'A prefilled glass syringe of clear gel' },
  sculptra: { cut: [900, 518], alt: 'Sculptra, as it is supplied' },
  radiesse: { cut: [764, 900], alt: 'Radiesse, as it is supplied' },
  'aptos-threads': { cut: [900, 548], alt: 'Aptos threads, as they are supplied' },
  'silhouette-soft': { alt: 'A fine clear thread with small cones along it and a needle at each end' },
  'pdo-threads': { at: [52, 50, 1.3], alt: 'Five fine needles, each carrying a hair-thin thread' },
  'skin-boosters': { at: [50, 60, 1.2], alt: 'Two small syringes of clear gel beside a glass vial' },
  nctf: { cut: [900, 565], alt: 'NCTF, as it is supplied' },
  pdrn: { cut: [324, 770], alt: 'A vial of PDRN' },
  prp: { alt: 'Two tubes of blood after spinning, golden plasma above the red cells' },
  exosomes: { cut: [812, 741], alt: 'Exosome vials, as they are supplied' },
  mesotherapy: { at: [52, 62, 1.25], alt: 'A row of small glass ampoules' },
  microneedling: { alt: 'A microneedling pen with a spare needle tip' },
  'chemical-peel': { at: [42, 60, 1.25], alt: 'An amber glass bottle, a glass dish and a fan brush' },
  'medical-skincare': { alt: 'A pump bottle, a dropper bottle and a cream jar' },
  'iv-therapy': { alt: 'A drip bag of pale yellow fluid on a hook' },
};
