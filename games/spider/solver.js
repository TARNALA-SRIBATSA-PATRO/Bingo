// Full-information Spider solver (offline deal checking and tests): best-first search on a compact
// copy of the board. Returns moves in the rules' shape that clear the table, or null.
import { rank, suit, SUITS } from '../solitaire/core.js';

const code = (c) => SUITS.indexOf(suit(c)) * 13 + rank(c) - 1;
const R = (c) => c % 13;
const sameRun = (under, over) => under === over + 1 && R(over) !== 12;

// Length of the same-suit run on top of a column.
function runLen(col) {
  const n = col.c.length;
  if (n <= col.d) return 0;
  let len = 1;
  while (n - len - 1 >= col.d && sameRun(col.c[n - len - 1], col.c[n - len])) len++;
  return len;
}
function settle(state, i) {
  const col = state.cols[i];
  if (col.c.length > 0 && col.d === col.c.length) col.d--;
  if (runLen(col) === 13) {
    col.c.length -= 13;
    state.done++;
    if (col.c.length > 0 && col.d === col.c.length) col.d--;
  }
}
const copy = (s) => ({ cols: s.cols.map((c) => ({ c: c.c.slice(), d: c.d })), stock: s.stock, done: s.done });

function score(s) {
  let v = s.done * 200 - s.stock.length * 1.5;
  for (const col of s.cols) {
    if (!col.c.length) { v += 40; continue; }
    v -= col.d * 14;
    for (let i = col.d + 1; i < col.c.length; i++) {
      const a = col.c[i - 1], b = col.c[i];
      if (sameRun(a, b)) v += 6;
      else if (R(a) === R(b) + 1) v += 1.5;
      else v -= 5;
    }
  }
  return v;
}

function children(s) {
  const out = [];
  let firstEmpty = -1;
  let cards = 0;
  let empties = 0;
  for (let i = 0; i < 10; i++) {
    cards += s.cols[i].c.length;
    if (!s.cols[i].c.length) { empties++; if (firstEmpty < 0) firstEmpty = i; }
  }
  for (let f = 0; f < 10; f++) {
    const src = s.cols[f];
    const len = runLen(src);
    if (!len) continue;
    for (let t = 0; t < 10; t++) {
      if (t === f) continue;
      const dst = s.cols[t];
      let n = 0;
      if (dst.c.length) {
        // The one part of the run whose top card fits.
        const want = R(dst.c[dst.c.length - 1]) - 1;
        const first = R(src.c[src.c.length - 1]);
        const k = want - first + 1;
        if (k >= 1 && k <= len) n = k;
      } else if (t === firstEmpty && len < src.c.length) n = len;
      if (!n) continue;
      // Splitting a run that already sits on its own suit helps nothing.
      const i = src.c.length - n;
      if (dst.c.length && i - 1 >= src.d && sameRun(src.c[i - 1], src.c[i]) ) continue;
      const c = copy(s);
      c.cols[t].c.push(...c.cols[f].c.splice(i, n));
      settle(c, f);
      settle(c, t);
      out.push({ s: c, m: { type: 'move', from: `t${f}`, to: `t${t}`, n } });
    }
  }
  if (s.stock.length && !(empties && cards >= 10)) {
    const c = copy(s);
    c.stock = s.stock.slice();
    for (let i = 0; i < 10 && c.stock.length; i++) c.cols[i].c.push(c.stock.pop());
    for (let i = 0; i < 10; i++) settle(c, i);
    out.push({ s: c, m: { type: 'draw' }, draw: true });
  }
  return out;
}

const keyOf = (s) => s.cols.map((c) => `${c.d}:${String.fromCharCode(...c.c.map((x) => x + 33))}`).join(' ') + s.stock.length;

class Heap {
  a = [];
  push(x) { const a = this.a; a.push(x); let i = a.length - 1; while (i) { const p = (i - 1) >> 1; if (a[p].v >= x.v) break; a[i] = a[p]; i = p; } a[i] = x; }
  pop() {
    const a = this.a, top = a[0], x = a.pop();
    if (a.length) {
      let i = 0;
      for (;;) {
        let k = i * 2 + 1;
        if (k >= a.length) break;
        if (k + 1 < a.length && a[k + 1].v > a[k].v) k++;
        if (a[k].v <= x.v) break;
        a[i] = a[k]; i = k;
      }
      a[i] = x;
    }
    return top;
  }
}

export function solve(board, budget = 60000) {
  const start = {
    cols: Array.from({ length: 10 }, (_, i) => ({ c: board.piles[`t${i}`].c.map(code), d: board.piles[`t${i}`].d })),
    stock: board.piles.s.c.map(code),
    done: board.piles.f0.c.length / 13,
  };
  const seen = new Set([keyOf(start)]);
  const open = new Heap();
  open.push({ s: start, v: score(start), parent: null, m: null, depth: 0 });
  let nodes = 0;
  while (open.a.length && nodes < budget) {
    const node = open.pop();
    nodes++;
    if (node.s.done === 8) {
      const path = [];
      for (let n = node; n.parent; n = n.parent) path.push(n.m);
      return path.reverse();
    }
    for (const ch of children(node.s)) {
      const key = keyOf(ch.s);
      if (seen.has(key)) continue;
      seen.add(key);
      // Depth counts in favour, so the search finishes a line before starting over; dealing a
      // row is put off while table moves remain.
      const depth = node.depth + 1;
      open.push({ s: ch.s, v: score(ch.s) + depth * 0.6 - (ch.draw ? 25 : 0), parent: node, m: ch.m, depth });
    }
  }
  return null;
}
