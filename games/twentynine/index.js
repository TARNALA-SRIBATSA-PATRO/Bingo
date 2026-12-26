// 29 (Twenty-nine): four players in two fixed partnerships (partners sit opposite), a 32-card pack,
// an auction for the right to choose a hidden trump suit, and eight tricks. Pure rules module (see
// games/README.md). view() shows a player only their own hand; the hidden trump is shown only to
// the bidder until it is revealed.
//
// Rules as implemented:
// - Pack: J 9 A 10 K Q 8 7 in each suit (32 cards). Rank in every suit, high to low: J 9 A 10 K Q 8 7.
//   Card points: J 3, 9 2, A 1, 10 1, others 0. 28 card points in all; there is no extra point for
//   the last trick, so bids run from 16 to 28.
// - Seats 0 and 2 are one team, seats 1 and 3 the other. The first dealer is drawn with the rng and
//   the deal moves one seat on every hand.
// - Deal: 4 cards each (starting after the dealer), the auction, the trump, then 4 more cards each.
// - Auction: starts with the player after the dealer and goes round the table. On your turn you
//   bid a number higher than the current bid (16 to 28) or pass; a pass is final for that hand.
//   The auction ends when three players have passed after a bid (or someone bids 28). If all four
//   pass, the cards are thrown in and the next dealer deals again (same hand number).
// - Trump: the highest bidder picks one of their four cards and lays it face down. Its suit is
//   trump. Only the bidder knows it. That card stays out of the bidder's playable hand (and does
//   not count for following suit) until trump is revealed; then it goes back into their hand.
//   If the bidder comes to the last trick with only that card left, it is revealed automatically.
// - Double (option, on by default): after the second deal, each opponent of the bidder in turn may
//   double; if one does, the bidder may redouble. Doubled hands count 2, redoubled 4.
// - Play: the player after the dealer leads the first trick; the winner of a trick leads the next.
//   You must follow suit if you can. If you cannot, you may play any card, or ask for the trump
//   to be revealed ("reveal" move): the bidder's card is turned up, trump is known to everyone,
//   and you must then play a trump on this trick if you have one (any card if you do not). Asking
//   is possible once per hand, only while trump is still hidden, and only when you cannot follow.
//   After the reveal nobody else is ever forced to trump.
// - Trick winner: a trick that ends while trump is hidden is won by the highest card of the suit
//   led (trump-suit cards played while hidden have no trump power). Once trump has been revealed
//   (including during the trick in which it is revealed) the highest trump wins, otherwise the
//   highest card of the suit led.
// - Pair (option, on by default): a player holding the K and Q of trump may show them on their
//   turn after trump is revealed, once their team has won a trick since the reveal. Shown by the
//   bidding team the target drops by 4, shown by the opponents it rises by 4, kept within 16..28.
// - Scoring (game points): the bidding team scores +1 when its card points reach the target, -1
//   when they do not (x2 doubled, x4 redoubled). The other team's score does not change.
//   The game ends when a team reaches +6 (it wins) or -6 (it loses), or after the hand limit
//   (higher game points win; equal is a draw).
// - Turn timer: when it runs out the player passes the bid (if the other three have all passed,
//   16 is bid instead so the deal is not thrown in forever), lays down the lowest card of their
//   longest suit as trump, declines to double, or plays their lowest legal card (never asks for
//   trump).
// - A player who leaves keeps the seat and it is played automatically in the same way. When both
//   players of a team have left, the game ends and the other team wins.
import { shuffle, removeOne } from '../cards/deck.js';

export const SUITS = ['S', 'H', 'C', 'D'];
export const RANKS = ['J', '9', 'A', '10', 'K', 'Q', '8', '7']; // high to low
const STRENGTH = { J: 7, 9: 6, A: 5, 10: 4, K: 3, Q: 2, 8: 1, 7: 0 };
const POINTS = { J: 3, 9: 2, A: 1, 10: 1 };
const SUIT_ORDER = { S: 0, H: 1, C: 2, D: 3 };
const CARD_RE = /^(J|9|A|10|K|Q|8|7)([SHCD])$/;

export const MIN_BID = 16;
export const MAX_BID = 28;
export const TOTAL_POINTS = 28;
export const WIN_AT = 6;
export const TRICK_MS = 1200;  // a finished trick stays on the table this long
export const HAND_MS = 6500;   // hand summary before the next deal

const OPTIONS = {
  hands: { values: [8, 12, 20], default: 12 },
  turnSeconds: { values: [15, 30], default: 30 },
  doubling: { values: [true, false], default: true },
  pair: { values: [true, false], default: true },
};

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const pickOpt = (options, key) => {
  const o = OPTIONS[key];
  const v = isObj(options) ? options[key] : undefined;
  return o.values.includes(v) ? v : o.default;
};

// ---- cards (exported for the bot, tests and the board) ----

export const isCard29 = c => typeof c === 'string' && CARD_RE.test(c);
export const rankOf = c => c.slice(0, -1);
export const suitOf = c => c.slice(-1);
export const strength = c => STRENGTH[rankOf(c)];
export const cardPoints = c => POINTS[rankOf(c)] || 0;
export const teamOf = seat => seat % 2;

export function makeDeck29() {
  const out = [];
  for (const s of SUITS) for (const r of RANKS) out.push(r + s);
  return out;
}

// Display order: by suit (black and red alternate), then J 9 A 10 K Q 8 7.
export function sort29(cards) {
  return cards.slice().sort((a, b) => SUIT_ORDER[suitOf(a)] - SUIT_ORDER[suitOf(b)] || strength(b) - strength(a));
}

// Cards in `hand` that may be played onto `trick` ([{ p, c }]). `mustTrump` is the trump suit when
// this player asked for the reveal on this trick, else null.
export function legalPlays(hand, trick, mustTrump = null) {
  if (!trick || trick.length === 0) return hand.slice();
  const led = suitOf(trick[0].c);
  const follow = hand.filter(c => suitOf(c) === led);
  if (follow.length) return follow;
  if (mustTrump) {
    const trumps = hand.filter(c => suitOf(c) === mustTrump);
    if (trumps.length) return trumps;
  }
  return hand.slice();
}

// Index in `trick` of the winning card. `trump` is the trump suit when it counts, else null.
export function trickWinnerIndex(trick, trump = null) {
  const led = suitOf(trick[0].c);
  let best = 0;
  for (let i = 1; i < trick.length; i++) {
    const a = trick[i].c;
    const b = trick[best].c;
    const sa = suitOf(a);
    const sb = suitOf(b);
    if (sa === sb) { if (strength(a) > strength(b)) best = i; }
    else if (trump && sa === trump) best = i;
    else if (sa === led && sb !== led && sb !== trump) best = i;
  }
  return best;
}

export const trickPoints = cards => cards.reduce((n, t) => n + cardPoints(typeof t === 'string' ? t : t.c), 0);

// ---- helpers on state ----

const seatAfter = (i, k = 1) => (i + k) % 4;
const idAt = (state, seat) => state.players[seat];
const seatOf = (state, id) => state.players.indexOf(id);
const clampTarget = n => Math.min(MAX_BID, Math.max(MIN_BID, n));

function lowestCard(cards) {
  return cards.slice().sort((a, b) => cardPoints(a) - cardPoints(b) || strength(a) - strength(b) || SUIT_ORDER[suitOf(a)] - SUIT_ORDER[suitOf(b)])[0];
}

// Lowest card of the longest suit (ties: more card points, then the stronger top card).
export function autoTrumpCard(hand) {
  const by = {};
  for (const c of hand) (by[suitOf(c)] = by[suitOf(c)] || []).push(c);
  const score = s => by[s].length * 100 + trickPoints(by[s]) * 10 + Math.max(...by[s].map(strength));
  const best = Object.keys(by).sort((a, b) => score(b) - score(a) || SUIT_ORDER[a] - SUIT_ORDER[b])[0];
  return by[best].slice().sort((a, b) => strength(a) - strength(b))[0];
}

function canReveal(state, seat) {
  if (state.phase !== 'play' || state.turn !== seat || state.revealed || !state.trumpCard || !state.trick.length) return false;
  const led = suitOf(state.trick[0].c);
  return !state.hands[idAt(state, seat)].some(c => suitOf(c) === led);
}

function pairBlock(state, seat) {
  if (!state.pairRule) return 'pair-off';
  if (state.phase !== 'play') return 'wrong-phase';
  if (state.turn !== seat) return 'not-your-turn';
  if (!state.revealed) return 'trump-hidden';
  if (state.pair) return 'pair-shown';
  const hand = state.hands[idAt(state, seat)];
  if (!hand.includes('K' + state.trumpSuit) || !hand.includes('Q' + state.trumpSuit)) return 'no-pair';
  const team = teamOf(seat);
  const won = state.tricks.slice(state.revealAt).some(t => teamOf(seatOf(state, t.winner)) === team);
  if (!won) return 'pair-need-trick';
  return null;
}

function mustTrumpFor(state, seat) {
  return state.mustTrump === idAt(state, seat) && state.revealed ? state.trumpSuit : null;
}

function myLegal(state, seat) {
  return legalPlays(state.hands[idAt(state, seat)], state.trick, mustTrumpFor(state, seat));
}

// ---- transitions ----

function startHand(state, dealer, rng, now, { newHand = true, notice = null } = {}) {
  const deck = shuffle(makeDeck29(), rng);
  const hands = {};
  const bids = {};
  for (let k = 0; k < 4; k++) {
    const id = idAt(state, seatAfter(dealer, 1 + k));
    hands[id] = sort29(deck.slice(k * 4, k * 4 + 4));
    bids[id] = null;
  }
  const first = seatAfter(dealer);
  return settle({
    ...state,
    handNo: newHand ? state.handNo + 1 : state.handNo,
    deal: state.deal + 1,
    dealRound: 1,
    dealer,
    phase: 'bid',
    hands,
    stock: deck.slice(16),
    bids,
    high: null,
    bidder: null,
    bid: null,
    target: null,
    trumpCard: null,
    trumpSuit: null,
    revealed: false,
    revealedBy: null,
    revealAt: null,
    mustTrump: null,
    mult: 1,
    doubledBy: null,
    dstage: null,
    leader: first,
    turn: first,
    trick: [],
    tricks: [],
    trickWinner: null,
    points: [0, 0],
    pair: null,
    notice,
    deadlineAt: now + state.turnMs,
  }, rng, now);
}

function bump(state, id, auto) {
  return auto ? { ...state.autoCount, [id]: (state.autoCount[id] || 0) + 1 } : state.autoCount;
}

function doBid(state, seat, n, auto, rng, now) {
  const id = idAt(state, seat);
  const bids = { ...state.bids, [id]: n === null ? 'pass' : n };
  const high = n === null ? state.high : { p: id, n };
  const s = { ...state, bids, high, autoCount: bump(state, id, auto), notice: null };
  const active = [0, 1, 2, 3].filter(k => bids[idAt(state, k)] !== 'pass');
  if (high && (active.length === 1 || high.n === MAX_BID)) {
    const b = seatOf(state, high.p);
    return { ...s, phase: 'trump', bidder: b, bid: high.n, target: high.n, turn: b, deadlineAt: now + state.turnMs };
  }
  if (!active.length) return startHand(s, seatAfter(state.dealer), rng, now, { newHand: false, notice: 'redeal' });
  let next = seatAfter(seat);
  while (bids[idAt(state, next)] === 'pass') next = seatAfter(next);
  return { ...s, turn: next, deadlineAt: now + state.turnMs };
}

function doTrump(state, seat, card, auto, rng, now) {
  const id = idAt(state, seat);
  const hands = { ...state.hands, [id]: removeOne(state.hands[id], card) };
  for (let k = 0; k < 4; k++) {
    const p = idAt(state, seatAfter(state.dealer, 1 + k));
    hands[p] = sort29([...hands[p], ...state.stock.slice(k * 4, k * 4 + 4)]);
  }
  const s = { ...state, hands, stock: [], dealRound: 2, trumpCard: card, trumpSuit: suitOf(card), autoCount: bump(state, id, auto) };
  if (state.doubling) return { ...s, phase: 'double', dstage: 'double', turn: seatAfter(seat), deadlineAt: now + state.turnMs };
  return startPlay(s, rng, now);
}

function startPlay(state, rng, now) {
  const first = seatAfter(state.dealer);
  return settle({ ...state, phase: 'play', dstage: null, leader: first, turn: first, trick: [], deadlineAt: now + state.turnMs }, rng, now);
}

function doDouble(state, seat, yes, auto, rng, now) {
  const id = idAt(state, seat);
  const s = { ...state, autoCount: bump(state, id, auto) };
  if (state.dstage === 'double') {
    if (yes) return { ...s, mult: 2, doubledBy: id, dstage: 'redouble', turn: state.bidder, deadlineAt: now + state.turnMs };
    if (seat === seatAfter(state.bidder)) return { ...s, turn: seatAfter(state.bidder, 3), deadlineAt: now + state.turnMs };
    return startPlay(s, rng, now);
  }
  return startPlay(yes ? { ...s, mult: 4 } : s, rng, now);
}

function doReveal(state, seat, by, now) {
  const b = idAt(state, state.bidder);
  const hands = { ...state.hands, [b]: sort29([...state.hands[b], state.trumpCard]) };
  return {
    ...state,
    hands,
    revealed: true,
    revealedBy: by,
    revealAt: state.tricks.length,
    mustTrump: by,
    deadlineAt: now + state.turnMs,
  };
}

function doPair(state, seat) {
  const team = teamOf(seat);
  const own = team === teamOf(state.bidder);
  const target = clampTarget(state.target + (own ? -4 : 4));
  return { ...state, pair: { p: idAt(state, seat), team, change: target - state.target }, target };
}

function doPlay(state, seat, card, auto, rng, now) {
  const id = idAt(state, seat);
  const hands = { ...state.hands, [id]: removeOne(state.hands[id], card) };
  const trick = [...state.trick, { p: id, c: card }];
  const autos = bump(state, id, auto);
  if (trick.length < 4) {
    return settle({ ...state, hands, trick, autoCount: autos, turn: seatAfter(seat), deadlineAt: now + state.turnMs }, rng, now);
  }
  const w = trick[trickWinnerIndex(trick, state.revealed ? state.trumpSuit : null)].p;
  return { ...state, hands, trick, autoCount: autos, phase: 'trick', turn: null, trickWinner: w, deadlineAt: now + TRICK_MS };
}

function collectTrick(state, rng, now) {
  const w = state.trickWinner;
  const wSeat = seatOf(state, w);
  const points = state.points.slice();
  points[teamOf(wSeat)] += trickPoints(state.trick);
  const tricks = [...state.tricks, { leader: state.trick[0].p, cards: state.trick, winner: w, trumps: state.revealed }];
  const base = { ...state, points, tricks, trick: [], trickWinner: null, mustTrump: null };
  if (tricks.length < 8) {
    return settle({ ...base, phase: 'play', leader: wSeat, turn: wSeat, deadlineAt: now + state.turnMs }, rng, now);
  }
  // Hand over: score it.
  const bt = teamOf(state.bidder);
  const made = points[bt] >= state.target;
  const delta = [0, 0];
  delta[bt] = (made ? 1 : -1) * state.mult;
  const teamScore = [state.teamScore[0] + delta[0], state.teamScore[1] + delta[1]];
  const history = [...state.history, {
    hand: state.handNo,
    bidder: idAt(state, state.bidder),
    bid: state.bid,
    target: state.target,
    trump: state.trumpSuit,
    mult: state.mult,
    points,
    made,
    delta,
    pair: state.pair ? { ...state.pair } : null,
  }];
  const decided = teamScore.some(x => x >= WIN_AT || x <= -WIN_AT) || state.handNo >= state.handsCap;
  if (decided) return { ...base, teamScore, history, phase: 'over', turn: null, deadlineAt: null };
  return { ...base, teamScore, history, phase: 'handEnd', turn: null, deadlineAt: now + HAND_MS };
}

// Automatic action for the seat to move (timeout or a player who left).
function autoAct(state, rng, now) {
  const seat = state.turn;
  const id = idAt(state, seat);
  const hand = state.hands[id];
  if (state.phase === 'bid') {
    const othersPassed = [0, 1, 2, 3].filter(k => k !== seat).every(k => state.bids[idAt(state, k)] === 'pass');
    return doBid(state, seat, !state.high && othersPassed ? MIN_BID : null, true, rng, now);
  }
  if (state.phase === 'trump') return doTrump(state, seat, autoTrumpCard(hand), true, rng, now);
  if (state.phase === 'double') return doDouble(state, seat, false, true, rng, now);
  if (state.phase === 'play') return doPlay(state, seat, lowestCard(myLegal(state, seat)), true, rng, now);
  return state;
}

// Before a turn starts: the bidder with nothing left but the face-down card turns it up; seats of
// players who left are played at once, so the table never waits on an empty seat.
function settle(state, rng, now) {
  let s = state;
  for (let guard = 0; guard < 80; guard++) {
    if (s.phase === 'play' && s.turn === s.bidder && !s.revealed && s.trumpCard && s.hands[idAt(s, s.bidder)].length === 0) {
      s = { ...doReveal(s, s.bidder, null, now), mustTrump: null };
    }
    if (!['bid', 'trump', 'double', 'play'].includes(s.phase) || s.turn === null) return s;
    if (!s.left.includes(idAt(s, s.turn))) return s;
    s = autoAct(s, rng, now);
  }
  return s;
}

function winnerTeam(state) {
  if (state.forcedTeam !== null && state.forcedTeam !== undefined) return state.forcedTeam;
  const [a, b] = state.teamScore;
  if (a >= WIN_AT || b <= -WIN_AT) return 0;
  if (b >= WIN_AT || a <= -WIN_AT) return 1;
  if (a === b) return null;
  return a > b ? 0 : 1;
}

function winnersOf(state) {
  const t = winnerTeam(state);
  if (t === null) return { winners: [], draw: true, winnerTeam: null };
  const team = state.players.filter((_, i) => teamOf(i) === t);
  const stay = team.filter(id => !state.left.includes(id));
  return { winners: stay.length ? stay : team, draw: false, winnerTeam: t };
}

const PHASES_WITH_TURN = ['bid', 'trump', 'double', 'play'];

const rules = {
  id: 'twentynine',
  minPlayers: 4,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options, rng, now }) {
    const ids = Array.isArray(players) ? players.slice(0, 4).map(String) : [];
    if (ids.length !== 4 || new Set(ids).size !== 4) throw new Error('twentynine needs four distinct players');
    const autoCount = {};
    for (const id of ids) autoCount[id] = 0;
    const base = {
      players: ids,
      handsCap: pickOpt(options, 'hands'),
      turnMs: pickOpt(options, 'turnSeconds') * 1000,
      doubling: pickOpt(options, 'doubling'),
      pairRule: pickOpt(options, 'pair'),
      teamScore: [0, 0],
      handNo: 0,
      deal: 0,
      autoCount,
      history: [],
      left: [],
      forcedTeam: null,
    };
    const dealer = Math.min(3, Math.floor(rng() * 4));
    return startHand(base, dealer, rng, now);
  },

  view(state, playerId) {
    const me = state.players.includes(playerId) ? playerId : null;
    const mySeat = me === null ? -1 : seatOf(state, me);
    const isBidder = mySeat >= 0 && state.bidder === mySeat;
    const known = state.revealed || isBidder;
    const handCounts = {};
    for (const id of state.players) handCounts[id] = state.hands[id].length;
    const myTurn = mySeat >= 0 && state.turn === mySeat && !state.left.includes(me);
    let legal = [];
    if (myTurn && state.phase === 'play') legal = myLegal(state, mySeat);
    else if (myTurn && state.phase === 'trump') legal = state.hands[me].slice();
    const scores = {};
    state.players.forEach((id, i) => { scores[id] = state.teamScore[teamOf(i)]; });
    return {
      players: [...state.players],
      teams: [[state.players[0], state.players[2]], [state.players[1], state.players[3]]],
      handsCap: state.handsCap,
      handNo: state.handNo,
      deal: state.deal,
      dealRound: state.dealRound,
      phase: state.phase,
      turnMs: state.turnMs,
      rules: { doubling: state.doubling, pair: state.pairRule },
      dealer: idAt(state, state.dealer),
      leader: state.leader === null ? null : idAt(state, state.leader),
      turn: state.turn === null ? null : idAt(state, state.turn),
      hand: me ? state.hands[me].slice() : null,
      handCounts,
      bids: { ...state.bids },
      high: state.high ? { ...state.high } : null,
      bidder: state.bidder === null ? null : idAt(state, state.bidder),
      bid: state.bid,
      target: state.target,
      mult: state.mult,
      doubledBy: state.doubledBy,
      dstage: state.dstage,
      trumpDown: !!state.trumpCard && !state.revealed,
      trumpSuit: known && state.trumpCard ? state.trumpSuit : null,
      trumpCard: known && state.trumpCard ? state.trumpCard : null,
      revealed: state.revealed,
      revealedBy: state.revealedBy,
      mustTrump: state.revealed ? state.mustTrump : null,
      trick: state.trick.map(t => ({ p: t.p, c: t.c })),
      trickWinner: state.trickWinner,
      tricks: state.tricks.map(t => ({ leader: t.leader, winner: t.winner, trumps: t.trumps, cards: t.cards.map(x => ({ p: x.p, c: x.c })) })),
      points: state.points.slice(),
      pair: state.pair ? { ...state.pair } : null,
      legal,
      canReveal: myTurn && canReveal(state, mySeat),
      canPair: myTurn && pairBlock(state, mySeat) === null,
      teamScores: state.teamScore.slice(),
      scores,
      history: state.history.map(h => ({ ...h, points: h.points.slice(), delta: h.delta.slice(), pair: h.pair ? { ...h.pair } : null })),
      left: [...state.left],
      notice: state.notice,
      deadline: state.phase === 'over' ? null : state.deadlineAt,
      ...(state.phase === 'over' ? winnersOf(state) : { winners: [], draw: false, winnerTeam: null }),
    };
  },

  actors(state) {
    if (!PHASES_WITH_TURN.includes(state.phase) || state.turn === null) return [];
    const id = idAt(state, state.turn);
    return state.left.includes(id) ? [] : [id];
  },

  // Error codes depend only on the mover's own hand and public facts, except for the bidder, who
  // knows the hidden trump card anyway. A card someone does not hold is always 'not-in-hand'.
  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.left.includes(playerId)) return 'player-left';
    if (!isObj(move) || typeof move.type !== 'string') return 'bad-move';
    const keys = Object.keys(move);
    const seat = seatOf(state, playerId);
    const mine = state.turn !== null && state.turn === seat;
    const shape = (...k) => keys.length === k.length + 1 && k.every(x => keys.includes(x));
    switch (move.type) {
      case 'bid': {
        if (!shape('n')) return 'bad-move';
        if (state.phase !== 'bid') return 'wrong-phase';
        if (!mine) return 'not-your-turn';
        if (!Number.isInteger(move.n)) return 'bad-bid';
        if (move.n > MAX_BID) return 'bid-too-high';
        if (move.n < MIN_BID || (state.high && move.n <= state.high.n)) return 'bid-too-low';
        return null;
      }
      case 'pass': {
        if (!shape()) return 'bad-move';
        if (state.phase !== 'bid') return 'wrong-phase';
        if (!mine) return 'not-your-turn';
        return null;
      }
      case 'trump': {
        if (!shape('card')) return 'bad-move';
        if (state.phase !== 'trump') return 'wrong-phase';
        if (!mine) return 'not-your-turn';
        if (!isCard29(move.card)) return 'bad-card';
        if (!state.hands[playerId].includes(move.card)) return 'not-in-hand';
        return null;
      }
      case 'double':
      case 'redouble': {
        if (!shape('yes')) return 'bad-move';
        if (state.phase !== 'double') return 'wrong-phase';
        if (!mine) return 'not-your-turn';
        if (typeof move.yes !== 'boolean') return 'bad-move';
        if (move.type !== state.dstage) return 'wrong-phase';
        return null;
      }
      case 'play': {
        if (!shape('card')) return 'bad-move';
        if (state.phase !== 'play') return 'wrong-phase';
        if (!mine) return 'not-your-turn';
        if (!isCard29(move.card)) return 'bad-card';
        const hand = state.hands[playerId];
        if (!hand.includes(move.card)) return seat === state.bidder && move.card === state.trumpCard && !state.revealed ? 'trump-card-hidden' : 'not-in-hand';
        if (!myLegal(state, seat).includes(move.card)) {
          const led = suitOf(state.trick[0].c);
          return hand.some(c => suitOf(c) === led) ? 'must-follow-suit' : 'must-play-trump';
        }
        return null;
      }
      case 'reveal': {
        if (!shape()) return 'bad-move';
        if (state.phase !== 'play') return 'wrong-phase';
        if (!mine) return 'not-your-turn';
        if (state.revealed) return 'already-revealed';
        if (!state.trick.length) return 'cannot-reveal-lead';
        if (!canReveal(state, seat)) return 'can-follow-suit';
        return null;
      }
      case 'pair': {
        if (!shape()) return 'bad-move';
        return pairBlock(state, seat);
      }
      default:
        return 'bad-move';
    }
  },

  apply(state, playerId, move, { rng, now }) {
    const seat = seatOf(state, playerId);
    switch (move.type) {
      case 'bid': return doBid(state, seat, move.n, false, rng, now);
      case 'pass': return doBid(state, seat, null, false, rng, now);
      case 'trump': return doTrump(state, seat, move.card, false, rng, now);
      case 'double': case 'redouble': return doDouble(state, seat, move.yes, false, rng, now);
      case 'reveal': return doReveal(state, seat, playerId, now);
      case 'pair': return doPair(state, seat);
      case 'play': return doPlay(state, seat, move.card, false, rng, now);
      default: return state;
    }
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadlineAt;
  },

  onDeadline(state, { rng, now }) {
    if (PHASES_WITH_TURN.includes(state.phase)) return settle(autoAct(state, rng, now), rng, now);
    if (state.phase === 'trick') return collectTrick(state, rng, now);
    if (state.phase === 'handEnd') return startHand(state, seatAfter(state.dealer), rng, now);
    return state;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const { winners, draw } = winnersOf(state);
    const scores = {};
    state.players.forEach((id, i) => { scores[id] = state.teamScore[teamOf(i)]; });
    return { winners, draw, scores };
  },

  // The seat stays (29 needs four hands) and is played automatically. When both players of a
  // team have left, the game ends and the other team wins.
  removePlayer(state, playerId, { rng, now }) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.left.includes(playerId)) return state;
    const left = [...state.left, playerId];
    for (const t of [0, 1]) {
      const gone = state.players.filter((id, i) => teamOf(i) === t).every(id => left.includes(id));
      if (gone) return { ...state, left, phase: 'over', turn: null, trick: [], trickWinner: null, deadlineAt: null, forcedTeam: 1 - t };
    }
    return settle({ ...state, left }, rng, now);
  },

  // The bidder must not name the hidden trump suit in chat before it is revealed.
  chatSecrets(state, playerId) {
    if (state.revealed || !state.trumpCard || state.bidder === null || idAt(state, state.bidder) !== playerId) return [];
    return SUIT_WORDS[state.trumpSuit] || [];
  },
};

const SUIT_WORDS = {
  S: ['spade', 'हुकुम'],
  H: ['heart', 'पान'],
  C: ['club', 'चिड़ी'],
  D: ['diamond', 'ईंट'],
};

export default rules;
