// Chess core: a 0x88 board with make/unmake, pseudo-legal move generation, attack tests, FEN,
// SAN and Zobrist hashing. Shared by the rules module (index.js), the bot (bot.js) and the
// trainer. Pure functions over a Position object; nothing here touches the clock or Math.random.
//
// Squares are 0x88 indexes: sq = rank * 16 + file, rank 0 = rank 1 (White's back rank).
// Pieces: 1..6 = white P N B R Q K, 9..14 = black (type | 8). 0 = empty.

export const WHITE = 0;
export const BLACK = 1;
export const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
export const F_CAP = 1, F_EP = 2, F_CASTLE = 4, F_DOUBLE = 8;

const N_OFF = [33, 31, 18, 14, -33, -31, -18, -14];
const K_OFF = [1, -1, 16, -16, 15, 17, -15, -17];
const B_OFF = [15, 17, -15, -17];
const R_OFF = [1, -1, 16, -16];

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const PIECE_CHARS = ' PNBRQK  pnbrqk';
const CHAR_PIECE = { P: 1, N: 2, B: 3, R: 4, Q: 5, K: 6, p: 9, n: 10, b: 11, r: 12, q: 13, k: 14 };

export const encodeMove = (from, to, promo = 0, flags = 0) => from | (to << 8) | (promo << 16) | (flags << 20);
export const mFrom = (m) => m & 127;
export const mTo = (m) => (m >> 8) & 127;
export const mPromo = (m) => (m >> 16) & 7;
export const mFlags = (m) => (m >> 20) & 15;

export const sqName = (sq) => 'abcdefgh'[sq & 7] + ((sq >> 4) + 1);
export function sqFromName(s) {
  if (typeof s !== 'string' || !/^[a-h][1-8]$/.test(s)) return -1;
  return (s.charCodeAt(1) - 49) * 16 + (s.charCodeAt(0) - 97);
}
export const pieceChar = (p) => (p ? PIECE_CHARS[p] : '');

// Zobrist keys: two independent 32-bit keys from a fixed xorshift seed (deterministic everywhere).
let zs = 0x2545f491;
function zr() { zs ^= zs << 13; zs ^= zs >>> 17; zs ^= zs << 5; return zs | 0; }
const ZP1 = new Int32Array(16 * 128), ZP2 = new Int32Array(16 * 128);
for (let i = 0; i < 16 * 128; i++) { ZP1[i] = zr(); ZP2[i] = zr(); }
const ZC1 = new Int32Array(16), ZC2 = new Int32Array(16);
for (let i = 0; i < 16; i++) { ZC1[i] = zr(); ZC2[i] = zr(); }
const ZE1 = new Int32Array(8), ZE2 = new Int32Array(8);
for (let i = 0; i < 8; i++) { ZE1[i] = zr(); ZE2[i] = zr(); }
const ZS1 = zr(), ZS2 = zr();

// Castling rights bits and the mask applied when a piece leaves or lands on a square.
const CR_WK = 1, CR_WQ = 2, CR_BK = 4, CR_BQ = 8;
const CASTLE_MASK = new Int8Array(128).fill(15);
CASTLE_MASK[0x00] = 15 & ~CR_WQ; CASTLE_MASK[0x07] = 15 & ~CR_WK; CASTLE_MASK[0x04] = 15 & ~(CR_WK | CR_WQ);
CASTLE_MASK[0x70] = 15 & ~CR_BQ; CASTLE_MASK[0x77] = 15 & ~CR_BK; CASTLE_MASK[0x74] = 15 & ~(CR_BK | CR_BQ);

function newPos() {
  return { b: new Int8Array(128), side: WHITE, castle: 0, ep: -1, half: 0, full: 1, king: [-1, -1], h1: 0, h2: 0, stack: [] };
}

export function computeHash(pos) {
  let h1 = 0, h2 = 0;
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = pos.b[sq];
    if (p) { h1 ^= ZP1[p * 128 + sq]; h2 ^= ZP2[p * 128 + sq]; }
  }
  h1 ^= ZC1[pos.castle]; h2 ^= ZC2[pos.castle];
  if (pos.ep >= 0) { h1 ^= ZE1[pos.ep & 7]; h2 ^= ZE2[pos.ep & 7]; }
  if (pos.side) { h1 ^= ZS1; h2 ^= ZS2; }
  pos.h1 = h1; pos.h2 = h2;
}

// Strict FEN parser. Returns a Position or null when anything is off.
export function fromFEN(fen) {
  if (typeof fen !== 'string' || fen.length > 100) return null;
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 4 || parts.length > 6) return null;
  const pos = newPos();
  const rows = parts[0].split('/');
  if (rows.length !== 8) return null;
  const kings = [0, 0];
  for (let i = 0; i < 8; i++) {
    const rank = 7 - i;
    let file = 0;
    for (const ch of rows[i]) {
      if (ch >= '1' && ch <= '8') { file += ch.charCodeAt(0) - 48; continue; }
      const p = CHAR_PIECE[ch];
      if (!p || file > 7) return null;
      const sq = rank * 16 + file;
      pos.b[sq] = p;
      if ((p & 7) === KING) { pos.king[p >> 3] = sq; kings[p >> 3]++; }
      if ((p & 7) === PAWN && (rank === 0 || rank === 7)) return null;
      file++;
    }
    if (file !== 8) return null;
  }
  if (kings[0] !== 1 || kings[1] !== 1) return null;
  if (parts[1] !== 'w' && parts[1] !== 'b') return null;
  pos.side = parts[1] === 'w' ? WHITE : BLACK;
  if (!/^(-|K?Q?k?q?)$/.test(parts[2]) || parts[2] === '') return null;
  for (const c of parts[2]) pos.castle |= c === 'K' ? CR_WK : c === 'Q' ? CR_WQ : c === 'k' ? CR_BK : c === 'q' ? CR_BQ : 0;
  // Drop rights that the board cannot support.
  if (pos.b[0x04] !== 6) pos.castle &= ~(CR_WK | CR_WQ);
  if (pos.b[0x07] !== 4) pos.castle &= ~CR_WK;
  if (pos.b[0x00] !== 4) pos.castle &= ~CR_WQ;
  if (pos.b[0x74] !== 14) pos.castle &= ~(CR_BK | CR_BQ);
  if (pos.b[0x77] !== 12) pos.castle &= ~CR_BK;
  if (pos.b[0x70] !== 12) pos.castle &= ~CR_BQ;
  if (parts[3] !== '-') {
    const ep = sqFromName(parts[3]);
    if (ep < 0 || (ep >> 4) !== (pos.side === WHITE ? 5 : 2)) return null;
    pos.ep = ep;
  }
  pos.half = parts[4] !== undefined ? Number(parts[4]) : 0;
  pos.full = parts[5] !== undefined ? Number(parts[5]) : 1;
  if (!Number.isInteger(pos.half) || pos.half < 0 || pos.half > 1000) return null;
  if (!Number.isInteger(pos.full) || pos.full < 1 || pos.full > 10000) return null;
  // The side not to move must not be in check.
  if (isAttacked(pos, pos.king[pos.side ^ 1], pos.side)) return null;
  computeHash(pos);
  return pos;
}

export function boardFEN(pos) {
  let out = '';
  for (let rank = 7; rank >= 0; rank--) {
    let empty = 0;
    for (let file = 0; file < 8; file++) {
      const p = pos.b[rank * 16 + file];
      if (!p) { empty++; continue; }
      if (empty) { out += empty; empty = 0; }
      out += PIECE_CHARS[p];
    }
    if (empty) out += empty;
    if (rank) out += '/';
  }
  return out;
}

const castleStr = (c) => (c & CR_WK ? 'K' : '') + (c & CR_WQ ? 'Q' : '') + (c & CR_BK ? 'k' : '') + (c & CR_BQ ? 'q' : '') || '-';

export function toFEN(pos) {
  return `${boardFEN(pos)} ${pos.side ? 'b' : 'w'} ${castleStr(pos.castle)} ${pos.ep >= 0 ? sqName(pos.ep) : '-'} ${pos.half} ${pos.full}`;
}

// Is `sq` attacked by any piece of color `by`?
export function isAttacked(pos, sq, by) {
  const b = pos.b;
  const c = by << 3;
  // Pawns
  if (by === WHITE) {
    let s = sq - 15; if (!(s & 0x88) && b[s] === 1) return true;
    s = sq - 17; if (!(s & 0x88) && b[s] === 1) return true;
  } else {
    let s = sq + 15; if (!(s & 0x88) && b[s] === 9) return true;
    s = sq + 17; if (!(s & 0x88) && b[s] === 9) return true;
  }
  for (let i = 0; i < 8; i++) {
    const s = sq + N_OFF[i];
    if (!(s & 0x88) && b[s] === (c | KNIGHT)) return true;
  }
  for (let i = 0; i < 8; i++) {
    const s = sq + K_OFF[i];
    if (!(s & 0x88) && b[s] === (c | KING)) return true;
  }
  for (let i = 0; i < 4; i++) {
    const d = B_OFF[i];
    let s = sq + d;
    while (!(s & 0x88)) {
      const p = b[s];
      if (p) { if (p === (c | BISHOP) || p === (c | QUEEN)) return true; break; }
      s += d;
    }
  }
  for (let i = 0; i < 4; i++) {
    const d = R_OFF[i];
    let s = sq + d;
    while (!(s & 0x88)) {
      const p = b[s];
      if (p) { if (p === (c | ROOK) || p === (c | QUEEN)) return true; break; }
      s += d;
    }
  }
  return false;
}

export const inCheck = (pos) => isAttacked(pos, pos.king[pos.side], pos.side ^ 1);

function addPawnMove(out, from, to, flags, promoRank) {
  if ((to >> 4) === promoRank) {
    out.push(encodeMove(from, to, QUEEN, flags), encodeMove(from, to, KNIGHT, flags), encodeMove(from, to, ROOK, flags), encodeMove(from, to, BISHOP, flags));
  } else out.push(encodeMove(from, to, 0, flags));
}

// Pseudo-legal moves into `out`. capsOnly: captures and queen promotions (for quiescence).
export function genMoves(pos, out = [], capsOnly = false) {
  const b = pos.b, us = pos.side, them = us ^ 1;
  const dir = us === WHITE ? 16 : -16;
  const startRank = us === WHITE ? 1 : 6;
  const promoRank = us === WHITE ? 7 : 0;
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = b[sq];
    if (!p || (p >> 3) !== us) continue;
    const t = p & 7;
    if (t === PAWN) {
      const to = sq + dir;
      if (!(to & 0x88) && !b[to]) {
        if ((to >> 4) === promoRank) {
          if (capsOnly) out.push(encodeMove(sq, to, QUEEN, 0));
          else addPawnMove(out, sq, to, 0, promoRank);
        } else if (!capsOnly) {
          out.push(encodeMove(sq, to, 0, 0));
          const to2 = to + dir;
          if ((sq >> 4) === startRank && !b[to2]) out.push(encodeMove(sq, to2, 0, F_DOUBLE));
        }
      }
      for (let k = -1; k <= 1; k += 2) {
        const c = to + k;
        if (c & 0x88) continue;
        const q = b[c];
        if (q && (q >> 3) === them) {
          if (capsOnly && (c >> 4) === promoRank) out.push(encodeMove(sq, c, QUEEN, F_CAP));
          else addPawnMove(out, sq, c, F_CAP, promoRank);
        } else if (c === pos.ep) out.push(encodeMove(sq, c, 0, F_CAP | F_EP));
      }
    } else if (t === KNIGHT || t === KING) {
      const offs = t === KNIGHT ? N_OFF : K_OFF;
      for (let i = 0; i < 8; i++) {
        const to = sq + offs[i];
        if (to & 0x88) continue;
        const q = b[to];
        if (!q) { if (!capsOnly) out.push(encodeMove(sq, to, 0, 0)); }
        else if ((q >> 3) === them) out.push(encodeMove(sq, to, 0, F_CAP));
      }
    } else {
      const dirs = t === BISHOP ? B_OFF : t === ROOK ? R_OFF : K_OFF;
      const n = dirs.length;
      for (let i = 0; i < n; i++) {
        const d = dirs[i];
        let to = sq + d;
        while (!(to & 0x88)) {
          const q = b[to];
          if (!q) { if (!capsOnly) out.push(encodeMove(sq, to, 0, 0)); }
          else { if ((q >> 3) === them) out.push(encodeMove(sq, to, 0, F_CAP)); break; }
          to += d;
        }
      }
    }
  }
  if (!capsOnly) {
    if (us === WHITE) {
      if ((pos.castle & CR_WK) && !b[0x05] && !b[0x06] && !isAttacked(pos, 0x04, BLACK) && !isAttacked(pos, 0x05, BLACK) && !isAttacked(pos, 0x06, BLACK)) out.push(encodeMove(0x04, 0x06, 0, F_CASTLE));
      if ((pos.castle & CR_WQ) && !b[0x03] && !b[0x02] && !b[0x01] && !isAttacked(pos, 0x04, BLACK) && !isAttacked(pos, 0x03, BLACK) && !isAttacked(pos, 0x02, BLACK)) out.push(encodeMove(0x04, 0x02, 0, F_CASTLE));
    } else {
      if ((pos.castle & CR_BK) && !b[0x75] && !b[0x76] && !isAttacked(pos, 0x74, WHITE) && !isAttacked(pos, 0x75, WHITE) && !isAttacked(pos, 0x76, WHITE)) out.push(encodeMove(0x74, 0x76, 0, F_CASTLE));
      if ((pos.castle & CR_BQ) && !b[0x73] && !b[0x72] && !b[0x71] && !isAttacked(pos, 0x74, WHITE) && !isAttacked(pos, 0x73, WHITE) && !isAttacked(pos, 0x72, WHITE)) out.push(encodeMove(0x74, 0x72, 0, F_CASTLE));
    }
  }
  return out;
}

// Make a move. Returns true when the mover's king is safe afterwards (the move was legal). The
// caller must call unmakeMove either way.
export function makeMove(pos, m) {
  const b = pos.b;
  const from = m & 127, to = (m >> 8) & 127, promo = (m >> 16) & 7, fl = (m >> 20) & 15;
  const p = b[from], us = pos.side;
  const capSq = fl & F_EP ? (us === WHITE ? to - 16 : to + 16) : to;
  const cap = b[capSq];
  pos.stack.push(m, cap, pos.castle, pos.ep, pos.half, pos.h1, pos.h2);
  let h1 = pos.h1, h2 = pos.h2;
  if (cap) { h1 ^= ZP1[cap * 128 + capSq]; h2 ^= ZP2[cap * 128 + capSq]; b[capSq] = 0; }
  h1 ^= ZP1[p * 128 + from]; h2 ^= ZP2[p * 128 + from];
  b[from] = 0;
  const np = promo ? (us << 3) | promo : p;
  b[to] = np;
  h1 ^= ZP1[np * 128 + to]; h2 ^= ZP2[np * 128 + to];
  if (fl & F_CASTLE) {
    let rf, rt;
    if (to === from + 2) { rf = from + 3; rt = from + 1; } else { rf = from - 4; rt = from - 1; }
    const r = b[rf];
    b[rf] = 0; b[rt] = r;
    h1 ^= ZP1[r * 128 + rf] ^ ZP1[r * 128 + rt]; h2 ^= ZP2[r * 128 + rf] ^ ZP2[r * 128 + rt];
  }
  if ((p & 7) === KING) pos.king[us] = to;
  const nc = pos.castle & CASTLE_MASK[from] & CASTLE_MASK[to];
  if (nc !== pos.castle) { h1 ^= ZC1[pos.castle] ^ ZC1[nc]; h2 ^= ZC2[pos.castle] ^ ZC2[nc]; pos.castle = nc; }
  if (pos.ep >= 0) { h1 ^= ZE1[pos.ep & 7]; h2 ^= ZE2[pos.ep & 7]; }
  if (fl & F_DOUBLE) { pos.ep = (from + to) >> 1; h1 ^= ZE1[pos.ep & 7]; h2 ^= ZE2[pos.ep & 7]; } else pos.ep = -1;
  pos.half = cap || (p & 7) === PAWN ? 0 : pos.half + 1;
  if (us === BLACK) pos.full++;
  pos.side = us ^ 1;
  h1 ^= ZS1; h2 ^= ZS2;
  pos.h1 = h1; pos.h2 = h2;
  return !isAttacked(pos, pos.king[us], us ^ 1);
}

export function unmakeMove(pos) {
  const st = pos.stack;
  const h2 = st.pop(), h1 = st.pop(), half = st.pop(), ep = st.pop(), castle = st.pop(), cap = st.pop(), m = st.pop();
  const b = pos.b;
  const from = m & 127, to = (m >> 8) & 127, promo = (m >> 16) & 7, fl = (m >> 20) & 15;
  const us = pos.side ^ 1;
  const p = promo ? (us << 3) | PAWN : b[to];
  b[from] = p;
  b[to] = 0;
  if (cap) b[fl & F_EP ? (us === WHITE ? to - 16 : to + 16) : to] = cap;
  if (fl & F_CASTLE) {
    let rf, rt;
    if (to === from + 2) { rf = from + 3; rt = from + 1; } else { rf = from - 4; rt = from - 1; }
    b[rf] = b[rt]; b[rt] = 0;
  }
  if ((p & 7) === KING) pos.king[us] = from;
  pos.castle = castle; pos.ep = ep; pos.half = half;
  if (us === BLACK) pos.full--;
  pos.side = us;
  pos.h1 = h1; pos.h2 = h2;
}

// Null move for search (side flips, no piece moves). Not used by the rules.
export function makeNull(pos) {
  pos.stack.push(0, 0, pos.castle, pos.ep, pos.half, pos.h1, pos.h2);
  if (pos.ep >= 0) { pos.h1 ^= ZE1[pos.ep & 7]; pos.h2 ^= ZE2[pos.ep & 7]; pos.ep = -1; }
  pos.side ^= 1; pos.h1 ^= ZS1; pos.h2 ^= ZS2;
  pos.half++;
}
export function unmakeNull(pos) {
  const st = pos.stack;
  pos.h2 = st.pop(); pos.h1 = st.pop(); pos.half = st.pop(); pos.ep = st.pop(); pos.castle = st.pop(); st.pop(); st.pop();
  pos.side ^= 1;
}

export function legalMoves(pos) {
  const out = [];
  const list = genMoves(pos, []);
  for (let i = 0; i < list.length; i++) {
    if (makeMove(pos, list[i])) out.push(list[i]);
    unmakeMove(pos);
  }
  return out;
}

export function perft(pos, depth) {
  if (depth === 0) return 1;
  const list = genMoves(pos, []);
  let n = 0;
  for (let i = 0; i < list.length; i++) {
    if (makeMove(pos, list[i])) n += depth === 1 ? 1 : perft(pos, depth - 1);
    unmakeMove(pos);
  }
  return n;
}

// En passant only counts for repetition when a legal en passant capture exists (FIDE 9.2.3).
export function repetitionKey(pos) {
  let ep = '-';
  if (pos.ep >= 0) {
    for (const m of legalMoves(pos)) if (mFlags(m) & F_EP) { ep = sqName(pos.ep); break; }
  }
  return `${boardFEN(pos)} ${pos.side ? 'b' : 'w'} ${castleStr(pos.castle)} ${ep}`;
}

// Neither side can ever mate: K v K, K+minor v K, or only bishops all on one square color.
export function insufficientMaterial(pos) {
  let minors = 0, knights = 0;
  const bishopColors = new Set();
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = pos.b[sq];
    if (!p) continue;
    const t = p & 7;
    if (t === KING) continue;
    if (t === PAWN || t === ROOK || t === QUEEN) return false;
    minors++;
    if (t === KNIGHT) knights++;
    else bishopColors.add(((sq >> 4) + (sq & 7)) & 1);
  }
  if (minors <= 1) return true;
  return knights === 0 && bishopColors.size === 1;
}

// Can `color` possibly deliver mate with its own material? Used when the opponent's flag falls:
// a lone king, or king and a single minor piece, cannot win on time (draw instead).
export function hasMatingMaterial(pos, color) {
  let minors = 0;
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = pos.b[sq];
    if (!p || (p >> 3) !== color) continue;
    const t = p & 7;
    if (t === PAWN || t === ROOK || t === QUEEN) return true;
    if (t === KNIGHT || t === BISHOP) minors++;
  }
  return minors >= 2;
}

// Standard Algebraic Notation for a legal move `m` in `pos` (pos is restored afterwards).
export function toSAN(pos, m, legal = legalMoves(pos)) {
  const from = mFrom(m), to = mTo(m), promo = mPromo(m), fl = mFlags(m);
  const p = pos.b[from], t = p & 7;
  let san;
  if (fl & F_CASTLE) san = to > from ? 'O-O' : 'O-O-O';
  else if (t === PAWN) {
    san = (fl & F_CAP ? 'abcdefgh'[from & 7] + 'x' : '') + sqName(to) + (promo ? '=' + 'PNBRQK'[promo - 1] : '');
  } else {
    let amb = false, sameFile = false, sameRank = false;
    for (const o of legal) {
      if (o === m || mTo(o) !== to || mFrom(o) === from || pos.b[mFrom(o)] !== p) continue;
      amb = true;
      if ((mFrom(o) & 7) === (from & 7)) sameFile = true;
      if ((mFrom(o) >> 4) === (from >> 4)) sameRank = true;
    }
    let dis = '';
    if (amb) {
      if (!sameFile) dis = 'abcdefgh'[from & 7];
      else if (!sameRank) dis = String((from >> 4) + 1);
      else dis = sqName(from);
    }
    san = 'PNBRQK'[t - 1] + dis + (fl & F_CAP ? 'x' : '') + sqName(to);
  }
  makeMove(pos, m);
  if (inCheck(pos)) san += legalMoves(pos).length ? '+' : '#';
  unmakeMove(pos);
  return san;
}

export const moveToUci = (m) => sqName(mFrom(m)) + sqName(mTo(m)) + (mPromo(m) ? 'pnbrqk'[mPromo(m) - 1] : '');

export function findUci(pos, uci, legal = legalMoves(pos)) {
  for (const m of legal) if (moveToUci(m) === uci) return m;
  return 0;
}
