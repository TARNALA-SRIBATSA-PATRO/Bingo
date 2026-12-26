// Original procedurally generated pictures (Indian village, market, festival night, kite day,
// rangoli floor), shared by Jigsaw and Spot the Difference. Pure data: a scene is
// { theme, n, items }, where n seeds the painter's background detail and every item is
// [kind, x, y, scalePercent, colour, degrees] with (x, y) its centre in a W x H picture.
// The painter (client/src/games/scenes/paint.js) turns the data into pixels.
export const W = 1200;
export const H = 900;

// Base size [w, h] of every object at 100 percent. The order is the kind number: only append.
export const KINDS = ['sun', 'cloud', 'bird', 'kite', 'tree', 'palm', 'hut', 'house', 'cow', 'elephant', 'peacock', 'pot',
  'basket', 'diya', 'lantern', 'firework', 'flower', 'auto', 'stall', 'boat', 'fish', 'balloon', 'sweets', 'petal', 'paisley', 'mandala'];
export const SIZE = {
  sun: [110, 110], cloud: [160, 76], bird: [58, 34], kite: [74, 110], tree: [150, 180], palm: [120, 190],
  hut: [150, 130], house: [180, 170], cow: [130, 90], elephant: [170, 130], peacock: [120, 100], pot: [60, 70],
  basket: [96, 72], diya: [62, 54], lantern: [58, 100], firework: [120, 120], flower: [56, 56], auto: [150, 112],
  stall: [210, 190], boat: [130, 92], fish: [64, 34], balloon: [68, 112], sweets: [90, 62], petal: [46, 84],
  paisley: [60, 84], mandala: [110, 110],
};
export const COLOURS = 8; // red, orange, marigold, green, blue, purple, cream, teal
// Replacement colours that are clearly different from each original.
export const CONTRAST = [[3, 4], [4, 3], [5, 4], [0, 5], [2, 0], [2, 3], [4, 0], [0, 2]];
export const THEMES = ['village', 'market', 'diwali', 'kites', 'rangoli'];

export function boxOf(item) {
  const [w, h] = SIZE[KINDS[item[0]]];
  let bw = (w * item[3]) / 100;
  let bh = (h * item[3]) / 100;
  const a = ((item[5] || 0) * Math.PI) / 180;
  if (a) {
    const c = Math.abs(Math.cos(a));
    const s = Math.abs(Math.sin(a));
    [bw, bh] = [bw * c + bh * s, bw * s + bh * c];
  }
  return { x: item[1], y: item[2], w: bw, h: bh };
}

export function overlaps(a, b, pad = 0) {
  return Math.abs(a.x - b.x) * 2 < a.w + b.w + pad * 2 && Math.abs(a.y - b.y) * 2 < a.h + b.h + pad * 2;
}

export const inside = (b) => b.x - b.w / 2 >= 4 && b.y - b.h / 2 >= 4 && b.x + b.w / 2 <= W - 4 && b.y + b.h / 2 <= H - 4;

// Zones: [kinds, count, y0, y1, colours, scale0, scale1]. y is the range of object centres.
const ZONES = {
  village: [
    [['sun'], 1, 80, 120, [2], 100, 115],
    [['cloud'], 4, 60, 250, [6], 75, 115],
    [['kite'], 3, 80, 270, [0, 2, 4, 5], 80, 100],
    [['bird'], 6, 50, 300, [0, 1, 4, 5], 90, 130],
    [['hut'], 4, 410, 520, [0, 1, 2, 4], 85, 110],
    [['tree', 'palm'], 5, 390, 520, [3, 7, 1], 80, 105],
    [['cow', 'elephant', 'peacock'], 6, 580, 690, [0, 1, 4, 5, 6, 7], 80, 105],
    [['boat'], 2, 790, 820, [0, 2, 5], 85, 105],
    [['fish'], 5, 810, 872, [1, 2, 0], 90, 120],
    [['pot', 'flower'], 14, 520, 735, [0, 1, 2, 4, 5], 80, 115],
  ],
  market: [
    [['sun'], 1, 70, 90, [2], 85, 95],
    [['cloud'], 3, 50, 150, [6], 70, 100],
    [['kite', 'bird'], 6, 60, 200, [0, 1, 2, 3, 4, 5], 75, 100],
    [['stall'], 4, 420, 445, [0, 3, 4, 5, 7], 100, 115],
    [['lantern', 'balloon'], 5, 250, 330, [0, 1, 2, 4, 5], 70, 90],
    [['auto'], 2, 640, 680, [2, 3, 4], 95, 115],
    [['cow', 'elephant'], 2, 640, 720, [6, 1, 7], 90, 100],
    [['basket'], 7, 570, 850, [0, 1, 2, 3, 5], 90, 120],
    [['pot', 'flower', 'sweets'], 18, 560, 860, [0, 1, 2, 4, 5, 7], 80, 115],
  ],
  diwali: [
    [['sun'], 1, 80, 120, [6], 80, 95],
    [['firework'], 9, 80, 290, [0, 1, 2, 3, 4, 5, 7], 70, 115],
    [['lantern'], 8, 190, 330, [0, 1, 2, 3, 5], 75, 100],
    [['house'], 5, 470, 500, [0, 1, 4, 5, 7], 95, 110],
    [['mandala'], 3, 700, 780, [0, 2, 4, 5], 90, 120],
    [['sweets', 'pot'], 8, 640, 850, [0, 1, 2, 3, 4, 5], 90, 115],
    [['diya'], 14, 600, 862, [0, 1, 2, 4, 5], 90, 120],
    [['flower'], 10, 610, 862, [0, 1, 2, 5, 6], 75, 110],
  ],
  kites: [
    [['sun'], 1, 80, 120, [2], 100, 120],
    [['cloud'], 6, 60, 500, [6], 75, 120],
    [['kite'], 18, 80, 540, [0, 1, 2, 3, 5, 7], 85, 135],
    [['balloon'], 3, 100, 500, [0, 2, 5], 75, 100],
    [['bird'], 9, 50, 560, [0, 1, 5, 6], 85, 130],
    [['house'], 5, 690, 720, [0, 1, 2, 4, 5], 90, 105],
    [['pot', 'flower', 'lantern'], 9, 820, 860, [0, 1, 2, 3, 4], 80, 100],
  ],
};

function add(items, taken, item, pad = 6) {
  const b = boxOf(item);
  if (!inside(b) || taken.some((t) => overlaps(t, b, pad))) return false;
  items.push(item);
  taken.push(b);
  return true;
}

function rangoli(rng, pickOf, int) {
  const items = [];
  const taken = [];
  const palette = [0, 1, 2, 3, 4, 5, 7];
  add(items, taken, [KINDS.indexOf('mandala'), W / 2, H / 2, 170, pickOf(palette), 0]);
  const rings = [[150, 8, 'petal', 100], [250, 12, 'paisley', 100], [345, 18, 'flower', 115], [405, 28, 'diya', 100]];
  for (const [r, count, kind, scale] of rings) {
    const a0 = rng() * Math.PI * 2;
    for (let i = 0; i < count; i += 1) {
      const a = a0 + (i / count) * Math.PI * 2;
      const deg = kind === 'petal' || kind === 'paisley' ? Math.round((a * 180) / Math.PI + 90) % 360 : 0;
      add(items, taken, [KINDS.indexOf(kind), Math.round(W / 2 + Math.cos(a) * r * 1.12), Math.round(H / 2 + Math.sin(a) * r), scale, pickOf(palette), deg], 2);
    }
  }
  // The corners outside the circle.
  for (let i = 0; i < 90; i += 1) {
    const kind = pickOf(['mandala', 'diya', 'flower', 'paisley', 'peacock', 'lantern', 'pot']);
    const x = rng() < 0.5 ? int(40, 250) : int(950, 1160);
    add(items, taken, [KINDS.indexOf(kind), x, int(40, 860), int(80, 110), pickOf(palette), 0]);
  }
  return items;
}

export function makeScene(rng, theme) {
  const int = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const pickOf = (list) => list[Math.floor(rng() * list.length)];
  const name = THEMES.includes(theme) ? theme : pickOf(THEMES);
  const n = int(1, 1e6);
  if (name === 'rangoli') return { theme: name, n, items: rangoli(rng, pickOf, int) };
  const items = [];
  const taken = [];
  for (const [kinds, count, y0, y1, colours, s0, s1] of ZONES[name]) {
    for (let i = 0; i < count; i += 1) {
      for (let t = 0; t < 40; t += 1) {
        const kind = KINDS.indexOf(pickOf(kinds));
        const item = [kind, int(40, W - 40), int(y0, y1), int(s0, s1), pickOf(colours), 0];
        if (add(items, taken, item)) break;
      }
    }
  }
  return { theme: name, n, items };
}
