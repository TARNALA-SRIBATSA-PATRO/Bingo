// Would You Rather: everyone votes at once and also guesses which side most players will take.
// Votes stay hidden until all are in. A right guess of the majority scores a point.
// Pure rules module (see games/README.md).
import { PROMPTS } from './prompts.js';
import { isObj, clone, opt } from '../partykit/text.js';
import { FAMILY_SAFE_OPTION, drawRated } from '../partykit/rating.js';

export const VOTE_MS = 30000;
export const REVEAL_MS = 7000;

const OPTIONS = {
  rounds: { values: [5, 8, 12], default: 8 },
  lang: { values: ['en', 'hi'], default: 'en' },
  familySafe: FAMILY_SAFE_OPTION,
};

const here = (s) => s.players.filter((id) => !s.left.includes(id));
const pending = (s) => here(s).filter((id) => !s.votes[id]);
const side = (v) => v === 0 || v === 1;

function startVote(s, rng, now) {
  const q = drawRated(PROMPTS, s.used, rng, s.familySafe);
  return { ...s, phase: 'vote', q, used: [...s.used, q].slice(-(PROMPTS.length - 1)), votes: {}, deadlineAt: now + VOTE_MS };
}

function reveal(s, now) {
  const count = [0, 0];
  for (const v of Object.values(s.votes)) count[v.pick] += 1;
  const majority = count[0] === count[1] ? null : count[0] > count[1] ? 0 : 1;
  const gained = [];
  for (const [id, v] of Object.entries(s.votes)) {
    if (majority !== null && v.guess === majority && !s.left.includes(id)) { s.scores[id] += 1; gained.push(id); }
  }
  s.last = { count, majority, gained };
  s.phase = 'reveal';
  s.deadlineAt = now + REVEAL_MS;
  return s;
}

function winnersOf(s) {
  const ids = here(s);
  const top = Math.max(0, ...ids.map((id) => s.scores[id]));
  const winners = ids.filter((id) => s.scores[id] === top);
  return { winners, draw: winners.length > 1 && winners.length === ids.length };
}
const finish = (s) => ({ ...s, phase: 'over', deadlineAt: null });

const rules = {
  id: 'wouldyourather',
  minPlayers: 2,
  maxPlayers: 8,
  options: OPTIONS,

  setup({ players, options, rng, now }) {
    const ids = Array.isArray(players) ? players.map(String) : [];
    if (ids.length < 2 || ids.length > 8 || new Set(ids).size !== ids.length) throw new Error('wouldyourather needs 2 to 8 distinct players');
    return startVote({
      players: ids, left: [], scores: Object.fromEntries(ids.map((id) => [id, 0])), round: 1,
      rounds: opt(OPTIONS, options, 'rounds'), lang: opt(OPTIONS, options, 'lang'), used: [], last: null,
      familySafe: opt(OPTIONS, options, 'familySafe'),
    }, rng, now);
  },

  view(state, playerId) {
    const me = state.players.includes(playerId) ? playerId : null;
    const open = state.phase !== 'vote';
    return {
      players: [...state.players], left: [...state.left], scores: { ...state.scores },
      round: state.round, rounds: state.rounds, lang: state.lang, phase: state.phase,
      options: [...PROMPTS[state.q][state.lang]],
      voted: state.players.filter((id) => state.votes[id]),
      mine: me && state.votes[me] ? { ...state.votes[me] } : null,
      votes: open ? clone(state.votes) : null,
      last: open && state.last ? clone(state.last) : null,
      deadline: state.deadlineAt,
      ...(state.phase === 'over' ? winnersOf(state) : { winners: [], draw: false }),
    };
  },

  actors(state) {
    return state.phase === 'vote' ? pending(state) : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.left.includes(playerId)) return 'player-left';
    if (!isObj(move) || move.type !== 'vote' || !side(move.pick) || !side(move.guess)) return 'bad-move';
    if (state.phase !== 'vote') return 'wrong-phase';
    return state.votes[playerId] ? 'already-voted' : null;
  },

  apply(state, playerId, move, { now }) {
    const s = clone(state);
    s.votes[playerId] = { pick: move.pick, guess: move.guess };
    return pending(s).length ? s : reveal(s, now);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadlineAt;
  },

  onDeadline(state, { rng, now }) {
    if (state.phase === 'over' || now < state.deadlineAt) return state;
    const s = clone(state);
    if (s.phase === 'vote') return reveal(s, now);
    if (s.round >= s.rounds) return finish(s);
    return startVote({ ...s, round: s.round + 1 }, rng, now);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    return { ...winnersOf(state), scores: { ...state.scores } };
  },

  removePlayer(state, playerId, { now }) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.left.includes(playerId)) return state;
    const s = clone(state);
    s.left.push(playerId);
    delete s.votes[playerId];
    if (here(s).length < 2) return finish(s);
    return s.phase === 'vote' && !pending(s).length ? reveal(s, now) : s;
  },
};

export default rules;
