// Carrom physics: a deterministic 2D rigid-disc simulation shared by the rules (server and
// offline games) and the bot. Only IEEE-754 basics are used inside the loop (+ - * / and sqrt),
// so the same shot gives bit-identical results on every machine. Direction from an angle comes
// from a fixed polynomial (no Math.sin / Math.cos), rounded to 1e-9.
//
// Board coordinates: the playing surface is the unit square, x to the right, y down.
// Seat 0 shoots from the bottom baseline, seat 1 from the top one. A shot is described in the
// shooter's own frame (their baseline at the bottom): x in [0, 1] along the baseline from their
// left, angle in degrees (90 = straight ahead, 0 = right, 180 = left), power in [0, 1].

export const COIN_R = 0.0215;
export const STRIKER_R = 0.028;
export const POCKET_R = 0.031;
export const POCKET_C = 0.031; // pocket centre offset from each corner
export const POCKETS = [
  [POCKET_C, POCKET_C], [1 - POCKET_C, POCKET_C], [POCKET_C, 1 - POCKET_C], [1 - POCKET_C, 1 - POCKET_C],
];
export const BASE_Y = 0.862; // shooter-frame baseline y
export const BASE_MIN = 0.2; // shooter-frame baseline x range
export const BASE_MAX = 0.8;

export const DT = 1 / 240;
export const STEP_CAP = 2400; // 10 s of simulated time
export const FRAME_EVERY = 4; // record a frame every 4 steps (60 per second)
export const FRAME_CAP = 300; // frames kept per shot; longer shots are decimated
export const VMAX = 3.2; // board widths per second at full power
export const DECEL = 1.15; // rolling friction, board widths per second squared
export const E_DISC = 0.9;
export const E_WALL = 0.72;
export const M_COIN = 1;
export const M_STRIKER = 1.6;
export const STRIKER = 19; // index of the striker in the disc list

const PI = 3.141592653589793;

// sin/cos for x in [-pi/4, pi/4] by Taylor polynomials (error < 1e-12 in that range).
function sinSmall(x) {
  const x2 = x * x;
  return x * (1 - x2 / 6 * (1 - x2 / 20 * (1 - x2 / 42 * (1 - x2 / 72 * (1 - x2 / 110 * (1 - x2 / 156))))));
}
function cosSmall(x) {
  const x2 = x * x;
  return 1 - x2 / 2 * (1 - x2 / 12 * (1 - x2 / 30 * (1 - x2 / 56 * (1 - x2 / 90 * (1 - x2 / 132)))));
}
const r9 = (v) => Math.round(v * 1e9) / 1e9;

// Unit direction for an angle in degrees, deterministic: [cos, sin] rounded to 1e-9.
export function dirFromDeg(deg) {
  let d = deg % 360;
  if (d < 0) d += 360;
  const q = Math.round(d / 90); // nearest quadrant
  const rest = (d - q * 90) * PI / 180; // in [-pi/4, pi/4]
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

// Shooter frame <-> board for a seat.
export const toBoard = (seat, u, v) => (seat === 0 ? [u, v] : [1 - u, 1 - v]);
export const baseX = (t) => BASE_MIN + (BASE_MAX - BASE_MIN) * t;
export function strikerStart(seat, t) {
  return toBoard(seat, baseX(t), BASE_Y);
}

// Board-frame velocity of a shot.
export function shotVelocity(seat, angle, power) {
  const [c, s] = dirFromDeg(angle);
  const sp = VMAX * power;
  const vx = c * sp, vy = -s * sp; // shooter frame: forward is up (-y)
  return seat === 0 ? [vx, vy] : [-vx, -vy];
}

// Is the striker at baseline position t free of every piece on the board?
export function strikerFits(pieces, seat, t) {
  const [sx, sy] = strikerStart(seat, t);
  const min = (COIN_R + STRIKER_R) * (COIN_R + STRIKER_R);
  for (const p of pieces) {
    if (p.p) continue;
    const dx = p.x - sx, dy = p.y - sy;
    if (dx * dx + dy * dy < min) return false;
  }
  return true;
}

// Run a shot to rest.
//   pieces: [{ c, x, y, p }] (19 entries, p = pocketed)
//   opts.frames: record frames for animation (the bot skips this)
// Returns { pos: [[x, y] | null] * 20 (index 19 = striker), pocketed: [{ i, pocket, step }],
//           steps, frames, frameMs, wallHits, firstHit }
export function simulate(pieces, seat, t, angle, power, opts = {}) {
  const record = !!opts.frames;
  const n = 20;
  const X = new Float64Array(n), Y = new Float64Array(n), VX = new Float64Array(n), VY = new Float64Array(n);
  const R = new Float64Array(n), M = new Float64Array(n);
  const live = new Uint8Array(n);
  for (let i = 0; i < 19; i++) {
    const p = pieces[i];
    R[i] = COIN_R; M[i] = M_COIN;
    if (p && !p.p) { X[i] = p.x; Y[i] = p.y; live[i] = 1; }
  }
  const [sx, sy] = strikerStart(seat, t);
  X[STRIKER] = sx; Y[STRIKER] = sy; R[STRIKER] = STRIKER_R; M[STRIKER] = M_STRIKER; live[STRIKER] = 1;
  const [vx0, vy0] = shotVelocity(seat, angle, power);
  VX[STRIKER] = vx0; VY[STRIKER] = vy0;

  const pocketed = [];
  const frames = [];
  const lastRec = record ? new Int32Array(n * 2).fill(-999999) : null;
  if (record) for (let i = 0; i < n; i++) if (live[i]) { lastRec[i * 2] = Math.round(X[i] * 10000); lastRec[i * 2 + 1] = Math.round(Y[i] * 10000); }
  const dv = DECEL * DT;
  let firstHit = -1;
  let wallHits = 0;
  let step = 0;
  let moving = true;

  while (moving && step < STEP_CAP) {
    step++;
    // integrate and friction
    for (let i = 0; i < n; i++) {
      if (!live[i]) continue;
      const vx = VX[i], vy = VY[i];
      if (vx === 0 && vy === 0) continue;
      const sp = Math.sqrt(vx * vx + vy * vy);
      if (sp <= dv) { VX[i] = 0; VY[i] = 0; continue; }
      const k = (sp - dv) / sp;
      VX[i] = vx * k; VY[i] = vy * k;
      X[i] += VX[i] * DT; Y[i] += VY[i] * DT;
    }
    // pockets
    for (let i = 0; i < n; i++) {
      if (!live[i]) continue;
      for (let k = 0; k < 4; k++) {
        const dx = X[i] - POCKETS[k][0], dy = Y[i] - POCKETS[k][1];
        if (dx * dx + dy * dy < POCKET_R * POCKET_R) {
          live[i] = 0; VX[i] = 0; VY[i] = 0;
          pocketed.push({ i, pocket: k, step });
          break;
        }
      }
    }
    // walls
    for (let i = 0; i < n; i++) {
      if (!live[i]) continue;
      const r = R[i];
      if (X[i] < r) { X[i] = r; if (VX[i] < 0) { VX[i] = -VX[i] * E_WALL; VY[i] *= 0.96; wallHits++; } }
      else if (X[i] > 1 - r) { X[i] = 1 - r; if (VX[i] > 0) { VX[i] = -VX[i] * E_WALL; VY[i] *= 0.96; wallHits++; } }
      if (Y[i] < r) { Y[i] = r; if (VY[i] < 0) { VY[i] = -VY[i] * E_WALL; VX[i] *= 0.96; wallHits++; } }
      else if (Y[i] > 1 - r) { Y[i] = 1 - r; if (VY[i] > 0) { VY[i] = -VY[i] * E_WALL; VX[i] *= 0.96; wallHits++; } }
    }
    // disc-disc collisions (only pairs with a moving member)
    for (let i = 0; i < n; i++) {
      if (!live[i]) continue;
      const mi = VX[i] !== 0 || VY[i] !== 0;
      for (let j = i + 1; j < n; j++) {
        if (!live[j]) continue;
        if (!mi && VX[j] === 0 && VY[j] === 0) continue;
        const dx = X[j] - X[i], dy = Y[j] - Y[i];
        const rr = R[i] + R[j];
        const d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d, ny = dy / d;
        const rel = (VX[i] - VX[j]) * nx + (VY[i] - VY[j]) * ny; // closing speed along normal
        const inv = 1 / M[i] + 1 / M[j];
        // separate the overlap, split by inverse mass
        const over = rr - d;
        X[i] -= nx * over * (1 / M[i]) / inv; Y[i] -= ny * over * (1 / M[i]) / inv;
        X[j] += nx * over * (1 / M[j]) / inv; Y[j] += ny * over * (1 / M[j]) / inv;
        if (rel <= 0) continue;
        const jimp = (1 + E_DISC) * rel / inv;
        VX[i] -= jimp * nx / M[i]; VY[i] -= jimp * ny / M[i];
        VX[j] += jimp * nx / M[j]; VY[j] += jimp * ny / M[j];
        if (firstHit < 0 && (i === STRIKER || j === STRIKER)) firstHit = i === STRIKER ? j : i;
      }
    }
    moving = false;
    for (let i = 0; i < n; i++) if (live[i] && (VX[i] !== 0 || VY[i] !== 0)) { moving = true; break; }
    if (record && (step % FRAME_EVERY === 0 || !moving)) {
      const f = [];
      for (let i = 0; i < n; i++) {
        let fx, fy;
        if (live[i]) { fx = Math.round(X[i] * 10000); fy = Math.round(Y[i] * 10000); }
        else {
          const pk = pocketed.find((q) => q.i === i);
          if (!pk) continue; // pocketed before the shot
          fx = -1; fy = pk.pocket;
        }
        if (fx !== lastRec[i * 2] || fy !== lastRec[i * 2 + 1]) {
          f.push(i, fx, fy); lastRec[i * 2] = fx; lastRec[i * 2 + 1] = fy;
        }
      }
      frames.push(f);
    }
  }
  if (step >= STEP_CAP) for (let i = 0; i < n; i++) { VX[i] = 0; VY[i] = 0; }

  const pos = [];
  for (let i = 0; i < n; i++) pos.push(live[i] ? [Math.round(X[i] * 1e6) / 1e6, Math.round(Y[i] * 1e6) / 1e6] : null);
  let outFrames = null, frameMs = FRAME_EVERY * DT * 1000;
  if (record) {
    outFrames = frames;
    // decimate long shots: merge consecutive sparse frames (later entries win)
    while (outFrames.length > FRAME_CAP) {
      const merged = [];
      for (let k = 0; k < outFrames.length; k += 2) {
        if (k + 1 >= outFrames.length) { merged.push(outFrames[k]); break; }
        const a = outFrames[k], b = outFrames[k + 1];
        const m = new Map();
        for (let q = 0; q < a.length; q += 3) m.set(a[q], [a[q + 1], a[q + 2]]);
        for (let q = 0; q < b.length; q += 3) m.set(b[q], [b[q + 1], b[q + 2]]);
        const f = [];
        for (const [i, [fx, fy]] of [...m.entries()].sort((p, q) => p[0] - q[0])) f.push(i, fx, fy);
        merged.push(f);
      }
      outFrames = merged;
      frameMs *= 2;
    }
  }
  return { pos, pocketed, steps: step, frames: outFrames, frameMs, wallHits, firstHit };
}

// Opening arrangement: queen in the centre, a ring of 6 around it, a ring of 12 outside.
// Colours alternate in both rings (3 + 6 of each). Index 0..8 white, 9..17 black, 18 queen.
export function openingPieces() {
  const g = 0.0004; // tiny gap so nothing starts overlapping
  const d1 = 2 * COIN_R + g;
  const out = new Array(19);
  out[18] = { c: 'q', x: 0.5, y: 0.5 };
  let w = 0, b = 9;
  const put = (c, x, y) => {
    const idx = c === 'w' ? w++ : b++;
    out[idx] = { c, x: Math.round(x * 1e6) / 1e6, y: Math.round(y * 1e6) / 1e6 };
  };
  // hex directions at 30 + 60k degrees so a white sits towards each player
  for (let k = 0; k < 6; k++) {
    const [c, s] = dirFromDeg(90 + 60 * k);
    put(k % 2 ? 'b' : 'w', 0.5 + c * d1, 0.5 - s * d1);
  }
  for (let k = 0; k < 6; k++) {
    const [c, s] = dirFromDeg(90 + 60 * k);
    put(k % 2 ? 'w' : 'b', 0.5 + c * 2 * d1, 0.5 - s * 2 * d1);
    const [c2, s2] = dirFromDeg(120 + 60 * k);
    const r = d1 * 1.7320508075688772;
    put(k % 2 ? 'b' : 'w', 0.5 + c2 * r, 0.5 - s2 * r);
  }
  return out.map((p) => ({ ...p, p: false }));
}

// A free spot as close as possible to the centre (for returned pieces).
export function freeSpotNear(pieces, cx = 0.5, cy = 0.5, r = COIN_R) {
  const ok = (x, y) => {
    for (const p of pieces) {
      if (p.p) continue;
      const dx = p.x - x, dy = p.y - y;
      if (dx * dx + dy * dy < (COIN_R + r + 0.0004) * (COIN_R + r + 0.0004)) return false;
    }
    return true;
  };
  if (ok(cx, cy)) return [cx, cy];
  for (let ring = 1; ring < 40; ring++) {
    const rad = ring * COIN_R * 0.75;
    const steps = 6 * ring;
    for (let k = 0; k < steps; k++) {
      const [c, s] = dirFromDeg((360 * k) / steps);
      const x = cx + c * rad, y = cy + s * rad;
      if (x < 0.1 || x > 0.9 || y < 0.1 || y > 0.9) continue;
      if (ok(x, y)) return [Math.round(x * 1e6) / 1e6, Math.round(y * 1e6) / 1e6];
    }
  }
  return [cx, cy];
}
