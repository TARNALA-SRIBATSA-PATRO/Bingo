// Fits the Word Search bot's pace and writes games/wordsearch/policy.json. A person finds a word in a
// 10x10 grid in very roughly 12 to 30 seconds; the three levels are set around that, and each value is
// corrected by playing solo games until the measured time per word matches the target.
import fs from 'node:fs';
import rules from '../games/wordsearch/index.js';
import { botMove } from '../games/wordsearch/bot.js';

const TARGET = { easy: 30, medium: 18, hard: 11 }; // seconds per word, medium grid
const mk = (s) => { let x = s >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; };

function secondsPerWord(level, tuned) {
  let time = 0;
  let words = 0;
  for (let k = 1; k <= 60; k += 1) {
    const rng = mk(k);
    let s = rules.setup({ players: ['a'], options: { size: 'medium', mode: 'race' }, rng, now: 0 });
    while (s.phase === 'play') {
      const out = botMove(rules.view(s, 'a'), 'a', level, rng, tuned);
      time += out.thinkMs;
      s = rules.apply(s, 'a', out.move);
    }
    words += s.found.length;
  }
  return time / 1000 / words;
}

const levels = {};
for (const [name, target] of Object.entries(TARGET)) {
  let find = target;
  const step = name === 'hard' ? 1800 : 2500;
  for (let k = 0; k < 4; k += 1) find *= target / secondsPerWord(name, { levels: { [name]: { find, step } } });
  levels[name] = { find: Math.round(find * 10) / 10, step };
  console.log(name, levels[name], `${secondsPerWord(name, { levels }).toFixed(1)}s per word`);
}
fs.writeFileSync(new URL('../games/wordsearch/policy.json', import.meta.url), JSON.stringify({ v: 1, levels }));
