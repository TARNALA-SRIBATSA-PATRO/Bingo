// Bubble Pop: the deterministic simulation (shared by the server, the browser and the tests).
//
// Glass marbles hang from a brass rail in a hex grid 11 wide (rows alternate 11 and 10, the short
// rows shifted half a marble right). Aim and shoot a marble: it flies at a fixed speed, bounces off
// the side walls and sticks to the first marble (or the rail) it touches, snapping to the nearest
// free cell next to something. Three or more touching marbles of one colour pop; marbles no longer
// hanging from the rail fall for a bonus. Game over when a marble sits on or below the line.
//
// Modes: `levels` (seeded layouts that get harder; the rail drops one row every few shots; clearing
// the board scores a bonus and loads the next level) and `endless` (a new row pushes everything down
// every few seconds, faster over time).
//
// Units: marble radius 1, field 22 wide; row r centre y = (cy + r) * RH + 1 (cy = rail drop in rows).
// Inputs: S <angle> shoot (milliradians from straight up, + right; clamped to +-AIM_MAX), W swap the
// loaded and the next marble. Sim fields: t, al, e ('' | 'over' | 'time'), sc, md (0 levels,
// 1 endless), sd seed, r rng state, g grid (ROWS * COLS, 0 empty or colour 1..6), par row parity,
// cy rail drop, lv level, cu loaded colour, nx next colour, sh shot [x, y, vx, vy, colour] or null,
// la last aim, lf tick of the last shot, ns shots, ds shots to the next drop, pt ticks to the next
// row (endless), pu rows pushed, nc colours in play (endless), np popped, nd dropped, ch streak.
import { hash32, rnd, makeRng, dsin, dcos } from '../arcade/core.js';

export const R = 1;
export const COLS = 11;
export const RH = Math.sqrt(3);
export const FW = 2 * COLS * R;            // 22
export const LOSE = 12;                    // a marble in row cy + r >= LOSE ends the game
export const ROWS = LOSE + 1;
export const LINE_Y = LOSE * RH + R - RH / 2; // the line, between the last safe row and the next
export const SX = FW / 2;
export const SY = LINE_Y + 2.7;             // launcher
export const FH = SY + 1.9;
export const SPEED = 0.8;                   // units per tick
export const SUB = 4;                       // sub-steps per tick (0.2 units each, marble is 2 wide)
export const HIT = 1.7;                     // contact distance between centres (a little forgiving)
export const AIM_MAX = 1400;                // milliradians either side of straight up
export const NCOL = 6;
export const POP_PTS = 10;
export const DROP_PTS = 25;
export const MODES = ['levels', 'endless'];
export const OPTIONS = { mode: { values: MODES, default: 'levels' } };

const HIT2 = HIT * HIT;

// ---- grid geometry ---------------------------------------------------------------------------
export const shifted = (sim, r) => ((r + sim.par) & 1) === 1;
export const validCell = (sim, r, c) => r >= 0 && r < ROWS && c >= 0 && c < (shifted(sim, r) ? COLS - 1 : COLS);
export const cellX = (sim, r, c) => (shifted(sim, r) ? 2 : 1) + 2 * c;
export const cellY = (sim, r) => (sim.cy + r) * RH + R;

// Neighbours of (r, c) as cell indices into out; returns the count.
export function neighbours(sim, r, c, out) {
  let n = 0;
  const add = (rr, cc) => { if (validCell(sim, rr, cc)) out[n++] = rr * COLS + cc; };
  add(r, c - 1); add(r, c + 1);
  const a = shifted(sim, r) ? c : c - 1;
  add(r - 1, a); add(r - 1, a + 1); add(r + 1, a); add(r + 1, a + 1);
  return n;
}

const NB = new Int16Array(6);
const STACK = new Int16Array(ROWS * COLS);
const MARK = new Uint8Array(ROWS * COLS);

// Cells hanging from the rail (row 0) through occupied neighbours: marks MARK[i] = 1.
function markAttached(sim) {
  MARK.fill(0);
  let sp = 0;
  for (let c = 0; c < COLS; c++) if (sim.g[c]) { MARK[c] = 1; STACK[sp++] = c; }
  while (sp) {
    const i = STACK[--sp];
    const n = neighbours(sim, Math.floor(i / COLS), i % COLS, NB);
    for (let k = 0; k < n; k++) {
      const j = NB[k];
      if (sim.g[j] && !MARK[j]) { MARK[j] = 1; STACK[sp++] = j; }
    }
  }
}

// Same-colour group through cell i (cells into out). Returns the size.
export function group(sim, i, out) {
  const col = sim.g[i];
  if (!col) return 0;
  MARK.fill(0);
  let sp = 0; let n = 0;
  MARK[i] = 1; STACK[sp++] = i;
  while (sp) {
    const a = STACK[--sp];
    out[n++] = a;
    const m = neighbours(sim, Math.floor(a / COLS), a % COLS, NB);
    for (let k = 0; k < m; k++) {
      const j = NB[k];
      if (sim.g[j] === col && !MARK[j]) { MARK[j] = 1; STACK[sp++] = j; }
    }
  }
  return n;
}

export function count(sim) { let n = 0; for (let i = 0; i < sim.g.length; i++) if (sim.g[i]) n++; return n; }
export function colourMask(sim) { let m = 0; for (let i = 0; i < sim.g.length; i++) if (sim.g[i]) m |= 1 << sim.g[i]; return m; }
// Deepest occupied absolute row (cy + r), -1 when empty.
export function lowest(sim) {
  for (let r = ROWS - 1; r >= 0; r--) for (let c = 0; c < COLS; c++) if (sim.g[r * COLS + c]) return sim.cy + r;
  return -1;
}

// ---- generation --------------------------------------------------------------------------------
// A level layout from (seed, level): attached, at least 3 colours, never past row 8.
export function levelGrid(seed, lv, par = 0) {
  const rng = makeRng(hash32(seed ^ 0xb0b1e, lv));
  const nc = Math.min(NCOL, 3 + Math.floor((lv - 1) / 2));
  const rows = Math.min(9, 5 + Math.floor((lv - 1) / 2));
  const shape = lv === 1 ? 0 : Math.floor(rng() * 5);
  // Early levels come in big same-colour patches; later ones are more mixed.
  const cl = Math.max(0.35, 0.8 - 0.05 * (lv - 1));
  const sim = { g: new Array(ROWS * COLS).fill(0), par, cy: 0 };
  for (let r = 0; r < rows; r++) {
    const w = shifted(sim, r) ? COLS - 1 : COLS;
    for (let c = 0; c < w; c++) {
      let on = true;
      if (shape === 1) on = r < 3 || Math.abs(c - (w - 1) / 2) <= rows - r + 1;          // funnel
      else if (shape === 2) on = r === 0 || (c % 4) !== 3;                              // columns
      else if (shape === 3) on = r < 2 || rng() > 0.18;                                  // holes
      else if (shape === 4) on = r < 2 || Math.abs(c - (w - 1) / 2) >= (r - 1) * 0.7;     // split
      if (!on) continue;
      const i = r * COLS + c;
      let col = 1 + Math.floor(rng() * nc);
      const roll = rng();
      if (roll < cl * 0.6 && c > 0 && sim.g[i - 1]) col = sim.g[i - 1];
      else if (roll < cl && r > 0) {
        const up = (shifted(sim, r) ? c : c - 1) + (rng() < 0.5 ? 0 : 1);
        if (validCell(sim, r - 1, up) && sim.g[(r - 1) * COLS + up]) col = sim.g[(r - 1) * COLS + up];
      }
      sim.g[i] = col;
    }
  }
  // Nothing floating.
  markAttached(sim);
  for (let i = 0; i < sim.g.length; i++) if (!MARK[i]) sim.g[i] = 0;
  // At least three colours.
  let k = 0;
  while (popcount(colourMask(sim)) < Math.min(3, nc) && k < 50) {
    const i = Math.floor(rng() * COLS * rows);
    if (sim.g[i]) sim.g[i] = 1 + ((sim.g[i] + k) % nc);
    k++;
  }
  return sim.g;
}
const popcount = (m) => { let n = 0; while (m) { n += m & 1; m >>>= 1; } return n; };

function newRow(sim) {
  // Row 0 after the shift; parity of row 0 is `par`.
  const w = shifted(sim, 0) ? COLS - 1 : COLS;
  for (let c = 0; c < COLS; c++) sim.g[c] = 0;
  for (let c = 0; c < w; c++) {
    let col = 1 + Math.floor(rnd(sim) * sim.nc);
    if (c > 0 && rnd(sim) < 0.4) col = sim.g[c - 1];
    sim.g[c] = col;
  }
}

function pushRow(sim, ev) {
  for (let i = sim.g.length - 1; i >= COLS; i--) sim.g[i] = sim.g[i - COLS];
  sim.par ^= 1;
  sim.pu += 1;
  sim.nc = Math.min(NCOL, 4 + Math.floor(sim.pu / 12));
  newRow(sim);
  // A cell that is now past the end of a short row cannot exist.
  for (let r = 0; r < ROWS; r++) if (shifted(sim, r)) sim.g[r * COLS + COLS - 1] = 0;
  if (ev) ev.push(['push']);
}

// A colour to load: one that is on the board (from the sim rng).
function pickColour(sim) {
  const m = colourMask(sim);
  const list = [];
  for (let c = 1; c <= NCOL; c++) if (m & (1 << c)) list.push(c);
  if (!list.length) return 1 + Math.floor(rnd(sim) * 3);
  return list[Math.floor(rnd(sim) * list.length)];
}
function fixLoaded(sim) {
  const m = colourMask(sim);
  if (!m) return;
  if (!(m & (1 << sim.cu))) sim.cu = pickColour(sim);
  if (!(m & (1 << sim.nx))) sim.nx = pickColour(sim);
}

export const dropEvery = (lv) => Math.max(4, 8 - Math.floor((lv - 1) / 2));
export const pushEvery = (pu) => Math.max(240, 600 - 12 * pu);

function loadLevel(sim) {
  sim.par = 0;
  sim.cy = 0;
  sim.g = levelGrid(sim.sd, sim.lv, 0);
  sim.ds = dropEvery(sim.lv);
}

export function init(seed, opts = {}) {
  const sim = {
    t: 0, al: 1, e: '', sc: 0,
    md: opts.mode === 'endless' ? 1 : 0, sd: seed >>> 0, r: hash32(seed, 0x5eed) | 0,
    g: null, par: 0, cy: 0, lv: 1, cu: 1, nx: 1, sh: null, la: 0, lf: 0,
    ns: 0, ds: 0, pt: 0, pu: 0, nc: 4, np: 0, nd: 0, ch: 0,
  };
  if (sim.md === 0) loadLevel(sim);
  else {
    sim.g = new Array(ROWS * COLS).fill(0);
    for (let k = 0; k < 6; k++) pushRow(sim, null);
    sim.pu = 0; sim.nc = 4;
    // The start rows hang together by construction (full rows); nothing to clean.
    sim.pt = pushEvery(0);
  }
  sim.cu = pickColour(sim);
  sim.nx = pickColour(sim);
  return sim;
}

// ---- the shot ----------------------------------------------------------------------------------
export const clampAim = (a) => (a < -AIM_MAX ? -AIM_MAX : a > AIM_MAX ? AIM_MAX : a | 0);

// One sub-step of a shot s = [x, y, vx, vy] (mutated). Returns 0 flying, 1 contact (s[0], s[1] is
// the contact point), with 2 added when it bounced on this sub-step.
export function subStep(sim, s) {
  let x = s[0] + s[2] / SUB;
  const y = s[1] + s[3] / SUB;
  let b = 0;
  if (x < R) { x = 2 * R - x; s[2] = -s[2]; b = 2; } else if (x > FW - R) { x = 2 * (FW - R) - x; s[2] = -s[2]; b = 2; }
  s[0] = x; s[1] = y;
  if (y - R <= sim.cy * RH) return 1 + b;
  const rr = Math.floor((y - R) / RH) - sim.cy;
  for (let r = rr - 1; r <= rr + 2; r++) {
    if (r < 0 || r >= ROWS) continue;
    const off = shifted(sim, r) ? 2 : 1;
    const cy = (sim.cy + r) * RH + R;
    const dy = y - cy;
    if (dy * dy >= HIT2) continue;
    const c0 = Math.max(0, Math.floor((x - off) / 2) - 1);
    const c1 = Math.min(COLS - 1, c0 + 3);
    for (let c = c0; c <= c1; c++) {
      if (!sim.g[r * COLS + c]) continue;
      const dx = x - (off + 2 * c);
      if (dx * dx + dy * dy < HIT2) return 1 + b;
    }
  }
  return b;
}

const CAND = [];
// The free cell nearest (x, y) that touches the rail or a marble. Returns the index, or
// ROWS * COLS + c when the nearest place is below the grid (the game is lost there anyway).
export function snapCell(sim, x, y) {
  const rr = Math.floor((y - R) / RH) - sim.cy;
  let best = -1; let bd = 1e9;
  for (let r = Math.max(0, rr - 1); r <= rr + 2; r++) {
    const w = shifted(sim, r) ? COLS - 1 : COLS;
    for (let c = 0; c < w; c++) {
      const dx = x - cellX(sim, r, c);
      const dy = y - cellY(sim, r);
      const d = dx * dx + dy * dy;
      if (d >= bd) continue;
      if (r >= ROWS) { best = ROWS * COLS + c; bd = d; continue; }
      const i = r * COLS + c;
      if (sim.g[i]) continue;
      let ok = r === 0;
      if (!ok) {
        const n = neighbours(sim, r, c, NB);
        for (let k = 0; k < n && !ok; k++) if (sim.g[NB[k]]) ok = true;
      }
      if (ok) { best = i; bd = d; }
    }
  }
  return best;
}
void CAND;

// Shoots from the launcher at `ang` (milliradians) without changing the sim. Calls onBounce(x, y)
// at each wall bounce. Returns the landing cell (see snapCell) and leaves the contact point in out.
export function trace(sim, ang, out, onBounce) {
  const a = clampAim(ang) / 1000;
  const s = out || [0, 0, 0, 0];
  s[0] = SX; s[1] = SY; s[2] = dsin(a) * SPEED; s[3] = -dcos(a) * SPEED;
  for (let k = 0; k < 4000; k++) {
    const h = subStep(sim, s);
    if (h & 2 && onBounce) onBounce(s[0], s[1]);
    if (h & 1) return snapCell(sim, s[0], s[1]);
  }
  return -1;
}

const GRP = new Int16Array(ROWS * COLS);

// What placing colour `col` at free cell i would do, without changing the sim: res = [popped,
// dropped, same-colour group size, different-colour neighbours].
export function outcome(sim, i, col, res) {
  sim.g[i] = col;
  const n = group(sim, i, GRP);
  let mixN = 0;
  const m = neighbours(sim, Math.floor(i / COLS), i % COLS, NB);
  for (let k = 0; k < m; k++) if (sim.g[NB[k]] && sim.g[NB[k]] !== col) mixN++;
  let dropped = 0;
  if (n >= 3) {
    const saved = [];
    for (let k = 0; k < n; k++) { saved.push(GRP[k], sim.g[GRP[k]]); sim.g[GRP[k]] = 0; }
    markAttached(sim);
    for (let j = 0; j < sim.g.length; j++) if (sim.g[j] && !MARK[j]) dropped++;
    for (let k = 0; k < saved.length; k += 2) sim.g[saved[k]] = saved[k + 1];
  }
  sim.g[i] = 0;
  res[0] = n >= 3 ? n : 0; res[1] = dropped; res[2] = n; res[3] = mixN;
  return res;
}

// The shot sticks at cell i: pops, drops, scoring, the rail, a cleared board, the line.
function land(sim, i, x, y, ev) {
  const col = sim.sh[4];
  sim.sh = null;
  if (i >= ROWS * COLS || i < 0) { over(sim, ev); return; }
  sim.g[i] = col;
  if (ev) ev.push(['stick', i, col, x, y, sim.cy, sim.par]);
  const n = group(sim, i, GRP);
  let popped = 0; let dropped = 0;
  if (n >= 3) {
    sim.ch += 1;
    const pops = [];
    for (let k = 0; k < n; k++) { const j = GRP[k]; pops.push(j, sim.g[j]); sim.g[j] = 0; }
    popped = n;
    markAttached(sim);
    const drops = [];
    for (let j = 0; j < sim.g.length; j++) if (sim.g[j] && !MARK[j]) { drops.push(j, sim.g[j]); sim.g[j] = 0; dropped++; }
    sim.sc += n * (POP_PTS + 5 * Math.min(sim.ch - 1, 4)) + dropped * DROP_PTS;
    sim.np += popped; sim.nd += dropped;
    if (ev) {
      ev.push(['pop', pops, sim.cy, sim.par]);
      if (dropped) ev.push(['drop', drops, sim.cy, sim.par]);
    }
  } else sim.ch = 0;
  if (!count(sim)) {
    if (sim.md === 0) {
      sim.sc += 500 + 100 * sim.lv;
      if (ev) ev.push(['clear', sim.lv]);
      sim.lv += 1;
      loadLevel(sim);
    } else {
      sim.sc += 300;
      if (ev) ev.push(['clear', 0]);
      pushRow(sim, ev); pushRow(sim, ev);
      sim.pt = pushEvery(sim.pu);
    }
    fixLoaded(sim);
    return;
  }
  if (sim.md === 0) {
    sim.ds -= 1;
    if (sim.ds <= 0) {
      sim.cy += 1;
      sim.ds = dropEvery(sim.lv);
      if (ev) ev.push(['ceil']);
    }
  }
  fixLoaded(sim);
  checkLine(sim, ev);
}

function over(sim, ev) {
  sim.al = 0;
  sim.e = 'over';
  sim.sh = null;
  if (ev) ev.push(['over']);
}
function checkLine(sim, ev) {
  if (lowest(sim) >= LOSE) over(sim, ev);
}

const TMP = [0, 0, 0, 0];

export function step(sim, inputs, ev) {
  if (!sim.al) return;
  sim.t += 1;
  for (const [c, a] of inputs) {
    if (c === 'W') {
      const t = sim.cu; sim.cu = sim.nx; sim.nx = t;
      if (ev) ev.push(['swap']);
    } else if (c === 'S' && !sim.sh && Number.isInteger(a)) {
      const ang = clampAim(a);
      const f = ang / 1000;
      sim.sh = [SX, SY, dsin(f) * SPEED, -dcos(f) * SPEED, sim.cu];
      sim.la = ang;
      sim.lf = sim.t;
      sim.ns += 1;
      sim.cu = sim.nx;
      sim.nx = pickColour(sim);
      if (ev) ev.push(['shoot', ang]);
    }
  }
  if (sim.sh) {
    const s = sim.sh;
    for (let k = 0; k < SUB; k++) {
      TMP[0] = s[0]; TMP[1] = s[1]; TMP[2] = s[2]; TMP[3] = s[3];
      const h = subStep(sim, TMP);
      s[0] = TMP[0]; s[1] = TMP[1]; s[2] = TMP[2]; s[3] = TMP[3];
      if (h & 2 && ev) ev.push(['bounce', s[0], s[1]]);
      if (h & 1) { land(sim, snapCell(sim, s[0], s[1]), s[0], s[1], ev); break; }
    }
  }
  if (!sim.al) return;
  if (sim.md === 1) {
    sim.pt -= 1;
    if (sim.pt <= 0) {
      pushRow(sim, ev);
      sim.pt = pushEvery(sim.pu);
      fixLoaded(sim);
      checkLine(sim, ev);
    }
  }
}

export default {
  id: 'bubbles',
  salt: 0xb0bb,
  codes: 'SW',
  argCodes: 'S',
  options: OPTIONS,
  // A leader keeps playing for a better score when everyone else is out (no early clinch).
  noClinch: true,
  init,
  step,
  argOk: (c, a) => c !== 'S' || (Number.isInteger(a) && a >= -3200 && a <= 3200),
  rank: (s) => [s.sc, s.np + s.nd],
  clone: (s) => ({ ...s, g: s.g.slice(), sh: s.sh ? s.sh.slice() : null }),
};
