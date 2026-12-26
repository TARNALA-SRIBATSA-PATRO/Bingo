// Trains the Hand Cricket hard bot by self-play, writes games/handcricket/policy.json.
//
// 1. Every ball state (balls left, wickets left, runs needed) is a 6x6 zero-sum game. Working
//    backwards from the last ball, batter and bowler play it against each other with regret
//    matching until their average mixes settle: that is the equilibrium strategy.
// 2. The mixes are averaged into coarse situation buckets so the file stays small.
// 3. The opponent-reading settings (how far to lean on the best reply) are chosen by playing
//    full matches against a pool of habit-bound players.
import fs from 'node:fs';
import rules, { BALLS_PER_OVER } from '../games/handcricket/index.js';
import { botMove, mixFor, sample, bucket, B_EDGES, R_EDGES } from '../games/handcricket/bot.js';

const MAXB = 5 * BALLS_PER_OVER;
const MAXW = 3;
const MAXN = MAXB * 6 + 2;

// payoff[i][j]: value to the batter when batter throws i+1 and bowler j+1.
function solve(payoff, iters) {
  const rb = new Float64Array(6), rw = new Float64Array(6), sb = new Float64Array(6), sw = new Float64Array(6);
  const pb = new Float64Array(6), pw = new Float64Array(6), ub = new Float64Array(6), uw = new Float64Array(6);
  const strategy = (r, p) => {
    let t = 0;
    for (let i = 0; i < 6; i += 1) t += r[i];
    for (let i = 0; i < 6; i += 1) p[i] = t > 0 ? r[i] / t : 1 / 6;
  };
  let value = 0;
  for (let k = 1; k <= iters; k += 1) {
    strategy(rb, pb); strategy(rw, pw);
    let v = 0;
    ub.fill(0); uw.fill(0);
    for (let i = 0; i < 6; i += 1) for (let j = 0; j < 6; j += 1) {
      const x = payoff[i * 6 + j];
      ub[i] += pw[j] * x; uw[j] += pb[i] * x; v += pb[i] * pw[j] * x;
    }
    for (let i = 0; i < 6; i += 1) {
      rb[i] = Math.max(0, rb[i] + ub[i] - v);
      rw[i] = Math.max(0, rw[i] + v - uw[i]);
      sb[i] += pb[i] * k; sw[i] += pw[i] * k;
    }
    value += v * k;
  }
  const n = (a) => { const t = a.reduce((x, y) => x + y, 0); return Array.from(a, (x) => x / t); };
  return { bat: n(sb), bowl: n(sw), value: value / (iters * (iters + 1) / 2) };
}

const acc = new Map();
function record(key, sol) {
  let row = acc.get(key);
  if (!row) { row = new Array(13).fill(0); acc.set(key, row); }
  for (let i = 0; i < 6; i += 1) { row[i] += sol.bat[i]; row[6 + i] += sol.bowl[i]; }
  row[12] += 1;
}

const t0 = Date.now();
const pay = new Float64Array(36);
// Chase: probability the batter wins (a tie counts half) with b balls, w wickets, `need` to win.
const chase = Array.from({ length: MAXB + 1 }, () => Array.from({ length: MAXW + 1 }, () => new Float64Array(MAXN)));
const ended = (need) => (need <= 0 ? 1 : need === 1 ? 0.5 : 0);
const chaseValue = (b, w, need) => (need <= 0 ? 1 : b === 0 || w === 0 ? ended(need) : chase[b][w][need]);
for (let b = 1; b <= MAXB; b += 1) for (let w = 1; w <= MAXW; w += 1) for (let need = 1; need <= Math.min(MAXN - 1, b * 6 + 2); need += 1) {
  if (need > b * 6 + 1) { chase[b][w][need] = 0; continue; }
  for (let i = 0; i < 6; i += 1) for (let j = 0; j < 6; j += 1) pay[i * 6 + j] = i === j ? chaseValue(b - 1, w - 1, need) : chaseValue(b - 1, w, need - i - 1);
  const sol = solve(pay, 120);
  chase[b][w][need] = sol.value;
  if (need <= b * 6) record(`c${w}.${bucket(b, B_EDGES)}.${bucket(need / b, R_EDGES)}`, sol);
}
// First innings: probability of winning the match, for each (overs, wickets) setting.
for (const overs of [1, 2, 5]) for (const wk of [1, 3]) {
  const B = overs * BALLS_PER_OVER;
  const after = (score) => 1 - chaseValue(B, wk, Math.min(MAXN - 1, score + 1));
  const V = Array.from({ length: B + 1 }, () => Array.from({ length: wk + 1 }, () => new Float64Array(B * 6 + 1)));
  for (let b = 0; b <= B; b += 1) for (let w = 0; w <= wk; w += 1) for (let score = (B - b) * 6; score >= 0; score -= 1) {
    if (b === 0 || w === 0) { V[b][w][score] = after(score); continue; }
    for (let i = 0; i < 6; i += 1) for (let j = 0; j < 6; j += 1) pay[i * 6 + j] = i === j ? V[b - 1][w - 1][score] : V[b - 1][w][Math.min(B * 6, score + i + 1)];
    const sol = solve(pay, 120);
    V[b][w][score] = sol.value;
    // Scores far above a typical innings are not representative of real play.
    if (score <= (B - b) * 4.5 + 3) record(`f${w}.${bucket(b, B_EDGES)}`, sol);
  }
}
const table = {};
for (const [key, row] of acc) table[key] = row.slice(0, 12).map((v) => Math.round((1000 * v) / row[12]));
console.log(`solved in ${((Date.now() - t0) / 1000).toFixed(1)}s, ${acc.size} buckets`);

// ---- opponent reading ----
const mk = (s) => { let x = s >>> 0; return () => { x = (x + 0x6D2B79F5) >>> 0; let t = x; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const habit = (rng) => {
  const w = [0, 0, 0, 0, 0, 0].map(() => 0.2 + rng() ** 3 * 2);
  const t = w.reduce((a, b) => a + b, 0);
  return w.map((v) => v / t);
};
function match(params, seed) {
  const rng = mk(seed);
  const fav = habit(mk(seed * 7 + 1));
  let s = rules.setup({ players: ['bot', 'foe'], options: { overs: [1, 2, 5][seed % 3], wickets: [1, 3][seed % 2] }, rng, now: 0 });
  while (s.phase !== 'over') {
    const actors = rules.actors(s);
    if (!actors.length) { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
    const id = actors[0];
    const view = rules.view(s, id);
    let move;
    if (s.phase !== 'play') move = botMove(view, id, 'hard', rng).move;
    else if (id === 'bot') move = { n: sample(mixFor(view, id, 'hard', params), rng) };
    else move = { n: seed % 4 === 0 ? sample(mixFor(view, id, 'easy'), rng) : sample(fav, rng) };
    s = rules.apply(s, id, move, { rng, now: 0 });
  }
  const r = rules.result(s);
  return r.draw ? 0.5 : r.winners[0] === 'bot' ? 1 : 0;
}
let best = null;
for (const lean of [0.35, 0.55, 0.75]) for (const full of [6, 12]) for (const temp of [0.35, 1]) {
  const params = { table, lean, full, temp, prior: 2 };
  let score = 0;
  for (let k = 1; k <= 600; k += 1) score += match(params, k);
  if (!best || score > best.score) best = { score, lean, full, temp };
}
const out = { v: 1, lean: best.lean, full: best.full, temp: best.temp, prior: 2, table };
fs.writeFileSync(new URL('../games/handcricket/policy.json', import.meta.url), JSON.stringify(out));
console.log(`lean ${best.lean} full ${best.full} temp ${best.temp}: ${(best.score / 6).toFixed(1)}% vs habit players; ${JSON.stringify(out).length} bytes`);
