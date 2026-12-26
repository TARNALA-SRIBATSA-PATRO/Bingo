// Bluff bot. Uses only its own view: its hand, its own cards in the pile, the public claims, the
// hand counts and the cards revealed by calls. It never sees the pile or other hands.
//
// Every decision is a small linear score over counting features:
//  - call:  how plausible the claim is, given the copies of that rank the bot can account for
//           (in its hand and among its own honest cards in the pile) and the copies already
//           claimed this round; how costly a wrong call is (pile size); whether the player is
//           about to go out. A claim that cannot be true (more copies than exist) is always called
//           (except by the easy bot, which often misses it).
//  - play:  honest cards of the rank are always shed; whether to slip in an extra card, whether to
//           bluff when holding none of the rank (or pass), and whether to try going out on a bluff.
// The hard bot plays weights learned by self-play (tools/train-bluff.mjs -> policy.json, a
// cross-entropy search against the previous champion and a mixed field). Medium adds noise and
// slips; easy plays honestly by habit, bluffs and calls more or less at random.

import policy from './policy.json' with { type: 'json' };

export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const PARAMS = [
  // call
  'c0', 'cRatio', 'cPrior', 'cPile', 'cOut', 'cLow', 'cOpen', 'cCount', 'cMine',
  // add an extra card to an honest play
  'a0', 'aHand', 'aPile',
  // bluff with none of the rank (else pass)
  'b0', 'bHand', 'bPile', 'bPrior', 'bLow', 'bTwo',
  // open a round with an extra card
  'o0', 'oHand',
  // try to go out on a bluff
  'f0', 'fHonest',
];
export const DEFAULT_P = {
  c0: -3.5, cRatio: 2, cPrior: 1.5, cPile: -0.8, cOut: 4, cLow: 0.8, cOpen: -1, cCount: 1, cMine: 0,
  a0: -1.5, aHand: 1, aPile: -0.5,
  b0: -0.5, bHand: 1, bPile: -0.8, bPrior: -1, bLow: -1, bTwo: -2,
  o0: -1.5, oHand: 1,
  f0: -1, fHonest: 2,
};
export const HARD_P = { ...DEFAULT_P, ...((policy && policy.p) || {}) };

const rankOf = (c) => c.slice(0, -1);
const RI = Object.fromEntries(RANKS.map((r, i) => [r, i]));

function groups(hand) {
  const g = {};
  for (const c of hand) (g[rankOf(c)] ||= []).push(c);
  return g;
}

// Cards to throw in as a bluff: from the smallest groups (least useful to keep), never of `avoid`.
function bluffCards(hand, avoid, n) {
  const g = groups(hand);
  const ranks = Object.keys(g).filter((r) => r !== avoid).sort((a, b) => g[a].length - g[b].length || RI[a] - RI[b]);
  const out = [];
  for (const r of ranks) for (const c of g[r]) { if (out.length < n) out.push(c); }
  return out;
}

// Call features for the pending claim, from `me`'s seat.
export function callFeatures(view, me) {
  const pend = view.pending;
  const total = 4 * ((view.options && view.options.decks) || 1);
  const hand = view.hand || [];
  const mine = hand.filter((c) => rankOf(c) === pend.rank).length;
  const minePile = (view.myPile || []).filter((c) => rankOf(c) === pend.rank).length;
  const unknown = total - mine - minePile;
  let prior = 0;
  for (const c of view.claims || []) if (c.id !== pend.id && c.by !== me) prior += c.count;
  const byCount = (view.counts && view.counts[pend.by]) ?? 9;
  return {
    impossible: pend.count > unknown,
    f: {
      cRatio: pend.count / Math.max(1, unknown),
      cPrior: (prior + pend.count) / Math.max(1, unknown),
      cPile: (view.pileCount || 0) / 10,
      cOut: byCount === 0 ? 1 : 0,
      cLow: byCount > 0 && byCount <= 2 ? 1 : 0,
      cOpen: (view.claims || []).length <= 1 ? 1 : 0,
      cCount: pend.count / 4,
      cMine: hand.length / 20,
    },
  };
}

function score(p, f, keys, bias) {
  let z = p[bias] || 0;
  for (const k of keys) if (f[k]) z += (p[k] || 0) * f[k];
  return z;
}

export function decideCall(view, me, p, rng = Math.random, noise = 0) {
  const { impossible, f } = callFeatures(view, me);
  if (impossible) return true;
  const z = score(p, f, ['cRatio', 'cPrior', 'cPile', 'cOut', 'cLow', 'cOpen', 'cCount', 'cMine'], 'c0') + (noise ? (rng() - 0.5) * noise : 0);
  return z > 0;
}

export function decidePlay(view, me, p, rng = Math.random, noise = 0) {
  const hand = view.hand || [];
  const g = groups(hand);
  const n = () => (noise ? (rng() - 0.5) * noise : 0);
  const handF = hand.length / 20;
  const pileF = (view.pileCount || 0) / 10;
  const total = 4 * ((view.options && view.options.decks) || 1);
  if (view.rank === null || view.rank === undefined) {
    // Open a round. Going out with everything at once when it is all one rank is honest and safe.
    const ranks = Object.keys(g).sort((a, b) => g[b].length - g[a].length || RI[a] - RI[b]);
    const r = ranks[0];
    const honest = g[r].slice(0, 4);
    if (hand.length <= 4 && honest.length < hand.length) {
      const z = (p.f0 || 0) + (p.fHonest || 0) * (honest.length / hand.length) + n();
      if (z > 0) return { type: 'play', cards: hand.slice(), rank: r };
    }
    let cards = honest;
    if (cards.length < 4 && hand.length > cards.length + 1) {
      const z = (p.o0 || 0) + (p.oHand || 0) * handF + n();
      if (z > 0) cards = cards.concat(bluffCards(hand, r, 1));
    }
    return { type: 'play', cards, rank: r };
  }
  const R = view.rank;
  const honest = (g[R] || []).slice(0, 4);
  let prior = 0;
  for (const c of view.claims || []) prior += c.count;
  const priorF = prior / total;
  if (honest.length) {
    if (honest.length === hand.length) return { type: 'play', cards: honest };
    // Going out: everything left fits in one play.
    if (hand.length <= 4) {
      const z = (p.f0 || 0) + (p.fHonest || 0) * (honest.length / hand.length) + n();
      if (z > 0) return { type: 'play', cards: hand.slice() };
    }
    let cards = honest;
    if (cards.length < 4 && hand.length > cards.length) {
      const z = (p.a0 || 0) + (p.aHand || 0) * handF + (p.aPile || 0) * pileF + n();
      if (z > 0) cards = cards.concat(bluffCards(hand, R, 1));
    }
    return { type: 'play', cards };
  }
  if (!view.canPass) return { type: 'play', cards: bluffCards(hand, R, 1) };
  const nxt = view.players[(view.players.indexOf(me) + 1) % view.players.length];
  const low = (view.counts[nxt] ?? 9) <= 2 ? 1 : 0;
  const z = (p.b0 || 0) + (p.bHand || 0) * handF + (p.bPile || 0) * pileF + (p.bPrior || 0) * priorF + (p.bLow || 0) * low + n();
  if (z <= 0) return { type: 'pass' };
  const two = (p.bTwo || 0) + (p.bHand || 0) * handF + n() > 0 && hand.length > 2;
  return { type: 'play', cards: bluffCards(hand, R, two ? 2 : 1) };
}

// Fully random legal move (a baseline for training and tests).
export function randomMove(view, me, rng = Math.random) {
  const pick = (n) => Math.min(n - 1, Math.floor(rng() * n));
  if (view.phase === 'call') return { type: rng() < 0.5 ? 'call' : 'accept', play: view.pending.id };
  const hand = view.hand.slice();
  if (view.canPass && rng() < 0.4) return { type: 'pass' };
  const k = 1 + pick(Math.min(4, hand.length));
  const cards = [];
  for (let i = 0; i < k; i++) cards.push(hand.splice(pick(hand.length), 1)[0]);
  return view.rank ? { type: 'play', cards } : { type: 'play', cards, rank: RANKS[pick(13)] };
}

// The decision for `me` with parameters p (no think time); null when it is not this bot's move.
export function chooseMove(view, me, p, rng = Math.random, noise = 0) {
  if (!view || !view.hand) return null;
  if (view.phase === 'call') {
    if (!view.canCall || !view.pending) return null;
    return { type: decideCall(view, me, p, rng, noise) ? 'call' : 'accept', play: view.pending.id };
  }
  if (view.phase !== 'turn' || view.turn !== me || !view.hand.length) return null;
  return decidePlay(view, me, p, rng, noise);
}

function easyMove(view, me, rng) {
  if (view.phase === 'call') {
    const { impossible } = callFeatures(view, me);
    const call = impossible ? rng() < 0.5 : rng() < 0.18;
    return { type: call ? 'call' : 'accept', play: view.pending.id };
  }
  const hand = view.hand;
  const g = groups(hand);
  if (!view.rank) {
    const ranks = Object.keys(g);
    const r = ranks[Math.min(ranks.length - 1, Math.floor(rng() * ranks.length))];
    return { type: 'play', cards: g[r].slice(0, 4), rank: r };
  }
  const honest = (g[view.rank] || []).slice(0, 4);
  if (honest.length) return { type: 'play', cards: honest };
  if (view.canPass && rng() < 0.65) return { type: 'pass' };
  return { type: 'play', cards: bluffCards(hand, view.rank, 1 + (rng() < 0.3 && hand.length > 2 ? 1 : 0)) };
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || !view.hand) return null;
  const inCall = view.phase === 'call';
  if (inCall && !view.canCall) return null;
  if (!inCall && (view.phase !== 'turn' || view.turn !== botId || !view.hand.length)) return null;
  let move;
  if (difficulty === 'easy') move = easyMove(view, botId, rng);
  else if (difficulty === 'medium') move = rng() < 0.15 ? easyMove(view, botId, rng) : chooseMove(view, botId, HARD_P, rng, 1.5);
  else move = chooseMove(view, botId, HARD_P, rng, 0);
  if (!move) return null;
  // Call windows are short: answer within a couple of seconds, a call a beat slower than letting it go.
  const thinkMs = inCall
    ? Math.round(Math.min(2200, 500 + rng() * 900 + (move.type === 'call' ? 450 : 0)))
    : Math.round(Math.min(2000, 650 + rng() * 800 + (move.type === 'play' ? move.cards.length * 60 : 0)));
  return { move, thinkMs };
}
