// 29 bot. It reads only its own view: its hand, the public auction and every card played, and the
// hidden trump only when it is the bidder (or after the reveal).
//
// Bidding is learned: a linear estimate of the card points the bidder's team takes, from features
// of the first four cards (jacks, nines, length and strength of the suit it would choose as
// trump...). tools/train-twentynine.mjs fits the weights by self-play (least squares on points
// actually taken when that hand chose trump) and the offset that maximises the hand result
// (+1 made, -1 failed, 0 when passing). The result lives in policy.json.
//
// Play:
// - easy: the heuristic with frequent random legal cards, rough bids, never doubles.
// - medium: the heuristic (cash sure points, give points to a partner who is winning, win cheaply
//   when last, ask for trump when the opponents are taking points) and the learned bid.
// - hard: the learned bid plus determinized Monte-Carlo search. It samples the hidden hands (and,
//   while trump is hidden from it, the face-down trump card) consistent with everything public:
//   cards played, suits a player failed to follow, a player who asked for trump and then played no
//   trump, a shown pair. Samples are weighted towards trump suits the bidder held many cards of.
//   Each candidate (every legal card, and asking for trump when allowed) is played out to the end
//   of the hand with the heuristic for every seat, and the one with the best average hand result
//   wins. It runs as many samples as fit in the time budget (~30 ms, at least 12, at most 300).
import policy from './policy.json' with { type: 'json' };

const SUIT_CH = ['S', 'H', 'C', 'D'];
const SUIT_IX = { S: 0, H: 1, C: 2, D: 3 };
const RANK_BY_STRENGTH = ['7', '8', 'Q', 'K', '10', 'A', '9', 'J'];
const STR = { 7: 0, 8: 1, Q: 2, K: 3, 10: 4, A: 5, 9: 6, J: 7 };
const PTS = [0, 0, 0, 0, 1, 1, 2, 3];
const REVEAL = -2;

// Numeric card: suit * 8 + strength (0 = 7 .. 7 = J).
const toNum = c => SUIT_IX[c.slice(-1)] * 8 + STR[c.slice(0, -1)];
const toId = n => RANK_BY_STRENGTH[n & 7] + SUIT_CH[n >> 3];
const suit = n => n >> 3;
const str = n => n & 7;
const pts = n => PTS[n & 7];
const team = s => s & 1;

// ---- bid model ----

export const FEATURES = ['bias', 'jacks', 'nines', 'aces', 'tens', 'bestLen', 'bestPoints', 'bestJack', 'bestNine', 'points', 'sideJacks', 'voids'];
export const F = FEATURES.length;
const DEFAULT_WEIGHTS = [8, 1.6, 1, 0.4, 0.3, 1.5, 0.3, 0.6, 0.4, 0.2, 0.6, 0.3];
let W = Array.isArray(policy?.weights) && policy.weights.length === F ? policy.weights.slice() : DEFAULT_WEIGHTS.slice();
let OFFSET = Number.isFinite(policy?.offset) ? policy.offset : 0;
export function setBidModel(weights, offset) { W = weights.slice(); OFFSET = offset; }
export function getBidModel() { return { weights: W.slice(), offset: OFFSET }; }

// The suit a hand would choose as trump (index), from numeric cards.
function bestSuit(nums) {
  let best = 0;
  let bestScore = -1;
  for (let s = 0; s < 4; s++) {
    const cs = nums.filter(n => suit(n) === s);
    if (!cs.length) continue;
    const sc = cs.length * 100 + cs.reduce((a, n) => a + pts(n), 0) * 10 + Math.max(...cs.map(str));
    if (sc > bestScore) { bestScore = sc; best = s; }
  }
  return best;
}

export function features(hand) {
  const nums = hand.map(toNum);
  const f = new Array(F).fill(0);
  f[0] = 1;
  const b = bestSuit(nums);
  const inBest = nums.filter(n => suit(n) === b);
  for (const n of nums) {
    if (str(n) === 7) f[1]++;
    if (str(n) === 6) f[2]++;
    if (str(n) === 5) f[3]++;
    if (str(n) === 4) f[4]++;
    f[9] += pts(n);
    if (str(n) === 7 && suit(n) !== b) f[10]++;
  }
  f[5] = inBest.length;
  f[6] = inBest.reduce((a, n) => a + pts(n), 0);
  f[7] = inBest.some(n => str(n) === 7) ? 1 : 0;
  f[8] = inBest.some(n => str(n) === 6) ? 1 : 0;
  for (let s = 0; s < 4; s++) if (!nums.some(n => suit(n) === s)) f[11]++;
  return f;
}

export function estimatePoints(hand) {
  const f = features(hand);
  let e = 0;
  for (let i = 0; i < F; i++) e += W[i] * f[i];
  return e;
}

// Highest bid this hand is worth (below 16 means pass).
export function maxBidFor(hand, offset = OFFSET) {
  return Math.min(28, Math.floor(estimatePoints(hand) + offset));
}

// The card to lay face down: the lowest card of the chosen suit, so the high trumps stay playable.
export function chooseTrumpCard(hand) {
  const nums = hand.map(toNum);
  const b = bestSuit(nums);
  const cs = nums.filter(n => suit(n) === b).sort((x, y) => str(x) - str(y));
  return toId(cs[0]);
}

// ---- sim (perfect information inside one sample) ----
// sim: { hands[4] (numeric), hidden (numeric or -1), trumpSuit, revealed, bidder, mustTrump (seat or -1),
//        trick [nums], seats [seats], played (bool[32]), points [2], target, tricksLeft }

function legalNum(hand, trick, mustTrumpSuit) {
  if (!trick.length) return hand;
  const led = suit(trick[0]);
  const follow = hand.filter(c => suit(c) === led);
  if (follow.length) return follow;
  if (mustTrumpSuit >= 0) {
    const t = hand.filter(c => suit(c) === mustTrumpSuit);
    if (t.length) return t;
  }
  return hand;
}

function beats(a, b, led, trump) {
  const sa = suit(a);
  const sb = suit(b);
  if (sa === sb) return str(a) > str(b);
  if (trump >= 0 && sa === trump) return true;
  if (trump >= 0 && sb === trump) return false;
  return sa === led && sb !== led;
}
function winnerIx(trick, trump) {
  const led = suit(trick[0]);
  let w = 0;
  for (let i = 1; i < trick.length; i++) if (beats(trick[i], trick[w], led, trump)) w = i;
  return w;
}

// Highest unplayed card of its suit, counting cards in `hand` as safe?
function isTop(c, hand, played) {
  const s = suit(c);
  for (let r = str(c) + 1; r < 8; r++) {
    const x = s * 8 + r;
    if (!played[x] && !hand.includes(x)) return false;
  }
  return true;
}
const minBy = (arr, key) => arr.reduce((a, b) => (key(b) < key(a) ? b : a));
const lowVal = c => pts(c) * 10 + str(c);

// The shared heuristic. Returns a card, or REVEAL. `know` = this seat knows the trump suit.
function heuristic(sim, seat) {
  const hand = sim.hands[seat];
  const trick = sim.trick;
  const know = sim.revealed || seat === sim.bidder;
  const T = know ? sim.trumpSuit : -1;
  const effT = sim.revealed ? sim.trumpSuit : -1;
  const mt = sim.mustTrump === seat && sim.revealed ? sim.trumpSuit : -1;
  const legal = legalNum(hand, trick, mt);
  if (legal.length === 1 && (trick.length === 0 || suit(legal[0]) === suit(trick[0]) || sim.revealed)) return legal[0];
  const played = sim.played;
  if (!trick.length) {
    const bidTeam = team(seat) === team(sim.bidder);
    if (sim.revealed && bidTeam) {
      const tr = hand.filter(c => suit(c) === sim.trumpSuit);
      const topT = tr.filter(c => isTop(c, hand, played));
      if (topT.length && tr.length >= 2) return topT[0];
    }
    const side = hand.filter(c => suit(c) !== T);
    const cash = side.filter(c => pts(c) > 0 && isTop(c, hand, played));
    if (cash.length) return cash.reduce((a, b) => (str(b) > str(a) ? b : a));
    const pool = side.length ? side : hand;
    return minBy(pool, lowVal);
  }
  const led = suit(trick[0]);
  const w = winnerIx(trick, effT);
  const cur = trick[w];
  const partnerWins = team(sim.seats[w]) === team(seat);
  const last = trick.length === 3;
  const tp = trick.reduce((a, c) => a + pts(c), 0);
  const curSafe = last || (suit(cur) === led && effT < 0 ? isTop(cur, hand, played) : isTop(cur, hand, played));
  const canFollow = hand.some(c => suit(c) === led);
  if (canFollow) {
    if (partnerWins && curSafe) return legal.reduce((a, b) => (pts(b) > pts(a) || (pts(b) === pts(a) && str(b) < str(a)) ? b : a));
    const winning = legal.filter(c => beats(c, cur, led, effT));
    if (winning.length) {
      if (last) return minBy(winning, str);
      const top = winning.filter(c => isTop(c, hand, played));
      if (top.length && effT !== led) return top[0];
    }
    return minBy(legal, lowVal);
  }
  // Cannot follow.
  if (!sim.revealed && sim.hidden >= 0) {
    const oppWin = !partnerWins;
    if (oppWin && tp + (last ? 0 : 1) >= 2) {
      if (seat !== sim.bidder) return REVEAL;
      if (hand.some(c => suit(c) === sim.trumpSuit) || sim.hidden >= 0) return REVEAL;
    }
    if (partnerWins && curSafe) {
      const give = legal.filter(c => suit(c) !== T);
      if (give.length) return give.reduce((a, b) => (pts(b) > pts(a) || (pts(b) === pts(a) && str(b) < str(a)) ? b : a));
    }
    const pool = legal.filter(c => suit(c) !== T);
    return minBy(pool.length ? pool : legal, lowVal);
  }
  if (partnerWins && curSafe) {
    const give = legal.filter(c => suit(c) !== effT);
    if (give.length) return give.reduce((a, b) => (pts(b) > pts(a) || (pts(b) === pts(a) && str(b) < str(a)) ? b : a));
  }
  const win = legal.filter(c => beats(c, cur, led, effT));
  if (win.length && !partnerWins && (tp >= 1 || last || mt >= 0)) return minBy(win, str);
  const pool = legal.filter(c => suit(c) !== effT);
  return minBy(pool.length ? pool : legal, lowVal);
}

function simReveal(sim, seat) {
  sim.hands[sim.bidder].push(sim.hidden);
  sim.hidden = -1;
  sim.revealed = true;
  sim.mustTrump = seat;
}

function simPlay(sim, seat, c) {
  const h = sim.hands[seat];
  h.splice(h.indexOf(c), 1);
  sim.played[c] = 1;
  sim.trick.push(c);
  sim.seats.push(seat);
}

// Finish the hand. Returns the bidding team's card points.
function rollout(sim, turn) {
  let seat = turn;
  for (let guard = 0; guard < 80; guard++) {
    if (sim.trick.length === 4) {
      const w = sim.seats[winnerIx(sim.trick, sim.revealed ? sim.trumpSuit : -1)];
      sim.points[team(w)] += sim.trick.reduce((a, c) => a + pts(c), 0);
      sim.trick = []; sim.seats = []; sim.mustTrump = -1;
      seat = w;
      if (!sim.hands[seat].length && !(seat === sim.bidder && sim.hidden >= 0)) break;
      continue;
    }
    if (seat === sim.bidder && !sim.revealed && sim.hidden >= 0 && !sim.hands[seat].length) { simReveal(sim, seat); sim.mustTrump = -1; }
    if (!sim.hands[seat].length) break;
    let c = heuristic(sim, seat);
    if (c === REVEAL) { simReveal(sim, seat); c = heuristic(sim, seat); if (c === REVEAL) c = sim.hands[seat][0]; }
    simPlay(sim, seat, c);
    seat = (seat + 1) & 3;
  }
  return sim.points[team(sim.bidder)];
}

// ---- reading the view ----

function readView(view, botId) {
  const seats = view.players;
  const me = seats.indexOf(botId);
  const bidder = seats.indexOf(view.bidder);
  const played = new Array(32).fill(0);
  const playedBy = [[], [], [], []];
  for (const t of view.tricks) for (const x of t.cards) { const n = toNum(x.c); played[n] = 1; playedBy[seats.indexOf(x.p)].push(n); }
  for (const x of view.trick) { const n = toNum(x.c); played[n] = 1; playedBy[seats.indexOf(x.p)].push(n); }
  return { seats, me, bidder, played, playedBy };
}

function simFromView(view, botId) {
  const { seats, me, bidder, played } = readView(view, botId);
  const hands = [[], [], [], []];
  hands[me] = view.hand.map(toNum);
  return {
    hands,
    hidden: view.trumpDown ? (view.trumpCard ? toNum(view.trumpCard) : -1) : -1,
    trumpSuit: view.trumpSuit ? SUIT_IX[view.trumpSuit] : -1,
    revealed: !!view.revealed,
    bidder,
    mustTrump: view.mustTrump ? seats.indexOf(view.mustTrump) : -1,
    trick: view.trick.map(t => toNum(t.c)),
    seats: view.trick.map(t => seats.indexOf(t.p)),
    played,
    points: view.points.slice(),
    me,
  };
}

// Per seat, suits it cannot hold any more (bitmask), from failures to follow and from asking for
// trump and then playing none.
function voidsFrom(view, seats, trumpSuitIx) {
  const v = [0, 0, 0, 0];
  const all = [...view.tricks.map(t => t.cards), view.trick].filter(c => c && c.length);
  const askedBy = view.revealedBy ? seats.indexOf(view.revealedBy) : -1;
  const revealTrick = view.revealed && view.revealedBy ? (() => {
    // The trick during which trump was revealed is the first trick marked with trumps (or the current one).
    const i = view.tricks.findIndex(t => t.trumps);
    return i < 0 ? view.tricks.length : i;
  })() : -1;
  all.forEach((cards, ti) => {
    const led = SUIT_IX[cards[0].c.slice(-1)];
    for (let i = 1; i < cards.length; i++) {
      const p = seats.indexOf(cards[i].p);
      const s = SUIT_IX[cards[i].c.slice(-1)];
      if (s !== led) {
        v[p] |= 1 << led;
        if (ti === revealTrick && p === askedBy && trumpSuitIx >= 0 && s !== trumpSuitIx) v[p] |= 1 << trumpSuitIx;
      }
    }
  });
  return v;
}

// Deal `unknown` cards to `who` (seats; 4 = the hidden trump slot) with `counts`, honouring voids.
function sampleDeal(unknown, who, counts, voids, rng) {
  const elig = unknown.map(c => who.filter(p => p === 4 || !(voids[p] & (1 << suit(c)))));
  const order = unknown.map((_, i) => i).sort((a, b) => elig[a].length - elig[b].length);
  for (let attempt = 0; attempt < 8; attempt++) {
    const left = {};
    const out = {};
    for (const p of who) { left[p] = counts[p]; out[p] = []; }
    let ok = true;
    for (const i of order) {
      const opts = elig[i].filter(p => left[p] > 0);
      if (!opts.length) { ok = false; break; }
      const p = opts[Math.min(opts.length - 1, Math.floor(rng() * opts.length))];
      out[p].push(unknown[i]); left[p]--;
    }
    if (ok) return out;
  }
  const out = {};
  const pool = unknown.slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
  let k = 0;
  for (const p of who) { out[p] = pool.slice(k, k + counts[p]); k += counts[p]; }
  return out;
}

const cloneSim = s => ({ ...s, hands: s.hands.map(h => h.slice()), trick: s.trick.slice(), seats: s.seats.slice(), played: s.played.slice(), points: s.points.slice() });

const clock = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

function monteCarlo(view, botId, rng, { samples = 300, budgetMs = 30, minSamples = 12 } = {}) {
  const base = simFromView(view, botId);
  const { me, bidder } = base;
  const { seats, playedBy } = readView(view, botId);
  const mt = base.mustTrump === me && base.revealed ? base.trumpSuit : -1;
  const legal = legalNum(base.hands[me], base.trick, mt);
  const cands = legal.slice();
  if (view.canReveal) cands.push(REVEAL);
  if (cands.length === 1) return cands[0];
  // Known cards: own hand, played cards, the trump card when known.
  const known = new Set([...base.hands[me], ...base.played.map((v, i) => (v ? i : -1)).filter(i => i >= 0)]);
  const fixed = [[], [], [], []];
  if (view.trumpCard) {
    const tc = toNum(view.trumpCard);
    known.add(tc);
    // After the reveal the trump card is in the bidder's hand until played.
    if (base.revealed && bidder !== me && !base.played[tc]) fixed[bidder].push(tc);
  }
  if (view.pair && base.trumpSuit >= 0) {
    const p = seats.indexOf(view.pair.p);
    for (const r of [3, 2]) { const c = base.trumpSuit * 8 + r; if (p !== me && !base.played[c] && !known.has(c)) { known.add(c); fixed[p].push(c); } }
  }
  const unknown = [];
  for (let c = 0; c < 32; c++) if (!known.has(c)) unknown.push(c);
  const others = [0, 1, 2, 3].filter(s => s !== me);
  const counts = {};
  for (const s of others) counts[s] = view.handCounts[seats[s]] - fixed[s].length;
  const hiddenUnknown = !base.revealed && base.hidden < 0 && view.trumpDown;
  const who = hiddenUnknown ? [...others, 4] : others;
  if (hiddenUnknown) counts[4] = 1;
  const target = view.target || 16;
  const myTeamBids = team(me) === team(bidder);
  const total = new Array(cands.length).fill(0);
  let wsum = 0;
  const start = clock();
  const voids = voidsFrom(view, seats, base.trumpSuit);
  for (let n = 0; n < samples; n++) {
    if (n >= minSamples && clock() - start > budgetMs) break;
    const deal = sampleDeal(unknown, who, counts, voids, rng);
    const sim = cloneSim(base);
    for (const s of others) sim.hands[s] = [...fixed[s], ...deal[s]];
    let weight = 1;
    if (hiddenUnknown) {
      sim.hidden = deal[4][0];
      sim.trumpSuit = suit(sim.hidden);
      // The bidder chose this suit, so it probably holds several of it.
      const held = [...sim.hands[bidder], ...playedBy[bidder]].filter(c => suit(c) === sim.trumpSuit).length;
      weight = Math.pow(1.7, held);
    }
    wsum += weight;
    for (let i = 0; i < cands.length; i++) {
      const s2 = cloneSim(sim);
      let c = cands[i];
      if (c === REVEAL) {
        simReveal(s2, me);
        const mt2 = s2.trumpSuit;
        const l2 = legalNum(s2.hands[me], s2.trick, mt2);
        c = heuristic(s2, me);
        if (c === REVEAL || !l2.includes(c)) c = l2[0];
      }
      simPlay(s2, me, c);
      const bp = rollout(s2, (me + 1) & 3);
      const made = bp >= target;
      const mine = myTeamBids ? bp : 28 - bp;
      const u = (myTeamBids === made ? 1 : -1) + 0.03 * mine;
      total[i] += weight * u;
    }
  }
  void wsum;
  let best = 0;
  for (let i = 1; i < cands.length; i++) if (total[i] > total[best]) best = i;
  return cands[best];
}

// ---- decisions ----

const between = (rng, lo, hi) => Math.round(lo + rng() * (hi - lo));
const pickRandom = (arr, rng) => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];

export function chooseBid(view, botId, difficulty, rng, offset = OFFSET) {
  const hand = view.hand;
  const high = view.high;
  const seats = view.players;
  const me = seats.indexOf(botId);
  const others = seats.filter(id => id !== botId);
  const allPassed = others.every(id => view.bids[id] === 'pass');
  let max = maxBidFor(hand, offset);
  if (difficulty === 'easy') max += between(rng, -2, 2);
  const need = high ? high.n + 1 : 16;
  if (!high && allPassed) return max >= 15 || difficulty === 'easy' ? { type: 'bid', n: 16 } : { type: 'pass' };
  if (need > 28) return { type: 'pass' };
  if (high && seats.indexOf(high.p) >= 0 && team(seats.indexOf(high.p)) === team(me)) {
    // Partner holds the bid: only take it over with a clearly stronger hand.
    return max >= need + 2 ? { type: 'bid', n: need } : { type: 'pass' };
  }
  return need <= max ? { type: 'bid', n: need } : { type: 'pass' };
}

function handPoints(nums) { return nums.reduce((a, n) => a + pts(n), 0); }

export function chooseDouble(view, botId, difficulty) {
  if (difficulty === 'easy') return false;
  const nums = view.hand.map(toNum);
  if (view.dstage === 'double') {
    const jacks = nums.filter(n => str(n) === 7).length;
    return handPoints(nums) + 2 * jacks >= 15;
  }
  const t = view.trumpSuit ? SUIT_IX[view.trumpSuit] : -1;
  const all = view.trumpCard ? [...nums, toNum(view.trumpCard)] : nums;
  const trumps = all.filter(n => suit(n) === t);
  return trumps.length >= 4 && trumps.some(n => str(n) === 7) && handPoints(all) >= 12;
}

export function choosePlay(view, botId, difficulty, rng, mc) {
  const legal = view.legal || [];
  if (difficulty === 'easy' && rng() < 0.35) return { type: 'play', card: pickRandom(legal, rng) };
  let c;
  if (difficulty === 'hard') c = monteCarlo(view, botId, rng, mc);
  else {
    const sim = simFromView(view, botId);
    // Medium does not know the hidden trump card unless it is the bidder: treat it as absent,
    // but it may still ask for trump.
    if (view.trumpDown && sim.hidden < 0) sim.hidden = 0;
    c = heuristic(sim, sim.me);
    if (c === REVEAL && !view.canReveal) c = toNum(legal[0]);
  }
  if (c === REVEAL) return view.canReveal ? { type: 'reveal' } : { type: 'play', card: legal[0] };
  const id = toId(c);
  return { type: 'play', card: legal.includes(id) ? id : legal[0] };
}

// opts.mc overrides the hard search ({ samples, budgetMs, minSamples }), e.g. a fixed sample count
// for reproducible tests and training; opts.bidOffset overrides the learned bid offset (training).
export function botMove(view, botId, difficulty = 'medium', rng = Math.random, opts = {}) {
  if (!view || view.turn !== botId || !Array.isArray(view.hand) || (view.left || []).includes(botId)) return null;
  const d = difficulty === 'easy' || difficulty === 'hard' ? difficulty : 'medium';
  if (view.phase === 'bid') return { move: chooseBid(view, botId, d, rng, Number.isFinite(opts.bidOffset) ? opts.bidOffset : OFFSET), thinkMs: between(rng, 900, 1900) };
  if (view.phase === 'trump' && view.hand.length) return { move: { type: 'trump', card: chooseTrumpCard(view.hand) }, thinkMs: between(rng, 1000, 2000) };
  if (view.phase === 'double') return { move: { type: view.dstage === 'redouble' ? 'redouble' : 'double', yes: chooseDouble(view, botId, d) }, thinkMs: between(rng, 700, 1400) };
  if (view.phase === 'play') {
    if (view.canPair && (d !== 'easy' || rng() < 0.5)) return { move: { type: 'pair' }, thinkMs: between(rng, 600, 1100) };
    if (!view.legal || !view.legal.length) return null;
    const move = choosePlay(view, botId, d, rng, opts.mc);
    const quick = view.legal.length === 1 && !view.canReveal;
    return { move, thinkMs: quick ? between(rng, 400, 700) : between(rng, 600, 1500) };
  }
  return null;
}

export default botMove;
