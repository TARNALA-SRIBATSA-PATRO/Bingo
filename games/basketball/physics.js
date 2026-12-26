// Basketball Shootout physics: a deterministic side-view simulation of one shot, shared by the
// rules (server and offline games), the bot and the trainer. Fixed time step; inside the loop only
// + - * / and sqrt are used, so the same shot gives the same flight every time.
//
// Coordinates in metres: x runs from the shooter's release point (x = 0) toward the hoop, whose
// centre is at x = d (the spot's distance); y is up from the floor. The hoop is seen side-on, so
// the rim is two points (front and back of the ring) and the backboard is a vertical plate.

export const G = 9.81;
export const DT = 1 / 240;
export const FRAME_EVERY = 8;                 // one recorded frame every 8 steps (30 per second)
export const FRAME_MS = (FRAME_EVERY * 1000) / 240;
export const T_MAX = 3.2;                     // seconds simulated at most
export const BALL_R = 0.12;
export const RIM_Y = 3.05;
export const RIM_R = 0.23;                    // hoop centre to the rim tube
export const TUBE_R = 0.01;
export const BOARD_GAP = 0.15;                // rim back to backboard face
export const BOARD_LO = 2.9;
export const BOARD_HI = 3.95;
export const RELEASE_Y = 2.25;                // jump-shot release height
export const ANGLE_MIN = 25;
export const ANGLE_MAX = 75;
export const SPEED_MIN = 5.5;                 // m/s at power 0
export const SPEED_SPAN = 5.5;                // m/s added at power 1
const E_RIM = 0.55;
const RIM_GRIP = 0.9;                         // tangential speed kept on a rim touch
const E_BOARD = 0.68;
const E_FLOOR = 0.72;
const FLOOR_GRIP = 0.86;
const NET_DRAG = 7;                           // per second while the ball is in the net

export const speedOf = (power) => SPEED_MIN + SPEED_SPAN * power;
const r3 = (v) => Math.round(v * 1000) / 1000 + 0;

export function geometry(d) {
  return {
    hoopX: d,
    front: [d - RIM_R, RIM_Y],
    back: [d + RIM_R, RIM_Y],
    boardX: d + RIM_R + BOARD_GAP,
    boardLo: BOARD_LO,
    boardHi: BOARD_HI,
  };
}

// One shot from distance d. angle in degrees above horizontal, power 0..1.
// opts.frames: record frames for the animation (the bot and trainer skip it).
// Returns { made, swish, bank, rims, frames, events, frameMs }.
export function simulate(d, angle, power, opts = {}) {
  const record = !!opts.frames;
  const geo = geometry(d);
  const a = (angle * Math.PI) / 180;
  const v = speedOf(power);
  let x = 0, y = RELEASE_Y;
  let vx = v * Math.cos(a), vy = v * Math.sin(a);
  const frames = record ? [[0, RELEASE_Y]] : null;
  const events = record ? [] : null;
  const hitR = BALL_R + TUBE_R;
  let made = false, rims = 0, bank = false, floors = 0, inNet = false;
  let lastRim = -99, lastBoard = -99;
  const steps = Math.round(T_MAX / DT);
  let afterFloor = 0;
  let step = 0;
  for (step = 1; step <= steps; step++) {
    const py = y;
    vy -= G * DT;
    if (inNet) {
      const k = 1 - NET_DRAG * DT;
      vx *= k; vy *= 1 - NET_DRAG * 0.35 * DT;
      vx += (geo.hoopX - x) * 6 * DT; // the net steers the ball to the middle
    }
    x += vx * DT;
    y += vy * DT;

    // rim: front and back of the ring as two small circles
    for (let k = 0; k < 2; k++) {
      const p = k === 0 ? geo.front : geo.back;
      const dx = x - p[0], dy = y - p[1];
      const dd = dx * dx + dy * dy;
      if (dd < hitR * hitR && dd > 1e-12) {
        const dist = Math.sqrt(dd);
        const nx = dx / dist, ny = dy / dist;
        const vn = vx * nx + vy * ny;
        if (vn < 0) {
          const tx = -ny, ty = nx;
          const vt = vx * tx + vy * ty;
          const nvn = -vn * E_RIM, nvt = vt * RIM_GRIP;
          vx = nvn * nx + nvt * tx;
          vy = nvn * ny + nvt * ty;
          if (step - lastRim > 6) { if (!made) rims++; if (record) events.push({ f: Math.floor(step / FRAME_EVERY), type: 'rim' }); }
          lastRim = step;
        }
        x = p[0] + nx * hitR;
        y = p[1] + ny * hitR;
      }
    }

    // backboard face (ball coming from the court side)
    if (x + BALL_R > geo.boardX && x < geo.boardX + 0.05) {
      if (y > geo.boardLo && y < geo.boardHi) {
        if (vx > 0) {
          vx = -vx * E_BOARD; vy *= 0.92;
          if (!made) bank = true;
          if (step - lastBoard > 6 && record) events.push({ f: Math.floor(step / FRAME_EVERY), type: 'board' });
          lastBoard = step;
        }
        x = geo.boardX - BALL_R;
      } else {
        // the board's top and bottom edges
        for (const ey of [geo.boardLo, geo.boardHi]) {
          const dx = x - geo.boardX, dy = y - ey;
          const dd = dx * dx + dy * dy;
          if (dd < BALL_R * BALL_R && dd > 1e-12) {
            const dist = Math.sqrt(dd);
            const nx = dx / dist, ny = dy / dist;
            const vn = vx * nx + vy * ny;
            if (vn < 0) { vx -= (1 + E_BOARD) * vn * nx; vy -= (1 + E_BOARD) * vn * ny; }
            x = geo.boardX + nx * BALL_R; y = ey + ny * BALL_R;
          }
        }
      }
    }

    // through the ring, going down, between the two rim points
    if (!made && py >= RIM_Y && y < RIM_Y && vy < 0 && x > geo.front[0] && x < geo.back[0]) {
      made = true; inNet = true;
      if (record) events.push({ f: Math.floor(step / FRAME_EVERY), type: 'net' });
    }
    if (inNet && y < RIM_Y - 0.5) inNet = false;

    // floor
    if (y < BALL_R) {
      y = BALL_R;
      if (vy < 0) {
        vy = -vy * E_FLOOR; vx *= FLOOR_GRIP; floors++;
        if (record && vy > 0.6) events.push({ f: Math.floor(step / FRAME_EVERY), type: 'floor' });
      }
    }
    if (record && step % FRAME_EVERY === 0) frames.push([r3(x), r3(y)]);
    if (floors >= 1) afterFloor++;
    // done: the shot is decided and the ball has bounced on the floor for a moment
    if (floors >= 1 && afterFloor > 120) break;
    if (!record && floors >= 1) break;
    if (!record && made && y < RIM_Y - 0.6) break;
  }
  if (record && frames.length && (frames[frames.length - 1][0] !== r3(x) || frames[frames.length - 1][1] !== r3(y))) frames.push([r3(x), r3(y)]);
  const swish = made && rims === 0 && !bank;
  return { made, swish, bank: made && bank, rims, frames, events, frameMs: FRAME_MS, steps: step };
}
