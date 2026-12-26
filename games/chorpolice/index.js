// Chor Police (Raja Mantri Chor Sipahi): four players, four shuffled chits each round.
// Raja 1000, Mantri 800, Sipahi 500, Chor 0. The Raja is shown to everyone and calls the seeker:
// "Mantri, find the Chor" (default) or, with the `guesser: 'sipahi'` option, "Sipahi, find the Chor".
// The seeker is then shown to everyone and picks which of the two remaining hidden players is the
// Chor. A wrong guess hands the seeker's points (800 or 500) to the Chor and the seeker scores 0.
// Pure rules module (see games/README.md). view() hides the two suspects until the reveal.

export const ROLES = ['raja', 'mantri', 'sipahi', 'chor'];
export const POINTS = { raja: 1000, mantri: 800, sipahi: 500, chor: 0 };
export const CALL_MS = 3000;   // the Raja's call happens on its own after this
export const REVEAL_MS = 3500; // all chits face up before the next deal

const OPTIONS = {
  rounds: { values: [5, 7, 10], default: 5 },
  guessSeconds: { values: [15, 30], default: 15 },
  guesser: { values: ['mantri', 'sipahi'], default: 'mantri' },
};

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const pickOpt = (options, key) => {
  const o = OPTIONS[key];
  const v = isObj(options) ? options[key] : undefined;
  return o.values.includes(v) ? v : o.default;
};
const pickIndex = (rng, n) => Math.min(n - 1, Math.max(0, Math.floor(rng() * n)));

function shuffleRoles(rng) {
  const a = ROLES.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = pickIndex(rng, i + 1);
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

const holder = (state, role) => state.players.find(id => state.roles[id] === role);
// Who looks for the Chor (older saved states have no field: the Mantri).
const seekerRole = state => (state.guesser === 'sipahi' ? 'sipahi' : 'mantri');
const suspectsOf = state => state.players.filter(id => state.roles[id] !== 'raja' && state.roles[id] !== seekerRole(state));

function deal(state, round, rng, now) {
  const order = shuffleRoles(rng);
  const roles = {};
  state.players.forEach((id, i) => { roles[id] = order[i]; });
  return { ...state, round, roles, phase: 'call', guess: null, deadlineAt: now + CALL_MS };
}

// Score the round and move to the reveal.
function resolve(state, target, auto, now) {
  const role = seekerRole(state);
  const seeker = holder(state, role);
  const chor = holder(state, 'chor');
  const correct = target === chor;
  const points = {};
  for (const id of state.players) points[id] = POINTS[state.roles[id]];
  if (!correct) { points[chor] = POINTS[role]; points[seeker] = 0; }
  const scores = { ...state.scores };
  for (const id of state.players) scores[id] += points[id];
  const entry = { round: state.round, roles: { ...state.roles }, target, correct, auto, points };
  return {
    ...state,
    scores,
    history: [...state.history, entry],
    phase: 'reveal',
    guess: { target, correct, auto },
    deadlineAt: now + REVEAL_MS,
  };
}

function randomGuess(state, rng, now) {
  const s = suspectsOf(state);
  return resolve(state, s[pickIndex(rng, s.length)], true, now);
}

// Raja has called: open the guess, or guess at once for a seeker who has left.
function call(state, auto, rng, now) {
  const next = { ...state, phase: 'guess', calledAuto: auto, deadlineAt: now + state.guessMs };
  const seeker = holder(state, seekerRole(state));
  if (state.left.includes(seeker)) return randomGuess(next, rng, now);
  return next;
}

const rules = {
  id: 'chorpolice',
  minPlayers: 4,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options, rng, now }) {
    const ids = Array.isArray(players) ? players.slice(0, 4).map(String) : [];
    if (ids.length !== 4 || new Set(ids).size !== 4) throw new Error('chorpolice needs four distinct players');
    const scores = {};
    for (const id of ids) scores[id] = 0;
    const base = {
      players: ids,
      rounds: pickOpt(options, 'rounds'),
      guessMs: pickOpt(options, 'guessSeconds') * 1000,
      guesser: pickOpt(options, 'guesser'),
      round: 0,
      phase: 'call',
      roles: {},
      guess: null,
      calledAuto: false,
      scores,
      history: [],
      left: [],
      deadlineAt: null,
    };
    return deal(base, 1, rng, now);
  },

  view(state, playerId) {
    const me = state.players.includes(playerId) ? playerId : null;
    const open = state.phase === 'reveal' || state.phase === 'over';
    const raja = holder(state, 'raja') || null;
    const role = seekerRole(state);
    const seekerShown = state.phase !== 'call';
    const seeker = seekerShown ? holder(state, role) || null : null;
    const roles = {};
    for (const id of state.players) {
      const r = state.roles[id];
      roles[id] = open || id === me || r === 'raja' || (seekerShown && r === role) ? r : null;
    }
    return {
      players: [...state.players],
      rounds: state.rounds,
      guessMs: state.guessMs,
      round: state.round,
      phase: state.phase,
      scores: { ...state.scores },
      left: [...state.left],
      roles,
      myRole: me ? state.roles[me] : null,
      raja,
      guesser: role,
      seeker,
      // Kept for older clients: the Mantri's id once shown (only shown when the Mantri is the seeker).
      mantri: role === 'mantri' ? seeker : (open ? holder(state, 'mantri') || null : null),
      suspects: seekerShown ? suspectsOf(state) : [],
      guess: open && state.guess ? { ...state.guess } : null,
      lastRound: state.round >= state.rounds,
      history: state.history.map(h => ({ ...h, roles: { ...h.roles }, points: { ...h.points } })),
      deadline: state.deadlineAt,
      ...(state.phase === 'over' ? winnersOf(state) : { winners: [], draw: false }),
    };
  },

  actors(state) {
    let id = null;
    if (state.phase === 'call') id = holder(state, 'raja');
    else if (state.phase === 'guess') id = holder(state, seekerRole(state));
    return id && !state.left.includes(id) ? [id] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.left.includes(playerId)) return 'player-left';
    if (!isObj(move) || typeof move.type !== 'string') return 'bad-move';
    const keys = Object.keys(move);
    if (move.type === 'call') {
      if (keys.length !== 1) return 'bad-move';
      if (state.phase !== 'call') return 'wrong-phase';
      if (state.roles[playerId] !== 'raja') return 'not-your-turn';
      return null;
    }
    if (move.type === 'guess') {
      if (keys.length !== 2 || !keys.includes('target')) return 'bad-move';
      if (state.phase !== 'guess') return 'wrong-phase';
      if (state.roles[playerId] !== seekerRole(state)) return 'not-your-turn';
      if (typeof move.target !== 'string' || !state.players.includes(move.target)) return 'bad-target';
      if (move.target === playerId) return 'cannot-guess-self';
      if (state.roles[move.target] === 'raja') return 'cannot-guess-raja';
      return null;
    }
    return 'bad-move';
  },

  apply(state, playerId, move, { rng, now }) {
    if (move.type === 'call') return call(state, false, rng, now);
    return resolve(state, move.target, false, now);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadlineAt;
  },

  onDeadline(state, { rng, now }) {
    if (state.phase === 'call') return call(state, true, rng, now);
    if (state.phase === 'guess') return randomGuess(state, rng, now);
    if (state.phase === 'reveal') {
      if (state.round >= state.rounds) return { ...state, phase: 'over', deadlineAt: null };
      return deal(state, state.round + 1, rng, now);
    }
    return state;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const { winners, draw } = winnersOf(state);
    return { winners, draw, scores: { ...state.scores } };
  },

  // A player who leaves keeps their seat and score; their chit is still dealt (the game needs four).
  // A Raja who has left is called for by the deadline; a seeker who has left guesses at random.
  removePlayer(state, playerId, { rng, now }) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.left.includes(playerId)) return state;
    const next = { ...state, left: [...state.left, playerId] };
    if (next.phase === 'guess' && next.roles[playerId] === seekerRole(next)) return randomGuess(next, rng, now);
    return next;
  },
};

// Highest total wins; a shared top score is a draw (winners empty, `top` lists the tied players).
function winnersOf(state) {
  const best = Math.max(...state.players.map(id => state.scores[id]));
  const top = state.players.filter(id => state.scores[id] === best);
  return top.length === 1 ? { winners: top, draw: false, top } : { winners: [], draw: true, top };
}

export default rules;
