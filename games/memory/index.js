// Memory Match rules module. Pure, dependency-free, deterministic given rng and now.
// State is plain JSON. See games/README.md for the contract.
//
// 2 to 4 players flip two cards per turn. A matching pair stays up, scores a point for the
// flipper and they go again. A mismatch is shown to everybody for REVEAL_MS, then both cards are
// turned back and the turn passes. A turn that runs out of time passes the turn with no card
// flipped for the player (a face-up first card turns back), so an idle seat can never score by
// luck. The deck order lives in state.deck and never leaves the
// module: view() only ever shows faces of matched cards and of the (at most two) flipped ones.

// Mismatch hold, counted from the second flip. The board's flip takes about 560 ms, so this leaves
// about one second with both faces fully readable for every seat (common apps hold 1 to 1.5 s).
export const REVEAL_MS = 1600;
export const SYMBOLS = 18; // face ids 0..17, drawn by the client board

const OPTIONS = {
  grid: { values: [16, 20, 36], default: 20 }, // number of cards: 4x4, 4x5, 6x6
  turnTime: { values: [10, 15, 20], default: 15 },
};

export function gridShape(cards) {
  if (cards === 16) return { cols: 4, rows: 4 };
  if (cards === 36) return { cols: 6, rows: 6 };
  return { cols: 4, rows: 5 };
}

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  const n = Number(raw);
  if (!o.values.includes(n)) throw new Error(`bad-option-${name}`);
  return n;
}

const clone = (s) => JSON.parse(JSON.stringify(s));
const unit = (rng) => Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(unit(rng) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function nextActive(state, from) {
  const n = state.players.length;
  let i = state.players.indexOf(from);
  for (let k = 0; k < n; k++) {
    i = (i + 1) % n;
    if (state.active.includes(state.players[i])) return state.players[i];
  }
  return from;
}

function finish(state) {
  state.phase = 'over';
  state.turn = null;
  state.deadline = null;
  state.flipped = [];
  const top = Math.max(...state.players.map((p) => state.scores[p]));
  const winners = state.players.filter((p) => state.scores[p] === top);
  if (winners.length === 1) { state.winner = winners[0]; state.draw = false; }
  else { state.winner = null; state.draw = true; }
  return state;
}

// Flip one card (already validated) and resolve the pair if it was the second.
function flip(state, playerId, index, now, auto) {
  state.flipped.push(index);
  state.lastMove = { index, by: playerId, auto: !!auto };
  state.moves += 1;
  if (state.flipped.length < 2) {
    state.deadline = now + state.options.turnTime * 1000;
    return state;
  }
  const [a, b] = state.flipped;
  if (state.deck[a] === state.deck[b]) {
    state.owners[a] = playerId;
    state.owners[b] = playerId;
    state.scores[playerId] += 1;
    state.flipped = [];
    state.pairsLeft -= 1;
    if (state.pairsLeft <= 0) return finish(state);
    state.deadline = now + state.options.turnTime * 1000; // same player goes again
    return state;
  }
  state.phase = 'reveal';
  state.deadline = now + REVEAL_MS;
  return state;
}

function hiddenIndexes(state) {
  const out = [];
  for (let i = 0; i < state.deck.length; i++) {
    if (state.owners[i] === null && !state.flipped.includes(i)) out.push(i);
  }
  return out;
}

const game = {
  id: 'memory',
  minPlayers: 2,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options = {}, rng = Math.random, now = 0 }) {
    if (!Array.isArray(players) || players.length < 2 || players.length > 4) throw new Error('bad-players');
    const ids = players.map(String);
    if (new Set(ids).size !== ids.length) throw new Error('bad-players');
    const opts = { grid: pickOption('grid', options.grid), turnTime: pickOption('turnTime', options.turnTime) };
    const pairs = opts.grid / 2;
    const faces = shuffle(Array.from({ length: SYMBOLS }, (_, i) => i), rng).slice(0, pairs);
    const deck = shuffle([...faces, ...faces], rng);
    const { cols, rows } = gridShape(opts.grid);
    const scores = {};
    for (const p of ids) scores[p] = 0;
    return {
      players: ids,
      active: ids.slice(),
      options: opts,
      cols,
      rows,
      deck,
      owners: Array(deck.length).fill(null),
      flipped: [],
      pairsLeft: pairs,
      deckId: Math.floor(unit(rng) * 1e9),
      scores,
      turn: ids[0],
      phase: 'play',
      deadline: now + opts.turnTime * 1000,
      lastMove: null,
      moves: 0,
      timeouts: Object.fromEntries(ids.map((p) => [p, 0])),
      winner: null,
      draw: false,
      left: null,
    };
  },

  view(state) {
    // Same view for every seat and for spectators. Faces only for matched and flipped cards.
    const shown = (i) => state.owners[i] !== null || state.flipped.includes(i);
    return {
      phase: state.phase,
      players: state.players.slice(),
      active: state.active.slice(),
      cols: state.cols,
      rows: state.rows,
      cards: state.deck.map((f, i) => (shown(i) ? f : null)),
      owners: state.owners.slice(),
      flipped: state.flipped.slice(),
      pairs: state.deck.length / 2,
      pairsLeft: state.pairsLeft,
      deckId: state.deckId,
      turn: state.turn,
      turnTime: state.options.turnTime,
      scores: { ...state.scores },
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      deadline: state.deadline,
      winner: state.winner,
      draw: state.draw,
      left: state.left,
    };
  },

  actors(state) {
    return state.phase === 'play' && state.turn ? [state.turn] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (!state.active.includes(playerId)) return 'not-a-player';
    if (state.phase !== 'play') return 'wait-reveal';
    if (state.turn !== playerId) return 'not-your-turn';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const keys = Object.keys(move);
    if (keys.length !== 2 || !keys.includes('type') || !keys.includes('index')) return 'bad-move';
    if (move.type !== 'flip') return 'bad-move';
    const { index } = move;
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= state.deck.length) return 'bad-card';
    if (state.owners[index] !== null) return 'card-matched';
    if (state.flipped.includes(index)) return 'card-up';
    return null;
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    return flip(clone(state), playerId, move.index, now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    if (s.phase === 'reveal') {
      s.flipped = [];
      s.turn = nextActive(s, s.turn);
      s.phase = 'play';
      s.deadline = now + s.options.turnTime * 1000;
      return s;
    }
    // Turn timeout: the turn passes. A face-up first card turns back down; nothing is flipped
    // for the idle player, so a timeout can never score.
    const who = s.turn;
    s.timeouts[who] += 1;
    s.flipped = [];
    s.lastMove = { index: null, by: who, auto: true };
    s.turn = nextActive(s, who);
    s.deadline = now + s.options.turnTime * 1000;
    return s;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    return {
      winners: state.winner ? [state.winner] : [],
      draw: state.draw,
      scores: { ...state.scores },
    };
  },

  removePlayer(state, playerId, { now = 0 } = {}) {
    if (state.phase === 'over' || !state.active.includes(playerId)) return state;
    const s = clone(state);
    s.active = s.active.filter((p) => p !== playerId);
    s.left = playerId;
    if (s.active.length <= 1) {
      s.phase = 'over';
      s.turn = null;
      s.deadline = null;
      s.flipped = [];
      s.winner = s.active[0] || null;
      s.draw = !s.winner;
      return s;
    }
    if (s.turn === playerId) {
      if (s.phase === 'play') {
        // Their half-played turn is dropped; the face-up card goes back down.
        s.flipped = [];
        s.turn = nextActive(s, playerId);
        s.deadline = now + s.options.turnTime * 1000;
      }
      // In 'reveal' the pending deadline passes the turn on from the departed seat.
    }
    return s;
  },
};

export default game;
