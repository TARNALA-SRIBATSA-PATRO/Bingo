// Dots and Boxes rules module. Pure, dependency-free, deterministic given rng and now.
// State is plain JSON. See games/README.md for the contract.
//
// Board of `size` x `size` boxes. Lines are addressed as { o, r, c }:
//   o 'h' (horizontal): r in 0..size,   c in 0..size-1   -> flat index r*size + c       in h[]
//   o 'v' (vertical):   r in 0..size-1, c in 0..size     -> flat index r*(size+1) + c   in v[]
// Box (r, c) is bounded by h(r,c), h(r+1,c), v(r,c), v(r,c+1); flat index r*size + c in boxes[].
// Drawing a line that completes one or two boxes gives the player another turn.

export const FORFEIT_TIMEOUTS = 3; // missed turns in a row before a player is taken out of the game

const OPTIONS = {
  size: { values: [3, 4, 5, 6], default: 4 },
  turnTime: { values: [15, 30, 45], default: 30 },
};

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  const n = Number(raw);
  if (!o.values.includes(n)) throw new Error(`bad-option-${name}`);
  return n;
}

const clone = (s) => JSON.parse(JSON.stringify(s));

// Boxes touched by a line (one or two).
export function lineBoxes(n, o, r, c) {
  const out = [];
  if (o === 'h') {
    if (r > 0) out.push([r - 1, c]);
    if (r < n) out.push([r, c]);
  } else {
    if (c > 0) out.push([r, c - 1]);
    if (c < n) out.push([r, c]);
  }
  return out;
}

export function sidesOf(state, r, c) {
  const n = state.size;
  return (state.h[r * n + c] !== null) + (state.h[(r + 1) * n + c] !== null)
    + (state.v[r * (n + 1) + c] !== null) + (state.v[r * (n + 1) + c + 1] !== null);
}

const lineIndex = (n, o, r, c) => (o === 'h' ? r * n + c : r * (n + 1) + c);

export function inRange(n, o, r, c) {
  if (o === 'h') return r >= 0 && r <= n && c >= 0 && c < n;
  return r >= 0 && r < n && c >= 0 && c <= n;
}

export function allLines(n) {
  const out = [];
  for (let r = 0; r <= n; r++) for (let c = 0; c < n; c++) out.push({ o: 'h', r, c });
  for (let r = 0; r < n; r++) for (let c = 0; c <= n; c++) out.push({ o: 'v', r, c });
  return out;
}

export function openLines(state) {
  return allLines(state.size).filter(({ o, r, c }) => (o === 'h' ? state.h : state.v)[lineIndex(state.size, o, r, c)] === null);
}

// A line is "safe" if it completes a box or leaves no box with exactly three sides.
function isSafe(state, { o, r, c }) {
  for (const [br, bc] of lineBoxes(state.size, o, r, c)) if (sidesOf(state, br, bc) === 2) return false;
  return true;
}

function nextActive(state, from) {
  const order = state.players;
  const i = order.indexOf(from);
  for (let k = 1; k <= order.length; k++) {
    const p = order[(i + k) % order.length];
    if (state.active.includes(p)) return p;
  }
  return null;
}

function finish(state, only) {
  state.over = true;
  state.turn = null;
  state.deadline = null;
  if (only !== undefined) {
    state.winners = only ? [only] : [];
    state.draw = false;
    return state;
  }
  const pool = state.active.length ? state.active : state.players;
  const best = Math.max(...pool.map((p) => state.scores[p]));
  state.winners = pool.filter((p) => state.scores[p] === best);
  state.draw = state.winners.length > 1;
  return state;
}

// Draw a line (already validated) for playerId.
function draw(state, playerId, { o, r, c }, now, auto) {
  const n = state.size;
  (o === 'h' ? state.h : state.v)[lineIndex(n, o, r, c)] = playerId;
  state.linesLeft -= 1;
  const made = [];
  for (const [br, bc] of lineBoxes(n, o, r, c)) {
    if (state.boxes[br * n + bc] === null && sidesOf(state, br, bc) === 4) {
      state.boxes[br * n + bc] = playerId;
      state.scores[playerId] += 1;
      made.push({ r: br, c: bc });
    }
  }
  state.lastMove = { o, r, c, by: playerId, auto: !!auto };
  state.lastBoxes = made;
  // The streak is every line and box of the current turn, so a chain of extra turns stays readable.
  if (!state.streak || state.streak.by !== playerId || state.streak.done) state.streak = { by: playerId, lines: [], boxes: [], done: false };
  state.streak.lines.push({ o, r, c });
  for (const b of made) state.streak.boxes.push(b);
  if (!made.length) state.streak.done = true;
  if (!state.timeouts) state.timeouts = {};
  if (!auto) state.timeouts[playerId] = 0;
  state.moves += 1;
  if (state.linesLeft === 0) return finish(state);
  if (!made.length) state.turn = nextActive(state, playerId);
  state.deadline = now + state.turnTime * 1000;
  return state;
}

function isPlainMove(move) {
  if (!move || typeof move !== 'object' || Array.isArray(move)) return false;
  const proto = Object.getPrototypeOf(move);
  return proto === Object.prototype || proto === null;
}

const game = {
  id: 'dots',
  minPlayers: 2,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options = {}, now = 0 }) {
    if (!Array.isArray(players) || players.length < 2 || players.length > 4) throw new Error('bad-players');
    const ids = players.map(String);
    if (new Set(ids).size !== ids.length) throw new Error('bad-players');
    const size = pickOption('size', options.size);
    const turnTime = pickOption('turnTime', options.turnTime);
    const scores = {};
    for (const p of ids) scores[p] = 0;
    return {
      size,
      turnTime,
      players: ids,
      active: ids.slice(),
      h: Array((size + 1) * size).fill(null),
      v: Array(size * (size + 1)).fill(null),
      boxes: Array(size * size).fill(null),
      scores,
      turn: ids[0],
      deadline: now + turnTime * 1000,
      linesLeft: 2 * size * (size + 1),
      lastMove: null,
      lastBoxes: [],
      streak: null,
      timeouts: Object.fromEntries(ids.map((p) => [p, 0])),
      moves: 0,
      over: false,
      winners: [],
      draw: false,
    };
  },

  // Nothing is hidden: every seat and spectators see the same view.
  view(state) {
    return {
      size: state.size,
      turnTime: state.turnTime,
      players: state.players.slice(),
      active: state.active.slice(),
      h: state.h.slice(),
      v: state.v.slice(),
      boxes: state.boxes.slice(),
      scores: { ...state.scores },
      turn: state.turn,
      deadline: state.deadline,
      linesLeft: state.linesLeft,
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      lastBoxes: state.lastBoxes.map((b) => ({ ...b })),
      streak: state.streak ? { by: state.streak.by, lines: state.streak.lines.map((l) => ({ ...l })), boxes: state.streak.boxes.map((b) => ({ ...b })) } : null,
      moves: state.moves,
      over: state.over,
      winners: state.winners.slice(),
      draw: state.draw,
    };
  },

  actors(state) {
    return state.over || !state.turn ? [] : [state.turn];
  },

  validate(state, playerId, move) {
    if (state.over) return 'game-over';
    if (!state.active.includes(playerId)) return 'not-a-player';
    if (state.turn !== playerId) return 'not-your-turn';
    if (!isPlainMove(move)) return 'bad-move';
    const { o, r, c } = move;
    if (o !== 'h' && o !== 'v') return 'bad-move';
    if (!Number.isInteger(r) || !Number.isInteger(c)) return 'bad-move';
    if (!inRange(state.size, o, r, c)) return 'out-of-range';
    if ((o === 'h' ? state.h : state.v)[lineIndex(state.size, o, r, c)] !== null) return 'line-taken';
    return null;
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    return draw(clone(state), playerId, { o: move.o, r: move.r, c: move.c }, now, false);
  },

  deadline(state) {
    return state.over ? null : state.deadline;
  },

  // Turn timeout: draw a random safe line for the player (any open line if none is safe).
  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.over || !state.turn) return state;
    const s = clone(state);
    if (!s.timeouts) s.timeouts = {};
    s.timeouts[s.turn] = (s.timeouts[s.turn] || 0) + 1;
    // Away for three turns in a row: out of the game (boxes stay counted), like leaving.
    if (s.timeouts[s.turn] >= FORFEIT_TIMEOUTS) return game.removePlayer(s, s.turn, { now });
    const open = openLines(s);
    const safe = open.filter((l) => isSafe(s, l));
    const pool = safe.length ? safe : open;
    const pick = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
    return draw(s, s.turn, pick, now, true);
  },

  result(state) {
    if (!state.over) return null;
    return { winners: state.winners.slice(), draw: state.draw, scores: { ...state.scores } };
  },

  // The leaver's boxes stay counted; they are skipped in turn order. One player left wins.
  removePlayer(state, playerId, { now = 0 } = {}) {
    if (state.over || !state.active.includes(playerId)) return state;
    const s = clone(state);
    const wasTurn = s.turn === playerId;
    const next = wasTurn ? nextActive(s, playerId) : s.turn;
    s.active = s.active.filter((p) => p !== playerId);
    if (s.active.length <= 1) return finish(s, s.active[0] || null);
    if (wasTurn) {
      s.turn = next;
      s.deadline = now + s.turnTime * 1000;
    }
    return s;
  },
};

export default game;
