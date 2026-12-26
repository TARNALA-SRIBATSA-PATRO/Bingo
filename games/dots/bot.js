// Dots and Boxes bot. Reads only the bot's own view (the whole board is public anyway).
//
// easy   takes a box about 60% of the time it can, otherwise draws any line.
// medium takes every box, otherwise a random safe line (one that gives no box away); when none
//        is left it opens the part of the board that gives away the fewest boxes.
// hard   chain-aware tactics: takes free boxes, never draws a third side while a safe line
//        exists, and in the endgame counts chains and loops and uses the double-cross (all but
//        two / all but four) to keep control when that is worth more. Its choice among safe
//        lines is scored by a linear value function whose weights tools/train-dots.mjs learns by
//        self-play (REINFORCE) and stores in policy.json.
import policy from './policy.json' with { type: 'json' };

export const FEATURES = [
  'safeLeft',      // safe lines left after the move, share of all lines
  'safeParity',    // +1 when an even number of safe lines is left after the move, else -1
  'chainRule',     // +1 when the long chain rule (dots + long chains) currently favours the mover
  'longChains',    // long chains (3+) of two-sided boxes, per 10
  'twoSided',      // share of boxes with two sides drawn
  'oneSided',      // share of boxes with one side drawn
  'border',        // the line is on the outer edge
  'makesTwo',      // boxes this line brings to two sides
];
export const F = FEATURES.length;

const DEFAULT_WEIGHTS = Array(F).fill(0);
let WEIGHTS = Array.isArray(policy?.weights) && policy.weights.length === F ? policy.weights.slice() : DEFAULT_WEIGHTS;
export const getWeights = () => WEIGHTS.slice();
export const setWeights = (w) => { WEIGHTS = w.slice(); };

// ---------- geometry (cached per board size) ----------
const GEO = new Map();
export function geometry(n) {
  let g = GEO.get(n);
  if (g) return g;
  const H = (n + 1) * n;
  const L = H + n * (n + 1);
  const B = n * n;
  const lineBoxes = [];
  const moves = [];
  const border = new Uint8Array(L);
  for (let r = 0; r <= n; r++) for (let c = 0; c < n; c++) {
    const bx = [];
    if (r > 0) bx.push((r - 1) * n + c);
    if (r < n) bx.push(r * n + c);
    lineBoxes.push(bx); moves.push({ o: 'h', r, c });
  }
  for (let r = 0; r < n; r++) for (let c = 0; c <= n; c++) {
    const bx = [];
    if (c > 0) bx.push(r * n + c - 1);
    if (c < n) bx.push(r * n + c);
    lineBoxes.push(bx); moves.push({ o: 'v', r, c });
  }
  for (let l = 0; l < L; l++) border[l] = lineBoxes[l].length === 1 ? 1 : 0;
  const boxLines = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    boxLines.push([r * n + c, (r + 1) * n + c, H + r * (n + 1) + c, H + r * (n + 1) + c + 1]);
  }
  g = { n, H, L, B, lineBoxes, boxLines, moves, border, dots: (n + 1) * (n + 1) };
  GEO.set(n, g);
  return g;
}

export const lineId = (g, m) => (m.o === 'h' ? m.r * g.n + m.c : g.H + m.r * (g.n + 1) + m.c);

// Board: drawn[L] 0/1, sides[B] count of drawn sides.
export function fromView(view) {
  const g = geometry(view.size);
  const drawn = new Uint8Array(g.L);
  for (let i = 0; i < g.H; i++) if (view.h[i] !== null) drawn[i] = 1;
  for (let i = 0; i < g.L - g.H; i++) if (view.v[i] !== null) drawn[g.H + i] = 1;
  const sides = new Uint8Array(g.B);
  for (let b = 0; b < g.B; b++) for (const l of g.boxLines[b]) sides[b] += drawn[l];
  return { g, drawn, sides };
}

const copy = (bd) => ({ g: bd.g, drawn: bd.drawn.slice(), sides: bd.sides.slice() });

// Draw a line; returns boxes completed.
function play(bd, l) {
  bd.drawn[l] = 1;
  let made = 0;
  for (const b of bd.g.lineBoxes[l]) if (++bd.sides[b] === 4) made++;
  return made;
}

function captureLines(bd) {
  const out = [];
  const { g, drawn, sides } = bd;
  for (let b = 0; b < g.B; b++) {
    if (sides[b] !== 3) continue;
    for (const l of g.boxLines[b]) if (!drawn[l] && !out.includes(l)) out.push(l);
  }
  return out;
}

// Lines that complete nothing and give no box a third side.
function safeLines(bd) {
  const out = [];
  const { g, drawn, sides } = bd;
  outer: for (let l = 0; l < g.L; l++) {
    if (drawn[l]) continue;
    for (const b of g.lineBoxes[l]) if (sides[b] >= 2) continue outer;
    out.push(l);
  }
  return out;
}

function openList(bd) {
  const out = [];
  for (let l = 0; l < bd.g.L; l++) if (!bd.drawn[l]) out.push(l);
  return out;
}

// Take every box on offer; returns { taken, lines }.
function takeAll(bd) {
  let taken = 0;
  const lines = [];
  for (;;) {
    const caps = captureLines(bd);
    if (!caps.length) break;
    taken += play(bd, caps[0]);
    lines.push(caps[0]);
  }
  return { taken, lines };
}

// Components of unfinished boxes joined by undrawn shared lines.
// Each: { size, loop, boxes } (loop: every box has two undrawn sides and none reach the edge).
function components(bd) {
  const { g, drawn, sides } = bd;
  const seen = new Uint8Array(g.B);
  const out = [];
  for (let s = 0; s < g.B; s++) {
    if (seen[s] || sides[s] === 4) continue;
    const stack = [s];
    seen[s] = 1;
    const boxes = [];
    let loop = true;
    while (stack.length) {
      const b = stack.pop();
      boxes.push(b);
      if (sides[b] !== 2) loop = false;
      for (const l of g.boxLines[b]) {
        if (drawn[l]) continue;
        const lb = g.lineBoxes[l];
        if (lb.length === 1) { loop = false; continue; }
        const o = lb[0] === b ? lb[1] : lb[0];
        if (!seen[o]) { seen[o] = 1; stack.push(o); }
      }
    }
    out.push({ size: boxes.length, loop: loop && boxes.length >= 4, boxes });
  }
  return out;
}

// Net boxes for the player who must open one of the components (both play the chain game well).
const FMEMO = new Map();
function openerValue(list) {
  if (!list.length) return 0;
  const key = list.join(',');
  const hit = FMEMO.get(key);
  if (hit !== undefined) return hit;
  let best = -Infinity;
  for (let i = 0; i < list.length; i++) {
    if (i > 0 && list[i] === list[i - 1]) continue;
    const rest = list.slice(0, i).concat(list.slice(i + 1));
    const v = openValue(list[i], openerValue(rest));
    if (v > best) best = v;
  }
  if (FMEMO.size > 50000) FMEMO.clear();
  FMEMO.set(key, best);
  return best;
}
// Component codes: chain of length L -> L, loop of length L -> -L. Sorted for memo keys.
function openValue(code, fRest) {
  const loop = code < 0;
  const L = Math.abs(code);
  const take = L + fRest;
  let keep = -Infinity;
  if (loop) keep = L - 8 - fRest;
  else if (L >= 3) keep = L - 4 - fRest;
  return -Math.max(take, keep);
}
const codes = (comps) => comps.map((c) => (c.loop ? -c.size : c.size)).sort((a, b) => a - b);

// ---------- features for a safe candidate line ----------
function longChains(bd) {
  const { g, drawn, sides } = bd;
  const seen = new Uint8Array(g.B);
  let count = 0;
  for (let s = 0; s < g.B; s++) {
    if (seen[s] || sides[s] !== 2) continue;
    let size = 0;
    const stack = [s];
    seen[s] = 1;
    while (stack.length) {
      const b = stack.pop();
      size++;
      for (const l of g.boxLines[b]) {
        if (drawn[l]) continue;
        const lb = g.lineBoxes[l];
        if (lb.length === 1) continue;
        const o = lb[0] === b ? lb[1] : lb[0];
        if (!seen[o] && sides[o] === 2) { seen[o] = 1; stack.push(o); }
      }
    }
    if (size >= 3) count++;
  }
  return count;
}

export function features(bd, l, moverIsFirst) {
  const { g } = bd;
  let makesTwo = 0;
  for (const b of g.lineBoxes[l]) if (bd.sides[b] === 1) makesTwo++;
  const after = copy(bd);
  play(after, l);
  const safe = safeLines(after).length;
  const chains = longChains(after);
  let two = 0, one = 0;
  for (let b = 0; b < g.B; b++) { if (after.sides[b] === 2) two++; else if (after.sides[b] === 1) one++; }
  const firstWantsEven = (g.dots + chains) % 2 === 0;
  return [
    safe / g.L,
    safe % 2 === 0 ? 1 : -1,
    firstWantsEven === moverIsFirst ? 1 : -1,
    chains / 10,
    two / g.B,
    one / g.B,
    g.border[l],
    makesTwo,
  ];
}

export function score(x, w = WEIGHTS) {
  let s = 0;
  for (let i = 0; i < F; i++) s += w[i] * x[i];
  return s;
}

const pick = (arr, rng) => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];

// Opening move when no safe line is left: give away the component that costs least.
function openingLine(bd, twoPlayer) {
  const { g, drawn } = bd;
  const comps = components(bd);
  let bestComp = null, bestVal = -Infinity;
  const all = codes(comps);
  for (const c of comps) {
    let v;
    if (twoPlayer) {
      const code = c.loop ? -c.size : c.size;
      const i = all.indexOf(code);
      const rest = all.slice(0, i).concat(all.slice(i + 1));
      v = openValue(code, openerValue(rest));
    } else v = -c.size;
    if (v > bestVal) { bestVal = v; bestComp = c; }
  }
  if (!bestComp) return openList(bd)[0];
  const inComp = new Set(bestComp.boxes);
  const lines = [];
  for (const b of bestComp.boxes) for (const l of g.boxLines[b]) if (!drawn[l] && !lines.includes(l)) lines.push(l);
  if (bestComp.size === 2) {
    // Hard-hearted handout: the line between the two boxes leaves no double-cross.
    const mid = lines.find((l) => g.lineBoxes[l].length === 2 && g.lineBoxes[l].every((b) => inComp.has(b)));
    if (mid !== undefined) return mid;
  }
  // Otherwise open at an end (a line that touches only one box of the component).
  const end = lines.find((l) => g.lineBoxes[l].filter((b) => inComp.has(b)).length === 1);
  return end !== undefined ? end : lines[0];
}

// Double-dealing move: leave the last k boxes of the run for the opponent so that they must open next.
function doubleDeal(bd, k, target) {
  const caps = new Set(captureLines(bd));
  for (let l = 0; l < bd.g.L; l++) {
    if (bd.drawn[l] || caps.has(l)) continue;
    const t = copy(bd);
    if (play(t, l)) continue;
    const { taken, lines } = takeAll(t);
    if (taken !== k || lines.length !== k / 2) continue;
    let same = true;
    for (let i = 0; i < bd.g.L; i++) if (t.drawn[i] !== target[i]) { same = false; break; }
    if (same) return l;
  }
  return -1;
}

// Negamax over safe lines only (they never offer a box, so the score so far is unchanged): the
// side left without a safe line must open a component, valued by openerValue. Positions are
// subsets of the current safe lines, so a bitmask memo keeps this small. Returns the best lines.
const SOLVE_SAFE = 20;
const SOLVE_BUDGET = 2500; // positions; past this the value function decides alone
const OUT_OF_BUDGET = { budget: true };
function solveSafe(bd, safe) {
  try { return solveSafeInner(copy(bd), safe); } catch (e) { if (e === OUT_OF_BUDGET) return safe; throw e; }
}
function solveSafeInner(bd, safe) {
  const memo = new Map();
  const idx = new Map(safe.map((l, i) => [l, i]));
  const work = bd;
  const neg = (mask) => {
    const hit = memo.get(mask);
    if (hit !== undefined) return hit;
    if (memo.size > SOLVE_BUDGET) throw OUT_OF_BUDGET;
    const avail = safeLines(work);
    let v;
    if (!avail.length) v = openerValue(codes(components(work)));
    else {
      v = -Infinity;
      for (const l of avail) {
        play(work, l);
        const x = -neg(mask | (1 << idx.get(l)));
        work.drawn[l] = 0;
        for (const b of work.g.lineBoxes[l]) work.sides[b]--;
        if (x > v) v = x;
      }
    }
    memo.set(mask, v);
    return v;
  };
  let best = [], bestV = -Infinity;
  for (const l of safe) {
    play(work, l);
    const x = -neg(1 << idx.get(l));
    work.drawn[l] = 0;
    for (const b of work.g.lineBoxes[l]) work.sides[b]--;
    if (x > bestV) { bestV = x; best = [l]; } else if (x === bestV) best.push(l);
  }
  return best;
}

function hardLine(bd, view, botId, rng, opts = {}) {
  const twoPlayer = (view.active || view.players).length === 2;
  const caps = captureLines(bd);
  if (caps.length) {
    if (twoPlayer) {
      const P = copy(bd);
      const { taken } = takeAll(P);
      const undecided = P.sides.some((s) => s < 4);
      let threes = 0;
      for (let b = 0; b < bd.g.B; b++) if (bd.sides[b] === 3) threes++;
      // Keep two of a chain (one box on offer) or four of a loop (both ends on offer).
      if (undecided && !safeLines(P).length && ((taken === 2 && threes === 1) || (taken === 4 && threes === 2))) {
        const fv = openerValue(codes(components(P)));
        if (fv < -taken) {
          const dd = doubleDeal(bd, taken, P.drawn);
          if (dd >= 0) return dd;
        }
      }
    }
    // Take isolated boxes first so a run worth double-dealing is eaten last.
    const lone = caps.find((l) => {
      const t = copy(bd); play(t, l);
      return captureLines(t).length < caps.length;
    });
    return lone !== undefined ? lone : caps[0];
  }
  const safe = safeLines(bd);
  if (safe.length) {
    const first = (view.active || view.players)[0] === botId;
    const w = opts.weights || WEIGHTS;
    let cands = safe;
    // Late in the safe phase, solve the fight for who must open the first chain exactly.
    if (twoPlayer && safe.length <= SOLVE_SAFE && !opts.noSolve) cands = solveSafe(bd, safe);
    let best = [], bestS = -Infinity;
    for (const l of cands) {
      const s = score(features(bd, l, first), w);
      if (s > bestS + 1e-9) { bestS = s; best = [l]; } else if (Math.abs(s - bestS) <= 1e-9) best.push(l);
    }
    return pick(best, rng);
  }
  return openingLine(bd, twoPlayer);
}

function mediumLine(bd, rng) {
  const caps = captureLines(bd);
  if (caps.length) return caps[0];
  const safe = safeLines(bd);
  if (safe.length) return pick(safe, rng);
  return openingLine(bd, false);
}

function easyLine(bd, rng) {
  const caps = captureLines(bd);
  if (caps.length && rng() < 0.6) return caps[0];
  return pick(openList(bd), rng);
}

// Baselines used by tests and training.
export function greedyLine(bd, rng) {
  const caps = captureLines(bd);
  if (caps.length) return caps[0];
  const safe = safeLines(bd);
  return pick(safe.length ? safe : openList(bd), rng);
}
export const randomLine = (bd, rng) => pick(openList(bd), rng);
export { hardLine, safeLines, captureLines };

export function botMove(view, botId, difficulty = 'medium', rng = Math.random, opts = {}) {
  if (!view || view.over || view.turn !== botId) return { move: null, thinkMs: 0 };
  const bd = fromView(view);
  let l;
  if (difficulty === 'easy') l = easyLine(bd, rng);
  else if (difficulty === 'hard') l = hardLine(bd, view, botId, rng, opts);
  else l = mediumLine(bd, rng);
  const m = bd.g.moves[l];
  const isCapture = bd.g.lineBoxes[l].some((b) => bd.sides[b] === 3);
  const streak = isCapture && view.lastMove && view.lastMove.by === botId && view.lastBoxes && view.lastBoxes.length > 0;
  const thinkMs = streak ? 250 + Math.floor(rng() * 250) : 500 + Math.floor(rng() * 1000);
  return { move: { o: m.o, r: m.r, c: m.c }, thinkMs };
}
