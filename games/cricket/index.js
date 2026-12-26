// Cricket: an original arcade cricket match for two players, one innings each.
// Every delivery is a pair of moves. The bowler commits a delivery (kind, line, length, speed and
// where the accuracy needle stopped); the engine turns that into the ball actually bowled (with
// seeded scatter, no-balls and wides) and opens the batting window. The batter's client plays the
// ball animation from the moment it got the view and reports when the bat came through, measured
// on its own clock from the start of that animation, plus the swipe direction and length. That
// offset does not depend on network latency; the engine only checks it lies inside the window and
// resolves the ball deterministically from (delivery, input, rng).
// Pure rules module (see games/README.md): no Math.random, no Date.now.

export const KINDS = ['pace', 'spin', 'yorker', 'bouncer'];
export const LEAD_MS = 1100;          // run-up: from animation start to release
export const MAX_LATE_MS = 700;       // latest accepted swing after the ball reaches the bat
export const PERFECT_MS = 38;
export const GOOD_MS = 100;
export const EDGE_MS = 190;           // beyond this the bat misses
export const BOWL_MS = 20000;         // time to choose a delivery
export const BAT_SLACK_MS = 4000;     // extra time for the batting view to arrive before auto-defence
export const RESULT_MS = 3600;        // watch the ball before the next one
export const BREAK_MS = 5000;         // innings break
export const BOUNDARY = 66;           // metres
export const STUMP_HALF = 0.13;       // half the width of the stumps plus the ball (m)
export const STUMP_TOP = 0.72;        // height of the stumps (m)
export const LINE_SPAN = 0.75;        // line -1..1 maps to -0.75..0.75 m (negative = off side)

// Fielders as (angle in degrees from straight back past the bowler, positive = leg side; radius m).
export const FIELD = [
  { id: 'wk', a: 178, r: 12 },
  { id: 'point', a: -95, r: 27 },
  { id: 'cover', a: -52, r: 29 },
  { id: 'midoff', a: -18, r: 30 },
  { id: 'bowler', a: 0, r: 20 },
  { id: 'midon', a: 18, r: 30 },
  { id: 'midwicket', a: 55, r: 29 },
  { id: 'square', a: 96, r: 27 },
  { id: 'deepmid', a: 62, r: 63 },
  { id: 'fine', a: 140, r: 60 },
  { id: 'third', a: -132, r: 60 },
  { id: 'longoff', a: -30, r: 63 },
];

const OPTIONS = {
  overs: { values: [1, 2, 5], default: 2 },
  wickets: { values: [1, 3, 10], default: 3 },
};

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fix = (v, d = 2) => Number(v.toFixed(d)) + 0;
const q2 = v => fix(Math.round(v * 100) / 100, 2);
const pickOpt = (options, key) => {
  const o = OPTIONS[key];
  const v = isObj(options) ? options[key] : undefined;
  return o.values.includes(v) ? v : o.default;
};
const num = v => typeof v === 'number' && Number.isFinite(v);

export function gauss(rng) {
  const u = Math.max(1e-12, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Flight time from release to the bat, in ms (slowed down from real life so it can be played).
export function travelMs(kind, speed) {
  const s = clamp(speed, 0, 1);
  if (kind === 'spin') return Math.round(1550 - 350 * s);
  if (kind === 'yorker') return Math.round(1080 - 300 * s);
  if (kind === 'bouncer') return Math.round(1120 - 350 * s);
  return Math.round(1150 - 400 * s);
}
export const kmh = (kind, speed) => Math.round(kind === 'spin' ? 72 + 22 * speed : 118 + 32 * speed);

// Bowler intent + seeded scatter -> the ball actually bowled.
// Returns { kind, speed, kmh, line (m at release line), pitch (m from the batter's stumps), dev,
//   x (m at the stumps), h (height at the stumps, m), travel, arrive (ms from animation start),
//   wide, noBall, acc }
export function makeDelivery(move, rng) {
  const kind = move.kind;
  const acc = 1 - Math.abs(clamp(move.meter, 0, 1) - 0.5) * 2;
  const err = (1 - acc) * 0.42 + 0.03;
  let len = kind === 'yorker' ? 0.03 : kind === 'bouncer' ? 0.86 : clamp(move.length, 0, 1);
  if (kind === 'spin') len = clamp(len, 0.15, 0.75);
  const line = clamp(move.line, -1, 1) * LINE_SPAN + gauss(rng) * err * 0.45;
  const rawLen = len + gauss(rng) * err * (kind === 'yorker' ? 0.5 : 0.22);
  // A yorker that misses its spot by being too full arrives on the full: easy to hit.
  const fullToss = rawLen < -0.035;
  len = clamp(rawLen, 0, 1);
  const speed = clamp(move.speed, 0, 1);
  const noBall = rng() < (kind === 'spin' ? 0.004 : 0.012) + (1 - acc) * (kind === 'spin' ? 0.03 : 0.1) * (0.5 + speed);
  const pitch = 0.6 + 9.4 * len;
  let dev;
  if (kind === 'spin') dev = -(0.08 + 0.22 * rng()) * (0.6 + 0.4 * (1 - speed));
  else dev = gauss(rng) * 0.06;
  const x = line + dev;
  const h = fullToss ? 0.85 : 0.08 + 1.55 * Math.pow(len, 1.6);
  const wide = x < -0.98 || x > 0.62 || h > 1.95;
  const travel = travelMs(kind, speed);
  return {
    kind, speed: q2(speed), kmh: kmh(kind, speed),
    line: fix(line, 3), pitch: fix(pitch, 2), dev: fix(dev, 3), x: fix(x, 3), h: fix(h, 3),
    travel, arrive: LEAD_MS + travel, wide, noBall: !wide && noBall, acc: q2(acc), fullToss,
  };
}

// The direction a ball invites (-1 off side .. 1 leg side): its line, with short balls asking to be
// pulled or cut and full balls driven straight.
export function naturalDir(b) {
  if (b.pitch > 7) return b.x < -0.3 ? -0.75 : 0.6;
  const n = clamp(b.x * 1.6, -0.8, 0.8);
  return b.pitch < 2.6 ? n * 0.5 : n;
}

export const hitsStumps = b => Math.abs(b.x) < STUMP_HALF && b.h < STUMP_TOP;

// Where an outcome lands on the field (m from the batter; x positive = leg side, z toward bowler).
const polar = (a, r) => ({ x: fix(Math.sin(a * Math.PI / 180) * r, 1), z: fix(Math.cos(a * Math.PI / 180) * r, 1) });
const angDiff = (a, b) => { let d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

export function timingOf(e) {
  const ae = Math.abs(e);
  if (ae <= PERFECT_MS) return 'perfect';
  if (ae <= GOOD_MS) return e < 0 ? 'early' : 'late';
  if (ae <= EDGE_MS) return e < 0 ? 'veryEarly' : 'veryLate';
  return 'miss';
}

function qualityOf(ae) {
  if (ae <= PERFECT_MS) return 1;
  if (ae <= GOOD_MS) return 0.85 - ((ae - PERFECT_MS) / (GOOD_MS - PERFECT_MS)) * 0.2;
  if (ae <= EDGE_MS) return 0.55 - ((ae - GOOD_MS) / (EDGE_MS - GOOD_MS)) * 0.35;
  return 0;
}

// The nearest fielder who can get to a point at distance p along the shot line in time.
function groundStop(ang, v, dist) {
  let best = null;
  for (let i = 0; i < FIELD.length; i++) {
    const f = FIELD[i];
    if (f.id === 'wk' && angDiff(ang, f.a) > 40) continue;
    const da = ((f.a - ang) * Math.PI) / 180;
    const along = Math.cos(da) * f.r;
    if (along <= 2 || along > dist) continue;
    const perp = Math.abs(Math.sin(da) * f.r);
    const tBall = along / Math.max(4, v * 0.55);
    const reach = 2.2 + 7 * tBall;
    if (perp < reach && (!best || along < best.along)) best = { i, along };
  }
  return best;
}

function runsFromDistance(p, run, rng, fielded) {
  // [safe runs, could push for one more, run-out risk when pushing]
  let r, risk;
  if (fielded) {
    if (p < 22) { r = 0; risk = 0.4; }
    else if (p < 45) { r = 1; risk = 0.3; }
    else { r = 2; risk = 0.28; }
  } else if (p < 22) { r = 1; risk = 0.3; }
  else if (p < 48) { r = 2; risk = 0.28; }
  else { r = 3; risk = 0.22; }
  if (!run) return { runs: r, out: false };
  return rng() < risk ? { runs: r, out: true } : { runs: r + 1, out: false };
}

// Resolve one ball. input: { shot: 'play'|'leave', t, dir, power, loft, run } (already quantised).
// Returns { result, runs, wicket, timing, quality, ang, dist, loft, land: {x,z}, fielder, edge }.
// result: dot | runs | four | six | bowled | lbw | caught | runout
export function resolveBall(b, input, rng, freeHit = false) {
  const canOut = !freeHit && !b.noBall;
  const base = { runs: 0, wicket: null, timing: null, quality: 0, ang: 0, dist: 0, loft: false, land: null, fielder: -1, edge: false };
  const onStumps = hitsStumps(b);
  const outsideLeg = b.line - (b.kind === 'spin' ? 0 : b.dev) > 0.26;
  const dismiss = (swung) => {
    if (!canOut) return { ...base, result: 'dot' };
    if (!swung) return { ...base, result: 'bowled', wicket: 'bowled' };
    if (b.h > 0.3 && b.pitch > 2.2) return outsideLeg ? { ...base, result: 'dot' } : { ...base, result: 'lbw', wicket: 'lbw' };
    return { ...base, result: 'bowled', wicket: 'bowled' };
  };
  if (input.shot === 'leave') {
    if (onStumps) return { ...dismiss(false), timing: 'leave' };
    return { ...base, result: 'dot', timing: 'leave' };
  }
  const e = input.t - b.arrive;
  const ae = Math.abs(e);
  const timing = timingOf(e);
  if (ae > EDGE_MS) {
    const out = onStumps ? dismiss(true) : { ...base, result: 'dot' };
    return { ...out, timing };
  }
  let q = qualityOf(ae);
  const loft = !!input.loft;
  if (b.kind === 'yorker' && !b.fullToss) q *= loft ? 0.72 : 0.9;
  if (b.kind === 'spin' && loft && b.pitch > 4) q *= 0.9;
  if (b.kind === 'bouncer' && !loft) q *= 0.9;
  // A good length is the hardest ball to hit in the air; a full one is in the slot.
  if (loft && b.kind !== 'spin' && b.pitch >= 4.5 && b.pitch <= 7) q *= 0.88;
  // Playing with the line scores; playing across it (a pull to a full ball outside off) costs.
  const power = clamp(input.power, 0, 1);
  const across = Math.abs(clamp(input.dir, -1, 1) - naturalDir(b));
  if (across > 0.55) q *= 1 - Math.min(0.45, (across - 0.55) * 0.55);
  q = Math.min(1, q);
  const speedK = b.kind === 'spin' ? 0.97 : 0.92 + 0.16 * b.speed;

  // Edges: the thin part of the window.
  if (ae > GOOD_MS) {
    const pEdge = b.x < -0.04 ? 0.55 : 0.28;
    if (rng() < pEdge) {
      if (e > 0) {
        const ang = -150 - rng() * 22;
        const pCatch = canOut ? (b.kind === 'spin' ? 0.3 : 0.5) * (loft ? 1.2 : 1) : 0;
        if (rng() < pCatch) {
          const f = 0;
          return { ...base, result: 'caught', wicket: 'caught', timing, quality: fix(q), ang: FIELD[f].a, dist: FIELD[f].r, loft: true, land: polar(FIELD[f].a, FIELD[f].r), fielder: f, edge: true };
        }
        const dist = 18 + rng() * 52 * (0.6 + 0.4 * speedK);
        const r = dist >= BOUNDARY ? 4 : dist > 40 ? 2 : 1;
        return { ...base, result: r === 4 ? 'four' : 'runs', runs: r, timing, quality: fix(q), ang: fix(ang, 1), dist: fix(Math.min(dist, BOUNDARY + 4), 1), land: polar(ang, Math.min(dist, BOUNDARY + 4)), edge: true };
      }
      if (loft) {
        // top edge, skied
        const ang = (rng() * 2 - 1) * 60 + 40;
        const dist = 15 + rng() * 15;
        let best = 0, bd = Infinity;
        for (let i = 0; i < FIELD.length; i++) {
          const p = polar(FIELD[i].a, FIELD[i].r), l = polar(ang, dist);
          const d = Math.hypot(p.x - l.x, p.z - l.z);
          if (d < bd) { bd = d; best = i; }
        }
        if (canOut && rng() < 0.6) return { ...base, result: 'caught', wicket: 'caught', timing, quality: fix(q), ang: fix(ang, 1), dist: fix(dist, 1), loft: true, land: polar(ang, dist), fielder: best, edge: true };
        return { ...base, result: 'dot', timing, quality: fix(q), ang: fix(ang, 1), dist: fix(dist, 1), loft: true, land: polar(ang, dist), edge: true };
      }
    }
  }

  // Direction: the swipe, pulled to the leg side when early and pushed to the off side when late.
  const shift = clamp(-e / EDGE_MS, -1, 1) * 0.45;
  let ang = clamp(clamp(input.dir, -1, 1) + shift, -1.1, 1.1) * 150 + gauss(rng) * (1 - q) * 14;
  ang = clamp(ang, -172, 172);
  const v = (14 + 32 * power) * q * speedK;

  if (loft) {
    const carry = v * 1.4 + gauss(rng) * 2.5;
    if (carry >= BOUNDARY) {
      // Clearing the rope; a deep fielder nearby can take it on the line.
      const deep = FIELD.findIndex(f => f.r > 50 && angDiff(f.a, ang) < 14);
      if (canOut && deep >= 0 && carry < BOUNDARY + 6 && rng() < 0.4) {
        return { ...base, result: 'caught', wicket: 'caught', timing, quality: fix(q), ang: fix(ang, 1), dist: BOUNDARY - 1, loft: true, land: polar(ang, BOUNDARY - 1), fielder: deep };
      }
      const d = fix(Math.min(carry, 96), 1);
      return { ...base, result: 'six', runs: 6, timing, quality: fix(q), ang: fix(ang, 1), dist: d, loft: true, land: polar(ang, d) };
    }
    const land = polar(ang, carry);
    let best = -1, bd = Infinity;
    for (let i = 0; i < FIELD.length; i++) {
      const p = polar(FIELD[i].a, FIELD[i].r);
      const d = Math.hypot(p.x - land.x, p.z - land.z);
      if (d < bd) { bd = d; best = i; }
    }
    const air = carry / Math.max(5, v * 0.9) + 0.6;
    const reach = 6 * air + 1;
    if (bd < reach) {
      const pCatch = (1 - bd / reach) * 0.5 + (q > 0.8 ? 0.15 : 0.3);
      if (canOut && rng() < pCatch) {
        return { ...base, result: 'caught', wicket: 'caught', timing, quality: fix(q), ang: fix(ang, 1), dist: fix(carry, 1), loft: true, land, fielder: best };
      }
    }
    const rolled = carry * 1.28;
    if (rolled >= BOUNDARY && carry > 50 && bd > 10) {
      return { ...base, result: 'four', runs: 4, timing, quality: fix(q), ang: fix(ang, 1), dist: BOUNDARY, loft: true, land: polar(ang, BOUNDARY), fielder: -1 };
    }
    const fielded = bd < reach + 6;
    const rr = runsFromDistance(carry, !!input.run, rng, fielded);
    if (rr.out) {
      return { ...base, result: 'runout', wicket: 'runout', runs: rr.runs, timing, quality: fix(q), ang: fix(ang, 1), dist: fix(carry, 1), loft: true, land, fielder: best };
    }
    return { ...base, result: rr.runs ? 'runs' : 'dot', runs: rr.runs, timing, quality: fix(q), ang: fix(ang, 1), dist: fix(carry, 1), loft: true, land, fielder: fielded ? best : -1 };
  }

  // Along the ground.
  const dist = v * 1.72 + gauss(rng) * 2;
  const stop = groundStop(ang, v, Math.min(dist, BOUNDARY));
  if (!stop && dist >= BOUNDARY) {
    return { ...base, result: 'four', runs: 4, timing, quality: fix(q), ang: fix(ang, 1), dist: BOUNDARY, land: polar(ang, BOUNDARY) };
  }
  const p = stop ? stop.along : Math.max(1, dist);
  const rr = runsFromDistance(p, !!input.run, rng, !!stop);
  const land = polar(ang, p);
  if (rr.out) {
    return { ...base, result: 'runout', wicket: 'runout', runs: rr.runs, timing, quality: fix(q), ang: fix(ang, 1), dist: fix(p, 1), land, fielder: stop ? stop.i : -1 };
  }
  return { ...base, result: rr.runs ? 'runs' : 'dot', runs: rr.runs, timing, quality: fix(q), ang: fix(ang, 1), dist: fix(p, 1), land, fielder: stop ? stop.i : -1 };
}

// ---- match state ----

const other = (state, id) => state.players.find(p => p !== id);

function newInnings(bat, bowl) {
  return { bat, bowl, runs: 0, wkts: 0, legal: 0, extras: 0, fours: 0, sixes: 0, balls: [] };
}

const cur = s => s.innings[s.inn];
const maxBalls = s => s.overs * 6;

function startBowl(state, now) {
  return { ...state, phase: 'bowl', ball: null, deadlineAt: now + BOWL_MS };
}

function finish(state, winners, draw, endedBy) {
  return { ...state, phase: 'over', deadlineAt: null, winners, draw, endedBy };
}

function inningsDone(s) {
  const i = cur(s);
  if (i.wkts >= s.wickets) return true;
  if (i.legal >= maxBalls(s)) return true;
  if (s.inn === 1 && i.runs >= s.target) return true;
  return false;
}

function settle(s) {
  // Second innings over: compare.
  const a = s.innings[0], b = s.innings[1];
  if (b.runs > a.runs) return finish(s, [b.bat], false, 'chase');
  if (b.runs < a.runs) return finish(s, [a.bat], false, 'defend');
  return finish(s, [], true, 'tie');
}

function code(out, wide, noBall) {
  if (wide) return 'wd';
  const base = out.wicket ? 'W' : out.result === 'dot' ? '0' : String(out.runs);
  return noBall ? `nb${out.wicket ? 'W' : out.runs ? out.runs : ''}` : base;
}

function recordBall(state, out, auto, now) {
  const s = { ...state, innings: state.innings.slice() };
  const inn = { ...cur(s), balls: cur(s).balls.slice() };
  s.innings[s.inn] = inn;
  const b = state.ball;
  const extras = b.wide || b.noBall ? 1 : 0;
  const legal = !b.wide && !b.noBall;
  const runs = (b.wide ? 0 : out.runs) + extras;
  inn.runs += runs;
  inn.extras += extras;
  if (legal) inn.legal += 1;
  if (out.wicket) inn.wkts += 1;
  if (out.result === 'four') inn.fours += 1;
  if (out.result === 'six') inn.sixes += 1;
  const rec = {
    n: state.ballNo,
    over: Math.floor((inn.legal - (legal ? 1 : 0)) / 6),
    c: code(out, b.wide, b.noBall),
    r: runs,
    k: b.kind,
    res: b.wide ? 'wide' : out.result,
    w: out.wicket || null,
    ang: out.ang, dist: out.dist, loft: !!out.loft,
    nb: !!b.noBall, wd: !!b.wide, auto: !!auto,
  };
  inn.balls.push(rec);
  s.last = {
    n: state.ballNo,
    ball: { ...b },
    out: { ...out, land: out.land ? { ...out.land } : null },
    code: rec.c,
    runs,
    wide: !!b.wide,
    noBall: !!b.noBall,
    freeHit: !!state.freeHit,
    auto: !!auto,
    t: auto ? null : out.t ?? null,
  };
  s.freeHit = !!b.noBall;
  s.phase = 'result';
  s.deadlineAt = now + RESULT_MS + (out.result === 'six' || out.result === 'four' ? 300 : 0);
  return s;
}

function afterResult(s, now) {
  if (!inningsDone(s)) return startBowl(s, now);
  if (s.inn === 0) {
    return { ...s, phase: 'break', ball: null, freeHit: false, deadlineAt: now + BREAK_MS, target: cur(s).runs + 1 };
  }
  return settle(s);
}

const BOWL_KEYS = ['type', 'kind', 'line', 'length', 'speed', 'meter'].sort().join();
const BAT_KEYS = ['type', 'shot', 't', 'dir', 'power', 'loft', 'run'].sort().join();

export function cleanBat(m) {
  return {
    shot: m.shot,
    t: Math.round(m.t),
    dir: q2(clamp(m.dir, -1, 1)),
    power: q2(clamp(m.power, 0, 1)),
    loft: m.loft === true,
    run: m.run === true,
  };
}

export function cleanBowl(m) {
  return {
    kind: m.kind,
    line: q2(m.line), length: q2(m.length), speed: q2(m.speed), meter: q2(m.meter),
  };
}

function bowlNow(state, move, rng, now, auto) {
  const d = makeDelivery(move, rng);
  const s = { ...state, ballNo: state.ballNo + 1, ball: d, bowlAuto: !!auto };
  if (d.wide) {
    // A wide cannot be played: it goes straight to the result.
    return recordBall({ ...s, freeHit: state.freeHit }, { result: 'wide', runs: 0, wicket: null, timing: null, quality: 0, ang: 0, dist: 0, loft: false, land: null, fielder: -1, edge: false }, false, now);
  }
  return { ...s, phase: 'bat', deadlineAt: now + d.arrive + MAX_LATE_MS + BAT_SLACK_MS };
}

export const AUTO_BOWL = { kind: 'pace', line: 0, length: 0.45, speed: 0.4, meter: 0.5 };
export const autoBowl = rng => ({ kind: rng() < 0.7 ? 'pace' : 'spin', line: q2(-0.3 + rng() * 0.4), length: q2(0.3 + rng() * 0.3), speed: q2(0.3 + rng() * 0.3), meter: q2(0.3 + rng() * 0.4) });

const rules = {
  id: 'cricket',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options, rng, now }) {
    const ids = Array.isArray(players) ? players.map(String) : [];
    if (ids.length !== 2 || ids[0] === ids[1]) throw new Error('cricket needs 2 players');
    const tossWinner = ids[rng() < 0.5 ? 0 : 1];
    const bat = tossWinner;
    const s = {
      players: ids,
      overs: pickOpt(options, 'overs'),
      wickets: pickOpt(options, 'wickets'),
      toss: tossWinner,
      inn: 0,
      innings: [newInnings(bat, ids.find(p => p !== bat))],
      target: null,
      phase: 'bowl',
      ball: null,
      ballNo: 0,
      last: null,
      freeHit: false,
      bowlAuto: false,
      deadlineAt: null,
      winners: null,
      draw: false,
      endedBy: null,
    };
    return startBowl(s, now);
  },

  view(state) {
    const inn = state.innings.map(i => ({ ...i, balls: i.balls.map(b => ({ ...b })) }));
    const c = cur(state);
    const ballsLeft = maxBalls(state) - c.legal;
    return {
      players: [...state.players],
      overs: state.overs,
      wickets: state.wickets,
      toss: state.toss,
      inn: state.inn,
      innings: inn,
      bat: c.bat,
      bowl: c.bowl,
      target: state.target,
      need: state.inn === 1 && state.target != null ? Math.max(0, state.target - c.runs) : null,
      ballsLeft,
      phase: state.phase,
      // The ball in play (only once it has been bowled; the bowler's intent is never sent).
      ball: state.ball && (state.phase === 'bat' || state.phase === 'result') ? { ...state.ball } : null,
      ballNo: state.ballNo,
      last: state.last ? { ...state.last, ball: { ...state.last.ball }, out: { ...state.last.out, land: state.last.out.land ? { ...state.last.out.land } : null } } : null,
      freeHit: state.freeHit,
      deadline: state.deadlineAt,
      window: { lead: LEAD_MS, late: MAX_LATE_MS, perfect: PERFECT_MS, good: GOOD_MS, edge: EDGE_MS },
      field: FIELD.map(f => ({ ...f })),
      boundary: BOUNDARY,
      winners: state.winners ? state.winners.slice() : null,
      draw: state.draw,
      endedBy: state.endedBy,
    };
  },

  actors(state) {
    if (state.phase === 'bowl') return [cur(state).bowl];
    if (state.phase === 'bat') return [cur(state).bat];
    return [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (!isObj(move)) return 'bad-move';
    const keys = Object.keys(move).sort().join();
    if (move.type === 'bowl') {
      if (state.phase !== 'bowl') return 'not-bowling';
      if (cur(state).bowl !== playerId) return 'not-your-turn';
      if (keys !== BOWL_KEYS) return 'bad-move';
      if (!KINDS.includes(move.kind)) return 'bad-kind';
      for (const k of ['line', 'length', 'speed', 'meter']) if (!num(move[k])) return 'bad-move';
      if (move.line < -1 || move.line > 1 || move.length < 0 || move.length > 1) return 'bad-target';
      if (move.speed < 0 || move.speed > 1 || move.meter < 0 || move.meter > 1) return 'bad-move';
      return null;
    }
    if (move.type === 'bat') {
      if (state.phase !== 'bat') return 'not-batting';
      if (cur(state).bat !== playerId) return 'not-your-turn';
      if (keys !== BAT_KEYS) return 'bad-move';
      if (move.shot !== 'play' && move.shot !== 'leave') return 'bad-move';
      if (!num(move.t) || !num(move.dir) || !num(move.power)) return 'bad-move';
      if (typeof move.loft !== 'boolean' || typeof move.run !== 'boolean') return 'bad-move';
      if (move.dir < -1 || move.dir > 1 || move.power < 0 || move.power > 1) return 'bad-move';
      // The swing time is measured by the batter's own clock from the start of the delivery; it
      // must fall between the start of the run-up and the end of the batting window.
      if (move.t < 0 || move.t > state.ball.arrive + MAX_LATE_MS) return 'bad-timing';
      return null;
    }
    return 'bad-move';
  },

  apply(state, playerId, move, { rng, now }) {
    if (move.type === 'bowl') return bowlNow(state, cleanBowl(move), rng, now, false);
    const input = cleanBat(move);
    const out = resolveBall(state.ball, input, rng, state.freeHit);
    return recordBall(state, { ...out, t: input.t }, false, now);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadlineAt;
  },

  onDeadline(state, { rng, now }) {
    if (state.phase === 'bowl') return bowlNow(state, autoBowl(rng), rng, now, true);
    if (state.phase === 'bat') {
      // No swing arrived: a defensive block, played on time.
      const input = { shot: 'play', t: state.ball.arrive, dir: 0, power: 0.1, loft: false, run: false };
      const out = resolveBall(state.ball, input, rng, state.freeHit);
      return recordBall(state, out, true, now);
    }
    if (state.phase === 'result') return afterResult(state, now);
    if (state.phase === 'break') {
      const first = state.innings[0];
      const s = { ...state, inn: 1, innings: [first, newInnings(first.bowl, first.bat)], last: null, freeHit: false };
      return startBowl(s, now);
    }
    return state;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const scores = {};
    for (const i of state.innings) scores[i.bat] = i.runs;
    for (const id of state.players) if (scores[id] == null) scores[id] = 0;
    return { winners: (state.winners || []).slice(), draw: !!state.draw, scores };
  },

  removePlayer(state, playerId) {
    if (!state.players.includes(playerId) || state.phase === 'over') return state;
    return finish(state, [other(state, playerId)], false, 'left');
  },
};

export default rules;
