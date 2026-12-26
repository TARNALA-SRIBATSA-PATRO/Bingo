// Hand Cricket: two players throw 1 to 6 fingers at the same time. Same number: the batter is out.
// Otherwise the batter scores their own number.
//
// Flow: call (the caller says odd or even) -> toss (both throw, the sum decides) -> decide (toss
// winner bats or bowls) -> play / reveal per ball -> break between innings -> over.
// Moves: { call: 'odd'|'even' } | { n: 1..6 } | { choose: 'bat'|'bowl' }.
// A pick stays in state until both are in; view() only ever says that the other player has picked.

export const REVEAL_MS = 1500;
export const BREAK_MS = 4000;
export const BALLS_PER_OVER = 6;

const OPTIONS = {
  overs: { values: [1, 2, 5], default: 2 },
  wickets: { values: [1, 3], default: 1 },
  pickSeconds: { values: [10, 15, 30], default: 15 },
};

const clone = (s) => JSON.parse(JSON.stringify(s));
const isNum = (n) => Number.isInteger(n) && n >= 1 && n <= 6;
const die = (rng) => Math.min(6, 1 + Math.floor(rng() * 6));
const otherOf = (s, id) => s.players.find((p) => p !== id);

function clearPicks(s) {
  for (const id of s.players) s.picks[id] = null;
}

function toPick(s, phase, now) {
  s.phase = phase;
  clearPicks(s);
  s.deadlineAt = now + s.pickMs;
}

function end(s, winner, why) {
  s.phase = 'over';
  s.winner = winner;
  s.endedBy = why;
  s.deadlineAt = null;
}

function settleToss(s, now) {
  const [a, b] = s.players;
  const sum = s.picks[a] + s.picks[b];
  const winner = (sum % 2 ? 'odd' : 'even') === s.call ? s.caller : otherOf(s, s.caller);
  s.toss = { picks: { [a]: s.picks[a], [b]: s.picks[b] }, sum, winner };
  toPick(s, 'decide', now);
}

function decide(s, choice, now) {
  s.bat = choice === 'bat' ? s.toss.winner : otherOf(s, s.toss.winner);
  s.first = s.bat;
  toPick(s, 'play', now);
}

function innings(s) {
  const chase = s.innings === 1;
  const done = s.wkts >= s.options.wickets || s.bowled >= s.balls;
  const bowl = otherOf(s, s.bat);
  if (chase && s.runs[s.bat] > s.runs[bowl]) return 'chased';
  return done ? 'closed' : null;
}

function bowlBall(s, now) {
  const bowl = otherOf(s, s.bat);
  const bn = s.picks[s.bat];
  const out = bn === s.picks[bowl];
  if (out) s.wkts += 1;
  else s.runs[s.bat] += bn;
  s.bowled += 1;
  s.history.push({ inn: s.innings, bat: s.bat, picks: { [s.bat]: bn, [bowl]: s.picks[bowl] }, out, runs: out ? 0 : bn });
  s.phase = 'reveal';
  clearPicks(s);
  s.deadlineAt = now + REVEAL_MS;
}

function afterReveal(s, now) {
  const state = innings(s);
  if (!state) return toPick(s, 'play', now);
  if (s.innings === 0) {
    s.phase = 'break';
    s.deadlineAt = now + BREAK_MS;
    return undefined;
  }
  const [a, b] = s.players;
  const winner = s.runs[a] > s.runs[b] ? a : s.runs[b] > s.runs[a] ? b : null;
  return end(s, winner, state);
}

const rules = {
  id: 'handcricket',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options = {}, rng, now }) {
    const ids = players.slice(0, 2).map(String);
    if (ids.length !== 2 || ids[0] === ids[1]) throw new Error('handcricket needs two players');
    const o = {};
    for (const [k, spec] of Object.entries(OPTIONS)) o[k] = spec.values.includes(options?.[k]) ? options[k] : spec.default;
    const pickMs = o.pickSeconds * 1000;
    return {
      players: ids,
      options: o,
      balls: o.overs * BALLS_PER_OVER,
      pickMs,
      phase: 'call',
      caller: ids[rng() < 0.5 ? 0 : 1],
      call: null,
      toss: null,
      picks: { [ids[0]]: null, [ids[1]]: null },
      first: null,
      bat: null,
      innings: 0,
      runs: { [ids[0]]: 0, [ids[1]]: 0 },
      wkts: 0,
      bowled: 0,
      history: [],
      deadlineAt: now + pickMs,
      winner: null,
      endedBy: null,
    };
  },

  view(state, playerId) {
    const s = state;
    const seat = s.players.includes(playerId);
    const picked = {};
    for (const id of s.players) picked[id] = s.picks[id] != null;
    const bowl = s.bat ? otherOf(s, s.bat) : null;
    return {
      players: [...s.players],
      overs: s.options.overs,
      wickets: s.options.wickets,
      balls: s.balls,
      pickMs: s.pickMs,
      phase: s.phase,
      caller: s.caller,
      call: s.call,
      toss: s.toss ? clone(s.toss) : null,
      picked,
      myPick: seat ? s.picks[playerId] : null,
      bat: s.bat,
      bowl,
      innings: s.innings,
      runs: { ...s.runs },
      wkts: s.wkts,
      bowled: s.bowled,
      target: s.innings === 1 && bowl ? s.runs[bowl] + 1 : null,
      history: clone(s.history),
      deadline: s.deadlineAt,
      winner: s.winner,
      endedBy: s.endedBy,
    };
  },

  actors(state) {
    switch (state.phase) {
      case 'call': return [state.caller];
      case 'decide': return [state.toss.winner];
      case 'toss':
      case 'play': return state.players.filter((id) => state.picks[id] == null);
      default: return [];
    }
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const keys = Object.keys(move);
    if (keys.length !== 1) return 'bad-move';
    if (!rules.actors(state).includes(playerId)) return 'not-your-turn';
    if (state.phase === 'call') return keys[0] === 'call' && (move.call === 'odd' || move.call === 'even') ? null : 'bad-move';
    if (state.phase === 'decide') return keys[0] === 'choose' && (move.choose === 'bat' || move.choose === 'bowl') ? null : 'bad-move';
    return keys[0] === 'n' && isNum(move.n) ? null : 'bad-number';
  },

  apply(state, playerId, move, { now }) {
    const s = clone(state);
    if (s.phase === 'call') {
      s.call = move.call;
      toPick(s, 'toss', now);
    } else if (s.phase === 'decide') {
      decide(s, move.choose, now);
    } else {
      s.picks[playerId] = move.n;
      if (s.players.every((id) => s.picks[id] != null)) {
        if (s.phase === 'toss') settleToss(s, now);
        else bowlBall(s, now);
      }
    }
    return s;
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadlineAt;
  },

  // Missed turns are thrown at random; between-ball pauses move the match on.
  onDeadline(state, { rng, now }) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    if (s.phase === 'call') {
      s.call = rng() < 0.5 ? 'odd' : 'even';
      toPick(s, 'toss', now);
    } else if (s.phase === 'decide') {
      decide(s, rng() < 0.5 ? 'bat' : 'bowl', now);
    } else if (s.phase === 'toss' || s.phase === 'play') {
      for (const id of s.players) if (s.picks[id] == null) s.picks[id] = die(rng);
      if (s.phase === 'toss') settleToss(s, now);
      else bowlBall(s, now);
    } else if (s.phase === 'reveal') {
      afterReveal(s, now);
    } else if (s.phase === 'break') {
      s.bat = otherOf(s, s.bat);
      s.innings = 1;
      s.wkts = 0;
      s.bowled = 0;
      toPick(s, 'play', now);
    }
    return s;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const scores = { ...state.runs };
    if (state.winner) return { winners: [state.winner], draw: false, scores };
    return { winners: [], draw: true, scores };
  },

  removePlayer(state, playerId) {
    if (state.phase === 'over' || !state.players.includes(playerId)) return state;
    const s = clone(state);
    clearPicks(s);
    end(s, otherOf(s, playerId), 'left');
    return s;
  },
};

export default rules;
