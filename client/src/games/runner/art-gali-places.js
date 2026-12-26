// Gali Runner places: the run travels through recognisable parts of a village, one every 150-300 m,
// in a seeded order (the daily track is the same for everyone): the government school, the temple,
// the weekly haat, the railway (a halt station and a level crossing, the line swings close to the
// road and a train comes through), the banyan chaupal and panchayat ghar, the farms (well, tube
// well, tractor and trolley, mustard), the river ghat and the hills (mountains rise behind). The
// first 100 m stay a plain village for onboarding.
//
// Big landmarks are sprites like the rest (painted once into a cached canvas by the renderer, at a
// higher resolution cap); the mountains are one cached canvas per theme and size.
import { mix, light, shade, css as C } from './palette.js';
import { line, circ, oval, poly, vgrad, rng, roles, hash3 } from './paint.js';

// ---- the seeded sequence of stretches --------------------------------------------------------------

export const KINDS = ['start', 'school', 'temple', 'haat', 'rail', 'chaupal', 'farm', 'ghat', 'hills'];
export const K = Object.fromEntries(KINDS.map((k, i) => [k, i]));
// Each place lasts 300-500 m; the next blends in over its first ~50 m (zoneBlend).
const LEN = [0, [300, 420], [300, 400], [320, 450], [340, 470], [300, 400], [340, 500], [320, 480], [360, 500]];
const START = 100;
const N = 320; // about 75 km of track, far beyond any run
const tables = new Map();

// Per seed: stretch starts (metres), kinds and the landmark side, built once.
export function table(seed) {
  const sd = seed | 0;
  let t = tables.get(sd);
  if (t) return t;
  if (tables.size > 6) tables.clear();
  const z0 = new Float64Array(N + 1);
  const kind = new Uint8Array(N);
  const side = new Int8Array(N);
  z0[0] = 0; kind[0] = K.start; side[0] = 1;
  let z = START;
  let i = 1;
  let p1 = 0; let p2 = 0;
  for (let cycle = 0; i < N; cycle++) {
    // A shuffled round of every place (a bag): a place comes back only after at least two others,
    // so no landmark repeats within ~600 m.
    const order = [1, 2, 3, 4, 5, 6, 7, 8];
    for (let k = order.length - 1; k > 0; k--) {
      const j = hash3(cycle * 16 + k, 0x9a1, sd) % (k + 1);
      const tmp = order[k]; order[k] = order[j]; order[j] = tmp;
    }
    for (let p = 0; p < 2; p++) {
      if (order[p] !== p1 && order[p] !== p2) continue;
      for (let q = 2; q < order.length; q++) if (order[q] !== p1 && order[q] !== p2) { const tmp = order[p]; order[p] = order[q]; order[q] = tmp; break; }
    }
    for (let k = 0; k < order.length && i < N; k++, i++) {
      const kd = order[k];
      const h = hash3(i, 0x9b3, sd);
      z0[i] = z;
      kind[i] = kd;
      side[i] = kd === K.rail ? 1 : kd === K.ghat ? -1 : (h & 1 ? 1 : -1);
      const [a, b] = LEN[kd];
      z += a + ((h >>> 4) % 1000) / 1000 * (b - a);
      p2 = p1; p1 = kd;
    }
  }
  z0[N] = z;
  t = { z0, kind, side, n: N, cur: 0 };
  tables.set(sd, t);
  return t;
}

// Index of the stretch holding z. A cursor makes nearby lookups O(1).
export function idx(t, z) {
  let c = t.cur;
  while (c > 0 && t.z0[c] > z) c--;
  while (c + 1 < t.n && t.z0[c + 1] <= z) c++;
  t.cur = c;
  return c;
}

// Ground zone for one side of a stretch: [landmark side, other side].
const ZONES = [
  ['village', 'village'], // start
  ['village', 'fields'], // school
  ['village', 'pond'], // temple: the temple tank opposite
  ['haat', 'haat'],
  ['village', 'village'], // rail (the right side is open land with the line)
  ['village', 'village'], // chaupal
  ['fields', 'fields'], // farm
  ['river', 'village'], // ghat (always on the left)
  ['grove', 'fields'], // hills
];
export function zoneAt(t, i, side) { return ZONES[t.kind[i]][side === t.side[i] ? 0 : 1]; }
// Zone at z with a ~50 m dithered blend into each new place (h: the item's hash), never a hard cut.
export function zoneBlend(t, z, side, h) {
  const i = idx(t, z);
  const d = z - t.z0[i];
  const j = i > 0 && d < 50 && (h % 50) >= d ? i - 1 : i;
  return j === 0 ? 'village' : zoneAt(t, j, side);
}

// Landmark footprints, where ordinary scenery keeps clear: [dz, which side (1 landmark, -1 other,
// 0 both), metres before, metres after].
const FOOT = [
  [],
  [[45, 1, 24, 6], [262, 1, 6, 4]],
  [[45, 1, 16, 5], [255, 1, 6, 3]],
  [[35, 0, 14, 4], [62, 0, 14, 4], [90, 0, 14, 4], [215, 0, 14, 4], [242, 0, 14, 4]],
  [],
  [[40, 1, 14, 5], [58, -1, 14, 5]],
  [[30, 1, 6, 3], [70, -1, 8, 3], [112, 1, 9, 3]],
  [[45, 1, 10, 4]],
  [],
];
export const RAIL_KIND = 4;
export function blocked(t, i, z, side, band) {
  const kd = t.kind[i];
  const z0 = t.z0[i];
  // The railway side stays open land (mid and far bands) all along a rail stretch.
  if (kd === K.rail && side > 0 && band > 0) return true;
  const f = FOOT[kd];
  for (let k = 0; k < f.length; k++) {
    const e = f[k];
    if (e[1] !== 0 && (e[1] > 0) !== (side === t.side[i])) continue;
    const lz = z0 + e[0];
    if (z > lz - e[2] && z < lz + e[3]) return true;
  }
  return false;
}

// The railway runs at x = 20, and swings in to x = 11 along a rail stretch.
export const RAIL_FAR = 20;
const RAIL_NEAR = 11;
const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
export function railX(t, z) {
  const i = idx(t, z);
  if (t.kind[i] !== K.rail) return RAIL_FAR;
  const a = t.z0[i]; const b = t.z0[i + 1];
  const e = Math.min(ease((z - a - 8) / 55), ease((b - 8 - z) / 55));
  return RAIL_FAR - (RAIL_FAR - RAIL_NEAR) * e;
}

// Trains through a rail stretch: one starts as the camera nears the stretch (and another every
// ~450 m in a long one), so it passes close by. Returns the trigger point or -1.
export function railTrigger(t, camZ) {
  const i = idx(t, camZ + 60);
  for (let j = i; j >= Math.max(1, i - 1); j--) {
    if (t.kind[j] !== K.rail) continue;
    const a = t.z0[j]; const b = t.z0[j + 1];
    for (let zt = a - 50 + Math.floor((camZ - (a - 50)) / 450) * 450; zt >= a - 50; zt -= 450) {
      if (zt <= camZ && zt < b - 60) return zt;
    }
  }
  return -1;
}

// How far the mountains have risen at the camera: 0 on the plains, 1 in the middle of the hills.
export function hillsAt(t, camZ) {
  const z = camZ + 50;
  const i = idx(t, z);
  let e = 0;
  for (let j = Math.max(1, i - 1); j <= Math.min(t.n - 1, i + 1); j++) {
    if (t.kind[j] !== K.hills) continue;
    const a = t.z0[j]; const b = t.z0[j + 1];
    e = Math.max(e, Math.min(ease((z - a + 30) / 90), ease((b + 20 - z) / 80)));
  }
  return e;
}

// ---- landmark placement ---------------------------------------------------------------------------

// Emits the set piece of stretch i (only the parts inside [zNear, zFar]).
export function places(t, i, zNear, zFar, emit, TI, G, lite, EDGE) {
  const kd = t.kind[i];
  const z0 = t.z0[i];
  const s = t.side[i];
  const h = hash3(i, 0x9c7, 0);
  const put = (dz, name, x, v = h) => { const z = z0 + dz; if (z >= zNear && z <= zFar) emit(z, TI[name], x, v); };
  switch (kd) {
    case K.school:
      put(45, 'school', s * 10.6);
      put(40, 'pupils', s * (EDGE + 0.9), h);
      put(31, 'pupils', s * (EDGE + 1.2), h + 1);
      put(24, 'wallad', s * 7.6, h);
      if (!lite) put(52, 'pupils', -s * (EDGE + 0.8), h + 2);
      put(262, 'wallad', s * 7.6, h + 1);
      put(255, 'pupils', s * (EDGE + 1.0), h + 3);
      break;
    case K.temple:
      put(45, 'temple', s * 8.4);
      put(38, 'flowers', s * (EDGE + 1.1));
      put(62, 'peepal', s * 9.2, 1);
      put(30, 'shrine', -s * (EDGE + 0.9));
      put(255, 'flowers', s * (EDGE + 1.2));
      break;
    case K.haat:
      for (let k = 0; k < 5; k++) {
        const dz = k < 3 ? 35 + k * 27 : 215 + (k - 3) * 27;
        put(dz, 'haatrow', s * 9.6, h + k);
        put(dz + 8, 'haatrow', -s * 9.6, h + k + 3);
        put(dz - 5, 'vegseller', (k % 2 ? s : -s) * (EDGE + 0.9), h + k);
      }
      break;
    case K.rail: {
      put(55, 'station', RAIL_NEAR + 8.4);
      put(48, 'signal', RAIL_NEAR - 2.6);
      put(160, 'gate', 6.2);
      put(150, 'walker', EDGE + 0.9, 2);
      put(175, 'cyclist', EDGE + 1.2, 1);
      break;
    }
    case K.chaupal:
      put(40, 'banyan', s * 8.6, 4);
      put(34, 'elder', s * (EDGE + 1.0), 1);
      put(36, 'hookah', s * (EDGE + 2.6), h);
      put(58, 'panchayat', -s * 9.6);
      put(52, 'pump', -s * (EDGE + 0.9));
      break;
    case K.farm:
      put(30, 'well', s * 7.4);
      put(70, 'tubewell', -s * 8.0);
      put(112, 'trolley', s * 8.4);
      put(90, 'plough', -s * 9.0);
      put(140, 'scarecrow', s * 7.6);
      put(240, 'tractor', -s * 8.6);
      put(300, 'haystack', s * 8.0);
      break;
    case K.ghat:
      put(45, 'ghat', -14.2);
      put(41, 'chhatri', -12.4);
      put(50, 'shrine', -12.2);
      put(240, 'boat', -18.5, 5);
      put(38, 'dhobi', -(EDGE + 1.0), h);
      break;
    case K.hills:
      for (let k = 0; k < 9; k++) put(26 + k * 40, 'hillock', (k % 2 ? -1 : 1) * (17 + (k % 3)), h + k);
      put(20, 'milestone', EDGE + 0.5);
      put(60, 'shepherd', -s * (EDGE + 1.1), h);
      put(95, 'rocks', s * (EDGE + 1.6), h);
      put(140, 'rocks', -s * (EDGE + 1.8), h + 1);
      break;
    default:
  }
}

// ---- painters (metres; origin bottom centre, y up) --------------------------------------------------

export function addPlaces(S, H) {
  const { person, beast, canopy, bikeSide, zebu } = H;
  const fill = (g, c) => { g.fillStyle = typeof c === 'string' ? c : C(c); g.fill(); };
  const rect = (g, x, y, w, h, c) => { g.fillStyle = typeof c === 'string' ? c : C(c); g.fillRect(x, y, w, h); };
  // Painted lettering, abstract: short strokes in rows (no real words).
  const letters = (g, x0, y0, w, rows, col, seed) => {
    const r = rng(seed);
    g.fillStyle = C(col);
    for (let k = 0; k < rows; k++) {
      let x = x0;
      const y = y0 - k * 0.2;
      while (x < x0 + w - 0.08) { const lw = 0.06 + r() * 0.16; if (x + lw > x0 + w) break; g.fillRect(x, y, lw, 0.1); x += lw + 0.04 + (r() < 0.2 ? 0.1 : 0); }
    }
  };
  const uniform = (R) => ({ top: light(R.sky, 0.15), bottom: R.navy });
  const tricolour = (g, R, x, y, fr) => {
    const w = 1.3; const hb = 0.27; const wv = fr ? 0.06 : -0.06;
    const band = (k, c) => { poly(g, [[x, y - k * hb], [x + w * 0.5, y - k * hb + wv], [x + w, y - k * hb], [x + w, y - (k + 1) * hb], [x + w * 0.5, y - (k + 1) * hb + wv], [x, y - (k + 1) * hb]]); fill(g, c); };
    band(0, R.saffron); band(1, R.white); band(2, R.green);
    circ(g, x + w / 2, y - 1.5 * hb + wv * 0.6, 0.09); g.lineWidth = 0.025; g.strokeStyle = C(R.navy); g.stroke();
  };
  const tiles = (g, R, x0, x1, y0, y1, col) => {
    // Khaprail: rows of half-round clay tiles.
    g.beginPath(); g.moveTo(x0 - 0.2, y0); g.lineTo(x1 + 0.2, y0); g.lineTo(x1 - 0.5, y1); g.lineTo(x0 + 0.5, y1); g.closePath();
    g.fillStyle = vgrad(g, col, y1, y0, 0.15); g.fill();
    g.strokeStyle = C(shade(col, 0.3)); g.lineWidth = 0.025;
    for (let y = y0 + 0.16; y < y1; y += 0.2) {
      const k = (y - y0) / (y1 - y0); const a = x0 - 0.2 + k * 0.7; const b = x1 + 0.2 - k * 0.7;
      g.beginPath();
      for (let x = a; x < b; x += 0.2) { g.moveTo(x, y); g.arc(x + 0.1, y, 0.1, Math.PI, 0, true); }
      g.stroke();
    }
  };
  const dung = (g, R, x0, y0, w, rows) => {
    for (let k = 0; k < rows; k++) for (let x = x0 + (k % 2) * 0.13; x < x0 + w - 0.1; x += 0.26) {
      circ(g, x + 0.1, y0 + k * 0.24, 0.1); fill(g, shade(R.earth, 0.15));
      circ(g, x + 0.11, y0 + k * 0.24 + 0.01, 0.05); fill(g, light(R.earth, 0.08));
    }
  };

  // Government school: single storey, cream walls with a maroon dado, a verandah of pillars, the
  // name board, a flag on a pole, the brass bell, children in uniform at assembly, a low wall.
  S.school = { big: true, noflip: true, w: 13, h: 7.6, n: 2, ms: 650, paint(g, R, P, T, fr, v) {
    const wall = light(mix(R.cream, R.yellow, 0.35), 0.05);
    const band = mix(R.maroon, R.terracotta, 0.35);
    rect(g, -5.6, 0, 11.2, 0.35, shade(R.clay, 0.05));
    rect(g, -5.3, 0.35, 10.6, 3.0, wall);
    rect(g, -5.0, 0.9, 10.0, 2.25, shade(wall, 0.3));
    for (let i = 0; i < 4; i++) {
      const x = -3.75 + i * 2.5;
      rect(g, x - 0.42, 0.9, 0.84, 1.85, mix(R.teal, R.green, 0.3));
      rect(g, x - 0.36, 0.9, 0.34, 1.78, shade(mix(R.teal, R.green, 0.3), 0.18));
      rect(g, x + 0.62, 1.5, 0.66, 0.78, shade(R.black, 0.1));
      for (let k = 1; k < 5; k++) rect(g, x + 0.62 + k * 0.132 - 0.01, 1.5, 0.02, 0.78, R.silver);
    }
    rect(g, -5.3, 0.35, 10.6, 0.55, band);
    for (let i = 0; i <= 7; i++) {
      const x = -5.05 + i * (10.1 / 7);
      rect(g, x - 0.13, 0.9, 0.26, 2.3, light(wall, 0.12));
      rect(g, x - 0.13, 0.9, 0.26, 0.3, band);
    }
    rect(g, -5.5, 3.15, 11.0, 0.32, light(R.cream, 0.12));
    rect(g, -5.5, 3.45, 11.0, 0.06, band);
    // Parapet jaali and the name board.
    for (let x = -5.4; x < 5.4; x += 0.36) rect(g, x, 3.51, 0.2, 0.32, light(wall, 0.05));
    rect(g, -5.5, 3.83, 11.0, 0.08, light(R.cream, 0.1));
    rect(g, -2.3, 3.6, 4.6, 0.85, mix(R.blue, R.navy, 0.3));
    rect(g, -2.22, 3.68, 4.44, 0.69, mix(R.blue, R.navy, 0.15));
    letters(g, -2.0, 4.18, 4.0, 2, R.white, 7);
    // Flag on its pole with a whitewashed base.
    rect(g, -6.45, 0, 0.9, 0.22, R.white); rect(g, -6.3, 0.22, 0.6, 0.2, R.white);
    line(g, [-6.0, 0.4, -6.0, 7.3], 0.07, C(R.silver));
    tricolour(g, R, -5.96, 7.25, fr);
    // The bell: a brass gong on a wooden frame at the end of the verandah.
    line(g, [5.35, 0.35, 5.35, 2.6], 0.08, C(R.woodD)); line(g, [6.15, 0.35, 6.15, 2.6], 0.08, C(R.woodD));
    line(g, [5.25, 2.55, 6.25, 2.55], 0.09, C(R.woodD));
    line(g, [5.75, 2.5, 5.75, 2.25], 0.02, C(R.grey));
    circ(g, 5.75, 1.95, 0.3); g.fillStyle = vgrad(g, R.gold, 2.25, 1.65, 0.3); g.fill();
    circ(g, 5.75, 1.95, 0.12); fill(g, shade(R.gold, 0.25));
    line(g, [5.45, 1.25, 5.62, 1.75], 0.04, C(R.woodL));
    // Assembly: two rows of children in uniform, a teacher in front.
    const u = uniform(R);
    for (let k = 0; k < 9; k++) {
      const x = -3.6 + k * 0.62 + (k > 4 ? 0.6 : 0);
      person(g, R, { x, y: 0.35, s: 0.55, dir: k % 2 ? 1 : -1, top: u.top, bottom: k % 3 === 1 ? R.navy : shade(R.navy, 0.1), arm: fr && k % 4 === 0 ? 2.8 : 0.1, sleeve: true });
    }
    person(g, R, { x: 2.6, y: 0.35, s: 0.95, dir: -1, saree: true, top: R.violet, bottom: R.violet, border: R.gold, arm: fr ? 1.3 : 0.9, head: 'hair' });
    // Low boundary wall with a gate gap and painted slogans.
    for (const [a, b] of [[-6.4, -1.2], [1.2, 6.4]]) {
      rect(g, a, 0, b - a, 0.85, light(R.cream, 0.08));
      rect(g, a, 0.78, b - a, 0.1, band);
      rect(g, a + 0.3, 0.15, b - a - 0.6, 0.5, light(R.yellow, 0.2));
      letters(g, a + 0.45, 0.48, b - a - 0.9, 2, R.maroon, 11 + a);
    }
    for (const x of [-1.35, 1.2]) rect(g, x, 0, 0.15, 1.25, light(R.cream, 0.05));
  } };

  // A small whitewashed temple: steps, porch pillars, the curved shikhara with a kalash, a saffron
  // flag, the entrance bell and a marigold toran.
  S.temple = { big: true, noflip: true, w: 7.4, h: 9.6, n: 2, ms: 520, paint(g, R, P, T, fr) {
    const wh = light(R.white, 0.08);
    const sh = shade(R.white, 0.14);
    const stone = light(R.grey, 0.1);
    rect(g, -3.3, 0, 6.6, 0.25, shade(stone, 0.1)); rect(g, -2.9, 0.25, 5.8, 0.25, stone); rect(g, -2.5, 0.5, 5.0, 0.25, light(stone, 0.08));
    rect(g, -2.3, 0.75, 4.6, 0.5, sh);
    rect(g, -1.7, 1.25, 3.4, 2.6, wh);
    // Sanctum door with the idol and a lamp.
    g.beginPath(); g.moveTo(-0.5, 1.25); g.lineTo(-0.5, 2.55); g.arc(0, 2.55, 0.5, Math.PI, 0, true); g.lineTo(0.5, 1.25); g.closePath(); fill(g, shade(R.earth, 0.4));
    oval(g, 0, 1.55, 0.22, 0.28); fill(g, R.saffron);
    circ(g, 0, 1.92, 0.12); fill(g, R.saffron);
    oval(g, 0.32, 1.32, 0.07, 0.03); fill(g, R.terracotta); oval(g, 0.32, 1.39, 0.025, 0.05); fill(g, light(R.yellow, 0.4));
    // Marigold toran.
    for (let k = 0; k < 11; k++) { const x = -0.62 + k * 0.124; circ(g, x, 3.12 - Math.sin((k / 10) * Math.PI) * 0.16, 0.06); fill(g, k % 2 ? R.marigold : R.saffron); }
    // Porch: pillars and a slab.
    for (const x of [-2.15, -1.55, 1.55, 2.15]) { rect(g, x - 0.12, 1.25, 0.24, 2.4, light(wh, 0.04)); rect(g, x - 0.16, 3.4, 0.32, 0.12, sh); }
    rect(g, -2.45, 3.6, 4.9, 0.32, wh); rect(g, -2.45, 3.6, 4.9, 0.07, R.saffron);
    // Shikhara.
    g.beginPath(); g.moveTo(-1.6, 3.92); g.bezierCurveTo(-1.55, 5.8, -0.9, 7.0, -0.32, 7.5); g.lineTo(0.32, 7.5); g.bezierCurveTo(0.9, 7.0, 1.55, 5.8, 1.6, 3.92); g.closePath();
    g.fillStyle = vgrad(g, wh, 7.5, 3.9, 0.1); g.fill();
    g.strokeStyle = C(sh); g.lineWidth = 0.04;
    for (let y = 4.25; y < 7.4; y += 0.36) { const k = (y - 3.92) / 3.6; const hw = 1.6 * (1 - k * k * 0.8); g.beginPath(); g.moveTo(-hw, y); g.lineTo(hw, y); g.stroke(); }
    line(g, [0, 3.95, 0, 7.45], 0.05, C(sh));
    oval(g, 0, 7.58, 0.5, 0.13); fill(g, wh);
    circ(g, 0, 7.86, 0.17); fill(g, R.gold); poly(g, [[-0.05, 7.98], [0.05, 7.98], [0, 8.2]]); fill(g, R.gold);
    // Flag on a bamboo from the top.
    line(g, [0.04, 7.8, 0.14, 9.5], 0.04, C(R.woodL));
    const fl = fr ? 0.08 : -0.05;
    poly(g, [[0.14, 9.5], [1.5 + fl, 9.15 - fl], [0.14, 8.75]]); fill(g, R.saffron);
    poly(g, [[0.14, 9.5], [0.9 + fl, 9.28 - fl * 0.5], [0.14, 9.1]]); fill(g, light(R.saffron, 0.15));
    // The bell hanging at the entrance.
    line(g, [-1.85, 3.6, -1.85, 3.15], 0.02, C(R.grey));
    g.beginPath(); g.moveTo(-2.0, 2.8); g.quadraticCurveTo(-2.0, 3.15, -1.85, 3.15); g.quadraticCurveTo(-1.7, 3.15, -1.7, 2.8); g.closePath(); fill(g, R.gold);
    circ(g, -1.85, 2.76, 0.04); fill(g, shade(R.gold, 0.3));
    // Footwear at the steps and a red-thread pole.
    for (let k = 0; k < 4; k++) rect(g, -2.9 + k * 0.22, 0.02, 0.16, 0.05, k % 2 ? R.black : R.woodD);
  } };

  // A weekly haat row: four stalls under tarpaulins with vegetable heaps, sellers and a scale.
  S.haatrow = { big: true, vars: 4, w: 12, h: 3.3, n: 2, ms: 760, paint(g, R, P, T, fr, v) {
    const tarps = [mix(R.blue, R.sky, 0.3), R.saffron, light(R.green, 0.1), R.red, R.violet];
    const heaps = [[R.red, R.red], [mix(R.pink, R.plum, 0.4), light(R.pink, 0.1)], [light(R.earth, 0.3), R.clay], [R.leaf, R.leafL], [R.yellow, mix(R.yellow, R.green, 0.3)], [R.saffron, R.marigold], [R.green, R.red]];
    for (let k = 0; k < 4; k++) {
      const cx = -4.5 + k * 3.0;
      const tc = tarps[(k + v) % tarps.length];
      for (const dx of [-1.35, 1.35]) line(g, [cx + dx, 0, cx + dx, 2.35], 0.06, C(R.woodL));
      line(g, [cx, 0.5, cx, 2.9], 0.05, C(R.woodL));
      // Seller seated behind the heaps.
      person(g, R, { x: cx + 0.6, y: -0.35, s: 0.85, dir: -1, saree: (k + v) % 2 === 0, top: [R.pink, R.khaki, R.green, R.white][(k + v) % 4], bottom: [R.green, R.white, R.saffron, R.cream][(k + v) % 4], head: (k + v) % 2 ? 'turban' : 'veil', headC: R.white, arm: fr && k % 2 ? -1.2 : -0.6 });
      // Cloth on the ground, heaps on it.
      rect(g, cx - 1.3, 0, 2.6, 0.1, [R.white, R.yellow, R.pink, R.sky][(k + v * 3) % 4]);
      const [a, b] = heaps[(k * 2 + v) % heaps.length];
      for (let hp = 0; hp < 2; hp++) {
        const hx = cx - 0.75 + hp * 0.85;
        const col = hp ? b : a;
        for (let row = 0; row < 4; row++) for (let j = 0; j < 4 - row; j++) {
          circ(g, hx - (3 - row) * 0.09 + j * 0.18, 0.18 + row * 0.13, 0.1); fill(g, j % 2 ? col : light(col, 0.12));
        }
      }
      // A balance scale on one stall.
      if ((k + v) % 3 === 0) {
        line(g, [cx + 0.95, 0.1, cx + 0.95, 1.1], 0.03, C(R.woodD));
        line(g, [cx + 0.65, 1.1 + (fr ? 0.03 : -0.03), cx + 1.25, 1.1 - (fr ? 0.03 : -0.03)], 0.03, C(R.steel));
        for (const px of [0.65, 1.25]) { line(g, [cx + px, 1.1, cx + px, 0.8], 0.01, C(R.grey)); oval(g, cx + px, 0.78, 0.14, 0.035); fill(g, R.silver); }
      }
      // Tarpaulin.
      g.beginPath(); g.moveTo(cx - 1.55, 2.25); g.quadraticCurveTo(cx - 0.8, 2.6, cx, 2.95); g.quadraticCurveTo(cx + 0.8, 2.6, cx + 1.55, 2.25); g.lineTo(cx + 1.5, 2.1); g.quadraticCurveTo(cx, 2.35, cx - 1.5, 2.1); g.closePath();
      g.fillStyle = vgrad(g, tc, 2.95, 2.1, 0.2); g.fill();
      if (k % 2) { g.strokeStyle = C(light(tc, 0.4)); g.lineWidth = 0.06; for (let s = -1.2; s < 1.3; s += 0.4) { g.beginPath(); g.moveTo(cx + s, 2.2 + 0.05); g.lineTo(cx + s * 0.4, 2.9); g.stroke(); } }
      // Strings of chillies or garlic.
      if ((k + v) % 2) for (let s = 0; s < 3; s++) line(g, [cx - 1.1 + s * 0.3, 2.15, cx - 1.1 + s * 0.3, 1.6], 0.05, C(s % 2 ? R.red : light(R.cream, 0.2)));
    }
  } };

  // A vegetable seller on a sack by the road.
  S.vegseller = { vars: 3, w: 1.9, h: 1.4, n: 2, ms: 800, paint(g, R, P, T, fr, v) {
    rect(g, -0.9, 0, 1.8, 0.08, light(R.straw, 0.2));
    person(g, R, { x: -0.55, y: -0.4, s: 0.85, dir: 1, saree: true, top: [R.pink, R.green, R.saffron][v % 3], bottom: [R.green, R.violet, R.red][v % 3], head: 'veil', arm: fr ? 1.4 : 1.0 });
    const cols = [[R.red, R.leaf], [R.saffron, R.yellow], [mix(R.pink, R.plum, 0.4), R.leafL]][v % 3];
    for (let hp = 0; hp < 2; hp++) for (let row = 0; row < 3; row++) for (let j = 0; j < 3 - row; j++) {
      circ(g, 0.0 + hp * 0.55 - (2 - row) * 0.08 + j * 0.16, 0.16 + row * 0.12, 0.09); fill(g, cols[hp]);
    }
  } };

  // Railway halt: platform, station building with a maroon dado and a tin roof over the platform,
  // the yellow name board, a bench, people waiting.
  S.station = { big: true, noflip: true, w: 13, h: 5.6, n: 1, paint(g, R, P, T) {
    const wall = mix(R.yellow, R.cream, 0.45);
    const dado = R.maroon;
    rect(g, -6.5, 0, 13, 0.95, light(R.grey, 0.05));
    rect(g, -6.5, 0.82, 13, 0.13, light(R.yellow, 0.1));
    for (let x = -6.4; x < 6.5; x += 0.5) rect(g, x, 0.2, 0.02, 0.6, shade(R.grey, 0.2));
    // Building.
    rect(g, -5.2, 0.95, 6.4, 2.6, wall);
    rect(g, -5.2, 0.95, 6.4, 0.5, dado);
    for (let k = 0; k < 3; k++) {
      const x = -4.3 + k * 2.1;
      g.beginPath(); g.moveTo(x - 0.4, 0.95); g.lineTo(x - 0.4, 2.3); g.arc(x, 2.3, 0.4, Math.PI, 0, true); g.lineTo(x + 0.4, 0.95); g.closePath(); fill(g, k === 1 ? shade(R.woodD, 0.2) : shade(R.teal, 0.25));
      g.strokeStyle = C(dado); g.lineWidth = 0.07; g.beginPath(); g.arc(x, 2.3, 0.46, Math.PI, 0, true); g.stroke();
    }
    circ(g, -2.2, 3.15, 0.2); fill(g, R.white); g.lineWidth = 0.03; g.strokeStyle = C(R.black); g.stroke();
    line(g, [-2.2, 3.15, -2.2, 3.28], 0.02, C(R.black)); line(g, [-2.2, 3.15, -2.1, 3.15], 0.02, C(R.black));
    // Tin roof over building and platform on posts.
    for (const x of [1.8, 3.8, 5.8]) line(g, [x, 0.95, x, 3.5], 0.08, C(shade(R.steel, 0.1)));
    poly(g, [[-5.6, 3.45], [6.3, 3.45], [6.1, 3.95], [-5.4, 3.95]]); g.fillStyle = vgrad(g, R.steel, 3.95, 3.45, 0.15); g.fill();
    g.strokeStyle = C(shade(R.steel, 0.25)); g.lineWidth = 0.03;
    for (let x = -5.3; x < 6.2; x += 0.3) { g.beginPath(); g.moveTo(x, 3.47); g.lineTo(x + 0.02, 3.93); g.stroke(); }
    for (let x = -5.5; x < 6.2; x += 0.3) { g.beginPath(); g.moveTo(x, 3.45); g.lineTo(x + 0.15, 3.36); g.lineTo(x + 0.3, 3.45); g.fillStyle = C(shade(R.steel, 0.1)); g.fill(); }
    // Name board on two legs.
    line(g, [2.6, 0.95, 2.6, 3.0], 0.06, C(R.black)); line(g, [4.6, 0.95, 4.6, 3.0], 0.06, C(R.black));
    rect(g, 2.35, 2.25, 2.5, 0.9, R.black); rect(g, 2.42, 2.32, 2.36, 0.76, R.yellow);
    letters(g, 2.6, 2.83, 2.0, 2, R.black, 23);
    // Bench, a waiting family, a tap.
    rect(g, 0.0, 1.35, 1.4, 0.08, R.woodL); line(g, [0.1, 0.95, 0.1, 1.35], 0.05, C(R.steel)); line(g, [1.3, 0.95, 1.3, 1.35], 0.05, C(R.steel));
    person(g, R, { x: 0.45, y: 0.6, s: 0.85, dir: 1, top: R.white, bottom: R.white, head: 'turban', headC: R.red, arm: 0.6 });
    person(g, R, { x: 5.2, y: 0.95, s: 0.95, dir: -1, saree: true, top: R.pink, bottom: R.pink, head: 'veil', arm: 0.3 });
    rect(g, 4.75, 1.85, 0.4, 0.3, R.straw);
    person(g, R, { x: 5.7, y: 0.95, s: 0.6, dir: -1, top: R.yellow, bottom: R.navy, arm: 0.4, sleeve: true });
    line(g, [-5.9, 0.95, -5.9, 1.6], 0.06, C(R.steel)); line(g, [-5.9, 1.55, -5.65, 1.55], 0.05, C(R.steel));
  } };

  // A semaphore signal on a lattice post.
  S.signal = { w: 1.6, h: 6.0, n: 1, paint(g, R) {
    line(g, [0, 0, 0, 5.6], 0.12, C(R.steel));
    for (let y = 0.4; y < 5.4; y += 0.4) line(g, [-0.06, y, 0.06, y + 0.3], 0.02, C(shade(R.steel, 0.3)));
    poly(g, [[0.05, 4.95], [1.3, 5.25], [1.3, 5.5], [0.05, 5.3]]); fill(g, R.red);
    rect(g, 0.95, 5.22, 0.12, 0.25, R.white);
    circ(g, -0.18, 5.15, 0.09); fill(g, light(R.red, 0.1)); circ(g, -0.18, 4.9, 0.09); fill(g, light(R.green, 0.2));
    rect(g, -0.25, 0, 0.5, 0.15, R.grey);
    line(g, [0, 5.6, 0, 5.85], 0.06, C(R.black));
  } };

  // Level crossing: gateman's brick cabin, the lifted striped boom, a warning post, the gateman.
  S.gate = { w: 5.6, h: 4.6, n: 2, ms: 700, paint(g, R, P, T, fr) {
    // Cabin.
    rect(g, 0.6, 0, 2.4, 2.3, R.brick);
    g.strokeStyle = C(shade(R.brick, 0.3)); g.lineWidth = 0.015;
    for (let y = 0.15; y < 2.3; y += 0.15) { g.beginPath(); g.moveTo(0.6, y); g.lineTo(3.0, y); g.stroke(); }
    rect(g, 0.5, 2.3, 2.6, 0.18, light(R.grey, 0.05));
    rect(g, 1.0, 0, 0.6, 1.5, shade(R.teal, 0.2)); rect(g, 2.0, 1.0, 0.7, 0.6, shade(R.black, 0.1));
    rect(g, 2.0, 1.25, 0.7, 0.03, R.silver);
    rect(g, 0.7, 1.8, 2.2, 0.32, R.yellow); letters(g, 0.85, 2.03, 1.9, 1, R.black, 31);
    // The boom, lifted.
    rect(g, -0.9, 0, 0.3, 1.0, R.white); rect(g, -0.9, 0.6, 0.3, 0.2, R.red);
    const a = 1.25 + (fr ? 0.02 : 0);
    const bx = -0.75; const by = 1.0; const L = 3.4;
    for (let k = 0; k < 7; k++) {
      const u0 = k / 7; const u1 = (k + 1) / 7;
      line(g, [bx - Math.cos(a) * L * u0, by + Math.sin(a) * L * u0, bx - Math.cos(a) * L * u1, by + Math.sin(a) * L * u1], 0.1, C(k % 2 ? R.white : R.red));
    }
    rect(g, -0.6, 0.7, 0.45, 0.35, R.grey);
    // Warning post: a cross of two white boards with red edges.
    line(g, [-2.4, 0, -2.4, 2.4], 0.07, C(R.white));
    for (const s of [-1, 1]) { g.save(); g.translate(-2.4, 2.2); g.rotate(s * 0.7); rect(g, -0.55, -0.08, 1.1, 0.16, R.red); rect(g, -0.5, -0.05, 1.0, 0.1, R.white); g.restore(); }
    // Gateman with a green flag.
    person(g, R, { x: 0.15, s: 0.95, dir: -1, top: shade(R.navy, 0.05), bottom: shade(R.navy, 0.1), head: 'hair', arm: fr ? 2.2 : 2.0, sleeve: true });
    poly(g, [[-0.25, 1.82], [-0.65, 1.9], [-0.6, 1.62], [-0.25, 1.6]]); fill(g, R.green);
  } };

  // Panchayat ghar: a pucca hall, arched openings, a flat roof with a parapet, a notice board, a
  // solar street light.
  S.panchayat = { big: true, noflip: true, w: 9.6, h: 5.6, n: 1, paint(g, R) {
    const wall = light(mix(R.cream, R.pink, 0.25), 0.05);
    const trim = mix(R.terracotta, R.maroon, 0.3);
    rect(g, -4.3, 0, 8.6, 0.5, light(R.grey, 0.05));
    for (let k = 0; k < 3; k++) rect(g, -0.9 + k * 0.1, 0.5 - (k + 1) * 0.16, 1.8 - k * 0.2, 0.16, light(R.grey, 0.12));
    rect(g, -4.0, 0.5, 8.0, 2.9, wall);
    for (let k = 0; k < 5; k++) {
      const x = -3.2 + k * 1.6;
      g.beginPath(); g.moveTo(x - 0.5, 0.5); g.lineTo(x - 0.5, 2.1); g.arc(x, 2.1, 0.5, Math.PI, 0, true); g.lineTo(x + 0.5, 0.5); g.closePath(); fill(g, shade(wall, 0.35));
      if (k === 2) { rect(g, x - 0.38, 0.5, 0.76, 1.7, R.woodL); rect(g, x - 0.32, 0.5, 0.3, 1.64, shade(R.wood, 0.1)); }
    }
    rect(g, -4.0, 0.5, 8.0, 0.25, trim);
    rect(g, -4.2, 3.4, 8.4, 0.3, light(R.cream, 0.1));
    for (let x = -4.1; x < 4.1; x += 0.45) rect(g, x, 3.7, 0.25, 0.4, wall);
    rect(g, -4.2, 4.1, 8.4, 0.1, trim);
    rect(g, -2.0, 2.75, 4.0, 0.55, light(R.green, 0.05)); letters(g, -1.8, 3.12, 3.6, 2, R.white, 41);
    // Notice board on legs.
    line(g, [-3.5, 0, -3.5, 1.5], 0.06, C(R.woodD)); line(g, [-2.5, 0, -2.5, 1.5], 0.06, C(R.woodD));
    rect(g, -3.7, 0.9, 1.4, 0.9, R.green); for (let k = 0; k < 4; k++) rect(g, -3.6 + (k % 2) * 0.62, 1.0 + Math.floor(k / 2) * 0.38, 0.5, 0.3, light(R.white, 0.0));
    // Solar street light.
    line(g, [4.3, 0, 4.3, 5.1], 0.09, C(R.steel));
    poly(g, [[3.75, 5.1], [4.85, 5.3], [4.85, 5.55], [3.75, 5.35]]); fill(g, shade(R.navy, 0.1));
    line(g, [4.3, 4.6, 3.8, 4.75], 0.05, C(R.steel)); rect(g, 3.6, 4.62, 0.3, 0.1, light(R.white, 0));
  } };

  // Elders smoking a hookah on a charpai.
  S.hookah = { vars: 2, w: 2.3, h: 1.6, n: 2, ms: 900, paint(g, R, P, T, fr, v) {
    const wd = R.woodL;
    line(g, [-1.0, 0, -1.0, 0.45], 0.06, C(wd)); line(g, [1.0, 0, 1.0, 0.45], 0.06, C(wd));
    rect(g, -1.08, 0.4, 2.16, 0.08, wd);
    g.strokeStyle = C(R.straw); g.lineWidth = 0.02;
    for (let x = -1.0; x < 1.0; x += 0.1) { g.beginPath(); g.moveTo(x, 0.42); g.lineTo(x + 0.08, 0.46); g.stroke(); }
    person(g, R, { x: -0.5, y: -0.32, s: 0.95, dir: 1, top: R.white, bottom: R.white, head: 'turban', headC: v ? R.saffron : R.white, hair: R.grey, arm: 0.9 });
    person(g, R, { x: 0.55, y: -0.32, s: 0.95, dir: -1, top: R.cream, bottom: R.white, head: 'turban', headC: R.red, hair: R.grey, arm: fr ? -1.0 : -0.8 });
    oval(g, 0.0, 0.2, 0.14, 0.2); fill(g, R.goldD); line(g, [0, 0.4, 0, 0.75], 0.04, C(R.woodD)); oval(g, 0, 0.8, 0.09, 0.06); fill(g, R.terracotta);
    g.strokeStyle = C(R.black); g.lineWidth = 0.02; g.beginPath(); g.moveTo(0.05, 0.3); g.quadraticCurveTo(0.6, 0.1, -0.3, 1.25); g.stroke();
    g.fillStyle = C(R.white, 0.4); circ(g, 0.05 + fr * 0.05, 1.0 + fr * 0.15, 0.06 + fr * 0.03); g.fill();
  } };

  // Mud house variant pieces live in art-gali (house); a pucca house: plastered brick, flat roof,
  // an outside stair, a black water tank, a painted wall advert on the side.
  S.pucca = { vars: 3, w: 4.8, h: 4.9, n: 1, paint(g, R, P, T, fr, v) {
    const walls = [light(mix(R.sky, R.cream, 0.5), 0.1), light(mix(R.pink, R.cream, 0.5), 0.1), light(mix(R.green, R.cream, 0.6), 0.1)];
    const wall = walls[v % 3];
    rect(g, -2.3, 0, 4.6, 0.3, shade(R.grey, 0.05));
    rect(g, -2.1, 0.3, 3.4, 3.0, wall);
    rect(g, -2.1, 0.3, 3.4, 0.4, shade(wall, 0.15));
    rect(g, -1.6, 0.3, 0.85, 1.75, mix(R.blue, R.steel, 0.4));
    for (let k = 0; k < 4; k++) rect(g, -1.55, 0.45 + k * 0.42, 0.75, 0.04, light(mix(R.blue, R.steel, 0.4), 0.2));
    rect(g, 0.0, 1.3, 0.8, 0.75, shade(R.black, 0.1));
    for (let k = 1; k < 5; k++) rect(g, k * 0.16 - 0.01, 1.3, 0.02, 0.75, R.silver);
    rect(g, -2.2, 3.3, 3.6, 0.12, light(R.grey, 0.15));
    for (let x = -2.15; x < 1.3; x += 0.3) rect(g, x, 3.42, 0.16, 0.3, wall);
    rect(g, -2.2, 3.72, 3.6, 0.06, shade(wall, 0.2));
    // Water tank.
    rect(g, -1.4, 3.42, 0.9, 0.12, R.grey); g.beginPath(); g.moveTo(-1.35, 3.54); g.lineTo(-1.35, 4.35); g.quadraticCurveTo(-0.95, 4.55, -0.55, 4.35); g.lineTo(-0.55, 3.54); g.closePath(); fill(g, shade(R.black, 0.05));
    for (let y = 3.75; y < 4.3; y += 0.18) rect(g, -1.35, y, 0.8, 0.03, light(R.black, 0.08));
    // Stair up the side.
    for (let k = 0; k < 9; k++) rect(g, 1.3, 0.3 + k * 0.34, 0.9 - k * 0.09, 0.34, shade(wall, 0.12 + (k % 2) * 0.04));
    line(g, [1.3, 0.6, 2.2, 0.6, 1.4, 3.4], 0.03, C(R.steel));
    // Painted advert panel (abstract lettering), or a TV antenna.
    if (v % 3 !== 2) {
      const pc = v % 3 ? R.red : mix(R.blue, R.navy, 0.2);
      rect(g, -2.05, 2.15, 1.95, 0.95, pc);
      letters(g, -1.9, 2.85, 1.65, 3, v % 3 ? R.yellow : R.white, 51 + v);
    } else {
      line(g, [0.6, 3.42, 0.6, 4.7], 0.03, C(R.steel)); for (let k = 0; k < 4; k++) line(g, [0.35 + k * 0.05, 4.4 + k * 0.08, 0.85 - k * 0.05, 4.4 + k * 0.08], 0.02, C(R.steel));
    }
    // Clothes drying on the parapet.
    rect(g, 0.3, 3.45, 0.5, 0.4, T.cols[(v + 1) % T.cols.length]);
  } };

  // Kirana shop: open shutter, shelves of packets, strings of sachets, the board, a sack of rice.
  S.kirana = { vars: 2, w: 3.8, h: 3.6, n: 1, paint(g, R, P, T, fr, v) {
    const wall = light(mix(R.cream, R.yellow, 0.3), 0.05);
    rect(g, -1.8, 0, 3.6, 0.3, shade(R.grey, 0.05));
    rect(g, -1.7, 0.3, 3.4, 2.4, wall);
    rect(g, -1.4, 0.3, 2.8, 2.15, shade(R.woodD, 0.3));
    for (let row = 0; row < 3; row++) {
      rect(g, -1.4, 1.1 + row * 0.42, 2.8, 0.04, R.woodL);
      for (let k = 0; k < 12; k++) rect(g, -1.35 + k * 0.23, 1.14 + row * 0.42, 0.18, 0.26 + ((k + row) % 3) * 0.04, T.cols[(k * 3 + row + v) % T.cols.length]);
    }
    for (let s = 0; s < 4; s++) for (let k = 0; k < 5; k++) rect(g, -1.2 + s * 0.75, 2.3 - k * 0.14, 0.12, 0.12, [R.yellow, R.red, R.sky, R.green][(s + k) % 4]);
    rect(g, -1.5, 0.3, 3.0, 0.75, R.woodL); rect(g, -1.55, 1.0, 3.1, 0.07, R.wood);
    for (let k = 0; k < 5; k++) { oval(g, -1.1 + k * 0.5, 1.15, 0.13, 0.08); fill(g, [R.silver, R.terracotta, R.silver, light(R.sky, 0.4), R.silver][k]); }
    person(g, R, { x: 0.6, y: 0.0, s: 0.92, dir: -1, top: v ? R.white : R.khaki, bottom: R.cream, head: 'hair', arm: -1.3 });
    rect(g, -1.4, 0.3, 2.8, 0.75, R.woodL);
    rect(g, -1.4, 2.45, 2.8, 0.12, R.steel);
    rect(g, -1.8, 2.7, 3.6, 0.75, v ? R.red : mix(R.green, R.teal, 0.3));
    letters(g, -1.6, 3.18, 3.2, 2, v ? R.yellow : R.white, 61 + v);
    rect(g, 1.55, 0, 0.55, 0.65, light(R.straw, 0.25)); oval(g, 1.82, 0.65, 0.27, 0.07); fill(g, R.white);
  } };

  // A woman cooking at a mud chulha: fire, a pot, dung cakes for fuel, smoke rising.
  S.chulha = { vars: 2, w: 2.0, h: 2.8, n: 3, ms: 280, paint(g, R, P, T, fr, v) {
    // Seated on a low patla, knees up, the saree spread on the ground.
    rect(g, -0.85, 0, 0.6, 0.12, R.woodL);
    oval(g, -0.5, 0.2, 0.36, 0.17); fill(g, v ? R.saffron : R.pink);
    person(g, R, { x: -0.6, y: -0.55, s: 0.88, dir: 1, top: v ? R.red : R.green, bottom: v ? R.saffron : R.pink, head: 'veil', arm: 1.7 + (fr % 2) * 0.2, sleeve: true });
    oval(g, -0.3, 0.3, 0.16, 0.1); fill(g, v ? R.saffron : R.pink);
    g.beginPath(); g.moveTo(-0.05, 0); g.lineTo(-0.05, 0.42); g.lineTo(0.75, 0.42); g.lineTo(0.75, 0); g.closePath(); fill(g, R.clay);
    g.beginPath(); g.ellipse(0.35, 0.05, 0.17, 0.2, 0, Math.PI, 0, true); fill(g, shade(R.earth, 0.4));
    oval(g, 0.35, 0.1 + (fr % 2) * 0.02, 0.1, 0.12); fill(g, R.saffron); oval(g, 0.35, 0.08, 0.05, 0.07); fill(g, light(R.yellow, 0.4));
    oval(g, 0.35, 0.6, 0.3, 0.2); g.fillStyle = vgrad(g, shade(R.black, 0.0), 0.8, 0.4); g.fill();
    oval(g, 0.35, 0.78, 0.24, 0.04); fill(g, light(R.black, 0.15));
    dung(g, R, 0.85, 0.1, 0.12, 3);
    g.fillStyle = C(R.white, 0.35);
    for (let k = 0; k < 4; k++) { const y = 1.0 + ((k + fr) % 4) * 0.4; circ(g, 0.35 + Math.sin(y * 3) * 0.12 + y * 0.1, y, 0.1 + ((k + fr) % 4) * 0.05); g.fill(); }
  } };

  // A mud wall covered in drying dung cakes, a plastered bitaura at the end.
  S.dungwall = { w: 4.4, h: 2.2, n: 1, paint(g, R) {
    rect(g, -2.1, 0, 3.0, 1.65, light(R.clay, 0.05));
    rect(g, -2.1, 1.55, 3.0, 0.12, shade(R.clay, 0.1));
    dung(g, R, -2.0, 0.3, 2.8, 5);
    g.beginPath(); g.moveTo(1.1, 0); g.quadraticCurveTo(1.15, 1.2, 1.6, 2.05); g.quadraticCurveTo(2.05, 1.2, 2.1, 0); g.closePath();
    g.fillStyle = vgrad(g, shade(R.earth, 0.05), 2.05, 0, 0.2); g.fill();
    g.strokeStyle = C(light(R.earth, 0.15)); g.lineWidth = 0.03;
    for (let y = 0.3; y < 1.9; y += 0.3) { const hw = 0.5 * (1 - y / 2.2); g.beginPath(); g.moveTo(1.6 - hw, y); g.lineTo(1.6 + hw, y + 0.04); g.stroke(); }
  } };

  // A painted wall advert on a boundary wall (abstract lettering, bright panel).
  S.wallad = { vars: 3, w: 4.6, h: 1.9, n: 1, paint(g, R, P, T, fr, v) {
    rect(g, -2.3, 0, 4.6, 1.7, light(R.cream, 0.08));
    rect(g, -2.3, 1.62, 4.6, 0.12, shade(R.cream, 0.15));
    const pc = [R.red, mix(R.blue, R.navy, 0.2), R.green][v % 3];
    rect(g, -2.1, 0.2, 4.2, 1.3, pc);
    rect(g, -2.0, 0.3, 1.1, 1.1, light(pc, 0.2));
    circ(g, -1.45, 0.85, 0.38); fill(g, [R.yellow, R.white, R.yellow][v % 3]);
    letters(g, -0.7, 1.22, 2.6, 4, [R.yellow, R.white, R.white][v % 3], 71 + v);
    rect(g, -2.3, 0, 4.6, 0.15, shade(R.clay, 0.1));
  } };

  // Schoolchildren walking in uniform with satchels.
  S.pupils = { vars: 2, w: 2.2, h: 1.4, n: 4, ms: 240, paint(g, R, P, T, fr, v) {
    const u = uniform(R);
    const ph = (fr / 4) * Math.PI * 2;
    for (let k = 0; k < 3; k++) {
      const x = -0.7 + k * 0.7;
      const s = 0.66 + (k === 1 ? 0.06 : 0) * (v ? 1 : -1);
      person(g, R, { x, s, dir: 1, top: u.top, bottom: k === 1 && v ? mix(R.navy, R.blue, 0.2) : u.bottom, ph: ph + k * 1.3, sleeve: true, hair: R.hair });
      rect(g, x - 0.22 * s, 0.75 * s, 0.14 * s, 0.42 * s, [R.red, R.blue, R.saffron][(k + v) % 3]);
      if ((k + v) % 2) { line(g, [x - 0.08 * s, 1.55 * s, x - 0.16 * s, 1.3 * s], 0.035 * s, C(R.hair)); circ(g, x - 0.16 * s, 1.32 * s, 0.035 * s); fill(g, R.red); }
    }
  } };

  // Marigold garlands and puja flowers for the temple.
  S.flowers = { w: 2.2, h: 2.2, n: 2, ms: 900, paint(g, R, P, T, fr) {
    for (const x of [-1.0, 1.0]) line(g, [x, 0, x, 1.9], 0.05, C(R.woodL));
    line(g, [-1.0, 1.85, 1.0, 1.85], 0.05, C(R.woodL));
    for (let s = 0; s < 6; s++) for (let k = 0; k < 6; k++) { circ(g, -0.85 + s * 0.34 + (fr ? 0.01 : 0), 1.75 - k * 0.14, 0.07); fill(g, (s + k) % 3 ? R.marigold : R.saffron); }
    rect(g, -1.0, 0, 2.0, 0.55, R.woodL);
    for (let k = 0; k < 14; k++) { circ(g, -0.85 + (k % 7) * 0.28, 0.62 + Math.floor(k / 7) * 0.12, 0.09); fill(g, k % 3 ? R.marigold : R.white); }
    person(g, R, { x: 0.7, y: -0.35, s: 0.8, dir: -1, top: R.white, bottom: R.white, head: 'hair', arm: -0.8 });
  } };

  // Tractor with a trolley of sugarcane or straw.
  S.trolley = { vars: 2, w: 6.4, h: 2.8, n: 2, ms: 300, paint(g, R, P, T, fr, v) {
    g.save(); g.translate(1.55, 0); S.tractor.paint(g, R, P, T, fr, v); g.restore();
    line(g, [-0.5, 0.65, 0.9, 0.6], 0.06, C(R.black));
    const body = v ? mix(R.teal, R.blue, 0.4) : R.green;
    rect(g, -3.1, 0.6, 2.7, 0.9, body); rect(g, -3.1, 0.6, 2.7, 0.12, shade(body, 0.3));
    for (let k = 0; k < 4; k++) rect(g, -2.95 + k * 0.68, 0.75, 0.04, 0.7, light(body, 0.2));
    circ(g, -1.75, 0.42, 0.42); fill(g, R.black); circ(g, -1.75, 0.42, 0.18); fill(g, R.silver);
    if (v) {
      g.beginPath(); g.moveTo(-3.2, 1.5); g.quadraticCurveTo(-1.75, 2.75, -0.3, 1.5); g.closePath(); g.fillStyle = vgrad(g, R.straw, 2.6, 1.5); g.fill();
    } else {
      for (let k = 0; k < 16; k++) line(g, [-3.3 + (k % 8) * 0.04, 1.5 + k * 0.06, -0.1 + (k % 5) * 0.06, 1.55 + k * 0.05], 0.06, C(k % 2 ? R.plum : shade(R.plum, 0.15)));
      for (let k = 0; k < 6; k++) line(g, [-0.1, 1.6 + k * 0.12, 0.35, 1.9 + k * 0.1], 0.04, C(R.leaf));
    }
  } };

  // A tube well: a small brick pump room, water gushing into a cement tank, a kid splashing.
  S.tubewell = { w: 4.2, h: 2.9, n: 2, ms: 220, paint(g, R, P, T, fr) {
    rect(g, -1.9, 0, 1.9, 1.9, R.brick);
    g.strokeStyle = C(shade(R.brick, 0.3)); g.lineWidth = 0.015;
    for (let y = 0.15; y < 1.9; y += 0.15) { g.beginPath(); g.moveTo(-1.9, y); g.lineTo(0, y); g.stroke(); }
    poly(g, [[-2.15, 1.85], [0.25, 1.85], [0.1, 2.15], [-2.0, 2.15]]); fill(g, R.steel);
    rect(g, -1.4, 0, 0.6, 1.3, shade(R.teal, 0.3));
    rect(g, 0.2, 0, 1.9, 0.6, light(R.grey, 0.08)); rect(g, 0.28, 0.42, 1.74, 0.14, mix(R.water, R.sky, 0.3));
    line(g, [-0.05, 1.0, 0.45, 1.0], 0.12, C(R.steel));
    g.fillStyle = C(light(R.sky, 0.35), 0.85);
    g.beginPath(); g.moveTo(0.45, 1.06); g.quadraticCurveTo(0.8 + fr * 0.05, 1.05, 0.85 + fr * 0.05, 0.55); g.lineTo(0.7, 0.55); g.quadraticCurveTo(0.68, 0.92, 0.45, 0.94); g.closePath(); g.fill();
    for (let k = 0; k < 4; k++) { circ(g, 0.65 + k * 0.12, 0.65 + ((k + fr) % 2) * 0.1, 0.04); g.fill(); }
    person(g, R, { x: 1.55, y: 0.2, s: 0.6, dir: -1, top: R.skin, bottom: R.navy, arm: fr ? 2.6 : 2.2, hair: R.hair });
  } };

  // Buffaloes wallowing in the pond: backs, heads and horns above the water.
  S.wallow = { w: 3.2, h: 0.8, n: 2, ms: 1200, paint(g, R, P, T, fr) {
    for (let k = 0; k < 3; k++) {
      const x = -1.1 + k * 1.1; const y = 0.08 + ((k + fr) % 2) * 0.03;
      const col = light(R.black, 0.12);
      oval(g, x, y + 0.1, 0.42, 0.14); fill(g, col);
      oval(g, x + 0.45, y + 0.2, 0.15, 0.12); fill(g, col);
      g.strokeStyle = C(shade(R.grey, 0.4)); g.lineWidth = 0.05;
      g.beginPath(); g.moveTo(x + 0.4, y + 0.3); g.quadraticCurveTo(x + 0.15, y + 0.45, x + 0.25, y + 0.25); g.stroke();
      line(g, [x - 0.5, y, x + 0.6, y], 0.02, C(R.white, 0.45));
    }
  } };

  // A big bamboo-and-straw umbrella at the ghat with a pandit on a wooden takht.
  S.chhatri = { w: 3.0, h: 3.2, n: 1, paint(g, R) {
    rect(g, -1.0, 0, 2.0, 0.45, R.woodL); rect(g, -1.05, 0.42, 2.1, 0.08, R.wood);
    person(g, R, { x: 0.1, y: 0.15, s: 0.9, dir: -1, top: R.saffron, bottom: R.white, head: 'hair', hair: R.grey, arm: -1.4 });
    line(g, [-0.55, 0.5, -0.55, 2.7], 0.06, C(R.woodD));
    g.beginPath(); g.moveTo(-1.5, 2.25); g.quadraticCurveTo(-0.55, 3.25, 0.45, 2.25); g.closePath(); g.fillStyle = vgrad(g, R.thatch, 3.0, 2.25, 0.2); g.fill();
    g.strokeStyle = C(shade(R.thatch, 0.3)); g.lineWidth = 0.03;
    for (let k = -4; k <= 4; k++) { g.beginPath(); g.moveTo(-0.55, 2.95); g.lineTo(-0.55 + k * 0.24, 2.27); g.stroke(); }
    circ(g, 0.7, 0.62, 0.1); fill(g, R.gold); oval(g, 0.45, 0.55, 0.12, 0.05); fill(g, R.terracotta);
  } };

  // Washerman beating clothes on a stone; washing drying on the ground.
  S.dhobi = { w: 2.6, h: 1.8, n: 2, ms: 420, paint(g, R, P, T, fr) {
    rect(g, -0.1, 0, 0.8, 0.35, light(R.grey, 0.05));
    person(g, R, { x: -0.55, s: 0.95, dir: 1, top: R.skin, bottom: R.white, head: 'hair', arm: fr ? 3.0 : 1.4 });
    const ax = -0.55 + Math.sin(fr ? 3.0 : 1.4) * 0.48; const ay = 1.24 - Math.cos(fr ? 3.0 : 1.4) * 0.48;
    line(g, [ax, ay, ax + (fr ? -0.2 : 0.5), ay + (fr ? 0.5 : -0.15)], 0.1, C(R.sky));
    for (let k = 0; k < 3; k++) rect(g, 0.75 + k * 0.4, 0, 0.36, 0.05, T.cols[k + 1]);
  } };

  // A shepherd with a stick and a small flock.
  S.shepherd = { vars: 2, w: 3.2, h: 2.0, n: 2, ms: 650, paint(g, R, P, T, fr, v) {
    person(g, R, { x: -1.2, s: 0.95, dir: 1, top: R.white, bottom: R.white, head: 'turban', headC: v ? R.red : R.saffron, ph: fr * Math.PI, arm: 0.6 });
    line(g, [-0.95, 1.2, -0.75, 0], 0.035, C(R.woodL));
    for (let k = 0; k < 4; k++) {
      const x = -0.3 + k * 0.62; const col = k === 2 ? R.black : light(R.cream, 0.15);
      beast(g, R, { x, L: 0.55, H: 0.6, col, dir: 1, down: (k + fr) % 2 === 0, ph: fr + k, ears: true });
      oval(g, x, 0.42, 0.3, 0.15); fill(g, col);
    }
  } };

  // Boulders with grass tufts.
  S.rocks = { vars: 3, w: 2.8, h: 1.5, n: 1, paint(g, R, P, T, fr, v) {
    const st = mix(R.grey, R.clay, 0.35);
    const r = rng(81 + v);
    for (let k = 0; k < 3; k++) {
      const x = -0.8 + k * 0.8 + (r() - 0.5) * 0.3; const rx = 0.45 + r() * 0.35; const ry = 0.35 + r() * 0.45;
      oval(g, x, ry * 0.85, rx, ry); g.fillStyle = vgrad(g, k === 1 ? light(st, 0.08) : st, ry * 1.8, 0, 0.25); g.fill();
      oval(g, x - rx * 0.3, ry * 1.2, rx * 0.35, ry * 0.2); fill(g, light(st, 0.2));
    }
    for (let k = 0; k < 6; k++) { const x = -1.2 + k * 0.48; line(g, [x, 0, x - 0.08, 0.22], 0.03, C(R.leafL)); line(g, [x, 0, x + 0.08, 0.2], 0.03, C(R.leaf)); }
  } };

  // A roadside milestone: white stone, yellow cap.
  S.milestone = { w: 0.8, h: 1.1, n: 1, paint(g, R) {
    g.beginPath(); g.moveTo(-0.3, 0); g.lineTo(-0.3, 0.72); g.arc(0, 0.72, 0.3, Math.PI, 0, true); g.lineTo(0.3, 0); g.closePath(); fill(g, light(R.white, 0.05));
    g.beginPath(); g.moveTo(-0.3, 0.72); g.arc(0, 0.72, 0.3, Math.PI, 0, true); g.closePath(); fill(g, R.yellow);
    rect(g, -0.18, 0.35, 0.36, 0.08, R.black); rect(g, -0.12, 0.2, 0.24, 0.07, R.black);
    rect(g, -0.36, 0, 0.72, 0.06, shade(R.grey, 0.1));
  } };

  // A grassy, rocky hillock with a little white shrine and a flag on top (mid-distance in the hills).
  S.hillock = { big: true, vars: 3, w: 18, h: 7.5, n: 1, paint(g, R, P, T, fr, v) {
    const r = rng(91 + v);
    const gr = mix(R.grass, R.leafD, 0.3);
    g.beginPath(); g.moveTo(-9, 0);
    const peak = (v % 3 - 1) * 2.5;
    for (let k = 0; k <= 24; k++) { const x = -9 + k * 0.75; const d = (x - peak) / 8.5; g.lineTo(x, Math.max(0, 6.2 * Math.exp(-d * d * 2.2) + (r() - 0.5) * 0.35)); }
    g.lineTo(9, 0); g.closePath();
    g.fillStyle = vgrad(g, gr, 6.4, 0, 0.18); g.fill();
    for (let k = 0; k < 14; k++) { const x = peak + (r() - 0.5) * 12; const d = (x - peak) / 8.5; const y = 6.2 * Math.exp(-d * d * 2.2) * r() * 0.85; oval(g, x, y + 0.2, 0.3 + r() * 0.4, 0.2 + r() * 0.2); fill(g, mix(R.grey, R.clay, 0.3)); }
    for (let k = 0; k < 10; k++) { const x = peak + (r() - 0.5) * 13; const d = (x - peak) / 8.5; const y = 6.2 * Math.exp(-d * d * 2.2) * (0.3 + r() * 0.6); canopy(g, x, y + 0.5, 0.55, 0.45, [R.leafD, R.leaf, R.leafL], 300 + k + v * 20, 6); }
    if (v % 3 !== 1) {
      const y = 6.1;
      rect(g, peak - 0.35, y - 0.1, 0.7, 0.55, light(R.white, 0.08));
      poly(g, [[peak - 0.4, y + 0.45], [peak + 0.4, y + 0.45], [peak, y + 1.05]]); fill(g, light(R.white, 0.05));
      line(g, [peak, y + 1.0, peak, y + 1.4], 0.03, C(R.woodL)); poly(g, [[peak, y + 1.4], [peak + 0.45, y + 1.3], [peak, y + 1.18]]); fill(g, R.saffron);
    }
  } };

  // Milk cans on a cycle (the doodhwala).
  S.milkcycle = { vars: 2, w: 1.9, h: 1.8, n: 2, ms: 220, paint(g, R, P, T, fr, v) {
    g.translate(0, 0.03);
    bikeSide(g, R, 0, 0.32, fr, true);
    for (const dx of [-0.72, -0.4]) { rect(g, dx - 0.12, 0.45, 0.24, 0.45, R.silver); oval(g, dx, 0.9, 0.12, 0.04); fill(g, light(R.silver, 0.2)); rect(g, dx - 0.05, 0.9, 0.1, 0.08, R.silver); }
    const pa = (fr ? 1 : 0) * Math.PI;
    const kx = 0.05 + Math.cos(pa) * 0.15; const ky = 0.32 + Math.sin(pa) * 0.15;
    person(g, R, { x: -0.15, y: 0.25, s: 0.9, dir: 1, top: v ? R.white : R.cream, bottom: R.white, head: 'turban', headC: v ? R.white : R.saffron, arm: 1.5 });
    line(g, [-0.15, 1.0, kx, ky], 0.08, C(R.white));
  } };
  void zebu;
}

// ---- mountains behind the far layer, by stretch ------------------------------------------------------

const mtCache = new WeakMap();
export function mountains(P, T, w, h) {
  let m = mtCache.get(P);
  if (!m) { m = new Map(); mtCache.set(P, m); }
  const key = T.key + '|' + w + '|' + h;
  let c = m.get(key);
  if (c !== undefined) return c;
  if (m.size > 8) m.clear();
  c = null;
  if (typeof document !== 'undefined') {
    c = document.createElement('canvas');
    c.width = Math.max(1, w); c.height = Math.max(1, h);
    const g = c.getContext('2d');
    const R = roles(P);
    const hz = T.haze;
    const n = T.night;
    const r = rng(1234);
    const ridge = (base, amp, col, peaks, snow) => {
      g.fillStyle = C(col);
      g.beginPath(); g.moveTo(0, h);
      const pts = [];
      for (let x = 0; x <= w; x += w / 90) {
        let y = 0;
        for (let k = 0; k < peaks.length; k++) { const d = (x / w - peaks[k][0]) / peaks[k][1]; y = Math.max(y, Math.exp(-d * d) * peaks[k][2]); }
        y = base - amp * (0.6 + 0.4 * y) - (r() - 0.5) * h * 0.012;
        pts.push(x, y); g.lineTo(x, y);
      }
      g.lineTo(w, h); g.closePath(); g.fill();
      if (snow) {
        g.fillStyle = C(light(hz, 0.55), 0.8);
        for (let i = 0; i < pts.length; i += 2) { const y = pts[i + 1]; if (y < base - amp * 0.9) g.fillRect(pts[i] - w / 180, y, w / 90 + 1, (base - amp * 0.9 - y) * 0.8); }
      }
    };
    const pk = [];
    for (let k = 0; k < 7; k++) pk.push([r(), 0.05 + r() * 0.06, 0.55 + r() * 0.45]);
    ridge(h * 0.98, h * 0.95, shade(mix(hz, mix(R.violet, R.blue, 0.4), 0.42), n * 0.6), pk, T.key !== 'monsoon');
    const pk2 = [];
    for (let k = 0; k < 9; k++) pk2.push([r(), 0.05 + r() * 0.05, 0.4 + r() * 0.4]);
    ridge(h * 1.0, h * 0.62, shade(mix(hz, mix(R.teal, R.leafD, 0.5), 0.5), n * 0.7), pk2, false);
    const pk3 = [];
    for (let k = 0; k < 10; k++) pk3.push([r(), 0.04 + r() * 0.04, 0.3 + r() * 0.5]);
    ridge(h * 1.02, h * 0.38, shade(mix(hz, R.leafD, 0.62), n * 0.75), pk3, false);
  }
  m.set(key, c);
  return c;
}
