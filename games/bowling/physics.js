// Bowling physics: a deterministic top-down simulation of one ball down one lane, shared by the
// rules (server and offline games), the bot and the trainer. Inside the loop only + - * / and
// sqrt are used, and the launch direction comes from a fixed polynomial, so the same roll gives
// bit-identical results on every machine.
//
// Lane coordinates in metres: x across the lane (0 = centre, negative = the bowler's left),
// y down the lane from the foul line (0) to the head pin (18.29) and the pit beyond.
// The ball rolls with a little friction. Hook is a sideways push that is weak on the oiled front
// part of the lane and strong on the dry back end, so a hooking ball curves late, like a real one.
// Pins are discs. A pin that is hit hard enough topples: it then slides and spins out as a wider
// disc (a lying pin) and can take out other pins. A ball whose centre leaves the lane drops into
// the gutter and can no longer touch a pin.

export const LANE_HALF = 0.527;
export const LANE_LEN = 18.29;       // foul line to the head pin
export const OIL_LEN = 12.2;         // oil pattern length (the first two thirds)
export const DECK_Y = 17.4;          // where the pin deck (and the kickback walls) begin
export const PIT_Y = 19.45;          // past this, anything drops into the pit
export const KICK_X = 0.74;          // kickback walls either side of the pin deck
export const GUTTER_X = 0.64;        // where a gutter ball runs
export const BALL_R = 0.109;
export const PIN_R = 0.061;          // standing pin, at the belly
export const PIN_LYING_R = 0.085;    // a toppled pin sweeps a wider circle
export const BALL_M = 7.0;
export const PIN_M = 1.55;
export const E_BALL_PIN = 0.72;
export const E_PIN_PIN = 0.62;
export const E_KICK = 0.5;
export const FALL_V = 0.32;          // a pin knocked faster than this topples
export const PIN_DECEL = 2.6;        // a lying pin slides to a stop
export const BALL_DECEL = 0.12;
export const HOOK_A = 2.3;           // sideways m/s^2 at hook 1 on the dry back end
export const OIL_GRIP = 0.1;         // fraction of the hook on the oil
export const V_MIN = 5.0;
export const V_SPAN = 4.5;           // speed 0..1 -> 5.0..9.5 m/s
export const X_MAX = 0.45;
export const ANGLE_MAX = 5;          // degrees either side of straight
export const DT = 1 / 240;
export const STEP_CAP = 240 * 7;
export const FRAME_EVERY = 8;        // 30 recorded frames a second
export const FRAME_MS = (1000 * FRAME_EVERY) / 240;
export const FRAME_CAP = 200;

const ROW = 0.2640;  // 12 in * cos 30
const HALF = 0.1524; // 6 in
// Pin spots 1..10 (index 0..9), seen from the bowler: 7 is the far left corner, 10 far right.
export const PINS = [
  [0, LANE_LEN],
  [-HALF, LANE_LEN + ROW], [HALF, LANE_LEN + ROW],
  [-2 * HALF, LANE_LEN + 2 * ROW], [0, LANE_LEN + 2 * ROW], [2 * HALF, LANE_LEN + 2 * ROW],
  [-3 * HALF, LANE_LEN + 3 * ROW], [-HALF, LANE_LEN + 3 * ROW], [HALF, LANE_LEN + 3 * ROW], [3 * HALF, LANE_LEN + 3 * ROW],
];

const PI = 3.141592653589793;
function sinSmall(x) {
  const x2 = x * x;
  return x * (1 - x2 / 6 * (1 - x2 / 20 * (1 - x2 / 42 * (1 - x2 / 72))));
}
function cosSmall(x) {
  const x2 = x * x;
  return 1 - x2 / 2 * (1 - x2 / 12 * (1 - x2 / 30 * (1 - x2 / 56)));
}
const r9 = (v) => Math.round(v * 1e9) / 1e9 + 0;
export const speedOf = (s) => V_MIN + V_SPAN * s;

// Launch velocity for an angle in degrees (small: |angle| <= ANGLE_MAX), 0 = straight down the lane.
export function launch(angle, speed) {
  const a = angle * PI / 180;
  const v = speedOf(speed);
  return [r9(sinSmall(a) * v), r9(cosSmall(a) * v)];
}

const mm = (v) => Math.round(v * 1000);

// Roll one ball. standing: 10 booleans (true = pin up). move: { x, angle, hook, speed }.
// Returns { down: [pin indices knocked down], gutter, steps, frames?, entry: { x, y } | null }.
// opts.frames records the animation: each frame [ballX, ballY, (pin, x, y, state)...] in mm,
// listing only pins that changed since the frame before. Pin state 1 = toppling, 2 = lying
// still, 3 = gone into the pit.
export function roll(standing, move, opts = {}) {
  const record = !!opts.frames;
  let bx = move.x, by = 0;
  let [bvx, bvy] = launch(move.angle, move.speed);
  const hook = move.hook;
  let gutter = false;
  let ballLive = true;
  let entry = null;
  const n = 10;
  const X = new Float64Array(n), Y = new Float64Array(n), VX = new Float64Array(n), VY = new Float64Array(n);
  const S = new Uint8Array(n); // 0 standing, 1 toppling (moving), 2 lying still, 3 pit, 4 absent
  for (let i = 0; i < n; i++) {
    X[i] = PINS[i][0]; Y[i] = PINS[i][1];
    S[i] = standing[i] ? 0 : 4;
  }
  const frames = [];
  const last = record ? new Int32Array(n * 3).fill(-1) : null;
  const rec = () => {
    const f = [mm(bx), mm(by)];
    for (let i = 0; i < n; i++) {
      if (S[i] === 0 || S[i] === 4) continue;
      const x = mm(X[i]), y = mm(Y[i]);
      const st = S[i];
      if (last[i * 3] === x && last[i * 3 + 1] === y && last[i * 3 + 2] === st) continue;
      last[i * 3] = x; last[i * 3 + 1] = y; last[i * 3 + 2] = st;
      f.push(i, x, y, st);
    }
    frames.push(f);
  };
  if (record) rec();
  const pinDv = PIN_DECEL * DT;
  const ballDv = BALL_DECEL * DT;
  let step = 0;
  let quiet = 0;
  while (step < STEP_CAP) {
    step++;
    // ball
    if (ballLive) {
      if (!gutter) {
        const grip = by < OIL_LEN ? OIL_GRIP : 1;
        bvx += hook * HOOK_A * grip * DT;
      }
      const sp = Math.sqrt(bvx * bvx + bvy * bvy);
      if (sp > ballDv) { const k = (sp - ballDv) / sp; bvx *= k; bvy *= k; } else { bvx = 0; bvy = 0; }
      bx += bvx * DT; by += bvy * DT;
      if (!gutter && (bx > LANE_HALF || bx < -LANE_HALF)) {
        gutter = true;
        bx = bx > 0 ? GUTTER_X : -GUTTER_X;
        bvy = Math.sqrt(bvx * bvx + bvy * bvy);
        bvx = 0;
      }
      if (entry === null && by >= LANE_LEN - 0.4 && !gutter) entry = { x: r9(bx), vx: r9(bvx), vy: r9(bvy) };
      if (by > PIT_Y || (bvx === 0 && bvy === 0)) ballLive = false;
    }
    // pins slide
    let moving = 0;
    for (let i = 0; i < n; i++) {
      if (S[i] !== 1) continue;
      const vx = VX[i], vy = VY[i];
      const sp = Math.sqrt(vx * vx + vy * vy);
      if (sp <= pinDv) { VX[i] = 0; VY[i] = 0; S[i] = 2; continue; }
      const k = (sp - pinDv) / sp;
      VX[i] = vx * k; VY[i] = vy * k;
      X[i] += VX[i] * DT; Y[i] += VY[i] * DT;
      moving++;
      if (Y[i] > PIT_Y || Y[i] < DECK_Y - 1.5) { S[i] = 3; VX[i] = 0; VY[i] = 0; continue; }
      if (X[i] > KICK_X && VX[i] > 0) { X[i] = KICK_X; VX[i] = -VX[i] * E_KICK; }
      else if (X[i] < -KICK_X && VX[i] < 0) { X[i] = -KICK_X; VX[i] = -VX[i] * E_KICK; }
    }
    // ball against pins
    if (ballLive && !gutter && by > LANE_LEN - 0.5) {
      for (let i = 0; i < n; i++) {
        const st = S[i];
        if (st > 2) continue;
        const r = BALL_R + (st === 0 ? PIN_R : PIN_LYING_R);
        const dx = X[i] - bx, dy = Y[i] - by;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r * r || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d, ny = dy / d;
        const vrel = (bvx - VX[i]) * nx + (bvy - VY[i]) * ny;
        if (vrel > 0) {
          const j = (1 + E_BALL_PIN) * vrel / (1 / BALL_M + 1 / PIN_M);
          bvx -= j / BALL_M * nx; bvy -= j / BALL_M * ny;
          VX[i] += j / PIN_M * nx; VY[i] += j / PIN_M * ny;
          S[i] = 1;
        }
        const push = r - d;
        X[i] += nx * push; Y[i] += ny * push;
      }
    }
    // pins against pins
    for (let i = 0; i < n; i++) {
      const si = S[i];
      if (si > 2) continue;
      for (let k = i + 1; k < n; k++) {
        const sk = S[k];
        if (sk > 2) continue;
        if (si !== 1 && sk !== 1) continue; // nothing moving between these two
        const r = (si === 0 ? PIN_R : PIN_LYING_R) + (sk === 0 ? PIN_R : PIN_LYING_R);
        const dx = X[k] - X[i], dy = Y[k] - Y[i];
        const d2 = dx * dx + dy * dy;
        if (d2 >= r * r || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d, ny = dy / d;
        const vrel = (VX[i] - VX[k]) * nx + (VY[i] - VY[k]) * ny;
        if (vrel > 0) {
          const j = (1 + E_PIN_PIN) * vrel / (2 / PIN_M);
          const ix = VX[i] - j / PIN_M * nx, iy = VY[i] - j / PIN_M * ny;
          const kx = VX[k] + j / PIN_M * nx, ky = VY[k] + j / PIN_M * ny;
          // a pin that is only brushed stays standing and does not move
          const iUp = si !== 1 && ix * ix + iy * iy < FALL_V * FALL_V;
          const kUp = sk !== 1 && kx * kx + ky * ky < FALL_V * FALL_V;
          if (!iUp) { VX[i] = ix; VY[i] = iy; S[i] = 1; }
          if (!kUp) { VX[k] = kx; VY[k] = ky; S[k] = 1; }
          const push = r - d;
          if (!iUp && !kUp) { X[i] -= nx * push / 2; Y[i] -= ny * push / 2; X[k] += nx * push / 2; Y[k] += ny * push / 2; }
          else if (!kUp) { X[k] += nx * push; Y[k] += ny * push; }
          else if (!iUp) { X[i] -= nx * push; Y[i] -= ny * push; }
        }
      }
    }
    if (record && step % FRAME_EVERY === 0) rec();
    if (!ballLive && moving === 0) { quiet++; if (quiet > 6) break; } else quiet = 0;
    // a gutter ball cannot touch a pin: without an animation to record, nothing more can happen
    if (!record && gutter && moving === 0) break;
  }
  if (record) rec();
  const down = [];
  for (let i = 0; i < n; i++) if (standing[i] && S[i] !== 0) down.push(i);
  const out = { down, gutter, steps: step, entry };
  if (record) {
    let fr = frames;
    let every = FRAME_MS;
    if (fr.length > FRAME_CAP) {
      // decimate, keeping every pin change (merge the dropped frames into the kept one)
      const k = Math.ceil(fr.length / FRAME_CAP);
      const merged = [];
      for (let i = 0; i < fr.length; i += k) {
        const group = fr.slice(i, i + k);
        const tail = group[group.length - 1];
        const pins = new Map();
        for (const g of group) for (let j = 2; j < g.length; j += 4) pins.set(g[j], [g[j + 1], g[j + 2], g[j + 3]]);
        const f = [tail[0], tail[1]];
        for (const [p, v] of pins) f.push(p, v[0], v[1], v[2]);
        merged.push(f);
      }
      fr = merged;
      every = FRAME_MS * k;
    }
    out.frames = fr;
    out.frameMs = Math.round(every * 100) / 100;
  }
  return out;
}

// Clamp and quantize a move to the grid every roll is played on.
export function quantize(m) {
  const q = (v, s, lo, hi) => Math.min(hi, Math.max(lo, Math.round(v / s) * s));
  const f = (v, d) => Number(v.toFixed(d)) + 0;
  return {
    x: f(q(m.x, 0.005, -X_MAX, X_MAX), 3),
    angle: f(q(m.angle, 0.05, -ANGLE_MAX, ANGLE_MAX), 2),
    hook: f(q(m.hook, 0.01, -1, 1), 2),
    speed: f(q(m.speed, 0.01, 0, 1), 2),
  };
}
