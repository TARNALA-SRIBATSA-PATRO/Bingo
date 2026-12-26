// Gem Match: the deterministic simulation (shared by the server, the browser and the tests).
//
// An 8x8 board of 6 kinds (0 ruby, 1 emerald, 2 sapphire, 3 pearl, 4 ladoo, 5 jalebi). Swapping two
// neighbours must make a line of 3 or more, else it is refused (no move used). A tile is
// kind + 8 * special: 0 plain, 1 row clearer (made by 4 across), 2 column clearer (4 down), 3 bomb
// (5 in a line, or an L or T). A special goes off when it is cleared. Each cascade step multiplies
// the points. A board with no possible move is reshuffled.
//
// A move resolves over several ticks so it can be drawn: swap, then clear, fall, clear, ... Inputs
// are ignored until the board is still again.
//
// Input: M with argument cell * 2 + dir (dir 0 swaps with the right neighbour, 1 with the one
// below). Sim fields: t, al, e ('' | 'moves' | 'clear' | 'time'), sc, r rng, sd seed, md mode
// (0 levels, 1 endless), g board, ph phase (0 still, 1 swap, 2 clear, 3 fall), w ticks left, wf
// ticks of this phase, sa/sb swapped cells, cl cells being cleared, mk specials being made
// [[cell, tile]], dr rows each tile is falling, cs cascade step, it tick the board became still,
// mn moves made, ml moves left (-1 no limit), lv level, tg level score target, ls score this level,
// gk goal kind (-1 none), gn goal tiles still needed, rs reshuffles.
import { hash32, rndInt } from '../arcade/core.js';

export const N = 8;
export const CELLS = N * N;
export const KINDS = 6;
export const ROW = 1;
export const COL = 2;
export const BOMB = 3;
export const SWAP_T = 10;
export const CLEAR_T = 14;
export const FALL_BASE = 8;
export const FALL_PER = 3;
export const ENDLESS_MOVES = 40;
export const TILE_PTS = 10;
export const BONUS_MOVE = 50;
export const MAX_MULT = 8;
const MAX_CASCADE = 24;

export const OPTIONS = { mode: { values: ['levels', 'endless'], default: 'levels' } };

export const kindOf = (v) => (v < 0 ? -1 : v & 7);
export const specialOf = (v) => (v < 0 ? 0 : v >> 3);

// The two cells of a swap argument, or null when it points off the board.
export function swapCells(arg) {
  if (!Number.isInteger(arg) || arg < 0 || arg >= CELLS * 2) return null;
  const a = arg >> 1;
  const d = arg & 1;
  if (d === 0 && a % N === N - 1) return null;
  if (d === 1 && a >= CELLS - N) return null;
  return [a, a + (d ? N : 1)];
}

export function adjacent(a, b) {
  const d = Math.abs(a - b);
  return d === N || (d === 1 && Math.floor(a / N) === Math.floor(b / N));
}
export const swapArg = (a, b) => Math.min(a, b) * 2 + (Math.abs(a - b) === 1 ? 0 : 1);

// Is cell c part of a line of 3 or more?
function lineAt(g, c) {
  const k = kindOf(g[c]);
  if (k < 0) return false;
  const x = c % N;
  const y = (c - x) / N;
  let n = 1;
  for (let i = x - 1; i >= 0 && kindOf(g[y * N + i]) === k; i--) n++;
  for (let i = x + 1; i < N && kindOf(g[y * N + i]) === k; i++) n++;
  if (n >= 3) return true;
  n = 1;
  for (let i = y - 1; i >= 0 && kindOf(g[i * N + x]) === k; i--) n++;
  for (let i = y + 1; i < N && kindOf(g[i * N + x]) === k; i++) n++;
  return n >= 3;
}

export function isValidSwap(g, a, b) {
  if (g[a] < 0 || g[b] < 0 || kindOf(g[a]) === kindOf(g[b])) return false;
  const t = g[a]; g[a] = g[b]; g[b] = t;
  const ok = lineAt(g, a) || lineAt(g, b);
  g[b] = g[a]; g[a] = t;
  return ok;
}

export function validSwaps(g) {
  const out = [];
  for (let arg = 0; arg < CELLS * 2; arg++) {
    const c = swapCells(arg);
    if (c && isValidSwap(g, c[0], c[1])) out.push(arg);
  }
  return out;
}

export function hasMove(g) {
  for (let arg = 0; arg < CELLS * 2; arg++) {
    const c = swapCells(arg);
    if (c && isValidSwap(g, c[0], c[1])) return true;
  }
  return false;
}

// Lines of 3+ as { cells, dir (0 across, 1 down) }.
function runs(g) {
  const out = [];
  for (let dir = 0; dir < 2; dir++) {
    for (let i = 0; i < N; i++) {
      let j = 0;
      while (j < N) {
        const at = (p) => (dir ? p * N + i : i * N + p);
        const k = kindOf(g[at(j)]);
        let e = j + 1;
        while (e < N && k >= 0 && kindOf(g[at(e)]) === k) e++;
        if (k >= 0 && e - j >= 3) {
          const cells = [];
          for (let p = j; p < e; p++) cells.push(at(p));
          out.push({ cells, dir });
        }
        j = e;
      }
    }
  }
  return out;
}

export const hasMatch = (g) => runs(g).length > 0;

// Cells a special at c reaches.
function blast(c, sp, add) {
  const x = c % N;
  const y = (c - x) / N;
  if (sp === ROW) for (let i = 0; i < N; i++) add(y * N + i);
  else if (sp === COL) for (let i = 0; i < N; i++) add(i * N + x);
  else {
    for (let j = Math.max(0, y - 1); j <= Math.min(N - 1, y + 1); j++) {
      for (let i = Math.max(0, x - 1); i <= Math.min(N - 1, x + 1); i++) add(j * N + i);
    }
  }
}

// What one cascade step would do: null when there is no line, else { cl: cells cleared (sorted),
// mk: [[cell, tile]] specials made, fired: [[cell, special]] specials that go off }.
export function findClear(g, sa = -1, sb = -1) {
  const rs = runs(g);
  if (!rs.length) return null;
  // Lines sharing a cell are one group (L and T shapes).
  const group = rs.map((_, i) => i);
  const root = (i) => { while (group[i] !== i) i = group[i]; return i; };
  const owner = new Array(CELLS).fill(-1);
  rs.forEach((r, i) => {
    for (const c of r.cells) {
      if (owner[c] < 0) owner[c] = i;
      else group[root(i)] = root(owner[c]);
    }
  });
  const mk = [];
  for (let gi = 0; gi < rs.length; gi++) {
    if (root(gi) !== gi) continue;
    const mine = rs.filter((_, i) => root(i) === gi);
    let longest = mine[0];
    for (const r of mine) if (r.cells.length > longest.cells.length) longest = r;
    const cross = mine.some((r) => r.dir !== longest.dir);
    let sp = 0;
    if (longest.cells.length >= 5 || cross) sp = BOMB;
    else if (longest.cells.length === 4) sp = longest.dir ? COL : ROW;
    if (!sp) continue;
    const all = mine.flatMap((r) => r.cells);
    let at = -1;
    if (all.includes(sa)) at = sa;
    else if (all.includes(sb)) at = sb;
    else if (cross) at = all.find((c, i) => all.indexOf(c) !== i);
    if (at === undefined || at < 0) at = longest.cells[longest.cells.length >> 1];
    mk.push([at, kindOf(g[at]) + 8 * sp]);
  }
  const hit = new Uint8Array(CELLS);
  const queue = [];
  const add = (c) => { if (!hit[c] && g[c] >= 0) { hit[c] = 1; queue.push(c); } };
  for (const r of rs) for (const c of r.cells) add(c);
  const fired = [];
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q];
    const sp = specialOf(g[c]);
    if (sp) { fired.push([c, sp]); blast(c, sp, add); }
  }
  const cl = [];
  for (let c = 0; c < CELLS; c++) if (hit[c]) cl.push(c);
  return { cl, mk, fired };
}

export function stepPoints(found, cascade) {
  let p = found.cl.length * TILE_PTS;
  for (const [, v] of found.mk) p += specialOf(v) === BOMB ? 40 : 20;
  return p * Math.min(MAX_MULT, cascade);
}

// Removes the cleared cells (keeping new specials) and lets tiles fall. Holes at the top stay -1.
// Returns the rows each tile fell (new tiles are not filled here).
export function collapse(g, cl, mk) {
  for (const c of cl) g[c] = -1;
  for (const [c, v] of mk) g[c] = v;
  const dr = new Array(CELLS).fill(0);
  for (let x = 0; x < N; x++) {
    let to = N - 1;
    for (let y = N - 1; y >= 0; y--) {
      const v = g[y * N + x];
      if (v < 0) continue;
      g[y * N + x] = -1;
      g[to * N + x] = v;
      dr[to * N + x] = to - y;
      to--;
    }
  }
  return dr;
}

// A fresh board with no line and at least one move.
export function makeBoard(sim) {
  const g = new Array(CELLS);
  for (let tries = 0; tries < 100; tries++) {
    for (let c = 0; c < CELLS; c++) {
      const x = c % N;
      let k = rndInt(sim, KINDS);
      for (let n = 0; n < KINDS; n++) {
        const across = x >= 2 && kindOf(g[c - 1]) === k && kindOf(g[c - 2]) === k;
        const down = c >= 2 * N && kindOf(g[c - N]) === k && kindOf(g[c - 2 * N]) === k;
        if (!across && !down) break;
        k = (k + 1) % KINDS;
      }
      g[c] = k;
    }
    if (hasMove(g)) return g;
  }
  return g;
}

// The same tiles in a new order with no line and at least one move.
export function reshuffle(sim) {
  const g = sim.g.slice();
  for (let tries = 0; tries < 200; tries++) {
    for (let i = CELLS - 1; i > 0; i--) {
      const j = rndInt(sim, i + 1);
      const t = g[i]; g[i] = g[j]; g[j] = t;
    }
    if (!hasMatch(g) && hasMove(g)) { sim.g = g; return; }
  }
  sim.g = makeBoard(sim);
}

// Level goals from the seed. Level 1 asks for points only; later ones also for one kind of tile.
export function levelSpec(seed, lv) {
  return {
    moves: Math.max(16, 23 - (lv >> 1)),
    score: 700 + 350 * (lv - 1),
    kind: lv < 2 ? -1 : hash32(seed ^ 0x6e3a, lv) % KINDS,
    need: lv < 2 ? 0 : Math.min(45, 10 + 3 * lv),
  };
}

function startLevel(sim) {
  const s = levelSpec(sim.sd, sim.lv);
  sim.ml = s.moves;
  sim.tg = s.score;
  sim.ls = 0;
  sim.gk = s.kind;
  sim.gn = s.need;
}

export function init(seed, opts = {}) {
  const md = opts.mode === 'endless' ? 1 : 0;
  const sim = {
    t: 0, al: 1, e: '', sc: 0, r: hash32(seed, 0x3a7c) | 0, sd: seed >>> 0, md,
    g: null, ph: 0, w: 0, wf: 0, sa: -1, sb: -1, cl: [], mk: [], dr: new Array(CELLS).fill(0),
    cs: 0, it: 0, mn: 0, ml: opts.duration ? -1 : ENDLESS_MOVES, lv: 1, tg: 0, ls: 0, gk: -1, gn: 0, rs: 0,
  };
  sim.g = makeBoard(sim);
  if (!md) startLevel(sim);
  return sim;
}

function phase(sim, ph, ticks) {
  sim.ph = ph;
  sim.w = ticks;
  sim.wf = ticks;
}

// The board is still: finish the level or the game, and make sure there is a move.
function settle(sim, ev) {
  sim.ph = 0; sim.w = 0; sim.wf = 0; sim.sa = -1; sim.sb = -1; sim.cs = 0;
  sim.it = sim.t;
  if (!sim.md && sim.ls >= sim.tg && sim.gn <= 0) {
    const bonus = sim.ml * BONUS_MOVE;
    sim.sc += bonus;
    sim.lv += 1;
    startLevel(sim);
    sim.g = makeBoard(sim);
    sim.dr = new Array(CELLS).fill(N);
    phase(sim, 3, FALL_BASE + FALL_PER * N + 16);
    if (ev) ev.push(['level', sim.lv, bonus]);
    return;
  }
  if (sim.ml === 0) {
    sim.al = 0;
    sim.e = sim.md ? 'clear' : 'moves';
    if (ev) ev.push(['over', sim.e]);
    return;
  }
  if (!hasMove(sim.g)) {
    reshuffle(sim);
    sim.rs += 1;
    if (ev) ev.push(['shuffle']);
  }
}

// Starts a clear step when the board has a line.
function tryClear(sim, ev) {
  const found = sim.cs < MAX_CASCADE ? findClear(sim.g, sim.sa, sim.sb) : null;
  if (!found) return false;
  sim.cs += 1;
  const pts = stepPoints(found, sim.cs);
  sim.sc += pts;
  if (!sim.md) {
    sim.ls += pts;
    if (sim.gk >= 0) for (const c of found.cl) if (sim.gn > 0 && kindOf(sim.g[c]) === sim.gk) sim.gn -= 1;
  }
  sim.cl = found.cl;
  sim.mk = found.mk;
  sim.sa = -1; sim.sb = -1;
  phase(sim, 2, CLEAR_T);
  if (ev) {
    ev.push(['clear', found.cl.map((c) => [c, kindOf(sim.g[c])]), sim.cs, pts]);
    for (const [c, sp] of found.fired) ev.push(['fire', c, sp]);
    for (const [c, v] of found.mk) ev.push(['make', c, specialOf(v)]);
  }
  return true;
}

function fall(sim, ev) {
  const dr = collapse(sim.g, sim.cl, sim.mk);
  let max = 0;
  for (let x = 0; x < N; x++) {
    let holes = 0;
    while (holes < N && sim.g[holes * N + x] < 0) holes++;
    for (let y = 0; y < holes; y++) {
      sim.g[y * N + x] = rndInt(sim, KINDS);
      dr[y * N + x] = holes;
    }
  }
  for (const d of dr) if (d > max) max = d;
  sim.dr = dr;
  sim.cl = [];
  sim.mk = [];
  phase(sim, 3, FALL_BASE + FALL_PER * max);
  if (ev) ev.push(['fall', max]);
}

export function step(sim, inputs, ev) {
  if (!sim.al) return;
  sim.t += 1;
  if (sim.ph) {
    sim.w -= 1;
    if (sim.w > 0) return;
    if (sim.ph === 1) { if (!tryClear(sim, ev)) settle(sim, ev); return; }
    if (sim.ph === 2) { fall(sim, ev); return; }
    sim.dr = new Array(CELLS).fill(0);
    if (!tryClear(sim, ev)) settle(sim, ev);
    return;
  }
  for (const [code, arg] of inputs) {
    if (code !== 'M') continue;
    const c = swapCells(arg);
    if (!c) continue;
    const [a, b] = c;
    if (!isValidSwap(sim.g, a, b)) { if (ev) ev.push(['bad', a, b]); continue; }
    const t = sim.g[a]; sim.g[a] = sim.g[b]; sim.g[b] = t;
    sim.sa = b; sim.sb = a;
    sim.mn += 1;
    if (sim.ml > 0) sim.ml -= 1;
    sim.cs = 0;
    phase(sim, 1, SWAP_T);
    if (ev) ev.push(['swap', a, b]);
    return;
  }
}

export const DEF = {
  id: 'match3',
  salt: 0x6d33,
  codes: 'M',
  argCodes: 'M',
  noClinch: true, // points come with every move, so the last player always finishes their board
  options: OPTIONS,
  init,
  step,
  argOk: (code, arg) => code === 'M' && Number.isInteger(arg) && arg >= 0 && arg < CELLS * 2,
};
export default DEF;
