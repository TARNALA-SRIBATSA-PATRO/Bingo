// Lagori (Pitthu): two teams in a courtyard. The attacking team throws a cloth ball at a stack of
// seven flat stones from the throw line (up to 3 throws). Once the stack is knocked, the attackers
// rebuild it one stone per move, hiding somewhere near the stack after each stone, while the
// defenders throw the ball at them from wherever it last came to rest. A hit ends the rebuild.
// Each stone placed scores 1 for the attackers, a full stack ("Lagori") 2 more; a hit scores 2 for
// the defenders; a stack nobody knocks scores 1 for the defenders. Attack alternates every round.
// The ball is a deterministic 2D top-down simulation (fixed step, constant rolling deceleration,
// swept circle and wall contacts, so it never tunnels through anything), plus a small hand shake
// drawn from rng. See games/lagori/README.md for the rules as played.
// Pure rules module (see games/README.md): no Math.random, no Date.now.

export const W = 12;                 // court width (m), x to the right
export const D = 16;                 // court depth (m), y down
export const STACK = { x: 6, y: 7, r: 0.32 };
export const STONES = 7;
export const BALL_R = 0.11;
export const PLAYER_R = 0.35;
export const OBSTACLES = [
  { id: 'tree', x: 3.1, y: 4.4, r: 0.45, e: 0.55 },
  { id: 'well', x: 9.1, y: 10.6, r: 0.85, e: 0.55 },
  { id: 'pots', x: 3.2, y: 11.2, r: 0.4, e: 0.55 },
];
export const WALL_E = 0.5;
export const STACK_E = 0.4;
export const THROW_Y = 13.5;
export const CHALK_R = 3.5;           // defenders throw from outside this circle around the stack
export const HIDE_MIN = 1.2;          // rebuilders hide this far from the stack ...
export const HIDE_MAX = 5;          // ... and no further
export const HIDE_MARGIN = 0.45;      // keep a hiding spot this far inside the walls
export const HIDE_FROM_BALL = 1.0;    // and at least this far from the ball
export const SPEED_MIN = 4;
export const SPEED_SPAN = 14;
export const DECEL = 3;              // m/s^2
export const DT = 1 / 120;
export const MAX_T = 8;
export const POWER_MIN = 0.15;
export const POWER_MAX = 1;
export const KNOCK_ANGLE = 60;
export const KNOCK_THROWS = 3;
export const PATH_POINTS = 56;
export const ROLL_MIN_MS = 1500;
export const ROLL_MAX_MS = 4200;
export const PLACE_RUN_MS = 900;     // extra time on the hitter's clock while the rebuilder runs
export const END_MS = 2600;          // pause on a round result

const OPTIONS = {
  rounds: { values: [2, 4, 6], default: 4 },
  throwSeconds: { values: [10, 15, 20], default: 15 },
  moveSeconds: { values: [6, 8, 12], default: 8 },
};

const PI = Math.PI;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const pickOpt = (options, key) => {
  const o = OPTIONS[key];
  const v = isObj(options) ? options[key] : undefined;
  return o.values.includes(v) ? v : o.default;
};
const fix = (v, d) => Number(v.toFixed(d)) + 0;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const quantizeAngle = a => fix(Math.round(a * 10) / 10, 1);
export const quantizePower = p => fix(Math.round(p * 100) / 100, 2);
export const quantizePos = v => fix(Math.round(v * 100) / 100, 2);
export const speedOf = power => SPEED_MIN + SPEED_SPAN * power;
export const shakeDeg = power => 1.5 + 14 * power * power;
export const DODGE_V = 5;            // a ball slower than this (m/s) is dodged, not a hit
export const teamOfSeat = seat => seat % 2;

export function gauss(rng) {
  const u = Math.max(1e-12, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * PI * v);
}

// Angle convention: 0 = straight up the court (toward smaller y), clockwise positive.
export function dirOf(angleDeg) {
  const r = (angleDeg * PI) / 180;
  return [Math.sin(r), -Math.cos(r)];
}
export function angleTo(fx, fy, tx, ty) {
  return (Math.atan2(tx - fx, fy - ty) * 180) / PI;
}

// Pure, deterministic ball flight. opts: { stack: bool (the stack stands and blocks),
// knock: bool (first stack contact knocks stones), players: [{ id, x, y }] (a contact is a hit) }.
// Returns { path: [[x, y, t]], events: [{ t, type, id?, x, y }], rest: { x, y }, t,
//           stackHit: { speed, offset } | null, playerHit: id | null }.
export function simulate(x0, y0, angleDeg, speed0, opts = {}) {
  let [ux, uy] = dirOf(angleDeg);
  let x = x0, y = y0, speed = Math.max(0, speed0), t = 0;
  const players = Array.isArray(opts.players) ? opts.players : [];
  const fast = !!opts.fast; // bots: no path, stop at the first stack knock
  const raw = [[x, y, 0]];
  const keep = new Set([0]);
  const events = [];
  let stackHit = null, playerHit = null;
  const circles = OBSTACLES.map(o => ({ type: 'obstacle', id: o.id, x: o.x, y: o.y, R: o.r + BALL_R, e: o.e }));
  if (opts.stack) circles.push({ type: 'stack', id: 'stack', x: STACK.x, y: STACK.y, R: STACK.r + BALL_R, e: STACK_E });
  for (const p of players) circles.push({ type: 'player', id: p.id, x: p.x, y: p.y, R: PLAYER_R + BALL_R, e: 0 });
  // Thrown from inside someone's reach: that is a hit at once.
  for (const c of circles) {
    if (c.type === 'player' && (x - c.x) ** 2 + (y - c.y) ** 2 <= c.R * c.R) {
      events.push({ t: 0, type: 'player', id: c.id, x: fix(x, 2), y: fix(y, 2) });
      return { path: [[fix(x, 2), fy(y), 0]], events, rest: { x: fix(x, 2), y: fix(y, 2) }, t: 0, stackHit: null, playerHit: c.id };
    }
  }
  const lo = BALL_R, hiX = W - BALL_R, hiY = D - BALL_R;
  let steps = 0;
  outer:
  while (speed > 0 && t < MAX_T) {
    const next = Math.max(0, speed - DECEL * DT);
    let remaining = ((speed + next) / 2) * DT;
    let loops = 0;
    while (remaining > 1e-12 && loops++ < 8) {
      let best = remaining, hit = null, nx = 0, ny = 0;
      // walls
      if (ux > 0) { const s = Math.max(0, (hiX - x) / ux); if (s < best) { best = s; hit = { type: 'wall' }; nx = -1; ny = 0; } }
      if (ux < 0) { const s = Math.max(0, (lo - x) / ux); if (s < best) { best = s; hit = { type: 'wall' }; nx = 1; ny = 0; } }
      if (uy > 0) { const s = Math.max(0, (hiY - y) / uy); if (s < best) { best = s; hit = { type: 'wall' }; nx = 0; ny = -1; } }
      if (uy < 0) { const s = Math.max(0, (lo - y) / uy); if (s < best) { best = s; hit = { type: 'wall' }; nx = 0; ny = 1; } }
      // circles (swept: first contact along the segment)
      for (const c of circles) {
        const dx = x - c.x, dy = y - c.y;
        const b = dx * ux + dy * uy;
        if (b >= 0) continue; // moving away
        const cc = dx * dx + dy * dy - c.R * c.R;
        const disc = b * b - cc;
        if (disc < 0) continue;
        let s = -b - Math.sqrt(disc);
        if (s < 0) s = 0;
        if (s < best || (s === best && hit && hit.type === 'wall')) { best = s; hit = c; }
      }
      x += ux * best; y += uy * best;
      remaining -= best;
      if (!hit) break;
      if (hit.type !== 'wall') {
        const dx = x - hit.x, dy = y - hit.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        nx = dx / d; ny = dy / d;
      }
      if (!fast) { raw.push([x, y, t + DT * 0.5]); keep.add(raw.length - 1); }
      const ev = { t: fix(t, 2), type: hit.type, x: fix(x, 2), y: fix(y, 2) };
      if (hit.id) ev.id = hit.id;
      if (hit.type === 'player' && speed < DODGE_V) { ev.type = 'dodge'; hit = { ...hit, e: 0.3 }; }
      if (hit.type === 'player' && ev.type === 'player') {
        events.push(ev);
        playerHit = hit.id;
        speed = 0;
        break outer;
      }
      if (hit.type === 'stack' && opts.knock && !stackHit) {
        // how square the hit was: 0 = dead centre, 1 = a graze
        const dx0 = x - STACK.x, dy0 = y - STACK.y;
        const offset = Math.abs(dx0 * uy - dy0 * ux) / hit.R;
        stackHit = { speed: fix(speed, 3), offset: fix(clamp(offset, 0, 1), 3), heading: [ux, uy] };
        ev.k = true;
        if (fast) { events.push(ev); break outer; }
      }
      if (events.length < 24) events.push(ev);
      const dot = ux * nx + uy * ny;
      ux -= 2 * dot * nx; uy -= 2 * dot * ny;
      const n = Math.sqrt(ux * ux + uy * uy) || 1;
      ux /= n; uy /= n;
      const e = hit.type === 'wall' ? WALL_E : hit.e;
      remaining *= e;
      speed *= e;
      // nudge off the surface so rounding never leaves the ball inside it
      x += nx * 1e-9; y += ny * 1e-9;
      speed = Math.max(0, speed);
      if (hit.type === 'wall') { x = clamp(x, lo, hiX); y = clamp(y, lo, hiY); }
      if (speed <= 0) break;
      // next speed after the bounce
      const nn = Math.max(0, speed - DECEL * DT);
      if (nn <= 0) { remaining = 0; }
    }
    speed = speed <= 0 ? 0 : Math.max(0, speed - DECEL * DT);
    t += DT;
    if (!fast) raw.push([x, y, t]);
    if (++steps > 4000) break;
  }
  return { path: fast ? null : downsample(raw, keep), events, rest: { x: fix(x, 3), y: fix(y, 3) }, t: fix(t, 3), stackHit, playerHit };
}
const fy = v => fix(v, 2);

function downsample(raw, keep) {
  const n = raw.length;
  const idx = new Set(keep);
  idx.add(n - 1);
  const room = Math.max(2, PATH_POINTS - Math.min(idx.size, 24));
  const step = Math.max(1, Math.ceil(n / room));
  for (let i = 0; i < n; i += step) idx.add(i);
  const out = [...idx].sort((a, b) => a - b).slice(0, PATH_POINTS + 24);
  return out.map(i => [fix(raw[i][0], 2), fix(raw[i][1], 2), fix(raw[i][2], 3)]);
}

// Stones knocked by a stack hit: harder and squarer knocks more. 1..7.
export function knockCount(speed, offset) {
  const f = clamp((speed - 2.5) / 9, 0, 1);
  return clamp(Math.round(1 + 6 * f * (1 - 0.6 * clamp(offset, 0, 1))), 1, STONES);
}

export function insideObstacle(x, y, pad) {
  for (const o of OBSTACLES) if ((x - o.x) ** 2 + (y - o.y) ** 2 < (o.r + pad) ** 2) return o;
  return null;
}

// Where a defender throws from: the ball's resting place, outside the chalk circle and clear of
// obstacles and walls.
export function throwOrigin(ball) {
  let x = ball.x, y = ball.y;
  let dx = x - STACK.x, dy = y - STACK.y;
  let d = Math.sqrt(dx * dx + dy * dy);
  if (d < CHALK_R) {
    if (d < 1e-6) { dx = 0; dy = 1; d = 1; }
    x = STACK.x + (dx / d) * CHALK_R; y = STACK.y + (dy / d) * CHALK_R;
  }
  const m = BALL_R + 0.05;
  x = clamp(x, m, W - m); y = clamp(y, m, D - m);
  for (let i = 0; i < 3; i++) {
    const o = insideObstacle(x, y, BALL_R + 0.05);
    if (!o) break;
    let ox = x - o.x, oy = y - o.y;
    let od = Math.sqrt(ox * ox + oy * oy);
    if (od < 1e-6) { ox = 0; oy = 1; od = 1; }
    x = o.x + (ox / od) * (o.r + BALL_R + 0.06); y = o.y + (oy / od) * (o.r + BALL_R + 0.06);
    x = clamp(x, m, W - m); y = clamp(y, m, D - m);
  }
  return { x: fix(x, 2), y: fix(y, 2) };
}

// Is (x, y) a legal hiding spot for `id` right now? Returns an error code or null.
export function spotError(x, y, origin, others) {
  if (x < HIDE_MARGIN || x > W - HIDE_MARGIN || y < HIDE_MARGIN || y > D - HIDE_MARGIN) return 'bad-spot';
  const ds = Math.hypot(x - STACK.x, y - STACK.y);
  if (ds < HIDE_MIN || ds > HIDE_MAX) return 'bad-spot';
  if (insideObstacle(x, y, PLAYER_R)) return 'bad-spot';
  if (origin && Math.hypot(x - origin.x, y - origin.y) < HIDE_FROM_BALL) return 'bad-spot';
  for (const p of others || []) if (Math.hypot(x - p.x, y - p.y) < PLAYER_R * 2) return 'bad-spot';
  return null;
}

// ---------- state helpers ----------

const activeIds = s => s.players.filter(id => s.active[id]);
const teamIds = (s, team) => s.players.filter(id => s.team[id] === team && s.active[id]);
const defendOf = s => 1 - s.attack;

// The next member of `team` in rotation (and advance the rotation).
function rotate(s, team) {
  const ids = teamIds(s, team);
  if (!ids.length) return { s, id: null };
  const n = s.rot[team];
  const rot = s.rot.slice();
  rot[team] = n + 1;
  return { s: { ...s, rot }, id: ids[n % ids.length] };
}

// Throw-line spot for an attacker: one alone stands in the middle, two stand either side.
function linePos(s, id) {
  const ids = teamIds(s, s.team[id]);
  if (ids.length <= 1) return { x: 6, y: THROW_Y };
  return { x: ids.indexOf(id) % 2 === 0 ? 5 : 7, y: THROW_Y };
}

function finish(s, winnerTeam, endedBy) {
  const winners = winnerTeam == null ? [] : teamIds(s, winnerTeam);
  return { ...s, phase: 'over', actor: null, deadlineAt: null, winners, draw: winnerTeam == null, endedBy };
}

function startRound(s, round, now) {
  const attack = round % 2;
  let n = {
    ...s,
    round,
    attack,
    standing: STONES,
    toPlace: 0,
    scatter: [],
    throwsLeft: KNOCK_THROWS,
    knocked: 0,
    placed: 0,
    pos: {},
    ball: null,
    lastPlace: null,
    roundEnd: null,
  };
  const r = rotate(n, attack);
  n = r.s;
  for (const id of teamIds(n, attack)) n.pos[id] = linePos(n, id);
  return { ...n, phase: 'knock', actor: r.id, deadlineAt: now + n.throwMs, turnMs: n.throwMs };
}

function endRound(s, result, now) {
  const hist = [...s.history, { round: s.round + 1, attack: s.attack, knocked: s.knocked, placed: s.placed, result }];
  return { ...s, history: hist, roundEnd: result, phase: 'watch', after: 'round', actor: null, deadlineAt: now + END_MS, turnMs: END_MS };
}

function finalize(s) {
  const [a, b] = s.scores;
  if (a === b) return finish(s, null, 'score');
  return finish(s, a > b ? 0 : 1, 'score');
}

// Move on from a 'watch' phase.
function advance(s, now) {
  const after = s.after;
  const n = { ...s, after: null };
  if (after === 'round') {
    if (s.round + 1 < s.rounds) return startRound(n, s.round + 1, now);
    return finalize(n);
  }
  if (after === 'knock') {
    const r = rotate(n, s.attack);
    // thrower walks to their spot on the line
    const pos = { ...r.s.pos };
    return { ...r.s, pos, phase: 'knock', actor: r.id, deadlineAt: now + s.throwMs, turnMs: s.throwMs };
  }
  if (after === 'place') {
    const r = rotate(n, s.attack);
    return { ...r.s, phase: 'place', actor: r.id, deadlineAt: now + s.moveMs, turnMs: s.moveMs };
  }
  return n;
}

function rollMs(sim) {
  const last = sim.path[sim.path.length - 1];
  const dur = last ? last[2] : 0;
  return Math.round(clamp(dur * 1000 * 0.75 + 900, ROLL_MIN_MS, ROLL_MAX_MS));
}

function targetsOf(s) {
  return teamIds(s, s.attack).filter(id => s.pos[id]).map(id => ({ id, x: s.pos[id].x, y: s.pos[id].y }));
}

function doThrow(s, playerId, angle, power, auto, rng, now) {
  const knockPhase = s.phase === 'knock';
  const from = knockPhase ? (s.pos[playerId] || linePos(s, playerId)) : throwOrigin(s.ball);
  const a = angle + gauss(rng) * shakeDeg(power);
  const v = speedOf(power) * (1 + gauss(rng) * 0.02);
  const sim = simulate(from.x, from.y, a, v, {
    stack: knockPhase,
    knock: knockPhase,
    players: knockPhase ? [] : targetsOf(s),
  });
  const throwN = s.throwN + 1;
  const shot = {
    n: throwN, by: playerId, kind: knockPhase ? 'knock' : 'hit', from: { x: from.x, y: from.y },
    angle, power, auto, path: sim.path, events: sim.events, rest: { x: fix(sim.rest.x, 2), y: fix(sim.rest.y, 2) },
    k: 0, hitId: sim.playerHit,
  };
  let n = { ...s, throwN, lastThrow: shot, ball: { x: sim.rest.x, y: sim.rest.y } };
  const watch = rollMs(sim);
  if (knockPhase) {
    if (sim.stackHit) {
      const k = knockCount(sim.stackHit.speed, sim.stackHit.offset);
      shot.k = k;
      // knocked stones (the top k) scatter the way the ball was going, spread by rng
      const [hx, hy] = sim.stackHit.heading;
      const base = Math.atan2(hy, hx);
      const scatter = [];
      for (let i = STONES - k; i < STONES; i++) {
        const ang = base + gauss(rng) * 0.7;
        const dist = 0.45 + sim.stackHit.speed * 0.1 * (0.4 + rng());
        let x = STACK.x + Math.cos(ang) * dist, y = STACK.y + Math.sin(ang) * dist;
        x = clamp(x, 0.3, W - 0.3); y = clamp(y, 0.3, D - 0.3);
        const o = insideObstacle(x, y, 0.2);
        if (o) { const dx = x - o.x, dy = y - o.y, d = Math.hypot(dx, dy) || 1; x = o.x + (dx / d) * (o.r + 0.25); y = o.y + (dy / d) * (o.r + 0.25); }
        scatter.push({ i, x: fix(x, 2), y: fix(y, 2), r: fix(((ang * 180) / PI + 360) % 360, 0) });
      }
      n = { ...n, standing: STONES - k, toPlace: k, knocked: k, scatter, throwsLeft: n.throwsLeft - 1 };
      return { ...n, phase: 'watch', after: 'place', actor: null, deadlineAt: now + watch, turnMs: watch };
    }
    const left = n.throwsLeft - 1;
    n = { ...n, throwsLeft: left };
    if (left > 0) return { ...n, phase: 'watch', after: 'knock', actor: null, deadlineAt: now + watch, turnMs: watch };
    const scores = n.scores.slice();
    scores[defendOf(n)] += 1;
    const e = endRound({ ...n, scores }, 'standing', now);
    return { ...e, deadlineAt: now + Math.max(watch, END_MS) };
  }
  // a defender's throw at the rebuilders
  if (sim.playerHit) {
    const scores = n.scores.slice();
    scores[defendOf(n)] += 2;
    const e = endRound({ ...n, scores }, 'hit', now);
    return { ...e, deadlineAt: now + Math.max(watch, END_MS) };
  }
  return { ...n, phase: 'watch', after: 'place', actor: null, deadlineAt: now + watch, turnMs: watch };
}

function doPlace(s, playerId, x, y, auto, now) {
  const pos = { ...s.pos, [playerId]: { x, y } };
  const scatter = s.scatter.slice(1);
  const scores = s.scores.slice();
  scores[s.attack] += 1;
  const placeN = (s.lastPlace?.n || 0) + 1;
  let n = {
    ...s, pos, scatter, scores,
    standing: s.standing + 1, toPlace: s.toPlace - 1, placed: s.placed + 1,
    lastPlace: { n: placeN, by: playerId, x, y, auto },
  };
  if (n.toPlace <= 0) {
    scores[s.attack] += 2;
    return endRound({ ...n, scores }, 'lagori', now);
  }
  const r = rotate(n, defendOf(n));
  n = r.s;
  const ms = n.moveMs + PLACE_RUN_MS;
  return { ...n, phase: 'hit', actor: r.id, deadlineAt: now + ms, turnMs: ms };
}

function otherRebuilders(s, id) {
  return teamIds(s, s.attack).filter(o => o !== id && s.pos[o]).map(o => s.pos[o]);
}

// A random legal hiding spot (timeouts).
function randomSpot(s, id, rng) {
  const origin = throwOrigin(s.ball || { x: STACK.x, y: D });
  const others = otherRebuilders(s, id);
  for (let i = 0; i < 60; i++) {
    const a = rng() * 2 * PI;
    const d = HIDE_MIN + rng() * (HIDE_MAX - HIDE_MIN);
    const x = quantizePos(STACK.x + Math.cos(a) * d), y = quantizePos(STACK.y + Math.sin(a) * d);
    if (!spotError(x, y, origin, others)) return { x, y };
  }
  for (let deg = 0; deg < 360; deg += 7) {
    for (const d of [2, 3, 1.5, 4]) {
      const x = quantizePos(STACK.x + Math.cos((deg * PI) / 180) * d), y = quantizePos(STACK.y + Math.sin((deg * PI) / 180) * d);
      if (!spotError(x, y, origin, others)) return { x, y };
    }
  }
  return { x: STACK.x, y: STACK.y - 2 };
}

const rules = {
  id: 'lagori',
  minPlayers: 2,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options, now }) {
    const ids = Array.isArray(players) ? players.map(String) : [];
    if (ids.length < 2 || ids.length > 4 || new Set(ids).size !== ids.length) {
      throw new Error('lagori needs 2 to 4 distinct players');
    }
    const base = {
      players: ids,
      team: Object.fromEntries(ids.map((id, i) => [id, teamOfSeat(i)])),
      active: Object.fromEntries(ids.map(id => [id, true])),
      rounds: pickOpt(options, 'rounds'),
      throwMs: pickOpt(options, 'throwSeconds') * 1000,
      moveMs: pickOpt(options, 'moveSeconds') * 1000,
      rot: [0, 0],
      scores: [0, 0],
      history: [],
      throwN: 0,
      lastThrow: null,
      after: null,
      winners: null,
      draw: false,
      endedBy: null,
    };
    return startRound(base, 0, now);
  },

  view(state) {
    const s = state;
    const origin = (s.phase === 'place' || s.phase === 'hit') && s.ball ? throwOrigin(s.ball) : null;
    const lt = s.lastThrow;
    return {
      players: [...s.players],
      team: { ...s.team },
      active: { ...s.active },
      rounds: s.rounds,
      round: s.round + 1,
      attack: s.attack,
      phase: s.phase,
      after: s.after || null,
      actor: s.actor,
      scores: s.scores.slice(),
      standing: s.standing,
      toPlace: s.toPlace,
      knocked: s.knocked,
      placed: s.placed,
      throwsLeft: s.throwsLeft,
      scatter: s.scatter.map(p => ({ ...p })),
      pos: Object.fromEntries(Object.entries(s.pos).filter(([id]) => s.active[id]).map(([id, p]) => [id, { x: p.x, y: p.y }])),
      ball: s.ball ? { x: s.ball.x, y: s.ball.y } : null,
      origin,
      lastThrow: lt ? {
        n: lt.n, by: lt.by, kind: lt.kind, from: { ...lt.from }, angle: lt.angle, power: lt.power, auto: lt.auto,
        path: lt.path.map(p => p.slice()), events: lt.events.map(e => ({ ...e })), rest: { ...lt.rest }, k: lt.k, hitId: lt.hitId,
      } : null,
      lastPlace: s.lastPlace ? { ...s.lastPlace } : null,
      roundEnd: s.roundEnd || null,
      history: s.history.map(h => ({ ...h })),
      turnMs: s.turnMs,
      deadline: s.deadlineAt,
      geo: {
        W, D, stack: { ...STACK }, stones: STONES, ballR: BALL_R, playerR: PLAYER_R,
        obstacles: OBSTACLES.map(o => ({ id: o.id, x: o.x, y: o.y, r: o.r })),
        throwY: THROW_Y, chalkR: CHALK_R, hide: [HIDE_MIN, HIDE_MAX], hideMargin: HIDE_MARGIN, hideFromBall: HIDE_FROM_BALL,
        knockAngle: KNOCK_ANGLE, power: [POWER_MIN, POWER_MAX], speed: [SPEED_MIN, SPEED_SPAN], decel: DECEL,
      },
      winners: s.winners ? s.winners.slice() : null,
      draw: s.draw,
      endedBy: s.endedBy,
    };
  },

  actors(state) {
    return ['knock', 'place', 'hit'].includes(state.phase) && state.actor ? [state.actor] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId) || !state.active[playerId]) return 'not-a-player';
    if (!['knock', 'place', 'hit'].includes(state.phase)) return 'wait';
    if (state.actor !== playerId) return 'not-your-turn';
    if (!isObj(move)) return 'bad-move';
    const keys = Object.keys(move);
    if (move.type === 'throw') {
      if (state.phase === 'place') return 'wrong-move';
      if (keys.length !== 3 || !('angle' in move) || !('power' in move)) return 'bad-move';
      const { angle, power } = move;
      if (typeof angle !== 'number' || !Number.isFinite(angle)) return 'bad-angle';
      if (typeof power !== 'number' || !Number.isFinite(power)) return 'bad-power';
      const qa = quantizeAngle(angle), qp = quantizePower(power);
      const lim = state.phase === 'knock' ? KNOCK_ANGLE : 180;
      if (qa < -lim || qa > lim) return 'bad-angle';
      if (qp < POWER_MIN || qp > POWER_MAX) return 'bad-power';
      return null;
    }
    if (move.type === 'place') {
      if (state.phase !== 'place') return 'wrong-move';
      if (keys.length !== 3 || !('x' in move) || !('y' in move)) return 'bad-move';
      const { x, y } = move;
      if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) return 'bad-spot';
      return spotError(quantizePos(x), quantizePos(y), throwOrigin(state.ball || { x: STACK.x, y: D }), otherRebuilders(state, playerId));
    }
    return 'bad-move';
  },

  apply(state, playerId, move, { rng, now }) {
    if (move.type === 'place') return doPlace(state, playerId, quantizePos(move.x), quantizePos(move.y), false, now);
    return doThrow(state, playerId, quantizeAngle(move.angle), quantizePower(move.power), false, rng, now);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadlineAt;
  },

  onDeadline(state, { rng, now }) {
    const s = state;
    if (s.phase === 'watch') return advance(s, now);
    if (s.phase === 'knock') {
      const angle = quantizeAngle(-15 + rng() * 30);
      const power = quantizePower(0.25 + rng() * 0.3);
      return doThrow(s, s.actor, angle, power, true, rng, now);
    }
    if (s.phase === 'hit') {
      const angle = quantizeAngle(-180 + rng() * 360);
      const power = quantizePower(0.2 + rng() * 0.3);
      return doThrow(s, s.actor, angle, power, true, rng, now);
    }
    if (s.phase === 'place') {
      const p = randomSpot(s, s.actor, rng);
      return doPlace(s, s.actor, p.x, p.y, true, now);
    }
    return s;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const scores = Object.fromEntries(state.players.map(id => [id, state.scores[state.team[id]]]));
    return { winners: (state.winners || []).slice(), draw: !!state.draw, scores };
  },

  removePlayer(state, playerId, { now }) {
    const s0 = state;
    if (!s0.players.includes(playerId) || !s0.active[playerId] || s0.phase === 'over') return s0;
    const pos = { ...s0.pos };
    delete pos[playerId];
    let s = { ...s0, active: { ...s0.active, [playerId]: false }, pos };
    const t = s.team[playerId];
    if (!teamIds(s, t).length) return finish(s, 1 - t, 'left');
    if (s.actor === playerId) {
      const r = rotate(s, t);
      const ms = s.phase === 'knock' ? s.throwMs : s.moveMs;
      s = { ...r.s, actor: r.id, deadlineAt: now + ms, turnMs: ms };
    }
    // a lone attacker left on the line moves to the middle
    if (s.phase === 'knock') for (const id of teamIds(s, s.attack)) s.pos = { ...s.pos, [id]: linePos(s, id) };
    return s;
  },
};

export default rules;
