// Shogi core: 9x9 board with make/unmake, pseudo-legal and legal move generation (drops, promotion,
// nifu, no pawn-drop mate, dead-piece rules), attack tests, SFEN and Zobrist hashing. Shared by the
// rules module (index.js), the bot (bot.js) and the trainer. Pure; no clock, no Math.random.
//
// Squares: sq = row * 9 + col. Row 0 is rank a (Gote's back rank, top), col 0 is file 9 (left as
// Sente sees the board). Square names are USI style: file digit + rank letter, e.g. '7g'.
// Pieces: type | colour << 4, colour 0 = Sente (moves first, bottom), 1 = Gote. 0 = empty.
// Types: 1 P, 2 L, 3 N, 4 S, 5 G, 6 B, 7 R, 8 K; promoted = type + 8: 9 +P, 10 +L, 11 +N, 12 +S,
// 14 +B (horse), 15 +R (dragon).

export const SENTE = 0, GOTE = 1;
export const P = 1, L = 2, N = 3, S = 4, G = 5, B = 6, R = 7, K = 8, PROM = 8;
export const START_SFEN = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1';

const LETTER = ['', 'P', 'L', 'N', 'S', 'G', 'B', 'R', 'K'];
const TYPE_OF = { P, L, N, S, G, B, R, K };
const RANKS = 'abcdefghi';

export const canPromote = (t) => t >= P && t <= R && t !== G;
export const unpromote = (t) => (t > PROM ? t - PROM : t);
const goldLike = (t) => t === G || (t >= 9 && t <= 12);

// Move: to | from << 7 | promote << 14 | dropType << 15 (dropType 1..7, then from is 0).
export const encodeMove = (from, to, promo = 0, drop = 0) => to | (from << 7) | (promo << 14) | (drop << 15);
export const mTo = (m) => m & 127;
export const mFrom = (m) => (m >> 7) & 127;
export const mPromo = (m) => (m >> 14) & 1;
export const mDrop = (m) => (m >> 15) & 7;

export const sqName = (sq) => String(9 - (sq % 9)) + RANKS[(sq / 9) | 0];
export function sqFromName(s) {
  if (typeof s !== 'string' || !/^[1-9][a-i]$/.test(s)) return -1;
  return RANKS.indexOf(s[1]) * 9 + (9 - Number(s[0]));
}
export const rowOf = (sq) => (sq / 9) | 0;
export const colOf = (sq) => sq % 9;
// Piece code for views: '+P', 'K', lower case for Gote.
export function pieceCode(p) {
  if (!p) return '';
  const t = p & 15, c = p >> 4;
  const s = (t > PROM ? '+' : '') + LETTER[unpromote(t)];
  return c ? s.toLowerCase() : s;
}
export const inZone = (sq, c) => (c === SENTE ? sq < 27 : sq >= 54);

// ---- tables -----------------------------------------------------------------------------------
const D_GOLD = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0]];
const D_SILVER = [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 1]];
const D_KING = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const D_ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const D_DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

function steps(sq, dirs, c) {
  const r = rowOf(sq), f = colOf(sq), out = [];
  for (const [dr, df] of dirs) {
    const rr = r + (c ? -dr : dr), ff = f + df;
    if (rr >= 0 && rr < 9 && ff >= 0 && ff < 9) out.push(rr * 9 + ff);
  }
  return out;
}
function ray(sq, dr, df) {
  const out = [];
  let r = rowOf(sq) + dr, f = colOf(sq) + df;
  while (r >= 0 && r < 9 && f >= 0 && f < 9) { out.push(r * 9 + f); r += dr; f += df; }
  return out;
}
export const ST_P = [[], []], ST_N = [[], []], ST_S = [[], []], ST_G = [[], []], LANCE = [[], []];
export const ST_K = [], ST_O = [], ST_D = [], ORTH = [], DIAG = [];
for (let sq = 0; sq < 81; sq++) {
  for (const c of [0, 1]) {
    ST_P[c][sq] = steps(sq, [[-1, 0]], c);
    ST_N[c][sq] = steps(sq, [[-2, -1], [-2, 1]], c);
    ST_S[c][sq] = steps(sq, D_SILVER, c);
    ST_G[c][sq] = steps(sq, D_GOLD, c);
    LANCE[c][sq] = ray(sq, c ? 1 : -1, 0);
  }
  ST_K[sq] = steps(sq, D_KING, 0);
  ST_O[sq] = steps(sq, D_ORTH, 0);
  ST_D[sq] = steps(sq, D_DIAG, 0);
  ORTH[sq] = D_ORTH.map(([dr, df]) => ray(sq, dr, df));
  DIAG[sq] = D_DIAG.map(([dr, df]) => ray(sq, dr, df));
}

// ---- hashing ----------------------------------------------------------------------------------
let zs = 0x51a7e3d1;
function zr() { zs ^= zs << 13; zs ^= zs >>> 17; zs ^= zs << 5; return zs | 0; }
const ZP1 = new Int32Array(32 * 81), ZP2 = new Int32Array(32 * 81);
for (let i = 0; i < ZP1.length; i++) { ZP1[i] = zr(); ZP2[i] = zr(); }
const ZH1 = new Int32Array(2 * 8 * 20), ZH2 = new Int32Array(2 * 8 * 20); // colour, type, count
for (let i = 0; i < ZH1.length; i++) { ZH1[i] = zr(); ZH2[i] = zr(); }
const ZS1 = zr(), ZS2 = zr();
const hIdx = (c, t, n) => (c * 8 + t) * 20 + n;

function newPos() {
  return { b: new Int8Array(81), hand: [new Int8Array(8), new Int8Array(8)], side: SENTE, king: [-1, -1], h1: 0, h2: 0, stack: [], ply: 1 };
}

export function computeHash(pos) {
  let h1 = 0, h2 = 0;
  for (let sq = 0; sq < 81; sq++) { const p = pos.b[sq]; if (p) { h1 ^= ZP1[p * 81 + sq]; h2 ^= ZP2[p * 81 + sq]; } }
  for (let c = 0; c < 2; c++) for (let t = 1; t <= 7; t++) { const i = hIdx(c, t, pos.hand[c][t]); h1 ^= ZH1[i]; h2 ^= ZH2[i]; }
  if (pos.side) { h1 ^= ZS1; h2 ^= ZS2; }
  pos.h1 = h1; pos.h2 = h2;
}

// ---- SFEN -------------------------------------------------------------------------------------
export function fromSFEN(sfen) {
  if (typeof sfen !== 'string' || sfen.length > 200) return null;
  const parts = sfen.trim().split(/\s+/);
  if (parts.length < 3 || parts.length > 4) return null;
  const pos = newPos();
  const rows = parts[0].split('/');
  if (rows.length !== 9) return null;
  const kings = [0, 0];
  for (let r = 0; r < 9; r++) {
    let f = 0, prom = false;
    for (const ch of rows[r]) {
      if (ch === '+') { if (prom) return null; prom = true; continue; }
      if (/[1-9]/.test(ch)) { if (prom) return null; f += Number(ch); if (f > 9) return null; continue; }
      const t = TYPE_OF[ch.toUpperCase()];
      if (!t || f > 8) return null;
      if (prom && !canPromote(t)) return null;
      const c = ch === ch.toUpperCase() ? 0 : 1;
      const sq = r * 9 + f;
      pos.b[sq] = (prom ? t + PROM : t) | (c << 4);
      if (t === K) { kings[c]++; pos.king[c] = sq; }
      prom = false;
      f++;
    }
    if (f !== 9 || prom) return null;
  }
  if (kings[0] !== 1 || kings[1] !== 1) return null;
  if (parts[1] !== 'b' && parts[1] !== 'w') return null;
  pos.side = parts[1] === 'w' ? 1 : 0;
  if (parts[2] !== '-') {
    const re = /(\d*)([PLNSGBRplnsgbr])/g;
    let used = 0, mt;
    while ((mt = re.exec(parts[2]))) {
      const n = mt[1] ? Number(mt[1]) : 1;
      if (n < 1 || n > 18) return null;
      const c = mt[2] === mt[2].toUpperCase() ? 0 : 1;
      pos.hand[c][TYPE_OF[mt[2].toUpperCase()]] += n;
      used += mt[0].length;
    }
    if (used !== parts[2].length) return null;
  }
  pos.ply = parts[3] ? Math.max(1, Number(parts[3]) | 0) : 1;
  computeHash(pos);
  return pos;
}

export function boardSFEN(pos) {
  const rows = [];
  for (let r = 0; r < 9; r++) {
    let s = '', e = 0;
    for (let f = 0; f < 9; f++) {
      const p = pos.b[r * 9 + f];
      if (!p) { e++; continue; }
      if (e) { s += e; e = 0; }
      s += pieceCode(p);
    }
    if (e) s += e;
    rows.push(s);
  }
  return rows.join('/');
}
export function handSFEN(pos) {
  let s = '';
  for (const c of [0, 1]) for (const t of [R, B, G, S, N, L, P]) {
    const n = pos.hand[c][t];
    if (n) s += (n > 1 ? n : '') + (c ? LETTER[t].toLowerCase() : LETTER[t]);
  }
  return s || '-';
}
export const toSFEN = (pos) => `${boardSFEN(pos)} ${pos.side ? 'w' : 'b'} ${handSFEN(pos)} ${pos.ply}`;
// Position identity for repetition: board, hands and side to move.
export const repetitionKey = (pos) => `${boardSFEN(pos)} ${pos.side ? 'w' : 'b'} ${handSFEN(pos)}`;

// ---- attacks ----------------------------------------------------------------------------------
// Is `sq` attacked by colour `by`? Tables of the other colour, read from sq, give the squares a
// `by` piece would attack sq from.
export function isAttacked(pos, sq, by) {
  const b = pos.b, o = by ^ 1, bc = by << 4;
  let x, t, p;
  for (x of ST_P[o][sq]) if (b[x] === (P | bc)) return true;
  for (x of ST_N[o][sq]) if (b[x] === (N | bc)) return true;
  for (x of ST_S[o][sq]) if (b[x] === (S | bc)) return true;
  for (x of ST_G[o][sq]) { p = b[x]; if (p && (p >> 4) === by && goldLike(p & 15)) return true; }
  for (x of ST_O[sq]) { p = b[x]; if (p && (p >> 4) === by && ((t = p & 15) === K || t === B + PROM)) return true; }
  for (x of ST_D[sq]) { p = b[x]; if (p && (p >> 4) === by && ((t = p & 15) === K || t === R + PROM)) return true; }
  for (const rr of ORTH[sq]) for (x of rr) {
    p = b[x];
    if (!p) continue;
    if ((p >> 4) === by && ((t = p & 15) === R || t === R + PROM)) return true;
    break;
  }
  for (x of LANCE[o][sq]) { p = b[x]; if (!p) continue; if (p === (L | bc)) return true; break; }
  for (const rr of DIAG[sq]) for (x of rr) {
    p = b[x];
    if (!p) continue;
    if ((p >> 4) === by && ((t = p & 15) === B || t === B + PROM)) return true;
    break;
  }
  return false;
}
export const inCheck = (pos) => isAttacked(pos, pos.king[pos.side], pos.side ^ 1);

// ---- move generation --------------------------------------------------------------------------
// The last rank(s) where a piece could never move again: it must promote there, and may not be dropped.
function dead(t, sq, c) {
  const rel = c ? 8 - rowOf(sq) : rowOf(sq);
  if (t === P || t === L) return rel === 0;
  if (t === N) return rel <= 1;
  return false;
}

function addMoves(pos, out, from, to, t, c, capsOnly) {
  if (canPromote(t) && (inZone(from, c) || inZone(to, c))) {
    out.push(encodeMove(from, to, 1));
    if (!dead(t, to, c) && !capsOnly) out.push(encodeMove(from, to, 0));
  } else out.push(encodeMove(from, to, 0));
}

// Add the moves from -> to; false when the square is not empty (a ray stops there).
function tryTo(b, out, from, to, t, c, capsOnly) {
  const q = b[to];
  if (q && (q >> 4) === c) return false;
  if (!capsOnly || q || (canPromote(t) && (inZone(from, c) || inZone(to, c)))) addMoves(null, out, from, to, t, c, capsOnly && !q);
  return !q;
}

// Pseudo-legal moves for the side to move. capsOnly: captures and promotions only (quiescence).
export function genMoves(pos, out = [], capsOnly = false, only = -1) {
  const b = pos.b, c = pos.side;
  for (let from = 0; from < 81; from++) {
    if (only >= 0 && from !== only) continue;
    const p = b[from];
    if (!p || (p >> 4) !== c) continue;
    const t = p & 15;
    let list = null;
    switch (t) {
      case P: list = ST_P[c][from]; break;
      case N: list = ST_N[c][from]; break;
      case S: list = ST_S[c][from]; break;
      case K: list = ST_K[from]; break;
      case B + PROM: list = ST_O[from]; break;
      case R + PROM: list = ST_D[from]; break;
      default: if (goldLike(t)) list = ST_G[c][from];
    }
    if (list) for (const to of list) tryTo(b, out, from, to, t, c, capsOnly);
    if (t === L) { for (const to of LANCE[c][from]) if (!tryTo(b, out, from, to, t, c, capsOnly) || b[to]) break; }
    if (t === R || t === R + PROM) for (const rr of ORTH[from]) for (const to of rr) { if (!tryTo(b, out, from, to, t, c, capsOnly) || b[to]) break; }
    if (t === B || t === B + PROM) for (const rr of DIAG[from]) for (const to of rr) { if (!tryTo(b, out, from, to, t, c, capsOnly) || b[to]) break; }
  }
  if (capsOnly || only >= 0) return out;
  const hand = pos.hand[c];
  let any = false;
  for (let t = 1; t <= 7; t++) if (hand[t]) { any = true; break; }
  if (!any) return out;
  // Files that already hold an unpromoted pawn of ours (nifu).
  let pawnFiles = 0;
  if (hand[P]) for (let sq = 0; sq < 81; sq++) if (b[sq] === (P | (c << 4))) pawnFiles |= 1 << colOf(sq);
  for (let t = 1; t <= 7; t++) {
    if (!hand[t]) continue;
    for (let to = 0; to < 81; to++) {
      if (b[to] || dead(t, to, c)) continue;
      if (t === P && (pawnFiles >> colOf(to)) & 1) continue;
      out.push(encodeMove(0, to, 0, t));
    }
  }
  return out;
}

export function makeMove(pos, m) {
  const b = pos.b, c = pos.side, to = mTo(m), drop = mDrop(m);
  let ucap = 0;
  let h1 = pos.h1, h2 = pos.h2;
  const o1 = h1, o2 = h2;
  if (drop) {
    const p = drop | (c << 4);
    let i = hIdx(c, drop, pos.hand[c][drop]); h1 ^= ZH1[i]; h2 ^= ZH2[i];
    pos.hand[c][drop]--;
    i = hIdx(c, drop, pos.hand[c][drop]); h1 ^= ZH1[i]; h2 ^= ZH2[i];
    b[to] = p; h1 ^= ZP1[p * 81 + to]; h2 ^= ZP2[p * 81 + to];
  } else {
    const from = mFrom(m), p = b[from], cap = b[to];
    ucap = cap;
    if (cap) {
      h1 ^= ZP1[cap * 81 + to]; h2 ^= ZP2[cap * 81 + to];
      const ct = unpromote(cap & 15);
      let i = hIdx(c, ct, pos.hand[c][ct]); h1 ^= ZH1[i]; h2 ^= ZH2[i];
      pos.hand[c][ct]++;
      i = hIdx(c, ct, pos.hand[c][ct]); h1 ^= ZH1[i]; h2 ^= ZH2[i];
    }
    const np = mPromo(m) ? p + PROM : p;
    h1 ^= ZP1[p * 81 + from]; h2 ^= ZP2[p * 81 + from];
    h1 ^= ZP1[np * 81 + to]; h2 ^= ZP2[np * 81 + to];
    b[from] = 0; b[to] = np;
    if ((p & 15) === K) pos.king[c] = to;
  }
  pos.side = c ^ 1; h1 ^= ZS1; h2 ^= ZS2;
  pos.h1 = h1; pos.h2 = h2;
  pos.ply++;
  // Flat undo stack, four numbers per move: move, captured piece, old hashes.
  pos.stack.push(m, ucap, o1, o2);
}

export function unmakeMove(pos) {
  const st = pos.stack;
  const o2 = st.pop(), o1 = st.pop(), cap = st.pop(), m = st.pop();
  const to = mTo(m), drop = mDrop(m);
  pos.side ^= 1;
  const c = pos.side;
  if (drop) { pos.b[to] = 0; pos.hand[c][drop]++; }
  else {
    const from = mFrom(m), np = pos.b[to], p = mPromo(m) ? np - PROM : np;
    pos.b[from] = p; pos.b[to] = cap;
    if (cap) pos.hand[c][unpromote(cap & 15)]--;
    if ((p & 15) === K) pos.king[c] = from;
  }
  pos.h1 = o1; pos.h2 = o2;
  pos.ply--;
}

export function makeNull(pos) {
  pos.stack.push(-1, 0, pos.h1, pos.h2);
  pos.side ^= 1; pos.h1 ^= ZS1; pos.h2 ^= ZS2;
}
export function unmakeNull(pos) {
  const st = pos.stack;
  const o2 = st.pop(), o1 = st.pop();
  st.pop(); st.pop();
  pos.side ^= 1; pos.h1 = o1; pos.h2 = o2;
}

// Does the side to move have at least one legal move?
function hasLegal(pos) {
  const ms = genMoves(pos, []);
  const c = pos.side;
  for (const m of ms) {
    makeMove(pos, m);
    const ok = !isAttacked(pos, pos.king[c], c ^ 1);
    unmakeMove(pos);
    if (ok) return true;
  }
  return false;
}

// Make m only if legal (own king safe, and not a pawn drop that mates); true when made.
export function tryMake(pos, m) {
  const c = pos.side;
  makeMove(pos, m);
  if (isAttacked(pos, pos.king[c], c ^ 1)) { unmakeMove(pos); return false; }
  // Uchifuzume: a pawn dropped in front of the king gives check, but may not give checkmate.
  if (mDrop(m) === P && pos.king[c ^ 1] === mTo(m) + (c ? 9 : -9) && !hasLegal(pos)) { unmakeMove(pos); return false; }
  return true;
}
function legalAfter(pos, m) {
  if (!tryMake(pos, m)) return false;
  unmakeMove(pos);
  return true;
}

export function legalMoves(pos, only = -1) {
  const out = [];
  for (const m of genMoves(pos, [], false, only)) if (legalAfter(pos, m)) out.push(m);
  return out;
}

export function perft(pos, depth) {
  const ms = legalMoves(pos);
  if (depth <= 1) return ms.length;
  let n = 0;
  for (const m of ms) { makeMove(pos, m); n += perft(pos, depth - 1); unmakeMove(pos); }
  return n;
}

// USI notation: 7g7f, 8h2b+, P*5e.
export function moveToUsi(m) {
  const d = mDrop(m);
  if (d) return `${LETTER[d]}*${sqName(mTo(m))}`;
  return sqName(mFrom(m)) + sqName(mTo(m)) + (mPromo(m) ? '+' : '');
}
export function findUsi(pos, s, legal = null) {
  if (typeof s !== 'string' || s.length > 6) return 0;
  for (const m of legal || genMoves(pos, [])) if (moveToUsi(m) === s) return legal || legalAfter(pos, m) ? m : 0;
  return 0;
}

// Readable notation: P-7f, Bx2b+, S*5e, N-3c= (declined promotion). Uses the position before the move.
export function moveLabel(pos, m) {
  const d = mDrop(m), to = mTo(m);
  if (d) return `${LETTER[d]}*${sqName(to)}`;
  const from = mFrom(m), p = pos.b[from], t = p & 15;
  const name = (t > PROM ? '+' : '') + LETTER[unpromote(t)];
  let s = name + (pos.b[to] ? 'x' : '-') + sqName(to);
  if (mPromo(m)) s += '+';
  else if (canPromote(t) && (inZone(from, pos.side) || inZone(to, pos.side))) s += '=';
  return s;
}

// Entering-king declaration (27-point rule). Pieces in the enemy camp plus in hand: rook and
// bishop (and promoted) count 5, others 1. Needs: king in the enemy camp, not in check, ten
// other pieces in the camp, and 28 points for Sente or 27 for Gote.
export function declarationPoints(pos, c) {
  let pts = 0, count = 0;
  for (let sq = 0; sq < 81; sq++) {
    const p = pos.b[sq];
    if (!p || (p >> 4) !== c || !inZone(sq, c)) continue;
    const t = unpromote(p & 15);
    if (t === K) continue;
    count++; pts += t === B || t === R ? 5 : 1;
  }
  for (let t = 1; t <= 7; t++) pts += pos.hand[c][t] * (t === B || t === R ? 5 : 1);
  return { pts, count };
}
export function canDeclare(pos) {
  const c = pos.side;
  if (!inZone(pos.king[c], c) || inCheck(pos)) return false;
  const { pts, count } = declarationPoints(pos, c);
  return count >= 10 && pts >= (c === SENTE ? 28 : 27);
}
