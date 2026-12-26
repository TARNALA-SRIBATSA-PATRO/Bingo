// Spot the Difference: turns one generated scene into a pair with seeded differences. Pure.
import { makeScene, boxOf, overlaps, inside, CONTRAST, W, H } from '../scenes/scene.js';

export const HIT_HALF = 80; // half size of the smallest tap area, in picture units (44 px on a phone)
export const APART = 210; // centres of two differences are at least this far from each other
export const SHIFT = [46, 70];
export const TYPES = ['colour', 'missing', 'moved'];

const centreGap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function hitArea(boxes) {
  const x0 = Math.min(...boxes.map((b) => b.x - b.w / 2));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w / 2));
  const y0 = Math.min(...boxes.map((b) => b.y - b.h / 2));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h / 2));
  return {
    x: Math.round((x0 + x1) / 2),
    y: Math.round((y0 + y1) / 2),
    hw: Math.round(Math.max(HIT_HALF, (x1 - x0) / 2 + 12)),
    hh: Math.round(Math.max(HIT_HALF, (y1 - y0) / 2 + 12)),
  };
}

export const hits = (area, x, y) => Math.abs(x - area.x) <= area.hw && Math.abs(y - area.y) <= area.hh;

function tryMove(item, others, rng) {
  for (let t = 0; t < 12; t += 1) {
    const dist = SHIFT[0] + Math.floor(rng() * (SHIFT[1] - SHIFT[0] + 1));
    const dir = Math.floor(rng() * 4);
    const moved = [...item];
    moved[1] += dir === 0 ? dist : dir === 1 ? -dist : 0;
    moved[2] += dir === 2 ? dist : dir === 3 ? -dist : 0;
    const box = boxOf(moved);
    if (inside(box) && !others.some((o) => overlaps(o, box))) return moved;
  }
  return null;
}

// Returns { theme, n, left, right, diffs: [{ type, x, y, hw, hh }] } or null if this scene has no
// room for `count` differences.
function pair(scene, count, rng) {
  const items = scene.items;
  const boxes = items.map(boxOf);
  const order = items.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const chosen = [];
  for (const i of order) {
    const b = boxes[i];
    if (Math.min(b.w, b.h) < 34 || b.x < 0 || b.y < 0 || b.x > W || b.y > H) continue;
    if (chosen.some((j) => centreGap(boxes[j], b) < APART)) continue;
    chosen.push(i);
    if (chosen.length === count) break;
  }
  if (chosen.length < count) return null;
  const left = items.map((it) => [...it]);
  const right = items.map((it) => [...it]);
  const diffs = [];
  chosen.forEach((i, k) => {
    let type = TYPES[(k + Math.floor(rng() * 3)) % 3];
    const side = rng() < 0.5 ? left : right;
    let areas = [boxes[i]];
    if (type === 'moved') {
      const moved = tryMove(items[i], boxes.filter((_, j) => j !== i), rng);
      if (moved) { side[i] = moved; areas = [boxes[i], boxOf(moved)]; } else type = 'colour';
    }
    if (type === 'missing') side[i] = null;
    if (type === 'colour') side[i][4] = CONTRAST[items[i][4]][Math.floor(rng() * 2)];
    diffs.push({ type, ...hitArea(areas) });
  });
  return { theme: scene.theme, n: scene.n, left: left.filter(Boolean), right: right.filter(Boolean), diffs };
}

export function makePair(rng, theme, count) {
  for (let t = 0; t < 60; t += 1) {
    const out = pair(makeScene(rng, theme), count, rng);
    if (out) return out;
  }
  throw new Error('no picture pair');
}
