// Carrom rules module. Pure, dependency-free, deterministic given rng and now.
// State is plain JSON. See games/README.md for the contract and physics.js for the board model.
//
// Simplified rules (two players, seated opposite):
// - Seat 1 plays white, seat 2 plays black. Breaks alternate between boards, white breaks first.
// - Pocketing one of your own pieces keeps your turn. Pocketing any of your opponent's pieces
//   counts for them and ends your turn.
// - Pocketing the striker is a foul: your turn ends, pieces of yours pocketed on that shot come
//   back to the centre, and so does one piece you pocketed earlier.
// - The queen must be covered: pocket one of your own pieces on the same shot or the next one.
//   Otherwise the queen goes back to the centre.
// - You cannot pocket the last piece of a colour while the queen is still uncovered; it comes back.
// - A board is won by the first player to pocket all of their pieces.

import {
  openingPieces, simulate, strikerFits, freeSpotNear, COIN_R, STRIKER_R, POCKET_R, POCKETS,
  BASE_Y, BASE_MIN, BASE_MAX, STRIKER, strikerStart,
} from './physics.js';

export const BOARD_PAUSE_MS = 3500;
export const MAX_ANIM_MS = 10000;
const OPTIONS = {
  match: { values: ['single', 'race2'], default: 'single' },
  shotTime: { values: [20, 30], default: 30 },
};
const COLOR_OF_SEAT = ['w', 'b'];

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  const v = typeof o.default === 'number' ? Number(raw) : raw;
  if (!o.values.includes(v)) throw new Error(`bad-option-${name}`);
  return v;
}

const clone = (s) => JSON.parse(JSON.stringify(s));
const q = (v, step) => Math.round(v / step) * step;
const quant = (move) => ({
  x: Math.round(q(move.x, 0.001) * 1000) / 1000,
  angle: Math.round(q(move.angle, 0.1) * 10) / 10,
  power: Math.round(q(move.power, 0.01) * 100) / 100,
});

const seatOf = (state, id) => state.players.indexOf(id);
const colorOf = (state, id) => COLOR_OF_SEAT[seatOf(state, id)];
const onBoard = (pieces, c) => pieces.filter((p) => p.c === c && !p.p).length;
const pocketedCount = (pieces, c) => pieces.filter((p) => p.c === c && p.p).length;
const other = (state, id) => state.players.find((p) => p !== id);
const winsNeeded = (state) => (state.options.match === 'race2' ? 2 : 1);

function startBoard(state, n, now) {
  state.boardNo = n;
  state.pieces = openingPieces();
  state.queen = { status: 'board', by: null }; // board | pending | covered
  state.turn = state.players[(n - 1) % 2];
  state.phase = 'play';
  state.shotNo = 0;
  state.lastShot = null;
  state.boardWinner = null;
  state.deadline = now + state.options.shotTime * 1000;
  return state;
}

function returnPiece(state, idx) {
  const p = state.pieces[idx];
  const [x, y] = freeSpotNear(state.pieces);
  p.x = x; p.y = y; p.p = false;
}

function finishMatch(state, winner) {
  state.phase = 'over';
  state.turn = null;
  state.deadline = null;
  state.winner = winner;
  return state;
}

// Run a validated, quantized shot and apply the rules.
function shoot(state, playerId, m, now, auto, withFrames = true) {
  const seat = seatOf(state, playerId);
  const mine = COLOR_OF_SEAT[seat];
  const theirs = COLOR_OF_SEAT[1 - seat];
  const before = state.pieces.map((p) => (p.p ? null : [p.x, p.y]));
  const sim = simulate(state.pieces, seat, m.x, m.angle, m.power, { frames: withFrames });
  if (!withFrames) sim.frames = [];

  const pieces = state.pieces;
  for (let i = 0; i < 19; i++) {
    const pos = sim.pos[i];
    if (pos) { pieces[i].x = pos[0]; pieces[i].y = pos[1]; }
    else if (!pieces[i].p) { pieces[i].p = true; pieces[i].x = null; pieces[i].y = null; }
  }
  const potted = sim.pocketed.filter((e) => e.i !== STRIKER).map((e) => e.i);
  const foul = sim.pocketed.some((e) => e.i === STRIKER);
  const own = potted.filter((i) => pieces[i].c === mine);
  const opp = potted.filter((i) => pieces[i].c === theirs);
  const queenNow = potted.includes(18);
  const returned = [];
  const events = [];
  const back = (i, why) => { returnPiece(state, i); returned.push(i); events.push({ type: 'returned', i, why }); };

  // Foul: own pieces from this shot come back, plus one pocketed earlier.
  if (foul) {
    events.push({ type: 'foul', by: playerId });
    for (const i of own) back(i, 'foul');
    const earlier = pieces.findIndex((p, i) => p.c === mine && p.p && !own.includes(i));
    if (earlier >= 0) back(earlier, 'penalty');
  }
  const ownKept = foul ? [] : own;

  // Queen.
  const q0 = state.queen;
  if (q0.status === 'pending' && q0.by === playerId) {
    if (ownKept.length > 0) { state.queen = { status: 'covered', by: playerId }; events.push({ type: 'covered', by: playerId }); }
    else { state.queen = { status: 'board', by: null }; back(18, 'uncovered'); }
  }
  if (queenNow) {
    if (foul) { state.queen = { status: 'board', by: null }; back(18, 'foul'); }
    else if (ownKept.length > 0) { state.queen = { status: 'covered', by: playerId }; events.push({ type: 'covered', by: playerId }); }
    else { state.queen = { status: 'pending', by: playerId }; events.push({ type: 'queen', by: playerId }); }
  }

  // Last piece of a colour while the queen is uncovered comes back.
  if (state.queen.status !== 'covered') {
    for (const c of [mine, theirs]) {
      if (onBoard(pieces, c) === 0) {
        const thisShot = potted.filter((i) => pieces[i].c === c && pieces[i].p);
        const idx = thisShot.length ? thisShot[thisShot.length - 1] : pieces.findIndex((p) => p.c === c && p.p);
        if (idx >= 0) back(idx, 'last-before-queen');
      }
    }
  }

  state.shotNo += 1;
  state.moves += 1;
  if (foul) state.fouls[playerId] += 1;
  const animMs = Math.min(MAX_ANIM_MS, Math.round(sim.frames.length * sim.frameMs));
  state.lastShot = {
    n: state.moves,
    by: playerId,
    seat,
    x: m.x, angle: m.angle, power: m.power,
    auto: !!auto,
    start: before.concat([strikerStart(seat, m.x)]),
    frames: sim.frames,
    frameMs: sim.frameMs,
    animMs,
    pocketed: sim.pocketed.map((e) => ({ i: e.i, pocket: e.pocket })),
    foul,
    returned,
    events,
  };

  // Board over?
  const mineLeft = onBoard(pieces, mine), theirsLeft = onBoard(pieces, theirs);
  let boardWinner = null;
  if (mineLeft === 0) boardWinner = playerId;
  else if (theirsLeft === 0) boardWinner = other(state, playerId);
  if (boardWinner) {
    state.boardWinner = boardWinner;
    state.boards[boardWinner] += 1;
    state.history.push({ board: state.boardNo, winner: boardWinner });
    if (state.boards[boardWinner] >= winsNeeded(state)) return finishMatch(state, boardWinner);
    state.phase = 'between';
    state.turn = null;
    state.deadline = now + animMs + BOARD_PAUSE_MS;
    return state;
  }

  const pendingMine = state.queen.status === 'pending' && state.queen.by === playerId;
  const keep = !foul && opp.length === 0 && (ownKept.length > 0 || pendingMine);
  if (pendingMine && !keep) {
    // The turn ends before a cover shot: the queen goes back.
    state.queen = { status: 'board', by: null };
    back(18, 'uncovered');
  }
  state.turn = keep ? playerId : other(state, playerId);
  state.deadline = now + animMs + state.options.shotTime * 1000;
  return state;
}

export function validateShot(state, playerId, move) {
  if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
  const keys = Object.keys(move).sort().join(',');
  if (keys !== 'angle,power,type,x') return 'bad-move';
  if (move.type !== 'shoot') return 'bad-move';
  for (const k of ['x', 'angle', 'power']) if (typeof move[k] !== 'number' || !Number.isFinite(move[k])) return 'bad-move';
  const m = quant(move);
  if (m.x < 0 || m.x > 1) return 'bad-position';
  if (m.angle < 0 || m.angle > 180) return 'bad-angle';
  if (m.power < 0.02 || m.power > 1) return 'bad-power';
  if (!strikerFits(state.pieces, seatOf(state, playerId), m.x)) return 'striker-blocked';
  return null;
}

// A gentle random shot for a timeout: straight-ish, medium-soft power, from a free spot.
function gentleShot(state, playerId, rng) {
  const r = () => Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
  const seat = seatOf(state, playerId);
  let x = null;
  for (let k = 0; k < 24 && x === null; k++) {
    const t = Math.round(r() * 1000) / 1000;
    if (strikerFits(state.pieces, seat, t)) x = t;
  }
  for (let k = 0; k <= 1000 && x === null; k += 5) if (strikerFits(state.pieces, seat, k / 1000)) x = k / 1000;
  if (x === null) x = 0.5; // cannot happen with 19 small pieces, but stay total
  return { x, angle: Math.round((60 + r() * 60) * 10) / 10, power: Math.round((0.3 + r() * 0.3) * 100) / 100 };
}

const game = {
  id: 'carrom',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options = {}, now = 0 }) {
    if (!Array.isArray(players) || players.length !== 2) throw new Error('bad-players');
    const [p0, p1] = players.map(String);
    if (p0 === p1) throw new Error('bad-players');
    const opts = { match: pickOption('match', options.match), shotTime: pickOption('shotTime', options.shotTime) };
    const state = {
      players: [p0, p1],
      options: opts,
      boards: { [p0]: 0, [p1]: 0 },
      fouls: { [p0]: 0, [p1]: 0 },
      timeouts: { [p0]: 0, [p1]: 0 },
      history: [],
      moves: 0,
      winner: null,
      left: null,
    };
    return startBoard(state, 1, now);
  },

  view(state) {
    // Nothing is hidden in carrom.
    const [p0, p1] = state.players;
    return {
      phase: state.phase,
      players: state.players.slice(),
      colors: { [p0]: 'w', [p1]: 'b' },
      seats: { [p0]: 0, [p1]: 1 },
      pieces: state.pieces.map((p) => (p.p ? { c: p.c, p: true } : { c: p.c, x: p.x, y: p.y })),
      pocketed: { [p0]: pocketedCount(state.pieces, 'w'), [p1]: pocketedCount(state.pieces, 'b') },
      queen: { ...state.queen },
      turn: state.turn,
      boardNo: state.boardNo,
      boards: { ...state.boards },
      boardsToWin: winsNeeded(state),
      match: state.options.match,
      shotTime: state.options.shotTime,
      shotNo: state.shotNo,
      lastShot: state.lastShot ? clone(state.lastShot) : null,
      fouls: { ...state.fouls },
      boardWinner: state.boardWinner,
      deadline: state.deadline,
      winner: state.winner,
      left: state.left,
      geo: { coinR: COIN_R, strikerR: STRIKER_R, pocketR: POCKET_R, pockets: POCKETS.map((p) => p.slice()), baseY: BASE_Y, baseMin: BASE_MIN, baseMax: BASE_MAX },
    };
  },

  actors(state) {
    return state.phase === 'play' && state.turn ? [state.turn] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.phase !== 'play') return 'board-over';
    if (state.turn !== playerId) return 'not-your-turn';
    return validateShot(state, playerId, move);
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    return shoot(clone(state), playerId, quant(move), now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    if (s.phase === 'between') return startBoard(s, s.boardNo + 1, now);
    const who = s.turn;
    s.timeouts[who] += 1;
    return shoot(s, who, gentleShot(s, who, rng), now, true);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    return { winners: state.winner ? [state.winner] : [], draw: false, scores: { ...state.boards } };
  },

  removePlayer(state, playerId) {
    if (state.phase === 'over' || !state.players.includes(playerId)) return state;
    const s = clone(state);
    s.left = playerId;
    return finishMatch(s, other(s, playerId));
  },
};

export default game;
export { quant as quantizeShot };

// Resolve a shot without recording frames (used by the bot to look ahead). The given state is not mutated.
export function resolveShot(state, playerId, move) {
  return shoot(clone(state), playerId, quant(move), 0, false, false);
}
