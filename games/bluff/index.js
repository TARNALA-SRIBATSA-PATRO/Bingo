// Bluff rules module. Pure, dependency-free, deterministic given rng and now. State is plain JSON.
// See games/README.md for the contract.
//
// The whole deck (one, or two with the `decks` option) is dealt out. A round starts when a player
// places 1 to 4 cards face down on the centre pile and claims a rank ("three 7s"). Going round the
// table, each player then either plays 1 to 4 cards face down claiming that same rank, or passes.
//
// Flow (phases):
//   turn    the player on turn plays or passes (the round's first play cannot pass).
//   call    after every play, every other player may call bluff or let it go. The window closes
//           at the first call (the first call the server receives wins), when everyone has let it
//           go, or when callTime runs out (no call). Several players are actors at once.
//   reveal  a call was made: the played cards are shown. If any card is not the claimed rank, the
//           player who played them takes the whole pile; otherwise the caller takes it. The winner
//           of the challenge (whoever was right) starts the next round with any rank.
//   over    someone won.
// If the turn comes back round to the last player who played with nobody else playing (everyone
// passed), the pile is set aside out of play and that player starts a new round with any rank.
// A player whose last cards survive their call window (nobody called, or the call was wrong) wins.
// The rest are ranked by the cards they still hold: score = cards the other players still hold.
//
// Timeouts: a turn auto-passes when it can, otherwise one card is played honestly (the lowest
// rank in hand, claimed as itself). A call window that runs out closes as "no call".
// A player who leaves: their hand leaves play; the game goes on; the last one standing wins.
// Safety cap: after MAX_PLAYS plays the player with the fewest cards wins (seat order breaks ties).
//
// Hidden information: the claimed rank and count of every play are public; the real cards stay in
// state.pile and are never put in a view until a call reveals them. Each play publishes a
// commitment, sha256(salt + '|' + cards joined by ','), with a salt from rng; the reveal shows the
// cards and the salt so any client can check that the cards shown are the cards played.
// chatSecrets returns []: nothing the server knows is a secret word another player could leak in
// chat. Players may say anything about their own cards (that is bluffing), and nobody but the
// server knows the real cards of anyone else.

import { RANKS, makeDeck, shuffle, rankOf, isCard, containsAll, removeOne } from '../cards/deck.js';

export const REVEAL_MS = 4200;
export const MAX_PLAYS = 600;
export const MAX_PER_PLAY = 4;
const LOG_KEEP = 14;

const OPTIONS = {
  turnTime: { values: [20, 30, 45], default: 30 },
  callTime: { values: [5, 8, 12], default: 8 },
  decks: { values: [1, 2], default: 1 },
};

export { RANKS };
const clone = (s) => JSON.parse(JSON.stringify(s));
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  const n = Number(raw);
  if (!o.values.includes(n)) throw new Error(`bad-option-${name}`);
  return n;
}

// ---- SHA-256 (pure JS, ASCII input; card ids and hex salts only) --------------------------------
const K256 = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
export function sha256(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) bytes.push(str.charCodeAt(i) & 0xff);
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (bitLen >>> (i * 8)) & 0xff);
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < bytes.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = (bytes[off + i * 4] << 24) | (bytes[off + i * 4 + 1] << 16) | (bytes[off + i * 4 + 2] << 8) | bytes[off + i * 4 + 3];
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K256[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
    h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
  }
  return h.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

// The commitment published with a play; anyone can recompute it from a reveal.
export const commitment = (salt, cards) => sha256(`${salt}|${cards.join(',')}`);
export function verifyReveal(reveal) {
  return !!(reveal && typeof reveal.salt === 'string' && Array.isArray(reveal.cards) && commitment(reveal.salt, reveal.cards) === reveal.commit);
}

function makeSalt(rng) {
  let s = '';
  for (let i = 0; i < 4; i++) s += Math.min(0xffff, Math.floor(rng() * 0x10000)).toString(16).padStart(4, '0');
  return s;
}

// ---- helpers ------------------------------------------------------------------------------------
const RANK_INDEX = Object.fromEntries(RANKS.map((r, i) => [r, i]));
export const sortByRank = (cards) => cards.slice().sort((a, b) => RANK_INDEX[rankOf(a)] - RANK_INDEX[rankOf(b)] || (a < b ? -1 : a > b ? 1 : 0));

function nextOf(state, from) {
  const ps = state.players;
  const i = ps.indexOf(from);
  return ps[(i + 1) % ps.length];
}

function pileCards(state) {
  const out = [];
  for (const p of state.pile) for (const c of p.cards) out.push(c);
  return out;
}

function pushLog(state, entry) {
  state.log.push(entry);
  if (state.log.length > LOG_KEEP) state.log = state.log.slice(-LOG_KEEP);
}

function startTurn(state, id, now) {
  state.phase = 'turn';
  state.turn = id;
  state.deadline = now + state.options.turnTime * 1000;
}

// A new round: empty pile, any rank, `id` must play.
function newRound(state, id, now) {
  state.rank = null;
  state.starter = id;
  state.lastPlayer = null;
  state.roundNo += 1;
  state.claims = [];
  startTurn(state, id, now);
}

function setAside(state) {
  const cards = pileCards(state);
  state.aside = state.aside.concat(cards);
  state.pile = [];
  return cards.length;
}

function finish(state, winner, reason) {
  state.phase = 'over';
  state.turn = null;
  state.deadline = null;
  state.pending = null;
  state.callers = [];
  state.winner = winner;
  state.endReason = reason;
  return state;
}

function fewestCards(state) {
  let best = state.players[0];
  for (const p of state.players) if (state.hands[p].length < state.hands[best].length) best = p;
  return best;
}

function doPlay(state, pid, cards, rank, rng, now, auto) {
  let hand = state.hands[pid];
  for (const c of cards) hand = removeOne(hand, c);
  state.hands[pid] = hand;
  const newR = state.rank === null;
  if (newR) { state.rank = rank; state.starter = pid; }
  const salt = makeSalt(rng);
  state.playId += 1;
  state.plays += 1;
  state.moves += 1;
  const entry = { id: state.playId, by: pid, rank: state.rank, cards: cards.slice(), salt, commit: commitment(salt, cards) };
  state.pile.push(entry);
  state.claims.push({ id: entry.id, by: pid, count: cards.length });
  state.lastPlayer = pid;
  state.pending = { id: entry.id, by: pid, rank: state.rank, count: cards.length, commit: entry.commit };
  state.callers = state.players.filter((p) => p !== pid);
  state.declined = [];
  state.phase = 'call';
  state.turn = null;
  state.deadline = now + state.options.callTime * 1000;
  state.lastMove = { type: 'play', by: pid, count: cards.length, rank: state.rank, id: entry.id, opens: newR, auto: !!auto, seq: state.moves };
  pushLog(state, { type: 'play', by: pid, count: cards.length, rank: state.rank, id: entry.id });
  if (state.plays >= MAX_PLAYS) return finish(state, fewestCards(state), 'cap');
  return state;
}

// The call window closed with nobody calling.
function closeNoCall(state, now) {
  const by = state.pending.by;
  state.pending = null;
  state.callers = [];
  state.declined = [];
  state.moves += 1;
  state.lastMove = { type: 'nocall', by, seq: state.moves };
  if (state.hands[by] && state.hands[by].length === 0) return finish(state, by, 'out');
  startTurn(state, nextOf(state, by), now);
  return state;
}

function doCall(state, caller, now) {
  const play = state.pile[state.pile.length - 1];
  const bluff = play.cards.some((c) => rankOf(c) !== play.rank);
  const taker = bluff ? play.by : caller;
  const all = pileCards(state);
  state.hands[taker] = state.hands[taker].concat(all);
  state.pile = [];
  state.moves += 1;
  state.reveal = {
    id: play.id, by: play.by, caller, rank: play.rank, count: play.cards.length,
    cards: play.cards.slice(), salt: play.salt, commit: play.commit, bluff, taker, took: all.length,
  };
  state.pending = null;
  state.callers = [];
  state.declined = [];
  state.rank = null;
  state.claims = [];
  state.next = bluff ? caller : play.by; // whoever was right starts the next round
  state.lastMove = { type: 'call', by: caller, target: play.by, bluff, taker, took: all.length, id: play.id, seq: state.moves };
  pushLog(state, { type: 'call', by: caller, target: play.by, rank: play.rank, cards: play.cards.slice(), bluff, taker, took: all.length, id: play.id });
  if (!bluff && state.hands[play.by].length === 0) return finish(state, play.by, 'out');
  state.phase = 'reveal';
  state.turn = null;
  state.deadline = now + REVEAL_MS;
  return state;
}

function doPass(state, pid, now, auto) {
  state.moves += 1;
  const nxt = nextOf(state, pid);
  let aside = 0;
  if (nxt === state.lastPlayer) {
    aside = setAside(state);
    pushLog(state, { type: 'pass', by: pid });
    pushLog(state, { type: 'aside', by: nxt, count: aside });
    state.lastMove = { type: 'pass', by: pid, aside, starts: nxt, auto: !!auto, seq: state.moves };
    newRound(state, nxt, now);
    return state;
  }
  pushLog(state, { type: 'pass', by: pid });
  state.lastMove = { type: 'pass', by: pid, aside: 0, auto: !!auto, seq: state.moves };
  startTurn(state, nxt, now);
  return state;
}

const okKeys = (move, allowed) => Object.keys(move).every((k) => allowed.includes(k));

const game = {
  id: 'bluff',
  minPlayers: 3,
  maxPlayers: 6,
  options: OPTIONS,

  setup({ players, options = {}, rng = Math.random, now = 0 }) {
    if (!Array.isArray(players) || players.length < 3 || players.length > 6) throw new Error('bad-players');
    const ids = players.map(String);
    if (new Set(ids).size !== ids.length) throw new Error('bad-players');
    const opts = {};
    for (const k of Object.keys(OPTIONS)) opts[k] = pickOption(k, options && options[k]);
    const deck = shuffle(makeDeck({ decks: opts.decks }), rng);
    const first = Math.min(ids.length - 1, Math.floor(rng() * ids.length));
    const hands = Object.fromEntries(ids.map((p) => [p, []]));
    // Dealt one at a time from the first player round the table, so the first players may hold one more.
    deck.forEach((c, i) => hands[ids[(first + i) % ids.length]].push(c));
    const state = {
      players: ids,
      options: opts,
      hands,
      pile: [],
      aside: [],
      rank: null,
      starter: null,
      lastPlayer: null,
      claims: [],
      pending: null,
      callers: [],
      declined: [],
      reveal: null,
      next: null,
      phase: 'turn',
      turn: null,
      deadline: null,
      roundNo: 0,
      playId: 0,
      plays: 0,
      moves: 0,
      lastMove: null,
      log: [],
      winner: null,
      endReason: null,
      left: [],
      timeouts: Object.fromEntries(ids.map((p) => [p, 0])),
      total: deck.length,
    };
    newRound(state, ids[first], now);
    return state;
  },

  view(state, playerId) {
    const me = state.players.includes(playerId) ? playerId : null;
    const counts = {};
    for (const p of state.players) counts[p] = state.hands[p].length;
    const held = Object.values(counts).reduce((a, b) => a + b, 0);
    const scores = {};
    for (const p of state.players) scores[p] = held - counts[p];
    const myTurn = !!(me && state.phase === 'turn' && state.turn === me);
    const canCall = !!(me && state.phase === 'call' && state.callers.includes(me) && !state.declined.includes(me));
    // My own cards in the pile this round (I know what I put down; nobody else learns it).
    const myPile = [];
    if (me) for (const p of state.pile) if (p.by === me) for (const c of p.cards) myPile.push(c);
    const lastMine = me && state.pending && state.pending.by === me ? state.pile[state.pile.length - 1].cards.slice() : null;
    const showReveal = (state.phase === 'reveal' || state.phase === 'over') && state.reveal;
    return {
      phase: state.phase,
      players: state.players.slice(),
      turn: state.turn,
      rank: state.rank,
      starter: state.starter,
      lastPlayer: state.lastPlayer,
      roundNo: state.roundNo,
      counts,
      pileCount: state.pile.reduce((a, p) => a + p.cards.length, 0),
      pilePlays: state.pile.length,
      asideCount: state.aside.length,
      total: state.total,
      claims: state.claims.map((c) => ({ ...c })),
      pending: state.pending ? { ...state.pending } : null,
      callers: state.callers.filter((p) => !state.declined.includes(p)),
      declined: state.declined.slice(),
      hand: me ? state.hands[me].slice() : null,
      myPile,
      lastMine,
      canPlay: myTurn,
      canPass: myTurn && state.rank !== null,
      canCall,
      reveal: showReveal ? { ...state.reveal, cards: state.reveal.cards.slice() } : null,
      next: state.phase === 'reveal' ? state.next : null,
      options: { ...state.options },
      turnTime: state.options.turnTime,
      callTime: state.options.callTime,
      deadline: state.deadline,
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      log: state.log.map((e) => ({ ...e, ...(e.cards ? { cards: e.cards.slice() } : {}) })),
      moves: state.moves,
      scores,
      winner: state.winner,
      endReason: state.endReason,
      left: state.left.slice(),
      // At the end nothing is secret any more except the pile and the set-aside cards: show the hands left.
      hands: state.phase === 'over' ? clone(state.hands) : null,
    };
  },

  actors(state) {
    if (state.phase === 'turn' && state.turn) return [state.turn];
    if (state.phase === 'call') return state.callers.filter((p) => !state.declined.includes(p));
    return [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (typeof playerId !== 'string' || !state.players.includes(playerId)) return 'not-a-player';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const type = move.type;
    if (type === 'call' || type === 'accept') {
      if (!okKeys(move, ['type', 'play'])) return 'bad-move';
      if (!Number.isInteger(move.play)) return 'bad-move';
      if (state.phase !== 'call' || !state.pending) return 'no-play-to-call';
      if (move.play !== state.pending.id) return 'stale-play';
      if (state.pending.by === playerId) return 'own-play';
      if (!state.callers.includes(playerId)) return 'not-a-caller';
      if (state.declined.includes(playerId)) return 'already-let-go';
      return null;
    }
    if (type !== 'play' && type !== 'pass') return 'bad-move';
    if (state.phase === 'call') return 'wait-for-calls';
    if (state.phase !== 'turn') return 'round-over';
    if (state.turn !== playerId) return 'not-your-turn';
    if (type === 'pass') {
      if (!okKeys(move, ['type'])) return 'bad-move';
      if (state.rank === null) return 'must-play';
      return null;
    }
    if (!okKeys(move, ['type', 'cards', 'rank'])) return 'bad-move';
    const cards = move.cards;
    if (!Array.isArray(cards)) return 'bad-move';
    if (cards.length < 1 || cards.length > MAX_PER_PLAY) return 'bad-count';
    for (const c of cards) if (!isCard(c) || c === 'JK') return 'bad-card';
    if (!containsAll(state.hands[playerId], cards)) return 'not-in-hand';
    if (state.rank === null) {
      if (!has(move, 'rank')) return 'need-rank';
      if (typeof move.rank !== 'string' || !RANKS.includes(move.rank)) return 'bad-rank';
    } else if (has(move, 'rank') && move.rank !== state.rank) return 'wrong-rank';
    return null;
  },

  apply(state, playerId, move, { rng = Math.random, now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    const s = clone(state);
    s.timeouts[playerId] = 0;
    if (move.type === 'play') return doPlay(s, playerId, move.cards.slice(), s.rank === null ? move.rank : s.rank, rng, now, false);
    if (move.type === 'pass') return doPass(s, playerId, now, false);
    if (move.type === 'call') return doCall(s, playerId, now);
    // accept: let it go
    s.declined.push(playerId);
    if (s.callers.every((p) => s.declined.includes(p))) return closeNoCall(s, now);
    return s;
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  onDeadline(state, { rng = Math.random, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    if (s.phase === 'reveal') {
      const who = s.players.includes(s.next) ? s.next : s.players[0];
      s.reveal = null;
      s.next = null;
      newRound(s, who, now);
      return s;
    }
    if (s.phase === 'call') return closeNoCall(s, now);
    const pid = s.turn;
    s.timeouts[pid] = (s.timeouts[pid] || 0) + 1;
    if (s.rank !== null) return doPass(s, pid, now, true);
    // Opening a round: play the lowest card honestly.
    const card = sortByRank(s.hands[pid])[0];
    return doPlay(s, pid, [card], rankOf(card), rng, now, true);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const v = game.view(state, null);
    const scores = { ...v.scores };
    return { winners: state.winner ? [state.winner] : [], draw: !state.winner, scores };
  },

  chatSecrets() {
    return [];
  },

  removePlayer(state, playerId, { now = 0 } = {}) {
    if (state.phase === 'over' || !state.players.includes(playerId)) return state;
    const s = clone(state);
    s.left.push(playerId);
    const after = nextOf(s, playerId);
    // Their hand leaves play (out with the set-aside cards).
    s.aside = s.aside.concat(s.hands[playerId]);
    delete s.hands[playerId];
    delete s.timeouts[playerId];
    s.players = s.players.filter((p) => p !== playerId);
    s.moves += 1;
    s.lastMove = { type: 'left', by: playerId, seq: s.moves };
    if (s.players.length < 2) return finish(s, s.players[0] || null, 'left');

    if (s.phase === 'reveal') {
      if (s.next === playerId) s.next = after;
      return s;
    }
    if (s.phase === 'call') {
      if (s.pending.by === playerId) {
        // Their play stays in the pile; the round ends there and the next player starts a new one.
        setAside(s);
        s.pending = null;
        s.callers = [];
        s.declined = [];
        newRound(s, after, now);
        return s;
      }
      s.callers = s.callers.filter((p) => p !== playerId);
      s.declined = s.declined.filter((p) => p !== playerId);
      if (s.callers.every((p) => s.declined.includes(p))) return closeNoCall(s, now);
      return s;
    }
    // turn phase
    if (s.lastPlayer === playerId) {
      // Nobody can bring the turn back to them: the pile goes out and a new round starts.
      setAside(s);
      newRound(s, s.turn === playerId ? after : s.turn, now);
      return s;
    }
    if (s.turn === playerId) {
      if (s.rank === null) { newRound(s, after, now); return s; }
      if (after === s.lastPlayer) {
        setAside(s);
        newRound(s, after, now);
        return s;
      }
      startTurn(s, after, now);
    }
    return s;
  },
};

export default game;
