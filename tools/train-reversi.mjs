// Offline self-play training for the reversi evaluation weights (3 phases x 8 features).
// (1+lambda) evolution strategy against the current best; alternating colours, random openings.
// Usage: node tools/train-reversi.mjs [generations=20] [games=12]
import fs from 'node:fs';
import { initialBoard, legalCells, playOn } from '../games/reversi/index.js';
import { search, evaluate, tableEval, DEFAULT_W } from '../games/reversi/bot.js';

const OUT = new URL('../games/reversi/policy.json', import.meta.url);
function rngOf(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Plays one game; evalA/evalB are (board, side) => score. Returns +1 / 0 / -1 for A (A plays disc aDisc).
export function playGame(evalA, evalB, aDisc, depthA, depthB, rng, opening = 6) {
  let b = initialBoard(), side = 1, passes = 0;
  for (let ply = 0; ply < 130; ply++) {
    const cells = legalCells(b, side);
    if (!cells.length) { if (++passes >= 2) break; side = 3 - side; continue; }
    passes = 0;
    let c;
    if (ply < opening) c = cells[Math.floor(rng() * cells.length)];
    else {
      const A = side === aDisc;
      c = search(b, side, A ? depthA : depthB, 2500, A ? evalA : evalB, rng, 2).cell;
    }
    b = playOn(b, c, side);
    side = 3 - side;
  }
  let t = 0;
  for (const v of b) if (v) t += v === aDisc ? 1 : -1;
  return Math.sign(t);
}

export function match(evalA, evalB, games, depthA, depthB, seed) {
  const rng = rngOf(seed);
  let s = 0;
  for (let g = 0; g < games; g++) s += playGame(evalA, evalB, g % 2 ? 2 : 1, depthA, depthB, rng);
  return s / games;
}
export const evalOf = (w) => (b, s) => evaluate(b, s, w);
export { tableEval };

if (process.argv[1] && process.argv[1].endsWith('train-reversi.mjs')) {
  const gens = Number(process.argv[2] || 20), games = Number(process.argv[3] || 12);
  const rng = rngOf(11);
  let best = JSON.parse(JSON.stringify(DEFAULT_W));
  const scale = [4, 100, 60, 30, 3, 3, 3, 2];
  for (let g = 0; g < gens; g++) {
    let champ = null, champScore = 0.05;
    for (let k = 0; k < 4; k++) {
      const cand = best.map((ph) => ph.map((x, i) => x + (rng() - 0.5) * 2 * scale[i] * (1 - g / (gens * 1.3))));
      const s = match(evalOf(cand), evalOf(best), games, 3, 3, 500 + g * 10 + k);
      if (s > champScore) { champScore = s; champ = cand; }
    }
    if (champ) best = champ.map((ph) => ph.map((x) => Math.round(x * 10) / 10));
    fs.writeFileSync(OUT, JSON.stringify({ w: best }) + '\n');
    console.log(`gen ${g + 1}: ${champ ? 'improved ' + champScore.toFixed(2) : 'kept'}`);
  }
}
