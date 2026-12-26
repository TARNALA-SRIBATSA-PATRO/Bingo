// Shared race-puzzle bot: the game supplies the next good move (worked out from the bot's own view
// only) and a wasteful one; policy.json supplies the pace per move and how often it slips.
export function makeBot(policy, { next, slip = null, weight = null }) {
  return function botMove(view, botId, difficulty, rng) {
    if (!view || view.phase !== 'play' || !view.mine || view.status?.[botId] !== 'playing') return { move: null, thinkMs: 1000 };
    const level = policy.pace[difficulty] !== undefined ? difficulty : 'medium';
    let move = null;
    if (slip && rng() < (policy.slip[level] || 0)) move = slip(view, rng, level);
    if (!move) move = next(view, rng, level);
    if (!move) return { move: null, thinkMs: 1500 };
    const w = weight ? weight(view, move) : 1;
    return { move, thinkMs: Math.round(Math.max(200, Math.min(6000, policy.pace[level] * w * (0.6 + 0.8 * rng())))) };
  };
}
