// Penalty shootout physics: a deterministic 3D ball flight from the spot to the goal line and a
// keeper who commits to a dive the moment the ball is struck. Shared by the rules (server and
// offline games), the bot trainer and the tests. Pure: no Math.random, no clocks.
//
// World (metres): x across the goal (positive = right as the kicker sees it), y up from the grass,
// z from the goal line towards the kicker. The goal mouth is |x| < GOAL_HALF, 0 < y < GOAL_H at
// z = 0; the spot is at (0, BALL_R, SPOT_Z). The keeper stands on the line (z = KEEPER_Z).

export const GOAL_HALF = 3.66;
export const GOAL_H = 2.44;
export const POST_R = 0.06;
export const BALL_R = 0.11;
export const SPOT_Z = 11;
export const KEEPER_Z = 0.25;
export const NET_DEPTH = 1.6;
export const G = 9.81;
export const DRAG = 0.07;          // linear air drag, per second
export const CURVE_ACC = 4.5;      // sideways acceleration at full curve, m/s^2
export const SPEED_MIN = 15;       // m/s at power 0
export const SPEED_SPAN = 15;      // m/s added at power 1
export const DT = 1 / 200;
export const FRAME_EVERY = 4;      // one recorded frame every 4 steps = 20 ms
export const FRAME_MS = 1000 * DT * FRAME_EVERY;
export const AFTER_S = 0.7;        // seconds of ball and keeper motion recorded after the line

// Aim limits for a move (the aim point on the goal plane, before curve and shake).
export const AIM_X = 5;
export const AIM_Y_MIN = 0.12;
export const AIM_Y_MAX = 3.4;

// Keeper: six dive zones, index = row * 3 + col; row 0 high, row 1 low; col 0 left, 1 centre,
// 2 right (left and right as the kicker sees the goal). Zone 4 (low centre) is "stay up big".
export const ZONES = [
  { x: -1.95, y: 1.45, rot: -62, arms: 0.35 }, { x: 0, y: 1.55, rot: 0, arms: 0.6 }, { x: 1.95, y: 1.45, rot: 62, arms: 0.35 },
  { x: -2.45, y: 0.55, rot: -72, arms: 0.35 }, { x: 0, y: 0.85, rot: 0, arms: -0.3 }, { x: 2.45, y: 0.55, rot: 72, arms: 0.35 },
];
export const KEEPER_START = { x: 0, y: 1.0 };
export const KEEPER_HALF = 0.92;   // half length of the body line (feet to outstretched fingertips)
export const ARMS_HALF = 0.95;     // half span of the arms spread wide while still upright
export const ARMS_AT = 0.35;       // where the arms cross the body line, from its centre
export const KEEPER_REACH = 0.6;   // body half-width
export const REACT_S = 0.1;        // time before the keeper leaves the ground
export const DIVE_S = 0.5;         // time to complete the dive
export const LATE_S = 0.46;        // a ball still in the air after this can be read and reached
export const LATE_REACH = 5;       // extra reach per second after LATE_S

const r3 = (v) => Math.round(v * 1000) / 1000 + 0;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const speedOf = (power) => SPEED_MIN + SPEED_SPAN * power;

// Standard normal from two uniforms (Box-Muller); guarded against log(0).
export function gauss(rng) {
  const u = Math.max(1e-12, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Shake (degrees, standard deviation) of the strike: harder and more curled shots are less exact.
export const shakeDeg = (power, curve) => 0.6 + 2.2 * power * power + 0.6 * Math.abs(curve);

// Keeper body at time t (s after the strike) for a dive zone: centre, rotation (degrees from
// upright, positive leaning right) and how far the dive has gone (0..1).
export function keeperAt(zone, t) {
  const z = ZONES[zone] || ZONES[4];
  const u = clamp((t - REACT_S) / DIVE_S, 0, 1);
  const e = 1 - (1 - u) * (1 - u);
  return {
    x: KEEPER_START.x + (z.x - KEEPER_START.x) * e,
    y: KEEPER_START.y + (z.y - KEEPER_START.y) * e,
    rot: z.rot * e,
    side: z.rot ? 1 : 0,
    arms: ARMS_AT + ((z.arms ?? ARMS_AT) - ARMS_AT) * e,
    e,
  };
}

function segDist(px, py, ux, uy, half) {
  const s = clamp(px * ux + py * uy, -half, half);
  return Math.hypot(px - ux * s, py - uy * s);
}

// Distance from a point to the keeper: the body line, plus arms spread across it that fold in
// along the body as the dive goes on.
export function keeperDistance(k, x, y) {
  const a = (k.rot * Math.PI) / 180;
  const ux = Math.sin(a), uy = Math.cos(a);
  const px = x - k.x, py = y - k.y;
  const body = segDist(px, py, ux, uy, KEEPER_HALF);
  const arms = ARMS_HALF * (1 - (k.side || 0) * (k.e || 0) * 0.8);
  const at = k.arms ?? ARMS_AT;
  const ax = px - ux * at, ay = py - uy * at;
  return Math.min(body, segDist(ax, ay, uy, -ux, arms));
}

// Ball flight from the spot with a launch direction (yaw, degrees, positive right), lift (degrees
// above flat), power and curve, until it crosses the goal line. Returns the crossing point, time,
// velocity there, and (with frames) the recorded positions.
export function flight(dir, lift, power, curve, withFrames = false) {
  const v = speedOf(power);
  const yaw = (dir * Math.PI) / 180, pitch = (lift * Math.PI) / 180;
  let x = 0, y = BALL_R, z = SPOT_Z;
  let vx = v * Math.cos(pitch) * Math.sin(yaw);
  let vy = v * Math.sin(pitch);
  let vz = -v * Math.cos(pitch) * Math.cos(yaw);
  const ax0 = curve * CURVE_ACC;
  const frames = withFrames ? [[0, r3(y), SPOT_Z]] : null;
  let t = 0;
  for (let step = 1; step <= 800; step++) {
    vx += (ax0 - DRAG * vx) * DT;
    vy += (-G - DRAG * vy) * DT;
    vz += (-DRAG * vz) * DT;
    const nx = x + vx * DT, ny = y + vy * DT, nz = z + vz * DT;
    t += DT;
    if (nz <= 0) {
      const f = z / (z - nz);
      const cx = x + (nx - x) * f, cy = Math.max(BALL_R, y + (ny - y) * f);
      const ct = t - DT + DT * f;
      if (frames) frames.push([r3(cx), r3(cy), 0]);
      return { x: cx, y: cy, t: ct, vx, vy, vz, frames };
    }
    x = nx; y = ny; z = nz;
    if (y < BALL_R) { y = BALL_R; vy = -vy * 0.5; vx *= 0.9; vz *= 0.9; }
    if (frames && step % FRAME_EVERY === 0) frames.push([r3(x), r3(y), r3(z)]);
  }
  return { x, y, t, vx, vy, vz, frames };
}

// Launch yaw and lift that send an uncurled ball of this power through (ax, ay) on the goal line.
// A few corrective passes of the real flight; deterministic.
export function solveAim(ax, ay, power) {
  const D = SPOT_Z;
  let dir = (Math.atan2(ax, D) * 180) / Math.PI;
  const t0 = D / speedOf(power);
  let lift = (Math.atan2(ay - BALL_R + 0.5 * G * t0 * t0, D) * 180) / Math.PI;
  for (let i = 0; i < 6; i++) {
    const f = flight(dir, lift, power, 0);
    const ex = ax - f.x, ey = ay - f.y;
    if (Math.abs(ex) < 0.002 && Math.abs(ey) < 0.002) break;
    dir += (Math.atan2(ex, D) * 180) / Math.PI;
    lift += (Math.atan2(ey, D) * 180) / Math.PI;
    lift = clamp(lift, -4, 40);
  }
  return { dir, lift };
}

// Where the shot ends up against a dive: 'goal' | 'saved' | 'post' | 'wide' | 'over'.
export function judge(cross, zone, curve) {
  const k = keeperAt(zone, cross.t);
  // A slow ball gives the keeper time to read it and stretch further.
  const late = Math.max(0, cross.t - LATE_S) * LATE_REACH;
  const reach = KEEPER_REACH * (1 - 0.22 * Math.abs(curve)) + BALL_R + late;
  const inX = Math.abs(cross.x) <= GOAL_HALF + BALL_R;
  const inY = cross.y <= GOAL_H + BALL_R;
  if (inX && inY && keeperDistance(k, cross.x, cross.y) < reach) return 'saved';
  if (Math.abs(cross.x) <= GOAL_HALF - BALL_R && cross.y <= GOAL_H - BALL_R) return 'goal';
  const wood = POST_R + BALL_R;
  const nearPost = Math.abs(Math.abs(cross.x) - GOAL_HALF) < wood && cross.y < GOAL_H + wood;
  const nearBar = Math.abs(cross.y - GOAL_H) < wood && Math.abs(cross.x) < GOAL_HALF + wood;
  if (nearPost || nearBar) return 'post';
  return cross.y > GOAL_H ? 'over' : 'wide';
}

// The whole kick, with frames for the client: ball [x, y, z] and keeper [x, y, rot] every 20 ms.
// `shake` = { dir, lift } degrees already drawn by the caller (so the trainer can reuse the rng).
export function resolveKick(aim, power, curve, zone, shake, withFrames = true) {
  const base = solveAim(aim.x, aim.y, power);
  const dir = base.dir + (shake?.dir || 0);
  const lift = base.lift + (shake?.lift || 0);
  const f = flight(dir, lift, power, curve, withFrames);
  const outcome = judge(f, zone, curve);
  const out = { outcome, cross: { x: r3(f.x), y: r3(f.y), t: r3(f.t) } };
  if (!withFrames) return out;
  const ball = f.frames;
  // After the line: into the net, off the keeper, off the woodwork, or away.
  let x = f.x, y = f.y, z = 0, vx = f.vx, vy = f.vy, vz = f.vz;
  const k0 = keeperAt(zone, f.t);
  if (outcome === 'saved') {
    const dx = x - k0.x, dy = y - k0.y, d = Math.max(0.05, Math.hypot(dx, dy));
    vz = Math.abs(vz) * 0.3; vx = vx * 0.3 + (dx / d) * 4; vy = Math.max(1.5, vy * 0.2 + (dy / d) * 3);
  } else if (outcome === 'post') {
    if (Math.abs(Math.abs(x) - GOAL_HALF) < POST_R + BALL_R) vx = -vx * 0.6 - Math.sign(x) * 2;
    else vy = Math.abs(vy) * 0.5 + 1.5;
    vz = Math.abs(vz) * 0.45;
  }
  const n = Math.round(AFTER_S / DT);
  for (let step = 1; step <= n; step++) {
    vy += -G * DT;
    vx -= vx * 1.2 * DT; vz -= vz * 1.2 * DT;
    x += vx * DT; y += vy * DT; z += vz * DT;
    if (y < BALL_R) { y = BALL_R; vy = -vy * 0.45; }
    if (outcome === 'goal') {
      if (z < -NET_DEPTH + BALL_R) { z = -NET_DEPTH + BALL_R; vz = -vz * 0.15; vx *= 0.5; }
      if (y > GOAL_H - BALL_R) { y = GOAL_H - BALL_R; vy = -Math.abs(vy) * 0.2; }
      x = clamp(x, -GOAL_HALF + BALL_R, GOAL_HALF - BALL_R);
    }
    if (step % FRAME_EVERY === 0) ball.push([r3(x), r3(y), r3(z)]);
  }
  const keeper = [];
  for (let i = 0; i < ball.length; i++) {
    const k = keeperAt(zone, Math.min(i * FRAME_MS / 1000, 2));
    // a keeper who has gone down stays down: drop the centre to lying height at the end
    keeper.push([r3(k.x), r3(k.y), Math.round(k.rot)]);
  }
  out.ball = ball;
  out.keeper = keeper;
  out.frameMs = FRAME_MS;
  out.crossFrame = Math.min(ball.length - 1, Math.ceil((f.t * 1000) / FRAME_MS));
  return out;
}

// Shake draw for a strike: two gaussians (yaw, lift) scaled by the shot's shake.
export function drawShake(power, curve, rng) {
  const sd = shakeDeg(power, curve);
  return { dir: gauss(rng) * sd, lift: gauss(rng) * sd * 0.8 };
}
