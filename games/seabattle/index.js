// Sea Battle rules module (grid ship-hunting game for two). Pure, dependency-free, deterministic
// given rng and now. State is plain JSON. See games/README.md for the contract.
//
// Phases: 'place' (both players lay out a fleet at the same time), 'play' (alternate shots), 'over'.
// Hidden information: the position of every ship that has not been sunk. view() never sends it.

export const N = 10;
export const FLEET = [5, 4, 3, 3, 2];
export const MAX_IDLE = 3; // consecutive timeouts in the shooting phase before a player forfeits

const OPTIONS = {
  noTouch: { values: [0, 1], default: 0 },
  hitAgain: { values: [0, 1], default: 1 },
  // Salvo: each turn you fire one shot per ship you still have afloat (shoot-again is then off).
  salvo: { values: [0, 1], default: 0 },
  placeTime: { values: [30, 60, 90], default: 60 },
  turnTime: { values: [10, 20, 30], default: 20 },
};

const clone = (s) => JSON.parse(JSON.stringify(s));
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  const n = raw === true ? 1 : raw === false ? 0 : Number(raw);
  if (!o.values.includes(n)) throw new Error(`bad-option-${name}`);
  return n;
}

export function shipCells(ship) {
  const out = [];
  for (let i = 0; i < ship.len; i++) out.push(ship.dir === 'h' ? [ship.r, ship.c + i] : [ship.r + i, ship.c]);
  return out;
}

// Returns null when `ships` is a legal fleet, otherwise an error code.
export function checkFleet(ships, noTouch) {
  if (!Array.isArray(ships) || ships.length !== FLEET.length) return 'bad-fleet';
  const occ = new Map();
  const lens = [];
  for (let i = 0; i < ships.length; i++) {
    const s = ships[i];
    if (!s || typeof s !== 'object' || Array.isArray(s)) return 'bad-fleet';
    const keys = Object.keys(s);
    if (keys.length !== 4 || !['len', 'r', 'c', 'dir'].every((k) => keys.includes(k))) return 'bad-fleet';
    if (!isInt(s.len) || !isInt(s.r) || !isInt(s.c) || (s.dir !== 'h' && s.dir !== 'v')) return 'bad-fleet';
    lens.push(s.len);
    if (!FLEET.includes(s.len)) return 'bad-fleet';
    if (s.r < 0 || s.c < 0 || s.r >= N || s.c >= N) return 'out-of-bounds';
    const endR = s.dir === 'v' ? s.r + s.len - 1 : s.r;
    const endC = s.dir === 'h' ? s.c + s.len - 1 : s.c;
    if (endR >= N || endC >= N) return 'out-of-bounds';
    for (const [r, c] of shipCells(s)) {
      const k = r * N + c;
      if (occ.has(k)) return 'overlap';
      occ.set(k, i);
    }
  }
  if ([...lens].sort((a, b) => b - a).join() !== FLEET.join()) return 'bad-fleet';
  if (noTouch) {
    for (const [k, i] of occ) {
      const r = Math.floor(k / N), c = k % N;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= N || cc >= N) continue;
        const j = occ.get(rr * N + cc);
        if (j !== undefined && j !== i) return 'touching';
      }
    }
  }
  return null;
}

const rand = (rng, n) => Math.min(n - 1, Math.floor(Math.min(Math.max(Number(rng()) || 0, 0), 0.999999) * n));

// A uniformly random legal layout (retries on dead ends; always terminates with a legal one).
export function randomFleet(rng, noTouch = false) {
  for (let attempt = 0; attempt < 500; attempt++) {
    const ships = [];
    let ok = true;
    for (const len of FLEET) {
      let placed = false;
      for (let t = 0; t < 200 && !placed; t++) {
        const dir = rand(rng, 2) ? 'v' : 'h';
        const r = rand(rng, dir === 'v' ? N - len + 1 : N);
        const c = rand(rng, dir === 'h' ? N - len + 1 : N);
        const cand = { len, r, c, dir };
        ships.push(cand);
        const partial = ships.length === FLEET.length ? null : partialCheck(ships, noTouch);
        if ((ships.length === FLEET.length && !checkFleet(ships, noTouch)) || (ships.length < FLEET.length && !partial)) placed = true;
        else ships.pop();
      }
      if (!placed) { ok = false; break; }
    }
    if (ok) return ships;
  }
  // Deterministic fallback: five rows two apart (legal with or without no-touch).
  return FLEET.map((len, i) => ({ len, r: i * 2, c: 0, dir: 'h' }));
}

function partialCheck(ships, noTouch) {
  const occ = new Set();
  for (const s of ships) for (const [r, c] of shipCells(s)) occ.add(r * N + c);
  if (occ.size !== ships.reduce((a, s) => a + s.len, 0)) return 'overlap';
  if (!noTouch) return null;
  for (let i = 0; i < ships.length; i++) {
    const mine = new Set(shipCells(ships[i]).map(([r, c]) => r * N + c));
    for (const [r, c] of shipCells(ships[i])) {
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc, k = rr * N + cc;
        if (rr < 0 || cc < 0 || rr >= N || cc >= N || mine.has(k)) continue;
        if (occ.has(k)) return 'touching';
      }
    }
  }
  return null;
}

const other = (state, id) => state.players.find((p) => p !== id);

function shotSet(list) {
  return new Set(list.map((s) => s.r * N + s.c));
}

// Ships of `owner` that the other player has fully hit.
function sunkShips(state, owner) {
  const shotAt = shotSet(state.shots[other(state, owner)]);
  return state.fleets[owner].filter((s) => shipCells(s).every(([r, c]) => shotAt.has(r * N + c)));
}

// Shots for a turn: 1, or in salvo the number of the shooter's own ships still afloat.
function shotsFor(state, id) {
  if (!state.options.salvo) return 1;
  return state.fleets[id].length - sunkShips(state, id).length;
}

function startPlay(state, rng, now) {
  state.phase = 'play';
  state.turn = state.players[rand(rng, 2)];
  state.shotsLeft = shotsFor(state, state.turn);
  state.deadline = now + state.options.turnTime * 1000;
  state.lastMove = null;
  return state;
}

function fire(state, playerId, r, c, now, auto) {
  const foe = other(state, playerId);
  const hitShip = state.fleets[foe].find((s) => shipCells(s).some(([sr, sc]) => sr === r && sc === c));
  const rec = { r, c, res: 'miss' };
  if (hitShip) {
    rec.res = 'hit';
    state.shots[playerId].push(rec);
    const shotAt = shotSet(state.shots[playerId]);
    if (shipCells(hitShip).every(([sr, sc]) => shotAt.has(sr * N + sc))) { rec.res = 'sunk'; rec.len = hitShip.len; }
  } else {
    state.shots[playerId].push(rec);
  }
  state.moves += 1;
  state.lastMove = { by: playerId, r, c, res: rec.res, len: rec.len || null, auto: !!auto };
  // Salvo counts a missed turn once (onDeadline), not once per auto shot.
  if (!auto) state.idle[playerId] = 0;
  else if (!state.options.salvo) state.idle[playerId] += 1;
  if (state.fleets[foe].every((s) => sunkShips(state, foe).includes(s))) {
    state.phase = 'over';
    state.winner = playerId;
    state.turn = null;
    state.deadline = null;
    return state;
  }
  if (state.idle[playerId] >= MAX_IDLE) return forfeit(state, playerId);
  if (state.options.salvo) {
    state.shotsLeft = Math.max(0, (state.shotsLeft || 1) - 1);
    if (state.shotsLeft === 0) { state.turn = foe; state.shotsLeft = shotsFor(state, foe); }
  } else if (!(rec.res !== 'miss' && state.options.hitAgain)) state.turn = foe;
  state.deadline = now + state.options.turnTime * 1000;
  return state;
}

function forfeit(state, loser) {
  state.phase = 'over';
  state.winner = other(state, loser);
  state.forfeit = loser;
  state.turn = null;
  state.deadline = null;
  return state;
}

const game = {
  id: 'seabattle',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options = {}, now = 0 }) {
    if (!Array.isArray(players) || players.length !== 2) throw new Error('bad-players');
    const [p0, p1] = players.map(String);
    if (p0 === p1) throw new Error('bad-players');
    const opts = {};
    for (const k of Object.keys(OPTIONS)) opts[k] = pickOption(k, options[k]);
    return {
      players: [p0, p1],
      options: opts,
      phase: 'place',
      fleets: { [p0]: null, [p1]: null },
      shots: { [p0]: [], [p1]: [] },
      idle: { [p0]: 0, [p1]: 0 },
      turn: null,
      shotsLeft: 0,
      deadline: now + opts.placeTime * 1000,
      lastMove: null,
      moves: 0,
      winner: null,
      forfeit: null,
      left: null,
    };
  },

  view(state, playerId = null) {
    const me = state.players.includes(playerId) ? playerId : null;
    const v = {
      phase: state.phase,
      players: state.players.slice(),
      you: me,
      options: { ...state.options },
      size: N,
      fleet: FLEET.slice(),
      placed: Object.fromEntries(state.players.map((p) => [p, !!state.fleets[p]])),
      myShips: me && state.fleets[me] ? state.fleets[me].map((s) => ({ ...s })) : [],
      shots: Object.fromEntries(state.players.map((p) => [p, state.shots[p].map((s) => ({ ...s }))])),
      sunk: {},
      afloat: {},
      turn: state.turn,
      shotsLeft: state.phase === 'play' ? state.shotsLeft || 1 : 0,
      deadline: state.deadline,
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      winner: state.winner,
      forfeit: state.forfeit,
      left: state.left,
    };
    // Once the game is over every ship is shown, so the loser sees where the rest were hiding.
    // The key exists only then: before the end no view carries a hidden ship.
    if (state.phase === 'over') {
      v.endShips = Object.fromEntries(state.players.map((p) => [p, (state.fleets[p] || []).map((x) => ({ ...x }))]));
    }
    for (const p of state.players) {
      if (state.fleets[p]) {
        const sunk = sunkShips(state, p);
        v.sunk[p] = sunk.map((s) => ({ ...s }));
        v.afloat[p] = state.fleets[p].filter((s) => !sunk.includes(s)).map((s) => s.len).sort((a, b) => b - a);
      } else {
        v.sunk[p] = [];
        v.afloat[p] = FLEET.slice();
      }
    }
    return v;
  },

  actors(state) {
    if (state.phase === 'place') return state.players.filter((p) => !state.fleets[p]);
    return state.phase === 'play' && state.turn ? [state.turn] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const keys = Object.keys(move);
    if (state.phase === 'place') {
      if (move.type !== 'place' || keys.length !== 2 || !keys.includes('ships')) return 'bad-move';
      if (state.fleets[playerId]) return 'already-placed';
      return checkFleet(move.ships, !!state.options.noTouch);
    }
    if (state.turn !== playerId) return 'not-your-turn';
    if (move.type !== 'fire' || keys.length !== 3 || !keys.includes('r') || !keys.includes('c')) return 'bad-move';
    if (!isInt(move.r) || !isInt(move.c) || move.r < 0 || move.c < 0 || move.r >= N || move.c >= N) return 'bad-cell';
    if (state.shots[playerId].some((s) => s.r === move.r && s.c === move.c)) return 'already-fired';
    return null;
  },

  apply(state, playerId, move, { rng = () => 0.5, now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    const s = clone(state);
    if (s.phase === 'place') {
      s.fleets[playerId] = move.ships.map(({ len, r, c, dir }) => ({ len, r, c, dir }));
      if (s.players.every((p) => s.fleets[p])) return startPlay(s, rng, now);
      return s;
    }
    return fire(s, playerId, move.r, move.c, now, false);
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  onDeadline(state, { rng = () => 0.5, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    if (s.phase === 'place') {
      for (const p of s.players) if (!s.fleets[p]) s.fleets[p] = randomFleet(rng, !!s.options.noTouch);
      return startPlay(s, rng, now);
    }
    const who = s.turn;
    const one = (st) => {
      const fired = shotSet(st.shots[who]);
      const free = [];
      for (let k = 0; k < N * N; k++) if (!fired.has(k)) free.push(k);
      const k = free[rand(rng, free.length)];
      return fire(st, who, Math.floor(k / N), k % N, now, true);
    };
    if (!s.options.salvo) return one(s);
    // Salvo: the clock fires every shot left in the turn, and the missed turn counts once.
    let t = s;
    while (t.phase === 'play' && t.turn === who) t = one(t);
    if (t.phase !== 'play') return t;
    t.idle[who] += 1;
    if (t.idle[who] >= MAX_IDLE) return forfeit(t, who);
    return t;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const scores = Object.fromEntries(state.players.map((p) => [p, p === state.winner ? 1 : 0]));
    return { winners: state.winner ? [state.winner] : [], draw: false, scores };
  },

  removePlayer(state, playerId) {
    if (state.phase === 'over' || !state.players.includes(playerId)) return state;
    const s = clone(state);
    s.left = playerId;
    s.phase = 'over';
    s.turn = null;
    s.deadline = null;
    s.winner = other(s, playerId);
    return s;
  },
};

export default game;
