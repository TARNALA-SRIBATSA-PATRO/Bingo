// Rock Paper Scissors: two players pick at the same time each round, first to N round wins.
// Pure rules module (see games/README.md). The current round's picks live only in state;
// view() never reveals an opponent's pick before both have picked.

export const PICKS = ['rock', 'paper', 'scissors'];
// BEATS[x] is the pick that x defeats.
export const BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
export const REVEAL_MS = 2200;
export const MAX_ROUNDS = 60; // safety cap against endless draws
export const MAX_AUTO = 3;    // rounds in a row a player may miss (auto pick) before forfeiting

const OPTIONS = {
  firstTo: { values: [3, 5, 7], default: 3 },
  pickSeconds: { values: [10, 15, 30], default: 15 },
};

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const pickOpt = (options, key) => {
  const o = OPTIONS[key];
  const v = isObj(options) ? options[key] : undefined;
  return o.values.includes(v) ? v : o.default;
};
const randomPick = rng => PICKS[Math.min(2, Math.floor(rng() * 3))];

// 1 if a beats b, -1 if b beats a, 0 on a tie.
export function outcome(a, b) {
  if (a === b) return 0;
  return BEATS[a] === b ? 1 : -1;
}

function reveal(state, now) {
  const [a, b] = state.players;
  const pa = state.picks[a];
  const pb = state.picks[b];
  const o = outcome(pa, pb);
  const winner = o === 1 ? a : o === -1 ? b : null;
  const scores = { ...state.scores };
  if (winner) scores[winner] += 1;
  const entry = {
    round: state.round,
    picks: { [a]: pa, [b]: pb },
    auto: { [a]: !!state.auto[a], [b]: !!state.auto[b] },
    winner,
  };
  const history = [...state.history, entry];
  // A player who lets the clock pick MAX_AUTO rounds in a row is away: the match ends.
  const autoRun = {};
  for (const id of state.players) autoRun[id] = state.auto[id] ? ((state.autoRun && state.autoRun[id]) || 0) + 1 : 0;
  const away = state.players.filter(id => autoRun[id] >= MAX_AUTO);
  let matchWinner = null;
  let endedBy = 'score';
  if (away.length) {
    endedBy = 'afk';
    matchWinner = away.length === 1 ? state.players.find(id => id !== away[0]) : null;
  } else if (winner && scores[winner] >= state.firstTo) matchWinner = winner;
  else if (history.length >= MAX_ROUNDS) {
    matchWinner = scores[a] > scores[b] ? a : scores[b] > scores[a] ? b : null;
  }
  const over = matchWinner !== null || away.length > 0 || history.length >= MAX_ROUNDS;
  return {
    ...state,
    scores,
    history,
    autoRun,
    away: away.length ? away : null,
    picks: { [a]: null, [b]: null },
    auto: { [a]: false, [b]: false },
    phase: over ? 'over' : 'reveal',
    deadlineAt: over ? null : now + REVEAL_MS,
    winner: matchWinner,
    endedBy: over ? endedBy : null,
  };
}

const rules = {
  id: 'rps',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options, now }) {
    const ids = Array.isArray(players) ? players.slice(0, 2).map(String) : [];
    if (ids.length !== 2 || ids[0] === ids[1]) throw new Error('rps needs two distinct players');
    const firstTo = pickOpt(options, 'firstTo');
    const pickSeconds = pickOpt(options, 'pickSeconds');
    const [a, b] = ids;
    return {
      players: ids,
      firstTo,
      pickMs: pickSeconds * 1000,
      round: 1,
      phase: 'pick',
      picks: { [a]: null, [b]: null },
      auto: { [a]: false, [b]: false },
      autoRun: { [a]: 0, [b]: 0 },
      away: null,
      scores: { [a]: 0, [b]: 0 },
      history: [],
      deadlineAt: now + pickSeconds * 1000,
      winner: null,
      endedBy: null,
    };
  },

  view(state, playerId) {
    const isPlayer = state.players.includes(playerId);
    const picked = {};
    for (const id of state.players) picked[id] = state.picks[id] != null;
    return {
      players: [...state.players],
      firstTo: state.firstTo,
      pickMs: state.pickMs,
      round: state.round,
      phase: state.phase,
      scores: { ...state.scores },
      picked,
      myPick: isPlayer ? state.picks[playerId] : null,
      history: state.history.map(h => ({ round: h.round, picks: { ...h.picks }, auto: { ...h.auto }, winner: h.winner })),
      deadline: state.deadlineAt,
      winner: state.winner,
      endedBy: state.endedBy,
      away: state.away ? [...state.away] : null,
    };
  },

  actors(state) {
    if (state.phase !== 'pick') return [];
    return state.players.filter(id => state.picks[id] == null);
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.phase !== 'pick') return 'not-picking';
    if (!isObj(move)) return 'bad-move';
    const keys = Object.keys(move);
    if (keys.length !== 1 || keys[0] !== 'pick') return 'bad-move';
    if (typeof move.pick !== 'string' || !PICKS.includes(move.pick)) return 'bad-pick';
    return null;
  },

  apply(state, playerId, move, { now }) {
    const picks = { ...state.picks, [playerId]: move.pick };
    const auto = { ...state.auto, [playerId]: false };
    const next = { ...state, picks, auto };
    if (state.players.every(id => picks[id] != null)) return reveal(next, now);
    return next;
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadlineAt;
  },

  onDeadline(state, { rng, now }) {
    if (state.phase === 'pick') {
      const picks = { ...state.picks };
      const auto = { ...state.auto };
      for (const id of state.players) {
        if (picks[id] == null) { picks[id] = randomPick(rng); auto[id] = true; }
      }
      return reveal({ ...state, picks, auto }, now);
    }
    if (state.phase === 'reveal') {
      const [a, b] = state.players;
      return {
        ...state,
        round: state.round + 1,
        phase: 'pick',
        picks: { [a]: null, [b]: null },
        auto: { [a]: false, [b]: false },
        deadlineAt: now + state.pickMs,
      };
    }
    return state;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const scores = { ...state.scores };
    if (state.winner) return { winners: [state.winner], draw: false, scores };
    return { winners: [], draw: true, scores };
  },

  removePlayer(state, playerId) {
    if (state.phase === 'over' || !state.players.includes(playerId)) return state;
    const other = state.players.find(id => id !== playerId);
    return {
      ...state,
      phase: 'over',
      deadlineAt: null,
      winner: other,
      endedBy: 'left',
      left: playerId,
    };
  },
};

export default rules;
