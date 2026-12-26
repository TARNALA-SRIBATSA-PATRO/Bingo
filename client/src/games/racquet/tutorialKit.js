// Builds a racquet tutorial script whose stroke offsets are computed from the real rules, so a
// "perfect" stroke is exactly on time and a "whiff" exactly misses (see play/tutorial/README.md).
// Each move spec: { by, g: gesture fields, at, time: 'perfect' | 'early' | 'late' | 'whiff' | 'leave' }
// or { tick: true, at }.
export function buildScript(rules, base) {
  const rng0 = () => 0.1; // setup picks players[0] to serve first (matches base.setupRng)
  let state = rules.setup({ players: base.players.map((p) => p.id), options: base.options, rng: rng0, now: 0 });
  const steps = base.steps.map((s) => {
    const moves = (s.moves || []).map((m) => {
      if (m.tick) {
        state = rules.onDeadline(state, { rng: rng0, now: 0 });
        return { tick: true, at: m.at };
      }
      let move;
      const b = state.ball;
      if (state.phase === 'serve') move = { type: 'hit', offset: 0, ax: 0, depth: 0.5, power: 0.4, ...m.g };
      else if (m.time === 'leave') move = { type: 'leave', offset: b.T + b.W + 20 };
      else {
        const d = { perfect: 0, early: -Math.round(b.W * 0.7), late: Math.round(b.W * 0.7), whiff: b.W + 30 }[m.time || 'perfect'];
        move = { type: 'hit', offset: b.T + d, ax: 0, depth: 0.5, power: 0.5, ...m.g };
      }
      const err = rules.validate(state, m.by, move);
      if (err) throw new Error(`tutorial move refused: ${err}`);
      state = rules.apply(state, m.by, move, { rng: rng0, now: 0 });
      return { by: m.by, move, at: m.at, ...(m.tap ? { tap: m.tap } : {}) };
    });
    return { ...s, moves };
  });
  return { ...base, setupRng: [0.1], steps };
}
