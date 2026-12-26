// Spot the Difference bot. Like a player, it sees only the two pictures in its view: it compares
// them, and finds one difference every so often. Each turn is a few seconds of looking; with a
// chance per turn (from policy.json) it spots one, and sometimes it taps a wrong place.
import POLICY from './policy.json' with { type: 'json' };
import { W, H } from '../scenes/scene.js';

export { POLICY };

// Places where the two drawing lists disagree, one point per difference.
export function seen(view) {
  const key = (it) => it.join(',');
  const l = new Set(view.left.map(key));
  const r = new Set(view.right.map(key));
  const odd = [...view.left.filter((it) => !r.has(key(it))), ...view.right.filter((it) => !l.has(key(it)))];
  const spots = [];
  for (const it of odd) {
    const near = spots.find((s) => Math.hypot(s.x - it[1], s.y - it[2]) < 100);
    if (near) { near.x = (near.x + it[1]) / 2; near.y = (near.y + it[2]) / 2; } else spots.push({ x: it[1], y: it[2] });
  }
  return spots;
}

export function botMove(view, botId, difficulty, rng) {
  if (!view || view.phase !== 'play' || !view.mine || view.status?.[botId] !== 'playing') return { move: null, thinkMs: 1000 };
  const p = POLICY.levels[difficulty] ?? POLICY.levels.medium;
  const thinkMs = Math.round(POLICY.turnMs * (0.7 + 0.6 * rng()));
  const open = seen(view).filter((s) => !view.mine.found.some((f) => Math.abs(s.x - f.x) <= f.hw && Math.abs(s.y - f.y) <= f.hh));
  if (!open.length) return { move: { type: 'look' }, thinkMs };
  // The more differences are left, the easier it is to run into one.
  const chance = p.find * (0.6 + (0.8 * open.length) / view.total);
  const roll = rng();
  if (roll < chance) {
    const s = open[Math.floor(rng() * open.length)];
    return { move: { type: 'tap', x: Math.round(s.x), y: Math.round(s.y) }, thinkMs };
  }
  if (roll < chance + p.miss) return { move: { type: 'tap', x: Math.floor(rng() * W), y: Math.floor(rng() * H) }, thinkMs };
  return { move: { type: 'look' }, thinkMs };
}

export default botMove;
