// Brainvita (peg solitaire with marbles). A marble jumps a neighbour into an empty hole and the
// jumped marble is removed; the fewer marbles left when no jump remains, the better.
//
// One player: solo, with undo and restart. When stuck with more than the perfect finish the game
// stays open until the player takes a jump back, starts again or ends it ({ type: 'done' }).
// Two to four players: a race. Everyone gets the same start and plays their own copy at the same
// time. Fewest marbles wins; a tie goes to whoever got there first. Others see only counts.
//
// Moves: { type: 'jump', from, to } | { type: 'done' } | solo only: { type: 'undo' } { type: 'restart' }.
import { SHAPES, BOARDS, startCells, isJump, applyJump, hasJump, countMarbles } from './shapes.js';
import POLICY from './policy.json' with { type: 'json' };

export const TIMES = [5, 10];
export const STARTS = ['centre', 'random'];

// Start holes from which one marble can be reached on this board (the random pool).
export const startPool = (board) => POLICY.boards[board].left.flatMap((left, h) => (left === 1 ? [h] : []));

// { best: fewest marbles known to be possible, finish: hole the perfect last marble must be in, or
//   -1 when it cannot end where it started and any hole counts }.
export function goalFor(board, startHole) {
  const e = POLICY.boards[board];
  return { best: e.left[startHole], finish: e.finish[startHole] };
}

export const RATINGS = ['genius', 'brilliant', 'clever', 'sharp', 'steady', 'close', 'practise'];

export function ratingOf(cells, finish) {
  const left = countMarbles(cells);
  if (left === 1) return finish < 0 || cells[finish] === '1' ? 'genius' : 'brilliant';
  return RATINGS[Math.min(6, left)];
}

const pick = (options, key, allowed, dflt) => (allowed.includes(options && options[key]) ? options[key] : dflt);

const shapeOf = (state) => SHAPES[state.opts.board];

const finishedAll = (state) => state.players.every((id) => state.boards[id].done || state.boards[id].gone);

function finish(state, reason, now) {
  const at = typeof now === 'number' ? now : state.startedAt;
  const boards = {};
  for (const id of state.players) {
    const b = state.boards[id];
    boards[id] = b.done ? b : { ...b, done: true, doneAt: state.endsAt !== null ? Math.min(at, state.endsAt) : at };
  }
  let winners = [];
  const here = state.players.filter((id) => !boards[id].gone);
  if (state.solo) {
    if (here.length && countMarbles(boards[here[0]].cells) === 1) winners = here;
  } else if (here.length === 1) {
    winners = here;
  } else {
    const rank = (id) => [countMarbles(boards[id].cells), boards[id].doneAt];
    const sorted = here.slice().sort((a, b) => rank(a)[0] - rank(b)[0] || rank(a)[1] - rank(b)[1]);
    winners = sorted.filter((id) => rank(id)[0] === rank(sorted[0])[0] && rank(id)[1] === rank(sorted[0])[1]);
  }
  return { ...state, boards, over: true, reason, winners, finishedAt: at };
}

export default {
  id: 'brainvita',
  minPlayers: 1,
  maxPlayers: 4,
  options: {
    board: { values: BOARDS, default: 'english' },
    start: { values: STARTS, default: 'centre' },
    time: { values: TIMES, default: 5 },
  },

  setup({ players, options, rng, now }) {
    const opts = {
      board: pick(options, 'board', BOARDS, 'english'),
      start: pick(options, 'start', STARTS, 'centre'),
      time: pick(options, 'time', TIMES, 5),
    };
    const shape = SHAPES[opts.board];
    let startHole = shape.centre;
    if (opts.start === 'random') {
      const pool = startPool(opts.board);
      startHole = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
    }
    const solo = players.length === 1;
    const cells = startCells(shape, startHole);
    const boards = {};
    for (const id of players) boards[id] = { cells, history: [], done: false, gone: false, doneAt: null };
    return {
      players: players.slice(),
      opts,
      solo,
      startHole,
      startedAt: now,
      endsAt: solo ? null : now + opts.time * 60000,
      boards,
      over: false,
      reason: null,
      winners: [],
      finishedAt: null,
    };
  },

  view(state, playerId) {
    const shape = shapeOf(state);
    const goal = goalFor(state.opts.board, state.startHole);
    const seated = state.players.includes(playerId);
    const boards = {};
    for (const id of state.players) {
      const b = state.boards[id];
      // Counts only: everyone has the same start, so another player's marbles would give away a line.
      boards[id] = { left: countMarbles(b.cells), moves: b.history.length, done: b.done, gone: b.gone, doneAt: b.doneAt };
    }
    let mine = null;
    if (seated) {
      const b = state.boards[playerId];
      const last = b.history[b.history.length - 1];
      mine = {
        ...boards[playerId],
        cells: b.cells,
        last: last ? last.slice() : null,
        stuck: !hasJump(shape, b.cells),
        rating: ratingOf(b.cells, goal.finish),
      };
    }
    return {
      players: state.players.slice(),
      me: seated ? playerId : null,
      solo: state.solo,
      opts: { ...state.opts },
      startHole: state.startHole,
      best: goal.best,
      finish: goal.finish,
      startedAt: state.startedAt,
      endsAt: state.endsAt,
      durationMs: state.opts.time * 60000,
      finishedAt: state.finishedAt,
      boards,
      mine,
      over: state.over,
      reason: state.reason,
      winners: state.winners.slice(),
    };
  },

  actors(state) {
    if (state.over) return [];
    return state.players.filter((id) => !state.boards[id].done && !state.boards[id].gone);
  },

  validate(state, playerId, move) {
    if (state.over) return 'game-over';
    if (typeof playerId !== 'string' || !Object.prototype.hasOwnProperty.call(state.boards, playerId)) return 'not-in-game';
    const b = state.boards[playerId];
    if (b.gone) return 'not-in-game';
    if (b.done) return 'finished';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    if (move.type === 'done') return null;
    if (move.type === 'undo' || move.type === 'restart') {
      if (!state.solo) return 'solo-only';
      return b.history.length ? null : 'nothing-to-undo';
    }
    if (move.type !== 'jump' || !Number.isInteger(move.from) || !Number.isInteger(move.to)) return 'bad-move';
    const j = shapeOf(state).jumps.find((x) => x.from === move.from && x.to === move.to);
    return j && isJump(b.cells, j) ? null : 'illegal-move';
  },

  apply(state, playerId, move, ctx) {
    if (this.validate(state, playerId, move)) return state;
    const now = ctx && typeof ctx.now === 'number' ? ctx.now : state.startedAt;
    if (state.endsAt !== null && now >= state.endsAt) return finish(state, 'time', now);
    const shape = shapeOf(state);
    const b = state.boards[playerId];
    const put = (nb) => ({ ...state, boards: { ...state.boards, [playerId]: nb } });

    if (move.type === 'done') {
      const next = put({ ...b, done: true, doneAt: now });
      return finishedAll(next) ? finish(next, state.solo ? 'ended' : 'finished', now) : next;
    }
    if (move.type === 'restart') {
      return { ...put({ ...b, cells: startCells(shape, state.startHole), history: [] }), startedAt: now };
    }
    if (move.type === 'undo') {
      const [from, to] = b.history[b.history.length - 1];
      const j = shape.jumps.find((x) => x.from === from && x.to === to);
      const a = b.cells.split('');
      a[j.from] = '1';
      a[j.over] = '1';
      a[j.to] = '0';
      return put({ ...b, cells: a.join(''), history: b.history.slice(0, -1) });
    }

    const j = shape.jumps.find((x) => x.from === move.from && x.to === move.to);
    const cells = applyJump(b.cells, j);
    const nb = { ...b, cells, history: [...b.history, [j.from, j.to]] };
    if (hasJump(shape, cells)) return put(nb);
    if (state.solo) {
      // A perfect finish ends the game; anything else can still be taken back.
      const next = put(nb);
      return ratingOf(cells, goalFor(state.opts.board, state.startHole).finish) === 'genius' ? finish(next, 'solved', now) : next;
    }
    const next = put({ ...nb, done: true, doneAt: now });
    return finishedAll(next) ? finish(next, 'finished', now) : next;
  },

  deadline(state) {
    return state.over ? null : state.endsAt;
  },

  onDeadline(state, ctx) {
    if (state.over || state.endsAt === null) return state;
    if (ctx && typeof ctx.now === 'number' && ctx.now < state.endsAt) return state;
    return finish(state, 'time', state.endsAt);
  },

  result(state) {
    if (!state.over) return null;
    const scores = {};
    const n = shapeOf(state).n;
    // Marbles removed, so that more is better.
    for (const id of state.players) scores[id] = n - 1 - countMarbles(state.boards[id].cells);
    return { winners: state.winners.slice(), draw: state.winners.length !== 1, scores };
  },

  removePlayer(state, playerId, ctx) {
    const b = state.boards[playerId];
    if (state.over || !b || b.gone) return state;
    const now = ctx && typeof ctx.now === 'number' ? ctx.now : state.startedAt;
    const next = { ...state, boards: { ...state.boards, [playerId]: { ...b, gone: true, done: true, doneAt: b.doneAt ?? now } } };
    const here = next.players.filter((id) => !next.boards[id].gone);
    if (here.length <= 1 || finishedAll(next)) return finish(next, 'left', now);
    return next;
  },
};
