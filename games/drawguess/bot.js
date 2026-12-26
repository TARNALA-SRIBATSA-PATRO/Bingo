// Draw and Guess bot. It reads only its own view. Honest description of what it can and cannot do:
//
// Guessing: the bot cannot read a drawing. It keeps the words from the language list that fit the
// letter mask (same length, same revealed letters), drops words already tried in the feed (and its
// own close guesses), and guesses one of the rest at random. So it gets better as hints appear,
// exactly because the candidate list shrinks. Difficulty only changes how fast it guesses
// (easy 7-15 s, medium 4.5-10 s, hard 2.5-6.5 s, shorter as more letters are shown).
// Heuristic, no learning.
//
// Drawing: it cannot draw freehand. When it is the drawer it picks the offered word that has a
// pre-made sketch (games/drawguess/bot-sketches.json, 40 simple shapes built from polylines) and
// replays that sketch one stroke at a time. Every turn offers one such word.
import WORDS_EN from './words-en.json' with { type: 'json' };
import WORDS_HI from './words-hi.json' with { type: 'json' };
import SKETCHES from './bot-sketches.json' with { type: 'json' };
import { unitsOf, normGuess } from './index.js';

const between = (rng, lo, hi) => Math.round(lo + rng() * (hi - lo));
const RANGE = { easy: [7000, 15000], medium: [4500, 10000], hard: [2500, 6500] };
const sketchOf = (word, lang) => SKETCHES.sketches.find(s => s[lang === 'hi' ? 'hi' : 'en'] === word) || null;

export function candidates(view) {
  const list = view.lang === 'hi' ? WORDS_HI : WORDS_EN;
  const mask = view.mask || [];
  const tried = new Set((view.feed || []).filter(e => e.text).map(e => e.text.replace(/ /g, '')));
  return list.filter(w => {
    if (tried.has(normGuess(w).replace(/ /g, ''))) return false;
    const u = unitsOf(w);
    if (u.length !== mask.length) return false;
    for (let i = 0; i < mask.length; i++) if (mask[i] !== null && mask[i] !== u[i]) return false;
    return true;
  });
}

export function botMove(view, botId, difficulty, rng) {
  if (!view || (view.left || []).includes(botId)) return null;
  const diff = RANGE[difficulty] ? difficulty : 'medium';
  if (view.drawer === botId) {
    if (view.phase === 'pick' && view.choices) {
      let idx = view.choices.findIndex(w => sketchOf(w, view.lang));
      if (idx < 0) idx = 0;
      return { move: { type: 'pick', index: idx }, thinkMs: between(rng, 1200, 2600) };
    }
    if (view.phase === 'draw' && view.word) {
      const sk = sketchOf(view.word, view.lang);
      const n = (view.strokes || []).length;
      if (!sk || n >= sk.strokes.length || !view.msgsLeft) return null;
      return { move: { type: 'stroke', pts: sk.strokes[n].slice(0, 64), color: 0, width: 1 }, thinkMs: between(rng, 600, 1100) };
    }
    return null;
  }
  if (view.phase !== 'draw' || view.iGuessed) return null;
  const cands = candidates(view);
  if (!cands.length) return null;
  const shown = (view.mask || []).filter(u => u !== null).length;
  const frac = view.mask?.length ? shown / view.mask.length : 0;
  const [lo, hi] = RANGE[diff];
  const speed = 1 - 0.45 * frac;
  const text = cands[Math.min(cands.length - 1, Math.floor(rng() * cands.length))];
  return { move: { type: 'guess', text }, thinkMs: Math.round(between(rng, lo, hi) * speed) };
}

export default botMove;
