// Word Chain bot. Difficulty = vocabulary size: easy knows only the 15% most common words (and
// sometimes gives up), medium 50%, hard everything. Hard also prefers words that end in a letter
// that is hard to continue; the per-letter table is learned by self-play (tools/train-wordchain.mjs
// -> policy.json) and combined with the live count of unused words left for that letter.
// The bot plays from its own view only (the whole chain is public). If the dictionary has not been
// loaded yet it starts loading it and returns move null (the engine then just waits).
import { getDict, loadDict } from './dict.js';
import { firstKey } from './lang.js';
import { chainKey } from './index.js';
import policy from './policy.json' with { type: 'json' };

const VOCAB = { easy: 0.15, medium: 0.5, hard: 1 };
// Chance to blank on a turn. Even the hard bot blanks now and then (as strong players do under
// the clock): since a dead-end letter falls back to an earlier one (chainKey), two full
// vocabularies could otherwise chain for ever.
const GIVE_UP = { easy: 0.22, medium: 0.04, hard: 0.02 };
const pools = new Map(); // `${lang}|${cat}|${vocab}` -> Map(firstKey -> words[])

function pool(lang, category, diff) {
  const k = `${lang}|${category}|${diff}`;
  let p = pools.get(k);
  if (p) return p;
  const d = getDict(lang);
  const limit = Math.ceil(d.list.length * VOCAB[diff]);
  p = new Map();
  for (let i = 0; i < limit; i++) {
    const w = d.list[i];
    if (category !== 'any' && !d.cats[category].has(w)) continue;
    const f = firstKey(w, lang);
    if (!p.has(f)) p.set(f, []);
    p.get(f).push(w);
  }
  pools.set(k, p);
  return p;
}

// Words the bot could play now, in vocabulary order.
export function candidates(view, difficulty) {
  const { language: lang, category } = view.options;
  const used = new Set(view.words.map((w) => w.text));
  const p = pool(lang, category, difficulty);
  const list = view.key ? p.get(view.key) || [] : [...p.values()].flat();
  return list.filter((w) => !used.has(w));
}

export function letterTable(lang, tbl = policy) { return tbl[lang] || {}; }

// Score of ending a word on its last letter: learned hardness plus scarcity of unused words.
export function endScore(view, word, tbl = policy) {
  const lang = view.options.language;
  const d = getDict(lang);
  const p = pool(lang, view.options.category, 'hard');
  const used = new Set(view.words.map((w) => w.text));
  used.add(word);
  const k = chainKey(word, lang, view.options.category, used);
  const left = (p.get(k) || []).reduce((n, w) => n + (used.has(w) ? 0 : 1), 0);
  void d;
  return (letterTable(lang, tbl)[k] ?? 0) * 3 - Math.log(left + 1) * 0.35;
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random, tbl = policy) {
  const diff = VOCAB[difficulty] ? difficulty : 'medium';
  const lang = view.options.language;
  if (!getDict(lang)) { loadDict(lang).catch(() => {}); return { move: null, thinkMs: 600 }; }
  const turnMs = view.turnMs || 15000;
  const cands = candidates(view, diff);
  if (!cands.length || rng() < GIVE_UP[diff]) {
    // Cannot think of one: stay quiet until the clock runs out.
    return { move: null, thinkMs: turnMs + 1500 };
  }
  let word;
  if (diff === 'hard') {
    const sample = cands.length > 60 ? Array.from({ length: 60 }, () => cands[Math.floor(rng() * cands.length)]) : cands;
    let best = -Infinity;
    for (const w of sample) {
      const sc = endScore(view, w, tbl) + rng() * 0.05;
      if (sc > best) { best = sc; word = w; }
    }
  } else word = cands[Math.floor(rng() * cands.length)];
  const base = 1500 + word.length * 260 + rng() * 1400;
  const thinkMs = Math.round(Math.max(1200, Math.min(6000, base, turnMs * 0.8)));
  return { move: { type: 'word', text: word }, thinkMs };
}
