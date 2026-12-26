// Mine Sweep: 1 to 4 players race to clear the same seeded field, each on their own copy.
//
// Moves: { type: 'open', i }, { type: 'flag', i } (toggle), { type: 'chord', i } (open the cells
// around a number whose flags are all placed). Opening a mine costs a life; no lives left puts the
// player out. The first to open every safe cell wins. At the time limit, or when nobody can still
// play, the player still in with the most cleared wins (a tie is a draw). Alone there is no time
// limit (the clock counts up), as in the classic game.
//
// guessing 'never': the field is picked (seeded, from the first tap) so that logic alone clears it.
//
// The seed and the mine positions never leave the state before the match is over. A view holds only
// what the viewer has opened, plus a whole percent for each player.
import { SIZES, neighbours, layout } from './field.js';
import { logicClears } from './solver.js';

export const CODE = { hidden: -1, flag: -2, boom: 9, mine: 10, badFlag: 11 };

const OPTIONS = {
  difficulty: { values: ['easy', 'medium', 'hard'], default: 'easy' },
  lives: { values: [1, 3], default: 1 },
  time: { values: [3, 5, 10], default: 5 },
  guessing: { values: ['allowed', 'never'], default: 'allowed' },
};

// Tries before a no-guess field gives way to a plain one (each try is about half the time a hit).
export const NO_GUESS_TRIES = 60;

// The seed of this player's field: the match seed, or for 'never' the first of a fixed sequence of
// seeds whose field logic alone can clear from this first tap. Same tap, same field, for everyone.
export function fieldSeed(s, first) {
  if (s.options.guessing !== 'never') return s.seed;
  for (let k = 0; k < NO_GUESS_TRIES; k += 1) {
    const seed = (s.seed + Math.imul(k, 0x9e3779b9)) >>> 0;
    if (logicClears(layout(seed, first, s.w, s.h, s.mines), first, s.w, s.h, s.mines)) return seed;
  }
  return s.seed;
}

// The mine field of a player who has made the first tap.
export const fieldOf = (s, id) => {
  const b = s.boards[id];
  return layout(b.seed ?? s.seed, b.first, s.w, s.h, s.mines);
};

const clone = (s) => JSON.parse(JSON.stringify(s));

function finish(s) {
  s.phase = 'over';
}

const safeTotal = (s) => s.w * s.h - s.mines;

function cleared(b) {
  let k = 0;
  for (const c of b.cells) if (c >= 0 && c <= 8) k += 1;
  return k;
}

const percent = (s, id) => Math.floor((100 * cleared(s.boards[id])) / safeTotal(s));
const stillPlaying = (s) => s.active.some((id) => s.status[id] === 'playing');

// Opens a cell and everything a zero leads to. Returns false when it was a mine.
function reveal(s, b, field, start) {
  if (b.cells[start] !== CODE.hidden) return true;
  if (field.mine[start]) { b.cells[start] = CODE.boom; return false; }
  const stack = [start];
  while (stack.length) {
    const i = stack.pop();
    if (b.cells[i] !== CODE.hidden && i !== start) continue;
    b.cells[i] = field.num[i];
    if (field.num[i] === 0) {
      for (const j of neighbours(i, s.w, s.h)) if (b.cells[j] === CODE.hidden) stack.push(j);
    }
  }
  return true;
}

function chordTargets(s, b, i) {
  const n = b.cells[i];
  if (!(n >= 1 && n <= 8)) return null;
  const near = neighbours(i, s.w, s.h);
  const marked = near.filter((j) => b.cells[j] === CODE.flag || b.cells[j] === CODE.boom).length;
  if (marked !== n) return null;
  return near.filter((j) => b.cells[j] === CODE.hidden);
}

const rules = {
  id: 'minesweeper',
  minPlayers: 1,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options = {}, rng, now }) {
    const o = {};
    for (const [k, spec] of Object.entries(OPTIONS)) o[k] = spec.values.includes(options?.[k]) ? options[k] : spec.default;
    const { w, h, mines } = SIZES[o.difficulty];
    const ids = [...players];
    return {
      players: ids,
      active: [...ids],
      options: o,
      w,
      h,
      mines,
      seed: Math.floor(rng() * 4294967296) >>> 0,
      boards: Object.fromEntries(ids.map((p) => [p, { first: null, seed: null, cells: new Array(w * h).fill(CODE.hidden), lives: o.lives }])),
      status: Object.fromEntries(ids.map((p) => [p, 'playing'])), // playing | done | out | left
      phase: 'play',
      startedAt: now,
      endsAt: ids.length > 1 ? now + o.time * 60000 : null,
      finishedBy: null,
      forfeitWinner: null,
    };
  },

  view(state, playerId) {
    const s = state;
    const mine = playerId && s.players.includes(playerId) ? s.boards[playerId] : null;
    let cells = null;
    if (mine) {
      cells = [...mine.cells];
      if (s.phase === 'over' && mine.first !== null) {
        const field = fieldOf(s, playerId);
        cells = cells.map((c, i) => {
          if (c === CODE.hidden && field.mine[i]) return CODE.mine;
          if (c === CODE.flag && !field.mine[i]) return CODE.badFlag;
          return c;
        });
      }
    }
    const progress = {};
    const lives = {};
    for (const id of s.players) { progress[id] = percent(s, id); lives[id] = s.boards[id].lives; }
    return {
      game: 'minesweeper',
      phase: s.phase,
      difficulty: s.options.difficulty,
      guessing: s.options.guessing,
      w: s.w,
      h: s.h,
      mines: s.mines,
      maxLives: s.options.lives,
      players: [...s.players],
      active: [...s.active],
      status: { ...s.status },
      progress,
      lives,
      mine: mine ? { cells, started: mine.first !== null } : null,
      startedAt: s.startedAt,
      deadline: s.phase === 'over' ? null : s.endsAt,
      result: s.phase === 'over' ? rules.result(s) : null,
    };
  },

  actors(state) {
    if (state.phase !== 'play') return [];
    return state.active.filter((id) => state.status[id] === 'playing');
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.active.includes(playerId)) return 'not-in-game';
    if (state.status[playerId] !== 'playing') return 'finished';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    if (Object.keys(move).sort().join(',') !== 'i,type') return 'bad-move';
    if (!Number.isInteger(move.i) || move.i < 0 || move.i >= state.w * state.h) return 'bad-cell';
    const b = state.boards[playerId];
    const c = b.cells[move.i];
    if (move.type === 'open') {
      if (c === CODE.flag) return 'flagged';
      return c === CODE.hidden ? null : 'already-open';
    }
    if (move.type === 'flag') {
      if (b.first === null) return 'not-started';
      return c === CODE.hidden || c === CODE.flag ? null : 'already-open';
    }
    if (move.type === 'chord') {
      const t = chordTargets(state, b, move.i);
      return t && t.length ? null : 'no-chord';
    }
    return 'bad-move';
  },

  apply(state, playerId, move) {
    const s = clone(state);
    const b = s.boards[playerId];
    if (move.type === 'flag') {
      b.cells[move.i] = b.cells[move.i] === CODE.flag ? CODE.hidden : CODE.flag;
      return s;
    }
    if (b.first === null) {
      b.first = move.i;
      b.seed = fieldSeed(s, move.i);
    }
    const field = fieldOf(s, playerId);
    const targets = move.type === 'chord' ? chordTargets(s, b, move.i) : [move.i];
    for (const t of targets) {
      if (b.lives <= 0) break;
      if (!reveal(s, b, field, t)) b.lives -= 1;
    }
    if (b.lives <= 0) {
      s.status[playerId] = 'out';
      if (!stillPlaying(s)) finish(s);
    } else if (cleared(b) === safeTotal(s)) {
      s.status[playerId] = 'done';
      s.finishedBy = playerId;
      finish(s);
    }
    return s;
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.endsAt;
  },

  onDeadline(state, { now }) {
    if (state.phase === 'over' || state.endsAt === null || now < state.endsAt) return state;
    const s = clone(state);
    finish(s);
    return s;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const scores = Object.fromEntries(state.players.map((id) => [id, percent(state, id)]));
    if (state.forfeitWinner) return { winners: [state.forfeitWinner], draw: false, scores };
    if (state.finishedBy) return { winners: [state.finishedBy], draw: false, scores };
    if (!state.active.length) return { winners: [], draw: true, scores };
    // Alone against the field: there is no winner without a cleared field.
    if (state.players.length === 1) return { winners: [], draw: false, scores };
    const alive = state.active.filter((id) => state.status[id] !== 'out');
    const pool = alive.length ? alive : state.active;
    const best = Math.max(...pool.map((id) => scores[id]));
    const winners = pool.filter((id) => scores[id] === best);
    return { winners, draw: winners.length > 1, scores };
  },

  removePlayer(state, playerId) {
    if (state.phase === 'over' || !state.active.includes(playerId)) return state;
    const s = clone(state);
    s.active = s.active.filter((id) => id !== playerId);
    s.status[playerId] = 'left';
    if (s.players.length > 1 && s.active.length < 2) {
      s.forfeitWinner = s.active[0] || null;
      finish(s);
    } else if (!stillPlaying(s)) finish(s);
    return s;
  },
};

export { SIZES, neighbours, layout };
export default rules;
