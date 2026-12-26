// Darts: 1 to 4 players throw three darts a visit at a standard 20-segment board.
// Pure rules module (see games/README.md): no Math.random, no Date.now; state is plain JSON.
//
// Modes (option `mode`):
//   '501' / '301'  count down from 501 / 301 to exactly zero, finishing on a double (the bull,
//                  50, counts as a double). Going below zero, leaving 1, or reaching zero without
//                  a double is a bust: the visit ends and the score goes back to where it started.
//   'clock'        Around the Clock: hit 1, 2, ... 20 in order (any ring of the number counts),
//                  then the bull (25 or 50). First to hit the bull wins the leg.
// Legs: best of 1 or 3 (option `legs`); the first thrower rotates each leg.
//
// Throwing: a move is { type: 'throw', x, y }, the aim point in millimetres from the board centre
// (x right, y up), clamped to the cabinet. The engine adds the thrower's hand scatter: a Gaussian
// with the same sigma for every player, set by the room's `hand` option (steady / normal /
// shaky). The board's swaying reticle shows that spread; where the dart lands is decided here
// only, from the room rng, so no client can aim better than its hand allows. Bots aim with extra
// noise of their own by difficulty (bot.js) and then get the same hand scatter.
//
// A timeout throws a hurried dart at the middle of the board with three times the scatter.
// A player who leaves is out; the rest play on (the last one left wins). Solo play is a practice
// session: finish every leg; the score is the number of darts used.

export const R_BULL = 6.35;      // inner bull (50) radius, mm
export const R_OUTER_BULL = 15.9; // outer bull (25)
export const R_TREBLE_IN = 99;
export const R_TREBLE_OUT = 107;
export const R_DOUBLE_IN = 162;
export const R_DOUBLE_OUT = 170; // edge of the scoring area
export const R_BOARD = 225;      // edge of the board (number ring); aims are clamped to this square
export const NUMBERS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
export const HAND_SIGMA = { steady: 6, normal: 9, shaky: 13 }; // mm
export const TIMEOUT_SCATTER = 3;
export const VISIT_MS = 1900;   // darts stay on the board this long after a visit
export const LEG_MS = 3200;     // pause between legs
export const MAX_VISITS = 25;   // visits per player per leg before the leg is decided on position
export const HISTORY = 6;       // visits kept per player in the view

const OPTIONS = {
  mode: { values: ['501', '301', 'clock'], default: '501' },
  legs: { values: [1, 3], default: 1 },
  throwSeconds: { values: [10, 15, 20], default: 15 },
  hand: { values: ['steady', 'normal', 'shaky'], default: 'normal' },
};

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const pickOpt = (options, key) => {
  const o = OPTIONS[key];
  let v = isObj(options) ? options[key] : undefined;
  if (key === 'mode' && typeof v === 'number') v = String(v);
  return o.values.includes(v) ? v : o.default;
};
const fix = (v, d = 1) => Number(v.toFixed(d)) + 0;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const clone = (o) => JSON.parse(JSON.stringify(o));

export function gauss(rng) {
  const u = Math.max(1e-12, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Segment under a point (mm, y up). { score, mult, num, ring, label, double }.
// ring: 'bull' | 'outer' | 'single' | 'treble' | 'double' | 'miss'. Boundaries belong outward
// (exactly 99 mm is treble, exactly 170 mm is a miss).
export function segmentAt(x, y) {
  const r = Math.sqrt(x * x + y * y);
  if (!(r >= 0)) return { score: 0, mult: 0, num: 0, ring: 'miss', label: 'M', double: false };
  if (r < R_BULL) return { score: 50, mult: 2, num: 25, ring: 'bull', label: 'BULL', double: true };
  if (r < R_OUTER_BULL) return { score: 25, mult: 1, num: 25, ring: 'outer', label: '25', double: false };
  if (r >= R_DOUBLE_OUT) return { score: 0, mult: 0, num: 0, ring: 'miss', label: 'M', double: false };
  // clockwise angle from 12 o'clock, degrees
  let deg = (Math.atan2(x, y) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  const idx = Math.floor((deg + 9) / 18) % 20;
  const num = NUMBERS[idx];
  if (r >= R_TREBLE_IN && r < R_TREBLE_OUT) return { score: num * 3, mult: 3, num, ring: 'treble', label: `T${num}`, double: false };
  if (r >= R_DOUBLE_IN) return { score: num * 2, mult: 2, num, ring: 'double', label: `D${num}`, double: true };
  return { score: num, mult: 1, num, ring: 'single', label: String(num), double: false };
}

// Centre of a segment (for aiming): num 1..20 or 25, ring as in segmentAt.
export function segmentCentre(num, ring) {
  if (num === 25 || ring === 'bull' || ring === 'outer') return ring === 'outer' ? { x: 0, y: (R_BULL + R_OUTER_BULL) / 2 } : { x: 0, y: 0 };
  const idx = NUMBERS.indexOf(num);
  const r = ring === 'treble' ? (R_TREBLE_IN + R_TREBLE_OUT) / 2
    : ring === 'double' ? (R_DOUBLE_IN + R_DOUBLE_OUT) / 2
      : ring === 'inner' ? (R_OUTER_BULL + R_TREBLE_IN) / 2
        : (R_TREBLE_OUT + R_DOUBLE_IN) / 2;
  const a = (idx * 18 * Math.PI) / 180;
  return { x: fix(r * Math.sin(a), 2), y: fix(r * Math.cos(a), 2) };
}

// ---- checkout suggestions (double-out) ------------------------------------------------------
// Every dart that can score: singles, doubles, trebles, 25 and the bull.
const DARTS = (() => {
  const out = [];
  for (let n = 20; n >= 1; n--) out.push({ label: `T${n}`, score: n * 3, double: false, pref: 0 + (20 - n) });
  for (let n = 20; n >= 1; n--) out.push({ label: String(n), score: n, double: false, pref: 30 + (20 - n) });
  out.push({ label: '25', score: 25, double: false, pref: 55 });
  for (let n = 20; n >= 1; n--) out.push({ label: `D${n}`, score: n * 2, double: true, pref: 60 + (20 - n) });
  out.push({ label: 'BULL', score: 50, double: true, pref: 90 });
  return out;
})();
// Favourite finishing doubles first (the ones that halve nicely), the bull last.
const DOUBLE_RANK = ['D20', 'D16', 'D18', 'D12', 'D10', 'D8', 'D19', 'D14', 'D17', 'D15', 'D13', 'D11', 'D9', 'D6', 'D4', 'D7', 'D5', 'D3', 'D2', 'D1', 'BULL'];
const finishers = DARTS.filter((d) => d.double).sort((a, b) => DOUBLE_RANK.indexOf(a.label) - DOUBLE_RANK.indexOf(b.label));
const setups = DARTS.slice().sort((a, b) => a.pref - b.pref);
const memoCheckout = new Map();

// The usual way to finish `remaining` with at most `dartsLeft` darts, ending on a double:
// an array of labels such as ['T20', 'T20', 'BULL'], or null when there is no finish.
export function checkout(remaining, dartsLeft = 3) {
  const rem = Math.floor(Number(remaining));
  const n = Math.floor(Number(dartsLeft));
  if (!(rem >= 2) || rem > 170 || !(n >= 1)) return null;
  const k = `${rem}:${Math.min(3, n)}`;
  if (memoCheckout.has(k)) { const v = memoCheckout.get(k); return v ? v.slice() : null; }
  let best = null;
  for (let darts = 1; darts <= Math.min(3, n) && !best; darts++) {
    for (const f of finishers) {
      const left = rem - f.score;
      if (left < 0) continue;
      if (darts === 1) { if (left === 0) { best = [f.label]; break; } continue; }
      if (darts === 2) {
        const s = setups.find((d) => d.score === left);
        if (s) { best = [s.label, f.label]; break; }
        continue;
      }
      let found = null;
      for (const a of setups) {
        const b = setups.find((d) => d.score === left - a.score);
        if (b) { found = [a.label, b.label, f.label]; break; }
      }
      if (found) { best = found; break; }
    }
  }
  memoCheckout.set(k, best);
  return best ? best.slice() : null;
}

// ---- game flow -------------------------------------------------------------------------------
const activeIds = (s) => s.players.filter((id) => s.active[id]);
const startScore = (mode) => (mode === '301' ? 301 : 501);

function seatOrderFrom(s, startId) {
  const i = s.players.indexOf(startId);
  return s.players.slice(i).concat(s.players.slice(0, i)).filter((id) => s.active[id]);
}

function startLeg(s, now) {
  const ids = activeIds(s);
  const starter = ids[(s.leg - 1) % ids.length];
  s.starter = starter;
  s.remaining = Object.fromEntries(s.players.map((id) => [id, startScore(s.mode)]));
  s.target = Object.fromEntries(s.players.map((id) => [id, 1]));
  s.visits = Object.fromEntries(s.players.map((id) => [id, 0]));
  s.history = Object.fromEntries(s.players.map((id) => [id, []]));
  s.legWinners = null;
  return beginVisit(s, starter, now);
}

function beginVisit(s, id, now) {
  s.turn = id;
  s.dartsLeft = 3;
  s.visit = [];
  s.visitStart = s.remaining[id];
  s.phase = 'aim';
  s.deadlineAt = now + s.throwMs;
  return s;
}

function nextThrower(s, from) {
  const order = seatOrderFrom(s, from);
  return order.length > 1 ? order[1] : order[0] || null;
}

function legDecidedByCap(s) {
  return activeIds(s).every((id) => s.visits[id] >= MAX_VISITS);
}

function bestOnPosition(s) {
  const ids = activeIds(s);
  const key = (id) => (s.mode === 'clock' ? -s.target[id] : s.remaining[id]);
  const best = Math.min(...ids.map(key));
  return ids.filter((id) => key(id) === best);
}

function finish(s, winners, endedBy) {
  s.phase = 'over';
  s.turn = null;
  s.deadlineAt = null;
  s.winners = winners;
  s.draw = winners.length > 1;
  s.endedBy = endedBy;
  return s;
}

function endLeg(s, winners, now) {
  for (const id of winners) s.legsWon[id] += 1;
  s.legWinners = winners.slice();
  s.turn = null;
  s.dartsLeft = 0;
  const solo = s.players.length === 1;
  const champs = activeIds(s).filter((id) => s.legsWon[id] >= s.legsToWin);
  if (solo ? s.leg >= s.legs : champs.length) {
    return finish(s, solo ? activeIds(s) : champs, 'legs');
  }
  s.phase = 'legover';
  s.deadlineAt = now + LEG_MS;
  return s;
}

// The visit is over (three darts, a bust or a finish): record it and pause with darts on show.
function closeVisit(s, now) {
  const id = s.turn;
  const total = s.visit.reduce((a, d) => a + d.score, 0);
  const bust = s.visit.some((d) => d.bust);
  s.history[id] = [...s.history[id], { total: bust ? 0 : total, bust, darts: s.visit.map((d) => d.label) }].slice(-HISTORY);
  s.visits[id] += 1;
  s.phase = 'visit';
  s.deadlineAt = now + VISIT_MS;
  return s;
}

function afterVisitPause(s, now) {
  const id = s.turn;
  const done = s.mode === 'clock' ? s.target[id] > 21 : s.remaining[id] === 0;
  if (done) return endLeg(s, [id], now);
  if (legDecidedByCap(s)) return endLeg(s, bestOnPosition(s), now);
  let nxt = nextThrower(s, id);
  // skip anyone who has used up the visit cap while others still throw
  for (let k = 0; k < s.players.length && nxt && s.visits[nxt] >= MAX_VISITS; k++) nxt = nextThrower(s, nxt);
  return beginVisit(s, nxt, now);
}

function throwDart(s, aimX, aimY, auto, rng, now) {
  const id = s.turn;
  const sigma = HAND_SIGMA[s.hand] * (auto ? TIMEOUT_SCATTER : 1);
  const dx = gauss(rng) * sigma;
  const dy = gauss(rng) * sigma;
  const x = fix(clamp(aimX + dx, -R_BOARD - 40, R_BOARD + 40), 2);
  const y = fix(clamp(aimY + dy, -R_BOARD - 40, R_BOARD + 40), 2);
  const seg = segmentAt(x, y);
  const dart = { x, y, score: seg.score, mult: seg.mult, num: seg.num, ring: seg.ring, label: seg.label, bust: false, hit: false, out: false };
  s.darts += 1;
  s.dartsUsed[id] += 1;
  let ends = false;
  if (s.mode === 'clock') {
    const want = s.target[id];
    const hit = want === 21 ? seg.num === 25 : seg.num === want && seg.ring !== 'bull' && seg.ring !== 'outer';
    if (hit) { s.target[id] = want + 1; dart.hit = true; }
    dart.score = hit ? 1 : 0;
    if (s.target[id] > 21) { ends = true; dart.out = true; }
  } else {
    const left = s.remaining[id] - seg.score;
    if (left < 0 || left === 1 || (left === 0 && !seg.double)) {
      dart.bust = true;
      s.remaining[id] = s.visitStart;
      ends = true;
    } else {
      s.remaining[id] = left;
      if (left === 0) { dart.out = true; ends = true; }
    }
  }
  s.visit.push(dart);
  s.dartsLeft -= 1;
  s.lastThrow = { n: s.darts, by: id, aim: { x: fix(aimX, 2), y: fix(aimY, 2) }, ...dart, auto: !!auto };
  if (ends || s.dartsLeft <= 0) return closeVisit(s, now);
  s.phase = 'aim';
  s.deadlineAt = now + s.throwMs;
  return s;
}

export function validateThrow(move) {
  if (!isObj(move)) return 'bad-move';
  const keys = Object.keys(move).sort().join(',');
  if (keys !== 'type,x,y' || move.type !== 'throw') return 'bad-move';
  for (const k of ['x', 'y']) {
    if (typeof move[k] !== 'number' || !Number.isFinite(move[k])) return 'bad-aim';
    if (Math.abs(move[k]) > R_BOARD) return 'bad-aim';
  }
  return null;
}

const rules = {
  id: 'darts',
  minPlayers: 1,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options, now = 0 }) {
    const ids = Array.isArray(players) ? players.map(String) : [];
    if (ids.length < 1 || ids.length > 4 || new Set(ids).size !== ids.length) throw new Error('darts needs 1 to 4 distinct players');
    const mode = pickOpt(options, 'mode');
    const legs = pickOpt(options, 'legs');
    const s = {
      players: ids,
      active: Object.fromEntries(ids.map((id) => [id, true])),
      mode,
      legs,
      legsToWin: Math.ceil(legs / 2),
      throwMs: pickOpt(options, 'throwSeconds') * 1000,
      hand: pickOpt(options, 'hand'),
      leg: 1,
      legsWon: Object.fromEntries(ids.map((id) => [id, 0])),
      dartsUsed: Object.fromEntries(ids.map((id) => [id, 0])),
      darts: 0,
      lastThrow: null,
      winners: null,
      draw: false,
      endedBy: null,
    };
    return startLeg(s, now);
  },

  view(state) {
    const s = state;
    const t = s.turn;
    return {
      players: s.players.slice(),
      active: { ...s.active },
      mode: s.mode,
      legs: s.legs,
      legsToWin: s.legsToWin,
      leg: s.leg,
      hand: s.hand,
      sigma: HAND_SIGMA[s.hand],
      phase: s.phase,
      turn: t,
      starter: s.starter,
      dartsLeft: s.dartsLeft,
      visit: s.visit.map((d) => ({ ...d })),
      visitStart: s.visitStart,
      remaining: { ...s.remaining },
      target: { ...s.target },
      visits: { ...s.visits },
      legsWon: { ...s.legsWon },
      dartsUsed: { ...s.dartsUsed },
      history: clone(s.history),
      legWinners: s.legWinners ? s.legWinners.slice() : null,
      checkout: s.mode !== 'clock' && t && s.phase === 'aim' ? checkout(s.remaining[t], s.dartsLeft) : null,
      lastThrow: s.lastThrow ? clone(s.lastThrow) : null,
      darts: s.darts,
      throwMs: s.throwMs,
      deadline: s.deadlineAt,
      maxVisits: MAX_VISITS,
      winners: s.winners ? s.winners.slice() : null,
      draw: s.draw,
      endedBy: s.endedBy,
    };
  },

  actors(state) {
    return state.phase === 'aim' && state.turn ? [state.turn] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId) || !state.active[playerId]) return 'not-a-player';
    if (state.phase !== 'aim') return 'not-aiming';
    if (state.turn !== playerId) return 'not-your-turn';
    return validateThrow(move);
  },

  apply(state, playerId, move, { rng, now = 0 }) {
    const err = rules.validate(state, playerId, move);
    if (err) throw new Error(err);
    return throwDart(clone(state), move.x, move.y, false, rng, now);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadlineAt;
  },

  onDeadline(state, { rng, now = 0 }) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    if (s.phase === 'aim') return throwDart(s, 0, 0, true, rng, now);
    if (s.phase === 'visit') return afterVisitPause(s, now);
    if (s.phase === 'legover') {
      s.leg += 1;
      return startLeg(s, now);
    }
    return s;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const solo = state.players.length === 1;
    const scores = solo ? { ...state.dartsUsed } : { ...state.legsWon };
    return { winners: (state.winners || []).slice(), draw: !!state.draw, scores };
  },

  removePlayer(state, playerId, { now = 0 } = {}) {
    if (state.phase === 'over' || !state.players.includes(playerId) || !state.active[playerId]) return state;
    const s = clone(state);
    s.active[playerId] = false;
    const left = activeIds(s);
    if (left.length === 0) return finish(s, [], 'left');
    if (left.length === 1 && s.players.length > 1) return finish(s, left, 'left');
    if (s.turn === playerId && (s.phase === 'aim' || s.phase === 'visit')) {
      // their unfinished visit does not count; the next player throws
      s.remaining[playerId] = s.visitStart;
      const order = s.players.slice(s.players.indexOf(playerId) + 1).concat(s.players.slice(0, s.players.indexOf(playerId)));
      const nxt = order.find((id) => s.active[id]);
      if (legDecidedByCap(s)) return endLeg(s, bestOnPosition(s), now);
      return beginVisit(s, nxt, now);
    }
    return s;
  },
};

export default rules;
