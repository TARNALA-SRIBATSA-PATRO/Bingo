// FreeCell rules module (games/README.md contract), built on the shared solitaire core.
// All 52 cards are dealt face up into eight columns (7, 7, 7, 7, 6, 6, 6, 6). Four free cells hold
// one card each. Build columns down in alternate colours; any card may fill an empty column.
// Several cards move together only as far as the free space allows:
// (free cells + 1) x 2 ^ (empty columns), not counting the column being moved into.
// Cards that can no longer be needed on the table go home on their own (safe autoplay).
//
// Every deal is numbered and seeded, and only deals a solver has cleared are dealt (deals.js).
// Scoring: 10 points for each card home, plus a time bonus for clearing the table.
import {
  makeRace, dealDeck, pile, rank, suit, isRed, top, canFound, foundationFor, readPileMove,
  foundationCount, isAltRun, runOps, greedyFinish, allPileMoves, boardKey,
} from '../solitaire/core.js';
import { UNSOLVED, DEAL_RANGE } from './deals.js';

export const TABLEAU = ['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7'];
export const CELLS = ['c0', 'c1', 'c2', 'c3'];
export const FOUNDATIONS = ['f0', 'f1', 'f2', 'f3'];
export const PILES = [...CELLS, ...FOUNDATIONS, ...TABLEAU];
export const POINTS_HOME = 10;

const OPTIONS = {};
const UNSOLVED_SET = new Set(UNSOLVED);

export function deal(number) {
  const cards = dealDeck(number);
  const cols = TABLEAU.map(() => []);
  cards.forEach((c, i) => cols[i % 8].push(c));
  const piles = {};
  TABLEAU.forEach((id, i) => { piles[id] = pile(cols[i], 0); });
  for (const id of CELLS) piles[id] = pile([], 0);
  for (const id of FOUNDATIONS) piles[id] = pile([], 0);
  return { piles, x: {} };
}

// A deal number from 1..DEAL_RANGE that the solver has cleared.
export function pickDeal(rng) {
  for (let k = 0; k < 64; k++) {
    const n = 1 + Math.min(DEAL_RANGE - 1, Math.floor(rng() * DEAL_RANGE));
    if (!UNSOLVED_SET.has(n)) return n;
  }
  return 1;
}

export function freeCells(board) {
  let n = 0;
  for (const id of CELLS) if (!board.piles[id].c.length) n++;
  return n;
}
export function emptyColumns(board, except = null) {
  let n = 0;
  for (const id of TABLEAU) if (id !== except && !board.piles[id].c.length) n++;
  return n;
}
// Most cards that may move together into `to` (a tableau id, empty or not).
export function moveCapacity(board, to) {
  const toEmpty = !board.piles[to].c.length;
  return (freeCells(board) + 1) * 2 ** emptyColumns(board, toEmpty ? to : null);
}
// Length of the alternate-colour run on top of a column.
export function runLength(p) {
  let n = p.c.length ? 1 : 0;
  for (let i = p.c.length - 1; i > 0; i--) {
    const a = p.c[i], b = p.c[i - 1];
    if (rank(b) === rank(a) + 1 && isRed(a) !== isRed(b)) n++;
    else break;
  }
  return n;
}

function checkMove(board, move) {
  if (!move || move.type !== 'move') return 'bad-move';
  const err = readPileMove(board, move);
  if (err) return err;
  const { from, to } = move;
  const n = move.n === undefined ? 1 : move.n;
  if (from[0] === 'f') return 'bad-pile';
  if (n > 1 && from[0] !== 't') return 'one-card-only';
  const src = board.piles[from];
  const moving = src.c.slice(src.c.length - n);
  if (to[0] === 'f') {
    if (n !== 1) return 'one-card-only';
    return canFound(moving[0], board.piles[to]) ? null : 'no-fit';
  }
  if (to[0] === 'c') {
    if (n !== 1) return 'one-card-only';
    return board.piles[to].c.length ? 'cell-taken' : null;
  }
  if (n > 1 && !isAltRun(moving)) return 'not-a-run';
  const onto = top(board.piles[to]);
  if (onto && !(rank(onto) === rank(moving[0]) + 1 && isRed(onto) !== isRed(moving[0]))) return 'no-fit';
  if (n > moveCapacity(board, to)) return 'too-many';
  return null;
}

// A card is safe to send home when no card still on the table could need it as a place to build:
// aces and twos always, others once both foundations of the other colour reach one below it.
export function safeHome(board, card) {
  const r = rank(card);
  if (r <= 2) return true;
  const red = isRed(card);
  const level = { S: 0, H: 0, D: 0, C: 0 };
  for (const id of FOUNDATIONS) { const t = top(board.piles[id]); if (t) level[suit(t)] = rank(t); }
  const other = red ? [level.S, level.C] : [level.H, level.D];
  return other[0] >= r - 1 && other[1] >= r - 1;
}

// Safe autoplay after a move: repeatedly send home the lowest safe card from a cell or column top.
export function autoplayOps(board) {
  const ops = [];
  let b = board;
  for (let guard = 0; guard < 52; guard++) {
    let best = null;
    for (const id of [...CELLS, ...TABLEAU]) {
      const c = top(b.piles[id]);
      if (!c) continue;
      const to = foundationFor(b, c);
      if (!to || !safeHome(b, c)) continue;
      if (!best || rank(c) < best.r) best = { r: rank(c), op: { k: 'mv', f: id, t: to, n: 1 } };
    }
    if (!best) break;
    ops.push(best.op);
    b = runOps(b, [best.op]);
  }
  return ops;
}

function playMove(board, move) {
  const n = move.n === undefined ? 1 : move.n;
  const first = { k: 'mv', f: move.from, t: move.to, n };
  const after = runOps(board, [first]);
  const auto = autoplayOps(after);
  const home = (move.to[0] === 'f' ? 1 : 0) + auto.length;
  return { ops: [first, ...auto], score: home * POINTS_HOME };
}

// Finished when every column only descends: then everything goes home in turn.
function autoPlan(board) {
  if (foundationCount(board) === 52) return null;
  for (const id of TABLEAU) {
    const p = board.piles[id];
    for (let i = 1; i < p.c.length; i++) if (rank(p.c[i]) > rank(p.c[i - 1])) return null;
  }
  return greedyFinish(spec, board, {}, { sources: [...CELLS, ...TABLEAU] });
}

// True only when the position is certainly lost: with no free cell and no empty column, every
// position reachable from here has been looked at and none sends a card home.
export function isStuck(board, limit = 120) {
  if (foundationCount(board) === 52 || freeCells(board) || emptyColumns(board)) return false;
  const seen = new Set([boardKey(board)]);
  const queue = [board];
  const start = foundationCount(board);
  while (queue.length) {
    const b = queue.pop();
    for (const move of allPileMoves(spec, b, {})) {
      const next = runOps(b, playMove(b, move).ops);
      if (foundationCount(next) > start) return false;
      const key = boardKey(next);
      if (seen.has(key)) continue;
      if (seen.size >= limit) return false;
      seen.add(key);
      queue.push(next);
    }
  }
  return true;
}

export const spec = {
  id: 'freecell',
  total: 52,
  options: OPTIONS,
  pileIds: () => PILES,
  deal: (number) => deal(number),
  pickDeal: (rng) => pickDeal(rng),
  check: (b, m) => checkMove(b, m),
  play: (b, m) => playMove(b, m),
  autoPlan,
  cleared: (b) => foundationCount(b) === 52,
  clearBonus: (secs) => Math.max(0, (900 - secs) * 2),
  viewX: (b) => ({ freeCells: freeCells(b), emptyColumns: emptyColumns(b) }),
  progress: (b) => foundationCount(b),
};

export default makeRace(spec);
