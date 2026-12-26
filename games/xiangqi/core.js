// Xiangqi core: a 90-point board (9 files x 10 ranks) with make/unmake, move generation from
// precomputed tables, attack tests, a FEN-like position string, ICCS move names and Zobrist
// hashing. Shared by the rules module (index.js), the bot (bot.js) and the trainer. Pure: nothing
// here touches the clock or Math.random.
//
// Points: sq = rank * 9 + file, rank 0 = Red's back rank (bottom), file 0 = a. Names a0..i9 (ICCS).
// Pieces: 1..7 = Red K A B N R C P (general, advisor, elephant, horse, chariot, cannon, soldier),
// 9..15 = Black (type | 8). 0 = empty. Red (0) moves first.

export const RED = 0;
export const BLACK = 1;
export const KING = 1, ADVISOR = 2, ELEPHANT = 3, HORSE = 4, ROOK = 5, CANNON = 6, PAWN = 7;

export const START_FEN = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w';
const PIECE_CHARS = ' KABNRCP KABNRCP';
const CHAR_TYPE = { K: 1, A: 2, B: 3, N: 4, R: 5, C: 6, P: 7 };

export const mFrom = (m) => m & 127;
export const mTo = (m) => (m >> 7) & 127;
export const encodeMove = (from, to) => from | (to << 7);

const FILES = 'abcdefghi';
export const sqName = (sq) => FILES[sq % 9] + Math.floor(sq / 9);
export function sqFromName(s) {
  if (typeof s !== 'string' || !/^[a-i][0-9]$/.test(s)) return -1;
  return (s.charCodeAt(1) - 48) * 9 + (s.charCodeAt(0) - 97);
}
export const rankOf = (sq) => (sq / 9) | 0;
export const fileOf = (sq) => sq % 9;
export function pieceChar(p) {
  if (!p) return '';
  const c = PIECE_CHARS[p];
  return p & 8 ? c.toLowerCase() : c;
}
export const moveToIccs = (m) => sqName(mFrom(m)) + sqName(mTo(m));

// ---------------------------------------------------------------------------------------------
// Tables
const at = (r, f) => (r >= 0 && r < 10 && f >= 0 && f < 9 ? r * 9 + f : -1);
const inPalace = (r, f) => r >= 0 && r < 10 && f >= 3 && f <= 5 && (r <= 2 || r >= 7);
const samePalace = (r1, r2) => (r1 <= 2) === (r2 <= 2);

export const KING_MOVES = [], ADV_MOVES = [], ELE_MOVES = [], HORSE_MOVES = [], HORSE_ATT = [];
export const PAWN_MOVES = [[], []], PAWN_ATT = [[], []];
export const RAYS = []; // RAYS[sq][d] = squares outward, d: 0 up (+rank), 1 down, 2 left, 3 right

for (let sq = 0; sq < 90; sq++) {
  const r = rankOf(sq), f = fileOf(sq);
  KING_MOVES[sq] = []; ADV_MOVES[sq] = []; ELE_MOVES[sq] = []; HORSE_MOVES[sq] = []; HORSE_ATT[sq] = [];
  PAWN_MOVES[0][sq] = []; PAWN_MOVES[1][sq] = []; PAWN_ATT[0][sq] = []; PAWN_ATT[1][sq] = [];
  if (inPalace(r, f)) {
    for (const [dr, df] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const r2 = r + dr, f2 = f + df;
      if (inPalace(r2, f2) && samePalace(r, r2)) KING_MOVES[sq].push(at(r2, f2));
    }
    for (const [dr, df] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const r2 = r + dr, f2 = f + df;
      if (inPalace(r2, f2) && samePalace(r, r2)) ADV_MOVES[sq].push(at(r2, f2));
    }
  }
  for (const [dr, df] of [[2, 2], [2, -2], [-2, 2], [-2, -2]]) {
    const r2 = r + dr, f2 = f + df;
    if (at(r2, f2) < 0 || (r <= 4) !== (r2 <= 4)) continue;
    ELE_MOVES[sq].push([at(r2, f2), at(r + dr / 2, f + df / 2)]);
  }
  for (const [dr, df] of [[2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [-1, 2], [1, -2], [-1, -2]]) {
    const to = at(r + dr, f + df);
    if (to < 0) continue;
    const leg = Math.abs(dr) === 2 ? at(r + dr / 2, f) : at(r, f + df / 2);
    HORSE_MOVES[sq].push([to, leg]);
  }
  for (let c = 0; c < 2; c++) {
    const fwd = c === RED ? 1 : -1;
    const crossed = c === RED ? r >= 5 : r <= 4;
    const t = at(r + fwd, f);
    if (t >= 0) PAWN_MOVES[c][sq].push(t);
    if (crossed) { if (f > 0) PAWN_MOVES[c][sq].push(at(r, f - 1)); if (f < 8) PAWN_MOVES[c][sq].push(at(r, f + 1)); }
  }
  RAYS[sq] = [[], [], [], []];
  for (let k = r + 1; k < 10; k++) RAYS[sq][0].push(at(k, f));
  for (let k = r - 1; k >= 0; k--) RAYS[sq][1].push(at(k, f));
  for (let k = f - 1; k >= 0; k--) RAYS[sq][2].push(at(r, k));
  for (let k = f + 1; k < 9; k++) RAYS[sq][3].push(at(r, k));
}
for (let sq = 0; sq < 90; sq++) {
  for (const [to, leg] of HORSE_MOVES[sq]) HORSE_ATT[to].push([sq, leg]);
  for (let c = 0; c < 2; c++) for (const to of PAWN_MOVES[c][sq]) PAWN_ATT[c][to].push(sq);
}

// ---------------------------------------------------------------------------------------------
// Zobrist keys: two independent 32-bit keys from a fixed xorshift seed.
let zs = 0x3c6ef372;
function zr() { zs ^= zs << 13; zs ^= zs >>> 17; zs ^= zs << 5; return zs | 0; }
const ZP1 = new Int32Array(16 * 90), ZP2 = new Int32Array(16 * 90);
for (let i = 0; i < 16 * 90; i++) { ZP1[i] = zr(); ZP2[i] = zr(); }
const ZS1 = zr(), ZS2 = zr();

function newPos() {
  return { b: new Int8Array(90), side: RED, king: [-1, -1], half: 0, h1: 0, h2: 0, stack: [] };
}

export function computeHash(pos) {
  let h1 = 0, h2 = 0;
  for (let sq = 0; sq < 90; sq++) {
    const p = pos.b[sq];
    if (p) { h1 ^= ZP1[p * 90 + sq]; h2 ^= ZP2[p * 90 + sq]; }
  }
  if (pos.side) { h1 ^= ZS1; h2 ^= ZS2; }
  pos.h1 = h1; pos.h2 = h2;
}

// Is this a square a piece of this type and colour may stand on?
function placeOk(t, c, sq) {
  const r = rankOf(sq), f = fileOf(sq);
  const own = c === RED ? r <= 4 : r >= 5;
  if (t === KING || t === ADVISOR) {
    if (!inPalace(r, f) || (c === RED ? r > 2 : r < 7)) return false;
    if (t === ADVISOR) return (f === 4) === (r === 1 || r === 8);
    return true;
  }
  if (t === ELEPHANT) return own && (((f === 2 || f === 6) && (r === 0 || r === 4 || r === 5 || r === 9)) || ((r === 2 || r === 7) && (f === 0 || f === 4 || f === 8)));
  if (t === PAWN) {
    if (c === RED ? r < 3 : r > 6) return false;
    if (own && (c === RED ? r <= 4 : r >= 5) && f % 2 === 1) return false;
    return true;
  }
  return true;
}

// Strict parser. 'rows/.../rows w|b [half]'. Returns a Position or null.
export function fromFEN(fen) {
  if (typeof fen !== 'string' || fen.length > 120) return null;
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 2 || parts.length > 3) return null;
  const rows = parts[0].split('/');
  if (rows.length !== 10) return null;
  const pos = newPos();
  const kings = [0, 0];
  for (let i = 0; i < 10; i++) {
    const rank = 9 - i;
    let file = 0;
    for (const ch of rows[i]) {
      if (ch >= '1' && ch <= '9') { file += ch.charCodeAt(0) - 48; continue; }
      const t = CHAR_TYPE[ch.toUpperCase()];
      if (!t || file > 8) return null;
      const c = ch === ch.toUpperCase() ? RED : BLACK;
      const sq = rank * 9 + file;
      if (!placeOk(t, c, sq)) return null;
      pos.b[sq] = t | (c << 3);
      if (t === KING) { pos.king[c] = sq; kings[c]++; }
      file++;
    }
    if (file !== 9) return null;
  }
  if (kings[0] !== 1 || kings[1] !== 1) return null;
  if (parts[1] !== 'w' && parts[1] !== 'b') return null;
  pos.side = parts[1] === 'w' ? RED : BLACK;
  pos.half = parts[2] !== undefined ? Number(parts[2]) : 0;
  if (!Number.isInteger(pos.half) || pos.half < 0 || pos.half > 1000) return null;
  if (kingsFacing(pos) || isAttacked(pos, pos.king[pos.side ^ 1], pos.side)) return null;
  computeHash(pos);
  return pos;
}

export function boardFEN(pos) {
  let out = '';
  for (let rank = 9; rank >= 0; rank--) {
    let empty = 0;
    for (let file = 0; file < 9; file++) {
      const p = pos.b[rank * 9 + file];
      if (!p) { empty++; continue; }
      if (empty) { out += empty; empty = 0; }
      out += pieceChar(p);
    }
    if (empty) out += empty;
    if (rank) out += '/';
  }
  return out;
}

export const toFEN = (pos) => `${boardFEN(pos)} ${pos.side ? 'b' : 'w'} ${pos.half}`;

// Generals on one file with nothing between them.
export function kingsFacing(pos) {
  const a = pos.king[0], b = pos.king[1];
  if (a < 0 || b < 0 || a % 9 !== b % 9) return false;
  for (let sq = a + 9; sq < b; sq += 9) if (pos.b[sq]) return false;
  return true;
}

// Is `sq` attacked by colour `by`? (Facing generals are checked separately by kingsFacing.)
export function isAttacked(pos, sq, by) {
  const b = pos.b, bc = by << 3;
  for (let d = 0; d < 4; d++) {
    const ray = RAYS[sq][d];
    let i = 0;
    for (; i < ray.length; i++) {
      const p = b[ray[i]];
      if (!p) continue;
      if (p === (ROOK | bc)) return true;
      break;
    }
    for (i++; i < ray.length; i++) {
      const p = b[ray[i]];
      if (!p) continue;
      if (p === (CANNON | bc)) return true;
      break;
    }
  }
  const ha = HORSE_ATT[sq];
  for (let i = 0; i < ha.length; i++) if (b[ha[i][0]] === (HORSE | bc) && !b[ha[i][1]]) return true;
  const pa = PAWN_ATT[by][sq];
  for (let i = 0; i < pa.length; i++) if (b[pa[i]] === (PAWN | bc)) return true;
  const km = KING_MOVES[sq];
  for (let i = 0; i < km.length; i++) if (b[km[i]] === (KING | bc)) return true;
  const am = ADV_MOVES[sq];
  for (let i = 0; i < am.length; i++) if (b[am[i]] === (ADVISOR | bc)) return true;
  const em = ELE_MOVES[sq];
  for (let i = 0; i < em.length; i++) if (b[em[i][0]] === (ELEPHANT | bc) && !b[em[i][1]]) return true;
  return false;
}

export const inCheck = (pos) => isAttacked(pos, pos.king[pos.side], pos.side ^ 1) || kingsFacing(pos);

function addMove(out, b, side, from, to, capsOnly) {
  const q = b[to];
  if (q) { if ((q >> 3) !== side) out.push(from | (to << 7)); }
  else if (!capsOnly) out.push(from | (to << 7));
}

// Pseudo-legal moves for the side to move (`only` = restrict to pieces on that square).
export function genMoves(pos, out = [], capsOnly = false, only = -1) {
  const b = pos.b, side = pos.side;
  const lo = only >= 0 ? only : 0, hi = only >= 0 ? only + 1 : 90;
  for (let sq = lo; sq < hi; sq++) {
    const p = b[sq];
    if (!p || (p >> 3) !== side) continue;
    switch (p & 7) {
      case KING: for (const t of KING_MOVES[sq]) addMove(out, b, side, sq, t, capsOnly); break;
      case ADVISOR: for (const t of ADV_MOVES[sq]) addMove(out, b, side, sq, t, capsOnly); break;
      case ELEPHANT: for (const [t, eye] of ELE_MOVES[sq]) if (!b[eye]) addMove(out, b, side, sq, t, capsOnly); break;
      case HORSE: for (const [t, leg] of HORSE_MOVES[sq]) if (!b[leg]) addMove(out, b, side, sq, t, capsOnly); break;
      case PAWN: for (const t of PAWN_MOVES[side][sq]) addMove(out, b, side, sq, t, capsOnly); break;
      case ROOK:
        for (let d = 0; d < 4; d++) {
          for (const t of RAYS[sq][d]) {
            const q = b[t];
            if (!q) { if (!capsOnly) out.push(sq | (t << 7)); continue; }
            if ((q >> 3) !== side) out.push(sq | (t << 7));
            break;
          }
        }
        break;
      case CANNON:
        for (let d = 0; d < 4; d++) {
          let screen = false;
          for (const t of RAYS[sq][d]) {
            const q = b[t];
            if (!screen) {
              if (!q) { if (!capsOnly) out.push(sq | (t << 7)); continue; }
              screen = true;
              continue;
            }
            if (!q) continue;
            if ((q >> 3) !== side) out.push(sq | (t << 7));
            break;
          }
        }
        break;
      default: break;
    }
  }
  return out;
}

// Make a move. Returns false when it leaves the mover's general attacked or facing the other
// general; the caller must unmakeMove() either way.
export function makeMove(pos, m) {
  const from = m & 127, to = (m >> 7) & 127;
  const b = pos.b;
  const p = b[from], cap = b[to];
  pos.stack.push(cap, pos.half, pos.h1, pos.h2, m);
  b[to] = p; b[from] = 0;
  pos.h1 ^= ZP1[p * 90 + from] ^ ZP1[p * 90 + to] ^ ZS1;
  pos.h2 ^= ZP2[p * 90 + from] ^ ZP2[p * 90 + to] ^ ZS2;
  if (cap) { pos.h1 ^= ZP1[cap * 90 + to]; pos.h2 ^= ZP2[cap * 90 + to]; pos.half = 0; } else pos.half++;
  const side = pos.side;
  if ((p & 7) === KING) pos.king[side] = to;
  pos.side = side ^ 1;
  return !kingsFacing(pos) && !isAttacked(pos, pos.king[side], side ^ 1);
}

export function unmakeMove(pos) {
  const st = pos.stack;
  const m = st.pop(), h2 = st.pop(), h1 = st.pop(), half = st.pop(), cap = st.pop();
  const from = m & 127, to = (m >> 7) & 127;
  const p = pos.b[to];
  pos.b[from] = p; pos.b[to] = cap;
  pos.side ^= 1;
  if ((p & 7) === KING) pos.king[pos.side] = from;
  pos.half = half; pos.h1 = h1; pos.h2 = h2;
}

export function makeNull(pos) {
  pos.stack.push(pos.half, pos.h1, pos.h2);
  pos.side ^= 1; pos.h1 ^= ZS1; pos.h2 ^= ZS2; pos.half++;
}
export function unmakeNull(pos) {
  const st = pos.stack;
  pos.h2 = st.pop(); pos.h1 = st.pop(); pos.half = st.pop();
  pos.side ^= 1;
}

export function legalMoves(pos, only = -1) {
  const out = [];
  for (const m of genMoves(pos, [], false, only)) {
    if (makeMove(pos, m)) out.push(m);
    unmakeMove(pos);
  }
  return out;
}

export function perft(pos, depth) {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of genMoves(pos, [])) {
    if (makeMove(pos, m)) n += depth === 1 ? 1 : perft(pos, depth - 1);
    unmakeMove(pos);
  }
  return n;
}

export const repetitionKey = (pos) => boardFEN(pos) + (pos.side ? ' b' : ' w');

// R, N, C or P: the pieces that can cross the river and give mate.
export function hasAttackers(pos, color) {
  for (let sq = 0; sq < 90; sq++) {
    const p = pos.b[sq];
    if (p && (p >> 3) === color) { const t = p & 7; if (t === ROOK || t === HORSE || t === CANNON || t === PAWN) return true; }
  }
  return false;
}

export function findIccs(pos, s, legal = legalMoves(pos)) {
  if (typeof s !== 'string' || s.length !== 4) return 0;
  const from = sqFromName(s.slice(0, 2)), to = sqFromName(s.slice(2, 4));
  if (from < 0 || to < 0) return 0;
  return legal.find((m) => (m & 127) === from && ((m >> 7) & 127) === to) || 0;
}

// Piece values used by the chase rule (index = type).
const CHASE_VAL = [0, 0, 2, 2, 4, 9, 4.5, 1];

// After a move to `to` (side to move is now the opponent), does the piece that moved chase an
// opponent piece: attack one that is not the general and not an uncrossed soldier, which is
// unprotected or worth more than the attacker, with a legal capture?
export function isChase(pos, to) {
  const mover = pos.side ^ 1;
  const attacker = pos.b[to];
  if (!attacker || (attacker >> 3) !== mover) return false;
  const aVal = CHASE_VAL[attacker & 7];
  pos.side = mover;
  const caps = genMoves(pos, [], true, to);
  let chase = false;
  for (const m of caps) {
    const t = (m >> 7) & 127;
    const target = pos.b[t];
    const tt = target & 7;
    if (tt === KING) continue;
    if (tt === PAWN) {
      const r = rankOf(t);
      const crossed = (target >> 3) === RED ? r >= 5 : r <= 4;
      if (!crossed) continue;
    }
    const tVal = tt === PAWN ? 2 : CHASE_VAL[tt];
    const ok = makeMove(pos, m);
    const protectedSq = ok && isAttacked(pos, t, mover ^ 1);
    unmakeMove(pos);
    if (!ok) continue;
    if (!protectedSq || tVal > aVal) { chase = true; break; }
  }
  pos.side = mover ^ 1;
  return chase;
}
