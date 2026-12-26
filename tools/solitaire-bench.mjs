// Shared bot bench for the solitaire games (klondike, freecell, and later spider, pyramid, tripeaks):
// each bot level plays the same deals alone through the real rules module, seeing only its own
// view, exactly as in a room. Prints clear rate, average moves and the slowest single bot call.
//   import { benchBots } from './solitaire-bench.mjs';  await benchBots('klondike', { deals: 200 });
import { seededRng } from '../games/solitaire/core.js';

export async function playOne(rules, botMove, botForget, { deal, difficulty, options = {}, botId, maxMoves = 4000, rng }) {
  let state = rules.setupDeal({ players: [botId], options, deal, now: 0 });
  let worst = 0;
  let calls = 0;
  let clock = 0;
  for (let i = 0; i < maxMoves && !state.over; i++) {
    const view = rules.view(state, botId);
    const t0 = performance.now();
    const out = botMove(view, botId, difficulty, rng);
    const ms = performance.now() - t0;
    calls++;
    if (ms > worst) worst = ms;
    clock += Math.max(150, out?.thinkMs || 0);
    if (!out || !out.move) throw new Error(`no move at ${i} (deal ${deal}, ${difficulty})`);
    const err = rules.validate(state, botId, out.move);
    if (err) throw new Error(`illegal ${JSON.stringify(out.move)}: ${err} (deal ${deal}, ${difficulty})`);
    state = rules.apply(state, botId, out.move, { now: clock });
  }
  if (botForget) botForget(botId);
  const b = state.boards[botId];
  return { cleared: b.done === 'clear', moves: b.moves, worst, calls, seconds: clock / 1000, found: b.found };
}

export async function benchBots(gameId, { deals = 200, options = {}, levels = ['easy', 'medium', 'hard'], first = 1 } = {}) {
  const rules = (await import(`../games/${gameId}/index.js`)).default;
  const bot = await import(`../games/${gameId}/bot.js`);
  const out = {};
  for (const difficulty of levels) {
    let cleared = 0, moves = 0, worst = 0, secs = 0, found = 0;
    const t0 = Date.now();
    for (let d = first; d < first + deals; d++) {
      const r = await playOne(rules, bot.botMove, bot.botForget, { deal: d, difficulty, options, botId: `bench-${difficulty}-${d}`, rng: seededRng(d * 31 + 7) });
      if (r.cleared) { cleared++; secs += r.seconds; }
      moves += r.moves;
      found += r.found;
      worst = Math.max(worst, r.worst);
    }
    out[difficulty] = {
      clearRate: `${cleared}/${deals} (${Math.round((cleared / deals) * 1000) / 10}%)`,
      avgMoves: Math.round(moves / deals),
      avgHome: Math.round((found / deals) * 10) / 10,
      avgClearMin: cleared ? Math.round((secs / cleared / 60) * 10) / 10 : null,
      worstMoveMs: Math.round(worst * 10) / 10,
      wallS: Math.round((Date.now() - t0) / 100) / 10,
    };
    console.log(gameId, JSON.stringify(options), difficulty, out[difficulty]);
  }
  return out;
}
