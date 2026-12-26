// FreeCell deal numbers. Every deal 1..DEAL_RANGE is dealt from the seeded shuffle in
// games/solitaire/core.js; UNSOLVED lists the ones the solver (games/freecell/solver.js) could not
// clear in tools/train-freecell.mjs, and those are never dealt. Regenerate with:
//   node tools/train-freecell.mjs --deals
// Generated 2026-12-25: 31983 of 32000 deals cleared.
export const DEAL_RANGE = 32000;
export const UNSOLVED = [1299, 2540, 3258, 3658, 3710, 3791, 10415, 18183, 21095, 21562, 22282, 27349, 28070, 28577, 28825, 29497, 31670];
