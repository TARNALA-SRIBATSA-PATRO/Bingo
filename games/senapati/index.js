// Senapati: an original hidden-rank army game for two. Pure, deterministic given rng and now.
//
// Field: 8x8, index = row * 8 + col, row 0 at the top. Two lakes (LAKES) block the middle, leaving
// three lanes. players[0] (south) sets up on rows 6-7 and moves first; players[1] (north) on rows 0-1.
// Each side has 16 pieces (ARMY). A player sees the ranks of their own pieces only; an opposing piece
// shows its rank once it has been revealed (it won a battle, or galloped two squares).
//
// Ranks (strength):  S Senapati 9, G Gajarohi 8, A Ashwarohi 6, D Dhanurdhar 5, N Sainik 4,
//                    K Khanak 3, C Gupthchar 1, J Jaal (trap, cannot move), R Rajdhwaj (banner, cannot move)
// Moving: one square up, down, left or right onto an empty square or an opposing piece (an attack).
//   An Ashwarohi may instead gallop two squares in a straight line over an empty square.
// Battle: the stronger piece wins and stays (and is revealed); equal ranks both fall.
//   A Gupthchar that attacks the Senapati wins. Attacking a Jaal springs it: both fall, unless the
//   attacker is a Khanak, which clears the trap and moves in. Attacking the Rajdhwaj wins the game.
// A player who cannot move on their turn loses. QUIET_LIMIT moves in a row without a battle, or the
// same position three times, is a draw.
//
// Phases: 'setup' (both arrange their pieces at the same time, hidden from each other), 'play', 'over'.
// Moves: { type: 'setup', layout: [16 rank letters] } with layout[0..7] = front row and layout[8..15]
//        = back row, each from the player's own left to right; { type: 'move', from, to }.

export const FORFEIT_TIMEOUTS = 3;
export const QUIET_LIMIT = 80;
export const REPEAT_LIMIT = 3;
export const SIZE = 8;
export const LAKES = [26, 29, 34, 37];
export const ARMY = { S: 1, G: 1, A: 2, D: 2, N: 4, K: 2, C: 1, J: 2, R: 1 };
export const RANKS = ['S', 'G', 'A', 'D', 'N', 'K', 'C', 'J', 'R'];
export const STRENGTH = { S: 9, G: 8, A: 6, D: 5, N: 4, K: 3, C: 1, J: 0, R: 0 };
export const FIXED = new Set(['J', 'R']);

const OPTIONS = {
  setupTime: { values: [60, 120], default: 120 },
  turnTime: { values: [30, 60], default: 30 },
};

const LAKE = new Set(LAKES);
export const isLake = (sq) => LAKE.has(sq);
const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

// Home squares of a seat in layout order (front row then back row, from that player's left).
export function homeSquares(seat) {
  const out = [];
  if (seat === 0) {
    for (let c = 0; c < 8; c++) out.push(6 * 8 + c);
    for (let c = 0; c < 8; c++) out.push(7 * 8 + c);
  } else {
    for (let c = 7; c >= 0; c--) out.push(1 * 8 + c);
    for (let c = 7; c >= 0; c--) out.push(0 * 8 + c);
  }
  return out;
}

// Outcome of `att` attacking `def`: 'att' (attacker wins), 'def', 'both' (both fall), 'flag', 'defuse'.
export function battle(att, def) {
  if (def === 'R') return 'flag';
  if (def === 'J') return att === 'K' ? 'defuse' : 'both';
  if (att === 'C' && def === 'S') return 'att';
  const a = STRENGTH[att], d = STRENGTH[def];
  return a > d ? 'att' : a < d ? 'def' : 'both';
}

export function validLayout(layout) {
  if (!Array.isArray(layout) || layout.length !== 16) return false;
  const count = {};
  for (const r of layout) {
    if (typeof r !== 'string' || !(r in ARMY)) return false;
    count[r] = (count[r] || 0) + 1;
  }
  return RANKS.every((r) => count[r] === ARMY[r]);
}

// Squares a piece on `sq` of `seat` may move to on board (array of { seat } or null).
// `rank` decides gallops and fixed pieces; pass null when unknown (opponent's view).
export function targets(board, sq, rank) {
  if (FIXED.has(rank)) return [];
  const p = board[sq];
  const out = [];
  const r = (sq / 8) | 0, c = sq % 8;
  for (const [dr, dc] of DIRS) {
    const r1 = r + dr, c1 = c + dc;
    if (r1 < 0 || r1 > 7 || c1 < 0 || c1 > 7) continue;
    const s1 = r1 * 8 + c1;
    if (LAKE.has(s1)) continue;
    const q = board[s1];
    if (!q) {
      out.push(s1);
      if (rank === 'A') {
        const r2 = r1 + dr, c2 = c1 + dc;
        const s2 = r2 * 8 + c2;
        if (r2 >= 0 && r2 <= 7 && c2 >= 0 && c2 <= 7 && !LAKE.has(s2) && (!board[s2] || board[s2].seat !== p.seat)) out.push(s2);
      }
    } else if (q.seat !== p.seat) out.push(s1);
  }
  return out;
}

// ---- Room state ----
const clone = (s) => JSON.parse(JSON.stringify(s));
const seatOf = (state, id) => state.players.indexOf(id);

function boardOf(state) {
  const b = Array(64).fill(null);
  for (const p of state.pieces) if (p.alive) b[p.sq] = p;
  return b;
}

export function legalMovesFor(state, seat) {
  const b = boardOf(state);
  const out = [];
  for (const p of state.pieces) {
    if (!p.alive || p.seat !== seat) continue;
    for (const t of targets(b, p.sq, p.rank)) out.push({ type: 'move', from: p.sq, to: t });
  }
  return out;
}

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
  for (const p of state.pieces) p.revealed = true; // the field is turned over at the end
  return state;
}

// A sensible random layout: banner on the back row with traps next to it, the rest shuffled.
export function randomLayout(rng) {
  const pick = (n) => Math.min(n - 1, Math.floor(Math.max(0, Number(rng()) || 0) * n));
  const layout = Array(16).fill(null);
  const flag = 8 + pick(8);
  layout[flag] = 'R';
  const around = [flag - 8, flag - 1, flag + 1].filter((i) => i >= 0 && i < 16 && (i < 8 || ((i / 8) | 0) === 1) && !(flag % 8 === 0 && i === flag - 1) && !(flag % 8 === 7 && i === flag + 1));
  let traps = 2;
  while (traps && around.length) { const k = pick(around.length); layout[around.splice(k, 1)[0]] = 'J'; traps--; }
  const rest = [];
  for (const r of RANKS) for (let i = 0; i < ARMY[r] - (r === 'R' ? 1 : r === 'J' ? 2 - traps : 0); i++) rest.push(r);
  for (let i = rest.length - 1; i > 0; i--) { const j = pick(i + 1); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  for (let i = 0; i < 16; i++) if (!layout[i]) layout[i] = rest.pop();
  return layout;
}

function placeLayout(state, seat, layout) {
  homeSquares(seat).forEach((sq, k) => {
    state.pieces.push({ id: sq, seat, rank: layout[k], sq, alive: true, moved: false, revealed: false });
  });
  state.ready[seat] = true;
}

function startPlay(state, now) {
  state.pieces.sort((a, b) => a.id - b.id);
  state.phase = 'play';
  state.turn = state.players[0];
  state.deadline = now + state.options.turnTime * 1000;
  state.history = { [posKey(state)]: 1 };
}

const posKey = (state) => state.pieces.filter((p) => p.alive).map((p) => `${p.sq}${p.rank}`).join(',') + '|' + state.turn;

function commit(state, id, move, now, auto) {
  const seat = seatOf(state, id);
  const b = boardOf(state);
  const p = b[move.from];
  const def = b[move.to];
  if (!auto) state.timeouts[id] = 0;
  state.moves += 1;
  const dist = Math.abs(move.to - move.from) === 16 || Math.abs((move.to % 8) - (move.from % 8)) === 2 ? 2 : 1;
  p.moved = true;
  if (dist === 2) p.revealed = true;
  const lm = { by: id, from: move.from, to: move.to, piece: p.id, gallop: dist === 2, auto: !!auto, battle: null };
  let flag = false;
  if (!def) {
    p.sq = move.to;
    state.quiet += 1;
  } else {
    const out = battle(p.rank, def.rank);
    lm.battle = { att: p.rank, def: def.rank, result: out, attId: p.id, defId: def.id };
    state.quiet = 0;
    if (out === 'flag' || out === 'att' || out === 'defuse') {
      def.alive = false; state.lost[1 - seat].push(def.rank);
      p.sq = move.to; p.revealed = true;
      if (out === 'flag') flag = true;
    } else if (out === 'def') {
      p.alive = false; state.lost[seat].push(p.rank);
      def.revealed = true;
    } else {
      p.alive = false; def.alive = false;
      state.lost[seat].push(p.rank); state.lost[1 - seat].push(def.rank);
    }
  }
  state.lastMove = lm;
  const other = state.players[1 - seat];
  if (flag) return end(state, id, false, 'banner');
  state.turn = other;
  state.deadline = now + state.options.turnTime * 1000;
  if (!legalMovesFor(state, 1 - seat).length) {
    if (!legalMovesFor(state, seat).length) return end(state, null, true, 'stuck');
    return end(state, id, false, 'stuck');
  }
  const key = posKey(state);
  state.history[key] = (state.history[key] || 0) + 1;
  if (state.history[key] >= REPEAT_LIMIT) return end(state, null, true, 'repetition');
  if (state.quiet >= QUIET_LIMIT) return end(state, null, true, 'quiet');
  return state;
}

const isSq = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 64;

const game = {
  id: 'senapati',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options = {}, now = 0 }) {
    if (!Array.isArray(players) || players.length !== 2) throw new Error('bad-players');
    const [p0, p1] = players.map(String);
    if (p0 === p1) throw new Error('bad-players');
    const opts = {};
    for (const k of Object.keys(OPTIONS)) opts[k] = pickOption(k, options?.[k]);
    return {
      players: [p0, p1],
      options: opts,
      phase: 'setup',
      ready: [false, false],
      pieces: [],
      lost: [[], []],
      turn: null,
      moves: 0,
      quiet: 0,
      history: {},
      lastMove: null,
      deadline: now + opts.setupTime * 1000,
      timeouts: { [p0]: 0, [p1]: 0 },
      winner: null,
      draw: false,
      reason: null,
      left: null,
    };
  },

  // A player sees their own ranks; opposing pieces carry a rank only once revealed. A spectator sees
  // revealed ranks only. Battles show both ranks to everyone (lastMove.battle).
  view(state, playerId) {
    const seat = state.players.indexOf(playerId);
    const over = state.phase === 'over';
    const pieces = [];
    for (const p of state.pieces) {
      if (!p.alive) continue;
      if (state.phase === 'setup' && p.seat !== seat) continue;
      const known = p.seat === seat || p.revealed || over;
      pieces.push({ id: p.id, seat: p.seat, sq: p.sq, rank: known ? p.rank : null, moved: p.moved, revealed: p.revealed });
    }
    const lm = state.lastMove;
    return {
      phase: state.phase,
      players: state.players.slice(),
      me: seat,
      ready: state.ready.slice(),
      pieces,
      lost: [state.lost[0].slice(), state.lost[1].slice()],
      turn: state.turn,
      legal: state.phase === 'play' && state.turn === playerId ? legalMovesFor(state, seat) : [],
      moves: state.moves,
      quiet: state.quiet,
      quietLimit: QUIET_LIMIT,
      lastMove: lm ? { ...lm, battle: lm.battle ? { ...lm.battle } : null } : null,
      setupTime: state.options.setupTime,
      turnTime: state.options.turnTime,
      deadline: state.deadline,
      winner: state.winner,
      draw: state.draw,
      reason: state.reason,
      left: state.left,
    };
  },

  actors(state) {
    if (state.phase === 'setup') return state.players.filter((p, i) => !state.ready[i]);
    return state.phase === 'play' && state.turn ? [state.turn] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    const seat = seatOf(state, playerId);
    if (seat < 0) return 'not-a-player';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const keys = Object.keys(move).sort().join();
    if (state.phase === 'setup') {
      if (move.type !== 'setup' || keys !== 'layout,type') return 'must-set-up';
      if (state.ready[seat]) return 'already-set';
      return validLayout(move.layout) ? null : 'bad-layout';
    }
    if (move.type === 'setup') return 'already-set';
    if (state.turn !== playerId) return 'not-your-turn';
    if (move.type !== 'move' || keys !== 'from,to,type') return 'bad-move';
    if (!isSq(move.from) || !isSq(move.to)) return 'bad-square';
    const b = boardOf(state);
    const p = b[move.from];
    if (!p || p.seat !== seat) return 'not-your-piece';
    if (FIXED.has(p.rank)) return 'cannot-move';
    if (isLake(move.to)) return 'lake';
    if (b[move.to] && b[move.to].seat === seat) return 'square-taken';
    if (!targets(b, move.from, p.rank).includes(move.to)) return 'not-a-step';
    return null;
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    const s = clone(state);
    if (s.phase === 'setup') {
      placeLayout(s, seatOf(s, playerId), move.layout.slice());
      s.timeouts[playerId] = 0;
      if (s.ready[0] && s.ready[1]) startPlay(s, now);
      return s;
    }
    return commit(s, playerId, { from: move.from, to: move.to }, now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  // Setup time ran out: missing armies get a random layout. A turn ran out: a random legal move.
  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    if (s.phase === 'setup') {
      for (let seat = 0; seat < 2; seat++) if (!s.ready[seat]) { placeLayout(s, seat, randomLayout(rng)); s.timeouts[s.players[seat]] += 1; }
      startPlay(s, now);
      return s;
    }
    const id = s.turn;
    s.timeouts[id] += 1;
    if (s.timeouts[id] >= FORFEIT_TIMEOUTS) return end(s, s.players.find((p) => p !== id), false, 'timeout');
    const moves = legalMovesFor(s, seatOf(s, id));
    const r = Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
    return commit(s, id, moves[Math.floor(r * moves.length)], now, true);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const [a, b] = state.players;
    return {
      winners: state.winner ? [state.winner] : [],
      draw: state.draw,
      scores: { [a]: state.lost[1].length, [b]: state.lost[0].length },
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
