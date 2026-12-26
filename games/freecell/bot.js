// FreeCell bot. Everything is face up, so the bot searches its own table with the solver
// (games/freecell/solver.js) a small budget at a time (each call stays well under 100 ms), keeps a
// found solution in memory and follows it, and remembers positions it has been in so it does not
// walk in circles. With no memory (a restarted worker) it simply searches again.
//   easy    tiny, very noisy searches and frequent slips; gives up early
//   medium  short searches with some noise
//   hard    full searches; once it finds a solution it plays it out
import { spec } from './index.js';
import { fromBoard, solve, legalMoves, step, keyOf, score, toGameMove } from './solver.js';
import { pace, LEVEL } from '../solitaire/bots.js';

const SCALE = 1.6; // FreeCell moves take a human longer than Klondike ones
const memory = new Map(); // botId -> { plan: [solver moves], expect: key, seen: Set }
const BUDGET = { easy: 60, medium: 700, hard: 4000 };
const NOISE = { easy: 2.5, medium: 0.5, hard: 0.15 };
const PATIENCE = { easy: 45, medium: 90, hard: 160 };

export function botForget(botId) { memory.delete(botId); }

function memFor(botId, deal) {
  let m = memory.get(botId);
  if (!m || m.deal !== deal) {
    m = { deal, plan: null, expect: null, seen: new Set() };
    memory.set(botId, m);
    if (memory.size > 200) memory.delete(memory.keys().next().value);
  }
  return m;
}

function greedy(s, seen, rng, noise, slip) {
  const opts = legalMoves(s).map((m) => {
    const ns = step(s, m);
    return { m, ns, v: score(ns) + (rng() - 0.5) * noise + (seen.has(keyOf(ns)) ? 50 : 0) };
  });
  if (!opts.length) return null;
  if (slip && rng() < slip) return opts[Math.floor(rng() * opts.length)].m;
  opts.sort((a, b) => a.v - b.v);
  return opts[0].m;
}

export function botMove(view, botId, difficulty, rng = Math.random) {
  const level = LEVEL(difficulty);
  const mine = view && view.mine;
  if (!mine || mine.done || view.over) return { move: null, thinkMs: 500 };
  if (mine.canAuto) return { move: { type: 'auto' }, thinkMs: pace('auto', level, rng) };
  if (mine.idle > PATIENCE[level]) return { move: { type: 'resign' }, thinkMs: pace('move', level, rng, SCALE) };
  const board = { piles: mine.piles, x: {} };
  const s = fromBoard(board);
  const key = keyOf(s);
  const mem = memFor(botId, view.deal);
  mem.seen.add(key);
  let m = null;
  if (mem.plan && mem.plan.length && mem.expect === key) m = mem.plan.shift();
  else if (level === 'easy' && rng() < 0.3) m = greedy(s, mem.seen, rng, 14, 0.4);
  else {
    const r = solve(s, { budget: BUDGET[level], timeMs: level === 'hard' ? 45 : 25, noise: NOISE[level], rng, avoid: mem.seen });
    // A full solution is followed; a partial path only for its first move before looking again.
    mem.plan = r.solved ? r.path : r.path.slice(0, 1);
    m = mem.plan.shift() || null;
    if (level === 'medium' && m && rng() < 0.05) m = greedy(s, mem.seen, rng, 10, 0.5) || m;
  }
  if (!m) m = greedy(s, mem.seen, rng, 4, 0);
  if (!m) return { move: { type: 'resign' }, thinkMs: pace('move', level, rng, SCALE) };
  let move = toGameMove(m, board);
  if (spec.check(board, move)) {
    mem.plan = null;
    const g = greedy(s, mem.seen, rng, 4, 0);
    move = g ? toGameMove(g, board) : null;
    if (!move || spec.check(board, move)) return { move: { type: 'resign' }, thinkMs: pace('move', level, rng, SCALE) };
    m = g;
  }
  mem.expect = keyOf(step(s, m));
  return { move, thinkMs: pace('move', level, rng, SCALE) };
}
