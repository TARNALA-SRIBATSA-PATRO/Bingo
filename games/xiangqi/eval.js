// Xiangqi evaluation: a linear function of simple features whose weights are learned by
// tools/train-xiangqi.mjs (Texel-style tuning on self-play games) and saved in policy.json.
//   score_red = sum_i W[i] * f_i(position)
// evaluate() can also emit the red-point-of-view feature vector, so the trainer fits exactly the
// function the bot uses.

import { RED, HORSE, ROOK, CANNON, RAYS, HORSE_MOVES } from './core.js';

export const MAT = 0;              // + type - 1 (7; the general's entry stays 0)
export const PST = 7;              // + (type - 1) * 50 + rank * 5 + folded file (350)
export const MOB = PST + 350;      // + 0 chariot, 1 horse, 2 cannon (3)
export const TEMPO = MOB + 3;      // side to move
export const N_WEIGHTS = TEMPO + 1;

// Untuned baseline: classic values, a crossed soldier worth double, every other positional weight zero.
export function baselineWeights() {
  const w = new Array(N_WEIGHTS).fill(0);
  [0, 200, 200, 400, 900, 450, 100].forEach((v, i) => { w[MAT + i] = v; });
  for (let r = 5; r < 10; r++) for (let f = 0; f < 5; f++) w[PST + 6 * 50 + r * 5 + f] = 100;
  return w;
}

// Score from the side to move's point of view. `feat` (Float64Array N_WEIGHTS) receives the red
// point-of-view features when given.
export function evaluate(pos, W, feat = null) {
  const b = pos.b;
  let s = 0;
  for (let sq = 0; sq < 90; sq++) {
    const p = b[sq];
    if (!p) continue;
    const t = p & 7, c = p >> 3, sg = c === RED ? 1 : -1;
    const r = c === RED ? (sq / 9) | 0 : 9 - ((sq / 9) | 0);
    const f = sq % 9, ff = f < 5 ? f : 8 - f;
    const ip = PST + (t - 1) * 50 + r * 5 + ff;
    s += sg * (W[MAT + t - 1] + W[ip]);
    if (feat) { feat[MAT + t - 1] += sg; feat[ip] += sg; }
    if (t === ROOK || t === CANNON) {
      let n = 0;
      for (let d = 0; d < 4; d++) {
        const ray = RAYS[sq][d];
        for (let i = 0; i < ray.length; i++) { if (b[ray[i]]) { if (t === ROOK && (b[ray[i]] >> 3) !== c) n++; break; } n++; }
      }
      const im = MOB + (t === ROOK ? 0 : 2);
      s += sg * W[im] * n;
      if (feat) feat[im] += sg * n;
    } else if (t === HORSE) {
      let n = 0;
      const hm = HORSE_MOVES[sq];
      for (let i = 0; i < hm.length; i++) if (!b[hm[i][1]]) { const q = b[hm[i][0]]; if (!q || (q >> 3) !== c) n++; }
      s += sg * W[MOB + 1] * n;
      if (feat) feat[MOB + 1] += sg * n;
    }
  }
  const stm = pos.side === RED ? 1 : -1;
  if (feat) feat[TEMPO] += stm;
  return stm * s + W[TEMPO];
}

