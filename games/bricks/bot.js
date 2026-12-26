// Brick Breaker bots: a controller that plays the same simulation the players run (games/arcade/
// bot.js paces it and makes verified checkpoints).
//
// It predicts where the most urgent ball reaches the paddle line by tracing it off the walls and
// bricks, and moves there. The hard level also picks where on the paddle to take the ball so that
// it leaves towards bricks (preferring the upper rows, to get behind the wall) and collects falling
// power-ups when the balls leave time for it. Easy and medium react later and aim worse: their
// error is drawn from a hash of (bot, paddle hit), so a bot needs no memory. The hard level's
// weights come from tools/train-bricks.mjs (policy.json).
import { hash32, clamp } from '../arcade/core.js';
import { makeArcadeBot } from '../arcade/bot.js';
import DEF, {
  W, BW, BH, GTOP, BR, PY, ROWS, COLS, STEEL, DROP_V, KINDS, paddleDir, halfWidth, ballSpeed,
} from './sim.js';
import POLICY from './policy.json' with { type: 'json' };

export { POLICY };
export const DEFAULT_POLICY = { maxU: 0.8, high: 0.6, tough: 0.2, drops: 1.0, spare: 12 };

export const SKILL = {
  easy: { seeY: 340, err: 62, aim: false, drops: false, wait: 50 },
  medium: { seeY: 230, err: 45, aim: false, drops: false, wait: 35 },
  hard: { seeY: -1e9, err: 0, aim: true, drops: true, wait: 12 },
};

// Follows a point from (x, y) in direction (dx, dy). With toBrick it stops at the first brick and
// returns its index; otherwise it bounces off bricks until the paddle line. Returns { x, d, brick }.
export function trace(sim, x, y, dx, dy, toBrick) {
  const STEP = 5;
  let d = 0;
  for (let i = 0; i < 500; i++) {
    let nx = x + dx * STEP;
    let ny = y + dy * STEP;
    if (nx < BR) { nx = 2 * BR - nx; dx = -dx; }
    else if (nx > W - BR) { nx = 2 * (W - BR) - nx; dx = -dx; }
    if (ny < BR) { ny = 2 * BR - ny; dy = -dy; }
    d += STEP;
    if (dy > 0 && ny >= PY - BR) {
      const k = (PY - BR - y) / (ny - y || 1);
      return { x: x + (nx - x) * k, d, brick: -1 };
    }
    const lead = dy < 0 ? -BR : BR;
    const r = Math.floor((ny + lead - GTOP) / BH);
    const c = Math.floor(nx / BW);
    if (r >= 0 && r < ROWS && c >= 0 && c < COLS && sim.g[r * COLS + c]) {
      if (toBrick) return { x: nx, d, brick: r * COLS + c };
      // Which face: the row we came from tells.
      if (Math.floor((y + lead - GTOP) / BH) !== r) dy = -dy; else dx = -dx;
      continue;
    }
    x = nx;
    y = ny;
  }
  return { x, d, brick: -1 };
}

// Offset (-1..1) to take the ball at so that it flies to the most useful brick.
function aim(sim, land, hw, pol, salt) {
  let best = 0; let bs = -1e9;
  for (let k = -4; k <= 4; k++) {
    const u = (k / 4) * pol.maxU;
    const d = paddleDir(u);
    const hit = trace(sim, land, PY - BR, d.dx, d.dy, true);
    let s = -5;
    if (hit.brick >= 0) {
      const v = sim.g[hit.brick];
      s = v === STEEL ? -2 : 3 + (ROWS - Math.floor(hit.brick / COLS)) * pol.high - (v - 1) * pol.tough - hit.d / 2000;
    }
    s += (hash32(salt, k + 9) % 100) / 1000;
    if (s > bs) { bs = s; best = u; }
  }
  return best;
}

// Where the paddle should go now.
export function choose(sim, skill, pol, key) {
  const hw = halfWidth(sim);
  const v = ballSpeed(sim);
  let ball = null; let soon = 1e9; let land = 0;
  for (const b of sim.b) {
    if (b.st) continue;
    if (b.dy > 0 ? b.y < skill.seeY : skill.seeY > 0) continue;
    const t = trace(sim, b.x, b.y, b.dx, b.dy, false);
    // A ball already below the paddle top is lost.
    if (b.y > PY) continue;
    if (t.d / v < soon) { soon = t.d / v; land = t.x; ball = b; }
  }
  if (skill.drops) {
    let drop = null;
    for (const d of sim.dr) {
      const left = (PY - d.y) / DROP_V;
      if (left < 0) continue;
      const travel = Math.abs(d.x - sim.px) / 12;
      const back = ball ? Math.abs(d.x - land) / 12 : 0;
      const need = KINDS[d.k] === 'life' ? 0 : pol.spare;
      // Catch it on the way if the ball leaves time to get there and back.
      if (travel < left && (!ball || left + back + need * pol.drops < soon)) {
        if (left < 45 && (!drop || d.y > drop.y)) drop = d;
      }
    }
    if (drop) return drop.x;
  }
  if (!ball) return null;
  const roll = hash32(key, sim.hits * 31 + sim.lv * 997 + sim.lives);
  const err = skill.err ? ((roll % 2001) / 1000 - 1) * skill.err : 0;
  const u = skill.aim && ball.dy > 0 ? aim(sim, land, hw, pol, hash32(key, sim.hits)) : 0;
  return clamp(land - u * (hw + BR) + err, hw, W - hw);
}

export function makeController({ seed, key, difficulty, policy }) {
  const skill = SKILL[difficulty] || SKILL.medium;
  const pol = { ...DEFAULT_POLICY, ...(policy || POLICY || {}) };
  const salt = (key ^ seed) >>> 0;
  return {
    act(sim) {
      const out = [];
      let x = choose(sim, skill, pol, salt);
      const held = sim.b.find((b) => b.st);
      if (held) {
        if (held.a >= skill.wait) out.push(['S', 0]);
        // Stand somewhere new for each launch.
        if (x === null) x = 60 + (hash32(salt, sim.lv * 41 + sim.lives * 7 + sim.hits) % 241);
      }
      if (x !== null) {
        const n = Math.round(x);
        if (Math.abs(n - sim.tx) >= 2) out.push(['X', n]);
      }
      if (sim.las > 0 && sim.cd <= 1) out.push(['K', 0]);
      return out;
    },
  };
}

export const { botMove } = makeArcadeBot(DEF, makeController, POLICY);
