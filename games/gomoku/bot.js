// Five in a Row bot. Threat-based search (engine.js): win now, block a four, make or block an unstoppable
// threat, then pattern-weight scoring of cells near the stones. The weights in policy.json are tuned by
// self-play (tools/train-gomoku.mjs). Hard adds one ply of lookahead; medium and easy add noise,
// a wider pick among the top cells, and sometimes miss a threat. Uses only the bot's own view.

import { chooseMove } from './engine.js';

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== botId) return null;
  const n = view.size;
  const mark = view.marks[botId];
  const stones = view.board.filter(Boolean).length;
  if (stones >= n * n) return null;
  const [r, c] = chooseMove(view.board, n, mark, { level: difficulty, rng, exact: view.rule === 'exact' });
  const base = stones < 2 ? 450 : 750;
  const thinkMs = Math.round(Math.min(2000, Math.max(400, base + rng() * 700 + (difficulty === 'hard' ? 250 : 0))));
  return { move: { type: 'place', r, c }, thinkMs };
}
