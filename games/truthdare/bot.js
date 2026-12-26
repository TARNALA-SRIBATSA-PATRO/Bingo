// Truth or Dare bot: it spins, picks truth or dare and finishes its turn. Luck decides this game, so
// every difficulty plays alike apart from how often the bot picks a dare (worth more points).
const between = (rng, lo, hi) => Math.round(lo + rng() * (hi - lo));
const DARE = { easy: 0.3, medium: 0.5, hard: 1 };

export function botMove(view, botId, difficulty, rng) {
  if (!view || view.phase === 'over') return null;
  if (view.phase === 'spin' && view.spinner === botId) return { move: { type: 'spin' }, thinkMs: between(rng, 1200, 2400) };
  if (view.target !== botId) return null;
  if (view.phase === 'choose') {
    return { move: { type: 'choose', kind: rng() < (DARE[difficulty] ?? 0.5) ? 'dare' : 'truth' }, thinkMs: between(rng, 4600, 5800) };
  }
  if (view.phase === 'do') return { move: { type: 'done' }, thinkMs: between(rng, 4500, 6000) };
  return null;
}

export default botMove;
