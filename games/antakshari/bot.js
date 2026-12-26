// Antakshari bot. It knows a share of the category's words (more when harder), now and then draws a
// blank, and at the hard level ends on letters that self-play showed are hard to answer
// (tools/train-antakshari.mjs writes policy.json). The chain is public, so it needs only its view.
import { hashString, pickFrom } from '../wordkit/akshar.js';
import { wordList, chainKey } from './index.js';
import policy from './policy.json' with { type: 'json' };

export const KNOWS = { easy: 0.3, medium: 0.6, hard: 1 };
const BLANK = { easy: 0.14, medium: 0.05, hard: 0.015 };

export function candidates(view, botId, difficulty) {
  const { lang, category } = view.options;
  const all = wordList(lang, category);
  const used = new Set(view.words.map((w) => w.text));
  const pool = view.key ? all.starts.get(view.key) || [] : all.list;
  const share = KNOWS[difficulty] ?? KNOWS.medium;
  return pool.filter((w) => !used.has(w) && hashString(`${botId}|${w}`) % 100 < share * 100);
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random, table = policy) {
  if (view.over || view.turn !== botId) return { move: null, thinkMs: 1000 };
  const list = candidates(view, botId, difficulty);
  const blank = !list.length || rng() < (BLANK[difficulty] ?? BLANK.medium);
  const think = Math.min(6000, Math.round((view.turnMs || 20000) * 0.6), Math.round(1800 + rng() * 2600));
  if (blank) return { move: { type: 'pass' }, thinkMs: Math.min(6000, think + 2500) };
  let word = pickFrom(list, rng);
  if (difficulty === 'hard') {
    const { lang, category } = view.options;
    const used = new Set(view.words.map((w) => w.text));
    const hard = table[lang] || {};
    let best = -Infinity;
    for (let i = 0; i < Math.min(60, list.length); i++) {
      const w = pickFrom(list, rng);
      used.add(w);
      const value = (hard[chainKey(w, lang, category, used)] || 0) + rng() * 0.05;
      used.delete(w);
      if (value > best) { best = value; word = w; }
    }
  }
  return { move: { type: 'word', text: word }, thinkMs: think };
}
