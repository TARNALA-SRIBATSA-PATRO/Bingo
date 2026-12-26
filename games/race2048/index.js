// Number Merge Race: 2-4 players slide and merge tiles on their own 4x4 boards at the same time.
//
// Every board starts from the same seed, so everyone sees the same spawn sequence: each board keeps
// its own mulberry32 stream (`rs`) that advances only when that board spawns a tile, so a spawn depends
// only on that player's own move history. Nothing is hidden in a race; the view shows every board.
//
// Move: { type: 'slide', dir: 'up' | 'down' | 'left' | 'right' }. Everyone who is still playing may
// move at any time. First to reach the target tile wins at once. At time up the highest score wins,
// ties broken by the highest tile, then it is a draw. A player with no legal move is out and keeps
// their score.

export const SIZE = 4;
export const DIRS = ['up', 'down', 'left', 'right'];
export const TARGETS = [512, 1024, 2048];
export const DURATIONS = [2, 3, 5];

// LINES[dir][k] = the 4 cell indices of line k, ordered from the edge the tiles slide toward.
export const LINES = {};
{
  const idx = (r, c) => r * SIZE + c;
  const mk = (f) => Array.from({ length: SIZE }, (_, k) => Array.from({ length: SIZE }, (_, j) => f(k, j)));
  LINES.left = mk((k, j) => idx(k, j));
  LINES.right = mk((k, j) => idx(k, SIZE - 1 - j));
  LINES.up = mk((k, j) => idx(j, k));
  LINES.down = mk((k, j) => idx(SIZE - 1 - j, k));
}

// Slide a flat 16-cell grid. Returns { grid, score, moved, moves } where moves lists every tile that
// had a value: { from, to, merged } (a merge yields two entries with the same `to`).
export function slide(grid, dir) {
  const lines = LINES[dir];
  const out = new Array(16).fill(0);
  const moves = [];
  let score = 0;
  let moved = false;
  for (let k = 0; k < SIZE; k++) {
    const L = lines[k];
    let w = 0; // next free slot
    let last = -1; // slot of the last written tile while it can still merge
    for (let j = 0; j < SIZE; j++) {
      const v = grid[L[j]];
      if (!v) continue;
      if (last >= 0 && out[L[last]] === v) {
        out[L[last]] = v * 2;
        score += v * 2;
        moves.push({ from: L[j], to: L[last], merged: true });
        last = -1;
        moved = true;
      } else {
        out[L[w]] = v;
        moves.push({ from: L[j], to: L[w], merged: false });
        if (L[w] !== L[j]) moved = true;
        last = w;
        w++;
      }
    }
  }
  return { grid: out, score, moved, moves };
}

export function canMove(grid) {
  for (let i = 0; i < 16; i++) {
    if (!grid[i]) return true;
    const r = i >> 2;
    const c = i & 3;
    if (c < 3 && grid[i] === grid[i + 1]) return true;
    if (r < 3 && grid[i] === grid[i + 4]) return true;
  }
  return false;
}

function step(s) {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, s];
}

// Pure spawn: returns [grid, rs]. A full grid is returned unchanged.
export function spawn(grid, rs) {
  const empty = [];
  for (let i = 0; i < 16; i++) if (!grid[i]) empty.push(i);
  if (!empty.length) return [grid, rs];
  let r1;
  let r2;
  [r1, rs] = step(rs);
  [r2, rs] = step(rs);
  const g = grid.slice();
  g[empty[Math.floor(r1 * empty.length)]] = r2 < 0.9 ? 2 : 4;
  return [g, rs];
}

const bestOf = (g) => g.reduce((a, b) => (b > a ? b : a), 0);

function pick(options, key, allowed, dflt) {
  const v = options && options[key];
  return allowed.includes(v) ? v : dflt;
}

function compare(state, a, b) {
  const x = state.boards[a];
  const y = state.boards[b];
  return y.score - x.score || y.best - x.best;
}

function finish(state, reason, winnerId) {
  const ids = state.players;
  let winners;
  if (winnerId) winners = [winnerId];
  else {
    let cand = ids.filter((id) => !state.boards[id].left);
    if (!cand.length) cand = ids.slice();
    cand.sort((a, b) => compare(state, a, b));
    winners = cand.filter((id) => compare(state, cand[0], id) === 0);
  }
  return { ...state, over: true, reason, winners };
}

const livePlayers = (state) => state.players.filter((id) => !state.boards[id].left);

export default {
  id: 'race2048',
  minPlayers: 2,
  maxPlayers: 4,
  options: {
    duration: { values: DURATIONS, default: 3 },
    target: { values: TARGETS, default: 1024 },
  },

  setup({ players, options, rng, now }) {
    const duration = pick(options, 'duration', DURATIONS, 3);
    const target = pick(options, 'target', TARGETS, 1024);
    const seed = Math.floor(rng() * 4294967296) | 0;
    let grid = new Array(16).fill(0);
    let rs = seed;
    [grid, rs] = spawn(grid, rs);
    [grid, rs] = spawn(grid, rs);
    const boards = {};
    for (const id of players) boards[id] = { grid: grid.slice(), rs, score: 0, best: bestOf(grid), moves: 0, out: false, left: false };
    return {
      players: players.slice(),
      opts: { duration, target },
      startedAt: now,
      endsAt: now + duration * 60000,
      boards,
      over: false,
      reason: null,
      winners: [],
    };
  },

  view(state, playerId) {
    const boards = {};
    for (const id of state.players) {
      const b = state.boards[id];
      boards[id] = { grid: b.grid.slice(), score: b.score, best: b.best, moves: b.moves, out: b.out, left: b.left };
    }
    return {
      players: state.players.slice(),
      me: state.players.includes(playerId) ? playerId : null,
      opts: { ...state.opts },
      startedAt: state.startedAt,
      endsAt: state.endsAt,
      durationMs: state.opts.duration * 60000,
      boards,
      over: state.over,
      reason: state.reason,
      winners: state.winners.slice(),
    };
  },

  actors(state) {
    if (state.over) return [];
    return state.players.filter((id) => !state.boards[id].out && !state.boards[id].left);
  },

  validate(state, playerId, move) {
    if (state.over) return 'game-over';
    if (typeof playerId !== 'string' || !Object.prototype.hasOwnProperty.call(state.boards, playerId)) return 'not-in-game';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    if (move.type !== 'slide' || typeof move.dir !== 'string' || !DIRS.includes(move.dir)) return 'bad-move';
    const b = state.boards[playerId];
    if (b.left) return 'not-in-game';
    if (b.out) return 'no-moves';
    if (!slide(b.grid, move.dir).moved) return 'no-change';
    return null;
  },

  apply(state, playerId, move, ctx) {
    const err = this.validate(state, playerId, move);
    if (err) return state;
    const now = ctx && ctx.now;
    if (typeof now === 'number' && now >= state.endsAt) return finish(state, 'time');
    const b = state.boards[playerId];
    const r = slide(b.grid, move.dir);
    const [grid, rs] = spawn(r.grid, b.rs);
    const nb = {
      grid,
      rs,
      score: b.score + r.score,
      best: Math.max(b.best, bestOf(grid)),
      moves: b.moves + 1,
      out: !canMove(grid),
      left: false,
    };
    const next = { ...state, boards: { ...state.boards, [playerId]: nb } };
    if (nb.best >= state.opts.target) return finish(next, 'target', playerId);
    if (next.players.every((id) => next.boards[id].out || next.boards[id].left)) return finish(next, 'blocked');
    return next;
  },

  deadline(state) {
    return state.over ? null : state.endsAt;
  },

  onDeadline(state, ctx) {
    if (state.over) return state;
    if (ctx && typeof ctx.now === 'number' && ctx.now < state.endsAt) return state;
    return finish(state, 'time');
  },

  result(state) {
    if (!state.over) return null;
    const scores = {};
    for (const id of state.players) scores[id] = state.boards[id].score;
    return { winners: state.winners.slice(), draw: state.winners.length !== 1, scores };
  },

  removePlayer(state, playerId) {
    if (state.over || !state.boards[playerId] || state.boards[playerId].left) return state;
    const next = { ...state, boards: { ...state.boards, [playerId]: { ...state.boards[playerId], left: true, out: true } } };
    const live = livePlayers(next);
    if (live.length <= 1) return finish(next, 'left', live[0]);
    if (next.players.every((id) => next.boards[id].out || next.boards[id].left)) return finish(next, 'blocked');
    return next;
  },
};
