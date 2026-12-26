// Plays a whole game between bots on a virtual clock, timed like the server: a bot keeps its pending
// move until it stops being an actor. Used by the party games' tests and training scripts only.
export function seeded(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// seats: [{ id, move(view, id, rng) -> { move, thinkMs } | null }]
export function simulate(rules, seats, { options = {}, seed = 1, maxSteps = 6000, onState } = {}) {
  const rng = seeded(seed);
  let now = 1;
  let state = rules.setup({ players: seats.map((s) => s.id), options, rng, now });
  const pending = new Map();
  let seq = 0; // state changes, as the server counts them
  let slowest = 0;
  for (let step = 0; step < maxSteps; step++) {
    onState?.(state);
    const result = rules.result(state);
    if (result) return { state, result, steps: step, slowest };
    const actors = rules.actors(state);
    for (const s of seats) {
      if (!actors.includes(s.id)) { pending.delete(s.id); continue; }
      if (pending.has(s.id)) continue;
      const t0 = performance.now();
      const out = s.move(rules.view(state, s.id), s.id, rng);
      slowest = Math.max(slowest, performance.now() - t0);
      if (out && out.move) pending.set(s.id, { at: now + out.thinkMs, move: out.move, seq });
    }
    let next = null;
    for (const [id, p] of pending) if (!next || p.at < next.p.at) next = { id, p };
    const deadline = rules.deadline(state);
    if (next && (deadline === null || next.p.at < deadline)) {
      now = next.p.at;
      pending.delete(next.id);
      const err = rules.validate(state, next.id, next.p.move);
      // Like the server: a refusal only counts when nothing changed while the bot was thinking.
      if (!err) { state = rules.apply(state, next.id, next.p.move, { rng, now }); seq += 1; }
      else if (next.p.seq === seq) throw new Error(`${next.id}: ${err} ${JSON.stringify(next.p.move)}`);
    } else {
      if (deadline === null) throw new Error('game stuck: no bot move and no deadline');
      now = Math.max(now, deadline);
      state = rules.onDeadline(state, { rng, now });
      seq += 1;
    }
  }
  throw new Error('game did not finish');
}

// Team 0 is seats 0 and 2, team 1 seats 1 and 3. `a` and `b` swap sides every game.
export function teamMatch(rules, a, b, games, options = {}) {
  let wins = 0; let draws = 0; let slowest = 0;
  for (let g = 0; g < games; g++) {
    const aTeam = g % 2;
    const seats = [0, 1, 2, 3].map((i) => ({ id: `p${i}`, move: i % 2 === aTeam ? a : b }));
    const r = simulate(rules, seats, { options, seed: g * 7919 + 17 });
    slowest = Math.max(slowest, r.slowest);
    if (r.result.draw) draws += 1;
    else if (r.result.winners.includes(`p${aTeam}`)) wins += 1;
  }
  return { winRate: wins / games, drawRate: draws / games, score: (wins + draws / 2) / games, slowest };
}

// Free-for-all: `a` in seat (game % n), `b` everywhere else. A shared win counts in part.
export function soloMatch(rules, a, b, games, options = {}, n = 4) {
  let score = 0; let slowest = 0;
  for (let g = 0; g < games; g++) {
    const me = g % n;
    const seats = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, move: i === me ? a : b }));
    const r = simulate(rules, seats, { options, seed: g * 7919 + 17 });
    slowest = Math.max(slowest, r.slowest);
    const w = r.result.winners;
    if (w.includes(`p${me}`)) score += 1 / w.length;
  }
  return { winRate: score / games, slowest };
}
