// Calibrates the Word Ladder bot: for each level, self-plays medium puzzles and picks how often it
// steps sideways or back and its pace so the usual time to arrive is close to a human target.
// Writes games/wordladder/policy.json.
import fs from 'node:fs';
import rules from '../games/wordladder/index.js';
import { botMove } from '../games/wordladder/bot.js';
import policy from '../games/wordladder/policy.json' with { type: 'json' };

const TARGET_S = { easy: 110, medium: 50, hard: 20 };
const WANDER = { easy: [0.45, 0.55, 0.65], medium: [0.15, 0.25, 0.35], hard: [0] };
const PACE = { easy: [5000, 6000], medium: [4500, 5500], hard: [4000, 4500, 5000] };

function seeded(n) { let x = n + 1; return () => { x = (x * 48271) % 2147483647; return x / 2147483647; }; }

function median(level) {
  const times = [];
  for (let g = 0; g < 60; g++) {
    const rng = seeded(g * 13 + 1);
    let s = rules.setup({ players: ['bot'], options: { time: 300 }, rng, now: 0 });
    let now = 0;
    while (!s.over && now < 300000) {
      const { move, thinkMs } = botMove(rules.view(s, 'bot'), 'bot', level, rng);
      if (!move) break;
      now += thinkMs;
      s = rules.apply(s, 'bot', move, { now });
    }
    times.push(s.over ? now / 1000 : 300);
  }
  return times.sort((a, b) => a - b)[30];
}

const best = {};
for (const level of Object.keys(TARGET_S)) {
  let found = null;
  for (const wander of WANDER[level]) {
    for (const paceMs of PACE[level]) {
      policy[level] = { wander, back: policy[level].back, paceMs };
      const off = Math.abs(median(level) - TARGET_S[level]);
      if (!found || off < found.off) found = { ...policy[level], off };
    }
  }
  delete found.off;
  best[level] = policy[level] = found;
  console.log(level, JSON.stringify(found), 'median s', median(level).toFixed(1));
}
fs.writeFileSync(new URL('../games/wordladder/policy.json', import.meta.url), JSON.stringify(best) + '\n');
