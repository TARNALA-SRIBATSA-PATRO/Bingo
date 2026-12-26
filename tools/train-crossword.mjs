// Calibrates the Crossword bot: for each level, self-plays solo 7x7 puzzles and picks the share of
// clues it knows and its pace per letter so the usual finishing time is close to a human target.
// Writes games/crossword/policy.json.
import fs from 'node:fs';
import rules from '../games/crossword/index.js';
import { botMove } from '../games/crossword/bot.js';
import policy from '../games/crossword/policy.json' with { type: 'json' };

const TARGET_S = { easy: 300, medium: 200, hard: 120 };
const KNOWS = { easy: [0.45, 0.55, 0.65], medium: [0.7, 0.75, 0.85], hard: [0.9, 0.95, 1] };
const PACE = { easy: [5000, 6000, 7000], medium: [4000, 4500, 5500], hard: [2600, 3200, 4000] };

function seeded(n) { let x = n + 1; return () => { x = (x * 48271) % 2147483647; return x / 2147483647; }; }

// Median seconds to finish (900 when it never does) and how often it finishes within the time.
function run(level) {
  const times = [];
  for (let g = 0; g < 40; g++) {
    const rng = seeded(g * 11 + 5);
    let s = rules.setup({ players: ['bot'], options: {}, rng, now: 0 });
    let now = 0;
    while (!s.over && now < 900000) {
      const { move, thinkMs } = botMove(rules.view(s, 'bot'), 'bot', level, rng);
      if (!move) { now = 900000; break; }
      now += thinkMs;
      s = rules.apply(s, 'bot', move, { now });
    }
    times.push(s.over ? now / 1000 : 900);
  }
  times.sort((a, b) => a - b);
  return { median: times[20], finished: times.filter((t) => t <= 600).length / 40 };
}

const best = {};
for (const level of Object.keys(TARGET_S)) {
  let found = null;
  for (const knows of KNOWS[level]) {
    for (const paceMs of PACE[level]) {
      policy[level] = { knows, paceMs };
      const off = Math.abs(run(level).median - TARGET_S[level]);
      if (!found || off < found.off) found = { knows, paceMs, off };
    }
  }
  best[level] = { knows: found.knows, paceMs: found.paceMs };
  policy[level] = best[level];
  console.log(level, JSON.stringify(best[level]), JSON.stringify(run(level)));
}
fs.writeFileSync(new URL('../games/crossword/policy.json', import.meta.url), JSON.stringify(best) + '\n');
