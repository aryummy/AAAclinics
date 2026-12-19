// The head's neutral state. Pages change these numbers; head.js eases to them.
export const REST = {
  x: 0, y: 0, scale: 1, yaw: 0, pitch: 0,
  hollow: 0, sag: 0,          // ageing: lost volume, dropped tissue
  lig: 0, vol: 0, lift: 0,    // marker drawing progress, 0 to 1
  open: 0,                    // how far the skin has turned clear over the cheek and temple, 0 to 1
  halo: 0, haloX: 0, haloY: 0, fog: 0, dark: 0, opacity: 1,
};
