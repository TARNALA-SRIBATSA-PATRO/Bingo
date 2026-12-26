// Mancala (Kalah rules) rules module. Pure, dependency-free, deterministic given rng and now.
// Board: 14 slots. 0..5 = first player's pits (left to right), 6 = first player's store,
// 7..12 = second player's pits, 13 = second player's store. Sowing runs 0,1,..,13,0 (counter-clockwise)
// and skips the opponent's store. The pit opposite slot i (for a pit) is 12 - i.
// A move is { type: 'sow', pit: 0..5 }, the pit counted from the mover's own side.

const OPTIONS = {
  seeds: { values: [3, 4, 5], default: 4 },
  turnTime: { values: [15, 30], default: 15 },
};

const clone = (s) => JSON.parse(JSON.stringify(s));
export const storeOf = (side) => (side === 0 ? 6 : 13);

export function initialPits(seeds) {
  const p = Array(14).fill(seeds);
  p[6] = 0; p[13] = 0;
  return p;
}

// Sow `pit` (0..5, relative) for `side` (0|1), mutating the 14-slot array `p`.
// Returns { last, path, extra, capture } where capture is { at, opp, amount } or null.
export function sowInPlace(p, side, pit) {
  const start = side * 7 + pit;
  const skip = side === 0 ? 13 : 6;
  const store = storeOf(side);
  let n = p[start];
  p[start] = 0;
  const path = [];
  let i = start;
  while (n > 0) {
    i = (i + 1) % 14;
    if (i === skip) continue;
    p[i] += 1;
    n -= 1;
    path.push(i);
  }
  const last = i;
  const extra = last === store;
  let capture = null;
  if (last >= side * 7 && last <= side * 7 + 5 && p[last] === 1 && p[12 - last] > 0) {
    const opp = 12 - last;
    const amount = p[opp] + 1;
    p[store] += amount;
    p[last] = 0;
    p[opp] = 0;
    capture = { at: last, opp, amount };
  }
  return { last, path, extra, capture };
}

export const sideSeeds = (p, side) => {
  let t = 0;
  for (let i = side * 7; i < side * 7 + 6; i++) t += p[i];
  return t;
};

export function legalPits(pits, side) {
  const out = [];
  for (let k = 0; k < 6; k++) if (pits[side * 7 + k] > 0) out.push(k);
  return out;
}

// If a side is empty, the other side's remaining seeds go to its owner. Returns [a, b] swept or null.
export function sweepIfDone(p) {
  const a = sideSeeds(p, 0), b = sideSeeds(p, 1);
  if (a !== 0 && b !== 0) return null;
  for (let i = 0; i < 6; i++) { p[i] = 0; p[7 + i] = 0; }
  p[6] += a; p[13] += b;
  return [a, b];
}

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  const n = Number(raw);
  if (!o.values.includes(n)) throw new Error(`bad-option-${name}`);
  return n;
}

function finish(state) {
  const [a, b] = state.players;
  state.phase = 'over';
  state.turn = null;
  state.deadline = null;
  const sa = state.pits[6], sb = state.pits[13];
  if (sa === sb) { state.winner = null; state.draw = true; }
  else { state.winner = sa > sb ? a : b; state.draw = false; }
  return state;
}

// Play a validated move on a cloned state.
function play(state, playerId, pit, now, auto) {
  const side = state.players.indexOf(playerId);
  const r = sowInPlace(state.pits, side, pit);
  state.moves += 1;
  const swept = sweepIfDone(state.pits);
  state.lastMove = {
    by: playerId, side, pit, from: side * 7 + pit, path: r.path, extra: r.extra && !swept,
    capture: r.capture, swept, auto: !!auto,
  };
  if (swept) return finish(state);
  if (!r.extra) state.turn = state.players[1 - side];
  state.deadline = now + state.options.turnTime * 1000;
  return state;
}

const game = {
  id: 'mancala',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options = {}, now = 0 }) {
    if (!Array.isArray(players) || players.length !== 2) throw new Error('bad-players');
    const [p0, p1] = players.map(String);
    if (p0 === p1) throw new Error('bad-players');
    const opts = { seeds: pickOption('seeds', options.seeds), turnTime: pickOption('turnTime', options.turnTime) };
    return {
      players: [p0, p1],
      options: opts,
      pits: initialPits(opts.seeds),
      turn: p0,
      phase: 'play',
      deadline: now + opts.turnTime * 1000,
      lastMove: null,
      moves: 0,
      timeouts: { [p0]: 0, [p1]: 0 },
      winner: null,
      draw: false,
      left: null,
    };
  },

  view(state) {
    // Nothing is hidden in mancala.
    return {
      phase: state.phase,
      players: state.players.slice(),
      pits: state.pits.slice(),
      turn: state.turn,
      seeds: state.options.seeds,
      turnTime: state.options.turnTime,
      scores: { [state.players[0]]: state.pits[6], [state.players[1]]: state.pits[13] },
      lastMove: state.lastMove ? JSON.parse(JSON.stringify(state.lastMove)) : null,
      moves: state.moves,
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
    if (state.turn !== playerId) return 'not-your-turn';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const keys = Object.keys(move);
    if (keys.length !== 2 || !keys.includes('type') || !keys.includes('pit')) return 'bad-move';
    if (move.type !== 'sow') return 'bad-move';
    const { pit } = move;
    if (typeof pit !== 'number' || !Number.isInteger(pit) || pit < 0 || pit > 5) return 'bad-pit';
    const side = state.players.indexOf(playerId);
    if (state.pits[side * 7 + pit] <= 0) return 'empty-pit';
    return null;
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    return play(clone(state), playerId, move.pit, now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    const side = s.players.indexOf(s.turn);
    const legal = legalPits(s.pits, side);
    const r = Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
    const pit = legal[Math.floor(r * legal.length)];
    s.timeouts[s.turn] += 1;
    return play(s, s.turn, pit, now, true);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    return {
      winners: state.winner ? [state.winner] : [],
      draw: state.draw,
      scores: { [state.players[0]]: state.pits[6], [state.players[1]]: state.pits[13] },
    };
  },

  removePlayer(state, playerId) {
    if (state.phase === 'over' || !state.players.includes(playerId)) return state;
    const s = clone(state);
    s.left = playerId;
    s.phase = 'over';
    s.turn = null;
    s.deadline = null;
    s.winner = s.players.find((p) => p !== playerId);
    s.draw = false;
    return s;
  },
};

export default game;
