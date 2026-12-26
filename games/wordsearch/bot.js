// Word Search bot. The grid and the word list are on everyone's screen, so it searches its own view
// like any player; what makes it human is time. Each call it either spots a word or keeps looking,
// with the chance set so that a word takes about `find` seconds (policy.json, fitted by
// tools/train-wordsearch.mjs: calibrated pace, there is nothing to learn about hidden information).
//
// easy   - slow, goes for short words first
// medium - steady
// hard   - quick
import policy from './policy.json' with { type: 'json' };
import { SIZES, findAll } from './grid.js';
import { cellsOf } from './letters.js';

export function botMove(view, botId, difficulty = 'medium', rng = Math.random, tuned = policy) {
  if (!view || view.phase !== 'play') return { move: null, thinkMs: 1000 };
  const level = tuned.levels?.[difficulty] || { find: 14, step: 2500 };
  const taken = new Set(view.found.filter((f) => view.mode === 'claim' || f.by === botId).map((f) => f.word));
  const left = view.words.filter((w) => !taken.has(w));
  if (!left.length) return { move: null, thinkMs: 1000 };
  const thinkMs = Math.round(level.step * (0.7 + 0.6 * rng()));
  // Bigger grids take longer to scan; the last few words are the hardest to see.
  const scale = (SIZES[view.size]?.n || 10) / 10;
  const last = 1 + 0.5 / left.length;
  if (rng() >= thinkMs / (level.find * 1000 * scale * last)) return { move: { type: 'look' }, thinkMs };
  let word = left[Math.floor(rng() * left.length)];
  if (difficulty === 'easy') {
    const other = left[Math.floor(rng() * left.length)];
    if (other.length < word.length) word = other;
  }
  const at = findAll(view.grid, view.n, cellsOf(word, view.lang))[0];
  if (!at) return { move: { type: 'look' }, thinkMs };
  return { move: { type: 'select', from: at.from, to: at.to }, thinkMs };
}

export default botMove;
