// Shabd bot. It sees only its own rows: it keeps the words from the public word list that agree with
// every mark so far and picks one. Hard scores a sample by how well each would split the rest
// (positional letter counts, weights learned by tools/train-shabd.mjs), medium takes any word that
// fits, easy often forgets the clues it was given.
import { split, baseOf, pickFrom } from '../wordkit/akshar.js';
import { vocabulary, score, TRIES } from './core.js';
import policy from './policy.json' with { type: 'json' };

const PACE = { easy: 17000, medium: 12000, hard: 8500 };

export function candidates(rows, lang) {
  return vocabulary(lang).list.filter((w) => rows.every((r) => {
    const m = score(r.word, w, lang);
    return m.every((x, i) => x === r.marks[i]);
  }));
}

// Words that agree with as much as possible, when nothing agrees with everything.
function loose(rows, lang) {
  const list = vocabulary(lang).list;
  const fit = (w) => {
    const l = split(w, lang);
    let n = 0;
    for (const r of rows) {
      split(r.word, lang).forEach((ch, i) => {
        if (r.marks[i] === 'hit') n += l[i] === ch ? 3 : -3;
        else if (r.marks[i] === 'near') n += l.includes(ch) ? 1 : -1;
        else if (r.marks[i] === 'part') n += baseOf(l[i]) === baseOf(ch) ? 2 : -1;
        else n += l.includes(ch) ? -1 : 0;
      });
    }
    return n;
  };
  const used = new Set(rows.map((r) => r.word));
  let best = -Infinity;
  let out = [];
  for (const w of list) {
    if (used.has(w)) continue;
    const n = fit(w);
    if (n > best) { best = n; out = [w]; } else if (n === best) out.push(w);
  }
  return out;
}

export function choose(cands, lang, weights = policy) {
  const at = [new Map(), new Map(), new Map(), new Map(), new Map()];
  const any = new Map();
  const parts = cands.map((w) => split(w, lang));
  for (const p of parts) {
    p.forEach((ch, i) => at[i].set(ch, (at[i].get(ch) || 0) + 1));
    for (const ch of new Set(p)) any.set(ch, (any.get(ch) || 0) + 1);
  }
  const n = cands.length;
  // A letter in about half of the remaining words tells the most.
  const info = (c) => (c / n) * (1 - c / n);
  let best = -Infinity;
  let word = cands[0];
  parts.forEach((p, k) => {
    let s = 0;
    const seen = new Set();
    p.forEach((ch, i) => {
      s += weights.place * info(at[i].get(ch) || 0) + weights.likely * ((at[i].get(ch) || 0) / n);
      if (!seen.has(ch)) s += weights.letter * info(any.get(ch) || 0);
      seen.add(ch);
    });
    if (s > best) { best = s; word = cands[k]; }
  });
  return word;
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random, weights = policy) {
  const me = view.boards[botId];
  if (view.over || !me || me.done || me.rows.length >= TRIES) return { move: null, thinkMs: 1000 };
  const lang = view.options.lang;
  const rows = me.rows;
  const used = new Set(rows.map((r) => r.word));
  let cands;
  if (difficulty === 'easy' && rng() < 0.55) {
    // Remembers only the latest row.
    cands = candidates(rows.slice(-1), lang).filter((w) => !used.has(w));
  } else cands = candidates(rows, lang).filter((w) => !used.has(w));
  if (!cands.length) cands = loose(rows, lang);
  if (!cands.length) return { move: null, thinkMs: 2000 };
  let word;
  if (difficulty === 'hard') {
    const sample = cands.length > 400 ? Array.from({ length: 400 }, () => pickFrom(cands, rng)) : cands;
    word = choose(sample, lang, weights);
  } else word = pickFrom(cands, rng);
  const thinkMs = Math.round((PACE[difficulty] || PACE.medium) * (0.75 + rng() * 0.6) * (rows.length ? 1 : 0.55));
  return { move: { type: 'guess', word }, thinkMs };
}
