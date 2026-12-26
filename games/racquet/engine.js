// Shared rally engine for the racquet games: Badminton (`badminton`) and Table Tennis
// (`tabletennis`). Design notes: games/racquet/RESEARCH.md.
//
// "Rally as moves": every hit is one move. When a player hits, the rules compute the whole flight
// at once (deterministic, no rng): the landing point, whether it is in, out or in the net, the
// flight time T and the receiver's hit window W. The receiver's phone animates that flight from the
// moment it receives it and the receiver swipes near the arrival. The move carries `offset`: the
// milliseconds from the receiver's own local flight start to the swipe, so network delay does not
// change the result. The server checks the offset against its own clock (it can never be larger
// than the time since the hit, see `apply`) and resolves the shot here. A move deadline after the
// window turns no answer into a miss.
//
// Court frame. x is absolute across the court, -1..1 between the singles side lines, seen by the
// first player (players[0], "side A") looking at the net: +x is A's right. y is depth on the side
// where the shuttle or ball is, 0 at the net and 1 at the back line. A move's aim `ax` is in the
// hitter's own frame (their right is +), so it is mirrored for the second player.
// Pure module: no Math.random, no Date.now. State is plain JSON.

export const LAG_MS = 1500;      // extra time after the window for a slow network before a miss
export const SLACK_MS = 60;      // clock rounding allowed on the offset bound
export const SERVE_MS = 9000;    // time to serve before a safe serve is made for you
export const POINT_MS = 1500;    // pause after a point (after the landing has been seen)
export const GAME_MS = 3000;     // pause after a game
export const IDLE_FORFEIT = 4;   // this many timeouts in a row (no move at all) forfeits the match
export const MIN_W = 85;         // narrowest hit window in ms
export const MIN_T = 550;
export const MAX_T = 1500;

const fix = (v, d = 3) => Number(v.toFixed(d)) + 0;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v) => typeof v === 'number' && Number.isFinite(v);

// Per-game shot tables. T: base flight ms, W: base hit window ms for the receiver, depth: [min, max]
// landing depth the aim maps into, amp: how much a timing error moves the landing, high: the
// receiver gets a high ball (a smash chance), spin: 'top' | 'back' | null (table tennis).
export const KINDS = {
  badminton: {
    netY: 0.03,
    shots: {
      serveLow: { T: 950, W: 230, depth: [0.33, 0.45], amp: 0.6, high: false },
      serveHigh: { T: 1350, W: 260, depth: [0.8, 0.97], amp: 0.6, high: true },
      clear: { T: 1300, W: 250, depth: [0.72, 0.98], amp: 0.9, high: true },
      lift: { T: 1250, W: 250, depth: [0.7, 0.97], amp: 0.8, high: true },
      drop: { T: 1100, W: 210, depth: [0.12, 0.34], amp: 1.1, high: false },
      net: { T: 900, W: 200, depth: [0.06, 0.22], amp: 1.2, high: false },
      drive: { T: 760, W: 175, depth: [0.4, 0.8], amp: 1.0, high: false },
      smash: { T: 600, W: 140, depth: [0.45, 0.95], amp: 1.3, high: false },
    },
  },
  tabletennis: {
    netY: 0.05,
    shots: {
      serveShort: { T: 1000, W: 230, depth: [0.2, 0.4], amp: 0.6, high: false, spin: 'back' },
      serveLong: { T: 900, W: 210, depth: [0.75, 0.95], amp: 0.6, high: false, spin: 'top' },
      push: { T: 900, W: 220, depth: [0.3, 0.65], amp: 0.8, high: false, spin: 'back' },
      chop: { T: 1050, W: 230, depth: [0.6, 0.95], amp: 0.9, high: false, spin: 'back' },
      loop: { T: 780, W: 180, depth: [0.5, 0.95], amp: 1.0, high: false, spin: 'top' },
      smash: { T: 580, W: 140, depth: [0.5, 0.95], amp: 1.3, high: false, spin: null },
    },
  },
};

const OPTIONS = {
  badminton: {
    points: { values: [21, 15, 11], default: 21 },
    games: { values: [1, 3], default: 1 },
  },
  tabletennis: {
    points: { values: [11], default: 11 },
    games: { values: [1, 3, 5], default: 3 },
  },
};
const CAPS = { 21: 30, 15: 21, 11: 15 };

function pickOpts(kind, options) {
  const out = {};
  for (const [k, o] of Object.entries(OPTIONS[kind])) {
    const v = isObj(options) ? options[k] : undefined;
    out[k] = o.values.includes(v) ? v : o.default;
  }
  return out;
}

const other = (s, id) => (s.players[0] === id ? s.players[1] : s.players[0]);
const sideSign = (s, id) => (s.players[0] === id ? 1 : -1); // hitter frame -> absolute x

// ---- serving -----------------------------------------------------------------------------------

// Badminton: the server serves from the right court when their score is even, from the left when
// odd, into the diagonally opposite court. Returns the absolute x sign of the server's court.
export function serveCourt(s) {
  if (s.kind !== 'badminton') return 0;
  const own = s.score[s.server] % 2 === 0 ? 1 : -1; // +1 right, in the server's own frame
  return own * sideSign(s, s.server);
}

// Table tennis: two serves each, then one each from deuce (both on points - 1).
export function ttServer(first, second, a, b, points) {
  const p = a + b;
  const d = 2 * (points - 1);
  const k = p < d ? Math.floor(p / 2) : (points - 1) + (p - d);
  return k % 2 === 0 ? first : second;
}

// ---- shots -------------------------------------------------------------------------------------

// What a gesture means given the incoming ball. tap = a soft touch; dir = 'up' (forward) or 'down'
// (a pulling chop, table tennis only).
export function classify(kind, incoming, g) {
  if (incoming === null) {
    if (kind === 'badminton') return g.tap ? 'serveLow' : 'serveHigh';
    return g.tap ? 'serveShort' : 'serveLong';
  }
  if (kind === 'badminton') {
    const nearNet = incoming.to.y < 0.36 && !incoming.high;
    if (nearNet) return g.tap ? 'net' : 'lift';
    if (g.tap) return 'drop';
    if (g.power >= 0.7 && incoming.high) return 'smash';
    return g.depth >= 0.55 ? 'clear' : 'drive';
  }
  if (g.tap) return 'push';
  if (g.down) return 'chop';
  if (g.power >= 0.75 && incoming.high) return 'smash';
  return 'loop';
}

// Where a hit lands, deterministic. q: timing quality 0..1, e: signed timing error (ms, - early).
export function resolveShot(kind, shotName, g, q, e, incomingSpin) {
  const k = KINDS[kind];
  const sh = k.shots[shotName];
  let amp = sh.amp * (0.8 + 0.4 * g.power);
  const err = 1 - q;
  const early = e < 0;
  const [d0, d1] = sh.depth;
  let y = d0 + (d1 - d0) * clamp(g.depth, 0, 1);
  let x = clamp(g.ax, -1, 1) * 0.95;
  let high = sh.high;
  if (kind === 'tabletennis' && incomingSpin) {
    // Spin on the incoming ball: a soft block of topspin floats long and high, a hard hit into
    // backspin dips into the net.
    if (incomingSpin === 'top' && (shotName === 'push' || shotName === 'chop')) { y += 0.16; high = true; amp *= 1.15; }
    if (incomingSpin === 'back' && shotName === 'smash') y -= 0.22;
    if (incomingSpin === 'back' && shotName === 'loop' && g.power > 0.6) y -= 0.12;
  }
  x += (early ? -1 : 1) * err * 0.6 * amp + clamp(g.side || 0, -1, 1) * 0.15;
  y += (early ? 1 : -1) * err * 0.45 * amp;
  if (q < 0.35) high = true; // a weak return floats up
  if (shotName === 'smash') high = false;
  let fault = null;
  if (y < k.netY) fault = 'net';
  else if (y > 1) fault = 'long';
  else if (Math.abs(x) > 1) fault = 'wide';
  return { x: fix(x), y: fix(y), high, fault };
}

// Flight time: deeper and softer is longer, harder is shorter.
export function flightMs(kind, shotName, power, y) {
  const sh = KINDS[kind].shots[shotName];
  const t = sh.T * (1.12 - 0.24 * power) * (0.88 + 0.2 * clamp(y, 0, 1.2));
  return Math.round(clamp(t, MIN_T, MAX_T));
}

// The receiver's window: how far they have to move, the shot's pace and any side spin.
export function windowMs(kind, shotName, landing, recv, side = 0) {
  const sh = KINDS[kind].shots[shotName];
  const dist = Math.hypot(landing.x - recv.x, (landing.y - recv.y) * 1.2);
  const reach = clamp(1 - 0.28 * dist, 0.5, 1);
  return Math.round(Math.max(MIN_W, sh.W * reach * (1 - 0.12 * Math.abs(clamp(side, -1, 1)))));
}

// Timing quality for an offset against a flight. null = outside the window (a whiff).
export function timing(offset, T, W) {
  const e = offset - T;
  if (Math.abs(e) > W) return null;
  return { e, q: 1 - Math.abs(e) / W };
}

// Reads the gesture fields of a hit move (already validated).
function gesture(move) {
  return {
    ax: clamp(move.ax, -1, 1),
    depth: clamp(move.depth, 0, 1),
    power: clamp(move.power, 0, 1),
    tap: move.tap === true,
    down: move.down === true,
    side: num(move.side) ? clamp(move.side, -1, 1) : 0,
  };
}

// ---- state helpers ------------------------------------------------------------------------------

function homePos(s, id) {
  if (s.kind === 'badminton' && s.phase === 'serve') {
    const c = serveCourt(s);
    return id === s.server ? { x: fix(c * 0.3), y: 0.6 } : { x: fix(-c * 0.3), y: 0.5 };
  }
  return { x: 0, y: 0.6 };
}

function beginServe(s, now) {
  const n = { ...s, phase: 'serve', ball: null, until: now + SERVE_MS };
  n.pos = { [s.players[0]]: homePos(n, s.players[0]), [s.players[1]]: homePos(n, s.players[1]) };
  return n;
}

// Builds the flight for a hit by `hitter` and the next phase.
function launch(s, hitter, shotName, g, q, e, now) {
  const recvId = other(s, hitter);
  const incomingSpin = s.ball ? s.ball.spin : null;
  const land = resolveShot(s.kind, shotName, g, q, e, incomingSpin);
  const sgn = sideSign(s, hitter);
  const to = { x: fix(land.x * sgn), y: land.y };
  const from = s.ball ? { x: s.ball.to.x, y: s.ball.to.y } : { ...s.pos[hitter] };
  const sh = KINDS[s.kind].shots[shotName];
  const T = flightMs(s.kind, shotName, g.power, land.y);
  const recv = s.pos[recvId];
  const W = windowMs(s.kind, shotName, to, recv, g.side);
  const n = s.hits + 1;
  // to: landing point (absolute x, depth on the receiver's side); from: where it was hit.
  const ball = {
    n, by: hitter, recv: recvId, shot: shotName, from, to, at: now, T, W,
    high: land.high, spin: sh.spin || null, side: fix(g.side), fault: land.fault, q: fix(q, 2),
    serve: s.phase === 'serve',
  };
  // Hitter recovers toward the middle.
  const pos = { ...s.pos, [hitter]: { x: fix(from.x * 0.4), y: 0.6 } };
  const next = { ...s, hits: n, ball, pos, rally: s.rally + 1, auto: null };
  if (land.fault === 'net') {
    // Into the net: the point is over once the flight has reached the net.
    return awardPoint(next, recvId, 'net', now, Math.round(T * 0.5));
  }
  if (s.kind === 'badminton' && s.phase === 'serve') {
    const c = serveCourt(s);
    // Diagonal court: landing x must be on the opposite sign of the server's court, depth past the
    // short service line.
    const inBox = Math.sign(to.x) === -c && Math.abs(to.x) <= 1 && to.y >= 0.3 && to.y <= 1;
    if (!inBox) { next.ball.fault = 'box'; }
  }
  return { ...next, phase: 'rally' };
}

function wonGame(score, me, them, points) {
  const cap = CAPS[points] || points + 9;
  if (score[me] >= cap) return true;
  return score[me] >= points && score[me] - score[them] >= 2;
}

// A rally is over. `delay` is how long the flight still needs to be seen before the pause starts.
function awardPoint(s, winner, reason, now, delay = 0) {
  const loser = other(s, winner);
  const score = { ...s.score, [winner]: s.score[winner] + 1 };
  const n = { ...s, score, phase: 'point', point: { winner, reason, n: s.points + 1 }, points: s.points + 1 };
  n.log = [...s.log.slice(-11), { w: winner, r: reason }];
  let pause = POINT_MS;
  if (wonGame(score, winner, loser, s.opts.points)) {
    const games = { ...s.games, [winner]: s.games[winner] + 1 };
    n.games = games;
    n.gameScores = [...s.gameScores, { ...score }];
    n.gameWon = winner;
    const need = Math.floor(s.opts.games / 2) + 1;
    if (games[winner] >= need) {
      return { ...n, phase: 'over', until: null, winners: [winner], endedBy: 'score' };
    }
    pause = GAME_MS;
  } else {
    n.gameWon = null;
  }
  n.until = now + delay + pause;
  return n;
}

function nextServer(s) {
  if (s.kind === 'badminton') return s.point.winner; // rally winner serves
  return ttServer(s.firstServer, other(s, s.firstServer), s.score[s.players[0]], s.score[s.players[1]], s.opts.points);
}

// After the pause: next serve, or a new game.
function afterPoint(s, now) {
  if (s.gameWon) {
    const gameNo = s.gameNo + 1;
    const zero = { [s.players[0]]: 0, [s.players[1]]: 0 };
    let firstServer = s.firstServer;
    let server;
    if (s.kind === 'badminton') server = s.gameWon; // winner of a game serves first in the next
    else { firstServer = other(s, s.firstServer); server = firstServer; }
    return beginServe({ ...s, score: zero, gameNo, gameWon: null, firstServer, server, rally: 0, point: null }, now);
  }
  const t = { ...s };
  t.server = nextServer(s);
  return beginServe({ ...t, rally: 0, point: null }, now);
}

// A safe serve for a player who did not serve in time.
export function autoServeMove() { return { type: 'hit', tap: true, ax: 0, depth: 0.5, power: 0.3, offset: 0 }; }

// ---- rules factory -----------------------------------------------------------------------------

export function makeRacquetRules(kind) {
  const opts0 = OPTIONS[kind];
  const rules = {
    id: kind,
    minPlayers: 2,
    maxPlayers: 2,
    options: opts0,

    setup({ players, options, rng, now }) {
      if (!Array.isArray(players) || players.length !== 2) throw new Error('two players needed');
      const opts = pickOpts(kind, options);
      const first = players[Math.floor(rng() * 2) % 2];
      const zero = { [players[0]]: 0, [players[1]]: 0 };
      const s = {
        kind, players: [...players], opts, score: { ...zero }, games: { ...zero }, gameScores: [],
        gameNo: 1, server: first, firstServer: first, phase: 'serve', ball: null, auto: null,
        hits: 0, rally: 0, points: 0, point: null, gameWon: null, log: [], until: null,
        idle: { ...zero }, pos: {}, winners: null, endedBy: null, left: null,
      };
      return beginServe(s, now);
    },

    view(state) {
      // Everything on a court is public: both players see the same shuttle or ball.
      return state;
    },

    actors(state) {
      if (state.phase === 'serve') return [state.server];
      if (state.phase === 'rally' && state.ball) return [state.ball.recv];
      return [];
    },

    validate(state, playerId, move) {
      if (state.phase === 'over') return 'game-over';
      if (!state.players.includes(playerId)) return 'not-a-player';
      if (!isObj(move)) return 'bad-move';
      if (move.type !== 'hit' && move.type !== 'leave') return 'bad-move';
      if (state.phase === 'point') return 'not-in-play';
      const actor = rules.actors(state)[0];
      if (playerId !== actor) return 'not-your-turn';
      if (move.type === 'leave') {
        if (state.phase !== 'rally') return 'bad-move';
        if (!Number.isInteger(move.offset) || move.offset < 0 || move.offset > MAX_T + 1000 + LAG_MS) return 'bad-offset';
        return null;
      }
      for (const k of ['ax', 'depth', 'power']) if (!num(move[k])) return 'bad-move';
      if (move.ax < -1 || move.ax > 1 || move.depth < 0 || move.depth > 1 || move.power < 0 || move.power > 1) return 'bad-move';
      if (move.side !== undefined && (!num(move.side) || move.side < -1 || move.side > 1)) return 'bad-move';
      if (move.tap !== undefined && typeof move.tap !== 'boolean') return 'bad-move';
      if (move.down !== undefined && typeof move.down !== 'boolean') return 'bad-move';
      if (state.phase === 'rally') {
        if (!Number.isInteger(move.offset) || move.offset < 0 || move.offset > MAX_T + 1000 + LAG_MS) return 'bad-offset';
      }
      return null;
    },

    apply(state, playerId, move, { now }) {
      const s = { ...state, idle: { ...state.idle, [playerId]: 0 } };
      if (s.phase === 'serve') {
        const g = gesture(move);
        if (kind === 'badminton') {
          // The serve is aimed into the correct court; only the sign of the aim matters.
          const c = serveCourt(s) * sideSign(s, playerId); // server's court in their own frame
          g.ax = -c * (0.25 + 0.7 * Math.abs(g.ax));
        }
        const shot = classify(kind, null, g);
        return launch(s, playerId, shot, g, 1, 0, now);
      }
      // Rally: check the offset against the server clock. The receiver's local flight started
      // after the server sent it, so the offset can never be larger than the time since the hit.
      // elapsed 0 only happens in a replay with no clock (tutorials, tests of pure rules).
      const b = s.ball;
      const elapsed = now - b.at;
      const offset = move.offset;
      const forged = elapsed > 0 && offset > elapsed + SLACK_MS;
      const tooLate = elapsed > b.T + b.W + LAG_MS + SLACK_MS;
      const hitter = b.by;
      if (forged) return awardPoint(s, hitter, 'forged', now, Math.max(0, b.T - elapsed));
      if (tooLate) return awardPoint(s, b.fault ? playerId : hitter, 'late', now, 0);
      const tm = move.type === 'hit' ? timing(offset, b.T, b.W) : null;
      if (!tm) {
        // A leave or a whiff: the landing decides.
        const out = b.fault !== null;
        const rest = Math.max(0, b.T - elapsed);
        return awardPoint(s, out ? playerId : hitter, out ? b.fault : (move.type === 'leave' ? 'leave' : 'miss'), now, rest);
      }
      const g = gesture(move);
      const shot = classify(kind, b, g);
      // The receiver now hits from where the ball arrived.
      const s2 = { ...s, pos: { ...s.pos, [playerId]: { x: b.to.x, y: b.to.y } } };
      return launch(s2, playerId, shot, g, tm.q, tm.e, now);
    },

    deadline(state) {
      if (state.phase === 'serve') return state.until;
      if (state.phase === 'rally') return state.ball.at + state.ball.T + state.ball.W + LAG_MS;
      if (state.phase === 'point') return state.until;
      return null;
    },

    onDeadline(state, { now }) {
      if (state.phase === 'serve') {
        const id = state.server;
        const idle = { ...state.idle, [id]: state.idle[id] + 1 };
        if (idle[id] >= IDLE_FORFEIT) return { ...state, idle, phase: 'over', winners: [other(state, id)], endedBy: 'idle', until: null };
        const n = rules.apply(state, id, autoServeMove(), { now });
        return { ...n, idle: { ...n.idle, [id]: idle[id] }, auto: id };
      }
      if (state.phase === 'rally') {
        const b = state.ball;
        const id = b.recv;
        const idle = { ...state.idle, [id]: state.idle[id] + 1 };
        if (idle[id] >= IDLE_FORFEIT) return { ...state, idle, phase: 'over', winners: [b.by], endedBy: 'idle', until: null };
        const out = b.fault !== null;
        return { ...awardPoint(state, out ? id : b.by, out ? b.fault : 'miss', now, 0), idle };
      }
      if (state.phase === 'point') return afterPoint(state, now);
      return state;
    },

    result(state) {
      if (state.phase !== 'over') return null;
      const scores = {};
      for (const id of state.players) scores[id] = state.opts.games > 1 ? state.games[id] : state.score[id];
      return { winners: state.winners || [], draw: false, scores, reason: state.endedBy || undefined };
    },

    removePlayer(state, playerId) {
      if (state.phase === 'over' || !state.players.includes(playerId)) return state;
      return { ...state, phase: 'over', ball: null, until: null, winners: [other(state, playerId)], endedBy: 'left', left: playerId };
    },
  };
  return rules;
}
