// Pool bot. It sees exactly the public view (nothing is hidden in pool), lists candidate shots
// (ghost-ball aims at every pocket for each ball it may play, with a few powers and spins, plus
// safe contact shots), runs each one through the real physics and rules, and scores the outcome
// with a small linear value function whose weights were tuned by self-play
// (tools/train-pool.mjs, cross-entropy method). Hard plays the best of many simulated shots;
// easier levels look at fewer candidates and add aim and power noise to the shot they play.

import { resolveShot, groupOf, SOLIDS, STRIPES } from './index.js';
import { R, W, H, POCKETS, DECEL, VMAX, E_BALL, HEAD_X, placementOk } from './physics.js';
import POLICY from './policy.json' with { type: 'json' };

export const FEATURES = ['own', 'opp', 'keep', 'foul', 'next', 'oppNext'];
export const DEFAULT_WEIGHTS = { own: 1, opp: -0.4, keep: 1.2, foul: -1.5, next: 1, oppNext: -0.8 };
export const TIME_BUDGET_MS = 55;

export const LEVELS = {
  easy: { cands: 6, spins: [0], powers: [1.3], noiseDeg: 2.2, noisePow: 0.18, mistake: 0.2, breaks: 1 },
  medium: { cands: 22, spins: [0], powers: [1.15, 1.6, 2.2], noiseDeg: 0.35, noisePow: 0.04, mistake: 0.04, breaks: 3 },
  hard: { cands: 48, spins: [0, -0.6, 0.6], powers: [1.15, 1.6, 2.3], noiseDeg: 0, noisePow: 0, mistake: 0, breaks: 5 },
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r01 = (rng) => clamp(Number(rng()) || 0, 0, 0.999999);
const deg = (dx, dy) => { let a = Math.atan2(dy, dx) * 180 / Math.PI; if (a < 0) a += 360; return Math.round(a * 100) / 100; };

// Where to send a ball for each pocket: just inside the mouth.
export const AIM = POCKETS.map(([px, py], k) => {
  const mid = k === 1 || k === 4;
  if (mid) return [px, py < 0.5 ? 0.018 : H - 0.018];
  return [px < 1 ? 0.022 : W - 0.022, py < 0.5 ? 0.022 : H - 0.022];
});

// Rebuild a rules state from the view (exact: nothing is hidden).
export function stateFromView(view) {
  return {
    players: view.players.slice(),
    options: { ...view.options },
    wins: { ...view.wins },
    fouls: { ...view.fouls },
    timeoutsInRow: Object.fromEntries(view.players.map((p) => [p, 0])),
    history: [],
    moves: 0,
    winner: null,
    left: null,
    frameNo: view.frameNo,
    balls: view.balls.map((b) => (b.p ? { x: null, y: null, p: true } : { x: b.x, y: b.y, p: false })),
    groups: { ...view.groups },
    turn: view.turn,
    phase: view.phase,
    breakShot: view.breakShot,
    ballInHand: view.ballInHand,
    kitchen: view.kitchen,
    shotNo: view.shotNo,
    lastShot: null,
    frameWinner: null,
    deadline: 0,
  };
}

// Balls this player may aim at right now.
export function targetsFor(state, id) {
  const g = state.groups[id];
  const b = state.balls;
  if (g) {
    const mine = (g === 'solid' ? SOLIDS : STRIPES).filter((n) => !b[n].p);
    return mine.length ? mine : (b[8].p ? [] : [8]);
  }
  const out = [];
  for (let n = 1; n <= 15; n++) if (n !== 8 && !b[n].p) out.push(n);
  return out;
}

// Is the straight path of a ball from (ax, ay) to (bx, by) clear of every ball not in skip?
export function pathClear(balls, ax, ay, bx, by, skip) {
  const dx = bx - ax, dy = by - ay;
  const L2 = dx * dx + dy * dy;
  if (L2 === 0) return true;
  const min = 2 * R - 0.002;
  for (let i = 0; i < balls.length; i++) {
    if (skip.includes(i)) continue;
    const o = balls[i];
    if (!o || o.p) continue;
    let t = ((o.x - ax) * dx + (o.y - ay) * dy) / L2;
    t = clamp(t, 0, 1);
    const cx = ax + dx * t - o.x, cy = ay + dy * t - o.y;
    if (cx * cx + cy * cy < min * min) return false;
  }
  return true;
}

// One ghost-ball line: from cue (cx, cy) to pot ball n in pocket k. null if not playable.
function line(balls, cx, cy, n, k) {
  const t = balls[n];
  const [px, py] = AIM[k];
  let ux = px - t.x, uy = py - t.y;
  const dp = Math.hypot(ux, uy);
  if (dp < 1e-6) return null;
  ux /= dp; uy /= dp;
  // middle pockets only take balls arriving fairly square to the cushion
  if ((k === 1 || k === 4) && Math.abs(uy) < 0.5) return null;
  const gx = t.x - ux * 2 * R, gy = t.y - uy * 2 * R;
  const vx = gx - cx, vy = gy - cy;
  const ds = Math.hypot(vx, vy);
  if (ds < 1e-6) return null;
  const cut = (vx * ux + vy * uy) / ds;
  if (cut < 0.25) return null;
  return { n, k, gx, gy, ux, uy, dp, ds, cut, angle: deg(vx, vy), h: cut * cut / (0.35 + ds + dp) };
}

function power(l, mul) {
  const vo = Math.sqrt(2 * DECEL * (l.dp + 0.06));
  const vc = vo / (l.cut * (1 + E_BALL) / 2);
  const v0 = Math.sqrt(vc * vc + 2 * DECEL * l.ds);
  return clamp(Math.round((v0 / VMAX) * mul * 1000) / 1000, 0.05, 1);
}

// How easy is the best pot for this player from the cue ball where it lies (0 if none, geometry only).
export function ease(state, id) {
  const b = state.balls;
  if (state.ballInHand) return 0.9;
  const cue = b[0];
  if (!cue || cue.p) return 0;
  let best = 0;
  for (const n of targetsFor(state, id)) {
    for (let k = 0; k < 6; k++) {
      const l = line(b, cue.x, cue.y, n, k);
      if (!l || l.h <= best) continue;
      if (!pathClear(b, b[n].x, b[n].y, AIM[k][0], AIM[k][1], [0, n])) continue;
      if (!pathClear(b, cue.x, cue.y, l.gx, l.gy, [0, n])) continue;
      best = l.h;
    }
  }
  return best;
}

// Where to put the cue ball (ball in hand) for a pot of ball n in pocket k.
function placeFor(state, n, k) {
  const b = state.balls;
  const t = b[n];
  const [px, py] = AIM[k];
  let ux = px - t.x, uy = py - t.y;
  const dp = Math.hypot(ux, uy);
  ux /= dp; uy /= dp;
  const gx = t.x - ux * 2 * R, gy = t.y - uy * 2 * R;
  for (const d of [0.22, 0.14, 0.32, 0.45]) {
    for (const turn of [0, 0.25, -0.25]) {
      const c = Math.cos(turn), s = Math.sin(turn);
      const dx = ux * c - uy * s, dy = ux * s + uy * c;
      const x = Math.round((gx - dx * d) * 10000) / 10000, y = Math.round((gy - dy * d) * 10000) / 10000;
      if (!placementOk(b, x, y, state.kitchen)) continue;
      if (!pathClear(b, x, y, gx, gy, [0, n])) continue;
      return [x, y];
    }
  }
  return null;
}

function anySpot(state, rng) {
  for (let k = 0; k < 60; k++) {
    const x = Math.round((R + r01(rng) * ((state.kitchen ? HEAD_X : W) - 2 * R)) * 10000) / 10000;
    const y = Math.round((R + r01(rng) * (H - 2 * R)) * 10000) / 10000;
    if (placementOk(state.balls, x, y, state.kitchen)) return [x, y];
  }
  for (let x = R + 0.01; x < W - R; x += 0.05) for (let y = R + 0.01; y < H - R; y += 0.05) {
    const p = [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000];
    if (placementOk(state.balls, p[0], p[1], state.kitchen)) return p;
  }
  return [0.3, 0.5];
}

// Candidate moves { type, angle, power, spin, cue?, call?, h }.
export function candidates(state, me, lvl, rng) {
  const b = state.balls;
  const out = [];
  const eight = state.groups[me] && targetsFor(state, me)[0] === 8;
  const extra = (k) => (eight ? { call: k } : {});
  if (state.breakShot) {
    for (let i = 0; i < Math.max(1, lvl.breaks); i++) {
      const cy = Math.round((0.5 + (i === 0 ? 0 : (r01(rng) - 0.5) * 0.3)) * 10000) / 10000;
      let cue = [0.42, cy];
      if (!placementOk(b, cue[0], cue[1], true)) cue = anySpot(state, rng);
      const a = deg(1.5 - cue[0], 0.5 - cue[1]);
      out.push({ type: 'shoot', angle: a, power: 1, spin: 0, cue, h: 1 });
    }
    return out;
  }
  const lines = [];
  for (const n of targetsFor(state, me)) {
    for (let k = 0; k < 6; k++) {
      if (!pathClear(b, b[n].x, b[n].y, AIM[k][0], AIM[k][1], [0, n])) continue;
      let cue = null, cx = b[0].x, cy = b[0].y;
      if (state.ballInHand) { cue = placeFor(state, n, k); if (!cue) continue; [cx, cy] = cue; }
      const l = line(b, cx, cy, n, k);
      if (!l) continue;
      if (!pathClear(b, cx, cy, l.gx, l.gy, [0, n])) continue;
      lines.push({ ...l, cue });
    }
  }
  lines.sort((a, c) => c.h - a.h);
  for (const l of lines) {
    for (const mul of lvl.powers) {
      for (const spin of lvl.spins) {
        const mv = { type: 'shoot', angle: l.angle, power: power(l, mul), spin, h: l.h, ...extra(l.k) };
        if (l.cue) mv.cue = l.cue;
        out.push(mv);
      }
    }
  }
  const picked = out.slice(0, lvl.cands);
  // Safe contact shots straight at each ball we may hit, so there is always something legal.
  let cue = null, cx = b[0].x, cy = b[0].y;
  if (state.ballInHand) { cue = anySpot(state, rng); [cx, cy] = cue; }
  const tg = targetsFor(state, me);
  for (const n of tg.slice(0, 4)) {
    const a = deg(b[n].x - cx, b[n].y - cy);
    for (const p of [0.32, 0.55]) {
      const mv = { type: 'shoot', angle: a, power: p, spin: 0, h: 0, ...extra(r01(rng) * 6 | 0) };
      if (cue) mv.cue = cue;
      picked.push(mv);
    }
  }
  if (!picked.length) {
    const mv = { type: 'shoot', angle: Math.round(r01(rng) * 36000) / 100, power: 0.5, spin: 0, h: 0, ...extra(0) };
    if (state.ballInHand) mv.cue = anySpot(state, rng);
    picked.push(mv);
  }
  return picked;
}

const potCount = (s, g) => (g ? (g === 'solid' ? SOLIDS : STRIPES).filter((n) => s.balls[n].p).length : 0);

export function features(before, after, me) {
  const opp = before.players.find((p) => p !== me);
  const won = after.winner === me || after.frameWinner === me;
  const lost = (after.winner && after.winner !== me) || (after.frameWinner && after.frameWinner !== me);
  const gMe = after.groups[me], gOpp = after.groups[opp];
  const f = {
    own: potCount(after, gMe) - potCount(before, gMe),
    opp: potCount(after, gOpp) - potCount(before, gOpp),
    keep: after.turn === me ? 1 : 0,
    foul: after.lastShot && after.lastShot.foul ? 1 : 0,
    next: 0,
    oppNext: 0,
  };
  if (!gMe) {
    // open table: count any ball but the 8 as progress
    const any = (s) => s.balls.filter((x, n) => n > 0 && n !== 8 && x.p).length;
    f.own = any(after) - any(before);
  }
  if (!won && !lost && after.phase === 'play') {
    if (after.turn === me) f.next = ease(after, me);
    else f.oppNext = ease(after, opp);
  }
  return { f, won, lost };
}

export function scoreOutcome(fv, w) {
  if (fv.won) return 1e6;
  if (fv.lost) return -1e6;
  let s = 0;
  for (const k of FEATURES) s += (w[k] || 0) * fv.f[k];
  return s;
}

export function chooseShot(state, me, difficulty = 'hard', rng = Math.random, weights = null) {
  const lvl = LEVELS[difficulty] || LEVELS.medium;
  const w = weights || POLICY.weights || DEFAULT_WEIGHTS;
  const cands = candidates(state, me, lvl, rng);
  const clock = typeof performance !== 'undefined' ? () => performance.now() : () => Date.now();
  const t0 = clock();
  let best = null, bestV = -Infinity, n = 0;
  for (const c of cands) {
    if (best && clock() - t0 > TIME_BUDGET_MS) break;
    const { h, ...mv } = c;
    let after;
    try { after = resolveShot(state, me, mv); } catch { continue; }
    n++;
    const v = scoreOutcome(features(state, after, me), w) + h * 0.01;
    if (v > bestV) { bestV = v; best = mv; }
  }
  if (!best) {
    const { h, ...mv } = cands[0];
    best = mv;
  }
  let move = best;
  if (lvl.noiseDeg > 0 && !state.breakShot) {
    const g = () => (r01(rng) + r01(rng) + r01(rng) - 1.5) / 1.5;
    const wild = r01(rng) < lvl.mistake ? 3 : 1;
    move = { ...best, angle: Math.round((((best.angle + g() * lvl.noiseDeg * wild) % 360) + 360) % 360 * 100) / 100, power: Math.round(clamp(best.power * (1 + g() * lvl.noisePow * wild), 0.05, 1) * 1000) / 1000 };
  }
  return { move, value: bestV, evaluated: n };
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  const state = stateFromView(view);
  const { move } = chooseShot(state, botId, difficulty, rng);
  return { move, thinkMs: 1100 + Math.round(r01(rng) * 1200) };
}

export { groupOf };
