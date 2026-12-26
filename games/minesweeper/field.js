// Mine field geometry and seeded layout. One seed per match: every player gets the same field, built
// around their own first tap so that tap is always safe and opens an area.
export const SIZES = { easy: { w: 9, h: 9, mines: 10 }, medium: { w: 12, h: 12, mines: 24 }, hard: { w: 16, h: 16, mines: 40 } };

export function neighbours(i, w, h) {
  const x = i % w;
  const y = Math.floor(i / w);
  const out = [];
  for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
    const nx = x + dx;
    const ny = y + dy;
    if ((dx || dy) && nx >= 0 && ny >= 0 && nx < w && ny < h) out.push(ny * w + nx);
  }
  return out;
}

function mulberry(seed) {
  let x = seed >>> 0;
  return () => {
    x = (x + 0x6D2B79F5) >>> 0;
    let t = x;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The mines for this seed and first tap: the same shuffled cell order for everyone, skipping the
// 3x3 around the tap. Returns { mine: bool[], num: number[] }.
export function layout(seed, first, w, h, mines) {
  const rnd = mulberry(seed);
  const order = Array.from({ length: w * h }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const safe = new Set([first, ...neighbours(first, w, h)]);
  const mine = new Array(w * h).fill(false);
  let placed = 0;
  for (const i of order) {
    if (placed >= mines) break;
    if (!safe.has(i)) { mine[i] = true; placed += 1; }
  }
  const num = mine.map((_, i) => neighbours(i, w, h).reduce((a, j) => a + (mine[j] ? 1 : 0), 0));
  return { mine, num };
}
