// Indian Rummy (13-card points rummy) rules module. Play-money points only: no stakes anywhere.
// Pure, dependency-free (apart from the shared card helpers), deterministic given rng and now.
// State is plain JSON. See games/README.md for the contract.
//
// Rules in short:
// - 2 to 6 players. 2 players use one 52-card deck plus one printed joker; 3 to 6 use two decks
//   plus two printed jokers. 13 cards each. After the deal one card is cut face up: every card of
//   its rank is a wild joker (a printed joker cut makes aces wild). The next card opens the
//   discard pile.
// - A turn: draw one card (stock or the top of the discard pile), then discard one. A card taken
//   from the discard pile cannot be thrown back the same turn.
// - Declare (instead of discarding, holding 14 cards): put 13 cards in groups; the 14th is the
//   finish card. Valid hands have at least two sequences, at least one of them pure (no jokers),
//   and every other card in a valid set or sequence. An exhaustive solver checks the 13 cards, so a
//   hand that can be arranged validly is accepted even if the groups sent were untidy.
// - Points (lower is better): valid declarer 0. Everyone else counts the cards left out of their
//   best grouping (face cards and aces 10, number cards face value, jokers 0). With a pure
//   sequence but no second sequence only the pure sequence cards are free; with no pure sequence
//   every card counts. Cap 80.
// - A joker (printed or wild) cannot be taken from the open pile, except the card that opens the
//   deal on its first turn (option "openJoker": no / yes). Wrong declaration 80, first drop 20,
//   middle drop 40, leaving 80. If everyone else drops out, the last player wins the deal with 0.
// - Variants (option "variant"): points (one deal), deals2 / deals3 (fixed deals, lowest total
//   wins), pool101 / pool201 (deals go on; a player whose total reaches the pool limit is out;
//   the last player left wins). Pool 201 drops cost 25 / 50. A safety cap of MAX_POOL_DEALS ends
//   a pool game with the lowest total winning.
// - Decks (option "decks"): auto (1 deck for 2 players, 2 for 3+), one (1 deck, at most 3
//   players: more seats fall back to 2 decks so the deal always fits), two.
// - Turn timer: on timeout a card is drawn from the stock and that same card discarded. Three
//   timeouts in a row drop the player automatically.
import { makeDeck, shuffle, removeOne, containsAll, isCard, rankOf, suitOf, rankValue, JOKER } from '../cards/deck.js';

export const DEAL_PAUSE_MS = 9000;
export const MAX_POINTS = 80;
export const FIRST_DROP = 20;
export const MIDDLE_DROP = 40;
export const WRONG_DECLARE = 80;
export const LEAVE_POINTS = 80;
export const TIMEOUTS_TO_DROP = 3;
// Safety net: a deal that runs this many turns without a finish ends with no points.
export const MAX_TURNS = 400;

export const MAX_POOL_DEALS = 30;
const VARIANTS = {
  points: { deals: 1 },
  deals2: { deals: 2 },
  deals3: { deals: 3 },
  pool101: { pool: 101, first: 20, middle: 40 },
  pool201: { pool: 201, first: 25, middle: 50 },
};

const OPTIONS = {
  variant: { values: ['points', 'deals2', 'deals3', 'pool101', 'pool201'], default: 'points' },
  decks: { values: ['auto', 'one', 'two'], default: 'auto' },
  turnTime: { values: [30, 45], default: 30 },
  openJoker: { values: ['no', 'yes'], default: 'no' },
};

const clone = (s) => JSON.parse(JSON.stringify(s));
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  if (typeof o.default === 'string') {
    if (typeof raw !== 'string' || !o.values.includes(raw)) throw new Error(`bad-option-${name}`);
    return raw;
  }
  const n = Number(raw);
  if (!o.values.includes(n)) throw new Error(`bad-option-${name}`);
  return n;
}

// ---------------------------------------------------------------------------------------------
// Card helpers
// ---------------------------------------------------------------------------------------------
const SUIT_IX = { S: 0, H: 1, D: 2, C: 3 };
const SUIT_CH = ['S', 'H', 'D', 'C'];
const RANK_CH = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
// Numeric natural card: suit * 13 + (rank - 2), rank 2..14.
const toNum = (c) => SUIT_IX[suitOf(c)] * 13 + rankValue(c) - 2;
const toId = (n) => RANK_CH[n % 13] + SUIT_CH[(n / 13) | 0];
const ptsNum = (n) => { const r = (n % 13) + 2; return r >= 10 ? 10 : r; };

export function isWild(card, wildRank) {
  return card === JOKER || (!!wildRank && rankOf(card) === wildRank);
}
// Points a single loose card is worth (jokers 0).
export function cardPoints(card, wildRank) {
  if (isWild(card, wildRank)) return 0;
  const r = rankValue(card);
  return r >= 10 ? 10 : r;
}

// ---------------------------------------------------------------------------------------------
// Group classification (used for the groups a player sends)
// ---------------------------------------------------------------------------------------------
// Returns 'pure' | 'impure' | 'set' | null.
export function classifyGroup(cards, wildRank) {
  if (!Array.isArray(cards) || cards.length < 3) return null;
  // Pure sequence: every card natural (a wild-rank card counts at face value here), same suit,
  // consecutive ranks, ace low or high.
  if (!cards.includes(JOKER) && isRunOf(cards.map(toNum), 0)) return 'pure';
  const nat = cards.filter((c) => !isWild(c, wildRank)).map(toNum);
  const jk = cards.length - nat.length;
  if (cards.length <= 13 && isRunOf(nat, jk)) return 'impure';
  if (cards.length <= 4) {
    if (!nat.length) return 'set';
    const r = nat[0] % 13;
    const suits = new Set(nat.map((n) => (n / 13) | 0));
    if (nat.every((n) => n % 13 === r) && suits.size === nat.length) return 'set';
  }
  return null;
}

// Do these naturals (plus jk jokers) form one sequence? Same suit, distinct ranks, gaps <= jokers.
function isRunOf(nat, jk) {
  if (nat.length + jk < 3) return false;
  if (!nat.length) return true;
  const s = (nat[0] / 13) | 0;
  if (!nat.every((n) => ((n / 13) | 0) === s)) return false;
  const tryRanks = (ranks) => {
    ranks.sort((a, b) => a - b);
    for (let i = 1; i < ranks.length; i++) if (ranks[i] === ranks[i - 1]) return false;
    const span = ranks[ranks.length - 1] - ranks[0] + 1;
    return span - ranks.length <= jk && ranks.length + jk <= 13;
  };
  const high = nat.map((n) => (n % 13) + 2);
  if (tryRanks(high.slice())) return true;
  if (high.includes(14)) return tryRanks(high.map((r) => (r === 14 ? 1 : r)));
  return false;
}

// ---------------------------------------------------------------------------------------------
// Exhaustive grouping solver
// ---------------------------------------------------------------------------------------------
// Classes of an arrangement by (has pure sequence, number of sequences capped at 2):
// 0 = (0,0), 1 = (0,1), 2 = (0,2), 3 = (1,1), 4 = (1,2). Class 4 is a declarable shape.
const CL = [[0, 0], [0, 1], [0, 2], [1, 1], [1, 2]];
const clIndex = (p, s) => (p ? (s >= 2 ? 4 : 3) : Math.min(s, 2));
const COMBINE = CL.map(([p1, s1]) => CL.map(([p2, s2]) => clIndex(Math.min(1, p1 + p2), Math.min(2, s1 + s2))));
const INF = 1e9;
const KIND_CLASS = { pure: 3, impure: 1, set: 0 };

// All melds that contain card `i` (the lowest card left), using at most `jokers` jokers. Every
// meld uses the fewest jokers it needs; spare jokers cost nothing and are placed at the end.
function meldsWith(i, cnt, jokers) {
  const out = [];
  const s = (i / 13) | 0;
  const r = (i % 13) + 2;
  const base = s * 13;
  // Runs going up from rank r (r is the lowest rank of this suit still in hand).
  const chain = (cards, lo, cur, gaps, maxRank) => {
    const len = cards.length + gaps;
    const need = Math.max(0, 3 - len);
    if (gaps + need <= jokers) {
      out.push({ cards: cards.slice(), jokers: gaps + need, kind: gaps + need === 0 ? 'pure' : 'impure' });
    }
    for (let nr = cur + 1; nr <= maxRank; nr++) {
      const gap = nr - cur - 1;
      if (gaps + gap > jokers) break;
      const n = base + nr - 2;
      if (cnt[n] > 0) { cards.push(n); chain(cards, lo, nr, gaps + gap, maxRank); cards.pop(); }
    }
  };
  // A lone card with two jokers is a run too (chain handles len 1 when jokers >= 2).
  const chain1 = () => {
    if (jokers >= 2) out.push({ cards: [i], jokers: 2, kind: 'impure' });
    for (let nr = r + 1; nr <= 14; nr++) {
      const gap = nr - r - 1;
      if (gap > jokers) break;
      const n = base + nr - 2;
      if (cnt[n] > 0) chain([i, n], r, nr, gap, 14);
    }
  };
  chain1();
  // Ace low: A (as 1) then r and up, when the ace of this suit is still in hand.
  const ace = base + 12;
  if (r < 14 && cnt[ace] > 0) {
    const gap = r - 2;
    if (gap <= jokers) chain([ace, i], 1, r, gap, 13);
  }
  // Sets of rank r: one card per suit, from suits after s (earlier suits are already used up).
  const others = [];
  for (let t = s + 1; t < 4; t++) if (cnt[t * 13 + r - 2] > 0) others.push(t * 13 + r - 2);
  const m = others.length;
  for (let mask = 1; mask < 1 << m; mask++) {
    const cards = [i];
    for (let b = 0; b < m; b++) if (mask & (1 << b)) cards.push(others[b]);
    const need = Math.max(0, 3 - cards.length);
    if (need <= jokers) out.push({ cards, jokers: need, kind: 'set' });
  }
  return out;
}

function removeNums(arr, nums) {
  const out = arr.slice();
  for (const n of nums) { const k = out.indexOf(n); if (k >= 0) out.splice(k, 1); }
  return out;
}

// arr: sorted natural numbers still to place. Returns { val: [5], ch: [5] } where val[k] is the
// least deadwood of these cards over arrangements whose melds form class k.
function solveCore(arr, jokers, memo) {
  const key = arr.join(',') + '|' + jokers;
  const hit = memo.get(key);
  if (hit) return hit;
  const val = [INF, INF, INF, INF, INF];
  const ch = [null, null, null, null, null];
  if (!arr.length) {
    val[0] = 0;
    ch[0] = { end: true };
  } else {
    const i = arr[0];
    const rest = arr.slice(1);
    const pts = ptsNum(i);
    const sub = solveCore(rest, jokers, memo);
    for (let k = 0; k < 5; k++) if (sub.val[k] + pts < val[k]) { val[k] = sub.val[k] + pts; ch[k] = { dead: i, next: rest, j: jokers, k }; }
    const cnt = new Uint8Array(52);
    for (const n of arr) cnt[n]++;
    for (const meld of meldsWith(i, cnt, jokers)) {
      const next = removeNums(arr, meld.cards);
      const j = jokers - meld.jokers;
      const sv = solveCore(next, j, memo);
      const kc = KIND_CLASS[meld.kind];
      for (let k2 = 0; k2 < 5; k2++) {
        if (sv.val[k2] >= INF) continue;
        const k = COMBINE[kc][k2];
        if (sv.val[k2] < val[k]) { val[k] = sv.val[k2]; ch[k] = { meld, next, j, k: k2 }; }
      }
    }
  }
  const res = { val, ch };
  memo.set(key, res);
  return res;
}

// The disjoint pure sequences (no jokers standing in) that cover the most points. Used when a hand
// has no second sequence: only these cards are free. Returns { points, runs: [[card]] }.
function bestPureRuns(cards, wildRank) {
  const bySuit = { S: [], H: [], D: [], C: [] };
  for (const c of cards) if (c !== JOKER) bySuit[suitOf(c)].push(rankValue(c));
  const val = (r) => (RANK_CH[r - 2] === wildRank ? 0 : r >= 10 ? 10 : r);
  let points = 0;
  const runs = [];
  for (const suit of SUIT_CH) {
    const cnt = new Array(15).fill(0); // index 2..14, ace at 14 (also usable as 1)
    for (const r of bySuit[suit]) cnt[r]++;
    const memo = new Map();
    const at = (pos) => (pos === 1 ? 14 : pos);
    const go = () => {
      const key = cnt.join(',');
      if (memo.has(key)) return memo.get(key);
      let low = 2;
      while (low <= 14 && !cnt[low]) low++;
      let res = { points: 0, runs: [] };
      if (low <= 14) {
        // Leave the lowest card loose.
        cnt[low]--;
        res = go();
        cnt[low]++;
        // Or use it in a run: as its own rank, or (ace) as the card below the two.
        const starts = low === 14 ? [1, 12] : low === 2 ? [2, 1] : [low];
        for (const start of starts) {
          const used = [];
          let sum = 0;
          for (let pos = start; pos <= 14 && used.length < 13; pos++) {
            const r = at(pos);
            if (!cnt[r]) break;
            cnt[r]--;
            used.push(r);
            sum += val(r);
            if (used.length >= 3 && used.includes(low)) {
              const rest = go();
              if (rest.points + sum > res.points || (rest.points + sum === res.points && !res.runs.length)) {
                res = { points: rest.points + sum, runs: [used.map((x) => RANK_CH[x - 2] + suit), ...rest.runs] };
              }
            }
          }
          for (const r of used) cnt[r]++;
        }
      }
      memo.set(key, res);
      return res;
    };
    const r = go();
    points += r.points;
    runs.push(...r.runs);
  }
  return { points, runs };
}

// Solve a hand. Returns { val: [5], total, best, arrange(k) } where total is the points of every
// card (no melds) and best is the hand's penalty before the 80 cap (class 4 deadwood, else total).
export function solveHand(cards, wildRank, memo = new Map()) {
  const printed = cards.filter((c) => c === JOKER).length;
  const wilds = [];
  const nats = [];
  for (const c of cards) {
    if (c === JOKER) continue;
    if (wildRank && rankOf(c) === wildRank) wilds.push(toNum(c)); else nats.push(toNum(c));
  }
  let total = 0;
  for (const n of nats) total += ptsNum(n);
  // A wild-rank card may also stand for itself (it can make a sequence pure). Branch on that for
  // up to three of them; any further ones are jokers.
  const branchable = wilds.slice(0, 3);
  const always = wilds.length - branchable.length;
  const val = [INF, INF, INF, INF, INF];
  const pick = [null, null, null, null, null];
  for (let mask = 0; mask < 1 << branchable.length; mask++) {
    const arr = nats.slice();
    let jk = printed + always;
    for (let b = 0; b < branchable.length; b++) { if (mask & (1 << b)) arr.push(branchable[b]); else jk++; }
    arr.sort((a, b) => a - b);
    const r = solveCore(arr, jk, memo);
    for (let k = 0; k < 5; k++) {
      // A natural wild card counted as deadwood still scores 0: it could simply be a joker, and the
      // joker branch covers that, so the min over branches is right.
      if (r.val[k] < val[k]) { val[k] = r.val[k]; pick[k] = { root: r, arr, jk }; }
    }
  }
  const pure = bestPureRuns(cards, wildRank);
  const best = Math.min(val[4], total - pure.points);
  // What the penalty leaves free when there is no second sequence.
  const pureOnly = () => {
    const loose = cards.slice();
    for (const c of pure.runs.flat()) loose.splice(loose.indexOf(c), 1);
    return { groups: pure.runs.map((g) => g.slice()), loose };
  };
  return {
    pureOnly,
    val,
    total,
    best,
    // Groups (card ids) and loose cards of the best class-k arrangement; spare jokers are added to
    // a sequence (never the only pure one) or left loose if none fits.
    arrange(k = 4) {
      if (!pick[k]) return null;
      const melds = [];
      const loose = [];
      let node = pick[k].root;
      let kk = k;
      while (node && node.ch[kk] && !node.ch[kk].end) {
        const c = node.ch[kk];
        if (c.dead !== undefined) loose.push(toId(c.dead));
        else { melds.push({ cards: c.meld.cards.map(toId), jokers: c.meld.jokers, kind: c.meld.kind }) }
        node = solveCore(c.next, c.j, memo);
        kk = c.k;
      }
      // Joker cards: printed first, then the wild-rank cards this branch did not use as naturals.
      const pool = cards.filter((c) => c === JOKER);
      const wildLeft = cards.filter((c) => c !== JOKER && wildRank && rankOf(c) === wildRank);
      for (const n of pick[k].arr) {
        if (RANK_CH[n % 13] !== wildRank) continue;
        const x = wildLeft.indexOf(toId(n));
        if (x >= 0) wildLeft.splice(x, 1);
      }
      pool.push(...wildLeft);
      const groups = melds.map((m) => {
        const g = m.cards.slice();
        for (let t = 0; t < m.jokers; t++) g.push(pool.shift());
        return { cards: g, kind: m.kind };
      });
      // Spare jokers.
      if (pool.length) {
        const pureCount = groups.filter((g) => g.kind === 'pure').length;
        let target = groups.find((g) => g.kind === 'impure' && g.cards.length + pool.length <= 13);
        if (!target && pureCount >= 2) target = groups.filter((g) => g.kind === 'pure')[1];
        if (!target) target = groups.find((g) => g.kind === 'set' && g.cards.length + pool.length <= 4);
        if (target) { target.cards.push(...pool.splice(0)); if (target.kind === 'pure') target.kind = 'impure'; }
        else if (pool.length >= 3) groups.push({ cards: pool.splice(0), kind: 'set' });
        else loose.push(...pool.splice(0));
      }
      return { groups: groups.map((g) => g.cards), kinds: groups.map((g) => g.kind), loose };
    },
  };
}

// Penalty points of a hand (before the cap) and whether it is a valid declaration (13 cards).
export function handPoints(cards, wildRank) {
  return Math.min(MAX_POINTS, solveHand(cards, wildRank).best);
}
export function canDeclare(cards, wildRank) {
  return cards.length === 13 && solveHand(cards, wildRank).val[4] === 0;
}

// Checks groups as sent. Returns true when they already form a valid declaration on their own.
export function groupsValid(groups, wildRank) {
  let seq = 0, pure = 0;
  for (const g of groups) {
    const k = classifyGroup(g, wildRank);
    if (!k) return false;
    if (k === 'pure') { pure++; seq++; } else if (k === 'impure') seq++;
  }
  return pure >= 1 && seq >= 2;
}

// ---------------------------------------------------------------------------------------------
// Deal flow
// ---------------------------------------------------------------------------------------------
// True when the open card is a joker that may not be taken (the opening card is always free).
function jokerBlocked(s) {
  if (s.options.openJoker !== 'no' || !s.discard?.length) return false;
  if (s.turns === 0 && s.discard.length === 1) return false;
  return isWild(s.discard[s.discard.length - 1], s.wildRank);
}
const activeIn = (s) => s.seats.filter((p) => s.status[p] === 'in');
const stayers = (s) => s.players.filter((p) => !s.left[p] && !(s.out && s.out[p]));
const dropFirst = (s) => s.options.dropFirst || FIRST_DROP;
const dropMiddle = (s) => s.options.dropMiddle || MIDDLE_DROP;
function deckSpec(s, n) {
  const d = s.options.decks || 'auto';
  if (d === 'two' || n > 3 || (d === 'auto' && n > 2)) return { decks: 2, jokers: 2 };
  return { decks: 1, jokers: 1 };
}

function startDeal(s, deal, rng, now) {
  const seats = stayers(s);
  const n = seats.length;
  const spec = deckSpec(s, n);
  const deck = shuffle(makeDeck(spec), rng);
  s.deckCount = spec.decks;
  s.deal = deal;
  s.seats = seats;
  s.hands = {};
  s.status = {};
  s.hasDrawn = {};
  s.timeouts = {};
  s.pickups = {};
  s.discards = {};
  s.turns = 0;
  s.dropPoints = {};
  for (const p of seats) {
    s.hands[p] = deck.splice(0, 13);
    s.status[p] = 'in';
    s.hasDrawn[p] = false;
    s.timeouts[p] = 0;
    s.pickups[p] = [];
    s.discards[p] = [];
  }
  s.wildCard = deck.shift();
  s.wildRank = s.wildCard === JOKER ? 'A' : rankOf(s.wildCard);
  s.discard = [deck.shift()];
  s.stock = deck;
  s.turn = seats[(deal - 1) % n];
  s.step = 'draw';
  s.picked = null;
  s.drawnCard = null;
  s.lastAction = null;
  s.dealPoints = null;
  s.reveal = null;
  s.declaredBy = null;
  s.declareValid = null;
  s.dealWinner = null;
  s.phase = 'play';
  s.deadline = now + s.options.turnTime * 1000;
  return s;
}

function nextTurn(s, now) {
  const order = s.seats;
  let i = order.indexOf(s.turn);
  for (let k = 0; k < order.length; k++) {
    i = (i + 1) % order.length;
    if (s.status[order[i]] === 'in') { s.turn = order[i]; break; }
  }
  s.step = 'draw';
  s.picked = null;
  s.drawnCard = null;
  s.deadline = now + s.options.turnTime * 1000;
  return s;
}

function refillStock(s, rng) {
  if (s.stock.length || s.discard.length <= 1) return;
  const top = s.discard.pop();
  s.stock = shuffle(s.discard, rng);
  s.discard = [top];
}

// Ends the deal. winner: id of the valid declarer or last player standing, or null (void deal).
function endDeal(s, winner, now) {
  const pts = {};
  const reveal = {};
  for (const p of s.seats) {
    const st = s.status[p];
    if (p === winner) pts[p] = 0;
    else if (st === 'dropped') pts[p] = s.dropPoints[p];
    else if (st === 'wrong') pts[p] = WRONG_DECLARE;
    else if (st === 'left') pts[p] = LEAVE_POINTS;
    else if (!winner) pts[p] = 0;
    else {
      const sol = solveHand(s.hands[p], s.wildRank);
      pts[p] = Math.min(MAX_POINTS, sol.best);
      const a = sol.val[4] < INF ? sol.arrange(4) : sol.pureOnly();
      reveal[p] = { groups: a.groups, loose: a.loose };
    }
  }
  if (winner && s.status[winner] === 'in' && !reveal[winner] && s.declaredBy !== winner) {
    const sol = solveHand(s.hands[winner], s.wildRank);
    const a = sol.arrange(4);
    reveal[winner] = a ? { groups: a.groups, loose: a.loose } : { groups: [], loose: s.hands[winner].slice() };
  }
  for (const p of s.seats) s.totals[p] += pts[p];
  s.dealPoints = pts;
  s.reveal = { ...(s.reveal || {}), ...reveal };
  s.dealWinner = winner;
  s.history.push({ deal: s.deal, winner, points: { ...pts } });
  s.turn = null;
  s.step = null;
  if (s.options.pool) {
    s.out = s.out || {};
    const knocked = [];
    for (const p of s.seats) if (!s.left[p] && !s.out[p] && s.totals[p] >= s.options.pool) knocked.push(p);
    // Everyone still in reaching the limit at once: nobody is knocked out; lowest total wins.
    if (knocked.length && knocked.length >= stayers(s).length) return finish(s);
    for (const p of knocked) s.out[p] = true;
    s.knocked = knocked;
    if (stayers(s).length < 2 || s.deal >= MAX_POOL_DEALS) return finish(s);
  } else if (s.deal >= s.options.deals || stayers(s).length < 2) return finish(s);
  s.phase = 'between';
  s.deadline = now + DEAL_PAUSE_MS;
  return s;
}

function finish(s) {
  s.phase = 'over';
  s.turn = null;
  s.step = null;
  s.deadline = null;
  let st = stayers(s);
  if (!st.length) st = s.players.filter((p) => !s.left[p]);
  if (!st.length) { s.winners = []; s.draw = true; return s; }
  const low = Math.min(...st.map((p) => s.totals[p]));
  s.winners = st.filter((p) => s.totals[p] === low);
  s.draw = st.length > 1 && s.winners.length === st.length;
  return s;
}

// After someone leaves the deal (drop, wrong declaration, left): end it if one player remains.
function afterOut(s, p, now) {
  const act = activeIn(s);
  if (act.length <= 1) return endDeal(s, act[0] || null, now);
  if (s.turn === p) return nextTurn(s, now);
  return s;
}

function doDrop(s, p, now, auto) {
  s.dropPoints = s.dropPoints || {};
  s.dropPoints[p] = s.hasDrawn[p] ? dropMiddle(s) : dropFirst(s);
  s.status[p] = 'dropped';
  s.lastAction = { by: p, type: 'drop', points: s.dropPoints[p], auto: !!auto };
  return afterOut(s, p, now);
}

function doDraw(s, p, from, rng) {
  let card;
  if (from === 'discard') {
    card = s.discard.pop();
    s.picked = card;
    s.pickups[p].push(card);
  } else {
    refillStock(s, rng);
    card = s.stock.shift();
    s.picked = null;
  }
  s.hands[p].push(card);
  s.drawnCard = card;
  s.hasDrawn[p] = true;
  s.step = 'discard';
  s.lastAction = from === 'discard' ? { by: p, type: 'draw', from, card } : { by: p, type: 'draw', from };
  return s;
}

function doDiscard(s, p, card, now, rng, auto) {
  s.hands[p] = removeOne(s.hands[p], card);
  s.discard.push(card);
  s.discards[p].push(card);
  s.lastAction = { by: p, type: 'discard', card, auto: !!auto };
  s.turns += 1;
  refillStock(s, rng);
  if (!s.stock.length || s.turns >= MAX_TURNS) return endDeal(s, null, now); // nothing left to draw, or no finish: void deal
  return nextTurn(s, now);
}

function doDeclare(s, p, groups, now) {
  const flat = groups.flat();
  const finishCard = removeOneMulti(s.hands[p], flat);
  s.discard.push(finishCard);
  s.declaredBy = p;
  let shown = groups.map((g) => g.slice());
  let ok = groupsValid(groups, s.wildRank);
  if (!ok) {
    const sol = solveHand(flat, s.wildRank);
    if (sol.val[4] === 0) { ok = true; shown = sol.arrange(4).groups; }
  }
  s.hands[p] = flat;
  s.declareValid = ok;
  s.reveal = { [p]: { groups: shown, loose: [] } };
  s.lastAction = { by: p, type: 'declare', valid: ok, card: finishCard };
  if (ok) return endDeal(s, p, now);
  s.status[p] = 'wrong';
  return afterOut(s, p, now);
}

// The single card of `hand` left after removing the multiset `sub` (sub has hand.length - 1 cards).
function removeOneMulti(hand, sub) {
  let rest = hand.slice();
  for (const c of sub) rest = removeOne(rest, c);
  return rest[0];
}

const MOVE_KEYS = {
  draw: ['from', 'type'],
  discard: ['card', 'type'],
  declare: ['groups', 'type'],
  drop: ['type'],
};

const game = {
  id: 'rummy',
  minPlayers: 2,
  maxPlayers: 6,
  options: OPTIONS,

  setup({ players, options = {}, rng = () => 0, now = 0 }) {
    if (!Array.isArray(players) || players.length < 2 || players.length > 6) throw new Error('bad-players');
    const ids = players.map(String);
    if (new Set(ids).size !== ids.length) throw new Error('bad-players');
    // Older rooms sent { deals: 1 | 3 }; map it onto the variant when no variant is given.
    let variant;
    if ((options.variant === undefined || options.variant === null) && options.deals !== undefined && options.deals !== null) {
      const d = Number(options.deals);
      if (d !== 1 && d !== 3) throw new Error('bad-option-deals');
      variant = d === 3 ? 'deals3' : 'points';
    } else variant = pickOption('variant', options.variant);
    const v = VARIANTS[variant];
    const opts = {
      variant,
      deals: v.deals || 0,
      pool: v.pool || 0,
      dropFirst: v.first || FIRST_DROP,
      dropMiddle: v.middle || MIDDLE_DROP,
      decks: pickOption('decks', options.decks),
      turnTime: pickOption('turnTime', options.turnTime),
      openJoker: pickOption('openJoker', options.openJoker),
    };
    const s = {
      players: ids,
      options: opts,
      totals: Object.fromEntries(ids.map((p) => [p, 0])),
      left: {},
      out: {},
      knocked: [],
      history: [],
      dropPoints: {},
      winners: null,
      draw: false,
    };
    return startDeal(s, 1, rng, now);
  },

  view(state, playerId) {
    const s = state;
    const isSeat = s.seats.includes(playerId);
    const counts = {};
    for (const p of s.seats) counts[p] = s.status[p] === 'in' || s.phase !== 'play' ? (s.hands[p] || []).length : 0;
    const me = isSeat && s.hands[playerId] ? s.hands[playerId].slice() : null;
    return {
      phase: s.phase,
      players: s.players.slice(),
      seats: s.seats.slice(),
      deal: s.deal,
      deals: s.options.deals,
      variant: s.options.variant || 'points',
      pool: s.options.pool || 0,
      dropFirst: dropFirst(s),
      dropMiddle: dropMiddle(s),
      deckCount: s.deckCount || 1,
      out: { ...(s.out || {}) },
      knocked: (s.knocked || []).slice(),
      turnTime: s.options.turnTime,
      turn: s.turn,
      step: s.step,
      hand: me,
      // Only you know which card you just took from the discard pile (everyone saw it, though).
      mustKeep: s.turn === playerId && s.step === 'discard' ? s.picked : null,
      counts,
      status: { ...s.status },
      left: { ...s.left },
      discardTop: s.discard.length ? s.discard[s.discard.length - 1] : null,
      discardCount: s.discard.length,
      stockCount: s.stock.length,
      wildCard: s.wildCard,
      wildRank: s.wildRank,
      openBlocked: jokerBlocked(s),
      pickups: Object.fromEntries(Object.entries(s.pickups).map(([k, v]) => [k, v.slice()])),
      // Everyone saw every discard, so who threw what is public.
      discards: Object.fromEntries(Object.entries(s.discards).map(([k, v]) => [k, v.slice()])),
      hasDrawn: { ...s.hasDrawn },
      timeouts: { ...s.timeouts },
      lastAction: s.lastAction ? { ...s.lastAction } : null,
      totals: { ...s.totals },
      dealPoints: s.dealPoints ? { ...s.dealPoints } : null,
      dealWinner: s.dealWinner,
      declaredBy: s.declaredBy,
      declareValid: s.declareValid,
      // Hands are shown only once the deal is over (or a declaration was checked).
      reveal: s.reveal && (s.phase !== 'play' || s.declaredBy) ? clone(s.reveal) : null,
      history: clone(s.history),
      deadline: s.deadline,
      winners: s.winners ? s.winners.slice() : null,
      draw: s.draw,
    };
  },

  actors(state) {
    return state.phase === 'play' && state.turn ? [state.turn] : [];
  },

  validate(state, playerId, move) {
    const s = state;
    if (s.phase === 'over') return 'game-over';
    if (typeof playerId !== 'string' || !s.players.includes(playerId)) return 'not-a-player';
    if (s.phase !== 'play') return 'deal-over';
    if (s.left[playerId] || !s.seats.includes(playerId) || s.status[playerId] !== 'in') return 'out-of-deal';
    if (s.turn !== playerId) return 'not-your-turn';
    if (!move || typeof move !== 'object' || Array.isArray(move) || Object.getPrototypeOf(move) !== Object.prototype) return 'bad-move';
    const type = move.type;
    if (typeof type !== 'string' || !own(MOVE_KEYS, type)) return 'bad-move';
    const keys = Object.keys(move).sort();
    if (keys.join(',') !== MOVE_KEYS[type].join(',')) return 'bad-move';
    const hand = s.hands[playerId];
    if (type === 'draw') {
      if (s.step !== 'draw') return 'already-drew';
      if (move.from !== 'stock' && move.from !== 'discard') return 'bad-move';
      if (move.from === 'discard' && !s.discard.length) return 'discard-empty';
      if (move.from === 'discard' && jokerBlocked(s)) return 'open-joker';
      if (move.from === 'stock' && !s.stock.length && s.discard.length <= 1) return 'stock-empty';
      return null;
    }
    if (type === 'drop') {
      if (s.step !== 'draw') return 'drop-before-draw';
      return null;
    }
    if (s.step !== 'discard') return 'draw-first';
    if (type === 'discard') {
      if (!isCard(move.card)) return 'bad-card';
      if (!hand.includes(move.card)) return 'card-not-in-hand';
      if (s.picked && move.card === s.picked && hand.filter((c) => c === move.card).length < 2) return 'keep-picked-card';
      return null;
    }
    // declare
    const g = move.groups;
    if (!Array.isArray(g) || g.length < 1 || g.length > 13) return 'bad-groups';
    let n = 0;
    for (const grp of g) {
      if (!Array.isArray(grp) || grp.length < 1 || grp.length > 13) return 'bad-groups';
      for (const c of grp) if (!isCard(c)) return 'bad-groups';
      n += grp.length;
    }
    if (n !== 13) return 'bad-groups';
    if (!containsAll(hand, g.flat())) return 'card-not-in-hand';
    return null;
  },

  apply(state, playerId, move, { rng = () => 0, now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    const s = clone(state);
    s.timeouts[playerId] = 0; // only turns missed in a row count towards the automatic drop
    if (move.type === 'draw') { doDraw(s, playerId, move.from, rng); s.deadline = now + s.options.turnTime * 1000; return s; }
    if (move.type === 'discard') return doDiscard(s, playerId, move.card, now, rng, false);
    if (move.type === 'drop') return doDrop(s, playerId, now, false);
    return doDeclare(s, playerId, move.groups.map((x) => x.slice()), now);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    if (s.phase === 'between') {
      if (stayers(s).length < 2) return finish(s);
      return startDeal(s, s.deal + 1, rng, now);
    }
    const p = s.turn;
    s.timeouts[p] = (s.timeouts[p] || 0) + 1;
    if (s.timeouts[p] >= TIMEOUTS_TO_DROP) {
      if (s.step === 'discard') { s.discard.push(s.drawnCard); s.hands[p] = removeOne(s.hands[p], s.drawnCard); }
      return doDrop(s, p, now, true);
    }
    if (s.step === 'draw') {
      if (!s.stock.length && s.discard.length <= 1) return endDeal(s, null, now);
      doDraw(s, p, 'stock', rng);
    }
    return doDiscard(s, p, s.drawnCard, now, rng, true);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    return { winners: state.winners.slice(), draw: state.draw, scores: { ...state.totals } };
  },

  removePlayer(state, playerId, { now = 0 } = {}) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.left[playerId]) return state;
    const s = clone(state);
    s.left[playerId] = true;
    if (s.phase === 'play' && s.seats.includes(playerId) && s.status[playerId] === 'in') {
      if (s.turn === playerId && s.step === 'discard') {
        // Put the drawn card back on the discard pile so the deck stays whole.
        s.discard.push(s.drawnCard);
        s.hands[playerId] = removeOne(s.hands[playerId], s.drawnCard);
      }
      s.status[playerId] = 'left';
      s.lastAction = { by: playerId, type: 'left' };
      return afterOut(s, playerId, now);
    }
    if (s.phase === 'play' && s.seats.includes(playerId)) {
      // Already out of this deal (dropped): leaving now just keeps them out of the next deals.
      return s;
    }
    if (stayers(s).length < 2) return finish(s);
    return s;
  },
};

export default game;
