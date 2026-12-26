// Sudoku Duel: 2-4 players race on the same puzzle, each filling their own copy.
//
// Moves: { type: 'place', r, c, d } (d 1..n), { type: 'clear', r, c } and { type: 'hint', r, c }. Everyone still playing
// may move at any time. The server knows the solution. A digit that contradicts it costs a
// mistake (visible to that player only): the wrong digit shows for WRONG_MS and is then removed.
// A correct digit is accepted and locked. The mistakes option (3 by default, as in most sudoku
// apps, or 5) puts a player out at that many mistakes. The hints option gives every player the
// same number of hints (default 1): a hint fills the chosen empty cell with its correct digit,
// counts as a correct cell and costs no mistake. Hints are equal for everyone, so the race stays fair. The first to complete
// the grid wins. At the time limit the most correct cells wins (a tie is a draw); players who are
// out rank below anyone still playing.
//
// Views carry the givens, the viewer's own entries and mistakes, and for opponents only a
// whole-number percent filled and a mistake count. The solution and opponents' digits never leave
// the state.
import { SIZES, geometry, generate } from './solver.js';

export const WRONG_MS = 1000;
export const MAX_MISTAKES = 3; // default of the mistakes option

const clone = (s) => JSON.parse(JSON.stringify(s));
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);

function correctCount(s, id) {
  const grid = s.grids[id];
  let k = 0;
  for (let i = 0; i < grid.length; i += 1) if (!s.givens[i] && grid[i] === s.solution[i]) k += 1;
  return k;
}

function emptyCount(s) {
  let k = 0;
  for (const d of s.givens) if (!d) k += 1;
  return k;
}

function stillPlaying(s) {
  return s.active.some((id) => s.status[id] === 'playing');
}

function finish(s, now) {
  s.phase = 'over';
  s.endedAt = now;
}

const rules = {
  id: 'sudoku',
  minPlayers: 2,
  maxPlayers: 4,
  options: {
    difficulty: { values: ['easy', 'medium', 'hard'], default: 'medium' },
    size: { values: ['mini', 'classic'], default: 'classic' },
    time: { values: [5, 10, 15], default: 10 },
    mistakes: { values: [3, 5], default: MAX_MISTAKES },
    hints: { values: [0, 1, 3], default: 1 },
  },

  setup({ players, options = {}, rng, now }) {
    const o = {};
    for (const [k, spec] of Object.entries(rules.options)) {
      o[k] = spec.values.includes(options[k]) ? options[k] : spec.default;
    }
    const g = geometry(o.size);
    const { givens, solution } = generate(o.size, o.difficulty, rng);
    return {
      players: [...players],
      active: [...players],
      options: o,
      n: g.n,
      bh: g.bh,
      bw: g.bw,
      givens,
      solution,
      grids: Object.fromEntries(players.map((p) => [p, givens.slice()])),
      wrong: Object.fromEntries(players.map((p) => [p, []])), // pending wrong digits: { idx, until }
      mistakes: Object.fromEntries(players.map((p) => [p, 0])),
      hints: Object.fromEntries(players.map((p) => [p, o.hints])), // hints left
      hinted: Object.fromEntries(players.map((p) => [p, []])), // cells filled by a hint
      status: Object.fromEntries(players.map((p) => [p, 'playing'])), // playing | done | out | left
      phase: 'play',
      startedAt: now,
      endsAt: now + o.time * 60000,
      endedAt: null,
      finishedBy: null,
      forfeitWinner: null,
    };
  },

  view(state, playerId) {
    const s = state;
    const mine = playerId && s.players.includes(playerId) ? playerId : null;
    const total = emptyCount(s) || 1;
    const progress = {};
    for (const id of s.players) progress[id] = Math.round((100 * correctCount(s, id)) / total);
    return {
      game: 'sudoku',
      phase: s.phase,
      size: s.options.size,
      n: s.n,
      bh: s.bh,
      bw: s.bw,
      difficulty: s.options.difficulty,
      maxMistakes: s.options.mistakes ?? MAX_MISTAKES,
      hints: s.options.hints ?? 0, // hints each player started with
      players: [...s.players],
      active: [...s.active],
      givens: [...s.givens],
      mine: mine
        ? {
          grid: [...s.grids[mine]],
          wrong: s.wrong[mine].map((w) => w.idx),
          mistakes: s.mistakes[mine],
          hintsLeft: s.hints ? s.hints[mine] : 0,
          hinted: s.hinted ? [...s.hinted[mine]] : [],
        }
        : null,
      progress,
      mistakes: { ...s.mistakes },
      status: { ...s.status },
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
    const keys = Object.keys(move).sort().join(',');
    if (move.type === 'place') {
      if (keys !== 'c,d,r,type') return 'bad-move';
      if (!isInt(move.d) || move.d < 1 || move.d > state.n) return 'bad-digit';
    } else if (move.type === 'clear' || move.type === 'hint') {
      if (keys !== 'c,r,type') return 'bad-move';
    } else return 'bad-move';
    if (!isInt(move.r) || !isInt(move.c) || move.r < 0 || move.c < 0 || move.r >= state.n || move.c >= state.n) return 'bad-cell';
    const idx = move.r * state.n + move.c;
    if (state.givens[idx]) return 'given-cell';
    const cur = state.grids[playerId][idx];
    const pendingWrong = state.wrong[playerId].some((w) => w.idx === idx);
    if (cur && !pendingWrong) return 'cell-locked'; // correct digits are final
    if (move.type === 'clear') return cur ? null : 'cell-empty';
    if (move.type === 'hint') return state.hints && state.hints[playerId] > 0 ? null : 'no-hints';
    if (pendingWrong && cur === move.d) return 'same-digit';
    return null;
  },

  apply(state, playerId, move, { now }) {
    const s = clone(state);
    const idx = move.r * s.n + move.c;
    const grid = s.grids[playerId];
    s.wrong[playerId] = s.wrong[playerId].filter((w) => w.idx !== idx);
    if (move.type === 'clear') {
      grid[idx] = 0;
      return s;
    }
    if (move.type === 'hint') {
      s.hints[playerId] -= 1;
      s.hinted[playerId].push(idx);
    }
    const d = move.type === 'hint' ? s.solution[idx] : move.d;
    if (d === s.solution[idx]) {
      grid[idx] = d;
      if (correctCount(s, playerId) === emptyCount(s)) {
        s.status[playerId] = 'done';
        s.finishedBy = playerId;
        finish(s, now);
      }
      return s;
    }
    grid[idx] = move.d;
    s.wrong[playerId].push({ idx, until: now + WRONG_MS });
    s.mistakes[playerId] += 1;
    if (s.mistakes[playerId] >= (s.options.mistakes ?? MAX_MISTAKES)) {
      s.status[playerId] = 'out';
      if (!stillPlaying(s)) finish(s, now);
    }
    return s;
  },

  deadline(state) {
    if (state.phase === 'over') return null;
    let t = state.endsAt;
    for (const id of state.players) for (const w of state.wrong[id]) if (w.until < t) t = w.until;
    return t;
  },

  onDeadline(state, { now }) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    for (const id of s.players) {
      const keep = [];
      for (const w of s.wrong[id]) {
        if (w.until <= now) { if (s.grids[id][w.idx] !== s.solution[w.idx]) s.grids[id][w.idx] = 0; } else keep.push(w);
      }
      s.wrong[id] = keep;
    }
    if (now >= s.endsAt) finish(s, now);
    return s;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const scores = Object.fromEntries(state.players.map((id) => [id, correctCount(state, id)]));
    if (state.forfeitWinner) return { winners: [state.forfeitWinner], draw: false, scores };
    if (state.finishedBy) return { winners: [state.finishedBy], draw: false, scores };
    if (!state.active.length) return { winners: [], draw: true, scores };
    const live = state.active.filter((id) => state.status[id] !== 'out');
    const pool = live.length ? live : state.active;
    const best = Math.max(...pool.map((id) => scores[id]));
    const winners = pool.filter((id) => scores[id] === best);
    return { winners, draw: winners.length > 1, scores };
  },

  removePlayer(state, playerId, { now }) {
    if (!state.active.includes(playerId) || state.phase === 'over') return state;
    const s = clone(state);
    s.active = s.active.filter((id) => id !== playerId);
    s.status[playerId] = 'left';
    if (s.active.length < 2) {
      s.forfeitWinner = s.active[0] || null;
      finish(s, now);
    } else if (!stillPlaying(s)) finish(s, now);
    return s;
  },
};

export { SIZES };
export default rules;
