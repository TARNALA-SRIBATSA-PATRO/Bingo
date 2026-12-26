// Air Hockey bots.
//
// Live play (on one device): aiTarget() moves the bot's mallet every physics step. It reads the
// puck only every few steps (its reaction time), predicts where the puck crosses its defence line
// (folding in rail bounces), defends when the puck comes fast, and otherwise gets behind the puck
// and drives it at the far goal. Speed, reaction and aim error set the level; the hard level's
// shape (defence depth, when to attack, how hard to strike) was tuned by self-play
// (tools/train-airhockey.mjs, cross-entropy method) and lives in policy.json.
//
// Shootout (rooms): botMove() picks a shot or a keeper spot from mixed strategies that
// tools/train-airhockey.mjs found by regret-matching self-play over the real kick physics, so the
// bot cannot be read by always going the same way. It sees only its own view: never the other
// side's hidden pick.

import { H, W, PR, MR, MALLET_MAX, crossX, KEEP_MIN, KEEP_MAX, SPOT_Y } from './physics.js';
import POLICY from './policy.json' with { type: 'json' };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r01 = (rng) => clamp(Number(rng()) || 0, 0, 0.999999);

export const DEFAULT_SHAPE = { defY: 0.2, attackV: 0.9, strike: 0.55, lead: 0.06 };
export const LEVELS = {
  // speed: share of the fastest mallet; react: physics steps (240 a second) between looks at the
  // puck; wait: steps after a serve before it goes for a puck that is standing still
  easy: { speed: 0.2, react: 56, err: 0.13, wait: 300 },
  medium: { speed: 0.3, react: 38, err: 0.08, wait: 220 },
  hard: { speed: 0.5, react: 18, err: 0.03, wait: 120 },
};
export function shapeFor(level) {
  const learned = (POLICY.live && POLICY.live.shape) || DEFAULT_SHAPE;
  return level === 'hard' ? { ...DEFAULT_SHAPE, ...learned } : DEFAULT_SHAPE;
}

// Small deterministic generator kept in the bot's memory (so a live match replays the same way).
function lcg(mem) {
  mem.seed = (Math.imul(mem.seed || 1, 1664525) + 1013904223) >>> 0;
  return mem.seed / 4294967296;
}

// Where the bot (seat) wants its mallet this step, in table coordinates.
// mem: an object kept between calls ({} to start). Returns [x, y] and the speed limit.
export function aiTarget(world, seat, level = 'medium', mem = {}, shape = null) {
  const lvl = LEVELS[level] || LEVELS.medium;
  const sh = shape || shapeFor(level);
  // everything below in the bot's own frame: its goal at y = H, its half y > H / 2
  const fy = (y) => (seat === 0 ? y : H - y);
  const fv = (v) => (seat === 0 ? v : -v);
  mem.tick = (mem.tick || 0) + 1;
  if (!mem.seen || mem.tick % lvl.react === 0) {
    const p = world.puck;
    mem.seen = { x: p.x, y: fy(p.y), vx: p.vx, vy: fv(p.vy) };
    mem.err = (lcg(mem) - 0.5) * 2 * lvl.err;
  }
  const p = mem.seen;
  const m = world.m[seat];
  const me = { x: m.x, y: fy(m.y) };
  const defLine = H - sh.defY;
  let tx = 0.5, ty = defLine;
  if (mem.tick < lvl.wait && Math.abs(p.vx) + Math.abs(p.vy) < 0.05) {
    // a fresh serve: give the other side a moment before going for it
    ty = defLine;
  } else if (p.y < H / 2) {
    // puck in the far half: wait on the defence line, shading towards where it would come
    if (p.vy > 0.05) { const c = crossX(p.x, p.y, p.vx, p.vy, defLine); tx = c ? c.x : 0.5; } else tx = 0.5 + (p.x - 0.5) * 0.4;
    ty = defLine;
  } else if (p.vy > sh.attackV && p.y < defLine) {
    // coming fast at our goal: get on its line
    const c = crossX(p.x, p.y, p.vx, p.vy, defLine);
    tx = c ? c.x : p.x; ty = defLine;
  } else if (me.y > p.y + PR * 0.5) {
    // behind the puck: strike through it towards the far goal
    const gx = 0.5 + (lcg(mem) - 0.5) * 0.2, gy = -0.2;
    const px = p.x + p.vx * sh.lead, py = p.y + p.vy * sh.lead;
    let dx = gx - px, dy = gy - py;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    tx = px + dx * (PR + MR) * (1 - sh.strike * 2);
    ty = py + dy * (PR + MR) * (1 - sh.strike * 2);
  } else {
    // in front of the puck: go round it, back towards our goal
    const side = p.x > 0.5 ? -1 : 1;
    tx = p.x + side * (PR + MR) * 1.2;
    ty = p.y + (PR + MR) * 1.3;
  }
  tx = clamp(tx + mem.err, MR, W - MR);
  return { target: [tx, fy(ty)], speed: MALLET_MAX * lvl.speed };
}

// ---- shootout ---------------------------------------------------------------------------------
const SHOOT = POLICY.shootout && POLICY.shootout.shots ? POLICY.shootout : null;
// Fallback mixes if no policy: corners mostly, keeper centred with some guessing.
const DEFAULT_SHOTS = [
  { x: 0.5, tx: 0.36, p: 0.3 }, { x: 0.5, tx: 0.64, p: 0.3 }, { x: 0.3, tx: 0.62, p: 0.2 }, { x: 0.7, tx: 0.38, p: 0.2 },
];
const DEFAULT_GUARDS = [{ x: 0.5, p: 0.4 }, { x: 0.41, p: 0.3 }, { x: 0.59, p: 0.3 }];
const NOISE = { easy: 3.2, medium: 1.4, hard: 0.5 };

function sample(list, rng) {
  let u = r01(rng) * list.reduce((a, b) => a + b.p, 0);
  for (const it of list) { u -= it.p; if (u <= 0) return it; }
  return list[list.length - 1];
}
export function aimAngle(x, tx, ty = 0) {
  let a = Math.atan2(ty - SPOT_Y, tx - x) * 180 / Math.PI;
  if (a < 0) a += 360;
  return a;
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.mode !== 'shootout' || view.phase !== 'pick' || !view.cur) return { move: null, thinkMs: 800 };
  const c = view.cur;
  const thinkMs = 900 + Math.round(r01(rng) * 1400);
  const g = () => (r01(rng) + r01(rng) + r01(rng) - 1.5) / 1.5;
  if (c.shooter === botId && !c.shotIn) {
    const pick = difficulty === 'easy' ? { x: 0.3 + r01(rng) * 0.4, tx: 0.36 + r01(rng) * 0.28 } : sample((SHOOT && SHOOT.shots) || DEFAULT_SHOTS, rng);
    const angle = clamp(aimAngle(pick.x, pick.tx) + g() * NOISE[difficulty in NOISE ? difficulty : 'medium'], 191, 349);
    const power = clamp((difficulty === 'easy' ? 0.6 : 0.85) + g() * 0.1, 0.2, 1);
    return { move: { type: 'shoot', x: Math.round(pick.x * 1000) / 1000, angle: Math.round(angle * 100) / 100, power: Math.round(power * 1000) / 1000 }, thinkMs };
  }
  if (c.keeper === botId && !c.guardIn) {
    const gx = difficulty === 'easy' ? 0.36 + r01(rng) * 0.28 : sample((SHOOT && SHOOT.guards) || DEFAULT_GUARDS, rng).x;
    return { move: { type: 'guard', x: Math.round(clamp(gx, KEEP_MIN, KEEP_MAX) * 1000) / 1000 }, thinkMs };
  }
  return { move: null, thinkMs: 800 };
}
