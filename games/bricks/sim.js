// Brick Breaker: the deterministic simulation (shared by the server, the browser and the tests).
//
// A 360 x 540 field at 60 ticks per second. The paddle glides towards a target x (input X) with an
// ease and a top speed. Balls move in sub-steps of at most SUB units, far less than their radius
// plus a brick or the paddle, so nothing tunnels; the paddle is swept across the same sub-steps.
// The angle off the paddle depends on where the ball lands. Speed ramps with paddle hits and
// levels. Broken bricks sometimes drop a power-up (from the sim's own random numbers).
//
// Inputs: X<n> paddle target x (clamped), S launch or release held balls, K fire (laser only).
// Sim fields: t tick, al alive, e end reason ('' | 'over' | 'time'), sc score, sd seed, r random
// state, pc pace (0..2), lv level, lives, g brick grid, left breakable bricks, px paddle centre,
// pp paddle x a tick ago, tx target, b balls { x, y, dx, dy (unit vector), st stuck, o offset on
// the paddle, a ticks stuck }, dr falling power-ups { x, y, k }, bl laser bolts { x, y }, wide /
// slow / cat / las ticks left, cd laser cooldown, hits paddle hits this life, idle ticks without a
// paddle or brick hit.
import { rnd, dsin, dcos, clamp } from '../arcade/core.js';
import { COLS, ROWS, STEEL, makeLayout, breakable } from './layouts.js';

export { COLS, ROWS, STEEL };
export const W = 360;
export const H = 540;
export const BW = W / COLS;
export const BH = 18;
export const GTOP = 46;
export const BR = 6;                 // ball radius
export const PY = 500;               // paddle top
export const PH = 11;
export const HW = 34;                // paddle half width
export const HW_WIDE = 54;
export const PVMAX = 18;             // paddle top speed per tick
export const PEASE = 0.4;
export const VMAX = 9;               // ball top speed per tick
export const SUB = 2;
export const MAX_ANGLE = 1.05;       // radians from straight up off the paddle
export const LIVES = 3;
export const MAX_LIVES = 5;
export const MAX_BALLS = 8;
export const DROP_V = 2.2;
export const DROP_CHANCE = 0.17;
export const AUTO_LAUNCH = 360;
export const AUTO_RELEASE = 150;
export const WIDE_T = 900;
export const SLOW_T = 600;
export const CATCH_T = 900;
export const LASER_T = 600;
export const COOLDOWN = 16;
export const BOLT_V = 10;
export const PACE = [4.2, 5.0, 5.8];
export const PACES = ['calm', 'normal', 'fast'];
export const KINDS = ['wide', 'multi', 'slow', 'catch', 'laser', 'life'];
const WEIGHTS = [26, 24, 18, 14, 14, 4];

export const OPTIONS = { pace: { values: PACES, default: 'normal' } };

export const halfWidth = (sim) => (sim.wide > 0 ? HW_WIDE : HW);
export function ballSpeed(sim) {
  const v = Math.min(VMAX, PACE[sim.pc] + Math.min(1.8, (sim.lv - 1) * 0.3) + Math.min(1.8, sim.hits * 0.03));
  return sim.slow > 0 ? v * 0.65 : v;
}

const stuckBall = (sim, o = 8) => ({ x: clamp(sim.px + o, BR, W - BR), y: PY - BR, dx: 0, dy: -1, st: 1, o, a: 0 });

// Direction off the paddle for an offset from its centre (u = -1 left edge .. 1 right edge).
export function paddleDir(u) {
  let a = clamp(u, -1, 1) * MAX_ANGLE;
  if (a < 0.07 && a > -0.07) a = a < 0 ? -0.07 : 0.07;
  return { dx: dsin(a), dy: -dcos(a) };
}

// Keeps the ball from going nearly flat.
function steer(ball) {
  if (ball.dy < 0.3 && ball.dy > -0.3) {
    ball.dy = ball.dy < 0 ? -0.3 : 0.3;
    ball.dx = (ball.dx < 0 ? -1 : 1) * Math.sqrt(1 - ball.dy * ball.dy);
  }
}

export function init(seed, opts = {}) {
  const g = makeLayout(seed >>> 0, 1);
  const pc = PACES.indexOf(opts.pace);
  const sim = {
    t: 0, al: 1, e: '', sc: 0, sd: seed >>> 0, r: (seed ^ 0x6b1c) | 0, pc: pc < 0 ? 1 : pc,
    lv: 1, lives: LIVES, g, left: breakable(g), px: W / 2, pp: W / 2, tx: W / 2,
    b: [], dr: [], bl: [], wide: 0, slow: 0, cat: 0, las: 0, cd: 0, hits: 0, idle: 0,
  };
  sim.b.push(stuckBall(sim));
  return sim;
}

function clearPowers(sim) {
  sim.wide = 0; sim.slow = 0; sim.cat = 0; sim.las = 0; sim.cd = 0; sim.hits = 0; sim.idle = 0;
  sim.dr = []; sim.bl = [];
}

function release(sim, ball, ev) {
  const d = paddleDir(ball.o / (halfWidth(sim) + BR));
  ball.dx = d.dx; ball.dy = d.dy; ball.st = 0; ball.a = 0;
  if (ev) ev.push(['launch']);
}

function dropFrom(sim, i, ev) {
  if (sim.dr.length >= 3 || rnd(sim) >= DROP_CHANCE) return;
  let n = rnd(sim) * 100;
  let k = 0;
  while (k < KINDS.length - 1 && n >= WEIGHTS[k]) { n -= WEIGHTS[k]; k++; }
  const d = { x: (i % COLS) * BW + BW / 2, y: GTOP + Math.floor(i / COLS) * BH + BH / 2, k };
  sim.dr.push(d);
  if (ev) ev.push(['drop', d.x, d.y, k]);
}

// One hit on brick i.
function damage(sim, i, ev) {
  const hp = sim.g[i];
  if (hp === STEEL) { if (ev) ev.push(['steel', i]); return; }
  sim.idle = 0;
  sim.g[i] = hp - 1;
  if (hp > 1) { sim.sc += 5; if (ev) ev.push(['hit', i, hp - 1]); return; }
  sim.sc += 10 + 5 * (sim.lv > 5 ? 5 : sim.lv - 1);
  sim.left -= 1;
  if (ev) ev.push(['break', i]);
  dropFrom(sim, i, ev);
}

// Ball against walls and bricks after a sub-step.
function collide(sim, ball, ev) {
  if (ball.x < BR) { ball.x = BR; ball.dx = Math.abs(ball.dx); if (ev) ev.push(['wall']); }
  else if (ball.x > W - BR) { ball.x = W - BR; ball.dx = -Math.abs(ball.dx); if (ev) ev.push(['wall']); }
  if (ball.y < BR) { ball.y = BR; ball.dy = Math.abs(ball.dy); if (ev) ev.push(['wall']); }
  if (ball.y + BR < GTOP || ball.y - BR > GTOP + ROWS * BH) return;
  const c0 = Math.max(0, Math.floor((ball.x - BR) / BW));
  const c1 = Math.min(COLS - 1, Math.floor((ball.x + BR) / BW));
  const r0 = Math.max(0, Math.floor((ball.y - BR - GTOP) / BH));
  const r1 = Math.min(ROWS - 1, Math.floor((ball.y + BR - GTOP) / BH));
  let best = -1; let bd = BR * BR; let bnx = 0; let bny = 0;
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      if (!sim.g[r * COLS + c]) continue;
      const nx = ball.x - clamp(ball.x, c * BW, (c + 1) * BW);
      const ny = ball.y - clamp(ball.y, GTOP + r * BH, GTOP + (r + 1) * BH);
      const d = nx * nx + ny * ny;
      if (d < bd) { bd = d; best = r * COLS + c; bnx = nx; bny = ny; }
    }
  }
  if (best < 0) return;
  const c = best % COLS; const r = Math.floor(best / COLS);
  const solid = (rr, cc) => rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS && sim.g[rr * COLS + cc] > 0;
  let useX = Math.abs(bnx) > Math.abs(bny);
  if (bnx === 0 && bny === 0) useX = false;
  // A face covered by a neighbour cannot be hit: bounce off the other axis.
  if (useX && solid(r, c + (bnx < 0 ? -1 : 1))) useX = false;
  else if (!useX && bny !== 0 && bnx !== 0 && solid(r + (bny < 0 ? -1 : 1), c)) useX = true;
  if (useX) {
    const s = bnx !== 0 ? (bnx < 0 ? -1 : 1) : (ball.dx > 0 ? -1 : 1);
    ball.x = s < 0 ? c * BW - BR : (c + 1) * BW + BR;
    ball.dx = s * Math.abs(ball.dx);
  } else {
    const s = bny !== 0 ? (bny < 0 ? -1 : 1) : (ball.dy > 0 ? -1 : 1);
    ball.y = s < 0 ? GTOP + r * BH - BR : GTOP + (r + 1) * BH + BR;
    ball.dy = s * Math.abs(ball.dy);
  }
  ball.x = clamp(ball.x, BR, W - BR);
  damage(sim, best, ev);
}

function hitPaddle(sim, ball, px, hw, ev) {
  if (ball.dy <= 0 || ball.y + BR < PY || ball.y > PY + PH / 2) return;
  const off = ball.x - px;
  if (off > hw + BR || off < -hw - BR) return;
  ball.y = PY - BR;
  sim.hits += 1;
  sim.idle = 0;
  if (sim.cat > 0) {
    ball.st = 1; ball.a = 0; ball.o = clamp(off, -hw, hw);
    ball.dx = 0; ball.dy = -1;
    if (ev) ev.push(['catch']);
    return;
  }
  const d = paddleDir(off / (hw + BR));
  ball.dx = d.dx; ball.dy = d.dy;
  if (ev) ev.push(['paddle', ball.x]);
}

function takePower(sim, k, ev) {
  const kind = KINDS[k];
  sim.sc += 40;
  if (kind === 'wide') sim.wide = WIDE_T;
  else if (kind === 'slow') sim.slow = SLOW_T;
  else if (kind === 'catch') { sim.cat = CATCH_T; sim.las = 0; }
  else if (kind === 'laser') { sim.las = LASER_T; sim.cat = 0; }
  else if (kind === 'life') { if (sim.lives < MAX_LIVES) sim.lives += 1; else sim.sc += 500; }
  else {
    const more = [];
    for (const b of sim.b) {
      const from = b.st ? paddleDir(b.o / (halfWidth(sim) + BR)) : b;
      for (const a of [-0.45, 0.45]) {
        if (sim.b.length + more.length >= MAX_BALLS) break;
        const s = dsin(a); const co = dcos(a);
        const n = { x: b.x, y: b.y, dx: from.dx * co - from.dy * s, dy: from.dx * s + from.dy * co, st: 0, o: 0, a: 0 };
        steer(n);
        more.push(n);
      }
    }
    for (const n of more) sim.b.push(n);
  }
  if (ev) ev.push(['power', k]);
}

function nextLevel(sim, ev) {
  sim.sc += 300 + 100 * sim.lives;
  sim.lv += 1;
  sim.g = makeLayout(sim.sd, sim.lv);
  sim.left = breakable(sim.g);
  clearPowers(sim);
  sim.b = [stuckBall(sim)];
  if (ev) ev.push(['level', sim.lv]);
}

function moveBolts(sim, ev) {
  let n = 0;
  for (const bolt of sim.bl) {
    let live = true;
    for (let k = 0; k < BOLT_V / 2 && live; k++) {
      bolt.y -= 2;
      if (bolt.y < 0) { live = false; break; }
      const r = Math.floor((bolt.y - GTOP) / BH);
      if (r < 0 || r >= ROWS) continue;
      const i = r * COLS + clamp(Math.floor(bolt.x / BW), 0, COLS - 1);
      if (sim.g[i]) { damage(sim, i, ev); live = false; }
    }
    if (live) sim.bl[n++] = bolt;
  }
  sim.bl.length = n;
}

export function step(sim, inputs, ev) {
  if (!sim.al) return;
  sim.t += 1;
  let launch = false;
  let fire = false;
  for (const [c, a] of inputs) {
    if (c === 'X' && Number.isFinite(a)) sim.tx = clamp(Math.round(a), 0, W);
    else if (c === 'S') launch = true;
    else if (c === 'K') fire = true;
  }
  if (sim.wide > 0) sim.wide -= 1;
  if (sim.slow > 0) sim.slow -= 1;
  if (sim.cat > 0) sim.cat -= 1;
  if (sim.las > 0) sim.las -= 1;
  if (sim.cd > 0) sim.cd -= 1;
  const hw = halfWidth(sim);

  // The paddle glides towards its target.
  const from = sim.px;
  const goal = clamp(sim.tx, hw, W - hw);
  const gap = goal - from;
  const move = gap < 0.6 && gap > -0.6 ? gap : clamp(gap * PEASE, -PVMAX, PVMAX);
  const to = clamp(from + move, hw, W - hw);
  sim.pp = from;
  sim.px = to;

  if (fire && sim.las > 0 && sim.cd === 0) {
    sim.bl.push({ x: to - hw + 7, y: PY }, { x: to + hw - 7, y: PY });
    sim.cd = COOLDOWN;
    if (ev) ev.push(['laser']);
  }

  // Held balls ride the paddle.
  for (const b of sim.b) {
    if (!b.st) continue;
    b.a += 1;
    b.o = clamp(b.o, -hw, hw);
    b.x = clamp(to + b.o, BR, W - BR);
    b.y = PY - BR;
    if (launch || b.a >= (sim.cat > 0 ? AUTO_RELEASE : AUTO_LAUNCH)) release(sim, b, ev);
  }

  const v = ballSpeed(sim);
  const n = Math.max(1, Math.floor(v / SUB) + 1);
  const h = v / n;
  for (let k = 1; k <= n; k++) {
    const px = from + ((to - from) * k) / n;
    for (const b of sim.b) {
      if (b.st || b.y > H + BR) continue;
      b.x += b.dx * h;
      b.y += b.dy * h;
      collide(sim, b, ev);
      hitPaddle(sim, b, px, hw, ev);
    }
    if (sim.left <= 0) break;
  }
  let m = 0;
  for (const b of sim.b) if (b.y <= H + BR) sim.b[m++] = b;
  sim.b.length = m;

  if (sim.bl.length) moveBolts(sim, ev);

  if (sim.dr.length) {
    let q = 0;
    const got = [];
    for (const d of sim.dr) {
      d.y += DROP_V;
      if (d.y + 7 >= PY && d.y - 7 <= PY + PH && d.x >= sim.px - hw - 12 && d.x <= sim.px + hw + 12) got.push(d.k);
      else if (d.y - 10 <= H) sim.dr[q++] = d;
    }
    sim.dr.length = q;
    for (const kind of got) takePower(sim, kind, ev);
  }

  if (sim.left <= 0) { nextLevel(sim, ev); return; }

  if (!sim.b.length) {
    sim.lives -= 1;
    clearPowers(sim);
    if (ev) ev.push(['lose']);
    if (sim.lives <= 0) { sim.al = 0; sim.e = 'over'; return; }
    sim.b.push(stuckBall(sim));
    return;
  }

  // A ball caught in a loop (between unbreakable bricks) gets a nudge.
  sim.idle += 1;
  if (sim.idle > 600) {
    sim.idle = 0;
    for (const b of sim.b) {
      if (b.st) continue;
      const a = (rnd(sim) - 0.5) * 0.9;
      const s = dsin(a); const c = dcos(a);
      const dx = b.dx * c - b.dy * s;
      b.dy = b.dx * s + b.dy * c;
      b.dx = dx;
      steer(b);
    }
  }
}

const copy = (o) => ({ ...o });

export default {
  id: 'bricks',
  salt: 0xb51c,
  codes: 'XSK',
  argCodes: 'X',
  options: OPTIONS,
  init,
  step,
  rank: (s) => [s.sc, s.lv],
  // The last player still going keeps their game, even when already ahead.
  noClinch: true,
  clone: (s) => ({ ...s, g: s.g.slice(), b: s.b.map(copy), dr: s.dr.map(copy), bl: s.bl.map(copy) }),
};
