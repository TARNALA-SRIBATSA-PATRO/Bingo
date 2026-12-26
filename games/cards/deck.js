// Shared playing-card helpers for the card games (callbreak, rummy, crazy8).
// Pure and dependency-free; randomness only through the rng the engine passes in.
//
// Card ids are plain strings: rank + suit, e.g. 'AS', '10H', 'QD', '2C'. A printed joker is 'JK'.
// Ranks: 2..10, J, Q, K, A. Suits: S spades, H hearts, D diamonds, C clubs.
// Two-deck games (rummy) simply hold the same id twice; hands are multisets of ids.

export const SUITS = ['S', 'H', 'D', 'C'];
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const JOKER = 'JK';

const RANK_VALUE = { 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, J: 11, Q: 12, K: 13, A: 14 };
const CARD_RE = /^(10|[2-9JQKA])([SHDC])$/;

export const isJoker = c => c === JOKER;
export function isCard(c) {
  return typeof c === 'string' && (c === JOKER || CARD_RE.test(c));
}
export const rankOf = c => (c === JOKER ? null : c.slice(0, -1));
export const suitOf = c => (c === JOKER ? null : c.slice(-1));
// 2..14 (ace high); 0 for a joker.
export const rankValue = c => (c === JOKER ? 0 : RANK_VALUE[c.slice(0, -1)] || 0);
export const isRed = c => c !== JOKER && (c.endsWith('H') || c.endsWith('D'));

// One ordered 52-card deck (spades first, 2 up to A), optionally repeated and with printed jokers.
export function makeDeck({ decks = 1, jokers = 0 } = {}) {
  const out = [];
  for (let d = 0; d < decks; d++) for (const s of SUITS) for (const r of RANKS) out.push(r + s);
  for (let j = 0; j < jokers; j++) out.push(JOKER);
  return out;
}

const pickIndex = (rng, n) => Math.min(n - 1, Math.max(0, Math.floor(rng() * n)));

// Fisher-Yates on a copy, driven by the context rng.
export function shuffle(cards, rng) {
  const a = cards.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = pickIndex(rng, i + 1);
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

// Remove one instance of `card` from `hand` (multiset); returns a new array or null if absent.
export function removeOne(hand, card) {
  const i = hand.indexOf(card);
  if (i < 0) return null;
  return hand.slice(0, i).concat(hand.slice(i + 1));
}

// True when `sub` (multiset) is contained in `hand` (multiset).
export function containsAll(hand, sub) {
  const count = new Map();
  for (const c of hand) count.set(c, (count.get(c) || 0) + 1);
  for (const c of sub) {
    const n = count.get(c) || 0;
    if (!n) return false;
    count.set(c, n - 1);
  }
  return true;
}

// Display sort: by suit (S H C D alternate colours) then rank; jokers last.
const SUIT_ORDER = { S: 0, H: 1, C: 2, D: 3 };
export function sortCards(cards, { by = 'suit', aceLow = false } = {}) {
  const rv = c => { const v = rankValue(c); return aceLow && v === 14 ? 1 : v; };
  return cards.slice().sort((a, b) => {
    if (a === JOKER || b === JOKER) return (a === JOKER) - (b === JOKER);
    if (by === 'rank') return rv(a) - rv(b) || SUIT_ORDER[suitOf(a)] - SUIT_ORDER[suitOf(b)];
    return SUIT_ORDER[suitOf(a)] - SUIT_ORDER[suitOf(b)] || rv(a) - rv(b);
  });
}
