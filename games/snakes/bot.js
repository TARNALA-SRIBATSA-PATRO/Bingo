// Snakes and Ladders bot. The game is pure luck: the only legal move is to roll, and the die
// comes from the engine's rng. So there is no policy to learn and no difficulty difference; the
// bot simply rolls after a short, human-like pause. (No reinforcement learning here, on purpose.)

export function botMove(view, botId, difficulty, rng = () => 0.5) {
  const r = Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
  return { move: { type: 'roll' }, thinkMs: 500 + Math.floor(r * 600) };
}

export default botMove;
