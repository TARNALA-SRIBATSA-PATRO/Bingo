// Klondike bot. Plays its own copy of the deal from its own view only (face-down cards and the
// stock order are unknown to it). A move-scoring strategy taken from how strong players think:
// send safe cards home, turn over face-down cards (from the column with the most of them first),
// only empty a column when a King can use it, never shuffle cards back and forth, and draw when
// nothing on the table helps.
//   easy    no lookahead, often misses a move and draws instead, gives up early
//   medium  best single move, occasional slip
//   hard    best move with a two-move lookahead, plays on longer before giving up
import { spec, TABLEAU } from './index.js';
import { allPileMoves, runOps, rank, isRed, suit, top, foundationFor } from '../solitaire/core.js';
import { pace, choose, LEVEL } from '../solitaire/bots.js';

const NEG = -Infinity;

function boardOf(view) {
  return { piles: view.mine.piles, x: { recycles: view.mine.info?.recycles || 0 } };
}

function levels(b) {
  const out = { S: 0, H: 0, D: 0, C: 0 };
  for (const f of ['f0', 'f1', 'f2', 'f3']) { const t = top(b.piles[f]); if (t) out[suit(t)] = rank(t); }
  return out;
}
// No card left on the table could want this one as a place to build.
function safeHome(b, card) {
  const r = rank(card);
  if (r <= 2) return true;
  const l = levels(b);
  return isRed(card) ? l.S >= r - 1 && l.C >= r - 1 : l.H >= r - 1 && l.D >= r - 1;
}
// A King that could use an empty column: on the waste, or heading a run above face-down cards.
function kingWaiting(b, except) {
  const w = top(b.piles.w);
  if (w && rank(w) === 13) return true;
  for (const t of TABLEAU) {
    if (t === except) continue;
    const p = b.piles[t];
    if (p.d > 0 && p.c.length > p.d && rank(p.c[p.d]) === 13) return true;
  }
  return false;
}

function scoreMove(b, m, opts, level) {
  if (m.type === 'draw') return b.piles.s.c.length ? 2 : 1;
  const src = b.piles[m.from];
  const dst = b.piles[m.to];
  const reveals = m.from[0] === 't' && src.d > 0 && src.c.length - m.n === src.d;
  if (m.to[0] === 'f') {
    if (m.from[0] === 'f') return NEG;
    const card = src.c[src.c.length - 1];
    let s = safeHome(b, card) ? 100 : level === 'easy' ? 70 : 38;
    if (reveals) s += 30 + src.d;
    return s;
  }
  if (m.from[0] === 'f') return NEG;
  if (m.from === 'w') {
    if (!dst.c.length) return 30;
    return 45;
  }
  const fullRun = src.c.length - m.n === src.d;
  if (!fullRun) {
    if (level === 'easy') return NEG;
    const exposed = src.c[src.c.length - m.n - 1];
    return exposed && foundationFor(b, exposed) ? 50 : NEG;
  }
  if (reveals) return (dst.c.length ? 60 : 55) + src.d * 5;
  // The whole column moves and nothing is under it: only worth it to make room for a King.
  if (!dst.c.length) return NEG;
  return kingWaiting(b, m.from) ? 25 : NEG;
}

function candidates(b, opts, level) {
  const out = allPileMoves(spec, b, opts).map((m) => ({ m, s: scoreMove(b, m, opts, level) }));
  if (!spec.check(b, { type: 'draw' }, opts)) out.push({ m: { type: 'draw' }, s: scoreMove(b, { type: 'draw' }, opts, level) });
  return out;
}

function simulate(b, m, opts) {
  const r = spec.play(b, m, opts);
  let nb = runOps(b, r.ops);
  if (r.x) nb = { ...nb, x: r.x };
  return nb;
}

// ---- hard: depth-limited search over table moves ---------------------------------------------
// Fast move list for the search (the same moves the rules allow, minus pointless ones).
function genMoves(b) {
  const out = [];
  const w = top(b.piles.w);
  for (const from of ['w', ...TABLEAU]) {
    const p = b.piles[from];
    const c = p.c.length > p.d ? p.c[p.c.length - 1] : null;
    if (!c) continue;
    const to = foundationFor(b, c);
    if (to) out.push({ type: 'move', from, to, n: 1 });
  }
  for (const to of TABLEAU) {
    const dst = b.piles[to];
    const onto = top(dst);
    if (w && (onto ? rank(onto) === rank(w) + 1 && isRed(onto) !== isRed(w) && dst.d < dst.c.length : rank(w) === 13)) out.push({ type: 'move', from: 'w', to, n: 1 });
    for (const from of TABLEAU) {
      if (from === to) continue;
      const src = b.piles[from];
      const up = src.c.length - src.d;
      if (up <= 0) continue;
      if (!onto) {
        // A King-headed run into an empty column, only when it uncovers something.
        if (src.d > 0 && rank(src.c[src.d]) === 13) out.push({ type: 'move', from, to, n: up });
        continue;
      }
      if (dst.d === dst.c.length) continue;
      const want = rank(onto) - 1;
      for (let i = src.d; i < src.c.length; i++) {
        const c = src.c[i];
        if (c && rank(c) === want && isRed(c) !== isRed(onto)) {
          const n = src.c.length - i;
          if (i === src.d) {
            // Whole face-up part: worth it when it uncovers a card or frees a column for a King.
            if (src.d > 0 || kingWaiting(b, from)) out.push({ type: 'move', from, to, n });
          } else {
            const exposed = src.c[i - 1];
            if (exposed && foundationFor(b, exposed)) out.push({ type: 'move', from, to, n });
          }
          break;
        }
      }
    }
  }
  return out;
}

// How good a position looks: cards home, cards uncovered, room for Kings, a shorter stock.
export function evaluate(b) {
  let e = 0;
  let empty = 0;
  // Cards home count fully while they are safe there; beyond that they may still be needed below.
  const l = levels(b);
  for (const su of ['S', 'H', 'D', 'C']) {
    const red = su === 'H' || su === 'D';
    const other = red ? Math.min(l.S, l.C) : Math.min(l.H, l.D);
    const safeTo = Math.max(2, other + 2);
    e += Math.min(l[su], safeTo) * 10 + Math.max(0, l[su] - safeTo) * 5;
  }
  for (const t of TABLEAU) {
    const p = b.piles[t];
    if (!p.c.length) { empty++; continue; }
    e -= p.d * 15;
    if (p.d > 0) e -= (p.c.length - p.d) * 0.1;
    // A face-up card that is unknown (just uncovered in a lookahead) is worth a little: options.
    if (p.c.length > p.d && !p.c[p.c.length - 1]) e += 2;
  }
  e += empty * 1;
  e -= (b.piles.s.c.length + b.piles.w.c.length) * 1.5;
  return e;
}

// Best evaluation reachable in `depth` more moves (memoised per position and depth).
// The node budget keeps every call well under 100 ms.
const BUDGET = 2500;
const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
let stopAt = 0;
function search(b, opts, depth, memo) {
  const key = keyOf(b) + '#' + depth;
  const known = memo.get(key);
  if (known !== undefined) return known;
  let best = evaluate(b);
  if (depth > 0 && memo.size < BUDGET && clock() < stopAt) {
    for (const m of genMoves(b)) {
      const v = search(simulate(b, m, opts), opts, depth - 1, memo);
      if (v > best) best = v;
    }
  }
  memo.set(key, best);
  return best;
}
const keyOf = (b) => TABLEAU.map((t) => b.piles[t].c.length + ':' + b.piles[t].d + ':' + (top(b.piles[t]) || '')).join('|') + '/' + b.piles.w.c.length + '/' + ['f0', 'f1', 'f2', 'f3'].map((f) => b.piles[f].c.length).join('');

// Hard: the medium move scores, corrected by what a short search finds after each move.
const LOOK = 3;
function hardMove(b, opts) {
  stopAt = clock() + 40;
  const here = evaluate(b);
  const memo = new Map();
  let best = null;
  for (const x of candidates(b, opts, 'hard')) {
    if (x.s === -Infinity) continue;
    let v = x.s;
    if (x.m.type !== 'draw') v += LOOK * (search(simulate(b, x.m, opts), opts, 2, memo) - here);
    if (!best || v > best.v) best = { m: x.m, v };
  }
  return best ? best.m : null;
}

export function bestMove(view, level = 'medium', rng = Math.random) {
  const opts = view.opts;
  const b = boardOf(view);
  if (level === 'hard') return hardMove(b, opts);
  const list = candidates(b, opts, level);
  const slip = level === 'easy' ? 0.3 : 0.12;
  // Easy sometimes just turns the stock instead of looking at the table.
  if (level === 'easy' && rng() < 0.2) {
    const d = list.find((x) => x.m.type === 'draw');
    if (d) return d.m;
  }
  const pick = choose(list, rng, slip);
  return pick ? pick.m : null;
}

export function botMove(view, botId, difficulty, rng = Math.random) {
  const level = LEVEL(difficulty);
  const mine = view && view.mine;
  if (!mine || mine.done || view.over) return { move: null, thinkMs: 500 };
  if (mine.canAuto) return { move: { type: 'auto' }, thinkMs: pace('auto', level, rng) };
  // Give up once many moves in a row have neither turned a card over nor sent one home.
  const cycle = mine.piles.s.c.length + mine.piles.w.c.length;
  const patience = level === 'easy' ? cycle + 12 : level === 'medium' ? cycle * 2 + 20 : cycle * 3 + 30;
  if (mine.idle > patience) return { move: { type: 'resign' }, thinkMs: pace('move', level, rng) };
  const m = bestMove(view, level, rng);
  if (!m) return { move: { type: 'resign' }, thinkMs: pace('move', level, rng) };
  return { move: m, thinkMs: pace(m.type === 'draw' ? 'draw' : 'move', level, rng) };
}
