// Tic Tac Toe bot. Hard plays the afterstate value table learned by self-play
// (tools/train-tictactoe.mjs -> policy.json). Medium plays it with deliberate slips; easy is mostly
// random but sees a win in one about half the time. Uses only the bot's own view.

import policy from './policy.json' with { type: 'json' };
import { boardOutcome, emptyCells, canonicalKey } from './index.js';

const TABLE = policy.v;

// Value of the board after `mark` played, for the player who played it.
function afterValue(board, cell, mark) {
  const b = board.slice();
  b[cell] = mark;
  const out = boardOutcome(b);
  if (out === 'draw') return 0;
  if (out) return 1;
  return TABLE[canonicalKey(b)] ?? 0;
}

// The learned best moves (all ties) for `mark` on `board`.
export function bestMoves(board, mark) {
  const free = emptyCells(board);
  const vals = free.map((c) => afterValue(board, c, mark));
  const best = Math.max(...vals);
  return free.filter((_, i) => vals[i] >= best - 1e-9);
}

function winningMoves(board, mark) {
  return emptyCells(board).filter((c) => {
    const b = board.slice();
    b[c] = mark;
    const out = boardOutcome(b);
    return out && out !== 'draw';
  });
}

const pick = (arr, rng) => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== botId) return null;
  const board = view.board;
  const mark = view.marks[botId];
  const free = emptyCells(board);
  if (!free.length) return null;

  let cell;
  if (difficulty === 'easy') {
    const wins = winningMoves(board, mark);
    cell = wins.length && rng() < 0.5 ? pick(wins, rng) : pick(free, rng);
  } else if (difficulty === 'medium' && rng() < 0.3) {
    cell = pick(free, rng);
  } else {
    cell = pick(bestMoves(board, mark), rng);
  }

  // Human-like pause: quick on an obvious first move, longer mid-game, a touch of jitter.
  const filled = 9 - free.length;
  const base = filled === 0 ? 450 : free.length <= 2 ? 550 : 700;
  const thinkMs = Math.round(Math.min(1400, Math.max(400, base + rng() * 600 + (filled >= 2 && free.length > 2 ? 150 : 0))));
  return { move: { cell }, thinkMs };
}
