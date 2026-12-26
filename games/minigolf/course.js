// Mini Golf course: nine original holes. Units: each hole is drawn in a 1 x 1.6 box, x to the
// right, y down; the tee is near the bottom and the cup near the top.
//   outline: the outer wall, a closed polygon (clockwise)
//   walls:   extra wall segments [x1, y1, x2, y2]
//   posts:   round bumpers [x, y, r]
//   ramps:   slopes { x, y, w, h, ax, ay } (ax, ay = how the slope accelerates a ball, units / s^2)
//   water:   ponds { x, y, w, h } (a ball that rolls in costs a stroke and goes back to where it was hit from)
//   sand:    traps { x, y, w, h } (heavy friction)
//   mill:    a windmill whose sails turn over the lanes { cx, cy, hub, len, arms, periodMs }
export const BOX = { w: 1, h: 1.6 };

const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export const HOLES = [
  {
    id: 1, par: 2, name: { en: 'Warm-up lane', hi: 'वॉर्म-अप लेन' },
    outline: rect(0.3, 0.12, 0.7, 1.5),
    walls: [], posts: [], ramps: [], water: [], sand: [],
    tee: [0.5, 1.34], cup: [0.5, 0.32],
  },
  {
    id: 2, par: 2, name: { en: 'Dogleg', hi: 'मुड़ा रास्ता' },
    outline: [[0.14, 0.14], [0.86, 0.14], [0.86, 0.56], [0.5, 0.56], [0.5, 1.5], [0.14, 1.5]],
    walls: [], posts: [[0.5, 0.56, 0.035]], ramps: [], water: [], sand: [],
    tee: [0.32, 1.34], cup: [0.72, 0.34],
  },
  {
    id: 3, par: 2, name: { en: 'The hill', hi: 'चढ़ाई' },
    outline: rect(0.26, 0.12, 0.74, 1.5),
    walls: [], posts: [],
    ramps: [{ x: 0.26, y: 0.62, w: 0.48, h: 0.3, ax: 0, ay: 1.5 }],
    water: [], sand: [],
    tee: [0.5, 1.34], cup: [0.5, 0.32],
  },
  {
    id: 4, par: 2, name: { en: 'Bumpers', hi: 'बंपर' },
    outline: [[0.3, 0.12], [0.7, 0.12], [0.86, 0.4], [0.86, 1.3], [0.7, 1.5], [0.3, 1.5], [0.14, 1.3], [0.14, 0.4]],
    walls: [],
    posts: [[0.36, 0.82, 0.055], [0.64, 0.82, 0.055], [0.5, 0.58, 0.05], [0.5, 1.06, 0.045]],
    ramps: [], water: [], sand: [],
    tee: [0.5, 1.36], cup: [0.5, 0.3],
  },
  {
    id: 5, par: 3, name: { en: 'Windmill', hi: 'पवनचक्की' },
    outline: rect(0.2, 0.12, 0.8, 1.5),
    walls: [[0.2, 0.76, 0.31, 0.76], [0.69, 0.76, 0.8, 0.76]],
    posts: [[0.5, 0.76, 0.05]],
    ramps: [], water: [], sand: [],
    mill: { cx: 0.5, cy: 0.76, hub: 0.05, len: 0.2, arms: 3, periodMs: 3600 },
    tee: [0.5, 1.34], cup: [0.5, 0.3],
  },
  {
    id: 6, par: 3, name: { en: 'Pond bridge', hi: 'तालाब का पुल' },
    outline: rect(0.14, 0.12, 0.86, 1.5),
    walls: [], posts: [], ramps: [],
    water: [{ x: 0.14, y: 0.7, w: 0.27, h: 0.22 }, { x: 0.59, y: 0.7, w: 0.27, h: 0.22 }],
    sand: [{ x: 0.62, y: 0.2, w: 0.2, h: 0.16 }],
    tee: [0.32, 1.34], cup: [0.5, 0.3],
  },
  {
    id: 7, par: 3, name: { en: 'Zigzag', hi: 'टेढ़ा-मेढ़ा' },
    outline: rect(0.14, 0.12, 0.86, 1.5),
    walls: [[0.14, 1.08, 0.6, 1.08], [0.4, 0.68, 0.86, 0.68]],
    posts: [], ramps: [], water: [], sand: [],
    tee: [0.3, 1.34], cup: [0.68, 0.32],
  },
  {
    id: 8, par: 3, name: { en: 'Downhill run', hi: 'ढलान' },
    outline: [[0.1, 0.12], [0.9, 0.12], [0.9, 0.9], [0.66, 1.5], [0.34, 1.5], [0.1, 0.9]],
    walls: [], posts: [[0.7, 0.4, 0.045]],
    ramps: [{ x: 0.1, y: 0.5, w: 0.8, h: 0.4, ax: 0, ay: -0.9 }],
    water: [{ x: 0.1, y: 0.42, w: 0.22, h: 0.3 }],
    sand: [{ x: 0.56, y: 0.16, w: 0.3, h: 0.16 }],
    tee: [0.5, 1.36], cup: [0.42, 0.28],
  },
  {
    id: 9, par: 4, name: { en: 'Grand finale', hi: 'आखिरी चुनौती' },
    outline: rect(0.14, 0.12, 0.86, 1.5),
    walls: [[0.14, 0.62, 0.31, 0.62], [0.69, 0.62, 0.86, 0.62]],
    posts: [[0.5, 0.62, 0.05], [0.3, 1.0, 0.04], [0.7, 1.0, 0.04]],
    ramps: [{ x: 0.31, y: 0.3, w: 0.38, h: 0.2, ax: 0, ay: 1.1 }],
    water: [{ x: 0.14, y: 0.74, w: 0.2, h: 0.14 }, { x: 0.66, y: 0.74, w: 0.2, h: 0.14 }],
    sand: [],
    mill: { cx: 0.5, cy: 0.62, hub: 0.05, len: 0.2, arms: 2, periodMs: 3000 },
    tee: [0.5, 1.36], cup: [0.5, 0.22],
  },
];
