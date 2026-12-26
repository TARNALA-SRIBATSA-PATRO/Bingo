// Hand Cricket bot. It reads only its own view: the revealed balls. It never sees the current pick
// of the other player.
//
// easy   - a casual player: likes big numbers with the bat and throws them often with the ball too
// medium - half the trained equilibrium mix, half random
// hard   - the mixed strategy learned by self-play (policy.json, tools/train-handcricket.mjs),
//          shifted towards the best reply to the numbers this opponent actually favours
import policy from './policy.json' with { type: 'json' };

const EASY_BAT = [0.08, 0.1, 0.12, 0.22, 0.16, 0.32];
const EASY_BOWL = [0.1, 0.12, 0.13, 0.22, 0.15, 0.28];
export const B_EDGES = [1, 2, 3, 6, 12];
export const R_EDGES = [0.7, 1.2, 2, 2.7, 3.5, 4.5, 5.5];

export const bucket = (v, edges) => { let i = 0; while (i < edges.length && v > edges[i]) i += 1; return i; };

// The trained mix for this spot: { bat: [6], bowl: [6] } as probabilities.
export function tableFor({ chase, wicketsLeft, ballsLeft, need }, table = policy) {
  const b = bucket(ballsLeft, B_EDGES);
  const key = chase ? `c${wicketsLeft}.${b}.${bucket(need / Math.max(1, ballsLeft), R_EDGES)}` : `f${wicketsLeft}.${b}`;
  const row = table.table?.[key];
  const norm = (a) => { const t = a.reduce((x, y) => x + y, 0) || 1; return a.map((x) => x / t); };
  if (!row) return { bat: norm([1, 1, 1, 1, 1, 1]), bowl: norm([1, 1, 1, 1, 1, 1]) };
  return { bat: norm(row.slice(0, 6)), bowl: norm(row.slice(6)) };
}

// What the opponent is likely to throw next, from their revealed throws in the same role, and after
// their previous throw. `seen` is how much evidence there is.
export function predict(history, oppId, oppBats, prior = policy.prior ?? 2) {
  const all = [0, 0, 0, 0, 0, 0];
  const after = [0, 0, 0, 0, 0, 0];
  let prev = null;
  let last = null;
  for (const h of history) last = h.picks[oppId];
  let seen = 0;
  for (const h of history) {
    const n = h.picks[oppId];
    if (!(n >= 1 && n <= 6)) continue;
    const w = (h.bat === oppId) === oppBats ? 1 : 0.35;
    all[n - 1] += w;
    seen += w;
    if (prev === last) after[n - 1] += 1;
    prev = n;
  }
  const afterN = after.reduce((a, b) => a + b, 0);
  const p = all.map((c) => (c + prior / 6) / (seen + prior));
  const q = after.map((c, i) => (c + prior * p[i]) / (afterN + prior));
  return { p: p.map((v, i) => (v + q[i]) / 2), seen };
}

export function bestReply(p, batting, wicketCost) {
  const value = [1, 2, 3, 4, 5, 6].map((n, i) => (batting ? n - p[i] * (n + wicketCost) : p[i] * (n + wicketCost)));
  const temp = policy.temp ?? 0.35;
  const top = Math.max(...value);
  const w = value.map((v) => Math.exp((v - top) / temp));
  const t = w.reduce((a, b) => a + b, 0);
  return w.map((v) => v / t);
}

export function sample(dist, rng) {
  let r = rng();
  for (let i = 0; i < 6; i += 1) { r -= dist[i]; if (r < 0) return i + 1; }
  return 6;
}

export function mixFor(view, botId, difficulty, params = policy) {
  const batting = view.bat === botId;
  if (difficulty === 'easy') return batting ? EASY_BAT : EASY_BOWL;
  const wicketsLeft = Math.max(1, view.wickets - view.wkts);
  const ballsLeft = Math.max(1, view.balls - view.bowled);
  const chase = view.innings === 1;
  const need = chase ? Math.max(1, view.target - (view.runs[view.bat] || 0)) : 0;
  const eq = tableFor({ chase, wicketsLeft, ballsLeft, need }, params)[batting ? 'bat' : 'bowl'];
  if (difficulty === 'medium') return eq.map((v) => v * 0.5 + 1 / 12);
  const opp = view.players.find((id) => id !== botId);
  const { p, seen } = predict(view.history || [], opp, !batting, params.prior ?? 2);
  // The more evidence, the further from the safe mix, up to the trained cap.
  const lean = (params.lean ?? 0.6) * Math.min(1, seen / (params.full ?? 10));
  const cost = Math.min(12, 3 + ballsLeft / (wicketsLeft * 1.5));
  const reply = bestReply(p, batting, cost);
  return eq.map((v, i) => v * (1 - lean) + reply[i] * lean);
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  const thinkMs = Math.round(500 + rng() * 900);
  if (view.phase === 'call') return { move: { call: rng() < 0.5 ? 'odd' : 'even' }, thinkMs };
  if (view.phase === 'decide') {
    const bat = difficulty === 'hard' ? view.wickets === 1 && view.overs === 1 ? rng() < 0.4 : rng() < 0.55 : rng() < 0.5;
    return { move: { choose: bat ? 'bat' : 'bowl' }, thinkMs: thinkMs + 500 };
  }
  if (view.phase === 'toss') return { move: { n: 1 + Math.floor(rng() * 6) }, thinkMs };
  if (view.phase !== 'play') return { move: null, thinkMs };
  return { move: { n: sample(mixFor(view, botId, difficulty), rng) }, thinkMs };
}

export default botMove;
