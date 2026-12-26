// Offline self-play training for the Star Checkers evaluation weights (6 features) and the
// follow-up blend. (1+lambda) evolution strategy: each candidate plays 2-player races against the
// current best (alternating who starts, two random opening moves each), and replaces it when it
// wins clearly. Usage: node tools/train-starcheckers.mjs [generations=30] [games=80] [lambda=6]
// Also: node tools/train-starcheckers.mjs --eval [games=200]  (win rates, nothing written)
import fs from 'node:fs';
import { N_HOLES, POINTS, SEATS, opposite, allMoves } from '../games/starcheckers/index.js';
import { choose, DEFAULT_W, NF } from '../games/starcheckers/bot.js';

const OUT = new URL('../games/starcheckers/policy.json', import.meta.url);
export function rngOf(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function startBoard(n) {
  const b = new Array(N_HOLES).fill(0);
  SEATS[n].forEach((p, k) => { for (const i of POINTS[p].cells) b[i] = k + 1; });
  return b;
}
function won(b, slot, target) {
  let own = 0;
  for (const i of POINTS[target].cells) { if (b[i] === 0) return false; if (b[i] === slot) own++; }
  return own > 0;
}
function inT(b, slot, target) { let n = 0; for (const i of POINTS[target].cells) if (b[i] === slot) n++; return n; }

// pickers[k](board, slot, home, rng) -> path. Returns the winning seat index, or -1 (turn cap).
export function race(pickers, rng, { opening = 2, cap = 200, first = 0 } = {}) {
  const n = pickers.length;
  const seats = SEATS[n];
  const b = startBoard(n);
  for (let t = 0; t < cap * n; t++) {
    const k = (first + t) % n;
    const slot = k + 1, home = seats[k];
    let path;
    if (t < opening * n) { const ms = allMoves(b, slot); path = ms.length ? ms[Math.floor(rng() * ms.length)].path : null; }
    else path = pickers[k](b, slot, home, rng);
    if (!path) continue;
    b[path[0]] = 0; b[path[path.length - 1]] = slot;
    if (won(b, slot, opposite(home))) return k;
  }
  let best = -1, bv = -1;
  for (let k = 0; k < n; k++) { const v = inT(b, k + 1, opposite(seats[k])); if (v > bv) { bv = v; best = k; } else if (v === bv) best = -1; }
  return best;
}

export const hardWith = (w, gamma) => (b, slot, home, rng) => choose(b, slot, home, { w, gamma, rng, noise: 0.01, deep: true });
export const level = (difficulty) => (b, slot, home, rng) => {
  if (difficulty === 'random') { const ms = allMoves(b, slot); return ms[Math.floor(rng() * ms.length)].path; }
  if (difficulty === 'easy') { if (rng() < 0.3) { const ms = allMoves(b, slot); return ms[Math.floor(rng() * ms.length)].path; } return choose(b, slot, home, { noise: 6, rng, deep: false }); }
  if (difficulty === 'medium') return choose(b, slot, home, { noise: 1.2, rng, deep: false });
  return choose(b, slot, home, { noise: 0.01, rng, deep: true });
};

// Score of A vs B in 2-player races: wins - losses over games.
function duel(A, B, games, seed) {
  const rng = rngOf(seed);
  let s = 0;
  for (let g = 0; g < games; g++) {
    const w = race([A, B], rng, { first: g % 2 });
    if (w === 0) s++; else if (w === 1) s--;
  }
  return s / games;
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain && process.argv[2] === '--eval') {
  const games = Number(process.argv[3]) || 200;
  const rng = rngOf(99);
  for (const opp of ['random', 'easy', 'medium']) {
    let w = 0, l = 0, d = 0;
    const t0 = Date.now();
    for (let g = 0; g < games; g++) {
      const pick = g % 2 ? [level(opp), level('hard')] : [level('hard'), level(opp)];
      const r = race(pick, rng, { opening: 1 });
      const hardSeat = g % 2 ? 1 : 0;
      if (r === hardSeat) w++; else if (r === -1) d++; else l++;
    }
    console.log(`hard vs ${opp}: ${w} wins, ${l} losses, ${d} undecided of ${games} (${((100 * w) / games).toFixed(1)}%) ${Date.now() - t0} ms`);
  }
  for (const n of [3, 6]) {
    const wins = new Array(n).fill(0);
    const N = n === 3 ? 60 : 30;
    for (let g = 0; g < N; g++) {
      const pick = Array.from({ length: n }, (_, k) => level(k === g % n ? 'hard' : 'medium'));
      const r = race(pick, rng, { opening: 1 });
      if (r >= 0) wins[r === g % n ? 0 : 1]++;
    }
    console.log(`${n} players, one hard vs ${n - 1} medium: hard won ${wins[0]} of ${N}, the others ${wins[1]}`);
  }
} else if (isMain) {
  const gens = Number(process.argv[2]) || 30;
  const games = Number(process.argv[3]) || 80;
  const lambda = Number(process.argv[4]) || 6;
  const rng = rngOf(7);
  let best = { w: DEFAULT_W.slice(), gamma: 0.6 };
  let sigma = 0.35;
  const t0 = Date.now();
  for (let g = 0; g < gens; g++) {
    let improved = false;
    for (let c = 0; c < lambda; c++) {
      const w = best.w.map((x) => Math.max(0, x * Math.exp(sigma * (rng() * 2 - 1))));
      const gamma = Math.min(0.9, Math.max(0.1, best.gamma + sigma * 0.3 * (rng() * 2 - 1)));
      const score = duel(hardWith(w, gamma), hardWith(best.w, best.gamma), games, 1000 * g + c);
      // accept only a clear win that holds up on a second, independent set of games
      if (score > 0.1 && duel(hardWith(w, gamma), hardWith(best.w, best.gamma), games, 777777 + 1000 * g + c) > 0.05) { best = { w, gamma }; improved = true; console.log(`gen ${g} cand ${c}: ${score.toFixed(2)} -> new best ${w.map((x) => x.toFixed(3)).join(' ')} gamma ${gamma.toFixed(2)}`); break; }
    }
    if (!improved) sigma *= 0.85;
    if (Date.now() - t0 > 8 * 60 * 1000) break;
  }
  const norm = best.w[0] || 1;
  const out = { w: best.w.map((x) => Number((x / norm).toFixed(4))), gamma: Number(best.gamma.toFixed(3)), features: ['distance', 'spread', 'lateral', 'inTarget', 'atHome', 'straggler'], trained: `${gens} generations x ${lambda} candidates x ${games} games` };
  if (out.w.length !== NF) throw new Error('bad weights');
  fs.writeFileSync(OUT, JSON.stringify(out) + '\n');
  console.log('wrote', OUT.pathname, JSON.stringify(out), `${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
