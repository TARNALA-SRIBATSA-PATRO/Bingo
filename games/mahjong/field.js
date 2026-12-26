// Mahjong solitaire board logic: three original 144-tile layouts, the free-tile rule, solvable
// dealing by reverse placement and shuffling, and the pair scoring shared by the bot and the hint.
// Coordinates are in half tiles (a tile is 2 x 2), z is the layer.
export const TILES = 144;
export const PAIRS = 72;
export const FACES = 42;
// Stands in a player's view for the face of a tile that cannot be seen. The tile is still there
// (>= 0), it just matches nothing.
export const HIDDEN = 99;

// Faces 0-8 circles, 9-17 bamboo, 18-26 numbers, 27-30 winds, 31-33 dragons, 34-37 flowers, 38-41 seasons.
export const group = (f) => (f < 34 ? f : f < 38 ? 34 : 35);
export const matches = (a, b) => a >= 0 && b >= 0 && a < FACES && b < FACES && group(a) === group(b);

// Rectangles of tiles: [layer, column, row, columns, rows]; columns and rows may be halves.
const LAYOUTS = {
  temple: [
    [0, 2, 0, 8, 1], [0, 2, 7, 8, 1], [0, 1, 1, 10, 1], [0, 1, 6, 10, 1], [0, 1, 2, 10, 1], [0, 1, 5, 10, 1],
    [0, 0, 3, 12, 2],
    [1, 3, 1, 6, 6], [2, 4, 2, 4, 4], [3, 4, 3, 4, 2], [4, 5, 3, 2, 2],
  ],
  fort: [
    [0, 0, 0, 4, 1], [0, 6, 0, 4, 1], [0, 0, 7, 4, 1], [0, 6, 7, 4, 1], [0, 0, 1, 10, 6],
    [1, 0, 0, 4, 1], [1, 6, 0, 4, 1], [1, 0, 7, 4, 1], [1, 6, 7, 4, 1], [1, 0, 1, 1, 6], [1, 9, 1, 1, 6],
    [1, 1, 1, 1, 1], [1, 8, 1, 1, 1], [1, 1, 6, 1, 1], [1, 8, 6, 1, 1], [1, 4, 3, 2, 2],
    [2, 0, 0, 2, 2], [2, 8, 0, 2, 2], [2, 0, 6, 2, 2], [2, 8, 6, 2, 2],
    [3, 0, 0, 2, 2], [3, 8, 0, 2, 2], [3, 0, 6, 2, 2], [3, 8, 6, 2, 2],
  ],
  bridge: [
    [0, 0, 0, 3, 8], [0, 9, 0, 3, 8], [0, 3, 2, 6, 4],
    [1, 0, 1, 3, 6], [1, 9, 1, 3, 6], [1, 3, 3, 6, 2],
    [2, 0.5, 2, 2, 4], [2, 9.5, 2, 2, 4], [2, 5, 3, 2, 2],
    [3, 1, 3, 1, 2], [3, 10, 3, 1, 2],
  ],
};
export const LAYOUT_IDS = Object.keys(LAYOUTS);

const cache = {};
export function geometry(id) {
  if (cache[id]) return cache[id];
  const rects = LAYOUTS[id] || LAYOUTS.temple;
  const pos = [];
  for (const [z, col, row, w, h] of rects) {
    for (let r = 0; r < h; r += 1) for (let c = 0; c < w; c += 1) pos.push({ x: (col + c) * 2, y: (row + r) * 2, z });
  }
  pos.sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x);
  const above = pos.map(() => []);
  const left = pos.map(() => []);
  const right = pos.map(() => []);
  pos.forEach((p, i) => pos.forEach((q, j) => {
    if (i === j || Math.abs(q.y - p.y) >= 2) return;
    if (q.z === p.z + 1 && Math.abs(q.x - p.x) < 2) above[i].push(j);
    if (q.z === p.z && q.x === p.x - 2) left[i].push(j);
    if (q.z === p.z && q.x === p.x + 2) right[i].push(j);
  }));
  cache[id] = {
    pos, above, left, right,
    w: Math.max(...pos.map((p) => p.x)) + 2,
    h: Math.max(...pos.map((p) => p.y)) + 2,
    d: Math.max(...pos.map((p) => p.z)) + 1,
  };
  return cache[id];
}

// Free: nothing on top, and at least one long side open. `has(i)` says whether tile i is still there.
export function isFree(g, has, i) {
  return has(i) && !g.above[i].some(has) && (!g.left[i].some(has) || !g.right[i].some(has));
}

// Hidden: tiles on higher layers lie over the whole face (each of its four half-tile quarters). A
// partly covered tile can still be seen, so it keeps its face.
export function isHidden(g, has, i) {
  const p = g.pos[i];
  return [[0, 0], [1, 0], [0, 1], [1, 1]].every(([dx, dy]) => g.pos.some((q, j) => q.z > p.z && has(j)
    && p.x + dx >= q.x && p.x + dx < q.x + 2 && p.y + dy >= q.y && p.y + dy < q.y + 2));
}

export function visibleTiles(g, tiles) {
  const has = (i) => tiles[i] >= 0;
  return tiles.map((f, i) => (f >= 0 && isHidden(g, has, i) ? HIDDEN : f));
}

export function freeTiles(g, tiles) {
  const has = (i) => tiles[i] >= 0;
  const out = [];
  for (let i = 0; i < tiles.length; i += 1) if (isFree(g, has, i)) out.push(i);
  return out;
}

export function openPairs(g, tiles) {
  const free = freeTiles(g, tiles);
  const out = [];
  for (let i = 0; i < free.length; i += 1) {
    for (let j = i + 1; j < free.length; j += 1) if (matches(tiles[free[i]], tiles[free[j]])) out.push([free[i], free[j]]);
  }
  return out;
}

// An order in which the tiles at `spots` could all be taken off in free pairs, or null.
export function peel(g, spots, rng, tries = 300) {
  for (let t = 0; t < tries; t += 1) {
    const left = new Set(spots);
    const has = (i) => left.has(i);
    const order = [];
    while (left.size) {
      const free = [...left].filter((i) => isFree(g, has, i));
      if (free.length < 2) break;
      // Taking high and crowded tiles first makes dead ends much rarer.
      const take = () => {
        const w = free.map((i) => 1 + g.pos[i].z * 3 + (g.left[i].some(has) || g.right[i].some(has) ? 1 : 0));
        let r = rng() * w.reduce((a, b) => a + b, 0);
        let k = 0;
        while (k < w.length - 1 && r >= w[k]) { r -= w[k]; k += 1; }
        return free.splice(k, 1)[0];
      };
      const a = take();
      const b = take();
      left.delete(a);
      left.delete(b);
      order.push([a, b]);
    }
    if (!left.size) return order;
  }
  return null;
}

function mix(arr, rng) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// The 72 matching pairs of a full set.
function fullSet(rng) {
  const pairs = [];
  for (let f = 0; f < 34; f += 1) pairs.push([f, f], [f, f]);
  for (const from of [34, 38]) {
    const four = mix([from, from + 1, from + 2, from + 3], rng);
    pairs.push([four[0], four[1]], [four[2], four[3]]);
  }
  return mix(pairs, rng);
}

// A solvable deal: find a removal order for the empty layout, then lay a matching pair on each step.
export function deal(layout, rng) {
  const g = geometry(layout);
  const all = g.pos.map((_, i) => i);
  let order = null;
  while (!order) order = peel(g, all, rng);
  const pairs = fullSet(rng);
  const tiles = new Array(g.pos.length).fill(-1);
  order.forEach(([a, b], k) => { [tiles[a], tiles[b]] = pairs[k]; });
  return { tiles, order };
}

// The remaining faces laid out again on the remaining spots, solvable. null when the shape itself
// cannot be cleared (for example one tile resting on the last other one).
export function reshuffle(layout, tiles, rng) {
  const g = geometry(layout);
  const spots = [];
  const groups = {};
  tiles.forEach((f, i) => {
    if (f < 0) return;
    spots.push(i);
    (groups[group(f)] ||= []).push(f);
  });
  const order = peel(g, spots, rng);
  if (!order) return null;
  const pairs = [];
  for (const faces of Object.values(groups)) {
    mix(faces, rng);
    for (let i = 0; i + 1 < faces.length; i += 2) pairs.push([faces[i], faces[i + 1]]);
  }
  mix(pairs, rng);
  const out = new Array(tiles.length).fill(-1);
  order.forEach(([a, b], k) => { [out[a], out[b]] = pairs[k]; });
  return out;
}

// Can the spots left be cleared at all? (Geometry only, the same answer every time.)
export function canClear(layout, tiles) {
  let a = 7;
  const rng = () => { a = (a * 48271) % 2147483647; return a / 2147483647; };
  const spots = [];
  tiles.forEach((f, i) => { if (f >= 0) spots.push(i); });
  return !!peel(geometry(layout), spots, rng, 40);
}

// The open pair a weighted rule of thumb likes best. Reads only the faces of uncovered tiles.
export function bestPair(layout, tiles, weights, pairs = openPairs(geometry(layout), tiles)) {
  const g = geometry(layout);
  const has = (i) => tiles[i] >= 0;
  const freeNow = new Set(freeTiles(g, tiles));
  const shown = {};
  const open = {};
  tiles.forEach((f, i) => {
    if (f < 0 || g.above[i].some(has)) return;
    shown[group(f)] = (shown[group(f)] || 0) + 1;
    if (freeNow.has(i)) open[group(f)] = (open[group(f)] || 0) + 1;
  });
  const rowLength = (i) => {
    let n = 1;
    for (const side of [g.left, g.right]) {
      let k = i;
      for (;;) {
        k = side[k].find(has);
        if (k === undefined) break;
        n += 1;
      }
    }
    return n;
  };
  let best = null;
  let top = -Infinity;
  for (const [a, b] of pairs) {
    const gone = (i) => has(i) && i !== a && i !== b;
    const near = new Set();
    for (const i of [a, b]) {
      for (const j of [...g.left[i], ...g.right[i]]) near.add(j);
      const p = g.pos[i];
      g.pos.forEach((q, j) => { if (q.z === p.z - 1 && Math.abs(q.x - p.x) < 2 && Math.abs(q.y - p.y) < 2) near.add(j); });
    }
    let freed = 0;
    for (const j of near) if (gone(j) && !freeNow.has(j) && isFree(g, gone, j)) freed += 1;
    const kind = group(tiles[a]);
    const f = [
      g.pos[a].z + g.pos[b].z,
      freed,
      rowLength(a) + rowLength(b),
      open[kind] >= 4 ? 1 : 0,
      open[kind] === 3 ? 1 : 0,
      shown[kind] - 2,
    ];
    const score = f.reduce((s, v, k) => s + v * (weights[k] || 0), 0);
    if (score > top) { top = score; best = [a, b]; }
  }
  return best;
}
