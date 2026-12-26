// Go engine shared by the rules (dead-stone estimate) and the bot (playouts, tree search).
// A padded board ((n + 2) squared, border cells hold 3) with groups kept as circular stone lists and
// pseudo-liberty counts: libs = number of (stone, empty neighbour) pairs, plus the sum and sum of
// squares of those liberty points, so "in atari" (exactly one distinct liberty) is a constant-time
// test: libs * sumSq === sum * sum. Pure and deterministic: randomness comes only from the rng given.

export const EDGE = 3;

export function mulberry32(a) {
  let s = a >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- 3x3 shape patterns (classic playout shapes: hane, cut, side moves) ----------
// X and O are the two colours (both colour orders are included), '.' empty, ' ' off board,
// '?' anything, 'x' anything but X, 'o' anything but O. The centre is the empty point to play.
const PAT3 = [
  ['XOX', '...', '???'], // enclosing hane
  ['XO.', '...', '?.?'], // non-cutting hane
  ['XO?', 'X..', 'x.?'], // magari
  ['.O.', 'X..', '...'], // diagonal attachment
  ['XO?', 'O.o', '?o?'], // unprotected cut
  ['XO?', 'O.X', '???'], // peeped cut
  ['?X?', 'O.O', 'ooo'], // cut 2
  ['OX?', 'o.O', '???'], // cut keima
  ['X.?', 'O.?', '   '], // side: chase
  ['OX?', 'X.O', '   '], // side: block side cut
  ['?X?', 'x.O', '   '], // side: block side connection
  ['?XO', 'x.x', '   '], // side: sagari
  ['?OX', 'X.O', '   '], // side: cut
];
// Neighbour order used by the pattern code: N, NE, E, SE, S, SW, W, NW as (dr, dc).
const NB8 = [[-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1]];
const SYMS = [
  ([r, c]) => [r, c], ([r, c]) => [c, -r], ([r, c]) => [-r, -c], ([r, c]) => [-c, r],
  ([r, c]) => [r, -c], ([r, c]) => [-c, -r], ([r, c]) => [-r, c], ([r, c]) => [c, r],
];
let PAT_TABLE = null;
export function patternTable() {
  if (PAT_TABLE) return PAT_TABLE;
  const t = new Uint8Array(65536);
  for (const pat of PAT3) {
    for (const sym of SYMS) {
      for (const swap of [false, true]) {
        const X = swap ? 2 : 1, O = swap ? 1 : 2;
        const sets = new Array(8);
        for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) {
          if (!r && !c) continue;
          const ch = pat[r + 1][c + 1];
          const [tr, tc] = sym([r, c]);
          const k = NB8.findIndex(([a, b]) => a === tr && b === tc);
          sets[k] = ch === '.' ? [0] : ch === 'X' ? [X] : ch === 'O' ? [O] : ch === ' ' ? [3]
            : ch === 'x' ? [0, O, 3] : ch === 'o' ? [0, X, 3] : [0, 1, 2, 3];
        }
        const rec = (k, code) => {
          if (k === 8) { t[code] = 1; return; }
          for (const v of sets[k]) rec(k + 1, code | (v << (2 * k)));
        };
        rec(0, 0);
      }
    }
  }
  PAT_TABLE = t;
  return t;
}

// ---------- fast board ----------
export class FastBoard {
  constructor(n) {
    this.n = n;
    const W = (this.W = n + 2);
    const S = (this.S = W * W);
    this.color = new Uint8Array(S);
    this.head = new Int16Array(S);
    this.next = new Int16Array(S);
    this.libs = new Int32Array(S);
    this.lsum = new Float64Array(S);
    this.lsq = new Float64Array(S);
    this.stones = new Int16Array(S);
    this.empties = new Int16Array(S);
    this.eidx = new Int16Array(S);
    this.nEmpty = 0;
    this.ko = -1;
    this.d4 = [-W, 1, W, -1];
    this.d8 = NB8.map(([r, c]) => r * W + c);
    this.diag = [-W - 1, -W + 1, W + 1, W - 1];
    this.inside = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) this.inside.push((r + 1) * W + c + 1);
    this.clear();
  }

  pt(i) { const n = this.n; return ((i / n) | 0) * this.W + (i % n) + this.W + 1; }
  idx(p) { const W = this.W; return ((p / W) | 0) * this.n - this.n + (p % W) - 1; }

  clear() {
    this.color.fill(EDGE);
    this.nEmpty = 0;
    for (const p of this.inside) { this.color[p] = 0; this.eidx[p] = this.nEmpty; this.empties[this.nEmpty++] = p; }
    this.ko = -1;
  }

  // board: plain array of n*n values 0 empty, 1 black, 2 white (a legal position).
  load(board) {
    this.clear();
    for (let i = 0; i < board.length; i++) if (board[i] === 1 || board[i] === 2) this.play(this.pt(i), board[i]);
    this.ko = -1;
    return this;
  }

  copyFrom(o) {
    this.color.set(o.color); this.head.set(o.head); this.next.set(o.next);
    this.libs.set(o.libs); this.lsum.set(o.lsum); this.lsq.set(o.lsq); this.stones.set(o.stones);
    this.empties.set(o.empties); this.eidx.set(o.eidx);
    this.nEmpty = o.nEmpty; this.ko = o.ko;
    return this;
  }

  inAtari(h) { const l = this.libs[h]; return l > 0 && l * this.lsq[h] === this.lsum[h] * this.lsum[h]; }
  atariLib(h) { return this.lsum[h] / this.libs[h]; }

  _rmEmpty(p) {
    const i = this.eidx[p], last = this.empties[--this.nEmpty];
    this.empties[i] = last; this.eidx[last] = i;
  }
  _addEmpty(p) { this.eidx[p] = this.nEmpty; this.empties[this.nEmpty++] = p; }

  // Places colour c at p (assumed legal), removes captured groups. Returns stones captured.
  play(p, c) {
    const { color, head, next, libs, lsum, lsq, stones, d4 } = this;
    const opp = 3 - c;
    this._rmEmpty(p);
    color[p] = c; head[p] = p; next[p] = p; stones[p] = 1; libs[p] = 0; lsum[p] = 0; lsq[p] = 0;
    for (let k = 0; k < 4; k++) {
      const q = p + d4[k], col = color[q];
      if (col === 0) { libs[p]++; lsum[p] += q; lsq[p] += q * q; }
      else if (col !== EDGE) { const h = head[q]; libs[h]--; lsum[h] -= p; lsq[h] -= p * p; }
    }
    for (let k = 0; k < 4; k++) {
      const q = p + d4[k];
      if (color[q] === c && head[q] !== head[p]) this._merge(head[p], head[q]);
    }
    let caps = 0, capPt = -1;
    for (let k = 0; k < 4; k++) {
      const q = p + d4[k];
      if (color[q] === opp && libs[head[q]] === 0) { caps += stones[head[q]]; capPt = q; this._remove(head[q]); }
    }
    const h = head[p];
    this.ko = caps === 1 && stones[h] === 1 && this.inAtari(h) ? capPt : -1;
    return caps;
  }

  _merge(a, b) {
    const { head, next, libs, lsum, lsq, stones } = this;
    if (stones[a] < stones[b]) { const t = a; a = b; b = t; }
    let s = b;
    do { head[s] = a; s = next[s]; } while (s !== b);
    const t = next[a]; next[a] = next[b]; next[b] = t;
    libs[a] += libs[b]; lsum[a] += lsum[b]; lsq[a] += lsq[b]; stones[a] += stones[b];
  }

  _remove(h) {
    const { color, head, next, libs, lsum, lsq, d4 } = this;
    let s = h;
    do { color[s] = 0; this._addEmpty(s); s = next[s]; } while (s !== h);
    s = h;
    do {
      for (let k = 0; k < 4; k++) {
        const q = s + d4[k], col = color[q];
        if (col === 1 || col === 2) { const g = head[q]; libs[g]++; lsum[g] += s; lsq[g] += s * s; }
      }
      s = next[s];
    } while (s !== h);
  }

  isLegal(p, c) {
    const { color, head, d4 } = this;
    if (color[p] !== 0 || p === this.ko) return false;
    for (let k = 0; k < 4; k++) if (color[p + d4[k]] === 0) return true;
    for (let k = 0; k < 4; k++) {
      const q = p + d4[k], col = color[q];
      if (col === EDGE) continue;
      const atari = this.inAtari(head[q]);
      if (col === c ? !atari : atari) return true;
    }
    return false;
  }

  // A point surrounded by one colour that is not a false eye.
  isEye(p, c) {
    const { color, d4, diag } = this;
    for (let k = 0; k < 4; k++) { const col = color[p + d4[k]]; if (col !== c && col !== EDGE) return false; }
    let opp = 0, edge = 0;
    for (let k = 0; k < 4; k++) { const col = color[p + diag[k]]; if (col === EDGE) edge = 1; else if (col === 3 - c) opp++; }
    return opp + edge < 2;
  }

  // True when playing c at p (legal) leaves the new group with a single liberty and captures nothing.
  selfAtari(p, c) {
    const { color, head, next, d4 } = this;
    let a = -1;
    for (let k = 0; k < 4; k++) {
      const q = p + d4[k];
      if (color[q] === 0) { if (a < 0) a = q; else if (q !== a) return false; }
    }
    for (let k = 0; k < 4; k++) {
      const q = p + d4[k];
      if (color[q] === 3 - c && this.inAtari(head[q])) return false;
    }
    for (let k = 0; k < 4; k++) {
      const q = p + d4[k];
      if (color[q] !== c) continue;
      const h = head[q];
      if (this.inAtari(h)) continue; // its only liberty is p
      let s = h, guard = 0;
      do {
        for (let j = 0; j < 4; j++) {
          const e = s + d4[j];
          if (color[e] === 0 && e !== p) { if (a < 0) a = e; else if (e !== a) return false; }
        }
        s = next[s];
      } while (s !== h && ++guard < 64);
    }
    return true;
  }

  code3(p) {
    const { color, d8 } = this;
    let code = 0;
    for (let k = 0; k < 8; k++) code |= color[p + d8[k]] << (2 * k);
    return code;
  }

  // Urgent moves around the last move: capture a group in atari, or save one of c's groups in atari.
  urgent(last, c, out) {
    let n = 0;
    if (last < 0) return 0;
    const { color, head, d4 } = this;
    const opp = 3 - c;
    const look = (h) => {
      if (!this.inAtari(h)) return;
      const lib = this.atariLib(h);
      if (color[h] === opp) { if (this.isLegal(lib, c)) out[n++] = lib; }
      else if (this.isLegal(lib, c) && !this.selfAtari(lib, c)) out[n++] = lib;
    };
    if (color[last] === opp) look(head[last]);
    for (let k = 0; k < 4; k++) {
      const q = last + d4[k];
      if (color[q] === 1 || color[q] === 2) look(head[q]);
    }
    return n;
  }

  // One playout policy move for c (P: { pCapture, pPattern, pAvoidSA }), or -1 to pass.
  policyMove(c, last, rng, P, buf) {
    if (last >= 0 && rng() < P.pCapture) {
      const k = this.urgent(last, c, buf);
      if (k) return buf[(rng() * k) | 0];
    }
    if (last >= 0 && rng() < P.pPattern) {
      const tab = patternTable();
      const { color, d8 } = this;
      let k = 0;
      for (let j = 0; j < 8; j++) {
        const q = last + d8[j];
        if (color[q] === 0 && tab[this.code3(q)] && this.isLegal(q, c) && !this.selfAtari(q, c)) buf[k++] = q;
      }
      if (k) return buf[(rng() * k) | 0];
    }
    const ne = this.nEmpty;
    if (!ne) return -1;
    const start = (rng() * ne) | 0;
    for (let i = 0; i < ne; i++) {
      const p = this.empties[(start + i) % ne];
      if (!this.isLegal(p, c) || this.isEye(p, c)) continue;
      if (rng() < P.pAvoidSA && this.selfAtari(p, c)) continue;
      return p;
    }
    return -1;
  }

  // Plays to the end from here, c to move. amaf (optional) records the first colour to play each point.
  // Returns black area minus white area (komi not included).
  playout(c, last, rng, P, amaf, buf) {
    let passes = 0, guard = this.n * this.n * 3;
    while (passes < 2 && guard-- > 0) {
      const p = this.policyMove(c, last, rng, P, buf);
      if (p < 0) passes++;
      else {
        passes = 0;
        this.play(p, c);
        if (amaf && !amaf[p]) amaf[p] = c;
      }
      last = p;
      c = 3 - c;
    }
    return this.area();
  }

  ownerOf(p) {
    const col = this.color[p];
    if (col === 1 || col === 2) return col;
    let b = 0, w = 0;
    for (let k = 0; k < 4; k++) { const v = this.color[p + this.d4[k]]; if (v === 1) b = 1; else if (v === 2) w = 1; }
    return b && !w ? 1 : w && !b ? 2 : 0;
  }

  area() {
    let s = 0;
    for (const p of this.inside) { const o = this.ownerOf(p); if (o === 1) s++; else if (o === 2) s--; }
    return s;
  }
}

// Light playout settings used for ownership estimates.
export const ESTIMATE_POLICY = { pCapture: 0.9, pPattern: 0.5, pAvoidSA: 0.95 };

// Average final owner of every point over `count` playouts (+1 black, -1 white), half starting with each colour.
export function ownership(board, n, count, rng, P = ESTIMATE_POLICY) {
  const root = new FastBoard(n).load(board);
  const fb = new FastBoard(n);
  const own = new Float64Array(n * n);
  const buf = new Int16Array(64);
  for (let k = 0; k < count; k++) {
    fb.copyFrom(root);
    fb.playout(k % 2 ? 2 : 1, -1, rng, P, null, buf);
    for (let i = 0; i < n * n; i++) { const o = fb.ownerOf(root.inside[i]); if (o === 1) own[i] += 1; else if (o === 2) own[i] -= 1; }
  }
  for (let i = 0; i < n * n; i++) own[i] /= count;
  return own;
}

// Chains (same-colour connected stones) of a plain board: array of { color, stones: [indices] }.
export function chains(board, n) {
  const seen = new Uint8Array(n * n);
  const out = [];
  for (let i = 0; i < n * n; i++) {
    if (!board[i] || seen[i]) continue;
    const col = board[i], stones = [], stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const s = stack.pop();
      stones.push(s);
      const r = (s / n) | 0, c = s % n;
      if (r > 0 && !seen[s - n] && board[s - n] === col) { seen[s - n] = 1; stack.push(s - n); }
      if (r < n - 1 && !seen[s + n] && board[s + n] === col) { seen[s + n] = 1; stack.push(s + n); }
      if (c > 0 && !seen[s - 1] && board[s - 1] === col) { seen[s - 1] = 1; stack.push(s - 1); }
      if (c < n - 1 && !seen[s + 1] && board[s + 1] === col) { seen[s + 1] = 1; stack.push(s + 1); }
    }
    out.push({ color: col, stones: stones.sort((a, b) => a - b) });
  }
  return out;
}

// Empty regions and the colours that border them: region id per point (-1 for stones), and per region
// a bit mask (1 black, 2 white).
export function regions(board, n) {
  const id = new Int16Array(n * n).fill(-1);
  const masks = [];
  for (let i = 0; i < n * n; i++) {
    if (board[i] || id[i] >= 0) continue;
    const rid = masks.length;
    let mask = 0;
    const stack = [i];
    id[i] = rid;
    while (stack.length) {
      const s = stack.pop();
      const r = (s / n) | 0, c = s % n;
      const nbs = [];
      if (r > 0) nbs.push(s - n);
      if (r < n - 1) nbs.push(s + n);
      if (c > 0) nbs.push(s - 1);
      if (c < n - 1) nbs.push(s + 1);
      for (const q of nbs) {
        if (board[q]) mask |= board[q];
        else if (id[q] < 0) { id[q] = rid; stack.push(q); }
      }
    }
    masks.push(mask);
  }
  return { id, masks };
}

export const ESTIMATE_PLAYOUTS = { 9: 64, 13: 40 };

const nbrs = (s, n) => {
  const r = (s / n) | 0, c = s % n, out = [];
  if (r > 0) out.push(s - n);
  if (r < n - 1) out.push(s + n);
  if (c > 0) out.push(s - 1);
  if (c < n - 1) out.push(s + 1);
  return out;
};

// Automatic dead-stone estimate for a finished game. A chain is dead when it has fewer than two eyes
// (empty regions bordered only by its colour) and either
//  - every empty region it touches is bordered mostly by the other colour (at least twice as many
//    bordering stones and at least two), or
//  - Monte Carlo playouts (deterministic from seed) mostly give its points to the other colour.
// Returns sorted dead indices; whole chains only.
export function estimateDead(board, n, seed) {
  if (!board.some(Boolean)) return [];
  const own = ownership(board, n, ESTIMATE_PLAYOUTS[n] || 40, mulberry32(seed));
  const { id, masks } = regions(board, n);
  const border = masks.map(() => [0, 0, 0]);
  for (let s = 0; s < n * n; s++) {
    if (!board[s]) continue;
    const seen = new Set();
    for (const q of nbrs(s, n)) if (!board[q]) seen.add(id[q]);
    for (const rid of seen) border[rid][board[s]]++;
  }
  const dead = [];
  for (const ch of chains(board, n)) {
    const X = ch.color, Y = 3 - X;
    let sum = 0;
    for (const s of ch.stones) sum += own[s];
    const mine = (X === 1 ? sum : -sum) / ch.stones.length;
    const touch = new Set();
    for (const s of ch.stones) for (const q of nbrs(s, n)) if (!board[q]) touch.add(id[q]);
    let eyes = 0, dominated = true;
    for (const rid of touch) {
      if (masks[rid] === X) eyes++;
      const b = border[rid];
      if (!(b[Y] >= 2 * b[X] && b[Y] >= 2)) dominated = false;
    }
    if (eyes >= 2) continue;
    if (!dominated && mine >= -0.3) continue;
    for (const s of ch.stones) dead.push(s);
  }
  return dead.sort((a, b) => a - b);
}
