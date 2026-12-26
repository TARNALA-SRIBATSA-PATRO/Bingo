// Offline self-play training for the hard backgammon bot: TD(lambda), TD-Gammon style.
// A small network (199 inputs, games/backgammon/bot.js encode(); H sigmoid hidden units; one
// sigmoid output = chance that the player who has just moved wins) plays itself greedily; after
// every move the previous estimate is pulled toward the next one, and the last toward the result.
// Seeded, so a run is reproducible. Writes games/backgammon/policy.json.
//
//   node tools/train-backgammon.mjs [games=30000] [seed=7] [hidden=16] [maxSeconds=420]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import game, { START, toFrame, enumerate, stepInPlace, frameToAbs, CHECKERS } from '../games/backgammon/index.js';
import { N_IN, encode, evaluate, flip, simpleEval, botMove } from '../games/backgammon/bot.js';

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sig = (x) => 1 / (1 + Math.exp(-x));

function newNet(H, rng) {
  const w1 = new Float64Array(H * N_IN), b1 = new Float64Array(H), w2 = new Float64Array(H);
  for (let i = 0; i < w1.length; i++) w1[i] = (rng() - 0.5) * 0.2;
  for (let h = 0; h < H; h++) w2[h] = (rng() - 0.5) * 0.2;
  return { hidden: H, w1, b1, w2, b2: 0 };
}

const IDX = new Int32Array(64), VAL = new Float64Array(64);
// Forward pass with the gradient of the output written into g (dense, same layout as the net).
function forwardGrad(net, p, g) {
  const n = encode(p, IDX, VAL);
  const H = net.hidden;
  const hs = new Float64Array(H);
  let o = net.b2;
  for (let h = 0; h < H; h++) {
    let a = net.b1[h];
    const off = h * N_IN;
    for (let k = 0; k < n; k++) a += net.w1[off + IDX[k]] * VAL[k];
    hs[h] = sig(a);
    o += net.w2[h] * hs[h];
  }
  o = sig(o);
  const go = o * (1 - o);
  g.w1.fill(0);
  for (let h = 0; h < H; h++) {
    g.w2[h] = go * hs[h];
    const gh = go * net.w2[h] * hs[h] * (1 - hs[h]);
    g.b1[h] = gh;
    const off = h * N_IN;
    for (let k = 0; k < n; k++) g.w1[off + IDX[k]] = gh * VAL[k];
  }
  g.b2 = go;
  return o;
}

const randDice = (rng) => {
  const a = 1 + Math.floor(rng() * 6), b = 1 + Math.floor(rng() * 6);
  return a === b ? [a, a, a, a] : [a, b];
};

// Greedy one-ply play under `net` for the frame position p.
function greedy(p, dice, net) {
  const { finals } = enumerate(p, dice);
  if (!finals.length) return p;
  let best = finals[0].p, bv = -1;
  for (const f of finals) {
    const v = evaluate(f.p, net);
    if (v > bv) { bv = v; best = f.p; }
  }
  return best;
}

function train({ games, seed, hidden, maxSeconds }) {
  const rng = mulberry32(seed);
  const net = newNet(hidden, rng);
  const H = hidden;
  const g = { w1: new Float64Array(H * N_IN), b1: new Float64Array(H), w2: new Float64Array(H), b2: 0 };
  const e = { w1: new Float64Array(H * N_IN), b1: new Float64Array(H), w2: new Float64Array(H), b2: 0 };
  const lambda = 0.7;
  const t0 = Date.now();
  let played = 0;
  for (let gi = 0; gi < games; gi++) {
    if ((Date.now() - t0) / 1000 > maxSeconds) break;
    const frac = Math.max(gi / games, (Date.now() - t0) / 1000 / maxSeconds);
    const alpha = Math.max(0.02, 0.1 * (1 - frac));
    e.w1.fill(0); e.b1.fill(0); e.w2.fill(0); e.b2 = 0;
    // p: frame of the player to move. mover: 0/1 absolute seat (only for the sign of the target).
    let p = toFrame(START, [0, 0], [0, 0], 0);
    let mover = 0;
    let prevY = null;
    let winner = -1;
    for (let ply = 0; ply < 3000; ply++) {
      const after = greedy(p, randDice(rng), net);
      if (after.off >= CHECKERS) { winner = mover; break; }
      const v = forwardGrad(net, after, g);
      const sign = mover === 0 ? 1 : -1; // Y = chance seat 0 wins
      const y = mover === 0 ? v : 1 - v;
      if (prevY !== null) {
        const d = alpha * (y - prevY);
        for (let i = 0; i < e.w1.length; i++) net.w1[i] += d * e.w1[i];
        for (let h = 0; h < H; h++) { net.b1[h] += d * e.b1[h]; net.w2[h] += d * e.w2[h]; }
        net.b2 += d * e.b2;
      }
      for (let i = 0; i < e.w1.length; i++) e.w1[i] = lambda * e.w1[i] + sign * g.w1[i];
      for (let h = 0; h < H; h++) { e.b1[h] = lambda * e.b1[h] + sign * g.b1[h]; e.w2[h] = lambda * e.w2[h] + sign * g.w2[h]; }
      e.b2 = lambda * e.b2 + sign * g.b2;
      prevY = y;
      p = flip(after);
      mover = 1 - mover;
    }
    if (winner >= 0 && prevY !== null) {
      const d = alpha * ((winner === 0 ? 1 : 0) - prevY);
      for (let i = 0; i < e.w1.length; i++) net.w1[i] += d * e.w1[i];
      for (let h = 0; h < H; h++) { net.b1[h] += d * e.b1[h]; net.w2[h] += d * e.w2[h]; }
      net.b2 += d * e.b2;
    }
    played++;
    if ((gi + 1) % 2000 === 0) console.log(`game ${gi + 1}  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  return { net, played, seconds: (Date.now() - t0) / 1000 };
}

// Plays one single game (no cube) through the real rules with botMove-style pickers.
// pickers[i](view, pid, rng) -> { from, to }. Returns the final state.
export function playGame(pickers, rng, options = {}) {
  const ids = ['p0', 'p1'];
  let s = game.setup({ players: ids, options, rng, now: 0 });
  let guard = 0;
  while (s.phase !== 'over' && s.phase !== 'gameover' && guard++ < 5000) {
    const pid = s.turn;
    if (s.phase === 'roll') { stepInPlace(s, pid, { type: 'roll' }, rng); continue; }
    if (s.phase !== 'move') break;
    const v = game.view(s, pid);
    const m = pickers[ids.indexOf(pid)](v, pid, rng);
    stepInPlace(s, pid, { type: 'move', from: m.from, to: m.to }, rng);
  }
  return s;
}

export const picker = (level) => (v, pid, rng) => {
  if (level === 'random') { const l = v.legal[Math.floor(rng() * v.legal.length)]; return l; }
  return botMove(v, pid, level, rng).move;
};

// Win rate of `a` against `b`, alternating seats.
export function match(a, b, games, seed) {
  const rng = mulberry32(seed);
  let wins = 0;
  for (let gi = 0; gi < games; gi++) {
    const aSeat = gi % 2;
    const pk = aSeat === 0 ? [a, b] : [b, a];
    const s = playGame(pk, rng);
    const w = s.lastGame?.winner;
    if (w === 'p' + aSeat) wins++;
  }
  return wins / games;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'games', 'backgammon', 'policy.json');

// `node tools/train-backgammon.mjs eval [games]`: measures the shipped policy.json and stores the
// numbers in its eval block (a fresh process, so bot.js loads the new weights).
if (isMain && process.argv[2] === 'eval') {
  const n = Number(process.argv[3]) || 200;
  const hard = picker('hard'), med = picker('medium'), easy = picker('easy'), rnd = picker('random');
  const t1 = Date.now();
  const ev = {
    games: n,
    hardVsRandom: match(hard, rnd, n, 101),
    hardVsEasy: match(hard, easy, n, 202),
    hardVsMedium: match(hard, med, n, 303),
    mediumVsEasy: match(med, easy, n, 404),
    easyVsRandom: match(easy, rnd, n, 505),
  };
  const out = JSON.parse(fs.readFileSync(file, 'utf8'));
  out.eval = ev;
  fs.writeFileSync(file, JSON.stringify(out));
  console.log('eval', ev, `${((Date.now() - t1) / 1000).toFixed(0)} s`, fs.statSync(file).size, 'bytes');
} else if (isMain) {
  const games = Number(process.argv[2]) || 30000;
  const seed = Number(process.argv[3]) || 7;
  const hidden = Number(process.argv[4]) || 16;
  const maxSeconds = Number(process.argv[5]) || 420;
  const { net, played, seconds } = train({ games, seed, hidden, maxSeconds });
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const out = {
    version: 1,
    method: 'TD(lambda=0.7) self-play, 199 TD-Gammon style inputs, one sigmoid hidden layer, output = win chance of the side that just moved',
    games: played, seed, seconds: Math.round(seconds),
    hidden: net.hidden,
    w1: Array.from(net.w1, r3), b1: Array.from(net.b1, r3), w2: Array.from(net.w2, r3), b2: r3(net.b2),
    eval: {},
  };
  fs.writeFileSync(file, JSON.stringify(out));
  console.log('trained', played, 'games in', Math.round(seconds), 's; wrote', fs.statSync(file).size, 'bytes. Run with "eval" to measure.');
}
void simpleEval; void frameToAbs;
