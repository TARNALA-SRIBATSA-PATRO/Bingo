// Chaupar (Pachisi) rules module. Pure, dependency-free, deterministic given rng and now.
// State is plain JSON. See games/README.md for the contract.
//
// The cloth is a cross of four arms, each 3 squares wide and 8 long, around the central charkoni,
// drawn on a 19 x 19 grid (centre block columns/rows 8..10). Arm 0 is the bottom (south) arm; the
// other arms are quarter turns counter-clockwise on screen (south -> east -> north -> west).
//
// Piece positions are relative to the owner's arm:
//   -1       waiting in the charkoni (not yet entered)
//   0..7     down the middle column of the owner's arm, from the charkoni outward
//   8..74    counter-clockwise round the outer columns of every arm (67 squares)
//   75..82   back up the middle column of the owner's arm
//   83       home (back in the charkoni, finished)
//
// Throws: six (or seven) cowrie shells; the number landing mouth up gives the value. The tables are
// the traditional ones (see THROWS). A grace throw (6, 10 or 25 with six shells; 10, 25 or 30 with
// seven) lets a waiting piece enter, and the thrower throws again. A capture also earns another throw.
// Castle squares (marked with a cross) are safe: no capture there, and no one may land on a castle
// held by an opponent. A piece must reach home with an exact throw; as no throw is below 2, a piece
// may not stop on the last square before home (it could never leave it).

export const BASE = -1;
export const HOME = 83;
export const LAST = 82;
export const RETURN_FROM = 75; // first square of the return run up the owner's own middle column
export const AWAY_AFTER = 3;
export const AWAY_MS = 2500;
export const N = 19;

// Mouths up -> value. Six shells: 0 up = 25, 1 up = 10, 2..6 up = face value.
// Seven shells (a common chaupar count): 0 = 7, 1 = 10, 2..4 = face, 5 = 25, 6 = 30, 7 = 14.
export const THROWS = {
  6: { values: [25, 10, 2, 3, 4, 5, 6], grace: [6, 10, 25] },
  7: { values: [7, 10, 2, 3, 4, 25, 30, 14], grace: [10, 25, 30] },
};

// Probability of each value for n fair shells (binomial), for bots and tests.
export function throwOdds(n) {
  const t = THROWS[n];
  const out = new Map();
  let c = 1;
  for (let k = 0; k <= n; k++) {
    const p = c / 2 ** n;
    out.set(t.values[k], (out.get(t.values[k]) || 0) + p);
    c = (c * (n - k)) / (k + 1);
  }
  return out;
}

const OPTIONS = {
  pieces: { values: [4, 2], default: 4 },
  shells: { values: [6, 7], default: 6 },
  teams: { values: ['off', 'on'], default: 'off' },
  turnTime: { values: [15, 30], default: 15 },
};

export const ARMS_FOR = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };

// ---------- geometry ----------
// Quarter turn counter-clockwise on screen about the centre: south arm -> east arm.
export const rotCell = ([x, y], k = 1) => {
  let p = [x, y];
  for (let i = 0; i < ((k % 4) + 4) % 4; i++) p = [p[1], 18 - p[0]];
  return p;
};
const SOUTH_SEG = [
  ...[11, 12, 13, 14, 15, 16, 17, 18].map((y) => [8, y]),
  [9, 18],
  ...[18, 17, 16, 15, 14, 13, 12, 11].map((y) => [10, y]),
];
export const CYCLE = [0, 1, 2, 3].flatMap((k) => SOUTH_SEG.map((c) => rotCell(c, k))); // 68 squares
const MID = [11, 12, 13, 14, 15, 16, 17, 18].map((y) => [9, y]); // outward

// PATHS[arm][pos] = [x, y] for pos 0..82.
export const PATHS = [0, 1, 2, 3].map((k) => {
  const out = MID.map((c) => rotCell(c, k));
  for (let i = 0; i < 67; i++) out.push(CYCLE[(17 * k + 9 + i) % 68]);
  for (let i = MID.length - 1; i >= 0; i--) out.push(rotCell(MID[i], k));
  return out;
});
export const cellKey = ([x, y]) => x * N + y;
const PATH_KEYS = PATHS.map((p) => p.map(cellKey));
export const CASTLES = [0, 1, 2, 3].flatMap((k) => [[9, 18], [8, 15], [10, 15]].map((c) => rotCell(c, k)));
const CASTLE_SET = new Set(CASTLES.map(cellKey));
export const isCastle = (key) => CASTLE_SET.has(key);

export function cellOf(arm, pos) {
  return pos >= 0 && pos <= LAST ? PATH_KEYS[arm][pos] : null;
}

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  const v = typeof o.default === 'number' ? Number(raw) : raw;
  if (!o.values.includes(v)) throw new Error(`bad-option-${name}`);
  return v;
}

const clone = (s) => JSON.parse(JSON.stringify(s));
const unit = (rng) => Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);

// ---------- rules helpers (shared with the bot; work on state or view) ----------

export const friends = (st, a, b) => a === b || (!!st.team && st.team[a] !== undefined && st.team[a] === st.team[b]);

// Where piece `i` of `pid` would land with `value` and `grace`; null if it cannot move.
export function landing(st, pid, i, value, grace) {
  const p = st.pieces[pid][i];
  if (p === HOME) return null;
  if (p === BASE) return grace ? 0 : null;
  const to = p + value;
  if (to > HOME || to === LAST) return null; // no throw is below 2, so no piece may wait next to home
  if (to === HOME) return to;
  const key = cellOf(st.arms[pid], to);
  if (isCastle(key)) {
    for (const q of st.players) {
      if (friends(st, pid, q) || !st.pieces[q]) continue;
      const arm = st.arms[q];
      if (st.pieces[q].some((x) => cellOf(arm, x) === key)) return null; // castle held by an opponent
    }
  }
  return to;
}

// Opponent pieces taken by landing on relative `to`.
export function capturesAt(st, pid, to) {
  const key = cellOf(st.arms[pid], to);
  if (key === null || isCastle(key)) return [];
  const out = [];
  for (const q of st.players) {
    if (friends(st, pid, q) || !st.pieces[q]) continue;
    const arm = st.arms[q];
    st.pieces[q].forEach((x, j) => { if (cellOf(arm, x) === key) out.push({ player: q, piece: j, from: x }); });
  }
  return out;
}

// Legal piece indexes for a throw. Pieces on the same square (and all waiting pieces) are the same
// move, so only the first of each is listed.
export function legalPieces(st, pid, value, grace) {
  const toks = st.pieces[pid];
  const out = [];
  const seen = new Set();
  if (!toks) return out;
  for (let i = 0; i < toks.length; i++) {
    if (seen.has(toks[i])) continue;
    if (landing(st, pid, i, value, grace) === null) continue;
    seen.add(toks[i]);
    out.push(i);
  }
  return out;
}

// Medium bot and timeouts: capture > home > safe run > enter > move the leader, avoiding nothing.
export function simpleChoice(st, pid, legal, value, grace) {
  let best = legal[0], bestS = -Infinity;
  for (const i of legal) {
    const p = st.pieces[pid][i];
    const to = landing(st, pid, i, value, grace);
    let sc = p === BASE ? 50 : p;
    if (to === HOME) sc += 1000;
    else if (capturesAt(st, pid, to).length) sc += 2000;
    else if (p < RETURN_FROM && to >= RETURN_FROM) sc += 500;
    else if (isCastle(cellOf(st.arms[pid], to))) sc += 120;
    if (sc > bestS) { bestS = sc; best = i; }
  }
  return best;
}

const progress = (toks) => (toks || []).reduce((a, p) => a + (p === BASE ? 0 : p + 1), 0);
const done = (toks) => !!toks && toks.every((p) => p === HOME);

function finishedSide(s, pid) {
  if (!s.team) return done(s.pieces[pid]);
  return s.players.filter((q) => s.team[q] === s.team[pid] && !s.gone[q]).every((q) => done(s.pieces[q]));
}

const canPlay = (s, pid) => !s.gone[pid] && s.pieces[pid] && !done(s.pieces[pid]);

function endGame(s, winners) {
  s.phase = 'over';
  s.turn = null;
  s.legal = [];
  s.deadline = null;
  s.winners = winners;
  return s;
}

function startTurn(s, pid, now) {
  s.turn = pid;
  s.phase = 'throw';
  s.legal = [];
  s.throw = null;
  s.deadline = now + (s.away[pid] ? AWAY_MS : s.options.turnTime * 1000);
  return s;
}

function nextTurn(s, now) {
  s.extra = 0;
  const n = s.players.length;
  const idx = s.players.indexOf(s.turn);
  for (let k = 1; k <= n; k++) {
    const pid = s.players[(idx + k) % n];
    if (canPlay(s, pid)) return startTurn(s, pid, now);
  }
  return endGame(s, []);
}

function doThrow(s, pid, rng, now, auto) {
  const n = s.options.shells;
  const shells = [];
  for (let k = 0; k < n; k++) shells.push(unit(rng) < 0.5 ? 1 : 0);
  const up = shells.reduce((a, b) => a + b, 0);
  const value = THROWS[n].values[up];
  const grace = THROWS[n].grace.includes(value);
  s.throwSeq += 1;
  s.throw = { value, grace };
  s.lastThrow = { by: pid, shells, value, grace, seq: s.throwSeq, ...(auto ? { auto: true } : {}) };
  const legal = legalPieces(s, pid, value, grace);
  if (!legal.length) {
    s.lastThrow.pass = true;
    if (grace) return startTurn(s, pid, now);
    return nextTurn(s, now);
  }
  if (legal.length === 1) return doMove(s, pid, legal[0], now, true);
  s.phase = 'move';
  s.legal = legal;
  s.deadline = now + (s.away[pid] ? AWAY_MS : s.options.turnTime * 1000);
  return s;
}

function doMove(s, pid, piece, now, auto) {
  const { value, grace } = s.throw;
  const from = s.pieces[pid][piece];
  const to = landing(s, pid, piece, value, grace);
  const captured = to < HOME ? capturesAt(s, pid, to) : [];
  s.pieces[pid][piece] = to;
  for (const c of captured) s.pieces[c.player][c.piece] = BASE;
  if (s.stats?.[pid]) {
    s.stats[pid].cap += captured.length;
    for (const c of captured) if (s.stats[c.player]) s.stats[c.player].lost += 1;
  }
  s.moveSeq += 1;
  s.lastMove = { seq: s.moveSeq, by: pid, piece, from, to, value, enter: from === BASE, captured, ...(auto ? { auto: true } : {}) };
  s.legal = [];
  s.throw = null;
  if (done(s.pieces[pid]) && !s.ranks.includes(pid)) s.ranks.push(pid);
  if (finishedSide(s, pid)) {
    const winners = s.team ? s.players.filter((q) => s.team[q] === s.team[pid]) : [pid];
    return endGame(s, winners);
  }
  if (!canPlay(s, pid)) return nextTurn(s, now); // finished in team play: partner keeps going
  if (grace || captured.length) { s.extra += 1; return startTurn(s, pid, now); }
  return nextTurn(s, now);
}

// Unvalidated, mutating step for offline training and simulations only (tools/train-chaupar.mjs).
export function stepInPlace(s, pid, move, rng, now = 0) {
  if (move.type === 'throw') return doThrow(s, pid, rng, now, false);
  return doMove(s, pid, move.piece, now, false);
}

const isObj = (m) => m && typeof m === 'object' && !Array.isArray(m);

const game = {
  id: 'chaupar',
  minPlayers: 2,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options = {}, now = 0 }) {
    if (!Array.isArray(players) || players.length < 2 || players.length > 4) throw new Error('bad-players');
    const ids = players.map(String);
    if (new Set(ids).size !== ids.length) throw new Error('bad-players');
    const opts = {
      pieces: pickOption('pieces', options.pieces),
      shells: pickOption('shells', options.shells),
      teams: pickOption('teams', options.teams),
      turnTime: pickOption('turnTime', options.turnTime),
    };
    if (ids.length !== 4) opts.teams = 'off'; // partners only with four players
    const armList = ARMS_FOR[ids.length];
    const arms = {}, pieces = {}, timeouts = {}, away = {}, gone = {}, stats = {};
    ids.forEach((id, i) => {
      arms[id] = armList[i];
      pieces[id] = new Array(opts.pieces).fill(BASE);
      timeouts[id] = 0; away[id] = false; gone[id] = false;
      stats[id] = { cap: 0, lost: 0 };
    });
    // Partners sit opposite: arms 0 + 2 and 1 + 3.
    const team = opts.teams === 'on' ? Object.fromEntries(ids.map((id) => [id, arms[id] % 2])) : null;
    const s = {
      players: ids, arms, team, pieces, options: opts,
      turn: ids[0], phase: 'throw', throw: null, legal: [], extra: 0,
      throwSeq: 0, moveSeq: 0, lastThrow: null, lastMove: null,
      ranks: [], winners: null, timeouts, away, gone, deadline: null, stats,
    };
    return startTurn(s, ids[0], now);
  },

  view(state) {
    // Nothing is hidden in Chaupar.
    const pieces = {};
    for (const p of state.players) pieces[p] = state.pieces[p] ? state.pieces[p].slice() : null;
    return {
      phase: state.phase,
      players: state.players.slice(),
      arms: { ...state.arms },
      team: state.team ? { ...state.team } : null,
      pieces,
      turn: state.turn,
      throw: state.throw ? { ...state.throw } : null,
      legal: state.legal.slice(),
      extra: state.extra,
      throwSeq: state.throwSeq,
      lastThrow: state.lastThrow ? JSON.parse(JSON.stringify(state.lastThrow)) : null,
      lastMove: state.lastMove ? JSON.parse(JSON.stringify(state.lastMove)) : null,
      ranks: state.ranks.slice(),
      winners: state.winners ? state.winners.slice() : null,
      shells: state.options.shells,
      pieceCount: state.options.pieces,
      teams: state.options.teams,
      turnTime: state.options.turnTime,
      deadline: state.deadline,
      away: { ...state.away },
      gone: { ...state.gone },
      // Per player counts for the end screen: pieces captured and lost.
      stats: state.stats ? JSON.parse(JSON.stringify(state.stats)) : null,
    };
  },

  actors(state) {
    return (state.phase === 'throw' || state.phase === 'move') && state.turn ? [state.turn] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId) || state.gone[playerId]) return 'not-a-player';
    if (state.turn !== playerId) return 'not-your-turn';
    if (!isObj(move)) return 'bad-move';
    const keys = Object.keys(move);
    if (move.type === 'throw') {
      if (keys.length !== 1) return 'bad-move';
      if (state.phase !== 'throw') return 'not-throw-phase';
      return null;
    }
    if (move.type === 'move') {
      if (keys.length !== 2 || !('piece' in move)) return 'bad-move';
      if (state.phase !== 'move') return 'throw-first';
      const t = move.piece;
      if (typeof t !== 'number' || !Number.isInteger(t) || t < 0 || t >= state.options.pieces) return 'bad-piece';
      if (!state.legal.includes(t)) return 'piece-cannot-move';
      return null;
    }
    return 'bad-move';
  },

  apply(state, playerId, move, { rng = () => 0, now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    const s = clone(state);
    s.timeouts[playerId] = 0;
    s.away[playerId] = false;
    if (move.type === 'throw') return doThrow(s, playerId, rng, now, false);
    return doMove(s, playerId, move.piece, now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  // Turn timeout: throw for the player, then play the simple choice. Three in a row mark them away.
  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over' || !state.turn) return state;
    let s = clone(state);
    const pid = s.turn;
    s.timeouts[pid] += 1;
    if (s.timeouts[pid] >= AWAY_AFTER) s.away[pid] = true;
    if (s.phase === 'throw') {
      const seq = s.moveSeq;
      s = doThrow(s, pid, rng, now, true);
      if (s.phase !== 'move' || s.turn !== pid || s.moveSeq !== seq) return s;
    }
    const piece = simpleChoice(s, pid, s.legal, s.throw.value, s.throw.grace);
    return doMove(s, pid, piece, now, true);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const scores = {};
    for (const p of state.players) scores[p] = (state.pieces[p] || []).filter((x) => x === HOME).length;
    return { winners: (state.winners || []).slice(), draw: false, scores };
  },

  removePlayer(state, playerId, { now = 0 } = {}) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.gone[playerId]) return state;
    const s = clone(state);
    s.gone[playerId] = true;
    s.pieces[playerId] = null;
    // Sides still in the game: a team counts while one partner remains.
    const sideOf = (q) => (s.team ? 't' + s.team[q] : q);
    const left = s.players.filter((q) => !s.gone[q]);
    const sides = new Set(left.map(sideOf));
    if (sides.size <= 1) {
      const winners = left.length ? (s.team ? s.players.filter((q) => sideOf(q) === sideOf(left[0])) : left) : [];
      return endGame(s, winners);
    }
    if (s.team) {
      // A team whose remaining partner already finished wins.
      for (const q of left) if (finishedSide(s, q)) return endGame(s, s.players.filter((x) => sideOf(x) === sideOf(q)));
    }
    if (s.turn === playerId) return nextTurn(s, now);
    return s;
  },
};

export default game;
