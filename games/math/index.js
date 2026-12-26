// Math Duel: a quick-fire mental-math race for 2-4 players.
//
// Every round shows one question to everyone at once. The first correct answer scores 3, any later
// correct answer before the deadline scores 1, and a wrong answer locks that player out of the
// round with -1 (a score never drops below 0). The round ends when every player has answered or is
// locked out, or at the deadline; a short reveal follows before the next question.
//
// Questions are token lists (`expr`) so the client can render them with proper symbols and the bot
// can parse them from its own view. Tokens: integers, '+', '−', '×', '÷', '(', ')', '²' (postfix
// square) and '%' (binary "percent of": 25 % 80 = 20). The answer itself lives only in state.q.answer
// and is never put in a view until that round's reveal.

export const REVEAL_MS = 2200;
export const MAX_ABS_ANSWER = 99999;
export const HISTORY_MATCHES = 3; // rematches in a room skip the questions of this many matches
export const LEVEL_BOUNDS = { easy: [0, 20], medium: [0, 100], hard: [0, 999] };

const PCTS = [5, 10, 15, 20, 25, 30, 40, 50, 60, 75];

const ri = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1)); // inclusive
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

// --- question generation --------------------------------------------------------------------

function easyQ(rng) {
  if (rng() < 0.5) {
    const a = ri(rng, 1, 19);
    const b = ri(rng, 1, 20 - a);
    return { kind: 'add', expr: [a, '+', b], answer: a + b };
  }
  const a = ri(rng, 2, 20);
  const b = ri(rng, 1, a);
  return { kind: 'sub', expr: [a, '−', b], answer: a - b };
}

function mediumQ(rng) {
  const k = pick(rng, ['add', 'sub', 'mul', 'div']);
  if (k === 'add') {
    const a = ri(rng, 5, 90);
    const b = ri(rng, 3, 100 - a);
    return { kind: k, expr: [a, '+', b], answer: a + b };
  }
  if (k === 'sub') {
    const a = ri(rng, 15, 100);
    const b = ri(rng, 3, a - 1);
    return { kind: k, expr: [a, '−', b], answer: a - b };
  }
  if (k === 'mul') {
    const a = ri(rng, 2, 12);
    const b = ri(rng, 2, Math.min(12, Math.floor(100 / a)));
    return { kind: k, expr: [a, '×', b], answer: a * b };
  }
  const b = ri(rng, 2, 12);
  const q = ri(rng, 2, Math.min(12, Math.floor(100 / b)));
  return { kind: k, expr: [b * q, '÷', b], answer: q };
}

function hardQ(rng) {
  const k = pick(rng, ['mul-add', 'mul-sub', 'add-mul', 'paren-mul', 'div-add', 'square', 'square-add', 'pct']);
  switch (k) {
    case 'mul-add': {
      const a = ri(rng, 3, 15), b = ri(rng, 3, 12), c = ri(rng, 2, 60);
      return { kind: k, expr: ['(', a, '×', b, ')', '+', c], answer: a * b + c };
    }
    case 'mul-sub': {
      const a = ri(rng, 3, 15), b = ri(rng, 3, 12);
      const c = ri(rng, 1, Math.min(60, a * b - 1));
      return { kind: k, expr: ['(', a, '×', b, ')', '−', c], answer: a * b - c };
    }
    case 'add-mul': {
      const a = ri(rng, 2, 50), b = ri(rng, 3, 12), c = ri(rng, 3, 12);
      return { kind: k, expr: [a, '+', b, '×', c], answer: a + b * c };
    }
    case 'paren-mul': {
      const a = ri(rng, 2, 20), b = ri(rng, 2, 20), c = ri(rng, 2, 9);
      return { kind: k, expr: ['(', a, '+', b, ')', '×', c], answer: (a + b) * c };
    }
    case 'div-add': {
      const b = ri(rng, 2, 12), q = ri(rng, 2, 15), c = ri(rng, 2, 50);
      return { kind: k, expr: [b * q, '÷', b, '+', c], answer: q + c };
    }
    case 'square': {
      const n = ri(rng, 4, 25);
      return { kind: k, expr: [n, '²'], answer: n * n };
    }
    case 'square-add': {
      const n = ri(rng, 3, 15), c = ri(rng, 2, 40);
      return { kind: k, expr: [n, '²', '+', c], answer: n * n + c };
    }
    default: {
      // p % of N, N a round number chosen so the result is whole.
      const p = pick(rng, PCTS);
      const step = 100 / gcd(p, 100); // N must be a multiple of this
      const choices = [];
      for (let n = step; n <= 800; n += step) if (n % 10 === 0) choices.push(n);
      const n = pick(rng, choices);
      return { kind: 'pct', expr: [p, '%', n], answer: (p * n) / 100 };
    }
  }
}

function gcd(a, b) { return b ? gcd(b, a % b) : a; }

export function makeQuestion(level, rng) {
  if (level === 'easy') return easyQ(rng);
  if (level === 'hard') return hardQ(rng);
  return mediumQ(rng);
}

// --- helpers --------------------------------------------------------------------------------

const clone = (s) => JSON.parse(JSON.stringify(s));

function startRound(s, rng, now) {
  s.phase = 'question';
  // No repeated question in one match or from the room's last few matches: re-draw until fresh. If
  // that keeps failing the oldest match is forgotten first.
  const seen = s.seen || (s.seen = []);
  const past = s.past || (s.past = []);
  const used = (q) => {
    const key = q.expr.join(' ');
    return seen.includes(key) || past.some((keys) => keys.includes(key));
  };
  let q = makeQuestion(s.options.level, rng);
  for (let k = 1; used(q); k += 1) {
    if (k % 100 === 0) {
      if (!past.length) break;
      past.shift();
    }
    q = makeQuestion(s.options.level, rng);
  }
  seen.push(q.expr.join(' '));
  s.q = q;
  s.startedAt = now;
  s.endsAt = now + s.options.time * 1000;
  s.subs = {};
  s.firstId = null;
  s.last = null;
}

function finish(s) {
  s.phase = 'over';
  s.endsAt = null;
}

function reveal(s, now) {
  // Streaks: a correct answer extends it, anything else resets it.
  for (const id of s.active) {
    const sub = s.subs[id];
    s.streaks[id] = sub && sub.status === 'correct' ? (s.streaks[id] || 0) + 1 : 0;
  }
  s.last = {
    round: s.round,
    expr: s.q.expr,
    answer: s.q.answer,
    firstId: s.firstId,
    results: clone(s.subs),
  };
  s.phase = 'reveal';
  s.endsAt = now + REVEAL_MS;
}

function allDone(s) {
  return s.active.every((id) => s.subs[id]);
}

function isInt(v) {
  return typeof v === 'number' && Number.isSafeInteger(v);
}

// --- rules module ---------------------------------------------------------------------------

const rules = {
  id: 'math',
  minPlayers: 2,
  maxPlayers: 4,
  options: {
    questions: { values: [5, 10, 15], default: 10 },
    level: { values: ['easy', 'medium', 'hard'], default: 'medium' },
    time: { values: [10, 15, 20], default: 15 },
  },

  // `previous` is the last match's state in the same room, if any (server/gameRooms.js).
  // What a later match must not repeat, kept by the server for a new room with the same people
  // (a rematch invite): server/gameRooms.js passes it back to setup as `previous`.
  carry(state) { return { past: state.past || [], seen: state.seen || [] }; },
  setup({ players, options = {}, rng, now, previous = null }) {
    const o = {};
    for (const [k, spec] of Object.entries(rules.options)) {
      o[k] = spec.values.includes(options[k]) ? options[k] : spec.default;
    }
    const s = {
      players: [...players],
      active: [...players],
      options: o,
      round: 0,
      scores: Object.fromEntries(players.map((p) => [p, 0])),
      streaks: Object.fromEntries(players.map((p) => [p, 0])),
      phase: 'question',
      q: null,
      startedAt: 0,
      endsAt: null,
      subs: {},
      firstId: null,
      last: null,
      forfeitWinner: null,
      seen: [],
      past: [...(previous?.past || []), previous?.seen || []].filter((keys) => keys.length).slice(-HISTORY_MATCHES),
    };
    startRound(s, rng, now);
    return s;
  },

  view(state, playerId) {
    const s = state;
    const inQuestion = s.phase === 'question';
    const status = {};
    for (const id of s.players) {
      const sub = s.subs[id];
      if (!s.active.includes(id)) status[id] = 'left';
      else if (!sub) status[id] = inQuestion ? 'thinking' : 'missed';
      else if (sub.status === 'wrong') status[id] = 'locked';
      else status[id] = id === s.firstId ? 'first' : 'answered';
    }
    const mineSub = playerId ? s.subs[playerId] : null;
    const v = {
      game: 'math',
      phase: s.phase,
      round: s.round + 1,
      total: s.options.questions,
      level: s.options.level,
      timeLimit: s.options.time,
      players: [...s.players],
      active: [...s.active],
      scores: { ...s.scores },
      streaks: { ...s.streaks },
      q: s.q ? { expr: [...s.q.expr] } : null,
      startedAt: s.startedAt,
      deadline: s.endsAt,
      status,
      mine: mineSub ? { value: mineSub.value, status: mineSub.status, points: mineSub.points } : null,
      reveal: null,
      result: null,
    };
    if (s.phase !== 'question' && s.last) {
      v.reveal = {
        round: s.last.round + 1,
        answer: s.last.answer,
        firstId: s.last.firstId,
        results: clone(s.last.results),
      };
      if (s.phase === 'reveal') v.q = { expr: [...s.last.expr] };
    }
    if (s.phase === 'over') v.result = rules.result(s);
    return v;
  },

  actors(state) {
    if (state.phase !== 'question') return [];
    return state.active.filter((id) => !state.subs[id]);
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-in-game';
    if (!state.active.includes(playerId)) return 'not-in-game';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const keys = Object.keys(move);
    if (keys.length !== 1 || keys[0] !== 'answer') return 'bad-move';
    if (!isInt(move.answer) || Math.abs(move.answer) > MAX_ABS_ANSWER) return 'bad-answer';
    if (state.phase !== 'question') return 'round-closed';
    if (state.subs[playerId]) return 'already-answered';
    return null;
  },

  apply(state, playerId, move, { now }) {
    const s = clone(state);
    const value = move.answer;
    const ms = Math.max(0, now - s.startedAt);
    let status = 'wrong';
    let points = s.scores[playerId] > 0 ? -1 : 0; // a score never drops below 0
    if (value === s.q.answer) {
      status = 'correct';
      points = s.firstId ? 1 : 3;
      if (!s.firstId) s.firstId = playerId;
    }
    s.scores[playerId] += points;
    s.subs[playerId] = { value, status, points, ms };
    if (allDone(s)) reveal(s, now);
    return s;
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.endsAt;
  },

  onDeadline(state, { rng, now }) {
    const s = clone(state);
    if (s.phase === 'question') {
      reveal(s, now);
    } else if (s.phase === 'reveal') {
      if (s.round + 1 >= s.options.questions) finish(s);
      else { s.round += 1; startRound(s, rng, now); }
    }
    return s;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const scores = { ...state.scores };
    if (state.forfeitWinner) return { winners: [state.forfeitWinner], draw: false, scores };
    if (!state.active.length) return { winners: [], draw: true, scores };
    const best = Math.max(...state.active.map((id) => scores[id]));
    const winners = state.active.filter((id) => scores[id] === best);
    return { winners, draw: winners.length > 1, scores };
  },

  removePlayer(state, playerId, { now }) {
    if (!state.active.includes(playerId) || state.phase === 'over') return state;
    const s = clone(state);
    s.active = s.active.filter((id) => id !== playerId);
    s.streaks[playerId] = 0;
    if (s.active.length < 2) {
      s.forfeitWinner = s.active[0] || null;
      finish(s);
      return s;
    }
    if (s.phase === 'question' && allDone(s)) reveal(s, now);
    return s;
  },
};

export default rules;
