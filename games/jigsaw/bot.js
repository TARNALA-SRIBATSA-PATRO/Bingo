// Jigsaw bot. It places one piece per turn at a human pace: edges first, then pieces next to ones
// already placed, as most people do. It only uses its own view. The pace per difficulty comes from
// policy.json (fitted by tools/train-jigsaw.mjs); turned pieces and big puzzles take longer.
import POLICY from './policy.json' with { type: 'json' };
import { homeOf, isEdge, snapDistance } from './pieces.js';

export { POLICY };

export function choose(view, rng) {
  const { cols, rows, pieces } = view;
  const have = new Set(view.mine.placed);
  const left = [];
  for (let p = 0; p < pieces; p += 1) if (!have.has(p)) left.push(p);
  if (!left.length) return null;
  const edges = left.filter((p) => isEdge(p, cols, rows));
  const near = left.filter((p) => (p % cols > 0 && have.has(p - 1)) || (p % cols < cols - 1 && have.has(p + 1)) || have.has(p - cols) || have.has(p + cols));
  const pool = edges.length ? edges : near.length ? near : left;
  return pool[Math.floor(rng() * pool.length)];
}

export function botMove(view, botId, difficulty, rng) {
  if (!view || view.phase !== 'play' || !view.mine) return { move: null, thinkMs: 1000 };
  const p = choose(view, rng);
  if (p === null) return { move: null, thinkMs: 1000 };
  const home = homeOf(p, view.cols, view.rows);
  const tol = snapDistance(view.cols, view.rows) * 0.6;
  const jitter = () => Math.round((rng() - 0.5) * tol);
  const base = (POLICY.ms[difficulty] ?? POLICY.ms.medium) * (POLICY.size[view.pieces] ?? 1) * (view.rotate ? 1.2 : 1);
  return {
    move: { type: 'drop', p, x: home.x + jitter(), y: home.y + jitter(), r: 0 },
    thinkMs: Math.round(Math.min(5900, base * (0.55 + 0.9 * rng()))),
  };
}

export default botMove;
