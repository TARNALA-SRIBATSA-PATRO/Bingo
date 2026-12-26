// Gadha bot. It reads only its own view: its hand, the cards on the table, the cards set aside,
// and what everyone could see happen (who cut on which suit, which cards a player picked up).
//
// Each legal card is scored with a small linear model over features that matter in Gadha:
// - risk: the chance that a player still to play this trick has none of the led suit and cuts.
//   It comes from public information only: a player who cut on a suit has none of it (until they
//   pick some up), a player known to hold a picked-up card of that suit has one, and otherwise the
//   chance is hypergeometric over the unseen cards of the suit and the player's unknown cards.
// - whether the card would be the highest of the led suit (the one who picks up on a cut),
//   its rank, whether it empties a suit (so you can cut later), and how many of the suit are unseen.
// There are three weight vectors: for leading, for following suit, and for a cut (which card to
// throw away). easy plays a random legal card half the time, medium uses hand-set weights, hard
// uses weights tuned by self-play in tools/train-gadha.mjs (policy.json). A move takes well under a
// millisecond.
import policy from './policy.json' with { type: 'json' };

const SUITS = ['S', 'H', 'D', 'C'];
const RANK = { 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, J: 11, Q: 12, K: 13, A: 14 };
const suitOf = c => c.slice(-1);
const rankOf = c => RANK[c.slice(0, -1)] || 0;
const rn = c => (rankOf(c) - 2) / 12;

export const FEATURES = {
  lead: ['risk', 'riskRank', 'rank', 'safeRank', 'single', 'mine', 'unseen'],
  follow: ['beatRisk', 'beatSafe', 'safeRank', 'riskRank', 'lastRank', 'beatLast'],
  cut: ['rank', 'single', 'mine', 'danger', 'unseen'],
};
export const DEFAULT_WEIGHTS = {
  lead: [-3, -2, 0, 1.5, 0.3, 0, 1],
  follow: [-3, 0.5, 1.5, -1, 1, 0],
  cut: [2, 0.5, 0, 1, -0.5],
};

const okVec = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
function loadWeights(p) {
  const w = p && p.weights;
  if (!w) return null;
  for (const k of Object.keys(FEATURES)) if (!okVec(w[k], FEATURES[k].length)) return null;
  return { lead: w.lead.slice(), follow: w.follow.slice(), cut: w.cut.slice() };
}
let HARD = loadWeights(policy) || DEFAULT_WEIGHTS;
export function setHardWeights(w) { HARD = w; }
export function getHardWeights() { return HARD; }

// Public knowledge from the view, computed once per move.
function knowledge(view, botId) {
  const hand = view.hand;
  const seen = new Set(hand);
  for (const c of view.gone || []) seen.add(c);
  for (const t of view.trick || []) seen.add(t.c);
  const others = (view.players || []).filter(p => p !== botId);
  for (const p of others) for (const c of (view.known?.[p] || [])) seen.add(c);
  const unseen = { S: 13, H: 13, D: 13, C: 13 };
  for (const c of seen) unseen[suitOf(c)]--;
  const unk = {};
  let U = Math.max(0, Number(view.removed) || 0);
  for (const p of others) {
    unk[p] = Math.max(0, (view.handCounts?.[p] || 0) - (view.known?.[p]?.length || 0));
    U += unk[p];
  }
  const mine = { S: 0, H: 0, D: 0, C: 0 };
  for (const c of hand) mine[suitOf(c)]++;
  // Chance that player p holds none of suit s.
  const pVoid = (p, s) => {
    if ((view.voids?.[p] || []).includes(s)) return 1;
    if ((view.known?.[p] || []).some(c => suitOf(c) === s)) return 0;
    const k = unk[p] || 0;
    if (k === 0) return 1;
    const x = Math.max(0, unseen[s]);
    if (x === 0) return 1;
    let pr = 1;
    for (let i = 0; i < k; i++) {
      const den = U - i;
      if (den <= 0) break;
      pr *= Math.max(0, (U - x - i)) / den;
      if (pr <= 0) return 0;
    }
    return pr;
  };
  const cutRisk = (players, s) => 1 - players.reduce((acc, p) => acc * (1 - pVoid(p, s)), 1);
  return { unseen, mine, pVoid, cutRisk, others };
}

export function legalFor(view) {
  const hand = view.hand || [];
  const trick = view.trick || [];
  if (!trick.length) return view.first && hand.includes('AS') ? ['AS'] : hand.slice();
  const led = suitOf(trick[0].c);
  const f = hand.filter(c => suitOf(c) === led);
  return f.length ? f : hand.slice();
}

const dot = (w, f) => { let s = 0; for (let i = 0; i < f.length; i++) s += w[i] * f[i]; return s; };

// Feature vectors for every legal card: { kind, cards, feats }.
export function featurize(view, botId) {
  const legal = legalFor(view);
  const K = knowledge(view, botId);
  const trick = view.trick || [];
  const others = K.others;
  const stillIn = (view.trickSeats || []).filter(p => p !== botId && !(view.left || []).includes(p) && !trick.some(t => t.p === p));
  if (!trick.length) {
    const followers = stillIn.length ? stillIn : others.filter(p => (view.handCounts?.[p] || 0) > 0);
    return {
      kind: 'lead',
      cards: legal,
      feats: legal.map(c => {
        const s = suitOf(c);
        const risk = K.cutRisk(followers, s);
        const r = rn(c);
        return [risk, risk * r, r, (1 - risk) * r, K.mine[s] === 1 ? 1 : 0, K.mine[s] / 13, K.unseen[s] / 13];
      }),
    };
  }
  const led = suitOf(trick[0].c);
  if (suitOf(legal[0]) === led) {
    let cur = 0;
    for (const t of trick) if (suitOf(t.c) === led) cur = Math.max(cur, rankOf(t.c));
    const risk = K.cutRisk(stillIn, led);
    const last = stillIn.length === 0 ? 1 : 0;
    return {
      kind: 'follow',
      cards: legal,
      feats: legal.map(c => {
        const beat = rankOf(c) > cur ? 1 : 0;
        const r = rn(c);
        return [beat * risk, beat * (1 - risk), r * (1 - risk), r * risk, last * r, beat * last];
      }),
    };
  }
  const active = others.filter(p => (view.handCounts?.[p] || 0) > 0 && !(view.out || []).includes(p));
  return {
    kind: 'cut',
    cards: legal,
    feats: legal.map(c => {
      const s = suitOf(c);
      const danger = active.length ? active.filter(p => (view.voids?.[p] || []).includes(s)).length / active.length : 0;
      return [rn(c), K.mine[s] === 1 ? 1 : 0, K.mine[s] / 13, danger, K.unseen[s] / 13];
    }),
  };
}

export function chooseWith(weights, view, botId, noise = 0, rng = Math.random) {
  const { kind, cards, feats } = featurize(view, botId);
  if (cards.length === 1) return cards[0];
  // The opening trick cannot be cut: get rid of the highest card.
  if (view.safeTrick && kind !== 'lead') return cards.slice().sort((a, b) => rankOf(b) - rankOf(a))[0];
  const w = weights[kind];
  let best = 0;
  let bestV = -Infinity;
  for (let i = 0; i < cards.length; i++) {
    const v = dot(w, feats[i]) + (noise ? (rng() - 0.5) * noise : 0) + i * 1e-9;
    if (v > bestV) { bestV = v; best = i; }
  }
  return cards[best];
}

export function chooseCard(view, botId, difficulty, rng = Math.random) {
  const legal = legalFor(view);
  if (!legal.length) return null;
  if (difficulty === 'random') return legal[Math.min(legal.length - 1, Math.floor(rng() * legal.length))];
  if (difficulty === 'easy') {
    if (rng() < 0.5) return legal[Math.min(legal.length - 1, Math.floor(rng() * legal.length))];
    return chooseWith(DEFAULT_WEIGHTS, view, botId, 1.5, rng);
  }
  if (difficulty === 'hard') return chooseWith(HARD, view, botId);
  return chooseWith(DEFAULT_WEIGHTS, view, botId);
}

const between = (rng, lo, hi) => Math.round(lo + rng() * (hi - lo));

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== botId || !Array.isArray(view.hand) || !view.hand.length) return null;
  if ((view.left || []).includes(botId)) return null;
  const card = chooseCard(view, botId, difficulty, rng);
  if (!card) return null;
  const quick = legalFor(view).length === 1;
  return { move: { type: 'play', card }, thinkMs: quick ? between(rng, 450, 750) : between(rng, 650, 1500) };
}

export { SUITS };
export default botMove;
