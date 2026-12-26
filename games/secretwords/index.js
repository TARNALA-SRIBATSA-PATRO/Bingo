// Secret Words: two teams, one 5x5 grid of words. Each team's Guide sees which words belong to whom
// and gives one-word clues with a number; the team taps words. One word is the Trap: whoever taps it
// loses. Pure rules module (see games/README.md). view() sends the key only to the two Guides.
import { WORDS } from './words.js';
import { isObj, clone, opt, shuffle, pickIndex, squash, stem, normText, isRude } from '../partykit/text.js';
import { dealTeams, present, teamResult } from '../partykit/teams.js';

export const NEUTRAL = 2;
export const TRAP = 3;
export const MAX_CLUE_LEN = 24;
export const COUNTS = [1, 2, 3, 4, 5, 6, 7, 8];
const GRID = 25;

const OPTIONS = {
  seat: { values: ['guess', 'guide'], default: 'guess' },
  turnSeconds: { values: [60, 90, 150], default: 90 },
  lang: { values: ['en', 'hi'], default: 'en' },
};

export const moderateFields = ['word'];

const remaining = (s, team) => s.key.filter((k, i) => k === team && !s.open[i]).length;
const guessers = (s, team) => present(s, team).filter((id) => id !== s.guides[team]);

function cleanWord(text) {
  return typeof text === 'string' ? text.normalize('NFC').trim() : '';
}

// One word of letters only, not one of the unrevealed words (or a form of one) in either language.
export function clueProblem(state, text) {
  const word = cleanWord(text);
  if (!word || word.length > MAX_CLUE_LEN || !/^[\p{L}\p{M}]+(-[\p{L}\p{M}]+)?$/u.test(word)) return 'bad-clue';
  if (isRude(word)) return 'unsafe-clue';
  const c = stem(squash(word));
  for (let i = 0; i < GRID; i++) {
    if (state.open[i]) continue;
    for (const form of [WORDS[state.cells[i]].en, WORDS[state.cells[i]].hi]) {
      const w = stem(squash(form));
      if (c === w || (w.length >= 3 && c.includes(w)) || (c.length >= 3 && w.includes(c))) return 'clue-on-board';
    }
  }
  return null;
}

function startClue(s, team, now) {
  return { ...s, turn: team, phase: 'clue', clue: null, guessesLeft: 0, deadlineAt: now + s.turnMs };
}
function finish(s, winner, reason) {
  return { ...s, phase: 'over', winner, reason, clue: s.clue, deadlineAt: null };
}
const pass = (s, now) => startClue(s, 1 - s.turn, now);

const rules = {
  id: 'secretwords',
  minPlayers: 4,
  maxPlayers: 8,
  options: OPTIONS,
  moderateFields,

  setup({ players, options, rng, now }) {
    const ids = Array.isArray(players) ? players.map(String) : [];
    if (ids.length < 4 || ids.length > 8 || new Set(ids).size !== ids.length) throw new Error('secretwords needs 4 to 8 distinct players');
    const first = pickIndex(rng, 2);
    const key = shuffle([
      ...Array(8).fill(first), ...Array(7).fill(1 - first), ...Array(9).fill(NEUTRAL), TRAP,
    ], rng);
    const cells = shuffle(WORDS.map((_, i) => i), rng).slice(0, GRID);
    const seat = opt(OPTIONS, options, 'seat');
    const base = {
      players: ids, left: [], teams: dealTeams(ids),
      guides: seat === 'guide' ? [ids[0], ids[1]] : [ids[2], ids[3]],
      cells, key, open: Array(GRID).fill(false), history: [], first,
      lang: opt(OPTIONS, options, 'lang'), turnMs: opt(OPTIONS, options, 'turnSeconds') * 1000,
      winner: null, reason: null,
    };
    return startClue(base, first, now);
  },

  view(state, playerId) {
    const me = state.players.includes(playerId) ? playerId : null;
    const guide = !!me && state.guides.includes(me);
    const over = state.phase === 'over';
    const all = guide || over;
    return {
      players: [...state.players], left: [...state.left], teams: { ...state.teams }, guides: [...state.guides],
      lang: state.lang, phase: state.phase, turn: state.turn, first: state.first,
      words: state.cells.map((c) => WORDS[c][state.lang]),
      cells: [...state.cells],
      key: state.key.map((k, i) => (all || state.open[i] ? k : null)),
      open: [...state.open],
      remaining: [remaining(state, 0), remaining(state, 1)],
      clue: state.clue ? { ...state.clue } : null,
      guessesLeft: state.guessesLeft,
      history: clone(state.history),
      deadline: state.deadlineAt, turnMs: state.turnMs,
      winner: state.winner, reason: state.reason,
    };
  },

  chatSecrets(state, playerId) {
    if (state.phase === 'over' || !state.guides.includes(playerId)) return [];
    return state.cells.flatMap((c, i) => (state.open[i] ? [] : [WORDS[c].en, WORDS[c].hi]));
  },

  actors(state) {
    if (state.phase === 'clue') return state.left.includes(state.guides[state.turn]) ? [] : [state.guides[state.turn]];
    if (state.phase === 'guess') return guessers(state, state.turn);
    return [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.left.includes(playerId)) return 'player-left';
    if (!isObj(move) || typeof move.type !== 'string') return 'bad-move';
    if (state.teams[playerId] !== state.turn) return 'not-your-turn';
    const guide = state.guides[state.turn] === playerId;
    if (move.type === 'clue') {
      if (state.phase !== 'clue') return 'wrong-phase';
      if (!guide) return 'guide-only';
      if (!COUNTS.includes(move.count)) return 'bad-count';
      return clueProblem(state, move.word);
    }
    if (move.type === 'tap' || move.type === 'pass') {
      if (state.phase !== 'guess') return 'wrong-phase';
      if (guide) return 'guide-cannot-guess';
      if (move.type === 'pass') return null;
      if (!Number.isInteger(move.cell) || move.cell < 0 || move.cell >= GRID) return 'bad-cell';
      return state.open[move.cell] ? 'already-open' : null;
    }
    return 'bad-move';
  },

  apply(state, playerId, move, { now }) {
    const s = clone(state);
    if (move.type === 'clue') {
      const word = cleanWord(move.word);
      s.clue = { team: s.turn, word, norm: normText(word), count: move.count };
      s.history.push({ team: s.turn, word, count: move.count, picks: [] });
      s.phase = 'guess';
      s.guessesLeft = move.count + 1;
      s.deadlineAt = now + s.turnMs;
      return s;
    }
    if (move.type === 'pass') return pass(s, now);
    const i = move.cell;
    s.open[i] = true;
    s.history[s.history.length - 1].picks.push({ cell: i, kind: s.key[i], by: playerId });
    if (s.key[i] === TRAP) return finish(s, 1 - s.turn, 'trap');
    for (const t of [s.turn, 1 - s.turn]) if (remaining(s, t) === 0) return finish(s, t, 'all-found');
    if (s.key[i] !== s.turn) return pass(s, now);
    s.guessesLeft -= 1;
    return s.guessesLeft > 0 ? s : pass(s, now);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadlineAt;
  },

  onDeadline(state, { now }) {
    if (state.phase === 'over' || now < state.deadlineAt) return state;
    return pass(clone(state), now);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    return teamResult(state, state.winner);
  },

  // A team needs a Guide and one guesser. A Guide who leaves is replaced by a teammate.
  removePlayer(state, playerId) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.left.includes(playerId)) return state;
    const s = clone(state);
    s.left.push(playerId);
    const team = s.teams[playerId];
    const rest = present(s, team);
    if (rest.length < 2) return finish(s, present(s, 1 - team).length ? 1 - team : null, 'left');
    if (s.guides[team] === playerId) s.guides[team] = rest[0];
    return s;
  },
};

export default rules;
