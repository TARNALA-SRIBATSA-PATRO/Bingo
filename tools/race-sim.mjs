// Virtual-clock race between two bots, used by the jigsaw and spotdiff trainers.
export const mkRng = (seed = 1) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export function play(rules, options, bots, rng) {
  const ids = Object.keys(bots);
  let s = rules.setup({ players: ids, options, rng, now: 0 });
  const next = {};
  let now = 0;
  const think = (id) => {
    const out = bots[id](rules.view(s, id), id, rng);
    next[id] = { at: now + out.thinkMs, move: out.move };
  };
  for (const id of ids) think(id);
  while (!rules.result(s)) {
    const id = ids.filter((i) => next[i] && rules.actors(s).includes(i)).sort((x, y) => next[x].at - next[y].at)[0];
    if (!id || next[id].at >= rules.deadline(s)) {
      now = rules.deadline(s);
      s = rules.onDeadline(s, { now, rng });
      continue;
    }
    now = next[id].at;
    const { move } = next[id];
    if (move && !rules.validate(s, id, move)) s = rules.apply(s, id, move, { now, rng });
    if (!rules.result(s)) think(id);
  }
  return { state: s, now };
}

export function race(rules, options, botA, botB, games, rng) {
  const out = { a: 0, b: 0, draws: 0, seconds: 0 };
  let total = 0;
  for (let g = 0; g < games; g += 1) {
    const { state, now } = play(rules, options, { a: botA, b: botB }, rng);
    const r = rules.result(state);
    if (r.draw) out.draws += 1; else out[r.winners[0]] += 1;
    total += now;
  }
  out.seconds = Math.round(total / games / 1000);
  return out;
}
