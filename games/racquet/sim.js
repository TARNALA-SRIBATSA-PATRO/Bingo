// Plays whole matches with the pure rules on a virtual clock (training and tests). Each bot answers
// after its own thinkMs, exactly as the server would wait it out.
export function mkRng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

// movers: { [playerId]: (view, id, rng) => { move, thinkMs } }
export function playMatch(rules, movers, { seed = 1, options = {}, maxSteps = 20000 } = {}) {
  const rng = mkRng(seed);
  const ids = Object.keys(movers);
  let now = 1_700_000_000_000;
  let s = rules.setup({ players: ids, options, rng, now });
  let steps = 0;
  let hits = 0;
  while (!rules.result(s) && steps++ < maxSteps) {
    const actors = rules.actors(s);
    const dl = rules.deadline(s);
    if (actors.length) {
      const id = actors[0];
      const out = movers[id](rules.view(s, id), id, rng);
      const at = now + Math.max(0, out.thinkMs);
      if (out.move && (dl === null || at <= dl)) {
        const err = rules.validate(s, id, out.move);
        if (err) throw new Error(`bot move refused: ${err} ${JSON.stringify(out.move)}`);
        now = at;
        s = rules.apply(s, id, out.move, { rng, now });
        hits += 1;
        continue;
      }
    }
    now = Math.max(now, dl);
    s = rules.onDeadline(s, { rng, now });
  }
  return { state: s, result: rules.result(s), hits, ms: now - 1_700_000_000_000 };
}
