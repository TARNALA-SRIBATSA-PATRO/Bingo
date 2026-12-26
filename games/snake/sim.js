// Snake Trail: the deterministic simulation (shared by the server, the browser and the tests).
//
// The snake waits for the first direction (at most HOLD ticks) before it sets off.
// A grid snake that moves one cell every `p` ticks (60 ticks per second); p starts at 9 and drops by
// one every 5 fruits down to 4. Swipes or arrow keys queue up to two turns; turning straight back
// is ignored. Walls on: hitting the edge ends the game; walls off: the snake comes out on the other
// side. Running into yourself always ends the game.
//
// Fruit comes from a sequence fixed by the seed, the same for everyone in a race: fruit k lands on
// cell hash(seed, k), or the next free cell after it in reading order when the snake is there.
// Every 6th fruit is followed by a bonus sweet for 6 seconds; its worth drops as it waits.
//
// Inputs: L R U D (no argument). Sim fields: t tick, al alive, e end reason ('' | 'crash' | 'time'
// | 'full'), sc score, b body cells head first (cell = y * W + x), d direction (0 up, 1 right,
// 2 down, 3 left), q queued directions, mv ticks to the next move, p ticks per move, n fruits eaten,
// g cells still to grow, hold ticks left waiting for the first direction, f fruit cell, k next fruit index, bx bonus cell (-1 none), bt bonus ticks
// left, wl walls (1/0), sd seed.
import { hash32 } from '../arcade/core.js';

export const W = 17;
export const H = 21;
export const CELLS = W * H;
export const P0 = 9;
export const PMIN = 4;
export const HOLD = 300; // 5 s
export const SPEEDUP_EVERY = 5;
export const BONUS_EVERY = 6;
export const BONUS_T = 360;
export const FRUIT_PTS = 10;
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
const CODE_DIR = { U: 0, R: 1, D: 2, L: 3 };

export const OPTIONS = { walls: { values: ['on', 'off'], default: 'on' } };

function freeFrom(sim, cell) {
  const occ = new Uint8Array(CELLS);
  for (const c of sim.b) occ[c] = 1;
  if (sim.f >= 0) occ[sim.f] = 1;
  if (sim.bx >= 0) occ[sim.bx] = 1;
  for (let i = 0; i < CELLS; i++) {
    const c = (cell + i) % CELLS;
    if (!occ[c]) return c;
  }
  return -1;
}

// Where fruit k lands for this seed (before avoiding the snake).
export const fruitSpot = (seed, k) => hash32(seed ^ 0x5a17, k) % CELLS;

function placeFruit(sim) {
  sim.f = -1;
  sim.f = freeFrom(sim, fruitSpot(sim.sd, sim.k));
  sim.k += 1;
}

export function init(seed, opts = {}) {
  const x = Math.floor(W / 2);
  const y = H - 6;
  const sim = {
    t: 0, al: 1, e: '', sc: 0,
    b: [y * W + x, (y + 1) * W + x, (y + 2) * W + x],
    d: 0, q: [], hold: HOLD, mv: P0, p: P0, n: 0, g: 0, f: -1, k: 0, bx: -1, bt: 0,
    wl: opts.walls === 'off' ? 0 : 1, sd: seed >>> 0,
  };
  placeFruit(sim);
  return sim;
}

export const speedLevel = (sim) => P0 - sim.p + 1;
export const bonusWorth = (sim) => 20 + Math.ceil(sim.bt / 60) * 5;

export function nextCell(sim, cell, d) {
  let x = (cell % W) + DX[d];
  let y = Math.floor(cell / W) + DY[d];
  if (x < 0 || x >= W || y < 0 || y >= H) {
    if (sim.wl) return -1;
    x = (x + W) % W;
    y = (y + H) % H;
  }
  return y * W + x;
}

export function step(sim, inputs, ev) {
  if (!sim.al) return;
  sim.t += 1;
  for (const [c] of inputs) {
    const d = CODE_DIR[c];
    if (d === undefined) continue;
    const last = sim.q.length ? sim.q[sim.q.length - 1] : sim.d;
    // Any direction but straight back sets a waiting snake off, including the one it faces.
    if (sim.hold > 0 && d !== (sim.d + 2) % 4) sim.hold = 0;
    if (d === last || d === (last + 2) % 4 || sim.q.length >= 2) continue;
    sim.q.push(d);
    if (ev) ev.push(['turn']);
  }
  if (sim.bt > 0) {
    sim.bt -= 1;
    if (sim.bt === 0) { sim.bx = -1; if (ev) ev.push(['bonusGone']); }
  }
  if (sim.hold > 0) { sim.hold -= 1; return; }
  sim.mv -= 1;
  if (sim.mv > 0) return;
  sim.mv = sim.p;
  if (sim.q.length) sim.d = sim.q.shift();
  const head = nextCell(sim, sim.b[0], sim.d);
  if (head < 0) { sim.al = 0; sim.e = 'crash'; if (ev) ev.push(['crash', sim.b[0]]); return; }
  // The tail moves away this step unless the snake is growing.
  const growing = sim.g > 0;
  const n = sim.b.length - (growing ? 0 : 1);
  for (let i = 0; i < n; i++) {
    if (sim.b[i] === head) { sim.al = 0; sim.e = 'crash'; if (ev) ev.push(['crash', head]); return; }
  }
  sim.b.unshift(head);
  if (growing) sim.g -= 1; else sim.b.pop();
  if (head === sim.f) {
    sim.n += 1;
    sim.sc += FRUIT_PTS + speedLevel(sim) * 2;
    sim.g += 1;
    if (sim.n % SPEEDUP_EVERY === 0 && sim.p > PMIN) { sim.p -= 1; if (ev) ev.push(['faster']); }
    if (sim.n % BONUS_EVERY === 0) {
      sim.bx = -1;
      sim.bx = freeFrom(sim, hash32(sim.sd ^ 0xb0b, sim.n) % CELLS);
      sim.bt = sim.bx >= 0 ? BONUS_T : 0;
    }
    if (ev) ev.push(['eat', head]);
    placeFruit(sim);
    if (sim.f < 0) { sim.al = 0; sim.e = 'full'; return; }
  } else if (head === sim.bx) {
    sim.sc += bonusWorth(sim);
    sim.g += 2;
    sim.bx = -1;
    sim.bt = 0;
    if (ev) ev.push(['bonus', head]);
  }
}

export default {
  id: 'snake',
  salt: 0x5a7e,
  codes: 'LRUD',
  argCodes: '',
  options: OPTIONS,
  init,
  step,
  noClinch: true, // scores only go up; the last player still going plays on for their own best
  rank: (s) => [s.sc, s.b.length],
  clone: (s) => ({ ...s, b: s.b.slice(), q: s.q.slice() }),
};
