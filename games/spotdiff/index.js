// Spot the Difference: 1 to 4 players search the same pair of pictures; first to find every
// difference wins.
//
// Moves: { type: 'tap', x, y } in picture units (either picture), { type: 'hint' } and
// { type: 'look' } (does nothing; bots use it to spread their thinking over several turns).
// A tap on an unfound difference marks it. A wrong tap takes PENALTY_MS off that player's clock.
// A hint marks one difference and takes HINT_MS off. A player whose clock runs out is out; when
// nobody is left, the most differences found wins.
//
// The seed and the difference positions stay on the server. A view holds the two drawing lists,
// the viewer's own found marks and, for the others, only how many they have found. Everything is
// revealed when the game is over.
import { THEMES, W, H } from '../scenes/scene.js';
import { makePair, hits } from './diff.js';

export const PENALTY_MS = 8000;
export const HINT_MS = 15000;
export const COUNT = { easy: 5, medium: 7, hard: 10 };
export const MINUTES = { easy: 3, medium: 4, hard: 5 };

const OPTIONS = {
  difficulty: { values: ['easy', 'medium', 'hard'], default: 'medium' },
  picture: { values: ['any', ...THEMES], default: 'any' },
  hints: { values: [0, 1, 3], default: 1 },
};

const clone = (s) => JSON.parse(JSON.stringify(s));
const playing = (s) => s.active.filter((id) => s.status[id] === 'playing');

function finish(s, now) {
  s.phase = 'over';
  s.endedAt = now;
}

function checkOut(s, now) {
  for (const id of playing(s)) if (s.ends[id] <= now) s.status[id] = 'out';
  if (!playing(s).length) finish(s, now);
}

function mark(s, id, k, now, hint) {
  s.found[id].push({ i: k, hint });
  if (s.found[id].length === s.diffs.length) {
    s.status[id] = 'done';
    s.finishedBy = id;
    finish(s, now);
  }
}

const rules = {
  id: 'spotdiff',
  minPlayers: 1,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options = {}, rng, now }) {
    const o = {};
    for (const [k, spec] of Object.entries(OPTIONS)) o[k] = spec.values.includes(options?.[k]) ? options[k] : spec.default;
    const theme = o.picture === 'any' ? THEMES[Math.floor(rng() * THEMES.length)] : o.picture;
    const p = makePair(rng, theme, COUNT[o.difficulty]);
    const per = (v) => Object.fromEntries(players.map((id) => [id, v()]));
    return {
      players: [...players],
      active: [...players],
      options: o,
      theme: p.theme,
      n: p.n,
      left: p.left,
      right: p.right,
      diffs: p.diffs,
      found: per(() => []),
      hints: per(() => o.hints),
      misses: per(() => ({ count: 0, x: 0, y: 0 })),
      status: per(() => 'playing'), // playing | done | out | left
      ends: per(() => now + MINUTES[o.difficulty] * 60000),
      phase: 'play',
      startedAt: now,
      endedAt: null,
      finishedBy: null,
      forfeitWinner: null,
    };
  },

  view(state, playerId) {
    const s = state;
    const mine = playerId && s.players.includes(playerId) ? playerId : null;
    const area = (k) => ({ x: s.diffs[k].x, y: s.diffs[k].y, hw: s.diffs[k].hw, hh: s.diffs[k].hh });
    const counts = {};
    for (const id of s.players) counts[id] = s.found[id].length;
    return {
      game: 'spotdiff',
      phase: s.phase,
      difficulty: s.options.difficulty,
      total: s.diffs.length,
      theme: s.theme,
      n: s.n,
      left: s.left,
      right: s.right,
      players: [...s.players],
      active: [...s.active],
      status: { ...s.status },
      counts,
      mine: mine ? {
        found: s.found[mine].map((f) => ({ ...area(f.i), hint: f.hint })),
        hintsLeft: s.hints[mine],
        miss: { ...s.misses[mine] },
      } : null,
      reveal: s.phase === 'over' ? s.diffs.map((_, k) => area(k)) : null,
      startedAt: s.startedAt,
      deadline: s.phase === 'over' ? null : mine ? s.ends[mine] : Math.max(...Object.values(s.ends)),
      result: s.phase === 'over' ? rules.result(s) : null,
    };
  },

  actors(state) {
    return state.phase === 'play' ? playing(state) : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.active.includes(playerId)) return 'not-in-game';
    if (state.status[playerId] !== 'playing') return 'finished';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const keys = Object.keys(move).sort().join(',');
    if (move.type === 'look') return keys === 'type' ? null : 'bad-move';
    if (move.type === 'hint') {
      if (keys !== 'type') return 'bad-move';
      return state.hints[playerId] > 0 ? null : 'no-hints';
    }
    if (move.type !== 'tap' || keys !== 'type,x,y') return 'bad-move';
    const { x, y } = move;
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > W || y > H) return 'bad-spot';
    const have = new Set(state.found[playerId].map((f) => f.i));
    const on = state.diffs.map((d, k) => k).filter((k) => hits(state.diffs[k], x, y));
    // Tapping a mark again is harmless, not a wrong guess.
    return on.length && on.every((k) => have.has(k)) ? 'already-found' : null;
  },

  apply(state, playerId, move, { now, rng }) {
    if (move.type === 'look') return state;
    const s = clone(state);
    const have = new Set(s.found[playerId].map((f) => f.i));
    const open = s.diffs.map((d, k) => k).filter((k) => !have.has(k));
    if (move.type === 'hint') {
      s.hints[playerId] -= 1;
      s.ends[playerId] -= HINT_MS;
      mark(s, playerId, open[Math.floor(rng() * open.length)], now, true);
    } else {
      const dist = (k) => Math.hypot(s.diffs[k].x - move.x, s.diffs[k].y - move.y);
      const k = open.filter((i) => hits(s.diffs[i], move.x, move.y)).sort((a, b) => dist(a) - dist(b))[0];
      if (k === undefined) {
        s.misses[playerId] = { count: s.misses[playerId].count + 1, x: Math.round(move.x), y: Math.round(move.y) };
        s.ends[playerId] -= PENALTY_MS;
      } else mark(s, playerId, k, now, false);
    }
    if (s.phase === 'play') checkOut(s, now);
    return s;
  },

  deadline(state) {
    if (state.phase === 'over') return null;
    return Math.min(...playing(state).map((id) => state.ends[id]));
  },

  onDeadline(state, { now }) {
    if (state.phase === 'over' || now < rules.deadline(state)) return state;
    const s = clone(state);
    checkOut(s, now);
    return s;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const scores = Object.fromEntries(state.players.map((id) => [id, state.found[id].length]));
    if (state.forfeitWinner) return { winners: [state.forfeitWinner], draw: false, scores };
    if (state.finishedBy) return { winners: [state.finishedBy], draw: false, scores };
    // Alone against the clock there is nobody to draw with: not finding them all is just no win.
    if (state.players.length < 2) return { winners: [], draw: false, scores };
    if (!state.active.length) return { winners: [], draw: true, scores };
    const best = Math.max(...state.active.map((id) => scores[id]));
    const winners = state.active.filter((id) => scores[id] === best);
    return { winners, draw: winners.length > 1, scores };
  },

  removePlayer(state, playerId, { now }) {
    if (state.phase === 'over' || !state.active.includes(playerId)) return state;
    const s = clone(state);
    s.active = s.active.filter((id) => id !== playerId);
    s.status[playerId] = 'left';
    if (s.active.length < 2) {
      s.forfeitWinner = s.active[0] || null;
      finish(s, now);
    } else if (!playing(s).length) finish(s, now);
    return s;
  },
};

export default rules;
