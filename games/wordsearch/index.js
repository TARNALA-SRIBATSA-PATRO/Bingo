// Word Search: 1 to 6 players search the same grid for the same list of words.
//
// Moves: { type: 'select', from, to } (the two end cells of a straight line), { type: 'look' },
// which changes nothing: bots use it to keep searching for longer than one engine think, and, alone
// only, { type: 'hint' }: shows the first letter of a word not found yet (HINTS per game).
//
// mode 'claim': the first to find a word takes it, for everyone to see. The game ends when every
// word is taken or time runs out; most words wins.
// mode 'race': everyone finds the whole list on their own; the first to finish wins, else most
// found at the time limit. Nobody sees where another player found a word, only how many.
import { SIZES, THEMES, build, line, wordAt, findAll } from './grid.js';

const OPTIONS = {
  lang: { values: ['en', 'hi'], default: 'en' },
  theme: { values: THEMES, default: 'mixed' },
  size: { values: ['small', 'medium', 'large'], default: 'medium' },
  mode: { values: ['claim', 'race'], default: 'claim' },
  time: { values: [3, 5, 8], default: 5 },
};

export const HINTS = 3;

const clone = (s) => JSON.parse(JSON.stringify(s));

const countFor = (s, id) => s.found.filter((f) => f.by === id).length;

// The words this player can still find.
const openFor = (s, id) => s.words.filter((w) => !s.found.some((f) => f.word === w.text && (s.options.mode === 'claim' || f.by === id)));

function finish(s) {
  s.phase = 'over';
}

const rules = {
  id: 'wordsearch',
  minPlayers: 1,
  maxPlayers: 6,
  options: OPTIONS,

  setup({ players, options = {}, rng, now }) {
    const o = {};
    for (const [k, spec] of Object.entries(OPTIONS)) o[k] = spec.values.includes(options?.[k]) ? options[k] : spec.default;
    const { grid, words } = build(o.lang, o.theme, o.size, rng);
    return {
      players: [...players],
      active: [...players],
      options: o,
      n: SIZES[o.size].n,
      grid,
      words,
      found: [], // { word, by, from, to }
      hints: [], // solo: { word, at } first letters shown
      phase: 'play',
      startedAt: now,
      endsAt: now + o.time * 60000,
      finishedBy: null,
      forfeitWinner: null,
    };
  },

  view(state, playerId) {
    const s = state;
    const race = s.options.mode === 'race';
    const counts = Object.fromEntries(s.players.map((id) => [id, countFor(s, id)]));
    // Where words are is only shown once found (or, when the match is over, all of them).
    const shown = s.found.filter((f) => !race || f.by === playerId || s.phase === 'over');
    return {
      game: 'wordsearch',
      phase: s.phase,
      lang: s.options.lang,
      theme: s.options.theme,
      size: s.options.size,
      mode: s.options.mode,
      n: s.n,
      grid: [...s.grid],
      words: s.words.map((w) => w.text),
      found: shown.map((f) => ({ ...f })),
      // Alone: first letters shown by a hint, for words not found yet.
      hints: s.players.length === 1 && playerId === s.players[0]
        ? (s.hints || []).filter((h) => !s.found.some((f) => f.word === h.word)).map((h) => h.at)
        : [],
      hintsLeft: s.players.length === 1 ? HINTS - (s.hints || []).length : 0,
      answers: s.phase === 'over' ? s.words.map((w) => ({ word: w.text, from: w.from, to: w.to })) : null,
      counts,
      players: [...s.players],
      active: [...s.active],
      startedAt: s.startedAt,
      deadline: s.phase === 'over' ? null : s.endsAt,
      result: s.phase === 'over' ? rules.result(s) : null,
    };
  },

  actors(state) {
    return state.phase === 'play' ? [...state.active] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.active.includes(playerId)) return 'not-in-game';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const keys = Object.keys(move).sort().join(',');
    if (move.type === 'look') return keys === 'type' ? null : 'bad-move';
    if (move.type === 'hint') {
      if (keys !== 'type') return 'bad-move';
      if (state.players.length > 1) return 'solo-only';
      const hints = state.hints || [];
      if (hints.length >= HINTS) return 'no-hints';
      const open = openFor(state, playerId).filter((w) => !hints.some((h) => h.word === w.text));
      return open.length ? null : 'no-hints';
    }
    if (move.type !== 'select' || keys !== 'from,to,type') return 'bad-move';
    const cell = (v) => Number.isInteger(v) && v >= 0 && v < state.n * state.n;
    if (!cell(move.from) || !cell(move.to)) return 'bad-cell';
    if (!line(move.from, move.to, state.n)) return 'not-straight';
    const word = wordAt(state.grid, state.n, state.words, move.from, move.to);
    if (!word) return 'not-a-word';
    return openFor(state, playerId).some((w) => w.text === word) ? null : 'already-found';
  },

  apply(state, playerId, move, ctx = {}) {
    if (move.type === 'look') return state;
    const s = clone(state);
    if (move.type === 'hint') {
      s.hints = s.hints || [];
      const open = openFor(s, playerId).filter((w) => !s.hints.some((h) => h.word === w.text));
      const rng = typeof ctx.rng === 'function' ? ctx.rng : () => 0;
      const w = open[Math.min(open.length - 1, Math.floor(rng() * open.length))];
      s.hints.push({ word: w.text, at: w.from });
      return s;
    }
    const word = wordAt(s.grid, s.n, s.words, move.from, move.to);
    s.found.push({ word, by: playerId, from: move.from, to: move.to });
    if (s.options.mode === 'claim') {
      if (!openFor(s, playerId).length) finish(s);
    } else if (!openFor(s, playerId).length) {
      s.finishedBy = playerId;
      finish(s);
    }
    return s;
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.endsAt;
  },

  onDeadline(state, { now }) {
    if (state.phase === 'over' || now < state.endsAt) return state;
    const s = clone(state);
    finish(s);
    return s;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const scores = Object.fromEntries(state.players.map((id) => [id, countFor(state, id)]));
    if (state.forfeitWinner) return { winners: [state.forfeitWinner], draw: false, scores };
    if (state.finishedBy) return { winners: [state.finishedBy], draw: false, scores };
    if (!state.active.length) return { winners: [], draw: true, scores };
    // Alone against the clock: finding everything wins.
    if (state.players.length === 1) {
      const all = scores[state.players[0]] === state.words.length;
      return { winners: all ? [state.players[0]] : [], draw: false, scores };
    }
    const best = Math.max(...state.active.map((id) => scores[id]));
    const winners = state.active.filter((id) => scores[id] === best);
    return { winners, draw: winners.length > 1, scores };
  },

  removePlayer(state, playerId) {
    if (state.phase === 'over' || !state.active.includes(playerId)) return state;
    const s = clone(state);
    s.active = s.active.filter((id) => id !== playerId);
    if (s.players.length > 1 && s.active.length < 2) {
      s.forfeitWinner = s.active[0] || null;
      finish(s);
    } else if (!s.active.length) finish(s);
    return s;
  },
};

export { SIZES, THEMES, line, wordAt, findAll };
export default rules;
