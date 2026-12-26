// Pinball: the deterministic simulation (shared by the server, the browser and the tests).
//
// One original portrait table with a monsoon carnival theme: umbrella pop bumpers, kite drop
// targets, three rain-lamp rollover lanes, a giant wheel ramp, a kite lock saucer and two
// slingshots above two flippers. Table units: 400 wide, the drain below y = 800, y grows down.
//
// Physics: fixed 60 Hz ticks, each split into 8 sub-steps (semi-implicit Euler with gravity). The
// ball is a circle of radius 10; walls are line segments treated as capsules, bumpers circles and
// flippers tapered capsules swinging about a pivot. The speed is capped so that the ball moves at
// most 4.2 units per sub-step, less than half its radius, so it can never pass through a wall
// (collision is resolved after every sub-step, pushing the ball out along the contact normal).
// Flippers are kinematic: the contact point's velocity (angular velocity x lever arm) goes into the
// bounce, so a ball hit near the tip of a rising flipper flies fastest.
//
// Inputs (no argument unless noted): L left flipper down (pressed), K left flipper released,
// R right flipper pressed, S right flipper released, P plunger launch with power 0..100 (clamped),
// N nudge. A release in the same few ticks as its press is held for the minimum flip (4 ticks).
// Pressing a flipper also shifts the lit rollover lanes (left or right).
//
// Game: 3 balls. Ball save for a few seconds after each new ball is launched. Dropping all three
// kite targets lights the lock; the saucer then locks the ball (a new one is served); the second
// lock starts a 3-ball multiball with ball save; a ramp collects the lit jackpot and the saucer
// relights it. Lighting all
// three lanes raises the bonus multiplier (up to 5x) for the rest of the ball. Nudging pushes the
// balls; too many nudges in a short time tilts: flippers die, nothing scores and the ball is lost.
//
// Sim fields: t tick, al alive, e end ('' | 'drain' | 'time'), sc score, sd seed, r rng state,
// bn ball number (1..3), b balls [{ x, y, vx, vy, m mode (0 table, 1 ramp, 2 saucer), k timer,
// st still ticks }], fl flippers [{ a angle, w angular velocity, p pressed, pt press tick,
// rq release tick (0 none) }], dt drop targets up (1/0), dtr bank reset timer, ln lanes lit, mx
// multiplier, ll lock lit, lk balls locked, mb multiball on, ej balls still to eject, ejt eject
// timer, jl jackpot lit (multiball; the saucer relights it), sv ball save ticks, sa save armed, au auto-launch timer, tm tilt meter, tl tilted, ws
// tilt warnings, rc ramps made, bc bumper cool-downs, kc sling cool-downs, sk saucer cool-down.
import { hash32, rnd, dsin, dcos, clamp } from '../arcade/core.js';

export const TW = 400;           // table width
export const TH = 800;           // drawn height (drain below)
export const R = 10;             // ball radius
export const SUB = 8;            // sub-steps per tick
export const HS = 1 / (60 * SUB);
export const G = 1600;           // gravity along the table (units / s^2)
export const VMAX = 2000;        // speed cap (units / s): 4.17 units per sub-step
export const BALLS = 3;
export const SAVE_T = 6 * 60;
export const MB_SAVE_T = 12 * 60;
export const LAUNCH_MIN = 900;
export const LAUNCH_MAX = 1900;
export const RAMP_T = 66;
export const AUTO_LAUNCH = 600;  // a ball left on the plunger launches itself after 10 s
export const TILT_ADD = 90;
export const TILT_WARN = 100;
export const TILT_MAX = 200;
export const MIN_HOLD = 4;

// ---- the table -----------------------------------------------------------------------------------
// Flippers: pivot, mirror sign, length, base and tip radius, rest and raised angles (radians; the
// angle tilts the flipper below the horizontal, negative is raised).
export const FL_LEN = 58;
export const FL_RB = 10;
export const FL_RT = 6;
export const FL_REST = 0.52;
export const FL_UP = -0.45;
export const FL_WUP = 22;
export const FL_WDN = 14;
export const FLIPPERS = [
  { x: 112, y: 668, sx: 1 },
  { x: 252, y: 668, sx: -1 },
];

export const BUMPERS = [
  { x: 120, y: 240, r: 22 },
  { x: 215, y: 240, r: 22 },
  { x: 168, y: 318, r: 22 },
];
export const BUMP_V = 950;
export const SLING_V = 480;

export const LANES = [{ x: 115 }, { x: 165 }, { x: 215 }];
export const LANE_Y = 108;
export const LANE_GUIDES = [90, 140, 190, 240];
export const SAUCER = { x: 290, y: 430, r: 13 };
export const RAMP_MOUTH = { x0: 268, x1: 316, y: 200, top: 160, bot: 236 };
export const TARGETS = [{ y: 300 }, { y: 324 }, { y: 348 }];
export const TARGET_X = 16;
export const TARGET_H = 24;
export const PLUNGER_Y = 740;
export const LANE_X = 378;
export const SLINGS = [
  [[40, 520], [40, 590], [86, 618]],
  [[324, 520], [324, 590], [278, 618]],
];

// The arch: a half circle over the top from the right wall to the left wall.
export const ARCH = [];
for (let i = 0; i <= 28; i++) {
  const ang = Math.PI * (i / 28);
  ARCH.push([200 + 196 * dcos(ang), 200 - 196 * dsin(ang)]);
}

// Segments: [x1, y1, x2, y2, kind, index]. kind 0 wall, 1 sling face, 2 drop target, 3 one-way gate
// (collides only from its front, the left normal of the direction 1 -> 2), 4 plunger.
export const SEGS = [];
const seg = (x1, y1, x2, y2, kind = 0, idx = 0) => SEGS.push([x1, y1, x2, y2, kind, idx]);
for (let i = 0; i < ARCH.length - 1; i++) seg(ARCH[i][0], ARCH[i][1], ARCH[i + 1][0], ARCH[i + 1][1]);
seg(396, 200, 396, 780);                 // right outer wall (shooter lane)
seg(4, 200, 4, 600);                     // left wall
seg(4, 600, 112, 656);                   // left lower guide onto the flipper
seg(360, 236, 360, 780);                 // shooter lane separator / right wall
seg(360, 600, 252, 656);                 // right lower guide
seg(360, 236, 396, 215, 3);              // lane gate: balls leave the lane, never fall back in
seg(360, PLUNGER_Y, 396, PLUNGER_Y, 4);  // plunger tip
for (const x of LANE_GUIDES) seg(x, 84, x, 130);
seg(RAMP_MOUTH.x0, RAMP_MOUTH.top, RAMP_MOUTH.x0, RAMP_MOUTH.bot);
seg(RAMP_MOUTH.x1, RAMP_MOUTH.top, RAMP_MOUTH.x1, RAMP_MOUTH.bot);
seg(RAMP_MOUTH.x0, RAMP_MOUTH.top, RAMP_MOUTH.x1, RAMP_MOUTH.top);
SLINGS.forEach((s, i) => {
  seg(s[0][0], s[0][1], s[1][0], s[1][1]);
  seg(s[1][0], s[1][1], s[2][0], s[2][1]);
  seg(s[0][0], s[0][1], s[2][0], s[2][1], 1, i);
});
TARGETS.forEach((tg, i) => seg(TARGET_X, tg.y, TARGET_X, tg.y + TARGET_H - 2, 2, i));
// Small rubber posts at the drop target bank ends keep the ball off the wall behind them.
export const POSTS = [{ x: 10, y: 296, r: 5 }, { x: 10, y: 374, r: 5 }];

// Precomputed segment directions.
const SEG_D = SEGS.map(([x1, y1, x2, y2]) => { const dx = x2 - x1; const dy = y2 - y1; return [dx, dy, dx * dx + dy * dy]; });

// The ramp: an elevated track from the mouth over the top of the table down to the left inlane.
export const RAMP_PATH = [
  [292, 196], [293, 150], [288, 112], [272, 82], [246, 60], [212, 48], [176, 46], [140, 50], [108, 60],
  [80, 78], [58, 104], [42, 138], [32, 180], [26, 240], [23, 320], [22, 400], [22, 470],
];
const RAMP_L = [0];
for (let i = 1; i < RAMP_PATH.length; i++) {
  const dx = RAMP_PATH[i][0] - RAMP_PATH[i - 1][0];
  const dy = RAMP_PATH[i][1] - RAMP_PATH[i - 1][1];
  RAMP_L.push(RAMP_L[i - 1] + Math.sqrt(dx * dx + dy * dy));
}
export const RAMP_LEN = RAMP_L[RAMP_L.length - 1];
// Position along the ramp for u in [0, 1] (eased: slows over the top, speeds down the side).
export function rampAt(u, out) {
  const s = clamp(u, 0, 1) * RAMP_LEN;
  let i = 1;
  while (i < RAMP_L.length - 1 && RAMP_L[i] < s) i++;
  const f = (s - RAMP_L[i - 1]) / (RAMP_L[i] - RAMP_L[i - 1] || 1);
  out[0] = RAMP_PATH[i - 1][0] + (RAMP_PATH[i][0] - RAMP_PATH[i - 1][0]) * f;
  out[1] = RAMP_PATH[i - 1][1] + (RAMP_PATH[i][1] - RAMP_PATH[i - 1][1]) * f;
  return out;
}

// Points.
export const PTS = {
  bumper: 100, sling: 30, lane: 200, laneAgain: 50, lanes: 1000, target: 250, bank: 1500,
  ramp: 750, wheel: 3000, jackpot: 5000, saucer: 500, lock: 1000, multiball: 2000,
};

export const OPTIONS = {};

// ---- helpers -------------------------------------------------------------------------------------
const newBall = (x, y, vx = 0, vy = 0) => ({ x, y, vx, vy, m: 0, k: 0, st: 0 });

function add(sim, pts) {
  if (!sim.tl) sim.sc += pts * sim.mx;
}

export function flipperPose(sim, i, out) {
  const f = FLIPPERS[i];
  const a = sim.fl[i].a;
  out[0] = f.sx * dcos(a);
  out[1] = dsin(a);
  return out;
}

export const inLane = (b) => b.m === 0 && b.x > 360 && b.y > 690;
export const laneReady = (b) => inLane(b) && b.vy * b.vy + b.vx * b.vx < 3600 && b.y > PLUNGER_Y - R - 4;

function serve(sim) {
  sim.b.push(newBall(LANE_X, PLUNGER_Y - R - 1));
}

function nextBall(sim, ev) {
  sim.bn += 1;
  if (sim.bn > BALLS) {
    sim.bn = BALLS;
    sim.al = 0;
    sim.e = 'drain';
    if (ev) ev.push(['over']);
    return;
  }
  sim.mx = 1;
  sim.ln = [0, 0, 0];
  sim.ln[hash32(sim.sd ^ 0x1a2e, sim.bn) % 3] = 1;
  sim.tl = 0;
  sim.tm = 0;
  sim.ws = 0;
  sim.sa = 1;
  sim.sv = 0;
  sim.au = 0;
  sim.fl[0].p = 0; sim.fl[1].p = 0;
  serve(sim);
  if (ev) ev.push(['ball', sim.bn]);
}

function launch(sim, b, power, ev) {
  const p = clamp(power | 0, 0, 100);
  b.vy = -(LAUNCH_MIN + ((LAUNCH_MAX - LAUNCH_MIN) * p) / 100);
  b.vx = 0;
  b.st = 0;
  if (sim.sa) { sim.sa = 0; sim.sv = SAVE_T; }
  sim.au = 0;
  if (ev) ev.push(['launch', p]);
}

function lanesShift(sim, dir) {
  const l = sim.ln;
  sim.ln = dir < 0 ? [l[1], l[2], l[0]] : [l[2], l[0], l[1]];
}

// Pushes the ball out of contact and bounces it off a surface moving at (sx, sy).
function bounce(b, nx, ny, svx, svy, e, fr) {
  const rvx = b.vx - svx;
  const rvy = b.vy - svy;
  const vn = rvx * nx + rvy * ny;
  if (vn >= 0) return 0;
  const tx = rvx - vn * nx;
  const ty = rvy - vn * ny;
  b.vx = svx + tx * (1 - fr) - e * vn * nx;
  b.vy = svy + ty * (1 - fr) - e * vn * ny;
  return -vn;
}

function hitSegment(sim, b, i, ev) {
  const s = SEGS[i];
  const kind = s[4];
  if (kind === 2 && !sim.dt[s[5]]) return;
  const d = SEG_D[i];
  const rx = b.x - s[0];
  const ry = b.y - s[1];
  let u = (rx * d[0] + ry * d[1]) / d[2];
  if (u < 0) u = 0; else if (u > 1) u = 1;
  const qx = s[0] + d[0] * u;
  const qy = s[1] + d[1] * u;
  let nx = b.x - qx;
  let ny = b.y - qy;
  const d2 = nx * nx + ny * ny;
  if (d2 >= R * R) return;
  if (kind === 3) {
    // One-way gate: front side only, and only while moving into it.
    const fx = d[1];
    const fy = -d[0];
    if (rx * fx + ry * fy <= 0) return;
    if (b.vx * fx + b.vy * fy >= 0) return;
  }
  let dist = Math.sqrt(d2);
  if (dist < 1e-6) {
    const l = Math.sqrt(d[2]);
    nx = d[1] / l; ny = -d[0] / l; dist = 0;
  } else { nx /= dist; ny /= dist; }
  b.x = qx + nx * R;
  b.y = qy + ny * R;
  if (kind === 0 || kind === 3 || kind === 4) { bounce(b, nx, ny, 0, 0, 0.42, 0.01); return; }
  if (kind === 1) {
    const vin = bounce(b, nx, ny, 0, 0, 0.3, 0.01);
    const k = s[5];
    if (vin > 40 && !sim.tl && sim.kc[k] === 0) {
      const vo = b.vx * nx + b.vy * ny;
      if (vo < SLING_V) { b.vx += nx * (SLING_V - vo); b.vy += ny * (SLING_V - vo); }
      sim.kc[k] = 6;
      add(sim, PTS.sling);
      if (ev) ev.push(['sling', k]);
    }
    return;
  }
  // Drop target.
  const vin = bounce(b, nx, ny, 0, 0, 0.3, 0.02);
  if (vin > 120) {
    const k = s[5];
    sim.dt[k] = 0;
    add(sim, PTS.target);
    if (ev) ev.push(['target', k]);
    if (!sim.dt[0] && !sim.dt[1] && !sim.dt[2]) {
      add(sim, PTS.bank);
      sim.dtr = 120;
      if (!sim.mb && !sim.ll) { sim.ll = 1; if (ev) ev.push(['lockLit']); }
      if (ev) ev.push(['bank']);
    }
  }
}

function hitCircle(b, cx, cy, cr) {
  let nx = b.x - cx;
  let ny = b.y - cy;
  const d2 = nx * nx + ny * ny;
  const rr = R + cr;
  if (d2 >= rr * rr) return 0;
  let d = Math.sqrt(d2);
  if (d < 1e-6) { nx = 0; ny = -1; d = 1; } else { nx /= d; ny /= d; }
  b.x = cx + nx * rr;
  b.y = cy + ny * rr;
  return { nx, ny };
}

const FN = [0, 0];
function hitFlipper(sim, b, i) {
  const f = FLIPPERS[i];
  const fl = sim.fl[i];
  const ux = f.sx * dcos(fl.a);
  const uy = dsin(fl.a);
  const rx = b.x - f.x;
  const ry = b.y - f.y;
  let s = rx * ux + ry * uy;
  if (s < 0) s = 0; else if (s > FL_LEN) s = FL_LEN;
  const qx = f.x + ux * s;
  const qy = f.y + uy * s;
  const rad = FL_RB + ((FL_RT - FL_RB) * s) / FL_LEN;
  let nx = b.x - qx;
  let ny = b.y - qy;
  const d2 = nx * nx + ny * ny;
  const rr = R + rad;
  if (d2 >= rr * rr) return;
  let d = Math.sqrt(d2);
  if (d < 1e-6) {
    nx = -uy; ny = ux;
    if (ny > 0) { nx = -nx; ny = -ny; }
  } else { nx /= d; ny /= d; }
  // Velocity of the flipper's surface at the contact point.
  const cx = qx + nx * rad - f.x;
  const cy = qy + ny * rad - f.y;
  const svx = -f.sx * fl.w * cy;
  const svy = f.sx * fl.w * cx;
  b.x = qx + nx * rr;
  b.y = qy + ny * rr;
  bounce(b, nx, ny, svx, svy, 0.35, 0.015);
  FN[0] = nx; FN[1] = ny;
}

function capSpeed(b) {
  const v2 = b.vx * b.vx + b.vy * b.vy;
  if (v2 > VMAX * VMAX) {
    const k = VMAX / Math.sqrt(v2);
    b.vx *= k;
    b.vy *= k;
  }
}

function moveFlippers(sim) {
  for (let i = 0; i < 2; i++) {
    const fl = sim.fl[i];
    if (fl.p && !sim.tl) {
      if (fl.a > FL_UP) { fl.w = -FL_WUP; fl.a += fl.w * HS; if (fl.a <= FL_UP) { fl.a = FL_UP; } } else { fl.a = FL_UP; fl.w = 0; }
    } else if (fl.a < FL_REST) { fl.w = FL_WDN; fl.a += fl.w * HS; if (fl.a >= FL_REST) { fl.a = FL_REST; } } else { fl.a = FL_REST; fl.w = 0; }
  }
}

// One sub-step for one ball on the table. Returns false when the ball left the table (drain,
// ramp or saucer change its mode).
function subStep(sim, b, ev) {
  const py = b.y;
  b.vy += G * HS;
  b.x += b.vx * HS;
  b.y += b.vy * HS;
  for (let i = 0; i < SEGS.length; i++) hitSegment(sim, b, i, ev);
  for (let i = 0; i < BUMPERS.length; i++) {
    const c = BUMPERS[i];
    const h = hitCircle(b, c.x, c.y, c.r);
    if (!h) continue;
    bounce(b, h.nx, h.ny, 0, 0, 0.6, 0.01);
    if (!sim.tl) {
      const vn = b.vx * h.nx + b.vy * h.ny;
      if (vn < BUMP_V) { b.vx += h.nx * (BUMP_V - vn); b.vy += h.ny * (BUMP_V - vn); }
      if (sim.bc[i] === 0) {
        sim.bc[i] = 5;
        add(sim, PTS.bumper);
        if (ev) ev.push(['bump', i]);
      }
    }
  }
  for (let i = 0; i < POSTS.length; i++) {
    const c = POSTS[i];
    const h = hitCircle(b, c.x, c.y, c.r);
    if (h) bounce(b, h.nx, h.ny, 0, 0, 0.55, 0.01);
  }
  hitFlipper(sim, b, 0);
  hitFlipper(sim, b, 1);
  capSpeed(b);
  // Rollover lanes: crossing the lamp line in either direction.
  if ((py < LANE_Y) !== (b.y < LANE_Y) && b.y < 160) {
    for (let i = 0; i < 3; i++) {
      if (Math.abs(b.x - LANES[i].x) < 22) {
        if (!sim.ln[i]) {
          sim.ln[i] = 1;
          add(sim, PTS.lane);
          if (ev) ev.push(['lane', i]);
          if (sim.ln[0] && sim.ln[1] && sim.ln[2]) {
            add(sim, PTS.lanes);
            sim.ln = [0, 0, 0];
            if (sim.mx < 5) sim.mx += 1;
            if (ev) ev.push(['lanes', sim.mx]);
          }
        } else add(sim, PTS.laneAgain);
      }
    }
  }
  // Ramp: up through the mouth fast enough.
  if (py >= RAMP_MOUTH.y && b.y < RAMP_MOUTH.y && b.x > RAMP_MOUTH.x0 && b.x < RAMP_MOUTH.x1 && b.vy < -380) {
    b.m = 1; b.k = 0; b.vx = 0; b.vy = 0;
    sim.rc += 1;
    add(sim, PTS.ramp);
    if (ev) ev.push(['ramp', sim.rc]);
    if (sim.mb && sim.jl) { sim.jl = 0; add(sim, PTS.jackpot); if (ev) ev.push(['jackpot']); }
    if (sim.rc % 3 === 0) { add(sim, PTS.wheel); if (ev) ev.push(['wheel']); }
    return false;
  }
  // Saucer.
  if (sim.sk === 0) {
    const dx = b.x - SAUCER.x;
    const dy = b.y - SAUCER.y;
    if (dx * dx + dy * dy < SAUCER.r * SAUCER.r && b.vx * b.vx + b.vy * b.vy < 1150 * 1150) {
      b.m = 2; b.k = 50; b.x = SAUCER.x; b.y = SAUCER.y; b.vx = 0; b.vy = 0;
      sim.sk = 1;
      if (sim.ll && !sim.mb && !sim.tl) {
        sim.ll = 0;
        sim.lk += 1;
        add(sim, PTS.lock);
        if (ev) ev.push(['lock', sim.lk]);
        if (sim.lk >= 2) {
          sim.lk = 0;
          sim.mb = 1;
          sim.ej = 2;
          sim.ejt = 70;
          sim.sv = MB_SAVE_T;
          sim.jl = 1;
          b.k = 40;
          add(sim, PTS.multiball);
          if (ev) ev.push(['multiball']);
        } else {
          b.m = 3; // locked: removed after this tick
        }
      } else {
        add(sim, PTS.saucer);
        if (sim.mb && !sim.jl) { sim.jl = 1; if (ev) ev.push(['jackpotLit']); }
        if (ev) ev.push(['saucer']);
      }
      return false;
    }
  }
  return true;
}

function ballPair(a, c) {
  const dx = c.x - a.x;
  const dy = c.y - a.y;
  const d2 = dx * dx + dy * dy;
  if (d2 >= 4 * R * R || d2 < 1e-9) return;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  const push = (2 * R - d) / 2;
  a.x -= nx * push; a.y -= ny * push;
  c.x += nx * push; c.y += ny * push;
  const vn = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
  if (vn >= 0) return;
  const j = -(1 + 0.9) * vn / 2;
  a.vx -= j * nx; a.vy -= j * ny;
  c.vx += j * nx; c.vy += j * ny;
}

function saucerEject(sim, b) {
  b.m = 0; b.k = 0; b.st = 0;
  b.x = SAUCER.x; b.y = SAUCER.y - 2;
  b.vx = -520 + (rnd(sim) - 0.5) * 140; b.vy = -760 + (rnd(sim) - 0.5) * 80;
  sim.sk = 30;
}

// ---- the simulation ------------------------------------------------------------------------------
export function init(seed) {
  const sd = seed >>> 0;
  const sim = {
    t: 0, al: 1, e: '', sc: 0, sd, r: hash32(sd, 0x9b1) | 0,
    bn: 1,
    b: [],
    fl: [{ a: FL_REST, w: 0, p: 0, pt: 0, rq: 0 }, { a: FL_REST, w: 0, p: 0, pt: 0, rq: 0 }],
    dt: [1, 1, 1], dtr: 0,
    ln: [0, 0, 0], mx: 1,
    ll: 0, lk: 0, mb: 0, jl: 0, ej: 0, ejt: 0,
    sv: 0, sa: 1, au: 0,
    tm: 0, tl: 0, ws: 0,
    rc: 0,
    bc: [0, 0, 0], kc: [0, 0], sk: 0,
  };
  sim.ln[hash32(sd ^ 0x1a2e, 1) % 3] = 1;
  serve(sim);
  return sim;
}

function press(sim, i, ev) {
  if (sim.tl) return;
  const fl = sim.fl[i];
  fl.rq = 0;
  if (fl.p) return;
  fl.p = 1;
  fl.pt = sim.t;
  lanesShift(sim, i === 0 ? -1 : 1);
  if (ev) ev.push(['flip', i]);
}

function release(sim, i) {
  const fl = sim.fl[i];
  if (!fl.p) return;
  if (sim.t - fl.pt < MIN_HOLD) fl.rq = fl.pt + MIN_HOLD;
  else fl.p = 0;
}

function nudge(sim, ev) {
  if (sim.tl) return;
  for (const b of sim.b) {
    if (b.m !== 0 || inLane(b)) continue;
    b.vy -= 150;
    b.vx += b.x < 182 ? 50 : -50;
  }
  sim.tm += TILT_ADD;
  if (ev) ev.push(['nudge']);
  if (sim.tm > TILT_MAX) {
    sim.tl = 1;
    sim.fl[0].p = 0; sim.fl[1].p = 0;
    sim.sv = 0;
    if (ev) ev.push(['tilt']);
  } else if (sim.tm > TILT_WARN) {
    sim.ws += 1;
    if (ev) ev.push(['warn']);
  }
}

export function step(sim, inputs, ev) {
  if (!sim.al) return;
  sim.t += 1;
  let launched = false;
  for (const [c, a] of inputs) {
    if (c === 'L') press(sim, 0, ev);
    else if (c === 'K') release(sim, 0);
    else if (c === 'R') press(sim, 1, ev);
    else if (c === 'S') release(sim, 1);
    else if (c === 'N') nudge(sim, ev);
    else if (c === 'P' && !launched && Number.isFinite(a)) {
      for (const b of sim.b) if (laneReady(b)) { launch(sim, b, a, ev); launched = true; break; }
    }
  }
  for (let i = 0; i < 2; i++) {
    const fl = sim.fl[i];
    if (fl.rq && sim.t >= fl.rq) { fl.p = 0; fl.rq = 0; }
  }

  // Physics.
  const balls = sim.b;
  for (let n = 0; n < SUB; n++) {
    moveFlippers(sim);
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (b.m !== 0) continue;
      subStep(sim, b, ev);
      if (HOOK.sub) HOOK.sub(b, sim);
    }
    if (balls.length > 1) {
      for (let i = 0; i < balls.length; i++) {
        if (balls[i].m !== 0) continue;
        for (let j = i + 1; j < balls.length; j++) if (balls[j].m === 0) ballPair(balls[i], balls[j]);
      }
    }
  }

  // Ramp rides, saucer holds, the still-ball rescue and drains.
  let drained = 0;
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i];
    if (b.m === 1) {
      b.k += 1;
      const u = b.k / RAMP_T;
      rampAt(u * (0.6 + 0.4 * u), RP);
      b.x = RP[0]; b.y = RP[1];
      if (b.k >= RAMP_T) { b.m = 0; b.k = 0; b.vx = (rnd(sim) - 0.5) * 80; b.vy = 360 + rnd(sim) * 80; }
      continue;
    }
    if (b.m === 2) {
      b.k -= 1;
      if (b.k <= 0) saucerEject(sim, b);
      continue;
    }
    if (b.m === 3) { balls.splice(i, 1); serve(sim); continue; }
    if (b.y > TH + R) { balls.splice(i, 1); drained += 1; continue; }
    const v2 = b.vx * b.vx + b.vy * b.vy;
    if (inLane(b)) {
      b.st = v2 < 400 ? b.st + 1 : 0;
      if ((sim.au && sim.t >= sim.au && laneReady(b)) || b.st >= AUTO_LAUNCH) launch(sim, b, 72, ev);
    } else if (v2 < 64 && !(b.y > 600 && b.y < 700 && (sim.fl[0].p || sim.fl[1].p))) {
      // A ball at rest for 3 s (not cradled on a raised flipper) gets a small kick.
      b.st += 1;
      if (b.st >= 180) {
        b.st = 0;
        b.vy -= 320;
        b.vx += rnd(sim) < 0.5 ? -140 : 140;
      }
    } else b.st = 0;
  }
  if (drained) {
    if (ev) ev.push(['drain']);
    if (sim.sv > 0 && !sim.tl) {
      for (let k = 0; k < drained; k++) {
        if (sim.mb) { sim.ej += 1; if (!sim.ejt) sim.ejt = 30; } else { serve(sim); sim.au = sim.t + 45; }
      }
      if (ev) ev.push(['save']);
    }
  }
  // Multiball ejects.
  if (sim.ej > 0) {
    if (sim.ejt > 0) sim.ejt -= 1;
    if (sim.ejt === 0) {
      let busy = false;
      for (const b of balls) if (b.m === 2) busy = true;
      if (!busy) {
        const b = newBall(SAUCER.x, SAUCER.y);
        saucerEject(sim, b);
        balls.push(b);
        sim.ej -= 1;
        sim.ejt = sim.ej > 0 ? 40 : 0;
      }
    }
  }
  const live = balls.length + sim.ej;
  if (sim.mb && live <= 1) { sim.mb = 0; sim.jl = 0; if (ev) ev.push(['mbEnd']); }
  if (live === 0) {
    if (ev) ev.push(['lost', sim.bn]);
    nextBall(sim, ev);
    if (!sim.al) return;
  }

  // Timers.
  if (sim.sv > 0) sim.sv -= 1;
  if (sim.tm > 0) sim.tm -= 1;
  if (sim.sk > 0) {
    let held = false;
    for (const b of balls) if (b.m === 2) held = true;
    if (!held) sim.sk -= 1;
  }
  for (let i = 0; i < 3; i++) if (sim.bc[i] > 0) sim.bc[i] -= 1;
  for (let i = 0; i < 2; i++) if (sim.kc[i] > 0) sim.kc[i] -= 1;
  if (sim.dtr > 0) {
    sim.dtr -= 1;
    if (sim.dtr === 0) {
      let near = false;
      for (const b of balls) if (b.m === 0 && b.x < 44 && b.y > 280 && b.y < 384) near = true;
      if (near) sim.dtr = 1;
      else { sim.dt = [1, 1, 1]; if (ev) ev.push(['reset']); }
    }
  }
}
const RP = [0, 0];
// Tests watch every sub-step through this (never set in play).
export const HOOK = { sub: null };

// Test helper: an empty table (no balls) at the start of ball 1.
export function emptyTable(seed = 1) {
  const s = init(seed);
  s.b = [];
  s.sa = 0;
  return s;
}
export const makeBall = newBall;

export default {
  id: 'pinball',
  salt: 0x9b11,
  codes: 'LKRSPN',
  argCodes: 'P',
  options: OPTIONS,
  // The last player still going in a race plays their balls out, even when already ahead.
  noClinch: true,
  init,
  step,
  clone: (s) => ({
    ...s,
    b: s.b.map((b) => ({ ...b })),
    fl: s.fl.map((f) => ({ ...f })),
    dt: s.dt.slice(), ln: s.ln.slice(), bc: s.bc.slice(), kc: s.kc.slice(),
  }),
};
