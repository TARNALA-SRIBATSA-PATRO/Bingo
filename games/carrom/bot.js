// Carrom bot. It sees exactly the public view, enumerates candidate shots (ghost-ball aims at
// every pocket for each of its own pieces from several striker spots, plus spread shots), resolves
// each one with the real physics and rules, and scores the outcome with a linear value function
// whose weights were learned by self-play (tools/train-carrom.mjs, cross-entropy method).
// Easier levels look at fewer candidates and add aim noise to the shot they play.

import { resolveShot } from './index.js';
import {
  COIN_R, STRIKER_R, POCKETS, BASE_Y, BASE_MIN, BASE_MAX, DECEL, VMAX, M_COIN, M_STRIKER, E_DISC,
  toBoard, strikerFits,
} from './physics.js';
import POLICY from './policy.json' with { type: 'json' };

export const FEATURES = ['own', 'opp', 'foul', 'cover', 'pending', 'keep', 'leaveOwn', 'leaveOpp', 'blockOwn'];
export const DEFAULT_WEIGHTS = { own: 1, opp: -0.8, foul: -1, cover: 1.5, pending: 0.4, keep: 0.5, leaveOwn: 0.3, leaveOpp: -0.3, blockOwn: -0.1 };

export const TIME_BUDGET_MS = 250;

export const LEVELS = {
  easy: { cands: 8, spots: 4, noiseDeg: 6, noisePow: 0.15, mistake: 0.25 },
  medium: { cands: 18, spots: 7, noiseDeg: 2.5, noisePow: 0.06, mistake: 0.1, coverLook: 1 },
  hard: { cands: 44, spots: 11, noiseDeg: 0, noisePow: 0, mistake: 0, coverLook: 3 },
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r01 = (rng) => clamp(Number(rng()) || 0, 0, 0.999999);

// How close a piece sits to its best pocket, 0..1.
function nearPocket(p) {
  let best = 0;
  for (const [px, py] of POCKETS) {
    const d = Math.hypot(p.x - px, p.y - py);
    const s = 1 - d / 0.3;
    if (s > best) best = s;
  }
  return best;
}

// Rebuild a rules state from a view (nothing is hidden in carrom, so this is exact).
export function stateFromView(view) {
  return {
    players: view.players.slice(),
    options: { match: view.match, shotTime: view.shotTime },
    boards: { ...view.boards },
    fouls: { ...view.fouls },
    timeouts: Object.fromEntries(view.players.map((p) => [p, 0])),
    history: [],
    moves: 0,
    winner: null,
    left: null,
    boardNo: view.boardNo,
    pieces: view.pieces.map((p) => (p.p ? { c: p.c, x: null, y: null, p: true } : { c: p.c, x: p.x, y: p.y, p: false })),
    queen: { ...view.queen },
    turn: view.turn,
    phase: view.phase,
    shotNo: view.shotNo,
    lastShot: null,
    boardWinner: null,
    deadline: 0,
  };
}

// Feature vector of the outcome `after` of a shot by `me` from `before`.
export function features(before, after, me) {
  const seat = before.players.indexOf(me);
  const mine = seat === 0 ? 'w' : 'b', theirs = seat === 0 ? 'b' : 'w';
  const cnt = (s, c) => s.pieces.filter((p) => p.c === c && p.p).length;
  const f = {};
  f.own = cnt(after, mine) - cnt(before, mine);
  f.opp = cnt(after, theirs) - cnt(before, theirs);
  // A piece sent back to the centre (the last one, queen still uncovered) costs like a foul.
  const wasted = !!after.lastShot && (after.lastShot.events || []).some((e) => e.type === 'returned' && e.why === 'last-before-queen');
  f.foul = (after.lastShot && after.lastShot.foul) || wasted ? 1 : 0;
  f.cover = after.queen.status === 'covered' && after.queen.by === me && !(before.queen.status === 'covered') ? 1 : 0;
  f.pending = after.queen.status === 'pending' && after.queen.by === me ? 1 : 0;
  const won = after.boardWinner === me || after.winner === me;
  const lost = (after.boardWinner && after.boardWinner !== me) || (after.winner && after.winner !== me);
  // A turn kept only because the last piece came straight back is no gain: repeating that shot
  // would loop forever, so it does not count as keeping the turn.
  f.keep = after.turn === me && !wasted ? 1 : 0;
  let lo = 0, lt = 0, bl = 0;
  for (const p of after.pieces) {
    if (p.p) continue;
    if (p.c === mine) {
      lo += nearPocket(p);
      // own pieces stuck near your own baseline are awkward to play
      const [, v] = toBoard(seat, p.x, p.y);
      if (v > 0.78) bl += 1;
    } else if (p.c === theirs) lt += nearPocket(p);
  }
  f.leaveOwn = lo; f.leaveOpp = lt; f.blockOwn = bl;
  return { f, won, lost };
}

export function scoreOutcome(fv, w) {
  if (fv.won) return 1e6;
  if (fv.lost) return -1e6;
  let s = 0;
  for (const k of FEATURES) s += (w[k] || 0) * fv.f[k];
  return s;
}

// Candidate shots in the shooter's frame: { x, angle, power, h } (h = heuristic priority).
export function candidates(state, me, lvl, rng) {
  const seat = state.players.indexOf(me);
  const mine = seat === 0 ? 'w' : 'b';
  const out = [];
  const spots = [];
  for (let k = 0; k < lvl.spots; k++) spots.push(lvl.spots === 1 ? 0.5 : k / (lvl.spots - 1));
  // pieces and pockets in the shooter's frame
  const local = (x, y) => toBoard(seat, x, y);
  const targets = [];
  state.pieces.forEach((p, i) => {
    if (p.p) return;
    if (p.c === mine || (p.c === 'q' && state.queen.status === 'board')) targets.push({ i, x: p.x, y: p.y, q: p.c === 'q' });
  });
  // With two or fewer pieces of your own left the queen has to go first: look at it first.
  const ownLeft = state.pieces.filter((p) => p.c === mine && !p.p).length;
  const queenBoost = ownLeft <= 2 ? 4 : 1.3;
  const bigR = COIN_R + STRIKER_R;
  for (const t of targets) {
    const [px, py] = local(t.x, t.y);
    for (const pk of POCKETS) {
      const [kx, ky] = local(pk[0], pk[1]);
      let ux = kx - px, uy = ky - py;
      const dp = Math.hypot(ux, uy);
      ux /= dp; uy /= dp;
      const gx = px - ux * bigR, gy = py - uy * bigR;
      // striker spots: the fixed grid plus the straight-line spot
      const sp = spots.slice();
      if (Math.abs(uy) > 1e-6) {
        const tt = (gx + (BASE_Y - gy) * ux / uy - BASE_MIN) / (BASE_MAX - BASE_MIN);
        if (tt >= 0 && tt <= 1) sp.push(tt);
      }
      for (const t0 of sp) {
        const tq = Math.round(t0 * 1000) / 1000;
        const sx = BASE_MIN + (BASE_MAX - BASE_MIN) * tq, sy = BASE_Y;
        let dx = gx - sx, dy = gy - sy;
        const ds = Math.hypot(dx, dy);
        if (ds < 1e-6) continue;
        dx /= ds; dy /= ds;
        const ang = Math.atan2(-dy, dx) * 180 / Math.PI;
        if (ang < 0 || ang > 180) continue;
        const cut = dx * ux + dy * uy;
        if (cut < 0.35) continue;
        if (!strikerFits(state.pieces, seat, tq)) continue;
        // power: the piece must reach the pocket, the striker must reach the piece
        const vc = Math.sqrt(2 * DECEL * (dp + 0.03));
        const share = (1 + E_DISC) * M_STRIKER / (M_STRIKER + M_COIN) * cut;
        const vs = vc / share;
        const v0 = Math.sqrt(vs * vs + 2 * DECEL * ds);
        const base = v0 / VMAX;
        const h = cut * cut / (0.3 + ds + dp) * (t.q ? queenBoost : 1);
        for (const mul of [1.15, 1.6]) {
          const power = clamp(Math.round(base * mul * 100) / 100, 0.08, 1);
          out.push({ x: tq, angle: Math.round(ang * 10) / 10, power, h: h * (mul === 1.15 ? 1 : 0.9) });
        }
      }
    }
  }
  out.sort((a, b) => b.h - a.h);
  const picked = out.slice(0, lvl.cands);
  // a few spread shots so there is always something to choose from (also the break)
  const nSpread = Math.max(3, Math.round(lvl.cands / 8));
  for (let k = 0; k < nSpread; k++) {
    const x = Math.round((0.2 + 0.6 * r01(rng)) * 1000) / 1000;
    if (!strikerFits(state.pieces, seat, x)) continue;
    picked.push({ x, angle: Math.round((70 + 40 * r01(rng)) * 10) / 10, power: Math.round((0.55 + 0.45 * r01(rng)) * 100) / 100, h: 0 });
  }
  if (state.shotNo === 0 && strikerFits(state.pieces, seat, 0.5)) picked.push({ x: 0.5, angle: 90, power: 1, h: 0 });
  return picked;
}

// Is there a shot from `state` that pockets one of `me`'s pieces and so covers the queen?
function canCover(state, me) {
  for (const c of candidates(state, me, LEVELS.hard, () => 0.5)) {
    if (c.h === 0) continue; // spread shots
    let after;
    try { after = resolveShot(state, me, { type: 'shoot', x: c.x, angle: c.angle, power: c.power }); } catch { continue; }
    if ((after.queen.status === 'covered' && after.queen.by === me) || after.boardWinner === me || after.winner === me) return true;
  }
  return false;
}

// Choose the best shot for `me`. Returns { move, value, evaluated }.
export function chooseShot(state, me, difficulty = 'hard', rng = Math.random, weights = null) {
  const lvl = LEVELS[difficulty] || LEVELS.medium;
  const w = weights || POLICY.weights || DEFAULT_WEIGHTS;
  const cands = candidates(state, me, lvl, rng);
  let best = null, bestV = -Infinity;
  const clock = typeof performance !== 'undefined' ? () => performance.now() : () => Date.now();
  const t0 = clock();
  const scored = [];
  for (const c of cands) {
    // Hard time guard so a slow phone never stalls: keep the best shot found so far.
    if (scored.length && clock() - t0 > TIME_BUDGET_MS) break;
    const mv = { type: 'shoot', x: c.x, angle: c.angle, power: c.power };
    let after;
    try { after = resolveShot(state, me, mv); } catch { continue; }
    const fv = features(state, after, me);
    scored.push({ mv, after, fv, v: scoreOutcome(fv, w) });
  }
  // Hard looks one shot ahead before pocketing the queen: with no cover shot in sight the queen
  // would just come back and the turn would end, so that pocket is worth nothing.
  let looks = 0;
  for (;;) {
    let top = null;
    for (const e of scored) if (!top || e.v > top.v) top = e;
    if (!top) break;
    if (lvl.coverLook && top.fv.f.pending && !top.checked) {
      top.checked = true;
      if (looks++ < lvl.coverLook && canCover(top.after, me)) { best = top.mv; bestV = top.v; break; }
      top.fv.f.pending = 0; top.fv.f.keep = 0;
      top.v = scoreOutcome(top.fv, w);
      continue;
    }
    best = top.mv; bestV = top.v;
    break;
  }
  if (!best) {
    let x = 0.5;
    for (let k = 0; k <= 1000; k += 10) if (strikerFits(state.pieces, state.players.indexOf(me), k / 1000)) { x = k / 1000; break; }
    best = { type: 'shoot', x, angle: 90, power: 0.6 };
  }
  // Deliberate imprecision on easier levels.
  let move = best;
  if (lvl.noiseDeg > 0) {
    const g = () => (r01(rng) + r01(rng) + r01(rng) - 1.5) / 1.5; // roughly in [-1, 1]
    const wild = r01(rng) < lvl.mistake ? 3 : 1;
    move = {
      type: 'shoot',
      x: best.x,
      angle: Math.round(clamp(best.angle + g() * lvl.noiseDeg * wild, 0, 180) * 10) / 10,
      power: Math.round(clamp(best.power * (1 + g() * lvl.noisePow * wild), 0.05, 1) * 100) / 100,
    };
  }
  return { move, value: bestV, evaluated: cands.length };
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  const state = stateFromView(view);
  const { move, value } = chooseShot(state, botId, difficulty, rng);
  // Lining up a shot: about a second, longer when no clean pot was found or the queen is in play.
  const hard = !(value >= 0.8) ? 350 : 0;
  const queen = state.queen.status !== 'covered' && state.pieces.some((p) => p.c === 'q' && !p.p) ? 150 : 0;
  const thinkMs = 900 + hard + queen + Math.round(r01(rng) * 600);
  return { move, thinkMs };
}
