// Backgammon bots. Every level sees only its own view.
//   easy:   a random legal step.
//   medium: greedy over full-turn plays with a hand-written evaluation.
//   hard:   expectiminimax. Every distinct end position of the turn is scored by a small neural
//           evaluation trained by TD(lambda) self-play (tools/train-backgammon.mjs ->
//           games/backgammon/policy.json); the best few are searched one ply deeper over all 21
//           opponent rolls, the opponent replying greedily under the same evaluation.
// The bot returns the first step of its chosen play and recomputes on every call (deterministic).
import policy from './policy.json' with { type: 'json' };
import { toFrame, enumerate, frameToAbs, applyFrameStep, posKey, CHECKERS } from './index.js';

export const N_IN = 199;

// Position seen by the player who has just moved (the opponent is to roll).
export function flip(p) {
  const b = new Array(24);
  for (let r = 0; r < 24; r++) b[r] = -p.b[23 - r];
  return { b, bar: p.obar, obar: p.bar, off: p.ooff, ooff: p.off };
}

// TD-Gammon style inputs, sparse: per point 4 units for each side (>=1, >=2, >=3, (n-3)/2),
// bar, borne off, pip counts and a contact flag.
export function encode(p, idx, val) {
  let n = 0;
  const b = p.b;
  let myPip = p.bar * 25, opPip = p.obar * 25;
  let myBack = p.bar > 0 ? 24 : -1; // furthest back own checker (frame index)
  let opBack = p.obar > 0 ? -1 : 24; // furthest back opponent checker (lowest index)
  for (let r = 0; r < 24; r++) {
    const c = b[r];
    if (c > 0) {
      const base = 4 * r;
      idx[n] = base; val[n++] = 1;
      if (c >= 2) { idx[n] = base + 1; val[n++] = 1; }
      if (c >= 3) { idx[n] = base + 2; val[n++] = 1; }
      if (c > 3) { idx[n] = base + 3; val[n++] = (c - 3) / 2; }
      myPip += c * (r + 1);
      if (r > myBack) myBack = r;
    } else if (c < 0) {
      const k = -c, base = 96 + 4 * r;
      idx[n] = base; val[n++] = 1;
      if (k >= 2) { idx[n] = base + 1; val[n++] = 1; }
      if (k >= 3) { idx[n] = base + 2; val[n++] = 1; }
      if (k > 3) { idx[n] = base + 3; val[n++] = (k - 3) / 2; }
      opPip += k * (24 - r);
      if (r < opBack) opBack = r;
    }
  }
  if (p.bar) { idx[n] = 192; val[n++] = p.bar / 2; }
  if (p.obar) { idx[n] = 193; val[n++] = p.obar / 2; }
  if (p.off) { idx[n] = 194; val[n++] = p.off / CHECKERS; }
  if (p.ooff) { idx[n] = 195; val[n++] = p.ooff / CHECKERS; }
  idx[n] = 196; val[n++] = myPip / 100;
  idx[n] = 197; val[n++] = opPip / 100;
  if (myBack > opBack) { idx[n] = 198; val[n++] = 1; } // still in contact
  return n;
}

const sig = (x) => 1 / (1 + Math.exp(-x));
const IDX = new Int32Array(64);
const VAL = new Float64Array(64);

// Probability that the player who just moved (frame owner) wins.
export function evaluate(p, net = policy) {
  if (p.off >= CHECKERS) return 1;
  if (p.ooff >= CHECKERS) return 0;
  const n = encode(p, IDX, VAL);
  const H = net.hidden, w1 = net.w1, b1 = net.b1, w2 = net.w2;
  let o = net.b2;
  for (let h = 0; h < H; h++) {
    let a = b1[h];
    const off = h * N_IN;
    for (let k = 0; k < n; k++) a += w1[off + IDX[k]] * VAL[k];
    o += w2[h] * sig(a);
  }
  return sig(o);
}

// Hand-written evaluation for the medium bot (frame owner just moved).
export function simpleEval(p) {
  if (p.off >= CHECKERS) return 1e6;
  const b = p.b;
  let myPip = p.bar * 25, opPip = p.obar * 25, made = 0, blots = 0, opFurthest = 24;
  for (let r = 0; r < 24; r++) if (b[r] < 0 && r < opFurthest) opFurthest = r;
  if (p.obar) opFurthest = -1;
  for (let r = 0; r < 24; r++) {
    const c = b[r];
    if (c > 0) {
      myPip += c * (r + 1);
      if (c >= 2 && r <= 7) made += r <= 5 ? 1.2 : 0.8;
      if (c === 1 && r > opFurthest) blots += r >= 12 ? 0.6 : 1;
    } else if (c < 0) opPip += -c * (24 - r);
  }
  return (opPip - myPip) * 0.03 + made * 0.5 - blots * 0.7 + p.obar * 0.9 + p.off * 0.15;
}

const ROLLS = [];
for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) ROLLS.push({ dice: a === b ? [a, a, a, a] : [a, b], w: a === b ? 1 / 36 : 2 / 36 });

const NODE_CAP = 120;    // distinct opponent positions per ply level in the look-ahead
const DEEP_K = 3;         // candidates searched one ply deeper
const DEEP_BUDGET = 1800; // opponent positions scored in the whole look-ahead (keeps a move < 100 ms)

// True while the two sides can still hit each other.
function contact(p) {
  let myBack = p.bar > 0 ? 24 : -1, opBack = p.obar > 0 ? -1 : 24;
  for (let r = 0; r < 24; r++) {
    if (p.b[r] > 0 && r > myBack) myBack = r;
    if (p.b[r] < 0 && r < opBack) opBack = r;
  }
  return myBack > opBack;
}

// Greedy best value for the side to move in frame `q` with `dice` (its win probability).
function greedyValue(q, dice, net, budget) {
  const { finals } = enumerate(q, dice, NODE_CAP);
  // No play: the side to move passes, so it is in the "just moved" seat of its own frame.
  if (!finals.length) { budget.n += 1; return evaluate(q, net); }
  let best = -1;
  for (const f of finals) {
    const v = evaluate(f.p, net);
    if (v > best) best = v;
    if (best >= 1) break;
  }
  budget.n += finals.length;
  return best;
}

// Chooses a full play for the frame position `p` with remaining `dice`. Returns the step list.
// The look-ahead stops at a fixed amount of work (not time), so the choice is deterministic.
export function choosePlay(p, dice, level = 'hard', net = policy) {
  const { finals } = enumerate(p, dice);
  if (!finals.length) return null;
  if (finals.length === 1) return finals[0].seq;
  const scored = finals.map((f) => ({ f, v: level === 'medium' ? simpleEval(f.p) : evaluate(f.p, net) }));
  scored.sort((a, b) => b.v - a.v);
  if (level !== 'hard' || scored[0].f.p.off >= CHECKERS || !contact(p)) return scored[0].f.seq;
  if (scored[0].v - scored[1].v > 0.12) return scored[0].f.seq;
  const budget = { n: 0 };
  let best = scored[0], bestV = -1;
  for (const c of scored.slice(0, DEEP_K)) {
    const q = flip(c.f.p);
    let ev = 0, done = true;
    for (const r of ROLLS) {
      if (budget.n > DEEP_BUDGET) { done = false; break; }
      ev += r.w * (1 - greedyValue(q, r.dice, net, budget));
    }
    if (!done) break;
    if (ev > bestV + 1e-9) { bestV = ev; best = c; }
  }
  return best.f.seq;
}

// The rest of a chosen play, keyed by the position it leads to, so the later steps of the same
// turn are not searched again. Only a speed-up: without it the same play is recomputed.
const plans = new Map();
function remember(level, botId, p, rem, seq) {
  let q = p;
  const left = rem.slice();
  for (let i = 0; i < seq.length - 1; i++) {
    q = applyFrameStep(q, seq[i]).p;
    left.splice(left.indexOf(seq[i].die), 1);
    plans.set(level + '|' + botId + '|' + posKey(q) + '|' + left.join(','), seq.slice(i + 1));
  }
  while (plans.size > 64) plans.delete(plans.keys().next().value);
}

const clamp01 = (x) => Math.min(Math.max(Number(x) || 0, 0), 0.999999);
const think = (rng, lo, hi) => Math.round(lo + clamp01(rng()) * (hi - lo));

export function botMove(view, botId, difficulty = 'medium', rng = () => 0.5) {
  const none = { move: null, thinkMs: 0 };
  if (!view || view.turn !== botId || !view.seat || !(botId in view.seat)) return none;
  const seat = view.seat[botId];
  const me = toFrame(view.points, view.bar, view.off, seat);
  if (view.phase === 'double') {
    // Doubler is to roll, so the frame owner "has just moved": evaluate() is our win chance.
    const p = evaluate(me);
    return { move: { type: p > 0.25 ? 'take' : 'drop' }, thinkMs: think(rng, 700, 1400) };
  }
  if (view.phase === 'roll') {
    const cube = view.cube || {};
    if (difficulty === 'hard' && cube.enabled && !view.crawford && (cube.owner == null || cube.owner === botId) && cube.value < 64) {
      const pw = 1 - evaluate(flip(me));
      const myScore = view.score?.[botId] ?? 0;
      const alreadyEnough = myScore + cube.value >= view.match;
      if (!alreadyEnough && pw >= 0.72 && pw <= 0.88) return { move: { type: 'double' }, thinkMs: think(rng, 700, 1200) };
    }
    return { move: { type: 'roll' }, thinkMs: think(rng, 500, 800) };
  }
  if (view.phase !== 'move') return none;
  const legal = view.legal || [];
  if (!legal.length) return none;
  if (difficulty === 'easy') {
    const l = legal[Math.floor(clamp01(rng()) * legal.length)];
    return { move: { type: 'move', from: l.from, to: l.to }, thinkMs: think(rng, 600, 1100) };
  }
  const level = difficulty === 'hard' ? 'hard' : 'medium';
  const rem = view.remaining || [];
  const key = level + '|' + botId + '|' + posKey(me) + '|' + rem.join(',');
  let seq = plans.get(key) || null;
  if (!seq) {
    seq = choosePlay(me, rem, level);
    if (seq) remember(level, botId, me, rem, seq);
  }
  let step = null;
  if (seq && seq.length) {
    const f = seq[0];
    const from = frameToAbs(f.from, seat, true), to = frameToAbs(f.to, seat, false);
    if (legal.some((l) => l.from === from && l.to === to)) step = { from, to };
  }
  if (!step) step = { from: legal[0].from, to: legal[0].to };
  return { move: { type: 'move', ...step }, thinkMs: think(rng, 600, 1200) };
}

// The bot left the room: drop its remembered plays.
export function botForget(botId) {
  const tag = '|' + botId + '|';
  for (const k of [...plans.keys()]) if (k.includes(tag)) plans.delete(k);
}
