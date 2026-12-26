// Shogi evaluation: a linear function of simple features whose weights are learned by
// tools/train-shogi.mjs (Texel-style tuning on self-play games) and saved in policy.json.
// score_sente = sum_i W[i] * f_i(position); evaluate() can also emit the feature vector.

import { PROM, K, G, S, unpromote } from './core.js';

export const MAT = 0;            // + piece type 1..15 (16; the king's entry stays 0)
export const HAND = 16;          // + type 1..7 (8)
export const PST = 24;           // + group * 45 + relative row * 5 + folded column (10 groups)
export const GUARD = PST + 450;  // own gold/silver next to own king
export const NEAR = GUARD + 1;   // enemy pieces within two squares of own king
export const TEMPO = NEAR + 1;
export const N_WEIGHTS = TEMPO + 1;

// Group of each type for the piece-square table: P L N S gold-like B R K horse dragon.
const GROUP = [0, 0, 1, 2, 3, 4, 5, 6, 7, 4, 4, 4, 4, 0, 8, 9];

export function baselineWeights() {
  const w = new Array(N_WEIGHTS).fill(0);
  const board = { 1: 90, 2: 230, 3: 260, 4: 370, 5: 440, 6: 570, 7: 640, 9: 530, 10: 490, 11: 510, 12: 500, 14: 830, 15: 950 };
  const hand = { 1: 100, 2: 260, 3: 290, 4: 400, 5: 480, 6: 620, 7: 700 };
  for (const [t, v] of Object.entries(board)) w[MAT + Number(t)] = v;
  for (const [t, v] of Object.entries(hand)) w[HAND + Number(t)] = v;
  return w;
}

// Score from the side to move's point of view. `feat` (Float64Array of N_WEIGHTS) receives the
// Sente-point-of-view feature vector so that score_sente = dot(W, feat).
export function evaluate(pos, W, feat = null) {
  const b = pos.b;
  let s = 0;
  const k0 = pos.king[0], k1 = pos.king[1];
  const kr = [(k0 / 9) | 0, (k1 / 9) | 0], kc = [k0 % 9, k1 % 9];
  const guard = [0, 0], near = [0, 0];
  for (let sq = 0; sq < 81; sq++) {
    const p = b[sq];
    if (!p) continue;
    const t = p & 15, c = p >> 4, sign = c ? -1 : 1;
    const r = (sq / 9) | 0, f = sq % 9;
    const rel = c ? 8 - r : r, fold = f < 5 ? f : 8 - f;
    const pi = PST + GROUP[t] * 45 + rel * 5 + fold;
    s += sign * (W[MAT + t] + W[pi]);
    if (feat) { feat[MAT + t] += sign; feat[pi] += sign; }
    if (t === K) continue;
    // Within one square of own king: gold-like and silvers guard it.
    const dr0 = Math.abs(r - kr[c]), df0 = Math.abs(f - kc[c]);
    if (dr0 <= 1 && df0 <= 1) { const u = unpromote(t); if (u === G || u === S || (t > PROM && t < 13)) guard[c]++; }
    const e = c ^ 1;
    if (Math.abs(r - kr[e]) <= 2 && Math.abs(f - kc[e]) <= 2) near[e]++;
  }
  for (let t = 1; t <= 7; t++) {
    const d = pos.hand[0][t] - pos.hand[1][t];
    if (d) { s += d * W[HAND + t]; if (feat) feat[HAND + t] += d; }
  }
  const dg = guard[0] - guard[1], dn = near[0] - near[1];
  s += dg * W[GUARD] + dn * W[NEAR];
  const tempo = pos.side ? -1 : 1;
  s += tempo * W[TEMPO];
  if (feat) { feat[GUARD] += dg; feat[NEAR] += dn; feat[TEMPO] += tempo; }
  return pos.side ? -s : s;
}
