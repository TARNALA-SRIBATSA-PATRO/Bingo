// Self-play training for the tabletennis bot (shared trainer games/racquet/train.js) -> games/tabletennis/policy.json.
// Run: node tools/train-tabletennis.mjs   (about 2 to 4 minutes)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import rules from '../games/tabletennis/index.js';
import { train, winRate } from '../games/racquet/train.js';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'games', 'tabletennis', 'policy.json');
const pol = train(rules, 'tabletennis', { iters: 150, games: 40, seconds: 240 });
fs.writeFileSync(out, JSON.stringify(pol));
const base = { weights: {} };
console.log('trained vs untrained (hard vs hard, 200 games):', winRate(rules, 'tabletennis', pol, base, 200, 50000).toFixed(3));
console.log('wrote', out, fs.statSync(out).size, 'bytes');
