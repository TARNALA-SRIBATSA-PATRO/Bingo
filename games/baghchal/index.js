// Bagh-Chal (Tigers and Goats) rules module, with the Aadu Puli Attam board as a variant.
// Pure, deterministic given rng and now.
//
// Both boards are described by their straight lines (GEO below). Two points are neighbours when
// they are next to each other on a line; a tiger captures by jumping over a goat on a neighbouring
// point to the empty point straight beyond it on the same line.
//
//   baghchal: 5x5 points, index = row * 5 + col. Diagonals run through the points with row + col
//             even. 4 tigers start on the corners, 20 goats wait in hand.
//   aadu:     Aadu Puli Attam, a triangle of 23 points (apex, a row of 4, three rows of 6 that
//             reach out to the sides). 3 tigers start at the apex and the two middle points of the
//             first row, 15 goats wait in hand.
//
// Board: array of ints, 0 empty, 1 goat, 2 tiger. Goats move first.
// Moves: goats { type: 'place', to } while goats are in hand, else { type: 'move', from, to };
//        tigers { type: 'move', from, to } (to a neighbour, or a jump over a goat = capture).
// Goats win when the tigers have no move on their turn. Tigers win at the capture target (option)
// or when the goats have no move. The same position three times, or QUIET_LIMIT moves after the
// last goat is placed without a capture, is a draw.

export const FORFEIT_TIMEOUTS = 3;
export const QUIET_LIMIT = 100;
export const REPEAT_LIMIT = 3;
export const GOAT = 1, TIGER = 2;

const OPTIONS = {
  variant: { values: ['baghchal', 'aadu'], default: 'baghchal' },
  side: { values: ['random', 'goats', 'tigers'], default: 'random' }, // what the first seat (host) plays
  captures: { values: [3, 5, 7], default: 5 },                         // goats the tigers must take to win
  turnTime: { values: [30, 60], default: 30 },
};

function build(xy, lines, tigers, goats) {
  const n = xy.length;
  const adj = Array.from({ length: n }, () => []);
  const jumps = Array.from({ length: n }, () => []); // [over, to]
  const add = (list, v) => { if (!list.some((x) => x.join() === v.join())) list.push(v); };
  for (const l of lines) {
    for (let i = 0; i < l.length; i++) {
      for (const d of [-1, 1]) {
        const a = l[i + d], b = l[i + 2 * d];
        if (a !== undefined && !adj[l[i]].includes(a)) adj[l[i]].push(a);
        if (a !== undefined && b !== undefined) add(jumps[l[i]], [a, b]);
      }
    }
  }
  for (const l of adj) l.sort((x, y) => x - y);
  return { n, xy, lines, adj, jumps, tigers, goats };
}

function baghchalGeo() {
  const id = (r, c) => r * 5 + c;
  const xy = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) xy.push([c, r]);
  const lines = [];
  for (let r = 0; r < 5; r++) lines.push([0, 1, 2, 3, 4].map((c) => id(r, c)));
  for (let c = 0; c < 5; c++) lines.push([0, 1, 2, 3, 4].map((r) => id(r, c)));
  lines.push([0, 1, 2, 3, 4].map((k) => id(k, k)));
  lines.push([0, 1, 2, 3, 4].map((k) => id(k, 4 - k)));
  lines.push([id(0, 2), id(1, 1), id(2, 0)], [id(0, 2), id(1, 3), id(2, 4)], [id(2, 0), id(3, 1), id(4, 2)], [id(2, 4), id(3, 3), id(4, 2)]);
  return build(xy, lines, [0, 4, 20, 24], 20);
}

// Apex 0 at (3, 0). Four straight lines fan out from it; rows sit at y = 3, 4, 5, 6 and the
// lower three rows reach one point further out on each side, joined by short side lines.
function aaduGeo() {
  const xy = [[3, 0]];
  const rows = [];
  const fan = [-3, -1, 1, 3];
  for (const y of [3, 4, 5, 6]) {
    const row = [];
    if (y > 3) { row.push(xy.length); xy.push([-1, y]); }
    for (const f of fan) { row.push(xy.length); xy.push([+(3 + (f * y) / 6).toFixed(4), y]); }
    if (y > 3) { row.push(xy.length); xy.push([7, y]); }
    rows.push(row);
  }
  const lines = rows.map((r) => r.slice());
  for (let k = 0; k < 4; k++) lines.push([0, ...rows.map((r) => (r.length === 4 ? r[k] : r[k + 1]))]);
  lines.push([rows[1][0], rows[2][0], rows[3][0]], [rows[1][5], rows[2][5], rows[3][5]]);
  return build(xy, lines, [0, rows[0][1], rows[0][2]], 15);
}

export const GEO = { baghchal: baghchalGeo(), aadu: aaduGeo() };

// ---- Compact engine (shared with the bot) ----
// pos = { v: variant, b: number[], hand: goats in hand, cap: goats taken, side: 1 goat | 2 tiger, target }
export function legalActions(pos) {
  const g = GEO[pos.v], b = pos.b, out = [];
  if (pos.side === GOAT) {
    if (pos.hand > 0) { for (let i = 0; i < g.n; i++) if (!b[i]) out.push([-1, i]); return out; }
    for (let f = 0; f < g.n; f++) if (b[f] === GOAT) for (const t of g.adj[f]) if (!b[t]) out.push([f, t]);
    return out;
  }
  for (let f = 0; f < g.n; f++) {
    if (b[f] !== TIGER) continue;
    for (const t of g.adj[f]) if (!b[t]) out.push([f, t]);
    for (const [o, t] of g.jumps[f]) if (b[o] === GOAT && !b[t]) out.push([f, t, o]);
  }
  return out;
}

// Applies a legal action ([from, to] or [from, to, over]; from -1 = place); returns a new pos.
export function playAction(pos, a) {
  const b = pos.b.slice();
  let hand = pos.hand, cap = pos.cap;
  if (a[0] < 0) { b[a[1]] = GOAT; hand -= 1; }
  else { b[a[1]] = b[a[0]]; b[a[0]] = 0; }
  if (a.length > 2) { b[a[2]] = 0; cap += 1; }
  return { v: pos.v, b, hand, cap, side: 3 - pos.side, target: pos.target };
}

// 'tigers' | 'goats' when the game is decided for the side to move, else null.
export function decided(pos) {
  if (pos.cap >= pos.target) return 'tigers';
  if (legalActions(pos).length) return null;
  return pos.side === TIGER ? 'goats' : 'tigers';
}

// The goat that `move` jumps over, or -1 (no capture). Returns null when the move is not legal.
function findAction(pos, move) {
  for (const a of legalActions(pos)) {
    if (move.type === 'place' ? a[0] === -1 && a[1] === move.to : a[0] === move.from && a[1] === move.to) return a;
  }
  return null;
}

// ---- Room state ----
const clone = (s) => JSON.parse(JSON.stringify(s));
const sideOf = (state, id) => (state.goats === id ? GOAT : TIGER);
const idOf = (state, side) => (side === GOAT ? state.goats : state.tigers);
const posOf = (state) => ({ v: state.options.variant, b: state.board, hand: state.hand, cap: state.captured, side: sideOf(state, state.turn), target: state.options.captures });
const keyOf = (pos) => pos.b.join('') + pos.side + ':' + pos.hand;

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  if (!o.values.includes(raw)) throw new Error(`bad-option-${name}`);
  return raw;
}

function end(state, winner, draw, reason) {
  state.phase = 'over';
  state.turn = null;
  state.deadline = null;
  state.winner = winner;
  state.draw = draw;
  state.reason = reason;
  return state;
}

function commit(state, id, a, now, auto) {
  const pos = posOf(state);
  const next = playAction(pos, a);
  state.board = next.b;
  state.hand = next.hand;
  state.captured = next.cap;
  state.moves += 1;
  if (!auto) state.timeouts[id] = 0;
  const capture = a.length > 2;
  if (pos.hand === 0 || pos.side === TIGER) state.quiet = capture ? 0 : state.quiet + (pos.hand === 0 ? 1 : 0);
  state.lastMove = { by: id, type: a[0] < 0 ? 'place' : 'move', from: a[0] < 0 ? null : a[0], to: a[1], over: capture ? a[2] : null, auto: !!auto };
  state.turn = idOf(state, next.side);
  state.deadline = now + state.options.turnTime * 1000;
  const d = decided(next);
  if (d) return end(state, d === 'tigers' ? state.tigers : state.goats, false, next.cap >= next.target ? 'captures' : 'blocked');
  const key = keyOf(next);
  state.history[key] = (state.history[key] || 0) + 1;
  if (state.history[key] >= REPEAT_LIMIT) return end(state, null, true, 'repetition');
  if (state.quiet >= QUIET_LIMIT) return end(state, null, true, 'quiet');
  return state;
}

function trappedTigers(state) {
  const g = GEO[state.options.variant], b = state.board;
  let n = 0;
  for (let f = 0; f < g.n; f++) {
    if (b[f] !== TIGER) continue;
    if (!g.adj[f].some((t) => !b[t]) && !g.jumps[f].some(([o, t]) => b[o] === GOAT && !b[t])) n++;
  }
  return n;
}

const toMove = (a) => (a[0] < 0 ? { type: 'place', to: a[1] } : { type: 'move', from: a[0], to: a[1] });
const isPt = (v, n) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < n;
const KEYS = { place: ['to', 'type'], move: ['from', 'to', 'type'] };

const game = {
  id: 'baghchal',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options = {}, rng = () => 0, now = 0 }) {
    if (!Array.isArray(players) || players.length !== 2) throw new Error('bad-players');
    const [p0, p1] = players.map(String);
    if (p0 === p1) throw new Error('bad-players');
    const opts = {};
    for (const k of Object.keys(OPTIONS)) opts[k] = pickOption(k, options?.[k]);
    const hostGoats = opts.side === 'goats' || (opts.side === 'random' && Number(rng()) < 0.5);
    const g = GEO[opts.variant];
    const board = Array(g.n).fill(0);
    for (const t of g.tigers) board[t] = TIGER;
    const goats = hostGoats ? p0 : p1;
    return {
      players: [p0, p1],
      goats,
      tigers: hostGoats ? p1 : p0,
      options: opts,
      board,
      hand: g.goats,
      captured: 0,
      phase: 'play',
      turn: goats,
      moves: 0,
      quiet: 0,
      history: {},
      lastMove: null,
      deadline: now + opts.turnTime * 1000,
      timeouts: { [p0]: 0, [p1]: 0 },
      winner: null,
      draw: false,
      reason: null,
      left: null,
    };
  },

  // Nothing is hidden. `legal` lists every move open to the player to move; `threats` the goats a
  // tiger could take right now (both sides see them, like on a real board).
  view(state) {
    const play = state.phase === 'play';
    const pos = posOf(state);
    const tigerPos = { ...pos, side: TIGER };
    const threats = [...new Set(legalActions(tigerPos).filter((a) => a.length > 2).map((a) => a[2]))].sort((x, y) => x - y);
    return {
      phase: state.phase,
      players: state.players.slice(),
      goats: state.goats,
      tigers: state.tigers,
      variant: state.options.variant,
      target: state.options.captures,
      turnTime: state.options.turnTime,
      board: state.board.slice(),
      hand: state.hand,
      goatsTotal: GEO[state.options.variant].goats,
      captured: state.captured,
      turn: state.turn,
      stage: !play ? 'over' : state.turn === state.goats ? (state.hand > 0 ? 'place' : 'move') : 'tiger',
      legal: play ? legalActions(pos).map(toMove) : [],
      threats,
      moves: state.moves,
      quiet: state.quiet,
      quietLimit: QUIET_LIMIT,
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      deadline: state.deadline,
      winner: state.winner,
      draw: state.draw,
      reason: state.reason,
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
    const keys = KEYS[move.type];
    if (!keys) return 'bad-move';
    const got = Object.keys(move).sort();
    if (got.length !== keys.length || got.some((k, i) => k !== keys[i])) return 'bad-move';
    const g = GEO[state.options.variant];
    for (const k of keys) if (k !== 'type' && !isPt(move[k], g.n)) return 'bad-point';
    const side = sideOf(state, playerId);
    const b = state.board;
    if (side === GOAT && state.hand > 0 && move.type !== 'place') return 'must-place';
    if (move.type === 'place') {
      if (side !== GOAT) return 'tigers-cannot-place';
      if (state.hand <= 0) return 'no-goats-in-hand';
      if (b[move.to]) return 'point-taken';
      return null;
    }
    if (b[move.from] !== side) return 'not-your-piece';
    if (b[move.to]) return 'point-taken';
    if (findAction(posOf(state), move)) return null;
    if (side === TIGER && g.jumps[move.from].some(([o, t]) => t === move.to)) return 'nothing-to-jump';
    return 'not-adjacent';
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    return commit(clone(state), playerId, findAction(posOf(state), move), now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  // Time ran out: a random legal move is played. Three in a row forfeit the game.
  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    const id = s.turn;
    s.timeouts[id] += 1;
    if (s.timeouts[id] >= FORFEIT_TIMEOUTS) return end(s, s.players.find((p) => p !== id), false, 'timeout');
    const acts = legalActions(posOf(s));
    const r = Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
    return commit(s, id, acts[Math.floor(r * acts.length)], now, true);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    return {
      winners: state.winner ? [state.winner] : [],
      draw: state.draw,
      // tigers: goats taken; goats: tigers left with no move
      scores: { [state.tigers]: state.captured, [state.goats]: trappedTigers(state) },
    };
  },

  removePlayer(state, playerId) {
    if (state.phase === 'over' || !state.players.includes(playerId)) return state;
    const s = clone(state);
    s.left = playerId;
    return end(s, s.players.find((p) => p !== playerId), false, 'left');
  },
};

export default game;
