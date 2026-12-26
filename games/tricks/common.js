// Helpers shared by the trick-taking games Hearts and Spades (rules and bots). Pure and
// dependency-free; randomness only through the rng passed in.
import { suitOf, rankValue } from '../cards/deck.js';

export const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

export function pickOption(spec, options, key) {
  const v = isObj(options) ? options[key] : undefined;
  return spec[key].values.includes(v) ? v : spec[key].default;
}

// Index in `trick` ([{ p, c }]) of the winning card; `trump` is a suit letter or null.
export function trickWinnerIndex(trick, trump = null) {
  let best = 0;
  for (let i = 1; i < trick.length; i++) {
    const a = trick[i].c;
    const b = trick[best].c;
    if (suitOf(a) === suitOf(b)) { if (rankValue(a) > rankValue(b)) best = i; }
    else if (trump && suitOf(a) === trump) best = i;
  }
  return best;
}

// ---- numeric cards for the bots: suit * 13 + (rank - 2), suits S H D C ----

const SUIT_IX = { S: 0, H: 1, D: 2, C: 3 };
const SUIT_CH = ['S', 'H', 'D', 'C'];
const RANK_CH = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const toNum = c => SUIT_IX[c.slice(-1)] * 13 + RANK_CH.indexOf(c.slice(0, -1));
export const toId = n => RANK_CH[n % 13] + SUIT_CH[(n / 13) | 0];
export const suit = n => (n / 13) | 0;
export const rank = n => n % 13;

export const pickOne = (rng, list) => list[Math.min(list.length - 1, Math.max(0, Math.floor(rng() * list.length)))];
export const between = (rng, lo, hi) => Math.round(lo + rng() * (hi - lo));

export const minBy = (list, f) => {
  let best = list[0];
  let bv = f(best);
  for (let i = 1; i < list.length; i++) { const v = f(list[i]); if (v < bv) { best = list[i]; bv = v; } }
  return best;
};
export const maxBy = (list, f) => minBy(list, x => -f(x));

// Does numeric card a beat card b when `led` is the led suit and `trump` the trump suit (-1: none)?
export function beats(a, b, led, trump) {
  const sa = suit(a);
  const sb = suit(b);
  if (sa === sb) return rank(a) > rank(b);
  if (sa === trump) return true;
  if (sb === trump) return false;
  return sa === led && sb !== led;
}
export function winnerAt(trick, trump) {
  const led = suit(trick[0]);
  let w = 0;
  for (let i = 1; i < trick.length; i++) if (beats(trick[i], trick[w], led, trump)) w = i;
  return w;
}

// Which suits each seat has shown it no longer holds (public: it did not follow).
export function voidsFrom(seats, tricks, current) {
  const out = seats.map(() => [false, false, false, false]);
  for (const cards of [...tricks.map(t => t.cards), current]) {
    if (!cards || !cards.length) continue;
    const led = suit(toNum(cards[0].c));
    for (let i = 1; i < cards.length; i++) {
      const p = seats.indexOf(cards[i].p);
      if (p >= 0 && suit(toNum(cards[i].c)) !== led) out[p][led] = true;
    }
  }
  return out;
}

// Deal the unseen cards to the seats in `who` (counts per seat), never giving a seat a suit it has
// shown out of. Falls back to ignoring voids when no such deal is found.
export function sampleDeal(unknown, who, counts, voids, rng) {
  const elig = unknown.map(c => who.filter(p => !voids[p][suit(c)]));
  const order = unknown.map((_, i) => i).sort((a, b) => elig[a].length - elig[b].length);
  for (let attempt = 0; attempt < 8; attempt++) {
    const left = [];
    const out = [];
    for (const p of who) { left[p] = counts[p]; out[p] = []; }
    let ok = true;
    for (const i of order) {
      const opts = elig[i].filter(p => left[p] > 0);
      if (!opts.length) { ok = false; break; }
      // Weighted by the room each seat still has, so the deal stays close to uniform.
      let sum = 0;
      for (const p of opts) sum += left[p];
      let x = rng() * sum;
      let p = opts[opts.length - 1];
      for (const q of opts) { x -= left[q]; if (x < 0) { p = q; break; } }
      out[p].push(unknown[i]);
      left[p]--;
    }
    if (ok) return out;
  }
  const pool = unknown.slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
  const out = [];
  let k = 0;
  for (const p of who) { out[p] = pool.slice(k, k + counts[p]); k += counts[p]; }
  return out;
}
