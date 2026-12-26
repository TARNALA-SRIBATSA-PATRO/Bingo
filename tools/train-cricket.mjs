// Self-play trainer for the cricket bot (games/cricket/bot.js). Writes games/cricket/policy.json.
//   node tools/train-cricket.mjs            train (about 20-40 s), then print win rates
//   node tools/train-cricket.mjs --eval     only print win rates of the saved policy
//
// Three alternating rounds, all through the real engine functions (makeDelivery, resolveBall):
// 1. Batting: for every ball class (kind x length x line) and situation (a wicket worth 4, 10 or
//    25 runs), every shot on the menu is tried many times against the deliveries the current
//    bowling policy produces, with the hard bot's timing error; the shot with the best
//    runs - lambda * wickets wins the class.
// 2. Bowling: every delivery on the menu is bowled many times at that batter; its average runs and
//    wickets are stored, and the hard bowler prefers the lowest runs - lambda * wickets.
// 3. Repeat with the new bowling mix, so each side answers the other.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import rules, { makeDelivery, resolveBall, gauss, MAX_LATE_MS } from '../games/cricket/index.js';
import { BAT_ACTIONS, BOWL_ACTIONS, LAMBDAS, TIMING_SD, METER_SD, timingSd, classOf, botMove, N_CLASS } from '../games/cricket/bot.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '..', 'games', 'cricket', 'policy.json');
const mk = (s = 1) => { let x = s >>> 0; return () => { x = (x + 0x6D2B79F5) >>> 0; let t = x; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const rng = mk(2026);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function bowlFrom(a, sd = METER_SD.hard) {
  return makeDelivery({ kind: a.kind, line: a.line, length: a.length, speed: a.speed, meter: clamp(0.5 + gauss(rng) * sd, 0, 1) }, rng);
}
function batOn(ball, a, run) {
  const t = Math.round(clamp(ball.arrive + gauss(rng) * timingSd('hard', ball), 0, ball.arrive + MAX_LATE_MS));
  return resolveBall(ball, { shot: 'play', t, dir: a.dir, power: a.power, loft: a.loft, run }, rng);
}

function trainBat(bowlMix) {
  // Pool of deliveries by class from the bowling mix (uniform when none yet).
  const pools = Array.from({ length: N_CLASS }, () => []);
  for (let i = 0; i < 60000; i++) {
    const a = bowlMix && i % 2 ? bowlMix() : BOWL_ACTIONS[Math.floor(rng() * BOWL_ACTIONS.length)];
    const b = bowlFrom(a);
    if (b.wide) continue;
    const c = classOf(b);
    if (pools[c].length < 300) pools[c].push(b);
  }
  // Classes never reached by the menu borrow the nearest class of the same kind.
  return LAMBDAS.map((lam, mode) => pools.map((pool, c) => {
    const p = pool.length ? pool : pools.find((q, j) => q.length && Math.floor(j / 20) === Math.floor(c / 20)) || pools.find(q => q.length);
    let best = 0, bestV = -Infinity;
    BAT_ACTIONS.forEach((a, ai) => {
      let v = 0;
      const n = Math.min(120, p.length * 2);
      for (let k = 0; k < n; k++) {
        const o = batOn(p[k % p.length], a, mode === 0);
        v += o.runs - (o.wicket ? lam : 0);
      }
      v /= n;
      if (v > bestV) { bestV = v; best = ai; }
    });
    return best;
  }));
}

function trainBowl(bat) {
  return LAMBDAS.map((lam, mode) => BOWL_ACTIONS.map(a => {
    let r = 0, w = 0;
    const n = 500;
    for (let k = 0; k < n; k++) {
      const b = bowlFrom(a);
      if (b.wide) { r += 1; continue; }
      const o = batOn(b, BAT_ACTIONS[bat[mode][classOf(b)]], mode === 0);
      r += o.runs + (b.noBall ? 1 : 0);
      if (o.wicket && !b.noBall) w += 1;
    }
    return [Number((r / n).toFixed(3)), Number((w / n).toFixed(4))];
  }));
}

function mixFrom(bowl, mode = 1) {
  const lam = LAMBDAS[mode];
  const score = bowl[mode].map(([r, w]) => -(r - lam * w));
  const mx = Math.max(...score);
  const ws = score.map(s => Math.exp((s - mx) / 0.15));
  const tot = ws.reduce((a, b) => a + b, 0);
  return () => { let t = rng() * tot; let i = 0; while (i < ws.length - 1 && (t -= ws[i]) > 0) i++; return BOWL_ACTIONS[i]; };
}

// Full matches between two bot levels through the rules module (timeouts never fire).
export function playMatch(lvA, lvB, seed, table) {
  const r = mk(seed);
  const levels = { a: lvA, b: lvB };
  let s = rules.setup({ players: ['a', 'b'], options: { overs: 2, wickets: 3 }, rng: r, now: 0 });
  let guard = 0;
  while (s.phase !== 'over' && guard++ < 2000) {
    const acts = rules.actors(s);
    if (!acts.length) { s = rules.onDeadline(s, { rng: r, now: 0 }); continue; }
    const id = acts[0];
    const lv = levels[id];
    const view = rules.view(s, id);
    let move;
    if (lv === 'random') {
      move = view.phase === 'bowl'
        ? { type: 'bowl', kind: ['pace', 'spin', 'yorker', 'bouncer'][Math.floor(r() * 4)], line: r() * 2 - 1, length: r(), speed: r(), meter: r() }
        : { type: 'bat', shot: 'play', t: Math.round(clamp(view.ball.arrive + gauss(r) * TIMING_SD.medium, 0, view.ball.arrive + MAX_LATE_MS)), dir: r() * 2 - 1, power: r(), loft: r() < 0.5, run: r() < 0.5 };
    } else move = botMove(view, id, lv, r).move;
    const err = rules.validate(s, id, move);
    if (err) throw new Error(`${lv} made an illegal move: ${err}`);
    s = rules.apply(s, id, move, { rng: r, now: 0 });
  }
  return rules.result(s);
}

export function winRate(lvA, lvB, games = 200) {
  let w = 0, d = 0;
  for (let g = 0; g < games; g++) {
    // swap seats every game so the toss is balanced
    const flip = g % 2 === 1;
    const res = flip ? playMatch(lvB, lvA, 1000 + g) : playMatch(lvA, lvB, 1000 + g);
    const me = flip ? 'b' : 'a';
    if (res.draw) d++; else if (res.winners.includes(me)) w++;
  }
  return { win: w / games, draw: d / games };
}

const isMain = process.argv[1] && import.meta.url.split('?')[0] === pathToFileURL(path.resolve(process.argv[1])).href;
const evalOnly = process.argv.includes('--eval');
if (isMain && !evalOnly) {
  const t0 = Date.now();
  let bat = trainBat(null);
  let bowl = trainBowl(bat);
  for (let round = 0; round < 2; round++) {
    bat = trainBat(mixFrom(bowl));
    bowl = trainBowl(bat);
  }
  const out = { version: 1, trainedAt: new Date().toISOString().slice(0, 10), lambdas: LAMBDAS, bat, bowl };
  fs.writeFileSync(OUT, JSON.stringify(out) + '\n');
  console.log(`wrote ${OUT} (${fs.statSync(OUT).size} bytes) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  console.log('best bowling (mode 1):', bowl[1].map((v, i) => [i, v]).sort((a, b) => (a[1][0] - 10 * a[1][1]) - (b[1][0] - 10 * b[1][1])).filter((_, k, arr) => k < 3 || k > arr.length - 3).map(([i, v]) => `${JSON.stringify(BOWL_ACTIONS[i])} ${v}`).join('\n  '));
}
if (isMain && (evalOnly || process.argv.includes('--rates'))) {
  for (const [a, b] of [['hard', 'easy'], ['hard', 'random'], ['hard', 'medium'], ['medium', 'easy']]) {
    const r = winRate(a, b, 200);
    console.log(`${a} vs ${b}: win ${(r.win * 100).toFixed(1)}%  draw ${(r.draw * 100).toFixed(1)}%`);
  }
}
