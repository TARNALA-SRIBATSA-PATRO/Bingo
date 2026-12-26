// Brainvita bot. It sees only its own board (which is all the view holds).
// hard: follows the recorded solution for this start; off that line, searches for one.
// medium: the move the learned position weights like best, with some slips.
// easy: mostly random jumps, so it gets stuck early.
import { SHAPES, legalJumps, applyJump } from './shapes.js';
import { evalCells, hint, lineMove } from './solver.js';
import POLICY from './policy.json' with { type: 'json' };

export { POLICY };

export const LEVELS = {
  easy: { thinkMs: [2400, 4200], slip: 0.65 },
  medium: { thinkMs: [2200, 3800], slip: 0.18 },
  hard: { thinkMs: [1600, 3000], slip: 0 },
};

export function greedyJump(shape, cells) {
  let top = null;
  let best = -Infinity;
  for (const j of legalJumps(shape, cells)) {
    const v = evalCells(shape, Uint8Array.from(applyJump(cells, j), Number), POLICY.w);
    if (v > best) { best = v; top = j; }
  }
  return top;
}

export function botMove(view, botId, difficulty, rng) {
  const lv = LEVELS[difficulty] || LEVELS.medium;
  const rnd = typeof rng === 'function' ? rng : Math.random;
  const thinkMs = Math.round(lv.thinkMs[0] + rnd() * (lv.thinkMs[1] - lv.thinkMs[0]));
  const mine = view && view.mine;
  if (!mine || mine.done || view.over) return { move: null, thinkMs };
  const shape = SHAPES[view.opts.board];
  const legal = legalJumps(shape, mine.cells);
  if (!legal.length) return { move: { type: 'done' }, thinkMs };
  let j = null;
  if (rnd() < lv.slip) {
    j = legal[Math.floor(rnd() * legal.length)];
  } else if (difficulty === 'hard') {
    const line = POLICY.boards[view.opts.board].line[view.startHole];
    j = lineMove(shape, line, view.startHole, mine.cells, mine.moves)
      || hint(shape, mine.cells, { target: view.finish < 0 ? null : view.finish, w: POLICY.w, widths: [80] }).jump;
  }
  j = j || greedyJump(shape, mine.cells) || legal[0];
  return { move: { type: 'jump', from: j.from, to: j.to }, thinkMs };
}
