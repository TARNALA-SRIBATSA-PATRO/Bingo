// Backgammon rules module. Pure, dependency-free, deterministic given rng and now.
// State is plain JSON. See games/README.md for the contract.
//
// Board: `points` is 24 signed counts, > 0 for seat 0 and < 0 for seat 1. Seat 0 moves from index 23
// toward 0 (home board 0..5, enters at 24 - d, bears off below 0); seat 1 moves 0 -> 23 (home 18..23,
// enters at d - 1, bears off above 23). bar and off are [seat0, seat1].
//
// Move generation works in a "frame": the mover always runs 23 -> 0, mine > 0, theirs < 0,
// from 24 = the bar, to -1 = borne off. The bot shares these helpers.

export const CHECKERS = 15;
export const AWAY_AFTER = 3;
export const AWAY_MS = 2500;
export const GAMEOVER_MS = 4000;
export const CUBE_MAX = 64;

// Standard opening position (seat 0 positive).
export const START = (() => {
  const p = new Array(24).fill(0);
  p[23] = 2; p[12] = 5; p[7] = 3; p[5] = 5;
  p[0] = -2; p[11] = -5; p[16] = -3; p[18] = -5;
  return p;
})();

const OPTIONS = {
  match: { values: [1, 3, 5], default: 1 },
  cube: { values: ['off', 'on'], default: 'off' },
  turnTime: { values: [30, 60], default: 30 },
};

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  const v = typeof o.default === 'number' ? Number(raw) : raw;
  if (!o.values.includes(v)) throw new Error(`bad-option-${name}`);
  return v;
}

const clone = (s) => JSON.parse(JSON.stringify(s));
const rollDie = (rng) => {
  const r = Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
  return 1 + Math.floor(r * 6);
};

// ---------- frame helpers (shared with the bot) ----------

// Position in the mover's frame: { b: number[24], bar, obar, off, ooff }.
export function toFrame(points, bar, off, seat) {
  const b = new Array(24);
  if (seat === 0) for (let r = 0; r < 24; r++) b[r] = points[r];
  else for (let r = 0; r < 24; r++) b[r] = -points[23 - r];
  return { b, bar: bar[seat], obar: bar[1 - seat], off: off[seat], ooff: off[1 - seat] };
}

export function fromFrame(p, seat) {
  const points = new Array(24);
  if (seat === 0) for (let r = 0; r < 24; r++) points[r] = p.b[r];
  else for (let r = 0; r < 24; r++) points[23 - r] = -p.b[r];
  const bar = seat === 0 ? [p.bar, p.obar] : [p.obar, p.bar];
  const off = seat === 0 ? [p.off, p.ooff] : [p.ooff, p.off];
  return { points, bar, off };
}

// Frame index <-> board index / 'bar' / 'off'.
export const frameToAbs = (r, seat, isFrom) => (r === 24 && isFrom ? 'bar' : r === -1 && !isFrom ? 'off' : seat === 0 ? r : 23 - r);
export const absToFrame = (a, seat, isFrom) => (a === 'bar' && isFrom ? 24 : a === 'off' && !isFrom ? -1 : seat === 0 ? a : 23 - a);

export function canBearOff(p) {
  if (p.bar > 0) return false;
  for (let r = 6; r < 24; r++) if (p.b[r] > 0) return false;
  return true;
}

// Single steps for one die in a frame position: [{ from, to }] (frame indices).
export function stepsFor(p, d) {
  const b = p.b;
  if (p.bar > 0) {
    const t = 24 - d;
    return b[t] >= -1 ? [{ from: 24, to: t }] : [];
  }
  const out = [];
  const bo = canBearOff(p);
  let highest = -1;
  if (bo) for (let r = 5; r >= 0; r--) if (b[r] > 0) { highest = r; break; }
  for (let r = 23; r >= 0; r--) {
    if (b[r] <= 0) continue;
    const t = r - d;
    if (t >= 0) { if (b[t] >= -1) out.push({ from: r, to: t }); }
    else if (bo && (t === -1 || r === highest)) out.push({ from: r, to: -1 });
  }
  return out;
}

// Applies one frame step; returns a new position and whether a blot was hit.
export function applyFrameStep(p, s) {
  const b = p.b.slice();
  let { bar, obar, off } = p;
  let hit = false;
  if (s.from === 24) bar -= 1; else b[s.from] -= 1;
  if (s.to === -1) off += 1;
  else {
    if (b[s.to] === -1) { b[s.to] = 0; obar += 1; hit = true; }
    b[s.to] += 1;
  }
  return { p: { b, bar, obar, off, ooff: p.ooff }, hit };
}

const KEYBUF = new Array(27);
export function posKey(p) {
  const b = p.b;
  for (let r = 0; r < 24; r++) KEYBUF[r] = b[r] + 48;
  KEYBUF[24] = p.bar + 48; KEYBUF[25] = p.obar + 48; KEYBUF[26] = p.off + 48;
  return String.fromCharCode.apply(null, KEYBUF);
}

function addFirsts(node, firsts) {
  for (const f of firsts) {
    let dup = false;
    for (const x of node.firsts) if (x.from === f.from && x.to === f.to && x.die === f.die) { dup = true; break; }
    if (dup) continue;
    if (!node.own) { node.firsts = node.firsts.slice(); node.own = true; }
    node.firsts.push(f);
  }
}
const seqOf = (link) => { const out = []; for (let l = link; l; l = l.prev) out.push(l.step); return out.reverse(); };

// Every distinct end position reachable with `dice` (array of remaining die values) using as many
// dice as the rules require. Returns { maxLen, finals: [{ p, firsts: [{from,to,die}], seq }] } where
// `firsts` are the legal first steps leading to that position and `seq` one full step list.
// `limit` caps the nodes per level (only the bot passes it).
export function enumerate(p0, dice, limit = Infinity) {
  if (!dice.length) return { maxLen: 0, finals: [] };
  const orders = dice.length === 2 && dice[0] !== dice[1] ? [[dice[0], dice[1]], [dice[1], dice[0]]] : [dice.slice()];
  let maxLen = 0;
  const byLevel = []; // per level: Map key -> node
  for (const order of orders) {
    let level = [{ p: p0, firsts: null, link: null, own: false }];
    for (let k = 0; k < order.length; k++) {
      const d = order[k];
      const lvl = k + 1;
      if (!byLevel[lvl]) byLevel[lvl] = new Map();
      const all = byLevel[lvl];
      const next = [];
      for (const node of level) {
        const steps = stepsFor(node.p, d);
        for (let i = 0; i < steps.length; i++) {
          const s = steps[i];
          const { p } = applyFrameStep(node.p, s);
          const key = posKey(p);
          const prev = all.get(key);
          if (prev) {
            if (node.firsts) addFirsts(prev, node.firsts);
            else addFirsts(prev, [{ from: s.from, to: s.to, die: d }]);
            continue;
          }
          if (all.size >= limit) continue;
          const step = { from: s.from, to: s.to, die: d };
          const n = { p, firsts: node.firsts || [step], own: !node.firsts, link: { step, prev: node.link } };
          all.set(key, n);
          next.push(n);
        }
      }
      if (!all.size) break;
      if (lvl > maxLen) maxLen = lvl;
      if (!next.length) break;
      level = next;
    }
  }
  if (!maxLen) return { maxLen: 0, finals: [] };
  let finals = [...byLevel[maxLen].values()].map((n) => ({ p: n.p, firsts: n.firsts, seq: seqOf(n.link) }));
  // Only one die can be played: it must be the higher one when that one is playable.
  if (maxLen === 1 && orders.length === 2) {
    const hi = Math.max(dice[0], dice[1]);
    const withHi = finals.map((n) => ({ ...n, firsts: n.firsts.filter((f) => f.die === hi) })).filter((n) => n.firsts.length);
    if (withHi.length) finals = withHi.map((n) => ({ ...n, seq: [n.firsts[0]] }));
  }
  return { maxLen, finals };
}

// Legal first steps for `seat` on the board, in board coordinates.
export function legalSteps(points, bar, off, seat, remaining) {
  if (!remaining || !remaining.length) return [];
  const p = toFrame(points, bar, off, seat);
  const { finals } = enumerate(p, remaining);
  const seen = new Set();
  const out = [];
  for (const n of finals) for (const f of n.firsts) {
    const k = f.from + ',' + f.to + ',' + f.die;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(f);
  }
  out.sort((a, b) => (b.from - a.from) || (b.to - a.to) || (a.die - b.die));
  return out.map((f) => ({ from: frameToAbs(f.from, seat, true), to: frameToAbs(f.to, seat, false), die: f.die }));
}

export function pipCount(points, bar, seat) {
  let n = bar[seat] * 25;
  for (let i = 0; i < 24; i++) {
    if (seat === 0 && points[i] > 0) n += points[i] * (i + 1);
    if (seat === 1 && points[i] < 0) n += -points[i] * (24 - i);
  }
  return n;
}

// ---------- state machine ----------

const other = (s, pid) => s.players[1 - s.players.indexOf(pid)];
const seatOf = (s, pid) => s.players.indexOf(pid);
const turnMs = (s, pid) => (s.away[pid] ? AWAY_MS : s.options.turnTime * 1000);

function computeLegal(s) {
  const seat = seatOf(s, s.turn);
  s.legal = legalSteps(s.points, s.bar, s.off, seat, s.remaining);
  return s.legal;
}

function startTurn(s, pid, now) {
  s.turn = pid;
  s.phase = 'roll';
  s.dice = null;
  s.remaining = [];
  s.legal = [];
  s.turnStart = null;
  s.steps = 0;
  s.deadline = now + turnMs(s, pid);
  return s;
}

function endMatchOrGame(s, winnerSeat, kind, mult, dropped, now) {
  const winner = s.players[winnerSeat];
  const points = mult * s.cube.value;
  s.score[winner] += points;
  s.lastGame = { winner, kind, points, ...(dropped ? { dropped: true } : {}) };
  s.turn = null;
  s.dice = s.dice || null;
  s.remaining = [];
  s.legal = [];
  s.turnStart = null;
  s.steps = 0;
  s.cube.offeredBy = null;
  if (s.score[winner] >= s.options.match) {
    s.phase = 'over';
    s.winner = winner;
    s.deadline = null;
  } else {
    s.phase = 'gameover';
    s.deadline = now + GAMEOVER_MS;
  }
  return s;
}

function gameKind(s, winnerSeat) {
  const L = 1 - winnerSeat;
  if (s.off[L] > 0) return { kind: 'single', mult: 1 };
  let back = s.bar[L] > 0;
  for (let i = 0; i < 24 && !back; i++) {
    if (winnerSeat === 0 && i <= 5 && s.points[i] < 0) back = true;
    if (winnerSeat === 1 && i >= 18 && s.points[i] > 0) back = true;
  }
  return back ? { kind: 'backgammon', mult: 3 } : { kind: 'gammon', mult: 2 };
}

// After a roll or a step: wait for a step, or pass the turn when none is possible.
function settle(s, now) {
  if (!s.remaining.length) return startTurn(s, other(s, s.turn), now);
  const legal = computeLegal(s);
  if (!legal.length) return startTurn(s, other(s, s.turn), now);
  return s;
}

function beginMove(s, pid, dice, now) {
  s.turn = pid;
  s.phase = 'move';
  s.dice = dice.slice();
  s.remaining = dice[0] === dice[1] ? [dice[0], dice[0], dice[0], dice[0]] : dice.slice();
  s.steps = 0;
  s.turnStart = { points: s.points.slice(), bar: s.bar.slice(), off: s.off.slice(), remaining: s.remaining.slice() };
  s.deadline = now + turnMs(s, pid);
  computeLegal(s);
  if (!s.legal.length) {
    if (s.lastRoll) s.lastRoll.pass = true;
    return startTurn(s, other(s, pid), now);
  }
  return s;
}

function newGame(s, rng, now) {
  s.points = START.slice();
  s.bar = [0, 0];
  s.off = [0, 0];
  s.cube.value = 1;
  s.cube.owner = null;
  s.cube.offeredBy = null;
  s.gameNo += 1;
  // Crawford: the first game after someone reaches match - 1 has no doubling.
  s.crawford = false;
  if (s.options.cube === 'on' && s.options.match > 1 && !s.crawfordDone && s.players.some((p) => s.score[p] === s.options.match - 1)) {
    s.crawford = true;
    s.crawfordDone = true;
  }
  let a = rollDie(rng), b = rollDie(rng), guard = 0;
  while (a === b && guard++ < 50) { a = rollDie(rng); b = rollDie(rng); }
  if (a === b) b = (a % 6) + 1;
  const starter = a > b ? s.players[0] : s.players[1];
  s.rollSeq += 1;
  s.lastRoll = { by: starter, dice: [a, b], seq: s.rollSeq, opening: true };
  s.lastGame = s.lastGame || null;
  return beginMove(s, starter, [a, b], now);
}

function doRoll(s, pid, rng, now, auto) {
  const dice = [rollDie(rng), rollDie(rng)];
  s.rollSeq += 1;
  s.lastRoll = { by: pid, dice, seq: s.rollSeq, ...(auto ? { auto: true } : {}) };
  return beginMove(s, pid, dice, now);
}

function findStep(s, from, to) {
  let best = null;
  for (const l of s.legal) if (l.from === from && l.to === to && (!best || l.die < best.die)) best = l;
  return best;
}

function doStep(s, pid, from, to, now, auto) {
  const step = findStep(s, from, to);
  const seat = seatOf(s, pid);
  const sign = seat === 0 ? 1 : -1;
  if (from === 'bar') s.bar[seat] -= 1; else s.points[from] -= sign;
  let hit = false;
  if (to === 'off') s.off[seat] += 1;
  else {
    if (s.points[to] === -sign) { s.points[to] = 0; s.bar[1 - seat] += 1; hit = true; }
    s.points[to] += sign;
  }
  const i = s.remaining.indexOf(step.die);
  s.remaining.splice(i, 1);
  s.steps += 1;
  s.moveSeq += 1;
  s.lastMove = { seq: s.moveSeq, by: pid, from, to, die: step.die, hit, ...(auto ? { auto: true } : {}) };
  if (s.off[seat] >= CHECKERS) {
    const { kind, mult } = gameKind(s, seat);
    return endMatchOrGame(s, seat, kind, mult, false, now);
  }
  return settle(s, now);
}

// Cheap deterministic choice for timeouts: the first legal step until the turn ends.
function autoFinishTurn(s, pid, now) {
  let guard = 0;
  while (s.phase === 'move' && s.turn === pid && s.legal.length && guard++ < 8) {
    const l = s.legal[0];
    doStep(s, pid, l.from, l.to, now, true);
  }
  return s;
}

// Unvalidated, mutating step for offline training and simulations only.
export function stepInPlace(s, pid, move, rng, now = 0) {
  if (move.type === 'roll') return doRoll(s, pid, rng, now, false);
  if (move.type === 'move') return doStep(s, pid, move.from, move.to, now, false);
  return s;
}

const isObj = (m) => m && typeof m === 'object' && !Array.isArray(m);
const isPoint = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 23;

const game = {
  id: 'backgammon',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options = {}, rng = () => 0, now = 0 }) {
    if (!Array.isArray(players) || players.length !== 2) throw new Error('bad-players');
    const ids = players.map(String);
    if (new Set(ids).size !== 2) throw new Error('bad-players');
    const opts = {
      match: pickOption('match', options.match),
      cube: pickOption('cube', options.cube),
      turnTime: pickOption('turnTime', options.turnTime),
    };
    const s = {
      players: ids, options: opts,
      points: START.slice(), bar: [0, 0], off: [0, 0],
      turn: null, phase: 'roll', dice: null, remaining: [], legal: [], turnStart: null, steps: 0,
      cube: { value: 1, owner: null, offeredBy: null }, crawford: false, crawfordDone: false,
      score: { [ids[0]]: 0, [ids[1]]: 0 }, gameNo: 0,
      rollSeq: 0, lastRoll: null, moveSeq: 0, lastMove: null, lastGame: null,
      winner: null, deadline: null,
      timeouts: { [ids[0]]: 0, [ids[1]]: 0 }, away: { [ids[0]]: false, [ids[1]]: false }, gone: { [ids[0]]: false, [ids[1]]: false },
    };
    return newGame(s, rng, now);
  },

  view(state) {
    // Nothing is hidden in backgammon.
    return {
      phase: state.phase,
      players: state.players.slice(),
      seat: { [state.players[0]]: 0, [state.players[1]]: 1 },
      points: state.points.slice(),
      bar: state.bar.slice(),
      off: state.off.slice(),
      dice: state.dice ? state.dice.slice() : null,
      remaining: state.remaining.slice(),
      legal: state.phase === 'move' ? state.legal.map((l) => ({ ...l })) : [],
      turn: state.turn,
      canUndo: state.phase === 'move' && state.steps > 0,
      cube: { enabled: state.options.cube === 'on', value: state.cube.value, owner: state.cube.owner, offeredBy: state.cube.offeredBy },
      crawford: state.crawford,
      match: state.options.match,
      score: { ...state.score },
      gameNo: state.gameNo,
      pips: [pipCount(state.points, state.bar, 0), pipCount(state.points, state.bar, 1)],
      rollSeq: state.rollSeq,
      lastRoll: state.lastRoll ? JSON.parse(JSON.stringify(state.lastRoll)) : null,
      moveSeq: state.moveSeq,
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      lastGame: state.lastGame ? { ...state.lastGame } : null,
      winner: state.winner,
      turnTime: state.options.turnTime,
      deadline: state.deadline,
      away: { ...state.away },
      gone: { ...state.gone },
    };
  },

  actors(state) {
    return ['roll', 'move', 'double'].includes(state.phase) && state.turn ? [state.turn] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId) || state.gone[playerId]) return 'not-a-player';
    if (state.phase === 'gameover') return 'between-games';
    if (state.turn !== playerId) return 'not-your-turn';
    if (!isObj(move)) return 'bad-move';
    const keys = Object.keys(move);
    switch (move.type) {
      case 'roll':
        if (keys.length !== 1) return 'bad-move';
        if (state.phase !== 'roll') return state.phase === 'double' ? 'answer-double' : 'not-roll-phase';
        return null;
      case 'double':
        if (keys.length !== 1) return 'bad-move';
        if (state.phase !== 'roll') return 'not-roll-phase';
        if (state.options.cube !== 'on') return 'no-cube';
        if (state.crawford) return 'crawford';
        if (state.cube.owner !== null && state.cube.owner !== playerId) return 'not-cube-owner';
        if (state.cube.value >= CUBE_MAX) return 'cube-max';
        return null;
      case 'take':
      case 'drop':
        if (keys.length !== 1) return 'bad-move';
        if (state.phase !== 'double') return 'no-double';
        return null;
      case 'undo':
        if (keys.length !== 1) return 'bad-move';
        if (state.phase !== 'move') return 'not-move-phase';
        if (!(state.steps > 0)) return 'nothing-to-undo';
        return null;
      case 'move': {
        if (keys.length !== 3 || !('from' in move) || !('to' in move)) return 'bad-move';
        if (state.phase !== 'move') return state.phase === 'roll' ? 'roll-first' : 'answer-double';
        const { from, to } = move;
        if (!(from === 'bar' || isPoint(from)) || !(to === 'off' || isPoint(to))) return 'bad-point';
        if (!findStep(state, from, to)) return 'illegal-move';
        return null;
      }
      default:
        return 'bad-move';
    }
  },

  apply(state, playerId, move, { rng = () => 0, now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    const s = clone(state);
    s.timeouts[playerId] = 0;
    s.away[playerId] = false;
    switch (move.type) {
      case 'roll': return doRoll(s, playerId, rng, now, false);
      case 'move': return doStep(s, playerId, move.from, move.to, now, false);
      case 'undo': {
        const t = s.turnStart;
        s.points = t.points.slice(); s.bar = t.bar.slice(); s.off = t.off.slice(); s.remaining = t.remaining.slice();
        s.steps = 0;
        s.moveSeq += 1;
        s.lastMove = { seq: s.moveSeq, by: playerId, undo: true };
        computeLegal(s);
        return s;
      }
      case 'double':
        s.cube.offeredBy = playerId;
        s.phase = 'double';
        s.turn = other(s, playerId);
        s.deadline = now + turnMs(s, s.turn);
        return s;
      case 'take': {
        const doubler = s.cube.offeredBy;
        s.cube.value *= 2;
        s.cube.owner = playerId;
        s.cube.offeredBy = null;
        return startTurn(s, doubler, now);
      }
      case 'drop':
        return endMatchOrGame(s, seatOf(s, s.cube.offeredBy), 'single', 1, true, now);
      default:
        return s;
    }
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    let s = clone(state);
    if (s.phase === 'gameover') return newGame(s, rng, now);
    const pid = s.turn;
    if (!pid) return state;
    s.timeouts[pid] += 1;
    if (s.timeouts[pid] >= AWAY_AFTER) s.away[pid] = true;
    if (s.phase === 'double') {
      const doubler = s.cube.offeredBy;
      s.cube.value *= 2;
      s.cube.owner = pid;
      s.cube.offeredBy = null;
      return startTurn(s, doubler, now);
    }
    if (s.phase === 'roll') s = doRoll(s, pid, rng, now, true);
    if (s.phase === 'move' && s.turn === pid) autoFinishTurn(s, pid, now);
    return s;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    return { winners: state.winner ? [state.winner] : [], draw: false, scores: { ...state.score } };
  },

  removePlayer(state, playerId, { now = 0 } = {}) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.gone[playerId]) return state;
    const s = clone(state);
    s.gone[playerId] = true;
    s.phase = 'over';
    s.winner = other(s, playerId);
    s.turn = null;
    s.legal = [];
    s.remaining = [];
    s.deadline = null;
    s.cube.offeredBy = null;
    void now;
    return s;
  },
};

export default game;
