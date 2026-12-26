// Star Checkers (Chinese checkers on a six-pointed star, 121 holes). Pure, deterministic given rng and now.
//
// Geometry: cube coordinates (a, b, c) with a + b + c = 0. The star is the union of the two big
// triangles {a, b, c <= 4} and {a, b, c >= -4}. Holes are numbered 0..120 row by row (c ascending,
// top to bottom on screen), then left to right. Screen position (pointy-top): x = sqrt3 * (a + c / 2),
// y = 1.5 * c, so the point with c > 4 is at the bottom.
// The six points are numbered 0..5 clockwise on screen starting from the bottom; point p faces p + 3.
// Each player starts with 10 marbles in a home point and races them into the opposite point.
//
// Move: { type: 'move', path: [from, to] } for a step to a neighbouring empty hole, or
//       { type: 'move', path: [from, l1, l2, ...] } for a chain of jumps (each over one adjacent marble
//       of any colour into the empty hole straight beyond; no hole visited twice in one chain).

export const FORFEIT_TIMEOUTS = 3;   // missed turns in a row before a player is out
export const HOME_LIMIT = 30;        // after this many own turns, a marble still at home puts you out
export const TURN_CAP = 200;         // turns per player before the game is decided on marbles home
export const MAX_PATH = 60;

const OPTIONS = { turnTime: { values: [30, 60], default: 30 } };
const clone = (s) => JSON.parse(JSON.stringify(s));
const SQ3 = Math.sqrt(3);

// ---- geometry -----------------------------------------------------------------------------------
export const HOLES = [];        // [{ a, b, c, x, y }]
const AT = new Map();           // "a,c" -> index
for (let c = -8; c <= 8; c++) {
  for (let a = -8; a <= 8; a++) {
    const b = -a - c;
    const inStar = (a <= 4 && b <= 4 && c <= 4) || (a >= -4 && b >= -4 && c >= -4);
    if (!inStar) continue;
    AT.set(`${a},${c}`, HOLES.length);
    HOLES.push({ a, b, c, x: SQ3 * (a + c / 2), y: 1.5 * c });
  }
}
export const N_HOLES = HOLES.length; // 121
const idx = (a, c) => { const i = AT.get(`${a},${c}`); return i === undefined ? -1 : i; };

// Six directions in (da, dc); b follows.
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
// NB[i][d]: neighbour in direction d or -1. JUMP[i][d]: the hole two steps away or -1.
export const NB = HOLES.map((h) => DIRS.map(([da, dc]) => idx(h.a + da, h.c + dc)));
export const JUMP = HOLES.map((h) => DIRS.map(([da, dc]) => idx(h.a + 2 * da, h.c + 2 * dc)));

// Points: region s * coord[k] > 4, with k in a/b/c. Sorted clockwise on screen from the bottom.
const coordOf = (h, k) => (k === 0 ? h.a : k === 1 ? h.b : h.c);
const regions = [];
for (let k = 0; k < 3; k++) for (const s of [1, -1]) {
  const cells = [];
  for (let i = 0; i < N_HOLES; i++) if (s * coordOf(HOLES[i], k) > 4) cells.push(i);
  let x = 0, y = 0;
  for (const i of cells) { x += HOLES[i].x; y += HOLES[i].y; }
  const ang = ((Math.atan2(y, x) * 180) / Math.PI - 90 + 720) % 360;
  regions.push({ k, s, cells, ang });
}
regions.sort((p, q) => p.ang - q.ang);
// POINTS[p] = { k, s, cells } ; the tip of point p is the cell with s * coord[k] = 8.
export const POINTS = regions.map(({ k, s, cells }) => ({ k, s, cells }));
export const POINT_OF = new Array(N_HOLES).fill(-1);
POINTS.forEach((p, n) => { for (const i of p.cells) POINT_OF[i] = n; });
export const opposite = (p) => (p + 3) % 6;

export const SEATS = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5] };

// Distance still to travel for a marble of the player whose home is point p: 16 at the home tip,
// 0 at the far tip. Lateral: how far off the straight line between the two tips.
export function progressDist(p, i) {
  const { k, s } = POINTS[p];
  return s * coordOf(HOLES[i], k) + 8;
}
export function lateral(p, i) {
  const { k } = POINTS[p];
  const h = HOLES[i];
  const o = [0, 1, 2].filter((q) => q !== k);
  return Math.abs(coordOf(h, o[0]) - coordOf(h, o[1]));
}

// ---- moves --------------------------------------------------------------------------------------
// Every destination one marble at `from` can reach: [{ path }] (one shortest jump path per landing).
export function movesFrom(board, from) {
  const out = [];
  const nb = NB[from];
  for (let d = 0; d < 6; d++) {
    const n = nb[d];
    if (n >= 0 && board[n] === 0) out.push({ path: [from, n] });
  }
  const parent = new Int16Array(N_HOLES).fill(-2);
  parent[from] = -1;
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const q = queue[head];
    const nq = NB[q], jq = JUMP[q];
    for (let d = 0; d < 6; d++) {
      const over = nq[d], land = jq[d];
      // the moving marble has left `from`, so it can be neither jumped over nor blocking
      if (land < 0 || over === from || board[over] === 0) continue;
      if (parent[land] !== -2 || board[land] !== 0) continue;
      parent[land] = q;
      queue.push(land);
      const path = [land];
      for (let p = q; p !== -1; p = parent[p]) path.push(p);
      out.push({ path: path.reverse() });
    }
  }
  return out;
}

export function allMoves(board, slot) {
  const out = [];
  for (let i = 0; i < N_HOLES; i++) if (board[i] === slot) for (const m of movesFrom(board, i)) out.push(m);
  return out;
}

// Checks a path for the marble of `slot`. Returns null or an error code.
export function checkPath(board, slot, path) {
  const from = path[0];
  if (board[from] !== slot) return 'not-your-marble';
  if (path.length === 2) {
    const to = path[1];
    if (NB[from].includes(to)) return board[to] === 0 ? null : 'hole-taken';
  }
  const seen = new Set([from]);
  for (let i = 1; i < path.length; i++) {
    const q = path[i - 1], land = path[i];
    const d = JUMP[q].indexOf(land);
    if (d < 0) return 'illegal-move';
    const over = NB[q][d];
    if (over === from || board[over] === 0) return 'nothing-to-jump';
    if (land !== from && board[land] !== 0) return 'hole-taken';
    if (seen.has(land)) return 'illegal-move';
    seen.add(land);
  }
  return null;
}

// ---- state helpers ------------------------------------------------------------------------------
const slotOf = (s, id) => s.players.indexOf(id) + 1;
const active = (s) => s.players.filter((p) => !s.out.includes(p));
const homeOf = (s, id) => s.seats[id];
const targetOf = (s, id) => opposite(s.seats[id]);

export function inTarget(board, slot, target) {
  let n = 0;
  for (const i of POINTS[target].cells) if (board[i] === slot) n++;
  return n;
}
function targetFull(board, slot, target) {
  let own = 0;
  for (const i of POINTS[target].cells) { if (board[i] === 0) return false; if (board[i] === slot) own++; }
  return own > 0;
}
// True when a marble of `slot` is still at home and could leave (has a legal move). A home marble that
// other marbles have boxed in does not count: being trapped is not stalling.
function stallingAtHome(board, slot, home) {
  for (const i of POINTS[home].cells) if (board[i] === slot && movesFrom(board, i).length) return true;
  return false;
}

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  if (!o.values.includes(raw)) throw new Error(`bad-option-${name}`);
  return raw;
}

function end(s, winner, draw, reason) {
  s.phase = 'over';
  s.turn = null;
  s.deadline = null;
  s.winner = winner;
  s.draw = draw;
  s.reason = reason;
  return s;
}

function knockOut(s, id, why) {
  if (s.out.includes(id)) return;
  s.out.push(id);
  s.outReason[id] = why;
  const slot = slotOf(s, id);
  for (let i = 0; i < N_HOLES; i++) if (s.board[i] === slot) s.board[i] = 0;
}

function scoresOf(s) {
  const out = {};
  for (const id of s.players) out[id] = inTarget(s.board, slotOf(s, id), targetOf(s, id));
  return out;
}

function decideByCount(s, reason) {
  const live = active(s);
  const sc = scoresOf(s);
  let best = -1, who = [];
  for (const id of live) {
    if (sc[id] > best) { best = sc[id]; who = [id]; } else if (sc[id] === best) who.push(id);
  }
  return who.length === 1 ? end(s, who[0], false, reason) : end(s, null, true, reason);
}

// Hand the turn to the next player still in, clockwise. Players with no legal move pass.
function advance(s, fromId, now) {
  const order = s.players;
  let i = order.indexOf(fromId);
  s.passed = [];
  for (let n = 0; n < order.length * 2; n++) {
    i = (i + 1) % order.length;
    const id = order[i];
    if (s.out.includes(id)) continue;
    if (allMoves(s.board, slotOf(s, id)).length) {
      s.turn = id;
      s.deadline = now + s.options.turnTime * 1000;
      return s;
    }
    if (!s.passed.includes(id)) s.passed.push(id);
    else break;
  }
  return decideByCount(s, 'blocked');
}

function commit(s, id, path, now, auto) {
  const slot = slotOf(s, id);
  s.board[path[0]] = 0;
  s.board[path[path.length - 1]] = slot;
  s.moves += 1;
  s.turns[id] += 1;
  s.lastMove = { by: id, path: path.slice(), auto: !!auto };
  if (!auto) s.timeouts[id] = 0;
  if (targetFull(s.board, slot, targetOf(s, id))) return end(s, id, false, 'home');
  // A player who never leaves home would block the far side for ever (checked after every own turn
  // from the limit on, so a boxed-in marble that is later freed must still leave).
  if (s.turns[id] >= HOME_LIMIT && stallingAtHome(s.board, slot, homeOf(s, id))) {
    knockOut(s, id, 'stalled');
    const live = active(s);
    if (live.length === 1) return end(s, live[0], false, 'stalled');
    if (!live.length) return end(s, null, true, 'stalled');
  }
  if (active(s).every((p) => s.turns[p] >= TURN_CAP)) return decideByCount(s, 'turns');
  return advance(s, id, now);
}

const game = {
  id: 'starcheckers',
  minPlayers: 2,
  maxPlayers: 6,
  options: OPTIONS,

  setup({ players, options = {}, now = 0 }) {
    if (!Array.isArray(players) || players.length < 2 || players.length > 6) throw new Error('bad-players');
    const ids = players.map(String);
    if (new Set(ids).size !== ids.length) throw new Error('bad-players');
    const opts = { turnTime: pickOption('turnTime', options?.turnTime) };
    const seatList = SEATS[ids.length];
    const board = new Array(N_HOLES).fill(0);
    const seats = {}, turns = {}, timeouts = {};
    ids.forEach((id, n) => {
      seats[id] = seatList[n];
      turns[id] = 0;
      timeouts[id] = 0;
      for (const i of POINTS[seatList[n]].cells) board[i] = n + 1;
    });
    return {
      players: ids,
      seats,
      options: opts,
      board,
      phase: 'play',
      turn: ids[0],
      moves: 0,
      turns,
      timeouts,
      out: [],
      outReason: {},
      passed: [],
      lastMove: null,
      deadline: now + opts.turnTime * 1000,
      winner: null,
      draw: false,
      reason: null,
      left: null,
    };
  },

  // Nothing is hidden. `legal` lists one path per reachable hole for the player to move.
  view(state) {
    const play = state.phase === 'play' && state.turn;
    return {
      phase: state.phase,
      players: state.players.slice(),
      seats: { ...state.seats },
      board: state.board.slice(),
      turn: state.turn,
      turnTime: state.options.turnTime,
      legal: play ? allMoves(state.board, slotOf(state, state.turn)).map((m) => m.path) : [],
      home: scoresOf(state),
      turns: { ...state.turns },
      homeLimit: HOME_LIMIT,
      out: state.out.slice(),
      outReason: { ...state.outReason },
      passed: state.passed.slice(),
      moves: state.moves,
      lastMove: state.lastMove ? { ...state.lastMove, path: state.lastMove.path.slice() } : null,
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
    if (!state.players.includes(playerId) || state.out.includes(playerId)) return 'not-a-player';
    if (state.turn !== playerId) return 'not-your-turn';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const keys = Object.keys(move);
    if (keys.length !== 2 || move.type !== 'move' || !Array.isArray(move.path)) return 'bad-move';
    const p = move.path;
    if (p.length < 2 || p.length > MAX_PATH) return 'bad-move';
    for (const q of p) if (typeof q !== 'number' || !Number.isInteger(q) || q < 0 || q >= N_HOLES) return 'bad-hole';
    return checkPath(state.board, slotOf(state, playerId), p);
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    return commit(clone(state), playerId, move.path, now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over' || !state.turn) return state;
    const s = clone(state);
    const id = s.turn;
    s.timeouts[id] += 1;
    if (s.timeouts[id] >= FORFEIT_TIMEOUTS) {
      knockOut(s, id, 'timeout');
      s.lastMove = null;
      const live = active(s);
      if (live.length === 1) return end(s, live[0], false, 'timeout');
      return advance(s, id, now);
    }
    const moves = allMoves(s.board, slotOf(s, id));
    if (!moves.length) return advance(s, id, now);
    const r = Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
    return commit(s, id, moves[Math.floor(r * moves.length)].path, now, true);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    return { winners: state.winner ? [state.winner] : [], draw: !!state.draw, scores: scoresOf(state) };
  },

  removePlayer(state, playerId, { now = 0 } = {}) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.out.includes(playerId)) return state;
    const s = clone(state);
    s.left = playerId;
    knockOut(s, playerId, 'left');
    const live = active(s);
    if (live.length === 1) return end(s, live[0], false, 'left');
    if (!live.length) return end(s, null, true, 'left');
    if (s.turn === playerId) return advance(s, playerId, now);
    return s;
  },
};

export default game;
