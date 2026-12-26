// Lights Out maths on a 5x5 board held as a 25-bit mask. Pressing a cell flips it and its four
// neighbours; the order of presses does not matter, so a solution is just a set of cells.
export const N = 5;
export const CELLS = N * N;

export const TOGGLE = Array.from({ length: CELLS }, (_, i) => {
  const r = Math.floor(i / N);
  const c = i % N;
  let m = 1 << i;
  if (r > 0) m |= 1 << (i - N);
  if (r < N - 1) m |= 1 << (i + N);
  if (c > 0) m |= 1 << (i - 1);
  if (c < N - 1) m |= 1 << (i + 1);
  return m;
});

export const bits = (m) => { let k = 0; for (let v = m; v; v &= v - 1) k += 1; return k; };
export const press = (lights, i) => lights ^ TOGGLE[i];

// Light chasing: for each of the 32 ways to press the top row, the rest is forced. Returns the
// smallest press set (a bit mask) that turns everything off, or -1 if the position cannot be solved.
export function solve(lights) {
  let best = -1;
  let bestN = 99;
  for (let top = 0; top < 1 << N; top += 1) {
    let m = lights;
    let p = 0;
    for (let c = 0; c < N; c += 1) if (top & (1 << c)) { m = press(m, c); p |= 1 << c; }
    for (let i = N; i < CELLS; i += 1) if (m & (1 << (i - N))) { m = press(m, i); p |= 1 << i; }
    if (!m && bits(p) < bestN) { best = p; bestN = bits(p); }
  }
  return best;
}
