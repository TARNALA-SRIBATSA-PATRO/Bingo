// FreeCell offline tools.
//
//   node tools/train-freecell.mjs --deals [--range 32000] [--threads 8]
//       Runs the solver (games/freecell/solver.js) on every deal 1..range and writes the ones it
//       could not clear to games/freecell/deals.js, so the game only ever deals solvable tables.
//       A deal gets a plain search first, then up to two randomised restarts with a bigger budget.
//
//   node tools/train-freecell.mjs --bots [--deals 200]   (--deals here is how many to play)
//       Plays every bot level through the real rules on the same deals and prints clear rates,
//       moves per game and the slowest single bot move (must stay under 100 ms).
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 ? Number(process.argv[i + 1]) : dflt; };

async function vetRange(from, to) {
  const { deal } = await import('../games/freecell/index.js');
  const { fromBoard, solve } = await import('../games/freecell/solver.js');
  const { seededRng } = await import('../games/solitaire/core.js');
  const bad = [];
  for (let d = from; d <= to; d++) {
    const s = fromBoard(deal(d));
    let ok = solve(s, { budget: 40000, gWeight: 0.05 }).solved;
    for (let k = 0; !ok && k < 2; k++) ok = solve(s, { budget: 100000, noise: 0.6, rng: seededRng(d * 7 + k), gWeight: 0.05 }).solved;
    if (!ok) bad.push(d);
  }
  return bad;
}

if (!isMainThread) {
  vetRange(workerData.from, workerData.to).then((bad) => parentPort.postMessage(bad));
} else if (process.argv.includes('--deals') && !process.argv.includes('--bots')) {
  const range = arg('--range', 32000);
  const threads = arg('--threads', Math.max(1, os.cpus().length - 2));
  const per = Math.ceil(range / threads);
  const t0 = Date.now();
  const parts = [];
  for (let i = 0; i < threads; i++) {
    const from = i * per + 1;
    const to = Math.min(range, (i + 1) * per);
    if (from > to) break;
    parts.push(new Promise((res, rej) => {
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: { from, to } });
      w.once('message', res);
      w.once('error', rej);
    }));
  }
  const bad = (await Promise.all(parts)).flat().sort((a, b) => a - b);
  const file = path.join(ROOT, 'games', 'freecell', 'deals.js');
  const body = `// FreeCell deal numbers. Every deal 1..DEAL_RANGE is dealt from the seeded shuffle in
// games/solitaire/core.js; UNSOLVED lists the ones the solver (games/freecell/solver.js) could not
// clear in tools/train-freecell.mjs, and those are never dealt. Regenerate with:
//   node tools/train-freecell.mjs --deals
// Generated ${new Date().toISOString().slice(0, 10)}: ${range - bad.length} of ${range} deals cleared.
export const DEAL_RANGE = ${range};
export const UNSOLVED = [${bad.join(', ')}];
`;
  fs.writeFileSync(file, body);
  console.log(`vetted ${range} deals in ${Math.round((Date.now() - t0) / 1000)} s; ${bad.length} left out`);
} else if (process.argv.includes('--bots')) {
  const { benchBots } = await import('./solitaire-bench.mjs');
  await benchBots('freecell', { deals: arg('--deals', 200) });
} else {
  console.log('usage: node tools/train-freecell.mjs --deals | --bots');
}
