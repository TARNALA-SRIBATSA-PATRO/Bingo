// Village Mystery (id `mafia`): a night-and-day hidden-role game for 5 to 10 players.
// Thieves (1 for 5-6 players, 2 for 7-9, 3 for 10) hide among the villagers. Each night the thieves
// agree on someone to take, the Vaidya protects one player and the Kotwal inspects one player.
// Each day the village discusses (the room chat carries the talk; only the timer lives here) and then
// votes to exile one player. Villagers win when every thief is out; thieves win when they equal or
// outnumber everyone else. Pure rules module (see games/README.md). view() hides every role that
// the viewer is not allowed to know.

export const DAWN_MS = 4500;
export const TALLY_MS = 6000;

const OPTIONS = {
  nightSeconds: { values: [30, 45], default: 30 },
  daySeconds: { values: [60, 90, 120], default: 90 },
  voteSeconds: { values: [30], default: 30 },
  reveal: { values: [true, false], default: true },
  // A tied vote: 'runoff' = one more vote between the tied players only (the usual house rule),
  // 'none' = nobody is exiled that day.
  tieRule: { values: ['runoff', 'none'], default: 'runoff' },
};

// Reasons a player can give when pointing at a suspect in the day (shown as narrator lines).
export const WHY = ['votes', 'hunch', 'claim', 'quiet'];

const NIGHT_ROLES = ['thief', 'vaidya', 'kotwal'];

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const clone = o => JSON.parse(JSON.stringify(o));
const pickOpt = (options, key) => {
  const o = OPTIONS[key];
  const v = isObj(options) ? options[key] : undefined;
  return o.values.includes(v) ? v : o.default;
};
const pickIndex = (rng, n) => Math.min(n - 1, Math.max(0, Math.floor(rng() * n)));

export const thiefCount = n => (n >= 10 ? 3 : n >= 7 ? 2 : 1);

const aliveIds = s => s.players.filter(id => !s.out[id]);
const thievesOf = s => s.players.filter(id => s.roles[id] === 'thief');
const holder = (s, role) => s.players.find(id => s.roles[id] === role) || null;

function winnerOf(s) {
  const alive = aliveIds(s);
  const t = alive.filter(id => s.roles[id] === 'thief').length;
  if (t === 0) return 'villagers';
  if (t >= alive.length - t) return 'thieves';
  return null;
}

// All targets with the most picks ([] when nobody picked).
function topPicks(picks) {
  const counts = {};
  for (const t of picks) if (typeof t === 'string') counts[t] = (counts[t] || 0) + 1;
  let best = 0; let top = [];
  for (const [t, c] of Object.entries(counts)) {
    if (c > best) { best = c; top = [t]; } else if (c === best) top.push(t);
  }
  return top;
}

// Unique top target of a list of picks, or null on a tie / no picks.
function plurality(picks) {
  const counts = {};
  for (const t of picks) if (typeof t === 'string') counts[t] = (counts[t] || 0) + 1;
  let best = 0; let top = [];
  for (const [t, c] of Object.entries(counts)) {
    if (c > best) { best = c; top = [t]; } else if (c === best) top.push(t);
  }
  return top.length === 1 ? top[0] : null;
}

function pendingNight(s) {
  return aliveIds(s).filter(id => NIGHT_ROLES.includes(s.roles[id]) && !s.acted.includes(id));
}
function pendingVote(s) {
  return aliveIds(s).filter(id => !(id in s.votes));
}
function pendingAccuse(s) {
  return aliveIds(s).filter(id => !(id in (s.accuse || {})));
}

function startNight(s, day, now) {
  return { ...s, day, phase: 'night', acted: [], nightActs: { thief: {}, vaidya: null, kotwal: null }, votes: {}, accuse: {}, runoff: null, firstVotes: null, deadlineAt: now + s.nightMs };
}

function takeOut(s, id, reason, revealIt) {
  s.out[id] = reason;
  if (revealIt) s.revealed[id] = s.roles[id];
}

function resolveNight(s0, now) {
  const s = clone(s0);
  const alive = new Set(aliveIds(s));
  const picks = Object.entries(s.nightActs.thief).filter(([id]) => alive.has(id)).map(([, t]) => t);
  const target = plurality(picks);
  const saved = target !== null && s.nightActs.vaidya === target;
  let taken = null;
  if (target !== null && !saved && alive.has(target)) { taken = target; takeOut(s, target, 'night', true); }
  s.log.push({ kind: 'night', day: s.day, taken });
  s.winner = winnerOf(s);
  s.phase = 'dawn';
  s.deadlineAt = now + DAWN_MS;
  return s;
}

function tally(s0, now) {
  const s = clone(s0);
  const alive = aliveIds(s);
  const votes = {};
  for (const id of alive) votes[id] = id in s.votes ? s.votes[id] : null;
  for (const [id, t] of Object.entries(s.votes)) if (!(id in votes)) votes[id] = t; // a leaver's earlier vote still counts
  const top = topPicks(Object.values(votes)).filter(id => !s.out[id]);
  // A tie on the first vote goes to a runoff between the tied players (when the room uses it).
  if (top.length >= 2 && s.tieRule === 'runoff' && !s.runoff) {
    return { ...s, phase: 'vote', runoff: top, firstVotes: votes, votes: {}, deadlineAt: now + s.voteMs };
  }
  const exiled = top.length === 1 ? top[0] : null;
  if (exiled !== null && !s.out[exiled]) takeOut(s, exiled, 'exile', s.reveal);
  const entry = { kind: 'exile', day: s.day, target: exiled && s.out[exiled] === 'exile' ? exiled : null, votes, tie: exiled === null };
  if (s.runoff) { entry.runoff = s.runoff.slice(); entry.firstVotes = s.firstVotes; }
  s.log.push(entry);
  s.winner = winnerOf(s);
  s.phase = 'tally';
  s.deadlineAt = now + TALLY_MS;
  return s;
}

function finish(s) {
  return { ...s, phase: 'over', deadlineAt: null, winner: s.winner || winnerOf(s) };
}

// After anything changes, move on when everyone who had to act has acted.
function settle(s, now) {
  if (s.phase === 'night' && pendingNight(s).length === 0) return resolveNight(s, now);
  if (s.phase === 'vote' && pendingVote(s).length === 0) return tally(s, now);
  // Everyone alive has named a suspect (or said they are ready): the talk is over, go to the vote.
  if (s.phase === 'day' && pendingAccuse(s).length === 0) return { ...s, phase: 'vote', votes: {}, deadlineAt: now + s.voteMs };
  return s;
}

function endOfStage(s, now) {
  // dawn / tally ended: game over or the next stage
  if (s.winner) return finish(s);
  if (s.phase === 'dawn') return { ...s, phase: 'day', deadlineAt: now + s.dayMs };
  return startNight(s, s.day + 1, now);
}

const rules = {
  id: 'mafia',
  minPlayers: 5,
  maxPlayers: 10,
  options: OPTIONS,

  setup({ players, options, rng, now }) {
    const ids = Array.isArray(players) ? players.map(String) : [];
    if (ids.length < 5 || ids.length > 10 || new Set(ids).size !== ids.length) throw new Error('mafia needs 5 to 10 distinct players');
    const order = ids.slice();
    for (let i = order.length - 1; i > 0; i--) {
      const j = pickIndex(rng, i + 1);
      const t = order[i]; order[i] = order[j]; order[j] = t;
    }
    const k = thiefCount(ids.length);
    const roles = {};
    order.forEach((id, i) => { roles[id] = i < k ? 'thief' : i === k ? 'vaidya' : i === k + 1 ? 'kotwal' : 'villager'; });
    const base = {
      players: ids,
      nightMs: pickOpt(options, 'nightSeconds') * 1000,
      dayMs: pickOpt(options, 'daySeconds') * 1000,
      voteMs: pickOpt(options, 'voteSeconds') * 1000,
      reveal: pickOpt(options, 'reveal'),
      tieRule: pickOpt(options, 'tieRule'),
      roles,
      out: {},
      revealed: {},
      day: 1,
      phase: 'night',
      acted: [],
      nightActs: { thief: {}, vaidya: null, kotwal: null },
      selfProtectUsed: false,
      inspections: [],
      votes: {},
      accuse: {},
      runoff: null,
      firstVotes: null,
      log: [],
      winner: null,
      deadlineAt: null,
    };
    return startNight(base, 1, now);
  },

  view(state, playerId) {
    const me = state.players.includes(playerId) ? playerId : null;
    const myRole = me ? state.roles[me] : null;
    const over = state.phase === 'over';
    const roles = {};
    for (const id of state.players) {
      const r = state.roles[id];
      const known = over || id === me || (myRole === 'thief' && r === 'thief') || id in state.revealed;
      roles[id] = known ? r : null;
    }
    const night = state.phase === 'night';
    const voteDone = state.phase === 'tally' || state.phase === 'over' || state.phase === 'vote';
    const lastExile = [...state.log].reverse().find(e => e.kind === 'exile');
    const v = {
      players: [...state.players],
      phase: state.phase,
      day: state.day,
      out: { ...state.out },
      roles,
      myRole,
      allies: myRole === 'thief' ? thievesOf(state) : [],
      reveal: state.reveal,
      nightMs: state.nightMs,
      dayMs: state.dayMs,
      voteMs: state.voteMs,
      deadline: state.deadlineAt,
      log: state.log.map(e => clone(e)),
      // who has voted so far is public; whom they voted for is public only once the tally is out
      voted: state.phase === 'vote' ? state.players.filter(id => id in state.votes) : [],
      myVote: me && state.phase === 'vote' && me in state.votes ? { target: state.votes[me] } : null,
      tally: voteDone && state.phase !== 'vote' && lastExile && lastExile.day === state.day ? clone(lastExile) : null,
      // Day talk is public: who points at whom and why (null target = ready to vote, no suspect).
      accuse: state.phase === 'day' || state.phase === 'vote' ? clone(state.accuse || {}) : {},
      runoff: state.phase === 'vote' && state.runoff ? state.runoff.slice() : null,
      firstVotes: state.phase === 'vote' && state.firstVotes ? clone(state.firstVotes) : null,
      tieRule: state.tieRule || 'none',
      myAct: null,
      thiefVotes: {},
      selfProtectUsed: false,
      inspections: [],
      winner: over ? state.winner : null,
      winners: [],
      draw: false,
    };
    if (me && night && state.acted.includes(me)) {
      const a = state.nightActs;
      v.myAct = { target: myRole === 'thief' ? a.thief[me] : myRole === 'vaidya' ? a.vaidya : a.kotwal };
    }
    if (myRole === 'thief' && night) v.thiefVotes = { ...state.nightActs.thief };
    if (myRole === 'vaidya') v.selfProtectUsed = state.selfProtectUsed;
    if (myRole === 'kotwal') v.inspections = state.inspections.map(x => ({ ...x }));
    if (over) v.winners = state.players.filter(id => (state.roles[id] === 'thief') === (state.winner === 'thieves'));
    return v;
  },

  // At night the actors are exactly the thieves, the vaidya and the kotwal: the engine tells each
  // seat only whether it is one of them, so the list never reveals roles.
  privateActors(state) {
    return state.phase === 'night';
  },

  actors(state) {
    if (state.phase === 'night') return pendingNight(state);
    if (state.phase === 'vote') return pendingVote(state);
    if (state.phase === 'day') return pendingAccuse(state);
    return [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.out[playerId] === 'left') return 'player-left';
    if (state.out[playerId]) return 'player-out';
    if (!isObj(move) || typeof move.type !== 'string') return 'bad-move';
    const keys = Object.keys(move);
    if (move.type === 'night') {
      if (keys.length !== 2 || !keys.includes('target')) return 'bad-move';
      if (state.phase !== 'night') return 'wrong-phase';
      const role = state.roles[playerId];
      if (!NIGHT_ROLES.includes(role)) return 'no-night-action';
      if (state.acted.includes(playerId)) return 'already-acted';
      const t = move.target;
      if (typeof t !== 'string' || !state.players.includes(t) || state.out[t]) return 'bad-target';
      if (role === 'thief' && state.roles[t] === 'thief') return 'cannot-target-thief';
      if (role === 'kotwal' && t === playerId) return 'cannot-inspect-self';
      if (role === 'vaidya' && t === playerId && state.selfProtectUsed) return 'self-protect-used';
      return null;
    }
    if (move.type === 'vote') {
      if (keys.length !== 2 || !keys.includes('target')) return 'bad-move';
      if (state.phase !== 'vote') return 'wrong-phase';
      if (playerId in state.votes) return 'already-voted';
      const t = move.target;
      if (t === null) return null;
      if (typeof t !== 'string' || !state.players.includes(t) || state.out[t]) return 'bad-target';
      if (t === playerId) return 'cannot-vote-self';
      if (state.runoff && !state.runoff.includes(t)) return 'not-in-runoff';
      return null;
    }
    if (move.type === 'accuse') {
      if (!keys.every(k => k === 'type' || k === 'target' || k === 'why') || !keys.includes('target')) return 'bad-move';
      if (state.phase !== 'day') return 'wrong-phase';
      if (playerId in (state.accuse || {})) return 'already-accused';
      const t = move.target;
      if (move.why !== undefined && !WHY.includes(move.why)) return 'bad-move';
      if (t === null) return null;
      if (typeof t !== 'string' || !state.players.includes(t) || state.out[t]) return 'bad-target';
      if (t === playerId) return 'cannot-vote-self';
      return null;
    }
    return 'bad-move';
  },

  apply(state, playerId, move, { now }) {
    const s = clone(state);
    if (move.type === 'night') {
      const role = s.roles[playerId];
      s.acted.push(playerId);
      if (role === 'thief') s.nightActs.thief[playerId] = move.target;
      else if (role === 'vaidya') {
        s.nightActs.vaidya = move.target;
        if (move.target === playerId) s.selfProtectUsed = true;
      } else {
        s.nightActs.kotwal = move.target;
        s.inspections.push({ day: s.day, target: move.target, thief: s.roles[move.target] === 'thief' });
      }
    } else if (move.type === 'accuse') {
      s.accuse = { ...(s.accuse || {}), [playerId]: { target: move.target, why: move.target ? move.why || 'hunch' : null } };
    } else {
      s.votes[playerId] = move.target;
    }
    return settle(s, now);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadlineAt;
  },

  onDeadline(state, { now }) {
    if (state.phase === 'night') return resolveNight(state, now);
    if (state.phase === 'dawn') return endOfStage(state, now);
    if (state.phase === 'day') {
      return { ...state, phase: 'vote', votes: {}, deadlineAt: now + state.voteMs };
    }
    if (state.phase === 'vote') return tally(state, now);
    if (state.phase === 'tally') return endOfStage(state, now);
    return state;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const winners = state.players.filter(id => (state.roles[id] === 'thief') === (state.winner === 'thieves'));
    const scores = {};
    for (const id of state.players) scores[id] = winners.includes(id) ? 1 : 0;
    return { winners, draw: false, scores };
  },

  // A leaver is out of the game (their role is revealed when the reveal option is on). The game
  // continues unless a side has already won; a night or vote that was waiting on them moves on.
  removePlayer(state, playerId, { now }) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.out[playerId]) return state;
    const s = clone(state);
    takeOut(s, playerId, 'left', s.reveal);
    const w = winnerOf(s);
    if (w) { s.winner = w; return finish(s); }
    return settle(s, now);
  },
};

export default rules;
