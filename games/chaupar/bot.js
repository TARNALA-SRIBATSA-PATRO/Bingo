// Chaupar bots. easy: the obvious move a third of the time, else a random legal piece. medium: simple heuristic (games/chaupar simpleChoice).
// hard: linear value of move features, weights learned by self-play REINFORCE
// (tools/train-chaupar.mjs -> games/chaupar/policy.json). Bots read only their own view.
import policy from './policy.json' with { type: 'json' };
import { BASE, HOME, LAST, RETURN_FROM, cellOf, isCastle, landing, capturesAt, friends, simpleChoice, throwOdds } from './index.js';

export const FEATURES = [
  'capture', 'riskAfter', 'riskBefore', 'castle', 'enter', 'progress',
  'safeRun', 'reachHome', 'chase', 'lossAfter', 'lossBefore', 'stack', 'spread',
];
export const N_FEATURES = FEATURES.length;

const ODDS = { 6: [...throwOdds(6)], 7: [...throwOdds(7)] };

// Chance that some opponent piece lands exactly on `key` with its next throw (summed, capped at 1).
function threat(view, me, key) {
  if (key === null || isCastle(key)) return 0;
  const odds = ODDS[view.shells] || ODDS[6];
  let p = 0;
  for (const q of view.players) {
    if (friends(view, me, q)) continue;
    const toks = view.pieces[q];
    if (!toks) continue;
    const arm = view.arms[q];
    for (const x of toks) {
      if (x === BASE || x >= RETURN_FROM) continue;
      for (const [v, pr] of odds) if (x + v < LAST && cellOf(arm, x + v) === key) p += pr;
    }
  }
  return Math.min(1, p);
}

// Chance of hitting some opponent from relative position `pos` next throw.
function chance(view, me, pos) {
  if (pos >= RETURN_FROM) return 0;
  const odds = ODDS[view.shells] || ODDS[6];
  const arm = view.arms[me];
  const targets = new Set();
  for (const q of view.players) {
    if (friends(view, me, q) || !view.pieces[q]) continue;
    for (const x of view.pieces[q]) { const k = cellOf(view.arms[q], x); if (k !== null && !isCastle(k)) targets.add(k); }
  }
  if (!targets.size) return 0;
  let p = 0;
  for (const [v, pr] of odds) if (pos + v < LAST && targets.has(cellOf(arm, pos + v))) p += pr;
  return p;
}

export function moveFeatures(view, me, i, value, grace) {
  const toks = view.pieces[me];
  const arm = view.arms[me];
  const p = toks[i];
  const t = landing(view, me, i, value, grace);
  const f = new Array(N_FEATURES).fill(0);
  const fromKey = cellOf(arm, p), toKey = t < HOME ? cellOf(arm, t) : null;
  for (const c of t < HOME ? capturesAt(view, me, t) : []) f[0] += 1 + (c.from + 1) / HOME;
  const ra = t < RETURN_FROM ? threat(view, me, toKey) : 0;
  const rb = p !== BASE && p < RETURN_FROM ? threat(view, me, fromKey) : 0;
  f[1] = ra;
  f[2] = rb;
  f[3] = toKey !== null && isCastle(toKey) ? 1 : 0;
  f[4] = p === BASE ? 1 : 0;
  f[5] = p === BASE ? 0 : (p + 1) / HOME;
  f[6] = p < RETURN_FROM && t >= RETURN_FROM && t < HOME ? 1 : 0;
  f[7] = t === HOME ? 1 : 0;
  f[8] = t < HOME ? chance(view, me, t) : 0;
  f[9] = ra * (t + 1) / HOME;
  f[10] = rb * (p + 1) / HOME;
  let out = 0;
  for (let j = 0; j < toks.length; j++) {
    const q = j === i ? t : toks[j];
    if (q !== BASE && q !== HOME) out++;
    if (j !== i && toKey !== null && cellOf(arm, toks[j]) === toKey) f[11] = 1;
  }
  f[12] = out / toks.length;
  return f;
}

export function scoreMove(view, me, i, value, grace, w) {
  const f = moveFeatures(view, me, i, value, grace);
  let s = 0;
  for (let k = 0; k < N_FEATURES; k++) s += (w[k] || 0) * f[k];
  return s;
}

export function hardChoice(view, me, legal, value, grace, w = policy.weights) {
  let best = legal[0], bestS = -Infinity;
  for (const i of legal) {
    const s = scoreMove(view, me, i, value, grace, w);
    if (s > bestS + 1e-12) { bestS = s; best = i; }
  }
  return best;
}

const unit = (rng) => Math.min(Math.max(Number(rng()) || 0, 0), 0.999);
const think = (rng, lo, hi) => Math.round(lo + unit(rng) * (hi - lo));

// Easy: the obvious move (simpleChoice) about a third of the time, otherwise any legal piece.
function easyChoice(view, me, legal, value, grace, rng) {
  if (unit(rng) < 0.35) return simpleChoice(view, me, legal, value, grace);
  return legal[Math.floor(unit(rng) * legal.length)];
}

// Pacing: longer with more pieces to choose from or something at stake (a capture on offer, a
// piece under threat), with natural jitter.
function moveThink(view, me, legal, value, grace, rng) {
  const arm = view.arms[me];
  let stake = 0;
  for (const i of legal) {
    const p = view.pieces[me][i];
    const t = landing(view, me, i, value, grace);
    if ((t < HOME && capturesAt(view, me, t).length) || (p !== BASE && p < RETURN_FROM && threat(view, me, cellOf(arm, p)) > 0)) { stake = 1; break; }
  }
  const lo = 600 + 120 * Math.min(legal.length - 1, 3) + 120 * stake;
  return think(rng, lo, lo + 500);
}

export function botMove(view, botId, difficulty = 'medium', rng = () => 0.5) {
  if (!view || view.phase === 'over' || view.turn !== botId) return { move: null, thinkMs: 0 };
  if (view.phase === 'throw') return { move: { type: 'throw' }, thinkMs: think(rng, 550, 900) };
  const legal = view.legal || [];
  if (!legal.length || !view.throw) return { move: null, thinkMs: 0 };
  const { value, grace } = view.throw;
  let piece;
  if (difficulty === 'easy') piece = easyChoice(view, botId, legal, value, grace, rng);
  else if (difficulty === 'hard') piece = hardChoice(view, botId, legal, value, grace);
  else piece = simpleChoice(view, botId, legal, value, grace);
  return { move: { type: 'move', piece }, thinkMs: moveThink(view, botId, legal, value, grace, rng) };
}
