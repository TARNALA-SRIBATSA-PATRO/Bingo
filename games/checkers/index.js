// Checkers (8x8 draughts: English, Russian or international rules) rules module. Pure, deterministic given rng and now.
// Board: array of 64 ints, index = row * 8 + col, row 0 at the top. Dark squares are those with
// (row + col) odd. 1 = first player's man, 2 = first player's king, -1 / -2 = second player's.
// The first player (players[0]) moves up the board and moves first.
// Move: { type: 'move', path: [from, landing, landing, ...] } (a chain of jumps lists every landing).

export const QUIET_LIMIT = 80; // plies without a capture or a man move => draw (40 moves each)
export const FORFEIT_TIMEOUTS = 3; // missed turns in a row before a player forfeits

const OPTIONS = {
  variant: { values: ['english', 'russian', 'international'], default: 'english' },
  forced: { values: [true, false], default: true },
  turnTime: { values: [30, 60], default: 30 },
};

// Rule sets on the 8x8 board.
//   english:       men move and capture forward only, kings move one square, any capture chain may
//                  be chosen, a man that reaches the far row is crowned and the move ends.
//   russian:       men also capture backwards, kings fly (any distance), any chain may be chosen, a man
//                  crowned in the middle of a chain carries on capturing as a king.
//   international: as russian, but the chain that captures the most pieces must be played, and a man
//                  that only passes through the far row during a chain is not crowned (8x8 Brazilian).
export const VARIANTS = {
  english: { menBack: false, flying: false, maxCapture: false, crown: 'end' },
  russian: { menBack: true, flying: true, maxCapture: false, crown: 'continue' },
  international: { menBack: true, flying: true, maxCapture: true, crown: 'pass' },
};
const MARK = 9; // a piece already jumped in this chain: it blocks and cannot be jumped again

const clone = (s) => JSON.parse(JSON.stringify(s));
const CH = { 0: '.', 1: 'w', 2: 'W', '-1': 'b', '-2': 'B' };

export function initialBoard() {
  const b = Array(64).fill(0);
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    if ((r + c) % 2 !== 1) continue;
    if (r < 3) b[r * 8 + c] = -1;
    else if (r > 4) b[r * 8 + c] = 1;
  }
  return b;
}

const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const onBoard = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

// Every complete move for `side` (1 or -1): [{ path, caps, crown? }]. A jump chain must be played to
// its end. When `forced` is true and any jump exists only jumps are returned (and, in the
// international variant, only the chains that take the most pieces).
export function genMoves(board, side, forced = true, variant = 'english') {
  const R = VARIANTS[variant] || VARIANTS.english;
  const jumps = [];
  const steps = [];
  const b = board.slice();
  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (!p || Math.sign(p) !== side) continue;
    const king = Math.abs(p) === 2;
    const r = sq >> 3, c = sq & 7;
    const fwd = -side;
    // simple steps (a flying king slides any distance along an empty diagonal)
    for (const [dr, dc] of DIRS) {
      if (!king && dr !== fwd) continue;
      for (let k = 1; k < 8; k++) {
        const nr = r + dr * k, nc = c + dc * k;
        if (!onBoard(nr, nc) || b[nr * 8 + nc] !== 0) break;
        steps.push({ path: [sq, nr * 8 + nc], caps: [] });
        if (!king || !R.flying) break;
      }
    }
    // jump chains
    b[sq] = 0;
    chain(b, sq, p, [sq], [], side, jumps, R, false);
    b[sq] = p;
  }
  let caps = jumps;
  if (forced && R.maxCapture && jumps.length) {
    const most = Math.max(...jumps.map((m) => m.caps.length));
    caps = jumps.filter((m) => m.caps.length === most);
  }
  if (forced) return caps.length ? caps : steps;
  return caps.concat(steps);
}

function chain(b, sq, piece, path, caps, side, out, R, crowned) {
  const king = Math.abs(piece) === 2;
  const r = sq >> 3, c = sq & 7;
  const lastRow = side === 1 ? 0 : 7;
  let any = false;
  for (const [dr, dc] of DIRS) {
    if (!king && !R.menBack && dr !== -side) continue;
    // find the piece to jump: adjacent for men and short kings, first piece along the line for flyers
    let k = 1;
    if (king && R.flying) while (onBoard(r + dr * k, c + dc * k) && b[(r + dr * k) * 8 + c + dc * k] === 0) k++;
    const mr = r + dr * k, mc = c + dc * k;
    if (!onBoard(mr, mc)) continue;
    const mid = mr * 8 + mc;
    const m = b[mid];
    if (!m || m === MARK || Math.sign(m) === side) continue;
    // landing squares: the one just beyond, or any empty square beyond for flyers
    for (let j = 1; j < 8; j++) {
      const lr = mr + dr * j, lc = mc + dc * j;
      if (!onBoard(lr, lc) || b[lr * 8 + lc] !== 0) break;
      const land = lr * 8 + lc;
      any = true;
      b[mid] = MARK;
      caps.push(mid); path.push(land);
      const reachesEnd = !king && lr === lastRow;
      if (reachesEnd && R.crown === 'end') out.push({ path: path.slice(), caps: caps.slice(), crown: true });
      else if (reachesEnd && R.crown === 'continue') chain(b, land, piece * 2, path, caps, side, out, R, true);
      else chain(b, land, piece, path, caps, side, out, R, crowned);
      path.pop(); caps.pop();
      b[mid] = m;
      if (!(king && R.flying)) break;
    }
  }
  if (!any && path.length > 1) out.push(crowned ? { path: path.slice(), caps: caps.slice(), crown: true } : { path: path.slice(), caps: caps.slice() });
}

// Board after a (legal) move object { path, caps }.
export function applyToBoard(board, mv) {
  const b = board.slice();
  const from = mv.path[0], to = mv.path[mv.path.length - 1];
  let p = b[from];
  b[from] = 0;
  for (const q of mv.caps) b[q] = 0;
  if (Math.abs(p) === 1 && (mv.crown || (to >> 3) === (p === 1 ? 0 : 7))) p = p * 2;
  b[to] = p;
  return b;
}

export const boardKey = (board, side) => board.map((v) => CH[v]).join('') + (side === 1 ? 'W' : 'B');
const pathKey = (path) => path.join('-');
const sideOf = (state, id) => (state.players[0] === id ? 1 : -1);
const idOf = (state, side) => state.players[side === 1 ? 0 : 1];

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  if (!o.values.includes(raw)) throw new Error(`bad-option-${name}`);
  return raw;
}

const variantOf = (state) => state.options.variant || 'english';

function legalNow(state) {
  return genMoves(state.board, sideOf(state, state.turn), state.options.forced, variantOf(state));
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

function commit(state, id, mv, now, auto) {
  const side = sideOf(state, id);
  const before = state.board;
  const man = Math.abs(before[mv.path[0]]) === 1;
  state.board = applyToBoard(before, mv);
  state.moves += 1;
  state.quiet = mv.caps.length || man ? 0 : state.quiet + 1;
  state.lastMove = { by: id, path: mv.path.slice(), caps: mv.caps.slice(), auto: !!auto };
  if (!auto) state.timeouts[id] = 0;
  const next = -side;
  const nextId = idOf(state, next);
  const key = boardKey(state.board, next);
  state.history[key] = (state.history[key] || 0) + 1;
  state.turn = nextId;
  state.deadline = now + state.options.turnTime * 1000;
  const reply = genMoves(state.board, next, state.options.forced, variantOf(state));
  if (!reply.length) return end(state, id, false, state.board.some((v) => v && Math.sign(v) === next) ? 'blocked' : 'no-pieces');
  if (state.history[key] >= 3) return end(state, null, true, 'repetition');
  if (state.quiet >= QUIET_LIMIT) return end(state, null, true, 'quiet');
  return state;
}

const countOf = (board, side) => {
  let men = 0, kings = 0;
  for (const v of board) if (v && Math.sign(v) === side) { if (Math.abs(v) === 2) kings++; else men++; }
  return { men, kings };
};

const game = {
  id: 'checkers',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options = {}, now = 0 }) {
    if (!Array.isArray(players) || players.length !== 2) throw new Error('bad-players');
    const [p0, p1] = players.map(String);
    if (p0 === p1) throw new Error('bad-players');
    const opts = { variant: pickOption('variant', options.variant), forced: pickOption('forced', options.forced), turnTime: pickOption('turnTime', options.turnTime) };
    const board = initialBoard();
    return {
      players: [p0, p1],
      options: opts,
      board,
      phase: 'play',
      turn: p0,
      moves: 0,
      quiet: 0,
      history: { [boardKey(board, 1)]: 1 },
      lastMove: null,
      deadline: now + opts.turnTime * 1000,
      timeouts: { [p0]: 0, [p1]: 0 },
      winner: null,
      draw: false,
      reason: null,
      left: null,
    };
  },

  // Nothing is hidden in checkers. `legal` is derived from the board and listed for the mover.
  view(state) {
    const play = state.phase === 'play';
    const w = countOf(state.board, 1), b = countOf(state.board, -1);
    return {
      phase: state.phase,
      players: state.players.slice(),
      board: state.board.slice(),
      turn: state.turn,
      variant: variantOf(state),
      forced: state.options.forced,
      // true while the mover must capture (the board says so instead of guessing from distances)
      capture: play && state.options.forced && legalNow(state).some((m) => m.caps.length > 0),
      turnTime: state.options.turnTime,
      legal: play ? legalNow(state).map((m) => m.path) : [],
      counts: { [state.players[0]]: w, [state.players[1]]: b },
      moves: state.moves,
      quiet: state.quiet,
      quietLimit: QUIET_LIMIT,
      lastMove: state.lastMove ? { ...state.lastMove, path: state.lastMove.path.slice(), caps: state.lastMove.caps.slice() } : null,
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
    if (move.type !== 'move' || !Array.isArray(move.path)) return 'bad-move';
    if (Object.keys(move).length !== 2) return 'bad-move';
    const p = move.path;
    if (p.length < 2 || p.length > 14) return 'bad-move';
    for (const q of p) if (typeof q !== 'number' || !Number.isInteger(q) || q < 0 || q > 63) return 'bad-square';
    const side = sideOf(state, playerId);
    const own = state.board[p[0]];
    if (!own || Math.sign(own) !== side) return 'not-your-piece';
    const legal = legalNow(state);
    const k = pathKey(p);
    if (legal.some((m) => pathKey(m.path) === k)) return null;
    // Explain why: a jump was available, or the chain stopped early, or just not legal.
    const all = genMoves(state.board, side, false, variantOf(state));
    const plain = all.find((m) => pathKey(m.path) === k);
    if (plain && !plain.caps.length && legal.length && legal[0].caps.length) return 'must-capture';
    if (legal.some((m) => m.path.length > p.length && pathKey(m.path.slice(0, p.length)) === k)) return 'finish-jump';
    if (plain && plain.caps.length) return 'max-capture';
    return 'illegal-move';
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    const k = pathKey(move.path);
    const mv = legalNow(state).find((m) => pathKey(m.path) === k);
    return commit(clone(state), playerId, mv, now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    const id = s.turn;
    s.timeouts[id] += 1;
    if (s.timeouts[id] >= FORFEIT_TIMEOUTS) return end(s, s.players.find((p) => p !== id), false, 'timeout');
    const moves = legalNow(s);
    const r = Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
    return commit(s, id, moves[Math.floor(r * moves.length)], now, true);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const [a, b] = state.players;
    return {
      winners: state.winner ? [state.winner] : [],
      draw: state.draw,
      scores: { [a]: state.winner === a ? 1 : state.draw ? 0.5 : 0, [b]: state.winner === b ? 1 : state.draw ? 0.5 : 0 },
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
