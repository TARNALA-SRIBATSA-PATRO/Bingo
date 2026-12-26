// Offline self-play training for the Tic Tac Toe bot.
//
//   node tools/train-tictactoe.mjs [episodes]
//
// Learns an afterstate value table V(board) = how good the board is for the player who just moved,
// in [-1, 1]. Boards are stored once per symmetry class (canonicalKey), which cuts the table ~8x.
//
// Phase 1, self-play TD learning: both sides play epsilon-greedy on the current table; after each
// move the afterstate is pulled toward a one-step lookahead target
//     target = -gamma * ((1 - m) * max_opp V(next) + m * mean_opp V(next))
// (a negamax Q-learning backup, mixed slightly with the mean so that among equally safe moves the
// bot prefers ones that give a fallible opponent more ways to go wrong; gamma prefers quick wins).
// Phase 2, sweeps: the same backup over every reachable afterstate until nothing moves, so boards
// that self-play rarely visits (odd human openings) are covered too.
// Writes games/tictactoe/policy.json and prints how the greedy policy does against a perfect
// minimax opponent and a random player.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardOutcome, emptyCells, canonicalKey } from '../games/tictactoe/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'tictactoe', 'policy.json');

const EPISODES = Number(process.argv[2]) || 60000;
const GAMMA = 0.96;
const MIX = 0.06;
const ALPHA0 = 0.5;

// Seeded rng (mulberry32) so training is reproducible.
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261218);

const V = new Map();
const toMove = (b) => (b.filter(Boolean).length % 2 === 0 ? 'X' : 'O');

// Value of an afterstate for the player who just moved.
function value(board) {
  const out = boardOutcome(board);
  if (out === 'draw') return 0;
  if (out) return 1;
  return V.get(canonicalKey(board)) ?? 0;
}

function target(board) {
  const mark = toMove(board);
  const free = emptyCells(board);
  let max = -Infinity, sum = 0;
  for (const c of free) {
    board[c] = mark;
    const v = value(board);
    board[c] = null;
    if (v > max) max = v;
    sum += v;
  }
  return -GAMMA * ((1 - MIX) * max + MIX * (sum / free.length));
}

function greedy(board, eps) {
  const free = emptyCells(board);
  if (rng() < eps) return free[Math.floor(rng() * free.length)];
  const mark = toMove(board);
  let best = -Infinity, picks = [];
  for (const c of free) {
    board[c] = mark;
    const v = value(board);
    board[c] = null;
    if (v > best + 1e-9) { best = v; picks = [c]; } else if (Math.abs(v - best) <= 1e-9) picks.push(c);
  }
  return picks[Math.floor(rng() * picks.length)];
}

// ---- perfect play (for measurement only) ----
const memo = new Map();
function minimax(board) { // score for the player to move: 1 win, 0 draw, -1 loss
  const k = board.map((v) => v || '-').join('');
  if (memo.has(k)) return memo.get(k);
  const mark = toMove(board);
  let best = -2;
  for (const c of emptyCells(board)) {
    board[c] = mark;
    const out = boardOutcome(board);
    const s = out === 'draw' ? 0 : out ? 1 : -minimax(board);
    board[c] = null;
    if (s > best) best = s;
  }
  memo.set(k, best);
  return best;
}
function perfectMoves(board) {
  const mark = toMove(board);
  const scored = emptyCells(board).map((c) => {
    board[c] = mark;
    const out = boardOutcome(board);
    const s = out === 'draw' ? 0 : out ? 1 : -minimax(board);
    board[c] = null;
    return [c, s];
  });
  const top = Math.max(...scored.map((x) => x[1]));
  return scored.filter((x) => x[1] === top).map((x) => x[0]);
}

// Exhaustive check: the greedy policy (every tied choice) against every perfect reply. Returns
// the number of reachable lines where the policy loses.
function lossesVsPerfect() {
  let losses = 0;
  const walk = (board, botMark) => {
    const out = boardOutcome(board);
    if (out) { if (out !== 'draw' && out.mark !== botMark) losses++; return; }
    const mark = toMove(board);
    let moves;
    if (mark === botMark) {
      const free = emptyCells(board);
      const vals = free.map((c) => { board[c] = mark; const v = value(board); board[c] = null; return v; });
      const best = Math.max(...vals);
      moves = free.filter((_, i) => vals[i] >= best - 1e-9);
    } else moves = perfectMoves(board);
    for (const c of moves) { board[c] = mark; walk(board, botMark); board[c] = null; }
  };
  walk(Array(9).fill(null), 'X');
  walk(Array(9).fill(null), 'O');
  return losses;
}

function vsRandom(games) {
  let w = 0, d = 0, l = 0;
  for (let g = 0; g < games; g++) {
    const botMark = g % 2 ? 'O' : 'X';
    const b = Array(9).fill(null);
    for (;;) {
      const mark = toMove(b);
      const c = mark === botMark ? greedy(b, 0) : emptyCells(b)[Math.floor(rng() * emptyCells(b).length)];
      b[c] = mark;
      const out = boardOutcome(b);
      if (out) { if (out === 'draw') d++; else if (out.mark === botMark) w++; else l++; break; }
    }
  }
  return { win: w / games, draw: d / games, loss: l / games };
}

// ---- phase 1: self-play ----
const t0 = Date.now();
for (let ep = 0; ep < EPISODES; ep++) {
  const eps = Math.max(0.05, 0.5 * (1 - ep / EPISODES));
  const alpha = Math.max(0.05, ALPHA0 * (1 - ep / EPISODES));
  const b = Array(9).fill(null);
  for (;;) {
    const c = greedy(b, eps);
    b[c] = toMove(b);
    if (boardOutcome(b)) break;
    const k = canonicalKey(b);
    const v = V.get(k) ?? 0;
    V.set(k, v + alpha * (target(b) - v));
  }
}
const afterSelfPlay = { states: V.size, lossesVsPerfect: lossesVsPerfect(), vsRandom: vsRandom(4000) };
console.log(`self-play: ${EPISODES} episodes in ${Date.now() - t0} ms`, afterSelfPlay);

// ---- phase 2: sweeps over every reachable non-terminal afterstate ----
const reach = new Map();
(function enumerate(b) {
  for (const c of emptyCells(b)) {
    b[c] = toMove(b);
    if (!boardOutcome(b)) {
      const k = canonicalKey(b);
      if (!reach.has(k)) { reach.set(k, b.slice()); enumerate(b); }
    }
    b[c] = null;
  }
})(Array(9).fill(null));
let sweeps = 0, delta;
do {
  delta = 0;
  for (const [k, b] of reach) {
    const t = target(b);
    delta = Math.max(delta, Math.abs(t - (V.get(k) ?? 0)));
    V.set(k, t);
  }
  sweeps++;
} while (delta > 1e-7 && sweeps < 100);

// Round to 3 decimals for a compact file, then measure the rounded table (what ships).
const table = {};
for (const k of [...V.keys()].sort()) if (reach.has(k)) table[k] = Math.round(V.get(k) * 1000) / 1000;
V.clear();
for (const [k, v] of Object.entries(table)) V.set(k, v);
const final = { states: V.size, sweeps, lossesVsPerfect: lossesVsPerfect(), vsRandom: vsRandom(20000) };
console.log('final:', final);

const policy = {
  version: 1,
  trainedWith: `self-play TD ${EPISODES} episodes + ${sweeps} sweeps, gamma ${GAMMA}, mix ${MIX}`,
  v: table,
};
fs.writeFileSync(OUT, JSON.stringify(policy));
console.log(`wrote ${OUT} (${fs.statSync(OUT).size} bytes)`);
