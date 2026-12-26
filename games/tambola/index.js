// Tambola (Housie). A caller draws 1..90 on a clock; players mark their own tickets and claim
// prizes. The server checks every claim against the numbers really called. Pure and
// deterministic: the bag is shuffled with `rng` in setup and only ever revealed number by number.
//
// Moves:
//   { t: 'mark', ticket, n, on }   mark or unmark a number on your own ticket (called numbers only)
//   { t: 'claim', prize }          claim a prize; a false claim is a "bogey" and blocks you briefly
//
// Ties: all valid claims made before the next number is drawn share a prize.

export const PRIZES = ['early5', 'top', 'middle', 'bottom', 'corners', 'full'];
export const POINTS = { early5: 10, top: 15, middle: 15, bottom: 15, corners: 10, full: 40 };
export const PACE_MS = { slow: 8000, normal: 5500, fast: 3500 };
export const START_MS = 4000;       // before the first number
export const LAST_CALL_MS = 3000;   // grace after Full House or the 90th number, so ties can claim
export const BOGEY_CALLS = 3;       // a false claim: no claims until this many more numbers are called
export const TABLE_LIMIT = 50;      // players a table can hold by these rules
// The platform registry (games/registry.js checkRules) refuses games above this seat count.
const PLATFORM_LIMIT = 50;

export const columnOf = (n) => (n === 90 ? 8 : Math.floor(n / 10));
export const columnRange = (c) => (c === 0 ? [1, 9] : c === 8 ? [80, 90] : [c * 10, c * 10 + 9]);

const randInt = (rng, n) => Math.min(n - 1, Math.floor(rng() * n));
function shuffle(list, rng) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// A 3 x 9 ticket: 15 numbers, 5 in each row, 1 to 3 in each column, each column ascending from
// top to bottom. 0 is a blank.
export function makeTicket(rng) {
  const counts = Array(9).fill(1);
  for (let extra = 6; extra > 0;) {
    const c = randInt(rng, 9);
    if (counts[c] < 3) { counts[c]++; extra--; }
  }
  const grid = [0, 1, 2].map(() => Array(9).fill(0));
  const room = [5, 5, 5];
  // Fullest columns first, each into the rows with the most space left: every row ends at 5.
  const order = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8], rng).sort((a, b) => counts[b] - counts[a]);
  for (const c of order) {
    const rows = shuffle([0, 1, 2], rng).sort((a, b) => room[b] - room[a]).slice(0, counts[c]).sort();
    const [lo, hi] = columnRange(c);
    const pool = [];
    for (let n = lo; n <= hi; n++) pool.push(n);
    const picked = shuffle(pool, rng).slice(0, counts[c]).sort((a, b) => a - b);
    rows.forEach((r, i) => { grid[r][c] = picked[i]; room[r]--; });
  }
  return grid;
}

export const numbersOf = (ticket) => ticket.flat().filter(Boolean);
const rowNumbers = (ticket, r) => ticket[r].filter(Boolean);

// The numbers a prize needs on one ticket. Early Five is any five, so it needs a count instead.
export function patternOf(ticket, prize) {
  if (prize === 'top') return rowNumbers(ticket, 0);
  if (prize === 'middle') return rowNumbers(ticket, 1);
  if (prize === 'bottom') return rowNumbers(ticket, 2);
  if (prize === 'corners') {
    const t = rowNumbers(ticket, 0);
    const b = rowNumbers(ticket, 2);
    return [t[0], t[t.length - 1], b[0], b[b.length - 1]];
  }
  return numbersOf(ticket);
}

export function satisfies(ticket, prize, called) {
  if (prize === 'early5') return numbersOf(ticket).filter((n) => called.has(n)).length >= 5;
  return patternOf(ticket, prize).every((n) => called.has(n));
}

// How many numbers had been called when this ticket first satisfied the prize (null: not yet).
export function completedAt(ticket, prize, calledList) {
  const need = prize === 'early5' ? null : new Set(patternOf(ticket, prize));
  const mine = need || new Set(numbersOf(ticket));
  let left = need ? need.size : 5;
  for (let i = 0; i < calledList.length; i++) {
    if (mine.has(calledList[i]) && --left === 0) return i + 1;
  }
  return null;
}

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const prizeOpen = (s, key) => s.prizes[key].winners.length === 0 || s.prizes[key].call === s.called.length;

export function pointsOf(state) {
  const out = Object.fromEntries(state.order.map((id) => [id, 0]));
  for (const key of PRIZES) {
    const w = state.prizes[key].winners;
    for (const id of w) out[id] = Math.round((out[id] + POINTS[key] / w.length) * 10) / 10;
  }
  return out;
}

const activeIds = (s) => s.order.filter((id) => !s.players[id].left);

const game = {
  id: 'tambola',
  minPlayers: 2,
  maxPlayers: Math.min(TABLE_LIMIT, PLATFORM_LIMIT),
  options: {
    tickets: { values: [1, 2], default: 1 },
    pace: { values: ['slow', 'normal', 'fast'], default: 'normal' },
    autoMark: { values: ['off', 'on'], default: 'off' },
    calls: { values: ['names', 'plain'], default: 'names' },
  },

  setup({ players, options = {}, rng, now }) {
    const count = options.tickets === 2 ? 2 : 1;
    const pace = has(PACE_MS, options.pace) ? options.pace : 'normal';
    const bag = shuffle(Array.from({ length: 90 }, (_, i) => i + 1), rng);
    const seats = {};
    for (const id of players) {
      const tickets = Array.from({ length: count }, () => makeTicket(rng));
      seats[id] = { tickets, marks: tickets.map(() => []), blockedUntil: 0, left: false };
    }
    return {
      order: players.slice(),
      players: seats,
      pace,
      autoMark: options.autoMark === 'on',
      calls: options.calls === 'plain' ? 'plain' : 'names',
      bag,
      called: [],
      prizes: Object.fromEntries(PRIZES.map((k) => [k, { winners: [], call: 0 }])),
      nextAt: now + START_MS,
      event: null, // the last claim, for everyone: { id, type: 'win' | 'bogey', by, prize }
      events: 0,
      done: false,
    };
  },

  view(state, playerId) {
    const seat = playerId && has(state.players, playerId) ? state.players[playerId] : null;
    const called = new Set(state.called);
    return {
      pace: state.pace,
      interval: PACE_MS[state.pace],
      autoMark: state.autoMark,
      calls: state.calls,
      called: state.called.slice(),
      last: state.called.length ? state.called[state.called.length - 1] : null,
      deadline: state.done ? null : state.nextAt,
      lastCall: !state.done && (state.prizes.full.winners.length > 0 || state.bag.length === 0),
      done: state.done,
      prizes: Object.fromEntries(PRIZES.map((k) => [k, {
        points: POINTS[k],
        winners: state.prizes[k].winners.slice(),
        open: !state.done && prizeOpen(state, k),
      }])),
      players: state.order.map((id) => ({ id, left: state.players[id].left, bogeys: state.players[id].bogeys || 0 })),
      scores: pointsOf(state),
      event: state.event ? { ...state.event } : null,
      me: seat ? {
        tickets: seat.tickets.map((t) => t.map((r) => r.slice())),
        marks: seat.tickets.map((t, i) => (state.autoMark ? numbersOf(t).filter((n) => called.has(n)) : seat.marks[i].slice())),
        blocked: Math.max(0, seat.blockedUntil - state.called.length),
      } : null,
    };
  },

  actors(state) {
    return state.done ? [] : activeIds(state);
  },

  validate(state, playerId, move) {
    if (state.done) return 'game-over';
    if (typeof playerId !== 'string' || !has(state.players, playerId) || state.players[playerId].left) return 'not-a-player';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const seat = state.players[playerId];
    if (move.t === 'mark') {
      if (state.autoMark) return 'auto-marking';
      if (!isInt(move.ticket, 0, seat.tickets.length - 1) || !isInt(move.n, 1, 90) || typeof move.on !== 'boolean') return 'bad-move';
      if (!numbersOf(seat.tickets[move.ticket]).includes(move.n)) return 'not-on-ticket';
      if (move.on && !state.called.includes(move.n)) return 'not-called';
      return null;
    }
    if (move.t === 'claim') {
      if (!PRIZES.includes(move.prize)) return 'bad-move';
      if (!state.called.length) return 'not-started';
      if (!prizeOpen(state, move.prize)) return 'prize-gone';
      if (state.prizes[move.prize].winners.includes(playerId)) return 'already-claimed';
      if (seat.blockedUntil > state.called.length) return 'blocked';
      return null;
    }
    return 'bad-move';
  },

  apply(state, playerId, move, { now }) {
    const seat = state.players[playerId];
    const withSeat = (next) => ({ ...state.players, [playerId]: next });
    if (move.t === 'mark') {
      const marks = seat.marks.map((m, i) => {
        if (i !== move.ticket) return m;
        const rest = m.filter((n) => n !== move.n);
        return move.on ? [...rest, move.n] : rest;
      });
      return { ...state, players: withSeat({ ...seat, marks }) };
    }
    const called = new Set(state.called);
    const events = state.events + 1;
    const good = seat.tickets.some((t) => satisfies(t, move.prize, called));
    const event = { id: events, type: good ? 'win' : 'bogey', by: playerId, prize: move.prize };
    if (!good) {
      return { ...state, events, event, players: withSeat({ ...seat, blockedUntil: state.called.length + BOGEY_CALLS, bogeys: (seat.bogeys || 0) + 1 }) };
    }
    const prizes = {
      ...state.prizes,
      [move.prize]: { winners: [...state.prizes[move.prize].winners, playerId], call: state.called.length },
    };
    // Full House closes the game after a short wait for anyone who completed it on the same number.
    let { nextAt } = state;
    if (move.prize === 'full' && state.prizes.full.winners.length === 0) nextAt = now + LAST_CALL_MS;
    return { ...state, events, event, prizes, nextAt };
  },

  deadline(state) {
    return state.done ? null : state.nextAt;
  },

  onDeadline(state, { now }) {
    if (state.done) return state;
    if (state.prizes.full.winners.length || !state.bag.length) return { ...state, done: true };
    const bag = state.bag.slice(0, -1);
    const called = [...state.called, state.bag[state.bag.length - 1]];
    return { ...state, bag, called, nextAt: now + (bag.length ? PACE_MS[state.pace] : LAST_CALL_MS + PACE_MS[state.pace]) };
  },

  result(state) {
    if (!state.done) return null;
    const scores = pointsOf(state);
    const active = activeIds(state);
    if (active.length === 1) return { winners: active, draw: false, scores };
    const top = Math.max(0, ...active.map((id) => scores[id]));
    const winners = top > 0 ? active.filter((id) => scores[id] === top) : [];
    return { winners, draw: winners.length === 0, scores };
  },

  removePlayer(state, playerId) {
    if (state.done || !has(state.players, playerId) || state.players[playerId].left) return state;
    const players = { ...state.players, [playerId]: { ...state.players[playerId], left: true } };
    const next = { ...state, players };
    if (activeIds(next).length < 2) next.done = true;
    return next;
  },
};

export default game;
