// Air Hockey physics, shared by the live game (run on one device, in the board), the shootout
// rules (run by the server) and the bots. Deterministic: fixed 240 Hz steps, only + - * / and sqrt
// in the loop, directions from a fixed polynomial.
//
// Table: x in [0, 1], y in [0, 1.6], y down. Seat 0 plays from the bottom and defends the goal at
// y = 1.6; seat 1 plays from the top and defends the goal at y = 0. Each goal mouth is GOAL wide,
// centred on x = 0.5.

export const W = 1;
export const H = 1.6;
export const GOAL = 0.34;
export const PR = 0.04; // puck radius
export const MR = 0.066; // mallet radius
export const DT = 1 / 240;
export const PUCK_MAX = 6; // table widths per second (0.025 per step: well under a puck radius)
export const MALLET_MAX = 5; // how fast a mallet can be moved
export const AIR_DECEL = 0.1; // the air cushion: very little friction
export const E_WALL = 0.9;
export const E_MALLET = 0.85;
export const G0 = 0.5 - GOAL / 2, G1 = 0.5 + GOAL / 2;

const PI = 3.141592653589793;
function sinSmall(x) {
  const x2 = x * x;
  return x * (1 - x2 / 6 * (1 - x2 / 20 * (1 - x2 / 42 * (1 - x2 / 72 * (1 - x2 / 110 * (1 - x2 / 156))))));
}
function cosSmall(x) {
  const x2 = x * x;
  return 1 - x2 / 2 * (1 - x2 / 12 * (1 - x2 / 30 * (1 - x2 / 56 * (1 - x2 / 90 * (1 - x2 / 132)))));
}
const r9 = (v) => Math.round(v * 1e9) / 1e9;
export const r6 = (v) => Math.round(v * 1e6) / 1e6;
export function dirFromDeg(deg) {
  let d = deg % 360;
  if (d < 0) d += 360;
  const q = Math.round(d / 90);
  const rest = (d - q * 90) * PI / 180;
  const s = sinSmall(rest), c = cosSmall(rest);
  let cs, sn;
  switch (q % 4) {
    case 0: cs = c; sn = s; break;
    case 1: cs = -s; sn = c; break;
    case 2: cs = -c; sn = -s; break;
    default: cs = s; sn = -c; break;
  }
  return [r9(cs) + 0, r9(sn) + 0];
}

// Where a mallet of this seat may be (its own half, inside the rails).
export function malletBounds(seat) {
  return seat === 0 ? { x0: MR, x1: W - MR, y0: H / 2 + MR, y1: H - MR } : { x0: MR, x1: W - MR, y0: MR, y1: H / 2 - MR };
}
export function clampMallet(seat, x, y) {
  const b = malletBounds(seat);
  return [x < b.x0 ? b.x0 : x > b.x1 ? b.x1 : x, y < b.y0 ? b.y0 : y > b.y1 ? b.y1 : y];
}

export function newWorld(serveSeat = 0) {
  return {
    puck: { x: 0.5, y: serveSeat === 0 ? H * 0.68 : H * 0.32, vx: 0, vy: 0 },
    m: [{ x: 0.5, y: H - 0.16, vx: 0, vy: 0 }, { x: 0.5, y: 0.16, vx: 0, vy: 0 }],
    t: 0,
  };
}

// Puck against the rails and the goal mouths. Returns -1, or the seat that conceded (0 or 1).
function rails(p, ev) {
  if (p.x < PR) { p.x = PR; if (p.vx < 0) { p.vx = -p.vx * E_WALL; ev.wall++; } }
  else if (p.x > W - PR) { p.x = W - PR; if (p.vx > 0) { p.vx = -p.vx * E_WALL; ev.wall++; } }
  const inMouth = p.x > G0 && p.x < G1;
  if (p.y < PR) {
    if (inMouth) { if (p.y < -PR) return 1; }
    else { p.y = PR; if (p.vy < 0) { p.vy = -p.vy * E_WALL; ev.wall++; } }
  } else if (p.y > H - PR) {
    if (inMouth) { if (p.y > H + PR) return 0; }
    else { p.y = H - PR; if (p.vy > 0) { p.vy = -p.vy * E_WALL; ev.wall++; } }
  }
  // goal posts: the mouth corners are round, hard points
  for (const gy of [0, H]) {
    for (const gx of [G0, G1]) {
      const dx = p.x - gx, dy = p.y - gy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= PR * PR || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d, ny = dy / d;
      p.x = gx + nx * PR; p.y = gy + ny * PR;
      const vn = p.vx * nx + p.vy * ny;
      if (vn < 0) { p.vx -= (1 + E_WALL) * vn * nx; p.vy -= (1 + E_WALL) * vn * ny; ev.wall++; }
    }
  }
  // a puck inside a goal mouth stays inside it (between the side walls of the goal)
  if (p.y < 0 || p.y > H) {
    if (p.x < G0 + PR) { p.x = G0 + PR; if (p.vx < 0) p.vx = -p.vx * E_WALL; }
    else if (p.x > G1 - PR) { p.x = G1 - PR; if (p.vx > 0) p.vx = -p.vx * E_WALL; }
  }
  return -1;
}

function malletHit(p, m, ev, seat) {
  const dx = p.x - m.x, dy = p.y - m.y;
  const rr = PR + MR;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return false;
  let nx, ny, d;
  if (d2 === 0) { nx = 0; ny = seat === 0 ? -1 : 1; d = 0; } else { d = Math.sqrt(d2); nx = dx / d; ny = dy / d; }
  p.x = m.x + nx * rr; p.y = m.y + ny * rr;
  const rvx = p.vx - m.vx, rvy = p.vy - m.vy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    p.vx = rvx - (1 + E_MALLET) * vn * nx + m.vx;
    p.vy = rvy - (1 + E_MALLET) * vn * ny + m.vy;
    ev.hit = seat;
    return true;
  }
  return false;
}

// Advance the world one fixed step. targets: [[x, y] | null, [x, y] | null] where each mallet
// wants to be (null = stay). maxSpeed per seat (defaults to MALLET_MAX). Mutates and returns
// { goal: -1 | seat that conceded, hit: -1 | seat that struck the puck, wall: n }.
export function step(world, targets, maxSpeed = [MALLET_MAX, MALLET_MAX]) {
  const ev = { goal: -1, hit: -1, wall: 0 };
  // mallets move towards their targets, at most maxSpeed
  for (let s = 0; s < 2; s++) {
    const m = world.m[s];
    const t = targets[s];
    if (!t) { m.vx = 0; m.vy = 0; continue; }
    const [tx, ty] = clampMallet(s, t[0], t[1]);
    let dx = tx - m.x, dy = ty - m.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const lim = (maxSpeed[s] ?? MALLET_MAX) * DT;
    if (dist > lim) { dx = dx / dist * lim; dy = dy / dist * lim; }
    m.x += dx; m.y += dy;
    m.vx = dx / DT; m.vy = dy / DT;
  }
  const p = world.puck;
  // air friction
  const sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
  const dv = AIR_DECEL * DT;
  if (sp <= dv) { p.vx = 0; p.vy = 0; } else { const k = (sp - dv) / sp; p.vx *= k; p.vy *= k; }
  p.x += p.vx * DT; p.y += p.vy * DT;
  // a mallet that has the puck pinned against a rail lets it squeeze out sideways instead of through
  malletHit(p, world.m[0], ev, 0);
  malletHit(p, world.m[1], ev, 1);
  const g = rails(p, ev);
  // after the rails, keep the puck out of the mallets (the rails win)
  for (let s = 0; s < 2; s++) {
    const m = world.m[s];
    const dx = p.x - m.x, dy = p.y - m.y, rr = PR + MR;
    if (dx * dx + dy * dy < rr * rr) {
      // push the mallet back instead (it cannot go through the puck into the rail)
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const [cx, cy] = clampMallet(s, p.x - dx / d * rr, p.y - dy / d * rr);
      m.x = cx; m.y = cy;
    }
  }
  const s2 = p.vx * p.vx + p.vy * p.vy;
  if (s2 > PUCK_MAX * PUCK_MAX) { const k = PUCK_MAX / Math.sqrt(s2); p.vx *= k; p.vy *= k; }
  world.t += 1;
  ev.goal = g;
  return ev;
}

// Where a puck at (x, y) moving (vx, vy) crosses the line y = ly, folding in side-rail bounces
// (ignores friction). null if it never gets there.
export function crossX(x, y, vx, vy, ly) {
  if (vy === 0 || (ly - y) / vy < 0) return null;
  const t = (ly - y) / vy;
  let cx = x + vx * t;
  const lo = PR, hi = W - PR, span = hi - lo;
  let u = (cx - lo) % (2 * span);
  if (u < 0) u += 2 * span;
  cx = u <= span ? lo + u : hi - (u - span);
  return { x: cx, t };
}

// ---- shootout: one shot against a goalkeeper ---------------------------------------------------
// The shooter strikes from their own half at SPOT_Y (their frame); the keeper stands on the crease
// line KEEP_Y in front of their goal at the x they chose and holds it (KEEPER_V = 0; a positive
// value would let them slide towards the puck's line after KEEPER_WAIT steps).
export const SPOT_Y = 1.02; // shooter frame: distance from the goal being attacked
export const KEEP_Y = 0.12; // keeper frame: distance of the crease line from their goal
export const KEEPER_V = 0; // the keeper holds the spot they chose: the shootout is a read of the shooter
export const KEEPER_WAIT = 24; // steps (0.1 s) before the keeper reacts
export const KEEP_MIN = MR, KEEP_MAX = W - MR;
export const SHOT_X_MIN = 0.2, SHOT_X_MAX = 0.8;

// Run a shootout kick. Everything is in the shooter's frame: the target goal is at y = 0.
// Returns { goal: bool, frames: [[px, py, kx, ky] * 10000] | null, steps, saved: bool }.
export function kick(x, angle, power, guardX, opts = {}) {
  const record = !!opts.frames;
  const w = { puck: { x, y: SPOT_Y, vx: 0, vy: 0 }, m: [{ x: -5, y: H + 5, vx: 0, vy: 0 }, { x: guardX, y: KEEP_Y, vx: 0, vy: 0 }], t: 0 };
  const [c, s] = dirFromDeg(angle);
  w.puck.vx = c * PUCK_MAX * power; w.puck.vy = s * PUCK_MAX * power;
  const frames = record ? [] : null;
  let goal = false, saved = false, steps = 0;
  const kv = [0, KEEPER_V];
  const keeperTarget = [null, [guardX, KEEP_Y]];
  for (; steps < 1200; steps++) {
    // keeper: slide along the crease towards where the puck will cross it
    const p = w.puck;
    if (steps >= KEEPER_WAIT) {
      const cx = crossX(p.x, p.y, p.vx, p.vy, KEEP_Y + MR);
      keeperTarget[1] = [cx ? cx.x : w.m[1].x, KEEP_Y];
    }
    const ev = step(w, keeperTarget, kv);
    // the shooter's mallet is off the table; their own goal (y = H) is far behind the spot
    if (ev.hit === 1) saved = true;
    if (record && (steps % 4 === 0)) frames.push([Math.round(p.x * 10000), Math.round(p.y * 10000), Math.round(w.m[1].x * 10000), Math.round(w.m[1].y * 10000)]);
    if (ev.goal === 1) { goal = true; break; }
    if (ev.goal === 0) break;
    // the kick is over once the puck is coming back past the spot or has almost stopped
    const sp2 = p.vx * p.vx + p.vy * p.vy;
    if (p.vy > 0 && p.y > SPOT_Y) break;
    if (sp2 < 0.04 * 0.04) break;
  }
  if (record) frames.push([Math.round(w.puck.x * 10000), Math.round(w.puck.y * 10000), Math.round(w.m[1].x * 10000), Math.round(w.m[1].y * 10000)]);
  return { goal, saved: saved && !goal, steps, frames };
}
