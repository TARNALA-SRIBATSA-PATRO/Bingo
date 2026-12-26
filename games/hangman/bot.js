// Word Guess bot. A candidate-filtering heuristic with one calibrated weight (policy.json, written by
// tools/train-hangman.mjs by self-play): how much to prefer letters that split the candidates.
// It keeps the candidate words of the public word list that fit the pattern on the table (same
// length, shown tiles match, no known-wrong guess, no already-found letter in a hidden tile) and
// guesses the unguessed letter that appears in the most candidates. It never sees the hidden word:
// it only reads its own view and the public list. Difficulty: how much of the list it "knows"
// (35 / 70 / 100 percent, fixed per word and bot), whether it uses the public category hint (not on easy), how often it plays a random letter instead
// (30 / 10 / 2 percent) and whether it dares to solve once one candidate is left.

import { getWords, EN_LETTERS, HI_CONSONANTS, HI_VOWELS } from './index.js';
import POLICY from './policy.json' with { type: 'json' };

const KNOWN = { easy: 0.35, medium: 0.7, hard: 1 };
const RANDOM = { easy: 0.3, medium: 0.1, hard: 0.02 };
const EN_ORDER = 'etaoinsrhldcumfpgwybvkxjqz'.split('');

function hash01(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10000) / 10000;
}
const pick = (arr, rng) => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];

export function candidates(view, botId, difficulty = 'medium', useCat = difficulty !== 'easy') {
  const list = getWords(view.lang) || [];
  const frac = KNOWN[difficulty] ?? KNOWN.medium;
  const bad = new Set(view.wrong);
  const failed = new Set(view.badSolves || []);
  const out = [];
  for (const w of list) {
    if (w.u.length !== view.len || failed.has(w.t)) continue;
    if (useCat && view.cat && w.c !== view.cat) continue;
    if (frac < 1 && hash01(w.t + botId) >= frac) continue;
    let ok = true;
    for (let i = 0; i < view.len && ok; i++) {
      const shown = view.word[i];
      if (shown !== null) ok = w.u[i] === shown;
      else ok = !bad.has(w.u[i]) && !view.guessed.includes(w.u[i]);
    }
    if (ok) out.push(w);
  }
  return out;
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random, weights = POLICY) {
  if (!view || view.phase !== 'play' || view.turn !== botId) return null;
  const used = new Set([...view.guessed, ...view.wrong]);
  const pool = view.lang === 'hi' ? [...HI_CONSONANTS, ...HI_VOWELS] : EN_LETTERS;
  const free = pool.filter((u) => !used.has(u));
  if (!free.length) return null;
  // The category is public, so medium and hard use it; if it leaves nothing, fall back to the whole list.
  let cands = candidates(view, botId, difficulty);
  if (!cands.length) cands = candidates(view, botId, difficulty, false);

  let move;
  const think = 900 + rng() * 1000;
  if (cands.length === 1 && (difficulty !== 'easy' || rng() < 0.5)) {
    move = { type: 'solve', text: cands[0].t };
  } else if (rng() < (RANDOM[difficulty] ?? RANDOM.medium)) {
    move = { type: 'letter', ch: pick(free, rng) };
  } else if (cands.length) {
    const count = new Map();
    for (const w of cands) for (const u of new Set(w.u)) if (!used.has(u)) count.set(u, (count.get(u) || 0) + 1);
    // Share of candidates holding the letter, blended with how evenly it splits them (entropy).
    const mix = weights.mix || 0;
    let best = -1, ties = [];
    for (const [u, n] of count) {
      const p = n / cands.length;
      const split = p < 1 ? -(p * Math.log2(p) + (1 - p) * Math.log2(1 - p)) : 0;
      const v = (1 - mix) * p + mix * split;
      if (v > best + 1e-12) { best = v; ties = [u]; } else if (v > best - 1e-12) ties.push(u);
    }
    move = { type: 'letter', ch: ties.length ? pick(ties, rng) : pick(free, rng) };
  } else if (view.lang === 'en') {
    move = { type: 'letter', ch: EN_ORDER.find((u) => !used.has(u)) || pick(free, rng) };
  } else {
    // Hindi with nothing on the list that fits: plain consonants first, weighted to the front.
    const plain = free.filter((u) => HI_CONSONANTS.includes(u));
    move = { type: 'letter', ch: pick(plain.length ? plain : free, rng) };
  }
  return { move, thinkMs: Math.round(think) };
}
