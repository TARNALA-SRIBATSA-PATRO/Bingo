// Offline self-play training for the Sea Battle bot.
//
//   node tools/train-seabattle.mjs [gamesPerRound] [rounds]
//
// What is learned (written to games/seabattle/policy.json):
//   avoid[100]  how early opponents tend to shoot each cell. The hard bot lays out its fleet by
//               sampling legal layouts and keeping the one with the smallest avoid-sum.
//   prior[100]  where "typical human" fleets sit (edge-hugging, clustered). The hard bot's
//               density hunter weights its search by prior^0.3.
// How: fictitious-play style self-play. Each round the current placement policy lays out fleets;
// three hunter types shoot at them (a plain density hunter, a human-like parity hunter, and an
// adaptive density hunter whose prior is the bot's own placement frequency). The cell shoot-order
// statistics are blended into avoid, and the bot's placement frequency feeds the adaptive hunter
// the next round. The "typical human" fleet model is an assumption (edge and contact bias), not
// recorded data, and the numbers printed below are measured against these simulated opponents.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { N, FLEET, shipCells, randomFleet, checkFleet } from '../games/seabattle/index.js';
import { huntShot } from '../games/seabattle/bot.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'seabattle', 'policy.json');
const GAMES = Number(process.argv[2]) || 600;
const ROUNDS = Number(process.argv[3]) || 4;

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20260101);
const pick = (n) => Math.floor(rng() * n);

// Assumed human-typical fleet: ships like the edge and like touching other ships.
function humanFleet() {
  const ships = [];
  const occ = new Set();
  for (const len of FLEET) {
    const cands = [];
    for (let t = 0; t < 40; t++) {
      const dir = rng() < 0.5 ? 'h' : 'v';
      const r = pick(dir === 'v' ? N - len + 1 : N), c = pick(dir === 'h' ? N - len + 1 : N);
      const ship = { len, r, c, dir };
      const cells = shipCells(ship);
      if (cells.some(([a, b]) => occ.has(a * N + b))) continue;
      let w = 0;
      for (const [a, b] of cells) {
        if (a === 0 || b === 0 || a === N - 1 || b === N - 1) w += 1.1;
        for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (occ.has((a + da) * N + b + db)) w += 0.8;
      }
      cands.push([ship, Math.exp(w * 0.5)]);
    }
    if (!cands.length) return humanFleet();
    let tot = 0; for (const x of cands) tot += x[1];
    let u = rng() * tot, chosen = cands[0][0];
    for (const [s, w] of cands) { u -= w; if (u <= 0) { chosen = s; break; } }
    ships.push(chosen);
    for (const [a, b] of shipCells(chosen)) occ.add(a * N + b);
  }
  return ships;
}

// Human-like hunter: parity shots with a centre lean, then chase around hits.
function humanShot(info) {
  const shot = new Set(info.shots.map((s) => s.r * N + s.c));
  const sunkCells = new Set(info.sunk.flatMap((s) => shipCells(s).map(([r, c]) => r * N + c)));
  const hits = info.shots.filter((s) => s.res !== 'miss' && !sunkCells.has(s.r * N + s.c));
  if (hits.length) {
    const c = [];
    for (const h of hits) for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const r = h.r + dr, cc = h.c + dc;
      if (r >= 0 && cc >= 0 && r < N && cc < N && !shot.has(r * N + cc)) c.push(r * N + cc);
    }
    if (c.length) return c[pick(c.length)];
  }
  const free = [];
  for (let k = 0; k < N * N; k++) if (!shot.has(k)) free.push(k);
  const par = free.filter((k) => ((k % N) + Math.floor(k / N)) % 2 === 0);
  const pool = par.length && rng() < 0.85 ? par : free;
  let best = pool[pick(pool.length)], bw = -1;
  for (let i = 0; i < 4; i++) { // centre lean: best of a few samples by closeness to the middle
    const k = pool[pick(pool.length)];
    const w = 10 - Math.abs((k % N) - 4.5) - Math.abs(Math.floor(k / N) - 4.5) + rng() * 3;
    if (w > bw) { bw = w; best = k; }
  }
  return best;
}

// Play one hunter against one fleet. Returns the cell order. Stops when everything is sunk.
function hunt(fleet, shooter) {
  const shots = [], order = [];
  const cellsOf = fleet.map(shipCells);
  const info = { shots, sunk: [], afloat: FLEET.slice(), noTouch: false };
  const hitSet = new Set();
  while (info.sunk.length < fleet.length && order.length < 100) {
    const k = shooter(info);
    order.push(k);
    const r = Math.floor(k / N), c = k % N;
    const si = cellsOf.findIndex((cs) => cs.some(([a, b]) => a === r && b === c));
    const rec = { r, c, res: si < 0 ? 'miss' : 'hit' };
    shots.push(rec);
    if (si >= 0) {
      hitSet.add(k);
      if (cellsOf[si].every(([a, b]) => hitSet.has(a * N + b))) {
        rec.res = 'sunk';
        info.sunk.push(fleet[si]);
        info.afloat = FLEET.slice();
        for (const s of info.sunk) info.afloat.splice(info.afloat.indexOf(s.len), 1);
      }
    }
  }
  return order;
}

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const normalise = (v) => { const m = mean(v) || 1; return v.map((x) => x / m); };

function layoutPicker(avoid, K) {
  return () => {
    let best = null, bs = Infinity;
    for (let i = 0; i < K; i++) {
      const f = randomFleet(rng, false);
      let s = 0; for (const sh of f) for (const [r, c] of shipCells(sh)) s += avoid[r * N + c];
      s += (rng() - 0.5) * 0.4;
      if (s < bs) { bs = s; best = f; }
    }
    return best;
  };
}

// 1. Prior from the assumed human placement model.
const humanOcc = Array(N * N).fill(0);
for (let i = 0; i < 4000; i++) for (const s of humanFleet()) for (const [r, c] of shipCells(s)) humanOcc[r * N + c]++;
const prior = normalise(humanOcc).map((x) => Math.round(x * 1000) / 1000);

// 2. Fictitious-play placement training.
let avoid = Array(N * N).fill(0);
let adaptivePrior = Array(N * N).fill(1);
const T = 40;
for (let round = 1; round <= ROUNDS; round++) {
  const place = layoutPicker(avoid, 60);
  const early = Array(N * N).fill(0);
  const occ = Array(N * N).fill(0);
  const hunters = [
    (info) => huntShot(info, rng, null),
    humanShot,
    (info) => huntShot(info, rng, adaptivePrior),
  ];
  let n = 0;
  for (let g = 0; g < GAMES; g++) {
    const fleet = place();
    for (const sh of fleet) for (const [r, c] of shipCells(sh)) occ[r * N + c]++;
    const order = hunt(fleet, hunters[g % 3]);
    order.forEach((k, i) => { if (i < T) early[k] += 1 - i / T; });
    n++;
  }
  const e = early.map((x) => x / n);
  avoid = avoid.map((a, i) => (round === 1 ? e[i] : 0.5 * a + 0.5 * e[i]));
  adaptivePrior = normalise(occ.map((x) => x + 1));
  console.log(`round ${round}: mean avoid ${mean(avoid).toFixed(3)}, max ${Math.max(...avoid).toFixed(3)}`);
}
avoid = avoid.map((x) => Math.round(x * 1000) / 1000);

// 3. Evaluation (simulated opponents, so these are relative numbers).
function avgShots(makeFleet, shooter, games) {
  const xs = [];
  for (let i = 0; i < games; i++) xs.push(hunt(makeFleet(), shooter).length);
  return mean(xs);
}
const EV = 500;
const learned = layoutPicker(avoid, 60);
const rnd = () => randomFleet(rng, false);
const stats = {};
const evalHunters = { density: (info) => huntShot(info, rng, null), human: humanShot, adaptive: (info) => huntShot(info, rng, adaptivePrior) };
for (const [name, sh] of Object.entries(evalHunters)) {
  stats[name] = { randomFleet: +avgShots(rnd, sh, EV).toFixed(1), learnedFleet: +avgShots(learned, sh, EV).toFixed(1) };
  console.log(`hunter ${name}: shots to sink random fleet ${stats[name].randomFleet}, learned fleet ${stats[name].learnedFleet}`);
}
const hardOnRandom = avgShots(rnd, (info) => huntShot(info, rng), EV);
const hardOnHuman = avgShots(humanFleet, (info) => huntShot(info, rng), EV);
const plainOnHuman = avgShots(humanFleet, (info) => huntShot(info, rng, null), EV);
console.log(`bot shooter: random fleet ${hardOnRandom.toFixed(1)}; human-typical fleet ${hardOnHuman.toFixed(1)} (without prior ${plainOnHuman.toFixed(1)})`);
stats.shooter = { randomFleet: +hardOnRandom.toFixed(1), humanFleet: +hardOnHuman.toFixed(1), humanFleetNoPrior: +plainOnHuman.toFixed(1) };

fs.writeFileSync(OUT, JSON.stringify({ version: 1, avoid, prior, stats }));
console.log('wrote', OUT, fs.statSync(OUT).size, 'bytes');
