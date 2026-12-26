// Pool physics: a deterministic 2D rolling-ball simulation shared by the rules (server and offline
// games), the bot and the board's animation. Only IEEE-754 basics are used inside the loop
// (+ - * / and sqrt), and directions come from a fixed polynomial (no Math.sin / Math.cos), so the
// same shot gives bit-identical results on every machine and in every browser.
//
// Table coordinates: the cloth inside the cushion noses is x in [0, 2], y in [0, 1], y down.
// The head of the table (where the break is played from) is x = 0; the rack sits at the foot.
// A shot is { angle, power, spin }: angle in degrees (0 = towards +x, 90 = towards +y),
// power in [0, 1], spin in [-1, 1] (negative is draw / back spin, positive is follow / top spin).

export const W = 2;
export const H = 1;
export const R = 0.026; // ball radius
export const HEAD_X = 0.5; // head string: the break is played from x <= HEAD_X
export const FOOT = [1.5, 0.5]; // foot spot (apex of the rack)
// Six pockets: capture point and capture radius. A ball whose centre enters the circle drops.
export const POCKETS = [
  [-0.004, -0.004, 0.062], [1, -0.012, 0.05], [2.004, -0.004, 0.062],
  [-0.004, 1.004, 0.062], [1, 1.012, 0.05], [2.004, 1.004, 0.062],
];

export const DT = 1 / 240;
export const STEP_CAP = 2400; // 10 s of simulated time
export const FRAME_EVERY = 4; // the board records a frame every 4 steps (60 per second)
export const VMAX = 4.2; // table widths per second at full power
export const DECEL = 1.3; // rolling friction, table widths per second squared
export const E_BALL = 0.95;
export const E_RAIL = 0.76;
export const FOLLOW = 0.55; // how much of the cue ball speed spin adds back after the first contact
export const N = 16; // cue ball (0) and balls 1..15
export const BREAK_BOOST = 2; // the break is struck harder than any other shot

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

// Unit direction [cos, sin] for an angle in degrees, deterministic, rounded to 1e-9.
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

export function inPocket(x, y) {
  for (let k = 0; k < 6; k++) {
    const dx = x - POCKETS[k][0], dy = y - POCKETS[k][1], pr = POCKETS[k][2];
    if (dx * dx + dy * dy < pr * pr) return k;
  }
  return -1;
}

// Can the cue ball be placed at (x, y)? balls: [{ x, y, p }] indexed by number (0 = cue, ignored).
export function placementOk(balls, x, y, kitchen = false) {
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (x < R || x > W - R || y < R || y > H - R) return false;
  if (kitchen && x > HEAD_X) return false;
  // keep clear of the pocket mouths
  for (const [px, py, pr] of POCKETS) {
    const dx = x - px, dy = y - py, m = pr + R * 0.6;
    if (dx * dx + dy * dy < m * m) return false;
  }
  const min = 2 * R + 0.0005;
  for (let i = 1; i < balls.length; i++) {
    const b = balls[i];
    if (!b || b.p) continue;
    const dx = b.x - x, dy = b.y - y;
    if (dx * dx + dy * dy < min * min) return false;
  }
  return true;
}

// Run a shot to rest.
//   balls: 16 entries { x, y, p } (p = pocketed; index 0 is the cue ball, which must be on the table)
//   opts.frames: record frames for animation (sparse: [i, x*10000, y*10000, ...], x = -1 means
//   the ball dropped into pocket y)
// Returns { pos: [[x, y] | null] * 16, pocketed: [{ i, pocket, step }], firstHit, railAfter,
//           railBalls (object balls that touched a cushion), steps, frames, frameMs, hits }
export function simulate(balls, angle, power, spin = 0, opts = {}) {
  const boost = opts.breakShot ? BREAK_BOOST : 1;
  const record = !!opts.frames;
  const X = new Float64Array(N), Y = new Float64Array(N), VX = new Float64Array(N), VY = new Float64Array(N);
  const live = new Uint8Array(N);
  const railed = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const b = balls[i];
    if (b && !b.p) { X[i] = b.x; Y[i] = b.y; live[i] = 1; }
  }
  const [c, s] = dirFromDeg(angle);
  const sp0 = VMAX * power * boost;
  VX[0] = c * sp0; VY[0] = s * sp0;
  const pocketed = [];
  const frames = [];
  const lastRec = record ? new Int32Array(N * 2).fill(-999999) : null;
  if (record) for (let i = 0; i < N; i++) if (live[i]) { lastRec[i * 2] = Math.round(X[i] * 10000); lastRec[i * 2 + 1] = Math.round(Y[i] * 10000); }
  const dv = DECEL * DT;
  let firstHit = -1;
  let railAfter = false;
  let spinLeft = spin;
  let hits = 0;
  let step = 0;
  let moving = power > 0;

  while (moving && step < STEP_CAP) {
    step++;
    for (let i = 0; i < N; i++) {
      if (!live[i]) continue;
      const vx = VX[i], vy = VY[i];
      if (vx === 0 && vy === 0) continue;
      const sp = Math.sqrt(vx * vx + vy * vy);
      if (sp <= dv) { VX[i] = 0; VY[i] = 0; continue; }
      const k = (sp - dv) / sp;
      VX[i] = vx * k; VY[i] = vy * k;
      X[i] += VX[i] * DT; Y[i] += VY[i] * DT;
    }
    // pockets (before the cushions, so a ball heading into a mouth drops instead of bouncing)
    for (let i = 0; i < N; i++) {
      if (!live[i]) continue;
      const k = inPocket(X[i], Y[i]);
      if (k >= 0) { live[i] = 0; VX[i] = 0; VY[i] = 0; pocketed.push({ i, pocket: k, step }); }
    }
    // cushions
    for (let i = 0; i < N; i++) {
      if (!live[i]) continue;
      let hit = false;
      if (X[i] < R) { X[i] = R; if (VX[i] < 0) { VX[i] = -VX[i] * E_RAIL; VY[i] *= 0.97; hit = true; } }
      else if (X[i] > W - R) { X[i] = W - R; if (VX[i] > 0) { VX[i] = -VX[i] * E_RAIL; VY[i] *= 0.97; hit = true; } }
      if (Y[i] < R) { Y[i] = R; if (VY[i] < 0) { VY[i] = -VY[i] * E_RAIL; VX[i] *= 0.97; hit = true; } }
      else if (Y[i] > H - R) { Y[i] = H - R; if (VY[i] > 0) { VY[i] = -VY[i] * E_RAIL; VX[i] *= 0.97; hit = true; } }
      if (hit) {
        if (i > 0) railed[i] = 1;
        if (firstHit >= 0) railAfter = true;
      }
    }
    // ball-ball collisions (only pairs with a moving member)
    for (let i = 0; i < N; i++) {
      if (!live[i]) continue;
      const mi = VX[i] !== 0 || VY[i] !== 0;
      for (let j = i + 1; j < N; j++) {
        if (!live[j]) continue;
        if (!mi && VX[j] === 0 && VY[j] === 0) continue;
        const dx = X[j] - X[i], dy = Y[j] - Y[i];
        const rr = 2 * R;
        const d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d, ny = dy / d;
        const rel = (VX[i] - VX[j]) * nx + (VY[i] - VY[j]) * ny;
        const over = (rr - d) / 2;
        X[i] -= nx * over; Y[i] -= ny * over;
        X[j] += nx * over; Y[j] += ny * over;
        if (rel <= 0) continue;
        const preX = VX[i], preY = VY[i];
        const jimp = (1 + E_BALL) * rel / 2;
        VX[i] -= jimp * nx; VY[i] -= jimp * ny;
        VX[j] += jimp * nx; VY[j] += jimp * ny;
        hits++;
        if (i === 0 && firstHit < 0) {
          firstHit = j;
          // Follow or draw: the cue ball's spin pushes it on along (or back against) its line.
          if (spinLeft !== 0) {
            const ps = Math.sqrt(preX * preX + preY * preY);
            if (ps > 0) {
              const add = spinLeft * FOLLOW * ps * (rel / ps);
              VX[0] += preX / ps * add; VY[0] += preY / ps * add;
              const ns = Math.sqrt(VX[0] * VX[0] + VY[0] * VY[0]);
              if (ns > VMAX) { VX[0] = VX[0] / ns * VMAX; VY[0] = VY[0] / ns * VMAX; }
            }
            spinLeft = 0;
          }
        }
      }
    }
    moving = false;
    for (let i = 0; i < N; i++) if (live[i] && (VX[i] !== 0 || VY[i] !== 0)) { moving = true; break; }
    if (record && (step % FRAME_EVERY === 0 || !moving)) {
      const f = [];
      for (let i = 0; i < N; i++) {
        let fx, fy;
        if (live[i]) { fx = Math.round(X[i] * 10000); fy = Math.round(Y[i] * 10000); }
        else {
          let pk = null;
          for (const q of pocketed) if (q.i === i) { pk = q; break; }
          if (!pk) continue;
          fx = -1; fy = pk.pocket;
        }
        if (fx !== lastRec[i * 2] || fy !== lastRec[i * 2 + 1]) {
          f.push(i, fx, fy); lastRec[i * 2] = fx; lastRec[i * 2 + 1] = fy;
        }
      }
      frames.push(f);
    }
  }
  const pos = [];
  for (let i = 0; i < N; i++) pos.push(live[i] ? [r6(X[i]), r6(Y[i])] : null);
  const railBalls = [];
  for (let i = 1; i < N; i++) if (railed[i]) railBalls.push(i);
  return { pos, pocketed, firstHit, railAfter, railBalls, steps: step, frames: record ? frames : null, frameMs: FRAME_EVERY * DT * 1000, hits };
}

// The rack: a triangle with its apex on the foot spot. The 8 sits in the middle of the third row,
// the two back corners are one solid and one stripe, the rest are shuffled with rng.
export function rackBalls(rng) {
  const r = () => Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
  const gap = 0.0006;
  const dx = (2 * R + gap) * 0.8660254037844386;
  const dy = R + gap / 2;
  const slots = [];
  for (let row = 0; row < 5; row++) for (let k = 0; k <= row; k++) slots.push([FOOT[0] + row * dx, FOOT[1] + (k * 2 - row) * dy]);
  // slot 4 = middle of row 3; slots 10 and 14 = back corners
  const solids = [1, 2, 3, 4, 5, 6, 7], stripes = [9, 10, 11, 12, 13, 14, 15];
  const take = (arr) => arr.splice(Math.floor(r() * arr.length), 1)[0];
  const at = new Array(15).fill(0);
  at[4] = 8;
  const cornerSolidLeft = r() < 0.5;
  at[10] = cornerSolidLeft ? take(solids) : take(stripes);
  at[14] = cornerSolidLeft ? take(stripes) : take(solids);
  const rest = solids.concat(stripes);
  for (let sl = 0; sl < 15; sl++) {
    if (at[sl]) continue;
    at[sl] = rest.splice(Math.floor(r() * rest.length), 1)[0];
  }
  const balls = new Array(N);
  balls[0] = { x: 0.42, y: 0.5, p: false };
  for (let sl = 0; sl < 15; sl++) balls[at[sl]] = { x: r6(slots[sl][0]), y: r6(slots[sl][1]), p: false };
  return balls;
}

// A free spot for a ball near (x, y): the spot itself, else further along the long axis, else around it.
export function freeSpot(balls, x = FOOT[0], y = FOOT[1], skip = -1) {
  const ok = (px, py) => {
    if (px < R || px > W - R || py < R || py > H - R) return false;
    for (let i = 0; i < balls.length; i++) {
      if (i === skip) continue;
      const b = balls[i];
      if (!b || b.p) continue;
      const dx = b.x - px, dy = b.y - py;
      if (dx * dx + dy * dy < (2 * R + 0.0006) * (2 * R + 0.0006)) return false;
    }
    return true;
  };
  if (ok(x, y)) return [x, y];
  for (let k = 1; k < 40; k++) {
    const px = x + k * R * 0.5;
    if (ok(px, y)) return [r6(px), y];
  }
  for (let ring = 1; ring < 40; ring++) {
    const rad = ring * R;
    for (let k = 0; k < 6 * ring; k++) {
      const [c, s] = dirFromDeg((360 * k) / (6 * ring));
      const px = x + c * rad, py = y + s * rad;
      if (ok(px, py)) return [r6(px), r6(py)];
    }
  }
  return [x, y];
}
