// Senapati bot. It sees only its own view: opposing ranks are unknown until revealed.
// 1. Belief: for every hidden opposing piece, a probability for each rank, consistent with what is
//    public (ranks already fallen, ranks revealed, pieces that have moved cannot be a Jaal or the
//    Rajdhwaj) and with a learned prior (the banner and traps tend to sit on the back row). The
//    marginals come from iterative proportional fitting: every piece is one rank, and the ranks add
//    up to the pieces still unaccounted for.
// 2. Search: every legal move is scored by its expected battle outcome over that belief, a position
//    term, and the opponent's best expected reply (attacks on our pieces next to theirs), i.e. a
//    two-ply expectimax with chance nodes at each battle.
// The weights in policy.json come from self-play (tools/train-senapati.mjs). Stateless, so a
// restarted worker plays the same. Well under 100 ms per move.

import policy from './policy.json' with { type: 'json' };
import { RANKS, ARMY, battle, targets, homeSquares, FIXED, randomLayout } from './index.js';

export const DEFAULT_W = policy.w;
const MOBILE = RANKS.filter((r) => !FIXED.has(r));

// Material value of each rank (learned scale on top of strength).
const value = (w, r) => (r === 'R' ? 200 : w.v[RANKS.indexOf(r)]);

// Belief over hidden opposing pieces: Map(id -> { rank: prob }).
export function belief(view, w = DEFAULT_W) {
  const me = view.me, opp = 1 - me;
  const pool = { ...ARMY };
  for (const r of view.lost[opp]) pool[r]--;
  const hidden = [];
  for (const p of view.pieces) {
    if (p.seat !== opp) continue;
    if (p.rank) pool[p.rank]--;
    else hidden.push(p);
  }
  const ranks = RANKS.filter((r) => pool[r] > 0);
  const out = new Map();
  if (!hidden.length) return out;
  // home rows from the opponent's side: depth 0 = their back row
  const back = (sq) => { const row = (sq / 8) | 0; return opp === 0 ? 7 - row : row; };
  const M = hidden.map((p) => ranks.map((r) => {
    if (p.moved && FIXED.has(r)) return 0;
    let x = 1;
    const d = back(p.sq);
    if (r === 'R') x *= d === 0 ? w.flagBack : d === 1 ? 1 : 0.05;
    if (r === 'J') x *= d <= 1 ? w.trapHome : 0.2;
    if (!p.moved && !FIXED.has(r)) x *= w.still;
    return x;
  }));
  for (let it = 0; it < 30; it++) {
    for (const row of M) { const s = row.reduce((a, b) => a + b, 0) || 1; for (let j = 0; j < row.length; j++) row[j] /= s; }
    for (let j = 0; j < ranks.length; j++) {
      let s = 0;
      for (const row of M) s += row[j];
      if (s > 0) { const f = pool[ranks[j]] / s; for (const row of M) row[j] *= f; }
    }
  }
  hidden.forEach((p, i) => {
    const row = M[i];
    const s = row.reduce((a, b) => a + b, 0) || 1;
    const dist = {};
    ranks.forEach((r, j) => { if (row[j] > 0) dist[r] = row[j] / s; });
    out.set(p.id, dist);
  });
  return out;
}

const distOf = (p, bel) => (p.rank ? { [p.rank]: 1 } : bel.get(p.id) || {});

// Expected gain for the attacker when a piece of rank `att` attacks a piece with rank distribution
// `dist`, from the attacker's side. Also returns the chance of taking the banner.
function attackValue(att, dist, w) {
  let ev = 0, flag = 0;
  for (const [r, pr] of Object.entries(dist)) {
    const o = battle(att, r);
    if (o === 'flag') { flag += pr; ev += pr * 1000; }
    else if (o === 'att' || o === 'defuse') ev += pr * (value(w, r) - w.reveal * value(w, att));
    else if (o === 'def') ev -= pr * value(w, att);
    else ev += pr * (value(w, r) - value(w, att));
  }
  return { ev, flag };
}

// Expected attacker gain when an opposing piece with distribution `dist` attacks our piece `rank`
// (from the opponent's side).
function threatValue(dist, rank, w) {
  let ev = 0;
  for (const [r, pr] of Object.entries(dist)) {
    if (FIXED.has(r)) continue;
    const o = battle(r, rank);
    if (o === 'flag') ev += pr * 1000;
    else if (o === 'att' || o === 'defuse') ev += pr * value(w, rank);
    else if (o === 'def') ev -= pr * value(w, r);
    else ev += pr * (value(w, rank) - value(w, r));
  }
  return ev;
}

function neighbours(sq) {
  const r = (sq / 8) | 0, c = sq % 8, out = [];
  if (r > 0) out.push(sq - 8);
  if (r < 7) out.push(sq + 8);
  if (c > 0) out.push(sq - 1);
  if (c < 7) out.push(sq + 1);
  return out;
}

// Scores every legal move; returns [{ move, score }].
export function scoreMoves(view, w = DEFAULT_W) {
  const me = view.me, opp = 1 - me;
  const bel = belief(view, w);
  const board = Array(64).fill(null);
  for (const p of view.pieces) board[p.sq] = p;
  const myFlag = view.pieces.find((p) => p.seat === me && p.rank === 'R');
  const fwd = (sq) => { const row = (sq / 8) | 0; return me === 0 ? 7 - row : row; }; // rows advanced
  const out = [];
  for (const m of view.legal) {
    const p = board[m.from];
    const def = board[m.to];
    let score = 0, flag = 0;
    let survives = 1, newRank = p.rank;
    if (def) {
      const d = distOf(def, bel);
      const a = attackValue(p.rank, d, w);
      score += a.ev;
      flag = a.flag;
      // survival chance of our piece on the target square
      survives = 0;
      for (const [r, pr] of Object.entries(d)) { const o = battle(p.rank, r); if (o === 'att' || o === 'defuse' || o === 'flag') survives += pr; }
    } else {
      score += w.advance * (fwd(m.to) - fwd(m.from)) * (p.rank === 'S' || p.rank === 'G' ? 0.5 : 1);
      if (p.rank === 'C' || p.rank === 'K') score -= w.shy * Math.max(0, fwd(m.to) - 3);
    }
    if (flag >= 0.999) { out.push({ move: m, score: 1e6 }); continue; }
    // opponent's best reply: an attack on the moved piece, or on our banner's neighbourhood
    const after = board.slice();
    after[m.from] = null;
    if (survives > 0) after[m.to] = { ...p, sq: m.to, rank: newRank };
    let reply = 0;
    for (const sq of new Set([m.to, ...neighbours(m.from)])) {
      const mine = after[sq];
      if (!mine || mine.seat !== me) continue;
      for (const n of neighbours(sq)) {
        const e = after[n];
        if (!e || e.seat !== opp) continue;
        if (e.rank && FIXED.has(e.rank)) continue;
        const d = distOf(e, bel);
        // they do not know our rank unless it is revealed; strong pieces attack anyway
        const known = mine.revealed || (sq === m.to && def);
        const t = threatValue(d, mine.rank, w) * (known ? 1 : w.blind) * (sq === m.to ? survives : 1);
        if (t > reply) reply = t;
      }
    }
    score -= w.reply * reply;
    // guard the banner: attacking a piece next to it is worth more
    if (myFlag && def && neighbours(myFlag.sq).includes(m.to)) score += w.guard;
    // explore with low pieces: hitting an unmoved hidden piece tells us something
    if (def && !def.rank && (p.rank === 'N' || p.rank === 'K')) score += w.scout;
    out.push({ move: m, score });
  }
  return out;
}

export const LEVEL = {
  easy: { noise: 30, slip: 0.35 },
  medium: { noise: 6, slip: 0.06 },
  hard: { noise: 0.01, slip: 0 },
};

export function chooseMove(view, difficulty = 'medium', rng = Math.random, w = DEFAULT_W) {
  const lv = LEVEL[difficulty] || LEVEL.medium;
  const legal = view.legal || [];
  if (!legal.length) return null;
  if (lv.slip && rng() < lv.slip) return legal[Math.floor(rng() * legal.length)];
  let best = null, bs = -Infinity;
  for (const s of scoreMoves(view, w)) {
    const v = s.score + (rng() - 0.5) * lv.noise;
    if (v > bs) { bs = v; best = s.move; }
  }
  return best;
}

// A layout: banner on the back row (corner or near middle by the learned odds) with traps beside
// it, strong pieces spread along the front, the rest shuffled.
export function chooseLayout(difficulty, rng = Math.random, w = DEFAULT_W) {
  if (difficulty === 'easy') return randomLayout(rng);
  const pick = (n) => Math.min(n - 1, Math.floor(rng() * n));
  const layout = Array(16).fill(null);
  const flagCol = rng() < w.flagCorner ? (rng() < 0.5 ? 0 : 7) : 1 + pick(6);
  const flag = 8 + flagCol;
  layout[flag] = 'R';
  const guards = [flag - 8];
  if (flagCol > 0) guards.push(flag - 1);
  if (flagCol < 7) guards.push(flag + 1);
  while (guards.length > 2) guards.splice(pick(guards.length), 1);
  for (const g of guards) layout[g] = 'J';
  let traps = 2 - guards.length;
  const rest = [];
  for (const r of RANKS) {
    let n = ARMY[r];
    if (r === 'R') n = 0;
    if (r === 'J') n = traps;
    for (let i = 0; i < n; i++) rest.push(r);
  }
  for (let i = rest.length - 1; i > 0; i--) { const j = pick(i + 1); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  // strong pieces prefer the front row
  const key = (r) => (r === 'J' ? 99 : MOBILE.indexOf(r));
  if (rng() < w.strongFront) rest.sort((a, b) => key(a) - key(b));
  const front = [], back = [];
  for (let i = 0; i < 16; i++) if (!layout[i]) (i < 8 ? front : back).push(i);
  for (let i = front.length - 1; i > 0; i--) { const j = pick(i + 1); [front[i], front[j]] = [front[j], front[i]]; }
  const slots = [...front, ...back];
  rest.forEach((r, k) => { layout[slots[k]] = r; });
  return layout;
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || !Array.isArray(view.players) || view.players.indexOf(botId) !== view.me) return null;
  if (view.phase === 'setup') {
    if (view.ready[view.me]) return null;
    return { move: { type: 'setup', layout: chooseLayout(difficulty, rng) }, thinkMs: 900 + Math.floor(rng() * 1200) };
  }
  if (view.phase !== 'play' || view.turn !== botId) return null;
  const move = chooseMove(view, difficulty, rng);
  if (!move) return null;
  const thinkMs = Math.round(Math.min(2000, Math.max(450, 700 + rng() * 800 + (difficulty === 'hard' ? 200 : 0))));
  return { move: { type: 'move', from: move.from, to: move.to }, thinkMs };
}

export { homeSquares };
