// Chess evaluation: a linear function of hand-picked features whose weights are learned by
// tools/train-chess.mjs (Texel-style tuning on self-play games) and saved in policy.json.
//
// Every term is tapered between a middlegame and an endgame weight by the game phase, so the
// whole evaluation is  sum_i W[i] * f_i(position)  and the trainer can fit W by gradient descent
// on exactly the same function the bot uses (evaluate() can also emit the feature vector).

import { PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, WHITE } from './core.js';

// Flat weight layout.
export const MAT_MG = 0;            // +t-1 for P N B R Q (5)
export const MAT_EG = 5;            // (5)
export const PST_MG = 10;           // + (t-1)*32 + sq32, t = 1..6 (192)
export const PST_EG = PST_MG + 192; // (192)
export const MOB_MG = PST_EG + 192; // + N B R Q (4)
export const MOB_EG = MOB_MG + 4;   // (4)
export const BPAIR = MOB_EG + 4;    // mg, eg
export const PASSED_MG = BPAIR + 2; // + relative rank 1..6 -> index rank-1 (6)
export const PASSED_EG = PASSED_MG + 6;
export const DOUBLED = PASSED_EG + 6;  // mg, eg
export const ISOLATED = DOUBLED + 2;   // mg, eg
export const SHIELD = ISOLATED + 2;    // mg, eg
export const ROOK_OPEN = SHIELD + 2;   // mg, eg
export const ROOK_SEMI = ROOK_OPEN + 2;// mg, eg
export const TEMPO = ROOK_SEMI + 2;    // one weight, side to move
export const N_WEIGHTS = TEMPO + 1;

// Untuned baseline: classic material values, every positional weight zero.
export function baselineWeights() {
  const w = new Array(N_WEIGHTS).fill(0);
  [100, 310, 320, 500, 900].forEach((v, i) => { w[MAT_MG + i] = v; w[MAT_EG + i] = v; });
  return w;
}

const PHASE_W = [0, 0, 1, 1, 2, 4, 0];
const N_OFF = [33, 31, 18, 14, -33, -31, -18, -14];
const K_OFF = [1, -1, 16, -16, 15, 17, -15, -17];
const B_OFF = [15, 17, -15, -17];
const R_OFF = [1, -1, 16, -16];

// Mirrored 32-square index (files a-d folded onto h-e), rank relative to the piece's owner.
function sq32(sq, color) {
  const f = sq & 7, r = color === WHITE ? sq >> 4 : 7 - (sq >> 4);
  return r * 4 + (f < 4 ? f : 7 - f);
}

// Accumulators shared by add() so the hot path allocates nothing.
let accMg = 0, accEg = 0, curW = null, curFeat = null, curMg = 0, curEg = 0;
function add(im, ie, v) {
  accMg += curW[im] * v; accEg += curW[ie] * v;
  if (curFeat !== null) { curFeat[im] += v * curMg; curFeat[ie] += v * curEg; }
}

const pawnFiles = [new Int8Array(8), new Int8Array(8)];
const minRank = [new Int8Array(8), new Int8Array(8)];
const maxRank = [new Int8Array(8), new Int8Array(8)];

// Score from the side to move's point of view (centipawns). When `feat` (a Float64Array of
// N_WEIGHTS) is given, it receives the white-point-of-view feature vector so that
// score_white = dot(W, feat).
export function evaluate(pos, W, feat = null) {
  const b = pos.b;
  let phase = 0;
  for (let c = 0; c < 2; c++) {
    pawnFiles[c].fill(0); minRank[c].fill(8); maxRank[c].fill(-1);
  }
  const bishops = [0, 0];
  const others = [0, 0], heavy = [0, 0], kings = [0, 0];
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = b[sq];
    if (!p) continue;
    const t = p & 7, c = p >> 3;
    phase += PHASE_W[t];
    if (t === KING) kings[c] = sq; else { others[c]++; heavy[c] += t === PAWN ? 1 : t <= BISHOP ? 3 : t === ROOK ? 5 : 9; }
    if (t === PAWN) {
      const f = sq & 7, r = sq >> 4;
      pawnFiles[c][f]++;
      if (r < minRank[c][f]) minRank[c][f] = r;
      if (r > maxRank[c][f]) maxRank[c][f] = r;
    } else if (t === BISHOP) bishops[c]++;
  }
  if (phase > 24) phase = 24;
  const mg = phase / 24, eg = 1 - mg;
  accMg = 0; accEg = 0; curW = W; curFeat = feat; curMg = mg; curEg = eg;

  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = b[sq];
    if (!p) continue;
    const t = p & 7, c = p >> 3, sgn = c === WHITE ? 1 : -1;
    if (t !== KING) add(MAT_MG + t - 1, MAT_EG + t - 1, sgn);
    const s = sq32(sq, c);
    add(PST_MG + (t - 1) * 32 + s, PST_EG + (t - 1) * 32 + s, sgn);
    const them = c ^ 1;
    if (t === PAWN) {
      const f = sq & 7, r = sq >> 4;
      const rel = c === WHITE ? r : 7 - r;
      let passed = true;
      for (let ff = f - 1; ff <= f + 1 && passed; ff++) {
        if (ff < 0 || ff > 7) continue;
        if (c === WHITE ? maxRank[them][ff] > r : (minRank[them][ff] < r && minRank[them][ff] < 8)) passed = false;
      }
      if (passed && rel >= 1 && rel <= 6) add(PASSED_MG + rel - 1, PASSED_EG + rel - 1, sgn);
      if ((f === 0 || !pawnFiles[c][f - 1]) && (f === 7 || !pawnFiles[c][f + 1])) add(ISOLATED, ISOLATED + 1, sgn);
    } else if (t === KNIGHT || t === KING) {
      if (t === KNIGHT) {
        let mob = 0;
        for (let i = 0; i < 8; i++) {
          const to = sq + N_OFF[i];
          if (to & 0x88) continue;
          const q = b[to];
          if (!q || (q >> 3) === them) mob++;
        }
        add(MOB_MG, MOB_EG, sgn * mob);
      } else {
        // Pawn shield: own pawns one and two ranks in front of the king on its file and neighbours.
        const fwd = c === WHITE ? 16 : -16;
        let shield = 0;
        for (let df = -1; df <= 1; df++) {
          const s1 = sq + fwd + df;
          if (!(s1 & 0x88) && b[s1] === ((c << 3) | PAWN)) shield++;
          const s2 = s1 + fwd;
          if (!(s2 & 0x88) && !(s1 & 0x88) && b[s2] === ((c << 3) | PAWN)) shield += 0.5;
        }
        add(SHIELD, SHIELD + 1, sgn * shield);
      }
    } else {
      const dirs = t === BISHOP ? B_OFF : t === ROOK ? R_OFF : K_OFF;
      let mob = 0;
      for (let i = 0; i < dirs.length; i++) {
        const d = dirs[i];
        let to = sq + d;
        while (!(to & 0x88)) {
          const q = b[to];
          if (!q) mob++;
          else { if ((q >> 3) === them) mob++; break; }
          to += d;
        }
      }
      const k = t === BISHOP ? 1 : t === ROOK ? 2 : 3;
      add(MOB_MG + k, MOB_EG + k, sgn * mob);
      if (t === ROOK) {
        const f = sq & 7;
        if (!pawnFiles[c][f]) {
          if (!pawnFiles[them][f]) add(ROOK_OPEN, ROOK_OPEN + 1, sgn);
          else add(ROOK_SEMI, ROOK_SEMI + 1, sgn);
        }
      }
    }
  }
  for (let c = 0; c < 2; c++) {
    const sgn = c === WHITE ? 1 : -1;
    if (bishops[c] >= 2) add(BPAIR, BPAIR + 1, sgn);
    let doubled = 0;
    for (let f = 0; f < 8; f++) if (pawnFiles[c][f] > 1) doubled += pawnFiles[c][f] - 1;
    if (doubled) add(DOUBLED, DOUBLED + 1, sgn * doubled);
  }
  // Mop-up (fixed, not learned): with a lone enemy king, drive it to the edge and walk the king in.
  let mop = 0;
  for (let c = 0; c < 2; c++) {
    if (others[c ^ 1] === 0 && heavy[c] >= 5) {
      const ek = kings[c ^ 1], mk = kings[c];
      const ef = ek & 7, er = ek >> 4;
      const cmd = Math.max(3 - ef, ef - 4) + Math.max(3 - er, er - 4);
      const dist = Math.abs(ef - (mk & 7)) + Math.abs(er - (mk >> 4));
      mop += (c === WHITE ? 1 : -1) * (12 * cmd + 5 * (14 - dist));
    }
  }
  const stm = pos.side === WHITE ? 1 : -1;
  if (feat) feat[TEMPO] += stm;
  const score = accMg * mg + accEg * eg + W[TEMPO] * stm + (feat ? 0 : mop);
  curW = null; curFeat = null;
  return pos.side === WHITE ? score : -score;
}

// Plain material count in centipawns from White's point of view (adjudication, draw offers).
export function materialBalance(pos) {
  const v = [0, 100, 310, 320, 500, 900, 0];
  let s = 0;
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = pos.b[sq];
    if (p) s += (p >> 3) === WHITE ? v[p & 7] : -v[p & 7];
  }
  return s;
}

