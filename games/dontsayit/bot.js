// Don't Say It bot. It reads only its own view. Describing: it sends the card's prepared clue lines
// one at a time. Guessing: it compares the words of the clues with each card's related words and
// clue lines and guesses the best match it has not tried. It never buzzes, because the server
// already refuses listed words. Thresholds in policy.json come from tools/train-dontsayit.mjs.
import { CARDS } from './cards.js';
import { words, stem, normText } from '../partykit/text.js';
import { usesBanned } from './index.js';
import policy from './policy.json' with { type: 'json' };

const between = (rng, lo, hi) => Math.round(lo + rng() * (hi - lo));
const STOP = new Set('a an and are at be by can do for from has have in is it its of on or that the this to we with you your one very some not they them used use लोग एक के का की में से है हैं होता होती होते को पर और यह वह इसे उसे जो जिसे आप हम कर करते बहुत वाला वाली वाले भी तो ही'.split(' '));
const keys = (text) => words(text).map(stem).filter((w) => !STOP.has(w));

const index = {};
function cardKeys(lang) {
  if (index[lang]) return index[lang];
  const hi = lang === 'hi';
  const list = CARDS.map((c) => ({
    related: new Set((hi ? c.noHi : c.noEn).flatMap(keys)),
    clue: new Set((hi ? c.clueHi : c.clueEn).flatMap(keys)),
  }));
  const df = new Map();
  for (const k of list) for (const w of new Set([...k.related, ...k.clue])) df.set(w, (df.get(w) || 0) + 1);
  index[lang] = { list, df };
  return index[lang];
}

export function rank(lang, clues) {
  const { list, df } = cardKeys(lang);
  const said = new Set(clues.flatMap(keys));
  return list.map((k, i) => {
    let s = 0;
    for (const w of said) {
      const weight = 1 / Math.sqrt(df.get(w) || 1);
      if (k.clue.has(w)) s += 1.2 * weight;
      else if (k.related.has(w)) s += weight;
    }
    return { i, s };
  }).sort((a, b) => b.s - a.s);
}

export function botMove(view, botId, difficulty, rng, weights = policy) {
  if (!view || view.phase === 'over' || (view.left || []).includes(botId)) return null;
  const hard = difficulty === 'hard';
  const easy = difficulty === 'easy';
  if (view.phase === 'ready') return view.describer === botId ? { move: { type: 'start' }, thinkMs: between(rng, 2000, 3500) } : null;
  if (view.phase !== 'turn' || view.teams[botId] !== view.turn) return null;
  const mine = view.feed.filter((e) => e.id === botId);
  if (view.describer === botId) {
    const c = CARDS.find((x) => x[view.lang] === view.card?.word);
    if (!c) return null;
    const lines = (view.lang === 'hi' ? c.clueHi : c.clueEn).filter((t) => !usesBanned(c, t));
    const next = lines[mine.length];
    if (next === undefined) {
      return view.skipsLeft > 0 ? { move: { type: 'skip' }, thinkMs: between(rng, 8000, 11000) } : null;
    }
    const delay = mine.length === 0 ? [1200, 2200] : [3000, 5000];
    return { move: { type: 'clue', text: next, card: view.cardNo }, thinkMs: between(rng, delay[0], delay[1]) };
  }
  const clues = view.feed.filter((e) => e.kind === 'clue').map((e) => e.text);
  if (!clues.length) return { move: null, thinkMs: 1000 };
  const tried = new Set(view.feed.filter((e) => e.text).map((e) => normText(e.text)));
  const ranked = rank(view.lang, clues).filter((r) => r.s > 0 && !tried.has(normText(CARDS[r.i][view.lang])));
  if (!ranked.length || mine.length >= (easy ? 1 : hard ? 4 : 2) * clues.length) return { move: null, thinkMs: 1000 };
  if (ranked[0].s < (hard ? weights.hardMin : easy ? weights.easyMin : weights.mediumMin)) return { move: null, thinkMs: 1000 };
  const width = Math.min(ranked.length, hard ? 1 : easy ? 6 : 3);
  const pickd = ranked[Math.floor(rng() * width)];
  const [lo, hi] = easy ? [4500, 7500] : hard ? [1800, 3500] : [2800, 5500];
  return { move: { type: 'guess', text: CARDS[pickd.i][view.lang] }, thinkMs: between(rng, lo, hi) };
}

export default botMove;
