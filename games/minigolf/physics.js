// Mini Golf physics: one ball rolling on a hole (course.js), deterministic. Only + - * / and sqrt
// are used in the loop; directions come from a fixed polynomial (no Math.sin / Math.cos), so a putt
// gives bit-identical results on the server, in the bot and in the board's animation.
//
// A putt is { angle, power }: angle in degrees (0 = +x, 90 = +y, y is down), power in [0, 1].
// The windmill turns while the ball rolls; its starting angle comes from the turn clock (rules).

import { HOLES } from './course.js';

export const BALL_R = 0.022;
export const CUP_R = 0.036;
export const CAPTURE_V = 1.25; // faster than this over the cup and the ball rolls on
export const DT = 1 / 240;
export const STEP_CAP = 2400; // 10 s
export const FRAME_EVERY = 4;
export const VMAX = 2.6;
export const DECEL = 0.85;
export const DECEL_SAND = 3.4;
export const E_WALL = 0.72;
export const E_MILL = 0.6;
export const MILL_W = 0.012; // half thickness of a windmill sail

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

// Every wall segment of a hole: the outline's edges plus the extra walls.
const SEG_CACHE = new WeakMap();
export function segmentsOf(hole) {
  const hit = SEG_CACHE.get(hole);
  if (hit) return hit;
  const out = [];
  const o = hole.outline;
  for (let i = 0; i < o.length; i++) {
    const a = o[i], b = o[(i + 1) % o.length];
    out.push([a[0], a[1], b[0], b[1]]);
  }
  for (const w of hole.walls) out.push(w.slice());
  SEG_CACHE.set(hole, out);
  return out;
}

export function inside(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
// Does the move (ax, ay) -> (bx, by) cross the segment (cx, cy) - (dx, dy)?
function crosses(ax, ay, bx, by, cx, cy, dx, dy) {
  const d = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
  if (d === 0) return false;
  const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / d;
  const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d;
  return t > 0 && t <= 1 && u >= 0 && u <= 1;
}
const inRect = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

// Closest point on a segment to (px, py), written into out[0], out[1] (no allocation in the loop).
const CP = [0, 0];
function closest(px, py, x1, y1, x2, y2, out = CP) {
  const dx = x2 - x1, dy = y2 - y1;
  const L2 = dx * dx + dy * dy;
  let t = L2 > 0 ? ((px - x1) * dx + (py - y1) * dy) / L2 : 0;
  if (t < 0) t = 0; else if (t > 1) t = 1;
  out[0] = x1 + dx * t; out[1] = y1 + dy * t;
  return out;
}

// Is (x, y) a fair place for a ball to rest (on the green, clear of walls, posts and water)?
export function restOk(hole, x, y) {
  if (!inside(hole.outline, x, y)) return false;
  for (const w of hole.water) if (inRect(w, x, y)) return false;
  for (const s of segmentsOf(hole)) {
    const c = closest(x, y, s[0], s[1], s[2], s[3]);
    if ((x - c[0]) ** 2 + (y - c[1]) ** 2 < BALL_R * BALL_R * 0.98) return false;
  }
  for (const [px, py, pr] of hole.posts) if ((x - px) ** 2 + (y - py) ** 2 < (pr + BALL_R) ** 2 * 0.98) return false;
  return true;
}

// Windmill sail angle (degrees) after `ms` of turning from `start`.
export function millAngle(mill, start, ms) {
  return start + 360 * ms / mill.periodMs;
}

// Roll one putt to rest.
//   hole: a HOLES entry (or its index), x, y: the ball, angle, power: the putt,
//   millStart: the windmill angle when the putt is struck (degrees), opts.frames: record frames.
// Returns { x, y, holed, water: null | [x, y], steps, frames, frameMs, wallHits, millHits }
export function simulate(holeIn, x, y, angle, power, millStart = 0, opts = {}) {
  const hole = typeof holeIn === 'number' ? HOLES[holeIn] : holeIn;
  const record = !!opts.frames;
  const segs = segmentsOf(hole);
  const posts = hole.posts;
  const mill = hole.mill || null;
  const [c, s] = dirFromDeg(angle);
  let vx = c * VMAX * power, vy = s * VMAX * power;
  let X = x, Y = y;
  const frames = record ? [[Math.round(X * 10000), Math.round(Y * 10000)]] : null;
  let step = 0, wallHits = 0, millHits = 0;
  let holed = false, water = null;
  const [cupX, cupY] = hole.cup;
  const millArms = mill ? mill.arms : 0;
  const millOmega = mill ? 2 * PI * 1000 / mill.periodMs : 0; // radians per second
  while (step < STEP_CAP) {
    step++;
    const PX = X, PY = Y;
    // slopes and friction
    let ax = 0, ay = 0;
    for (const r of hole.ramps) if (inRect(r, X, Y)) { ax += r.ax; ay += r.ay; }
    let dec = DECEL;
    for (const r of hole.sand) if (inRect(r, X, Y)) { dec = DECEL_SAND; break; }
    vx += ax * DT; vy += ay * DT;
    const sp = Math.sqrt(vx * vx + vy * vy);
    const dv = dec * DT;
    const slope = ax !== 0 || ay !== 0;
    if (sp <= dv) {
      vx = 0; vy = 0;
      // a ball resting on a slope steeper than the friction keeps rolling
      if (!slope || Math.sqrt(ax * ax + ay * ay) <= dec) break;
    } else {
      const k = (sp - dv) / sp;
      vx *= k; vy *= k;
    }
    if (vx > VMAX) vx = VMAX; else if (vx < -VMAX) vx = -VMAX;
    if (vy > VMAX) vy = VMAX; else if (vy < -VMAX) vy = -VMAX;
    X += vx * DT; Y += vy * DT;
    // windmill sails: segments from the hub turning at a steady rate
    if (mill && (X - mill.cx) * (X - mill.cx) + (Y - mill.cy) * (Y - mill.cy) < (mill.len + BALL_R + MILL_W) * (mill.len + BALL_R + MILL_W)) {
      const ang = millStart + 360 * (step * DT * 1000) / mill.periodMs;
      for (let k = 0; k < millArms; k++) {
        const [ux, uy] = dirFromDeg(ang + k * 360 / millArms);
        const x1 = mill.cx + ux * mill.hub, y1 = mill.cy + uy * mill.hub;
        const x2 = mill.cx + ux * mill.len, y2 = mill.cy + uy * mill.len;
        closest(X, Y, x1, y1, x2, y2);
        const cx = CP[0], cy = CP[1];
        const dx = X - cx, dy = Y - cy;
        const d2 = dx * dx + dy * dy;
        const rr = BALL_R + MILL_W;
        if (d2 >= rr * rr || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d, ny = dy / d;
        X = cx + nx * rr; Y = cy + ny * rr;
        // the sail's own speed at the contact point (omega x r)
        const bx = -millOmega * (cy - mill.cy), by = millOmega * (cx - mill.cx);
        const rvx = vx - bx, rvy = vy - by;
        const vn = rvx * nx + rvy * ny;
        if (vn < 0) {
          vx = rvx - (1 + E_MILL) * vn * nx + bx;
          vy = rvy - (1 + E_MILL) * vn * ny + by;
          millHits++;
        }
      }
    }
    // walls (segments; the end points make the corners round)
    for (let i = 0; i < segs.length; i++) {
      const g = segs[i];
      closest(X, Y, g[0], g[1], g[2], g[3]);
      const cx = CP[0], cy = CP[1];
      const dx = X - cx, dy = Y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= BALL_R * BALL_R || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d, ny = dy / d;
      X = cx + nx * BALL_R; Y = cy + ny * BALL_R;
      const vn = vx * nx + vy * ny;
      if (vn < 0) { vx -= (1 + E_WALL) * vn * nx; vy -= (1 + E_WALL) * vn * ny; wallHits++; }
    }
    for (let i = 0; i < posts.length; i++) {
      const [px, py, pr] = posts[i];
      const dx = X - px, dy = Y - py;
      const d2 = dx * dx + dy * dy;
      const rr = pr + BALL_R;
      if (d2 >= rr * rr || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d, ny = dy / d;
      X = px + nx * rr; Y = py + ny * rr;
      const vn = vx * nx + vy * ny;
      if (vn < 0) { vx -= (1 + E_WALL) * vn * nx; vy -= (1 + E_WALL) * vn * ny; wallHits++; }
    }
    // Nothing may carry the ball across a wall in one step (a sail squeezing it against a wall end,
    // say): if the step crossed a wall line, go back to where the step began and bounce off it.
    for (let i = 0; i < segs.length; i++) {
      const g = segs[i];
      if (!crosses(PX, PY, X, Y, g[0], g[1], g[2], g[3])) continue;
      X = PX; Y = PY;
      let nx = -(g[3] - g[1]), ny = g[2] - g[0];
      const nl = Math.sqrt(nx * nx + ny * ny);
      nx /= nl; ny /= nl;
      if ((PX - g[0]) * nx + (PY - g[1]) * ny < 0) { nx = -nx; ny = -ny; }
      const vn = vx * nx + vy * ny;
      if (vn < 0) { vx -= (1 + E_WALL) * vn * nx; vy -= (1 + E_WALL) * vn * ny; }
      break;
    }
    if (!inside(hole.outline, X, Y)) { X = PX; Y = PY; vx = -vx * 0.5; vy = -vy * 0.5; }
    // water
    let wet = false;
    for (const w of hole.water) if (inRect(w, X, Y)) { wet = true; break; }
    if (wet) { water = [r6(X), r6(Y)]; vx = 0; vy = 0; }
    // cup
    const cdx = X - cupX, cdy = Y - cupY;
    if (!wet && cdx * cdx + cdy * cdy < CUP_R * CUP_R && vx * vx + vy * vy < CAPTURE_V * CAPTURE_V) {
      holed = true; X = cupX; Y = cupY; vx = 0; vy = 0;
    }
    if (record && (step % FRAME_EVERY === 0 || holed || wet)) frames.push([Math.round(X * 10000), Math.round(Y * 10000)]);
    if (holed || wet) break;
    if (vx === 0 && vy === 0 && !slope) break;
  }
  if (record) frames.push([Math.round(X * 10000), Math.round(Y * 10000)]);
  return { x: r6(X), y: r6(Y), holed, water, steps: step, frames, frameMs: FRAME_EVERY * DT * 1000, wallHits, millHits };
}
